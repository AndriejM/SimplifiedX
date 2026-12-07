import { authHeaders } from "./client.js";
import { t } from "../../shared/i18n.js";

// Загрузка медиа для публикации (этап 4).
//
// Классический v1.1-флоу upload.x.com (форма сверена с OldTwitter 1.9.12,
// scripts/apis.js uploadMedia):
//
//   1. INIT     — POST upload.json {command, total_bytes, media_type,
//                 media_category} → media_id_string;
//   2. APPEND   — POST upload.json?command=APPEND&media_id&segment_index
//                 (FormData с чанком; размер чанка 1084576 байт — как у
//                 OldTwitter; чанки идут последовательно);
//   3. FINALIZE — POST upload.json {command: FINALIZE, media_id}
//                 → может содержать processing_info;
//   4. STATUS   — опрос upload.json?command=STATUS&media_id до
//                 processing_info.state === "succeeded" (видео/GIF
//                 обрабатываются асинхронно; фото — как правило, сразу).
//
// Итоговый media_id передаётся в CreateTweet как media_entities
// (см. compose.js). Запрос идёт на upload.<hostname> с origin страницы —
// X разрешает это через CORS (тем же способом медиагружает сам веб-клиент).
//
// Сетевые сбои ретраимся (до MAX_ATTEMPTS с растущей паузой); ошибки API
// (errors[] в ответе) — фатальны, без ретраев.

const BASE = () => `https://upload.${location.hostname}/1.1/media/upload.json`;
const CHUNK_SIZE = 1084576; // байт; размер чанка из OldTwitter
const MAX_ATTEMPTS = 8;
const PROCESSING_TIMEOUT_MS = 10 * 60 * 1000; // видео может обрабатываться долго

// Клиентские лимиты X (валидация до отправки)
export const MEDIA_LIMITS = {
  image: { maxBytes: 5 * 1024 * 1024, maxCount: 4 },
  gif: { maxBytes: 15 * 1024 * 1024, maxCount: 1 },
  video: { maxBytes: 512 * 1024 * 1024, maxCount: 1 },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Тип медиа по файлу: "image" | "gif" | "video"
export function mediaKind(file) {
  const type = (file.type || "").toLowerCase();
  const name = (file.name || "").toLowerCase();
  if (type.includes("gif") || name.endsWith(".gif")) return "gif";
  if (type.startsWith("video/") || /\.(mp4|webm|mov|m4v)$/i.test(name)) {
    return "video";
  }
  return "image";
}

// Проверка файла против лимитов. Возвращает текст ошибки или null.
export function validateMedia(file) {
  const kind = mediaKind(file);
  const limit = MEDIA_LIMITS[kind];
  if (file.size > limit.maxBytes) {
    const maxMb = Math.round(limit.maxBytes / (1024 * 1024));
    return t("composer.mediaTooLarge", { size: `${maxMb} МБ` });
  }
  return null;
}

function mediaTypeAndCategory(file) {
  const kind = mediaKind(file);
  const type =
    file.type ||
    (kind === "gif" ? "image/gif" : kind === "video" ? "video/mp4" : "image/jpeg");
  const category =
    kind === "gif" ? "tweet_gif" : kind === "video" ? "tweet_video" : "tweet_image";
  return { type, category };
}

// POST с сетевыми ретраями. Возвращает распарсенный JSON или null
// (пустое тело — например, у APPEND). Ошибки API (errors[]) — бросаем.
async function postForm(params, { query = "", body } = {}) {
  let res;
  let lastErr;
  for (let attempt = 0; ; attempt++) {
    try {
      res = await fetch(`${BASE()}${query}`, {
        method: "POST",
        headers: authHeaders(
          body instanceof FormData
            ? undefined // content-type с boundary поставит браузер
            : { "content-type": "application/x-www-form-urlencoded; charset=UTF-8" },
        ),
        credentials: "include",
        body:
          body ??
          (params ? new URLSearchParams(params).toString() : undefined),
      });
      break;
    } catch (err) {
      lastErr = err;
      if (attempt >= MAX_ATTEMPTS - 1) throw err;
      await sleep(1500 * (attempt + 1));
    }
  }
  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null; // не-JSON тело (бывает у APPEND)
    }
  }
  if (!res.ok || data?.errors?.[0]) {
    throw new Error(
      data?.errors?.[0]?.message ||
        t("media.uploadFailed", { status: res.status }),
    );
  }
  return data;
}

// Загрузить файл → media_id. onProgress({phase, progress}):
// phase = "init" | "upload" | "finalize" | "processing", progress 0–100.
export async function uploadMedia(file, { onProgress } = {}) {
  const { type: mediaType, category } = mediaTypeAndCategory(file);
  const report = (phase, progress) => onProgress?.({ phase, progress });

  // 1. INIT
  report("init", 0);
  const init = await postForm({
    command: "INIT",
    total_bytes: String(file.size),
    media_type: mediaType,
    media_category: category,
  });
  const mediaId = init?.media_id_string;
  if (!mediaId) throw new Error(t("media.noMediaId"));

  // 2. APPEND — чанками, последовательно
  const chunkCount = Math.max(1, Math.ceil(file.size / CHUNK_SIZE));
  for (let i = 0; i < chunkCount; i++) {
    const chunk = file.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
    const fd = new FormData();
    fd.append("media", new Blob([chunk], { type: mediaType }), file.name || "media");
    await postForm(null, {
      query: `?command=APPEND&media_id=${encodeURIComponent(mediaId)}&segment_index=${i}`,
      body: fd,
    });
    report("upload", Math.round(((i + 1) / chunkCount) * 100));
  }

  // 3. FINALIZE
  report("finalize", 100);
  const fin = await postForm({ command: "FINALIZE", media_id: mediaId });

  // 4. STATUS — видео/GIF обрабатываются асинхронно
  if (fin?.processing_info) {
    return await waitForProcessing(mediaId, report);
  }
  return mediaId;
}

// Опрос STATUS до succeeded/failed. Интервал — check_after_secs из ответа.
async function waitForProcessing(mediaId, report) {
  const deadline = Date.now() + PROCESSING_TIMEOUT_MS;
  await sleep(500); // первая проверка — как в OldTwitter
  for (;;) {
    if (Date.now() > deadline) throw new Error(t("media.processingTimeout"));
    let data;
    try {
      const res = await fetch(
        `${BASE()}?${new URLSearchParams({ command: "STATUS", media_id: mediaId })}`,
        {
          method: "POST",
          headers: authHeaders({
            "content-type": "application/x-www-form-urlencoded; charset=UTF-8",
          }),
          credentials: "include",
        },
      );
      data = await res.json();
    } catch {
      continue; // сетевой сбой — повторим на следующем витке
    }
    const info = data?.processing_info;
    if (!info) return mediaId; // информации нет — считаем завершённым
    if (info.state === "succeeded") return mediaId;
    if (info.state === "failed" || (info.error && !info.check_after_secs)) {
      throw new Error(
        info.error?.message ||
          t("media.processingFailed", { code: info.error?.code ?? "?" }),
      );
    }
    report("processing", info.progress_percent ?? 0);
    await sleep(Math.max(1, info.check_after_secs ?? 2) * 1000);
  }
}

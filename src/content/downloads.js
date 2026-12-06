// Скачивание медиа (этап 6).
//
// Контент-скрипт сам файлы не качает: chrome.downloads доступен только
// service worker'у. Здесь — клиент загрузки:
//  - requestDownload() — запрос на скачивание в фон;
//  - реестр кнопок: статус прилетает по filename (см. background),
//    кнопка находит себя в реестре и меняет состояние;
//  - syncActiveDownloads() — сверка с фоном при монтировании (скачивание
//    могло начаться до перезагрузки страницы или пока SW «спал»).
//
// Имя файла: <screen_name>_<tweetId>_<index>.<ext> (индекс — с 1).
// URL: фото — оригинал (name=orig), видео/GIF — лучший mp4-вариант.

import { bestVideoUrl } from "./api/parse.js";

// filename -> набор { el, setState } живых кнопок этого файла
const handlers = new Map();
// filename'ы скачиваний, которые фон сообщил как идущие (после sync)
const active = new Set();

// Слушатель статусов — с момента загрузки модуля: сообщение о завершении
// не должно потеряться, если кнопка ещё не отрисована (иначе она бы
// навсегда осталась в состоянии «скачивается»).
chrome.runtime.onMessage.addListener((message) => {
  if (message?.type !== "download-status") return;
  const filename = normalizeFilename(message.filename);
  if (message.state === "in_progress") {
    active.add(filename);
    applyStatus(filename, "busy");
  } else if (message.state === "complete" || message.state === "interrupted") {
    active.delete(filename);
    applyStatus(
      filename,
      message.state === "complete" ? "done" : "error",
      message.error,
    );
  }
});

// Запрос на скачивание. Ответ: { ok, downloadId } | { ok: false, error }.
export function requestDownload({ url, filename }) {
  return chrome.runtime.sendMessage({ type: "download-media", url, filename });
}

// Регистрация кнопки «Скачать». setState(state, error) вызывается при
// смене статуса: "busy" | "done" | "error" | "idle".
export function registerDownloadButton(filename, el, setState) {
  if (!handlers.has(filename)) handlers.set(filename, new Set());
  handlers.get(filename).add({ el, setState });
  if (active.has(filename)) setState("busy");
}

// Сверка с фоном: какие загрузки уже идут (вызывается при монтировании).
export async function syncActiveDownloads() {
  let downloads;
  try {
    const res = await chrome.runtime.sendMessage({
      type: "get-active-downloads",
    });
    downloads = res?.downloads ?? [];
  } catch {
    return; // контекст расширения недоступен (например, после перезагрузки)
  }
  for (const d of downloads) active.add(normalizeFilename(d.filename));
  for (const filename of active) applyStatus(filename, "busy");
}

function applyStatus(filename, state, error) {
  const set = handlers.get(filename);
  if (!set) return;
  for (const entry of set) {
    if (!entry.el.isConnected) {
      set.delete(entry);
      continue;
    }
    entry.setState(state, error);
  }
}

// chrome.downloads с conflictAction:"uniquify" при коллизии добавляет к
// имени суффикс « (1)» — при сверке с кнопками убираем его.
function normalizeFilename(filename) {
  return String(filename ?? "").replace(/ \(\d+\)(?=\.[^./\\]*$)/, "");
}

// --- URL и имя файла ---

// Оригинальное фото: media_url_https содержит name=small/medium —
// заменяем на name=orig (или добавляем, если параметра нет).
export function originalPhotoUrl(url) {
  if (/[?&]name=/.test(url)) {
    return url.replace(/([?&])name=[^&]*/, "$1name=orig");
  }
  return `${url}${url.includes("?") ? "&" : "?"}name=orig`;
}

// Файл для скачивания: фото — оригинал, видео/GIF — лучший mp4-вариант.
export function mediaDownloadUrl(media) {
  if (media.type === "photo") return originalPhotoUrl(media.url);
  return bestVideoUrl(media) ?? media.url;
}

// Имя файла: <screen_name>_<tweetId>_<index>.<ext>, индекс — с 1.
export function mediaFilename(user, tweetId, index, media) {
  const name =
    String(user?.screenName ?? "").replace(/[^\w.-]+/g, "_") || "tweet";
  const ext = media.type === "photo" ? photoExt(media.url) : "mp4";
  return `${name}_${tweetId}_${index + 1}.${ext}`;
}

function photoExt(url) {
  const match = /[?&]format=([\w.]+)/.exec(url ?? "");
  return match ? match[1] : "jpg";
}

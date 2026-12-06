import { apiGet } from "./client.js";
import { t } from "../../shared/i18n.js";

// Перевод твитов (этап 5) — через собственные сервисы X, без ключей:
//
//   1. strato translateTweet (бэкенд Google): GET /i/api/1.1/strato/...
//      destinationLanguage=None — сервер переводит на язык из заголовка
//      x-twitter-client-language (его шлёт authHeaders).
//   2. Fallback: REST v1.1 translations/show.json (бэкенд Microsoft) с
//      явным dest=<язык браузера>.
//
// Кэш в chrome.storage.local на 4 часа (id → {date, data}).
// Rate-limit: при x-rate-limit-remaining=0 strato пропускается до сброса,
// сразу уходит fallback.
//
// Референс формы запросов — OldTwitter 1.9.12 (scripts/apis.js, translate).

const CACHE_KEY = "translations";
const TTL = 4 * 60 * 60 * 1000; // 4 часа

// До какого времени (мс) пропущен strato из-за rate-limit
let limitUntil = 0;

// Базовый код языка браузера: "ru-RU" → "ru"
export function browserLang() {
  const raw = navigator.language || "en";
  return raw.split(/[-_]/)[0];
}

async function cacheGet(id) {
  const d = await chrome.storage.local.get(CACHE_KEY);
  const entry = d[CACHE_KEY]?.[id];
  if (entry && Date.now() - entry.date < TTL) return entry.data;
  return null;
}

async function cacheSet(id, data) {
  const d = await chrome.storage.local.get(CACHE_KEY);
  const map = d[CACHE_KEY] ?? {};
  map[id] = { date: Date.now(), data };
  // Не даём кэшу расти бесконечно: чистим просроченное
  for (const [key, entry] of Object.entries(map)) {
    if (Date.now() - entry.date >= TTL) delete map[key];
  }
  await chrome.storage.local.set({ [CACHE_KEY]: map });
}

// Перевести твит на язык браузера. Возвращает { text, sourceLang, targetLang }.
export async function translateTweet(id) {
  const cached = await cacheGet(id);
  if (cached) return cached;

  let data = null;
  let primaryError = null;

  // 1. strato (Google), пока не упёрлись в rate-limit
  if (Date.now() >= limitUntil) {
    try {
      data = await apiGet(
        `/i/api/1.1/strato/column/None/tweetId=${id},destinationLanguage=None,translationSource=Some(Google),feature=None,timeout=None,onlyCached=None/translation/service/translateTweet`,
      );
    } catch (err) {
      if (err.code === 32) throw err; // не авторизованы — fallback бессмысленен
      if (err.rateLimitRemaining === "0" && err.rateLimitReset) {
        limitUntil = err.rateLimitReset * 1000;
      }
      primaryError = err;
    }
  }

  // 2. Fallback: translations/show.json (Microsoft). ВНИМАНИЕ: endpoint
  // мёртв (404 с пустым телом, проверено 2026-12-06) — оставлен на случай
  // оживления; при его провале показываем ошибку strato (она информативнее).
  if (!data?.translation) {
    try {
      data = await apiGet(
        `https://api.${location.hostname}/1.1/translations/show.json?id=${id}&dest=${browserLang()}&use_display_text=true&cards_platform=Web-13&include_entities=1&include_user_entities=1&include_cards=1&send_error_codes=1&tweet_mode=extended&include_ext_alt_text=true&include_reply_count=true`,
      );
    } catch {
      throw (
        primaryError ??
        new Error(
          t("translate.unavailable", {
            time: new Date(limitUntil).toLocaleTimeString(),
          }),
        )
      );
    }
  }

  const out = {
    text: data.translation ?? data.text,
    sourceLang: data.sourceLanguage ?? data.translated_lang ?? null,
    targetLang: browserLang(),
  };
  if (!out.text) throw new Error(t("translate.notReceived"));

  await cacheSet(id, out);
  return out;
}

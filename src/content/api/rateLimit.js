import { t } from "../../shared/i18n.js";

// Учёт rate-limit мутаций (этап 2).
//
// Когда X отвечает 429 (или GraphQL-кодом 88/130, или remaining=0 с ошибкой)
// и присылает x-rate-limit-reset, клиент (client.js) запоминает время сброса
// для ключа операции. До сброса повторные мутации под этим ключом не
// отправляются — сразу бросаем понятную ошибку вместо сжигания запросов
// (риск блокировки аккаунта). Тот же паттерн, что limitUntil в translate.js,
// но обобщённый на все мутации.
//
// Ключи: имя GraphQL-операции (FavoriteTweet, CreateTweet, ...) или путь
// REST-эндпоинта (friendships/create.json, ...).

// key → время сброса лимита (мс)
const limits = new Map();

// Запомнить лимит. resetUnixSecs — x-rate-limit-reset (unix-секунды);
// если не прислан — assumed-окно 15 минут (типичное окно X).
export function noteRateLimit(key, resetUnixSecs) {
  if (!key) return;
  const resetMs = resetUnixSecs
    ? resetUnixSecs * 1000
    : Date.now() + 15 * 60 * 1000;
  // Короткий лимит не перекрываем более долгим
  if (resetMs > (limits.get(key) ?? 0)) limits.set(key, resetMs);
}

// Если ключ под лимитом — бросаем понятную ошибку (до отправки запроса).
// Просроченные записи чистим по ходу.
export function assertNotLimited(key) {
  const until = limits.get(key);
  if (!until) return;
  if (Date.now() >= until) {
    limits.delete(key);
    return;
  }
  throw new Error(
    t("api.rateLimited", { time: new Date(until).toLocaleTimeString() }),
  );
}

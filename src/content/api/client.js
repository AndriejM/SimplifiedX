// Клиент внутреннего API X.
//
// Аутентификация — через сессию пользователя (как в OldTwitter):
//   - публичный Bearer-токен веб-клиента X (стабилен годами);
//   - x-csrf-token из cookie ct0;
//   - credentials: "include" (cookie сессии уходят автоматически).
// Все запросы однодоменные (с x.com), поэтому CORS не мешает.

import { t } from "../../shared/i18n.js";
import { noteRateLimit, assertNotLimited } from "./rateLimit.js";
import { getTransactionId, invalidateTxSession } from "./txId.js";

// Публичный токен веб-клиента X (тот же, что использует сам x.com в браузере)
const BEARER_TOKEN =
  "AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA";

export class ApiError extends Error {
  constructor(message, { code, status, rateLimitReset, rateLimitRemaining } = {}) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status ?? null; // HTTP-статус ответа (для fallback-логики)
    this.rateLimitReset = rateLimitReset; // unix-секунды сброса лимита
    this.rateLimitRemaining = rateLimitRemaining;
  }
}

function csrfToken() {
  const match = document.cookie.match(/(?:^|;\s*)ct0=([0-9a-f]+)\s*(?:;|$)/);
  return match ? match[1] : "";
}

export function authHeaders(extra = {}) {
  return {
    authorization: `Bearer ${BEARER_TOKEN}`,
    "x-csrf-token": csrfToken(),
    "x-twitter-auth-type": "OAuth2Session",
    "x-twitter-active-user": "yes",
    "x-twitter-client-language": (navigator.language || "en").replace("-", "_"),
    ...extra,
  };
}

// allowPartial — для GraphQL-чтений: X возвращает 200 с данными И errors[]
// (partial results), например DecodeException на одном вложенном поле
// (default_banner_media_results у списков). Если данные есть — не падаем:
// страницы рендерятся без этих полей. Мутации идут строго (иначе «тихий
// успех» при частично провалившейся операции).
//
// rateLimitKey — ключ для учёта rate-limit (имя операции/путь эндпоинта):
// при 429 или GraphQL-кодах 88/130 лимит запоминается (rateLimit.js), а
// вместо «HTTP 429» бросается понятная ошибка со временем сброса.
async function parseResponse(res, { allowPartial = false, rateLimitKey = null } = {}) {
  let data;
  try {
    data = await res.json();
  } catch {
    throw new ApiError(t("api.unparsable", { status: res.status }), {
      status: res.status,
    });
  }
  // Заголовки rate-limit — для backoff'а (перевод и мутации)
  const rl = {
    rateLimitReset: Number(res.headers.get("x-rate-limit-reset")) || null,
    rateLimitRemaining: res.headers.get("x-rate-limit-remaining"),
  };
  const error = data?.errors?.[0];
  if (error?.code === 32) {
    throw new ApiError(t("api.notLoggedIn"));
  }
  // Rate-limit: HTTP 429, GraphQL-коды 88/130 («Rate limit exceeded») или
  // remaining=0 вместе с ошибкой. Для чтений с partial-data не считаем
  // ошибкой (данные есть — рендерим).
  const willError = error && (!allowPartial || !data?.data);
  const rateLimited =
    res.status === 429 ||
    (willError &&
      (error?.code === 88 ||
        error?.code === 130 ||
        rl.rateLimitRemaining === "0"));
  if (rateLimited) {
    if (rateLimitKey) noteRateLimit(rateLimitKey, rl.rateLimitReset);
    throw new ApiError(
      rl.rateLimitReset
        ? t("api.rateLimited", {
            time: new Date(rl.rateLimitReset * 1000).toLocaleTimeString(),
          })
        : t("api.rateLimitedNoTime"),
      { code: error?.code, status: res.status, ...rl },
    );
  }
  if (error && (!allowPartial || !data?.data)) {
    throw new ApiError(error.message || t("api.error", { code: error.code }), {
      code: error.code,
      status: res.status,
      ...rl,
    });
  }
  if (!res.ok) {
    throw new ApiError(`HTTP ${res.status}`, { status: res.status, ...rl });
  }
  return data;
}

export async function apiGet(path, { allowPartial = false, rateLimitKey = null } = {}) {
  const res = await fetch(path, {
    headers: authHeaders(),
    credentials: "include",
  });
  return parseResponse(res, { allowPartial, rateLimitKey });
}

export async function apiPost(
  path,
  body,
  { json = true, allowPartial = false, rateLimitKey = null, headers = {} } = {},
) {
  const res = await fetch(path, {
    method: "POST",
    headers: authHeaders({
      ...(json
        ? { "content-type": "application/json" }
        : { "content-type": "application/x-www-form-urlencoded" }),
      ...headers,
    }),
    credentials: "include",
    body: json ? JSON.stringify(body) : new URLSearchParams(body).toString(),
  });
  return parseResponse(res, { allowPartial, rateLimitKey });
}

// GraphQL-чтение: GET с variables/features в query string
export async function graphqlGet(queryId, operationName, variables = {}, features = {}) {
  const params = new URLSearchParams({
    variables: JSON.stringify(variables),
    features: JSON.stringify(features),
  });
  return apiGet(`/i/api/graphql/${queryId}/${operationName}?${params}`, {
    allowPartial: true,
  });
}

// GraphQL-чтение через POST. Некоторые операции (SearchTimeline, Followers)
// X перевёл на POST: GET на тот же queryId отвечает 404 с пустым телом,
// POST — 200 с данными (сверено с XActions#42, 2026). Тело:
// {variables, features, queryId}. Пробуем роутер /i/api/graphql (как у
// GET-чтений); при 404 — новый роутер api.<hostname>/graphql (там все
// операции, см. graphqlPost ниже).
export async function graphqlPostQuery(
  queryId,
  operationName,
  variables = {},
  features = {},
) {
  const body = { variables, features, queryId };
  try {
    return await apiPost(`/i/api/graphql/${queryId}/${operationName}`, body, {
      allowPartial: true,
    });
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      try {
        return await apiPost(
          `https://api.${location.hostname}/graphql/${queryId}/${operationName}`,
          body,
          { allowPartial: true },
        );
      } catch (err2) {
        // 404 и на старом, и на новом роутере — почти наверняка устаревший
        // queryId (X ротирует хэши с деплоями). Даём диагностируемую ошибку.
        if (err2 instanceof ApiError && err2.status === 404) {
          throw new ApiError(
            t("api.staleQueryId", { operation: operationName }),
            { status: 404 },
          );
        }
        throw err2;
      }
    }
    throw err;
  }
}

// GraphQL-чтение с автоматическим выбором метода: сначала GET (традиционный
// роутер /i/api/graphql), при 404 — повтор через POST (graphqlPostQuery).
// X постепенно переводит чтения на POST (SearchTimeline уже требует POST),
// поэтому этот хелпер делает чтение устойчивым к миграции: операции, где
// GET ещё работает, идут по-прежнему через GET без лишних запросов.
export async function graphqlRead(
  queryId,
  operationName,
  variables = {},
  features = {},
) {
  try {
    return await graphqlGet(queryId, operationName, variables, features);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      return await graphqlPostQuery(queryId, operationName, variables, features);
    }
    throw err;
  }
}

// GraphQL-мутация: POST {variables, queryId} с заголовком
// x-client-transaction-id (tx).
//
// ЗАЧЕМ tx (фикс «удаляющихся» твитов, 2026-12): анти-автоматизация X
// отклоняет/удаляет записи без валидного tx. Без него: same-origin
// /i/api/graphql → жёсткий 344; api.<hostname>/graphql → 200 + rest_id, но
// медиа молча отбрасывается и твит превращается в tombstone. tx генерирует
// txId.js (порт пакета Lqm1/x-client-transaction-id).
//
// Маршрутизация: same-origin роутер /i/api/graphql, при 404 — фолбэк на
// api.<hostname>/graphql.
//
// Путь для tx: канонический /graphql/<queryId>/<op> (формат из README пакета).
// Если сервер сверяет tx с сырым путём запроса, канонический путь не совпадает
// с /i/api/graphql/... — поэтому при 344 пробуем и полный путь запроса, каждый
// раз со свежей сессией tx (invalidateTxSession).
//
// Если сама генерация tx упала — шлём без заголовка (предупреждение в консоль),
// чтобы не валить всю операцию.
//
// Rate-limit (этап 2): перед отправкой проверяем, не действует ли лимит на
// операцию (assertNotLimited); при 429/кодах 88/130 лимит запоминается
// под ключом-именем операции (см. rateLimit.js).
export async function graphqlPost(queryId, operationName, variables = {}) {
  assertNotLimited(operationName);
  const body = { variables, queryId };
  const rateLimitKey = operationName;
  const sameOriginUrl = `/i/api/graphql/${queryId}/${operationName}`;
  const apiUrl = `https://api.${location.hostname}/graphql/${queryId}/${operationName}`;
  const canonicalTxPath = `/graphql/${queryId}/${operationName}`;

  const post = async (url, txPath) => {
    const headers = {};
    try {
      headers["x-client-transaction-id"] = await getTransactionId("POST", txPath);
    } catch (err) {
      // Генерация tx не удалась — шлём без заголовка (такой твит под риском
      // удаления, но лучше, чем не отправленный).
      console.warn("[tx] генерация не удалась, отправляю без tx:", err);
    }
    return apiPost(url, body, { rateLimitKey, headers });
  };

  const apiHostFallback = async () => {
    try {
      return await post(apiUrl, canonicalTxPath);
    } catch (err2) {
      // 404 и там — почти наверняка устаревший queryId (X ротирует хэши с
      // деплоями). Даём диагностируемую ошибку.
      if (err2 instanceof ApiError && err2.status === 404) {
        throw new ApiError(
          t("api.staleQueryId", { operation: operationName }),
          { status: 404 },
        );
      }
      throw err2;
    }
  };

  // Кандидаты tx-пути для same-origin: канонический (README пакета), затем
  // полный путь запроса. При 344 — свежая сессия и следующий кандидат.
  const txPathCandidates = [canonicalTxPath, sameOriginUrl];
  let lastErr;
  for (const txPath of txPathCandidates) {
    try {
      return await post(sameOriginUrl, txPath);
    } catch (err) {
      lastErr = err;
      // 344 — tx отклонён: обновляем сессию и пробуем следующий путь.
      if (err instanceof ApiError && err.code === 344) {
        invalidateTxSession();
        continue;
      }
      // 404 — операции нет в same-origin роутере; пробуем api.<hostname>.
      if (err instanceof ApiError && err.status === 404) {
        return await apiHostFallback();
      }
      throw err;
    }
  }
  throw lastErr;
}
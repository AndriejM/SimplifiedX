// Клиент внутреннего API X.
//
// Аутентификация — через сессию пользователя (как в OldTwitter):
//   - публичный Bearer-токен веб-клиента X (стабилен годами);
//   - x-csrf-token из cookie ct0;
//   - credentials: "include" (cookie сессии уходят автоматически).
// Все запросы однодоменные (с x.com), поэтому CORS не мешает.

import { t } from "../../shared/i18n.js";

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

function authHeaders(extra = {}) {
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
async function parseResponse(res, { allowPartial = false } = {}) {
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

export async function apiGet(path, { allowPartial = false } = {}) {
  const res = await fetch(path, {
    headers: authHeaders(),
    credentials: "include",
  });
  return parseResponse(res, { allowPartial });
}

export async function apiPost(
  path,
  body,
  { json = true, allowPartial = false } = {},
) {
  const res = await fetch(path, {
    method: "POST",
    headers: authHeaders(
      json
        ? { "content-type": "application/json" }
        : { "content-type": "application/x-www-form-urlencoded" },
    ),
    credentials: "include",
    body: json ? JSON.stringify(body) : new URLSearchParams(body).toString(),
  });
  return parseResponse(res, { allowPartial });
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

// GraphQL-мутация: POST {variables, queryId}.
//
// ВАЖНО: база — api.<hostname>/graphql, а не /i/api/graphql. Текущий клиент
// X использует api.x.com для мутаций; старый роутер /i/api/graphql не
// содержит часть новых операций и отвечает 404 (проверено 2026-12:
// CreateRetweet/BookmarkAdd там отсутствуют). Чтение (graphqlGet) пока
// оставлено на /i/api/graphql — там всё работает.
export async function graphqlPost(queryId, operationName, variables = {}) {
  return apiPost(
    `https://api.${location.hostname}/graphql/${queryId}/${operationName}`,
    { variables, queryId },
  );
}
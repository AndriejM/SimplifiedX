// Клиент внутреннего API X.
//
// Аутентификация — через сессию пользователя (как в OldTwitter):
//   - публичный Bearer-токен веб-клиента X (стабилен годами);
//   - x-csrf-token из cookie ct0;
//   - credentials: "include" (cookie сессии уходят автоматически).
// Все запросы однодоменные (с x.com), поэтому CORS не мешает.

// Публичный токен веб-клиента X (тот же, что использует сам x.com в браузере)
const BEARER_TOKEN =
  "AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA";

export class ApiError extends Error {
  constructor(message, { code, rateLimitReset, rateLimitRemaining } = {}) {
    super(message);
    this.name = "ApiError";
    this.code = code;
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

async function parseResponse(res) {
  let data;
  try {
    data = await res.json();
  } catch {
    throw new ApiError(`HTTP ${res.status}: ответ не разобран`);
  }
  // Заголовки rate-limit — для backoff'а (перевод и мутации)
  const rl = {
    rateLimitReset: Number(res.headers.get("x-rate-limit-reset")) || null,
    rateLimitRemaining: res.headers.get("x-rate-limit-remaining"),
  };
  const error = data?.errors?.[0];
  if (error?.code === 32) {
    throw new ApiError("Не авторизованы в X — войдите в аккаунт на сайте");
  }
  if (error) {
    throw new ApiError(error.message || `Ошибка API (код ${error.code})`, {
      code: error.code,
      ...rl,
    });
  }
  if (!res.ok) {
    throw new ApiError(`HTTP ${res.status}`, rl);
  }
  return data;
}

export async function apiGet(path) {
  const res = await fetch(path, {
    headers: authHeaders(),
    credentials: "include",
  });
  return parseResponse(res);
}

export async function apiPost(path, body, { json = true } = {}) {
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
  return parseResponse(res);
}

// GraphQL-чтение: GET с variables/features в query string
export async function graphqlGet(queryId, operationName, variables = {}, features = {}) {
  const params = new URLSearchParams({
    variables: JSON.stringify(variables),
    features: JSON.stringify(features),
  });
  return apiGet(`/i/api/graphql/${queryId}/${operationName}?${params}`);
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
import { graphqlGet } from "./client.js";
import { Q } from "./queries.js";
import { t } from "../../shared/i18n.js";

// Текущий пользователь (аватар/имя в композере и других местах).
//
// REST v1.1 verify_credentials для веб-сессии отвечает 404 (проверено
// 2026-12), поэтому используем GraphQL viewerQuery — тот же запрос, что
// делает сам x.com. Он требует две переменные Relay-провайдеров (без них
// 422 GRAPHQL_VALIDATION_FAILED); значения стабильны и взяты из бандла.
// Имя/никнейм лежат в result.core, аватар — в result.avatar.image_url.
// Результат кэшируется в памяти на время сессии страницы.

let cached = null;
let pending = null;

export async function getCurrentUser() {
  if (cached) return cached;
  if (pending) return pending;

  pending = (async () => {
    // graphqlGet возвращает тело ответа целиком: { data: { viewer: ... } }
    const body = await graphqlGet(Q.viewer.id, Q.viewer.name, {
      "__relay_internal__pv__groktabeducationenabledrelayprovider": false,
      "__relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider": true,
    });
    const result = body?.data?.viewer?.user_results?.result;
    if (!result) throw new Error(t("api.userNotFound"));
    cached = {
      id: result.rest_id ?? null,
      name: result.core?.name ?? null,
      screenName: result.core?.screen_name ?? null,
      avatarUrl: result.avatar?.image_url ?? null,
    };
    return cached;
  })();

  try {
    return await pending;
  } finally {
    pending = null;
  }
}

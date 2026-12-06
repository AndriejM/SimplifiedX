import { graphqlPostQuery } from "./client.js";
import { Q } from "./queries.js";
import { parseTweetResult, parseUserResult } from "./parse.js";

// Поиск (этап 7): GraphQL SearchTimeline.
//
// ВАЖНО: SearchTimeline отправляется через POST (graphqlPostQuery), а не
// GET. X перевёл этот эндпоинт на POST: GET на тот же queryId отвечает 404
// с пустым телом, POST — 200 (сверено с XActions#42, 2026).
//
// Форма запроса/ответа сверена с OldTwitter 1.9.12 (API.search.adaptiveV2):
//   variables: { rawQuery, count, querySource, product, cursor? }
//   product: "Top" (популярные) | "Latest" (по времени) | "People" (люди)
//            | "Photos" | "Videos"
//   ответ: data.search_by_raw_query.search_timeline.timeline.instructions
//
// Отличие от лент: записи могут быть и твитами (sq-I-t-*/tweet-*), и
// пользователями (sq-I-u-*/user-*), поэтому парсим riêng, а не через
// extractTimelineEntries. Рекламу (promotedMetadata) пропускаем.

// Features сверены с OldTwitter adaptiveV2.
const FEATURES = {
  rweb_tipjar_consumption_enabled: true,
  responsive_web_graphql_exclude_directive_enabled: true,
  verified_phone_label_enabled: false,
  creator_subscriptions_tweet_preview_api_enabled: true,
  responsive_web_graphql_timeline_navigation_enabled: true,
  responsive_web_graphql_skip_user_profile_image_extensions_enabled: false,
  communities_web_enable_tweet_community_results_fetch: true,
  c9s_tweet_anatomy_moderator_badge_enabled: true,
  articles_preview_enabled: true,
  tweetypie_unmention_optimization_enabled: true,
  responsive_web_edit_tweet_api_enabled: true,
  graphql_is_translatable_rweb_tweet_is_translatable_enabled: true,
  view_counts_everywhere_api_enabled: true,
  longform_notetweets_consumption_enabled: true,
  responsive_web_twitter_article_tweet_consumption_enabled: true,
  tweet_awards_web_tipping_enabled: false,
  creator_subscriptions_quote_tweet_preview_enabled: false,
  freedom_of_speech_not_reach_fetch_enabled: true,
  standardized_nudges_misinfo: true,
  tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled: true,
  rweb_video_timestamps_enabled: true,
  longform_notetweets_rich_text_read_enabled: true,
  longform_notetweets_inline_media_enabled: true,
  responsive_web_enhance_cards_enabled: false,
};

// product-вкладки поиска (ключ → значение GraphQL product)
export const SEARCH_PRODUCTS = {
  top: "Top",
  latest: "Latest",
  people: "People",
};

// Возвращает { items, cursorBottom }, где item — это либо { kind:"tweet",
// tweet }, либо { kind:"user", user }. Пагинация по cursor-bottom.
export async function searchTimeline(query, product = "Top", cursor = null) {
  const variables = {
    rawQuery: query,
    count: 50,
    querySource: "typed_query",
    product,
  };
  if (cursor) variables.cursor = cursor;

  const data = await graphqlPostQuery(
    Q.searchTimeline.id,
    Q.searchTimeline.name,
    variables,
    FEATURES,
  );

  const instructions =
    data?.data?.search_by_raw_query?.search_timeline?.timeline?.instructions;
  if (!Array.isArray(instructions)) return { items: [], cursorBottom: undefined };

  const addEntries = instructions.find((i) => Array.isArray(i?.entries));
  if (!addEntries) return { items: [], cursorBottom: undefined };

  const items = [];
  let cursorBottom;
  for (const entry of addEntries.entries) {
    const id = typeof entry.entryId === "string" ? entry.entryId : "";
    if (id.startsWith("sq-cursor-bottom-") || id.startsWith("cursor-bottom-")) {
      cursorBottom = entry.content?.value;
      continue;
    }
    if (id.startsWith("sq-I-t-") || id.startsWith("tweet-")) {
      const itemContent = entry.content?.itemContent;
      if (itemContent?.promotedMetadata) continue; // реклама
      const tweet = parseTweetResult(itemContent?.tweet_results?.result);
      if (tweet) items.push({ kind: "tweet", tweet });
    } else if (id.startsWith("sq-I-u-") || id.startsWith("user-")) {
      const user = parseUserResult(
        entry.content?.itemContent?.user_results?.result,
      );
      if (user) items.push({ kind: "user", user });
    }
  }

  // Запасной вариант курсора: OldTwitter встречал instruction с
  // entry_id_to_replace вместо явной cursor-bottom-записи.
  if (!cursorBottom) {
    const replace = instructions.find((i) => {
      const t = i?.entry_id_to_replace;
      return (
        typeof t === "string" &&
        (t.startsWith("sq-cursor-bottom-") || t.startsWith("cursor-bottom-"))
      );
    });
    if (replace) cursorBottom = replace.entry?.content?.value;
  }

  return { items, cursorBottom };
}

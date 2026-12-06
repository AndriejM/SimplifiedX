import { graphqlRead } from "./client.js";
import { Q } from "./queries.js";
import { parseTweetResult } from "./parse.js";

// Списки (этап 7): ListsManagementPageTimeline (мои списки) +
// ListLatestTweetsTimeline (твиты списка).
//
// Формы сверены с OldTwitter 1.9.12 (API.list.getMyLists / getTweets):
//   ListsManagementPageTimeline: variables { count, withSuperFollowsUserFields,
//     ... }; ответ data.viewer.list_management_timeline.timeline.instructions,
//     списки в entry "owned-subscribed-list-module" → content.items[].item
//     .itemContent.list (поля id_str/name/member_count).
//   ListLatestTweetsTimeline: variables { listId, count, cursor? }; ответ
//     data.list.tweets_timeline.timeline.instructions; записи tweet-* и
//     list-conversation-* (треды — content.items[].item...tweet_results).
//
// Оба запроса идут через graphqlRead (GET→POST fallback): X переводит часть
// GraphQL-чтений на POST (см. client.js).

const MY_LISTS_FEATURES = {
  responsive_web_graphql_timeline_navigation_enabled: false,
  unified_cards_ad_metadata_container_dynamic_card_content_query_enabled: false,
  dont_mention_me_view_api_enabled: true,
  responsive_web_uc_gql_enabled: true,
  vibe_api_enabled: true,
  responsive_web_edit_tweet_api_enabled: true,
  graphql_is_translatable_rweb_tweet_is_translatable_enabled: false,
  standardized_nudges_misinfo: true,
  tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled: false,
  interactive_text_enabled: true,
  responsive_web_text_conversations_enabled: false,
  responsive_web_enhance_cards_enabled: true,
};

const LIST_TIMELINE_FEATURES = {
  rweb_lists_timeline_redesign_enabled: false,
  responsive_web_graphql_exclude_directive_enabled: true,
  verified_phone_label_enabled: false,
  creator_subscriptions_tweet_preview_api_enabled: true,
  responsive_web_graphql_timeline_navigation_enabled: true,
  responsive_web_graphql_skip_user_profile_image_extensions_enabled: false,
  tweetypie_unmention_optimization_enabled: true,
  responsive_web_edit_tweet_api_enabled: true,
  graphql_is_translatable_rweb_tweet_is_translatable_enabled: true,
  view_counts_everywhere_api_enabled: true,
  longform_notetweets_consumption_enabled: true,
  responsive_web_twitter_article_tweet_consumption_enabled: false,
  tweet_awards_web_tipping_enabled: false,
  freedom_of_speech_not_reach_fetch_enabled: true,
  standardized_nudges_misinfo: true,
  tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled: true,
  longform_notetweets_rich_text_read_enabled: true,
  longform_notetweets_inline_media_enabled: true,
  responsive_web_media_download_video_enabled: false,
  responsive_web_enhance_cards_enabled: false,
};

// Объект списка X → компактная модель. Поля могут приходить в snake_case
// (id_str/member_count) или camelCase (id/memberCount) — учитываем оба.
function parseList(l) {
  if (!l || typeof l !== "object") return null;
  const id = l.id_str ?? l.id ?? l.rest_id ?? null;
  if (!id) return null;
  return {
    id: String(id),
    name: l.name ?? "",
    description: l.description ?? "",
    memberCount: l.member_count ?? l.memberCount ?? null,
  };
}

// Возвращает массив списков пользователя (владельца + подписки).
export async function getMyLists() {
  const data = await graphqlRead(
    Q.listManagementTimeline.id,
    Q.listManagementTimeline.name,
    {
      count: 100,
      withSuperFollowsUserFields: true,
      withDownvotePerspective: false,
      withReactionsMetadata: false,
      withReactionsPerspective: false,
      withSuperFollowsTweetFields: true,
    },
    MY_LISTS_FEATURES,
  );

  const instructions =
    data?.data?.viewer?.list_management_timeline?.timeline?.instructions;
  if (!Array.isArray(instructions)) return [];

  const withEntries = instructions.find((i) => Array.isArray(i?.entries));
  const entries = withEntries?.entries;
  if (!Array.isArray(entries)) return [];

  // Основной модуль со списками — "owned-subscribed-list-module". Запасной
  // вариант: собрать списки из любого entry с content.items.
  let items =
    entries.find((e) =>
      typeof e.entryId === "string" &&
      e.entryId.startsWith("owned-subscribed-list-module"),
    )?.content?.items ?? null;

  if (!Array.isArray(items)) {
    items = [];
    for (const e of entries) {
      const eItems = e?.content?.items;
      if (Array.isArray(eItems)) items.push(...eItems);
    }
  }

  const lists = items
    .map((i) => parseList(i?.item?.itemContent?.list))
    .filter(Boolean);

  // Сортировка по имени (как в OldTwitter)
  lists.sort((a, b) => a.name.localeCompare(b.name));
  return lists;
}

// Твиты списка (пагинация по cursor-bottom). Треды list-conversation-*
// разворачиваются в плоский список твитов.
export async function getListTweets(listId, cursor = null) {
  const variables = { listId, count: 40 };
  if (cursor) variables.cursor = cursor;

  const data = await graphqlRead(
    Q.listLatestTweetsTimeline.id,
    Q.listLatestTweetsTimeline.name,
    variables,
    LIST_TIMELINE_FEATURES,
  );

  const instructions =
    data?.data?.list?.tweets_timeline?.timeline?.instructions;
  if (!Array.isArray(instructions)) return { tweets: [], cursorBottom: undefined };

  const addEntries = instructions.find((i) => i.type === "TimelineAddEntries");
  const entries = addEntries?.entries;
  if (!Array.isArray(entries)) return { tweets: [], cursorBottom: undefined };

  const tweets = [];
  let cursorBottom;
  for (const entry of entries) {
    const id = typeof entry.entryId === "string" ? entry.entryId : "";
    if (id.startsWith("cursor-bottom-")) {
      cursorBottom = entry.content?.value;
      continue;
    }
    if (id.startsWith("tweet-")) {
      const tweet = parseTweetResult(
        entry.content?.itemContent?.tweet_results?.result,
      );
      if (tweet) tweets.push(tweet);
    } else if (id.startsWith("list-conversation-")) {
      // Тред: несколько твитов в content.items
      const items = entry.content?.items;
      if (Array.isArray(items)) {
        for (const it of items) {
          const tweet = parseTweetResult(
            it?.item?.itemContent?.tweet_results?.result,
          );
          if (tweet) tweets.push(tweet);
        }
      }
    }
  }
  return { tweets, cursorBottom };
}

import { graphqlGet } from "./client.js";
import { Q } from "./queries.js";
import { extractTimelineEntries } from "./parse.js";

// Закладки (этап 7): GraphQL Bookmarks, пагинация по cursor-bottom.
//
// Форма запроса/ответа сверена с OldTwitter 1.9.12 (API.bookmarks.get):
//   variables: { count, includePromotedContent, cursor? }
//   ответ: data.bookmark_timeline_v2.timeline.instructions (TimelineAddEntries),
//   записи tweet-* / cursor-bottom-* — тот же формат, что у лент, поэтому
//   парсится общим extractTimelineEntries.

// Features сверены с OldTwitter (отличаются от ленты флагом
// graphql_timeline_v2_bookmark_timeline).
const FEATURES = {
  graphql_timeline_v2_bookmark_timeline: true,
  blue_business_profile_image_shape_enabled: true,
  responsive_web_graphql_exclude_directive_enabled: true,
  verified_phone_label_enabled: false,
  responsive_web_graphql_timeline_navigation_enabled: true,
  responsive_web_graphql_skip_user_profile_image_extensions_enabled: false,
  tweetypie_unmention_optimization_enabled: true,
  vibe_api_enabled: true,
  responsive_web_edit_tweet_api_enabled: true,
  graphql_is_translatable_rweb_tweet_is_translatable_enabled: true,
  view_counts_everywhere_api_enabled: true,
  longform_notetweets_consumption_enabled: true,
  tweet_awards_web_tipping_enabled: false,
  freedom_of_speech_not_reach_fetch_enabled: true,
  standardized_nudges_misinfo: true,
  tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled: false,
  interactive_text_enabled: true,
  responsive_web_text_conversations_enabled: false,
  longform_notetweets_rich_text_read_enabled: true,
  responsive_web_enhance_cards_enabled: false,
};

// Возвращает { tweets, cursorBottom }. Все твиты в выдаче закладок —
// сохранённые, поэтому принудительно ставим bookmarked: true (иначе кнопка
// «закладка» неактивна и её нажатие пыталось бы добавить твит повторно).
export async function getBookmarks(cursor) {
  const variables = { count: 50, includePromotedContent: false };
  if (cursor) variables.cursor = cursor;
  const data = await graphqlGet(
    Q.bookmarks.id,
    Q.bookmarks.name,
    variables,
    FEATURES,
  );
  const { tweets, cursorBottom } = extractTimelineEntries(data);
  for (const tweet of tweets) tweet.bookmarked = true;
  return { tweets, cursorBottom };
}
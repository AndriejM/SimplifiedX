import { graphqlGet } from "./client.js";
import { Q } from "./queries.js";
import { parseTweetResult } from "./parse.js";

// TweetDetail: ледер-твит + ответы (с пагинацией по cursor-bottom).
// Структура ответа и формы variables/features сверены с OldTwitter 1.9.12
// (API.tweet.getV2 / getRepliesV2).

const FEATURES = {
  rweb_lists_timeline_redesign_enabled: false,
  blue_business_profile_image_shape_enabled: true,
  responsive_web_graphql_exclude_directive_enabled: true,
  verified_phone_label_enabled: false,
  creator_subscriptions_tweet_preview_api_enabled: false,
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
  longform_notetweets_inline_media_enabled: false,
  responsive_web_enhance_cards_enabled: false,
};

export async function getTweetDetail(tweetId, cursor) {
  const variables = {
    focalTweetId: tweetId,
    with_rux_injections: false,
    includePromotedContent: false,
    withCommunity: true,
    withQuickPromoteEligibilityTweetFields: true,
    withBirdwatchNotes: true,
    withVoice: true,
    withV2Timeline: true,
  };
  if (cursor) variables.cursor = cursor;
  const data = await graphqlGet(
    Q.tweetDetail.id,
    Q.tweetDetail.name,
    variables,
    FEATURES,
  );
  return parseTweetDetail(data, tweetId);
}

// Разбор ответа TweetDetail:
//   - entry "tweet-<id>"            — ледер-твит;
//   - entry "conversationthread-*"  — ветка: content.items[] (вложенные
//     entry с item.itemContent.tweet_results.result);
//   - entry "cursor-bottom-*"       — курсор следующей страницы ответов;
//   - TimelineTerminateTimeline Bottom — ответы закончились.
export function parseTweetDetail(data, focalId) {
  const instructions =
    data?.data?.threaded_conversation_with_injections_v2?.instructions ?? [];
  const addEntries = instructions.find((i) => Array.isArray(i.entries));
  if (!addEntries) return { tweet: null, replies: [], cursorBottom: null };

  let tweet = null;
  const replies = [];
  let cursorBottom;

  for (const entry of addEntries.entries) {
    const entryId = entry.entryId ?? "";
    if (entryId.startsWith("cursor-bottom-")) {
      cursorBottom = entry.content?.itemContent?.value ?? entry.content?.value;
      continue;
    }
    if (entryId === `tweet-${focalId}`) {
      tweet = parseTweetResult(entry.content?.itemContent?.tweet_results?.result);
      continue;
    }
    if (entryId.startsWith("conversationthread-")) {
      for (const item of entry.content?.items ?? []) {
        const itemId = item.entryId ?? "";
        // Композер и курсоры «показать ещё» внутри ветки пропускаем
        if (itemId.includes("-tweetcomposer-") || itemId.includes("cursor-showmore")) {
          continue;
        }
        const itemContent = item.item?.itemContent;
        if (!itemContent || itemContent.promotedMetadata) continue;
        const reply = parseTweetResult(itemContent.tweet_results?.result);
        if (reply && reply.id !== focalId) replies.push(reply);
      }
    }
  }

  // Fallback: ледер-твит из tweetResultByRestId, если не было entry "tweet-<id>"
  if (!tweet) {
    tweet = parseTweetResult(data?.data?.tweetResultByRestId?.result);
  }

  if (
    instructions.some(
      (i) => i.type === "TimelineTerminateTimeline" && i.direction === "Bottom",
    )
  ) {
    cursorBottom = null;
  }

  return { tweet, replies, cursorBottom };
}
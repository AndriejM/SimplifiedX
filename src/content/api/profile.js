import { graphqlRead } from "./client.js";
import { Q } from "./queries.js";
import { parseTweetResult, extractTimelineEntries } from "./parse.js";
import { t } from "../../shared/i18n.js";

// Профиль (этап 7): UserByScreenName + UserTweets + UserMedia.
//
// Формы сверены с живым X (декабрь 2026) и OldTwitter 1.9.12:
//   UserByScreenName: НОВАЯ схема. variables { screenName (camelCase!),
//     withIdentity, + 2 Relay-провайдера } — без них 422 «must be defined».
//     Ответ: data.user_result_by_screen_name.result (core/profile_bio/
//     relationship_counts/tweet_counts/avatar/verification; legacy почти пуст).
//   UserTweets: variables { userId, count, includePromotedContent,
//     withCommunity, withVoice, withV2Timeline, cursor? }; ответ
//     data.user.result.timeline_v2.timeline.instructions (общий парсер).
//     queryId проверен живьём 2026-12 — работает.
//   UserMedia: variables { userId, count, includePromotedContent:false,
//     withVoice, withV2Timeline, cursor? }; ответ может быть в виде сетки
//     (profile-grid-0 / TimelineAddToModule.moduleItems) либо обычных
//     tweet-* записей — разбираем оба варианта. ВНИМАНИЕ: queryId может
//     требовать обновления (в гостевом тесте 2026-12 отвечал 404).

const USER_FEATURES = {
  blue_business_profile_image_shape_enabled: true,
  responsive_web_graphql_exclude_directive_enabled: true,
  verified_phone_label_enabled: false,
  responsive_web_graphql_skip_user_profile_image_extensions_enabled: false,
  responsive_web_graphql_timeline_navigation_enabled: true,
};

const TWEETS_FEATURES = {
  responsive_web_graphql_exclude_directive_enabled: true,
  verified_phone_label_enabled: false,
  responsive_web_home_pinned_timelines_enabled: true,
  creator_subscriptions_tweet_preview_api_enabled: true,
  responsive_web_graphql_timeline_navigation_enabled: true,
  responsive_web_graphql_skip_user_profile_image_extensions_enabled: false,
  c9s_tweet_anatomy_moderator_badge_enabled: true,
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

const MEDIA_FEATURES = {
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

// Полная модель пользователя для шапки профиля. Отличается от компактной
// parseUserResult наличием bio/статистик/даты регистрации.
//
// Новая схема X (декабрь 2026, queryId UserByScreenName): данные лежат не в
// legacy (он почти пуст), а в core (name/screen_name/created_at_ms),
// profile_bio.description, relationship_counts.{followers,following},
// tweet_counts.tweets, avatar.image_url, verification.is_blue_verified.
// Старая схема (legacy.*) оставлена как fallback — поля читаются через ?? в
// порядке «новое → старое», так что парсер работает с обеими формами.
function parseProfileUser(result) {
  if (!result || typeof result !== "object") return null;
  const legacy = result.legacy ?? {};
  const core = result.core ?? {};
  return {
    id: result.rest_id ?? legacy.id_str ?? null,
    name: core.name ?? legacy.name ?? "",
    screenName: core.screen_name ?? legacy.screen_name ?? "",
    avatarUrl:
      result.avatar?.image_url ?? legacy.profile_image_url_https ?? null,
    verified: !!(
      result.verification?.is_blue_verified ??
      result.is_blue_verified ??
      legacy.verified
    ),
    description: result.profile_bio?.description ?? legacy.description ?? "",
    location: result.location?.location ?? legacy.location ?? "",
    url: legacy.url ? legacy.url.url ?? legacy.url : null,
    // Новая схема: created_at_ms (epoch-миллисекунды); старая: created_at
    // (строка). new Date() принимает оба.
    joined: core.created_at_ms ?? legacy.created_at ?? null,
    followersCount:
      result.relationship_counts?.followers ?? legacy.followers_count ?? 0,
    followingCount:
      result.relationship_counts?.following ?? legacy.friends_count ?? 0,
    tweetsCount: result.tweet_counts?.tweets ?? legacy.statuses_count ?? 0,
    protected: !!(legacy.protected ?? result.protected),
  };
}

// Возвращает модель пользователя по screen_name.
//
// ВАЖНО (схема X, декабрь 2026): текущий queryId UserByScreenName требует
// НОВЫЕ переменные — screenName (camelCase, не screen_name!), withIdentity и
// два Relay-провайдера. Без них X отвечает 422 GRAPHQL_VALIDATION_FAILED
// «must be defined» (проверено живым запросом). Ответ пришёл по новому пути
// data.user_result_by_screen_name.result (старый путь data.user.result
// больше не используется, но оставлен как fallback).
export async function getUserByScreenName(screenName) {
  const body = await graphqlRead(
    Q.userByScreenName.id,
    Q.userByScreenName.name,
    {
      screenName,
      withIdentity: true,
      __relay_internal__pv__xclientsfeaturesappviewercansendmoneyrelayprovider: true,
      __relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider: true,
    },
    USER_FEATURES,
  );
  // Новый путь: data.user_result_by_screen_name.result; старый: data.user.result
  const result =
    body?.data?.user_result_by_screen_name?.result ?? body?.data?.user?.result;
  // Аккаунт недоступен / suspended / blocked — X кладёт текст в result.
  const unavailable =
    result?.unavailable_message?.text ?? result?.message ?? null;
  if (unavailable) throw new Error(unavailable);
  const user = parseProfileUser(result);
  if (!user) throw new Error(t("api.userNotFound"));
  return user;
}

// Твиты пользователя (вкладка «Твиты»).
export async function getUserTweets(userId, cursor = null) {
  const variables = {
    userId,
    count: 20,
    includePromotedContent: true,
    withCommunity: true,
    withVoice: true,
    withV2Timeline: true,
  };
  if (cursor) variables.cursor = cursor;
  const data = await graphqlRead(
    Q.userTweets.id,
    Q.userTweets.name,
    variables,
    TWEETS_FEATURES,
  );
  const { tweets, cursorBottom } = extractTimelineEntries(data);
  return { tweets, cursorBottom };
}

// Медиа пользователя (вкладка «Медиа»). Сетка profile-grid-0 (новая форма)
// либо обычные tweet-* записи (старая). Пагинация по cursor-bottom.
export async function getUserMedia(userId, cursor = null) {
  const variables = {
    userId,
    count: 20,
    includePromotedContent: false,
    withClientEventToken: false,
    withBirdwatchNotes: false,
    withVoice: true,
    withV2Timeline: true,
  };
  if (cursor) variables.cursor = cursor;
  const data = await graphqlRead(
    Q.userMedia.id,
    Q.userMedia.name,
    variables,
    MEDIA_FEATURES,
  );

  const instructions =
    data?.data?.user?.result?.timeline_v2?.timeline?.instructions;
  if (!Array.isArray(instructions)) return { tweets: [], cursorBottom: undefined };

  const addEntries = instructions.find((i) => i.type === "TimelineAddEntries");
  const entries = addEntries?.entries;
  if (!Array.isArray(entries)) return { tweets: [], cursorBottom: undefined };

  const addModule = instructions.find((i) => i.type === "TimelineAddToModule");
  const isGrid =
    entries.some((e) => e.entryId === "profile-grid-0") || !!addModule;

  let tweets = [];
  if (isGrid) {
    // При пагинации элементы приходят в moduleItems, иначе — в profile-grid-0
    const items = cursor
      ? addModule?.moduleItems
      : entries.find((e) => e.entryId === "profile-grid-0")?.content?.items;
    if (Array.isArray(items)) {
      tweets = items
        .filter((e) => typeof e.entryId === "string" && e.entryId.startsWith("profile-grid-0-tweet-"))
        .map((e) => parseTweetResult(e.item?.itemContent?.tweet_results?.result))
        .filter(Boolean);
    }
  }
  if (!tweets.length) {
    // Запасной вариант: обычные tweet-* записи (или сетка не пришлась)
    tweets = entries
      .filter((e) => typeof e.entryId === "string" && e.entryId.startsWith("tweet-"))
      .map((e) => parseTweetResult(e.content?.itemContent?.tweet_results?.result))
      .filter(Boolean);
  }

  const cursorEntry = entries.find(
    (e) => typeof e.entryId === "string" && e.entryId.startsWith("cursor-bottom-"),
  );
  return { tweets, cursorBottom: cursorEntry?.content?.value };
}

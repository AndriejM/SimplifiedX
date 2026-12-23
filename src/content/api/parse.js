// Превращение GraphQL-ответов X в компактную модель Tweet.
//
// Ответы X до сих пор содержат legacy-объекты (обратная совместимость),
// плюс новые поля (core.user_results, avatar, verification, ...).
// Парсер берёт legacy как базу и наслаивает новые поля — как это делает
// OldTwitter (buildUserLegacy/parseTweet).

export function extractTimelineEntries(data) {
  const instructions =
    data?.data?.home?.home_timeline_urt?.instructions ??
    data?.data?.home?.home_timeline_urt?.timeline?.instructions ??
    data?.data?.user?.result?.timeline_v2?.timeline?.instructions ??
    data?.data?.user?.result?.timeline?.instructions ??
    data?.data?.bookmark_timeline_v2?.timeline?.instructions ??
    data?.data?.tweet_result_by_rest_id_result?.result?.timeline?.instructions;

  if (!Array.isArray(instructions)) return { tweets: [], cursorBottom: undefined };
  const addEntries = instructions.find((i) => i.type === "TimelineAddEntries");
  if (!addEntries?.entries) return { tweets: [], cursorBottom: undefined };

  const tweets = [];
  let cursorBottom;
  for (const entry of addEntries.entries) {
    if (typeof entry.entryId === "string" && entry.entryId.startsWith("cursor-bottom-")) {
      cursorBottom = entry.content?.value;
      continue;
    }
    // Реклама (promoted tweets). X недавно начала вставлять её в ответы лент
    // даже при includePromotedContent:false, поэтому рекламные записи
    // просачивались в «Подписки» как твиты не-подписок. Пропускаем их — как
    // уже делает search.js. Признаки рекламы: itemContent.promotedMetadata
    // и/или entryId вида "promoted-tweet-…".
    const itemContent = entry.content?.itemContent;
    if (itemContent?.promotedMetadata) continue;
    if (typeof entry.entryId === "string" && entry.entryId.startsWith("promoted-")) continue;
    const tweet = parseTweetResult(itemContent?.tweet_results?.result);
    if (tweet) tweets.push(tweet);
  }
  return { tweets, cursorBottom };
}

export function parseTweetResult(result) {
  if (!result || typeof result !== "object") return null;
  // Некоторые ответы оборачивают твит: result.tweet
  if (!result.legacy && result.tweet) result = result.tweet;
  if (!result.legacy || !result.core) return null;

  const legacy = result.legacy;
  const user = parseUserResult(result.core.user_results?.result);

  const retweetResult =
    result.retweeted_status_result?.result ?? legacy.retweeted_status_result?.result;

  return {
    id: result.rest_id || legacy.id_str,
    text: legacy.full_text ?? legacy.text ?? "",
    createdAt: legacy.created_at,
    lang: legacy.lang,
    favoriteCount: legacy.favorite_count ?? 0,
    retweetCount: legacy.retweet_count ?? 0,
    replyCount: legacy.reply_count ?? 0,
    favorited: !!legacy.favorited,
    retweeted: !!legacy.retweeted,
    bookmarked: !!legacy.bookmarked,
    user,
    media: extractMedia(legacy),
    quoted: result.quoted_status_result?.result
      ? parseTweetResult(result.quoted_status_result.result)
      : null,
    retweetedStatus: retweetResult ? parseTweetResult(retweetResult) : null,
    isRetweet: !!retweetResult,
  };
}

export function parseUserResult(ur) {
  if (!ur || typeof ur !== "object") return null;
  const legacy = ur.legacy ?? {};
  return {
    id: ur.rest_id || legacy.id_str,
    name: legacy.name ?? ur.core?.name ?? "",
    screenName: legacy.screen_name ?? ur.core?.screen_name ?? "",
    avatarUrl: legacy.profile_image_url_https ?? ur.avatar?.image_url,
    verified: !!(legacy.verified || ur.is_blue_verified || ur.verification?.verified),
    description: legacy.description ?? "",
    following: legacy.following ?? ur.relationship_perspectives?.following,
    followedBy: legacy.followed_by ?? ur.relationship_perspectives?.followed_by,
  };
}

export function extractMedia(legacy) {
  const items = legacy.extended_entities?.media;
  if (!Array.isArray(items)) return [];
  return items.map((m) => ({
    type: m.type, // photo | video | animated_gif
    url: m.media_url_https,
    altText: m.ext_alt_text,
    video: m.video_info
      ? {
          durationMs: m.video_info.duration_millis,
          variants: (m.video_info.variants ?? [])
            .filter((v) => v.content_type === "video/mp4" && v.url)
            .map((v) => ({ url: v.url, bitrate: v.bitrate ?? 0 })),
        }
      : null,
  }));
}

// Legacy-твит (v1.1-формат из globalObjects.tweets в ответах уведомлений)
// → та же модель Tweet, что и из GraphQL. Формы сверены с OldTwitter.
export function parseLegacyTweet(t, users) {
  if (!t || !t.id_str) return null;
  const retweeted = t.retweeted_status
    ? parseLegacyTweet(t.retweeted_status, users)
    : null;
  return {
    id: t.id_str,
    text: t.full_text ?? t.text ?? "",
    createdAt: t.created_at,
    lang: t.lang,
    favoriteCount: t.favorite_count ?? 0,
    retweetCount: t.retweet_count ?? 0,
    replyCount: t.reply_count ?? 0,
    favorited: !!t.favorited,
    retweeted: !!t.retweeted,
    bookmarked: false,
    user: legacyUser(users?.[t.user_id_str]),
    media: extractMedia(t),
    quoted: t.quoted_status
      ? parseLegacyTweet(t.quoted_status, users)
      : null,
    retweetedStatus: retweeted,
    isRetweet: !!retweeted,
  };
}

// Legacy-пользователь (globalObjects.users) → та же модель, что parseUserResult
export function legacyUser(u) {
  if (!u || typeof u !== "object") return null;
  return {
    id: u.id_str,
    name: u.name ?? "",
    screenName: u.screen_name ?? "",
    avatarUrl: u.profile_image_url_https,
    verified: !!(u.verified || u.is_blue_verified),
    following: u.following,
    followedBy: u.followed_by,
  };
}

// Лучшее видео из вариантов (для скачивания и плеера)
export function bestVideoUrl(media) {
  if (!media?.video?.variants?.length) return null;
  return [...media.video.variants].sort((a, b) => b.bitrate - a.bitrate)[0].url;
}
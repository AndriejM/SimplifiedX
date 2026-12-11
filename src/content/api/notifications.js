import { apiGet, apiPost } from "./client.js";
import { parseLegacyTweet, legacyUser } from "./parse.js";

// Уведомления X: REST v2 /i/api/2/notifications/{all,mentions}.json.
//
// Структура ответа (сверено с OldTwitter 1.9.12, API.notifications.get):
//   timeline.instructions[].addEntries.entries:
//     - "cursor-top-*" / "cursor-bottom-*" — курсоры пагинации
//       (content.operation.cursor.value);
//     - "notification-*" — item.content.notification.id указывает на
//       globalObjects.notifications[id];
//     - markEntriesUnreadGreaterThanSortIndex.sortIndex — граница
//       непрочитанных (sortIndex больше неё = unread);
//   globalObjects.notifications[id]:
//     - template.type — like / retweet / follow / reply / mention / ...;
//     - template.aggregateUserActionsV1.fromUsers[].user.id — actors;
//     - template.aggregateUserActionsV1.targetObjects[].tweet.id — целевой
//       твит (для reply/mention — твит, на который ответили/упомянули);
//     - message.text — заголовок (с <a>-разметкой), icon.id — иконка;
//     - timestampMs — timestamp в миллисекундах, СТРОКОЙ (поля created_at
//       в ответе нет);
//   globalObjects.tweets / .users — legacy-объекты (v1.1, tweet_mode=extended).
//
// Строку query-параметров скопировали из OldTwitter — веб-клиент X использует
// те же; count=20 на страницу.

const NOTIFICATION_PARAMS =
  "include_profile_interstitial_type=1&include_blocking=1&include_blocked_by=1" +
  "&include_followed_by=1&include_want_retweets=1&include_mute_edge=1" +
  "&include_can_dm=1&include_can_media_tag=1&include_ext_has_nft_avatar=1" +
  "&include_ext_is_blue_verified=1&include_ext_verified_type=1" +
  "&include_ext_profile_image_shape=1&skip_status=1&cards_platform=Web-12" +
  "&include_cards=1&include_ext_alt_text=true" +
  "&include_ext_limited_action_results=true&include_quote_count=true" +
  "&include_reply_count=1&tweet_mode=extended&include_ext_views=true" +
  "&include_entities=true&include_user_entities=true&include_ext_media_color=true" +
  "&include_ext_media_availability=true" +
  "&include_ext_sensitive_media_warning=true" +
  "&include_ext_trusted_friends_metadata=true&send_error_codes=true" +
  "&simple_quoted_tweet=true&count=20&requestContext=launch" +
  "&ext=mediaStats%2ChighlightedLabel%2ChasNftAvatar%2CvoiceInfo%2CbirdwatchPivot%2CsuperFollowMetadata%2CunmentionInfo%2CeditControl";

// Страница уведомлений: cursor === null — первая страница
export async function getNotifications(cursor, { onlyMentions = false } = {}) {
  const kind = onlyMentions ? "mentions" : "all";
  const url =
    `/i/api/2/notifications/${kind}.json?${NOTIFICATION_PARAMS}` +
    (cursor ? `&cursor=${encodeURIComponent(cursor)}` : "");
  const data = await apiGet(url);
  return parseNotifications(data);
}

// Отметить всё до курсора прочитанным (POST form-urlencoded)
export function markNotificationsRead(cursor) {
  return apiPost(
    "/i/api/2/notifications/all/last_seen_cursor.json",
    { cursor },
    { json: false },
  );
}

export function parseNotifications(data) {
  const instructions = data?.timeline?.instructions ?? [];
  // Инструкция выглядит как { addEntries: { entries: [...] } } —
  // берём вложенный массив (как OldTwitter: find(i => i.addEntries).addEntries.entries)
  const entries = instructions.find((i) => i.addEntries)?.addEntries?.entries;
  if (!Array.isArray(entries)) {
    return { notifications: [], cursorTop: null, cursorBottom: null };
  }

  const markUnread = instructions.find(
    (i) => i.markEntriesUnreadGreaterThanSortIndex,
  );
  const unreadBefore = markUnread
    ? +markUnread.markEntriesUnreadGreaterThanSortIndex.sortIndex
    : Number.POSITIVE_INFINITY;

  const tweets = data?.globalObjects?.tweets ?? {};
  const users = data?.globalObjects?.users ?? {};
  const notifications = [];
  let cursorTop = null;
  let cursorBottom = null;

  for (const entry of entries) {
    const entryId = entry.entryId ?? "";
    if (entryId.startsWith("cursor-top-")) {
      cursorTop = entry.content?.operation?.cursor?.value ?? null;
      continue;
    }
    if (entryId.startsWith("cursor-bottom-")) {
      cursorBottom = entry.content?.operation?.cursor?.value ?? null;
      continue;
    }
    if (!entryId.startsWith("notification-")) continue;

    const notifRef = entry.content?.item?.content?.notification;
    if (!notifRef) continue;
    const n = data?.globalObjects?.notifications?.[notifRef.id];
    if (!n) continue;

    notifications.push(
      parseNotification(n, users, tweets, +entry.sortIndex > unreadBefore),
    );
  }

  return { notifications, cursorTop, cursorBottom };
}

// icon.id → тип (fallback, если template.type отсутствует)
const TYPE_BY_ICON = {
  heart_icon: "like",
  retweet_icon: "retweet",
  person_icon: "follow",
  bell_icon: "bell",
  list_icon: "list",
  recommendation_icon: "recommendation",
  milestone_icon: "milestone",
  lightning_bolt_icon: "bolt",
  bird_icon: "bird",
  security_alert_icon: "security",
};

function parseNotification(n, users, tweets, unread) {
  const template = n.template ?? {};
  const agg = template.aggregateUserActionsV1 ?? {};
  const actorId =
    agg.fromUsers?.[0]?.user?.id ??
    (typeof n.from === "string" ? n.from : null);
  const targetTweetId = agg.targetObjects?.[0]?.tweet?.id ?? null;
  // timestampMs приходит строкой ("1796967412293") — new Date() её не парсит,
  // приводим к числу; created_at — страховка на случай смены схемы API.
  const ts = Number(n.timestampMs ?? n.created_at);

  return {
    id: n.id,
    type: template.type || TYPE_BY_ICON[n.icon?.id] || "other",
    createdAt: Number.isFinite(ts) ? ts : null,
    messageText: stripHtml(n.message?.text),
    user: actorId ? legacyUser(users[actorId]) : null,
    tweet: targetTweetId
      ? parseLegacyTweet(tweets[targetTweetId], users)
      : null,
    unread,
  };
}

// message.text содержит <a>-разметку — снимаем теги и декодируем сущности
function stripHtml(s) {
  return String(s ?? "")
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}
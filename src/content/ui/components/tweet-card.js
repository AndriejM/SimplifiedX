import { h, formatCount, relativeTime } from "../dom.js";
import { bestVideoUrl } from "../../api/parse.js";

// Карточка твита. Этап 0: только отображение (автор, текст, медиа, счётчики).
// Этап 1–2: футер с кнопками (Ответ/Ретвит/Лайк/Закладки) и действиями.

export function tweetCard(tweet) {
  const user = tweet.user ?? {};

  const header = h(
    "div",
    { class: "sx-tweet-header" },
    user.avatarUrl
      ? h("img", { class: "sx-avatar", src: user.avatarUrl, alt: "" })
      : h("div", { class: "sx-avatar sx-avatar--empty" }),
    h(
      "div",
      { class: "sx-tweet-author" },
      h("span", { class: "sx-author-name" }, user.name ?? ""),
      user.verified ? h("span", { class: "sx-verified" }, "✓") : null,
      h("span", { class: "sx-author-handle" }, `@${user.screenName ?? ""}`),
      h("span", { class: "sx-dot" }, "·"),
      h("span", { class: "sx-tweet-time" }, relativeTime(tweet.createdAt)),
    ),
  );

  const text = h("div", { class: "sx-tweet-text" }, tweet.text);

  const media = tweet.media?.length
    ? h(
        "div",
        { class: "sx-tweet-media" },
        ...tweet.media.map((m) =>
          m.type === "photo"
            ? h("img", { class: "sx-media-photo", src: m.url, alt: m.altText ?? "" })
            : h("video", {
                class: "sx-media-video",
                src: bestVideoUrl(m) ?? m.url,
                controls: true,
                muted: true,
              }),
        ),
      )
    : null;

  const quoted = tweet.quoted
    ? h(
        "div",
        { class: "sx-tweet-quoted" },
        h(
          "div",
          { class: "sx-quoted-header" },
          `@${tweet.quoted.user?.screenName ?? ""}`,
        ),
        h("div", { class: "sx-quoted-text" }, tweet.quoted.text),
      )
    : null;

  const footer = h(
    "div",
    { class: "sx-tweet-footer" },
    counter("💬", tweet.replyCount),
    counter("🔁", tweet.retweetCount),
    counter("⭐", tweet.favoriteCount),
  );

  return h(
    "article",
    { class: "sx-tweet", dataset: { id: tweet.id } },
    tweet.isRetweet
      ? h("div", { class: "sx-retweet-label" }, "Вы ретвитнули")
      : null,
    header,
    text,
    media,
    quoted,
    footer,
  );
}

function counter(icon, count) {
  return h(
    "span",
    { class: "sx-counter" },
    h("span", { class: "sx-counter-icon" }, icon),
    h("span", { class: "sx-counter-value" }, formatCount(count)),
  );
}
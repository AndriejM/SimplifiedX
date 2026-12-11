import { h, relativeTime, fullTime } from "../dom.js";
import { t } from "../../../shared/i18n.js";
import { navigate } from "../app.js";
import { toast } from "../toast.js";
import { openComposer } from "./composer.js";
import { favoriteTweet, unfavoriteTweet } from "../../api/actions.js";
import {
  replyIcon,
  retweetIcon,
  heartIcon,
  personIcon,
  bellIcon,
} from "../icons.js";

// Карточка уведомления: иконка типа, заголовок (message.text), время,
// превью целевого твита и быстрые действия («Ответить», «Лайк»).
//
// Клик по карточке открывает страницу твита (если твит есть).
// «Лайк» — оптимистичный: состояние меняется сразу, при ошибке откат
// и тост (та же схема, что в tweet-card).

const TYPE_ICONS = {
  like: heartIcon,
  retweet: retweetIcon,
  follow: personIcon,
  reply: replyIcon,
  mention: replyIcon,
};

const TYPE_ICON_CLASS = {
  like: "sx-ni--like",
  retweet: "sx-ni--retweet",
  follow: "sx-ni--follow",
  reply: "sx-ni--reply",
  mention: "sx-ni--reply",
};

export function notificationCard(n) {
  const iconFn = TYPE_ICONS[n.type] ?? bellIcon;
  const iconClass = TYPE_ICON_CLASS[n.type] ?? "sx-ni--other";

  const header = h(
    "div",
    { class: "sx-notification-header" },
    h("span", { class: "sx-notification-text" }, n.messageText),
    h(
      "span",
      { class: "sx-notification-time", title: fullTime(n.createdAt) },
      n.unread ? h("span", { class: "sx-notification-dot" }) : null,
      relativeTime(n.createdAt),
    ),
  );

  const preview = n.tweet ? tweetPreview(n.tweet) : null;
  const actions = n.tweet ? actionRow(n) : null;

  const card = h(
    "div",
    {
      class: `sx-notification${n.unread ? " sx-notification--unread" : ""}`,
      dataset: { id: n.id },
    },
    h("div", { class: `sx-notification-icon ${iconClass}` }, iconFn()),
    h("div", { class: "sx-notification-body" }, header, preview, actions),
  );

  // Клик по карточке открывает страницу твита (кроме кликов по кнопкам)
  card.addEventListener("click", (e) => {
    if (e.target.closest("button, a")) return;
    if (n.tweet) navigate(`/status/${n.tweet.id}`);
  });

  return card;
}

// Превью целевого твита: автор + текст (ведущие @упоминания сворачиваем,
// как OldTwitter: "@a @b @c текст" → "@a текст")
function tweetPreview(tweet) {
  const user = tweet.user ?? {};
  const text = tweet.text.replace(
    /^(@[\w+]{1,15}\b\s*)((@[\w+]{1,15}\b\s)+)/g,
    "$1",
  );
  return h(
    "div",
    { class: "sx-notification-preview" },
    h(
      "div",
      { class: "sx-notification-preview-author" },
      h("span", { class: "sx-author-name" }, user.name ?? ""),
      user.verified ? h("span", { class: "sx-verified" }, "✓") : null,
      h("span", { class: "sx-author-handle" }, `@${user.screenName ?? ""}`),
    ),
    h("div", { class: "sx-notification-preview-text" }, text),
  );
}

// Быстрые действия: «Ответить» (открыть ветку) и «Лайк» (лайк целевого
// твита прямо из уведомления).
function actionRow(n) {
  const row = h("div", { class: "sx-notification-actions" });

  row.append(
    h(
      "button",
      {
        class: "sx-notification-action",
        title: t("action.reply"),
        onClick: (e) => {
          e.stopPropagation();
          openComposer({
            replyTo: n.tweet.id,
            initialText: n.tweet.user?.screenName
              ? `@${n.tweet.user.screenName} `
              : "",
            preview: {
              kind: "reply",
              screenName: n.tweet.user?.screenName,
              text: n.tweet.text,
            },
          });
        },
      },
      replyIcon(),
      h("span", {}, t("action.reply")),
    ),
    likeButton(n.tweet),
  );

  return row;
}

function likeButton(tweet) {
  let liked = !!tweet.favorited;
  let busy = false;

  const value = h("span", { class: "sx-counter-value" });
  const btn = h(
    "button",
    { class: `sx-notification-action sx-action--fav${liked ? " active" : ""}` },
    heartIcon(),
    value,
  );

  const sync = () => {
    // Счётчик: базовое значение из твита + дельта оптимистичного состояния
    const delta = liked !== tweet.favorited ? (liked ? 1 : -1) : 0;
    value.textContent = String(Math.max(0, tweet.favoriteCount + delta));
    btn.classList.toggle("active", liked);
    btn.title = liked ? t("action.unlike") : t("action.like");
  };
  sync();

  btn.addEventListener("click", async (e) => {
    e.stopPropagation();
    if (busy) return;
    busy = true;
    const prev = liked;
    liked = !liked;
    sync();
    try {
      await (liked ? favoriteTweet(tweet.id) : unfavoriteTweet(tweet.id));
      tweet.favoriteCount = Math.max(
        0,
        tweet.favoriteCount + (liked ? 1 : -1),
      );
      tweet.favorited = liked;
      sync();
    } catch (err) {
      liked = prev;
      sync();
      toast(err.message);
    } finally {
      busy = false;
    }
  });

  return btn;
}
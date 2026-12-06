import { h, formatCount, relativeTime } from "../dom.js";
import { bestVideoUrl } from "../../api/parse.js";
import { navigate } from "../app.js";
import { toast } from "../toast.js";
import { openComposer } from "./composer.js";
import { downloadButton } from "./download-button.js";
import { translateTweet, browserLang } from "../../api/translate.js";
import { replyIcon, retweetIcon, heartIcon, bookmarkIcon } from "../icons.js";
import {
  favoriteTweet,
  unfavoriteTweet,
  retweet,
  unretweet,
  bookmark,
  unbookmark,
  followUser,
  unfollowUser,
  blockUser,
  unblockUser,
} from "../../api/actions.js";

// Карточка твита: автор, текст, медиа, цитата + футер действий
// (Ответ / Ретвит / Лайк / Закладки / меню: подписка, блокировка).
//
// Действия — оптимистичные: UI меняется сразу, при ошибке состояние
// откатывается и показывается тост. Для ретвитов контент и действия
// относятся к оригинальному твиту (retweetedStatus), метка — к автору
// ретвита.

export function tweetCard(tweet, { lead = false } = {}) {
  const inner =
    tweet.isRetweet && tweet.retweetedStatus ? tweet.retweetedStatus : tweet;
  const user = inner.user ?? {};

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
      h("span", { class: "sx-tweet-time" }, relativeTime(inner.createdAt)),
    ),
  );

  const text = h("div", { class: "sx-tweet-text" }, inner.text);

  // Перевод (этап 5): кнопка «Перевести», если язык твита не совпадает
  // с языком браузера. Замена текста на месте + «Показать оригинал».
  const translateBar = h("div", { class: "sx-translate-bar" });
  const tweetLang = inner.lang;
  const uiLang = browserLang();
  const canTranslate = !!tweetLang && tweetLang !== "und" && tweetLang !== uiLang;

  function renderTranslateOffer() {
    translateBar.replaceChildren(
      h(
        "button",
        { class: "sx-translate-btn", onClick: doTranslate },
        `Перевести с ${tweetLang}`,
      ),
    );
  }

  async function doTranslate() {
    const btn = translateBar.querySelector("button");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Переводим...";
    }
    try {
      const res = await translateTweet(inner.id);
      text.replaceChildren(res.text);
      translateBar.replaceChildren(
        h(
          "span",
          { class: "sx-translate-info" },
          `Переведено с ${res.sourceLang ?? tweetLang}`,
        ),
        h(
          "button",
          { class: "sx-translate-btn", onClick: restoreOriginal },
          "Показать оригинал",
        ),
      );
    } catch (err) {
      toast(err.message);
      renderTranslateOffer();
    }
  }

  function restoreOriginal() {
    text.replaceChildren(inner.text);
    renderTranslateOffer();
  }

  if (canTranslate) renderTranslateOffer();

  const media = inner.media?.length
    ? h(
        "div",
        { class: "sx-tweet-media" },
        ...inner.media.map((m, i) =>
          h(
            "div",
            { class: "sx-media-item" },
            m.type === "photo"
              ? h("img", {
                  class: "sx-media-photo",
                  src: m.url,
                  alt: m.altText ?? "",
                })
              : h("video", {
                  class: "sx-media-video",
                  src: bestVideoUrl(m) ?? m.url,
                  controls: true,
                  muted: true,
                }),
            downloadButton(inner.id, user, i, m),
          ),
        ),
      )
    : null;

  const quoted = inner.quoted
    ? h(
        "div",
        { class: "sx-tweet-quoted" },
        h(
          "div",
          { class: "sx-quoted-header" },
          `@${inner.quoted.user?.screenName ?? ""}`,
        ),
        h("div", { class: "sx-quoted-text" }, inner.quoted.text),
      )
    : null;

  const { footer } = actionBar(inner);

  const card = h(
    "article",
    {
      class: `sx-tweet${lead ? " sx-tweet--lead" : ""}`,
      dataset: { id: inner.id },
    },
    tweet.isRetweet
      ? h(
          "div",
          { class: "sx-retweet-label" },
          `${tweet.user?.name ?? "Кто-то"} ретвитнул(а)`,
        )
      : null,
    header,
    text,
    canTranslate ? translateBar : null,
    media,
    quoted,
    footer,
  );

  // Клик по карточке открывает страницу твита (кроме кликов по кнопкам)
  card.addEventListener("click", (e) => {
    if (e.target.closest("button, a, .sx-menu")) return;
    navigate(`/status/${inner.id}`);
  });

  return card;
}

// Футер действий + меню «ещё». Состояние живёт в объекте tweet
// (мутируется оптимистично), DOM обновляется через sync().
function actionBar(tweet) {
  let busy = false;

  const replyBtn = h(
    "button",
    {
      class: "sx-action",
      title: "Ответить",
      onClick: () =>
        openComposer({
          replyTo: tweet.id,
          initialText: tweet.user?.screenName ? `@${tweet.user.screenName} ` : "",
          preview: {
            kind: "reply",
            screenName: tweet.user?.screenName,
            text: tweet.text,
          },
        }),
    },
    replyIcon(),
    h("span", { class: "sx-counter-value" }, formatCount(tweet.replyCount)),
  );

  const rtValue = h("span", { class: "sx-counter-value" });
  const rtBtn = h(
    "button",
    { class: "sx-action sx-action--retweet", onClick: () => toggleRetweet() },
    retweetIcon(),
    rtValue,
  );

  const favValue = h("span", { class: "sx-counter-value" });
  const favBtn = h(
    "button",
    { class: "sx-action sx-action--fav", onClick: () => toggleFavorite() },
    heartIcon(),
    favValue,
  );

  const bkBtn = h(
    "button",
    { class: "sx-action sx-action--bookmark", onClick: () => toggleBookmark() },
    bookmarkIcon(),
  );

  const { menuBtn, menu } = moreMenu(tweet);

  function sync() {
    rtValue.textContent = formatCount(tweet.retweetCount);
    rtBtn.classList.toggle("active", tweet.retweeted);
    rtBtn.title = tweet.retweeted ? "Убрать ретвит" : "Ретвит";
    favValue.textContent = formatCount(tweet.favoriteCount);
    favBtn.classList.toggle("active", tweet.favorited);
    favBtn.title = tweet.favorited ? "Убрать из избранного" : "Нравится";
    bkBtn.classList.toggle("active", tweet.bookmarked);
    bkBtn.title = tweet.bookmarked ? "Убрать из закладок" : "В закладки";
  }
  sync();

  // Оптимистичное выполнение: mutate() применяется сразу и повторно
  // при ошибке (все операции симметричны), поэтому откат — тот же вызов.
  async function optimistic(request, mutate) {
    if (busy) return;
    busy = true;
    mutate();
    sync();
    try {
      await request();
    } catch (err) {
      mutate();
      sync();
      toast(err.message);
    } finally {
      busy = false;
    }
  }

  const toggleFavorite = () =>
    optimistic(
      tweet.favorited ? () => unfavoriteTweet(tweet.id) : () => favoriteTweet(tweet.id),
      () => {
        tweet.favorited = !tweet.favorited;
        tweet.favoriteCount = Math.max(
          0,
          tweet.favoriteCount + (tweet.favorited ? 1 : -1),
        );
      },
    );

  const toggleRetweet = () =>
    optimistic(
      tweet.retweeted ? () => unretweet(tweet.id) : () => retweet(tweet.id),
      () => {
        tweet.retweeted = !tweet.retweeted;
        tweet.retweetCount = Math.max(
          0,
          tweet.retweetCount + (tweet.retweeted ? 1 : -1),
        );
      },
    );

  const toggleBookmark = () =>
    optimistic(
      tweet.bookmarked ? () => unbookmark(tweet.id) : () => bookmark(tweet.id),
      () => {
        tweet.bookmarked = !tweet.bookmarked;
      },
    );

  const footer = h(
    "div",
    { class: "sx-tweet-footer" },
    replyBtn,
    rtBtn,
    favBtn,
    bkBtn,
    menuBtn,
    menu,
  );

  return { footer };
}

// Меню «ещё»: подписка и блокировка. Состояние (following/blocked)
// неизвестно из ленты заранее — ведём локально и обновляем после успеха.
function moreMenu(tweet) {
  const user = tweet.user ?? {};
  const state = {
    following: !!user.following,
    blocked: false,
  };

  const menu = h("div", { class: "sx-menu", hidden: true });

  const menuBtn = h(
    "button",
    {
      class: "sx-action sx-action--more",
      title: "Ещё",
      text: "⋯",
      onClick: (e) => {
        e.stopPropagation();
        menu.hidden ? open() : close();
      },
    },
  );

  function close() {
    menu.hidden = true;
    document.removeEventListener("click", onOutside, true);
  }

  function onOutside(e) {
    if (!menu.contains(e.target) && e.target !== menuBtn) close();
  }

  function open() {
    renderItems();
    menu.hidden = false;
    // Откладываем: иначе текущий клик сразу закрыл бы только что открытое меню
    setTimeout(() => document.addEventListener("click", onOutside, true), 0);
  }

  function item(label, onClick) {
    return h(
      "button",
      {
        class: "sx-menu-item",
        onClick: (e) => {
          e.stopPropagation();
          close();
          onClick();
        },
      },
      label,
    );
  }

  function renderItems() {
    if (!user.id) {
      menu.replaceChildren(item("Нет действий", () => {}));
      return;
    }
    menu.replaceChildren(
      item("Цитировать", quoteTweet),
      item(
        state.following
          ? `Отписаться от @${user.screenName}`
          : `Подписаться на @${user.screenName}`,
        toggleFollow,
      ),
      item(
        state.blocked
          ? `Разблокировать @${user.screenName}`
          : `Заблокировать @${user.screenName}`,
        toggleBlock,
      ),
    );
  }

  function quoteTweet() {
    openComposer({
      quoteUrl: `https://x.com/i/status/${tweet.id}`,
      preview: { kind: "quote", screenName: user.screenName, text: tweet.text },
    });
  }

  async function toggleFollow() {
    if (state.following && !confirm(`Отписаться от @${user.screenName}?`)) {
      return;
    }
    state.following = !state.following;
    user.following = state.following;
    try {
      await (state.following
        ? followUser(user.screenName)
        : unfollowUser(user.screenName));
      toast(state.following ? "Вы подписались" : "Вы отписались", {
        type: "ok",
      });
    } catch (err) {
      state.following = !state.following;
      user.following = state.following;
      toast(err.message);
    }
  }

  async function toggleBlock() {
    if (
      !state.blocked &&
      !confirm(
        `Заблокировать @${user.screenName}? Пользователь не сможет подписаться на вас и смотреть ваши твиты.`,
      )
    ) {
      return;
    }
    state.blocked = !state.blocked;
    try {
      await (state.blocked
        ? blockUser(user.id)
        : unblockUser(user.id));
      toast(state.blocked ? "Пользователь заблокирован" : "Пользователь разблокирован", {
        type: "ok",
      });
    } catch (err) {
      state.blocked = !state.blocked;
      toast(err.message);
    }
  }

  return { menuBtn, menu };
}
import { h, formatCount, relativeTime } from "../dom.js";
import { t } from "../../../shared/i18n.js";
import { bestVideoUrl } from "../../api/parse.js";
import { navigate } from "../app.js";
import { toast } from "../toast.js";
import { createInlineComposerHost } from "./composer.js";
import { downloadButton } from "./download-button.js";
import { translateTweet, browserLang } from "../../api/translate.js";
import {
  replyIcon,
  retweetIcon,
  heartIcon,
  bookmarkIcon,
  translateIcon,
  restoreIcon,
} from "../icons.js";
import {
  favoriteTweet,
  unfavoriteTweet,
  retweet,
  unretweet,
  bookmark,
  unbookmark,
  deleteTweet,
  followUser,
  unfollowUser,
  blockUser,
  unblockUser,
} from "../../api/actions.js";
import { getCurrentUser } from "../../api/user.js";

// Карточка твита: автор, текст, медиа, цитата + футер действий
// (Ответ / Ретвит / Лайк / Закладки / меню: подписка, блокировка,
// удаление — для своих твитов).
//
// Действия — оптимистичные: UI меняется сразу, при ошибке состояние
// откатывается и показывается тост. Для ретвитов контент и действия
// относятся к оригинальному твиту (retweetedStatus), метка — к автору
// ретвита.

export function tweetCard(tweet, { lead = false } = {}) {
  const inner =
    tweet.isRetweet && tweet.retweetedStatus ? tweet.retweetedStatus : tweet;
  const user = inner.user ?? {};

  // Перевод (этап 5): если язык твита не совпадает с языком браузера,
  // в правом верхнем углу карточки — иконка-кнопка. Та же кнопка после
  // перевода возвращает оригинал; строка «Переведено с <lang>» — под текстом.
  const tweetLang = inner.lang;
  const uiLang = browserLang();
  const canTranslate = !!tweetLang && tweetLang !== "und" && tweetLang !== uiLang;

  let translated = false;
  const translateBtn = h("button", {
    class: "sx-translate-btn",
    onClick: (e) => {
      // stopPropagation обязателен: setTranslateState ниже заменяет иконку
      // (replaceChildren) и отцепляет e.target от DOM ещё до того, как клик
      // всплывёт до обработчика карточки. Без остановки guard карточки
      // (e.target.closest("button")) уже не находит кнопку — и клик по иконке
      // открывал твит вместо перевода. Та же защита, что у кнопки скачивания.
      e.stopPropagation();
      if (translated) restoreOriginal();
      else doTranslate();
    },
  });
  const translateInfo = h("div", { class: "sx-translate-info", hidden: true });

  function setTranslateState(state, sourceLang) {
    // "offer" — иконка перевода, "busy" — спиннер, "translated" — возврат
    translateBtn.classList.toggle("sx-translate-btn--busy", state === "busy");
    translateBtn.disabled = state === "busy";
    const title =
      state === "busy"
        ? t("tweet.translating")
        : state === "translated"
          ? t("tweet.showOriginal")
          : t("tweet.translateFrom", { lang: tweetLang });
    translateBtn.title = title;
    translateBtn.setAttribute("aria-label", title);
    translateBtn.replaceChildren(
      state === "translated" ? restoreIcon() : translateIcon(),
    );
    if (state === "translated") {
      translateInfo.textContent = t("tweet.translatedFrom", {
        lang: sourceLang ?? tweetLang,
      });
    }
    translateInfo.hidden = state !== "translated";
  }

  async function doTranslate() {
    setTranslateState("busy");
    try {
      const res = await translateTweet(inner.id);
      text.replaceChildren(res.text);
      translated = true;
      setTranslateState("translated", res.sourceLang);
    } catch (err) {
      toast(err.message);
      setTranslateState("offer");
    }
  }

  function restoreOriginal() {
    text.replaceChildren(inner.text);
    translated = false;
    setTranslateState("offer");
  }

  if (canTranslate) setTranslateState("offer");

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
    canTranslate ? translateBtn : null,
  );

  const text = h("div", { class: "sx-tweet-text" }, inner.text);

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

  // Клик по рамке цитаты открывает САМ цитируемый твит (а не твит
  // с цитированием). stopPropagation — чтобы клик не всплыл до обработчика
  // карточки и не навигировал на inner.id. Возврат «Назад» штатно работает
  // через history.pushState/popstate: цитата → назад → цитирование →
  // назад → лента.
  const quoted = inner.quoted
    ? h(
        "div",
        {
          class: "sx-tweet-quoted",
          onClick: (e) => {
            e.stopPropagation();
            navigate(`/status/${inner.quoted.id}`);
          },
        },
        h(
          "div",
          { class: "sx-quoted-header" },
          `@${inner.quoted.user?.screenName ?? ""}`,
        ),
        h("div", { class: "sx-quoted-text" }, inner.quoted.text),
      )
    : null;

  const { footer, inlineEl } = actionBar(inner, {
    // После удаления твита карточка исчезает из списка (лента/профиль/ответы)
    onDeleted: () => card.remove(),
  });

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
          t("tweet.retweetedBy", {
            name: tweet.user?.name ?? t("tweet.someone"),
          }),
        )
      : null,
    header,
    text,
    canTranslate ? translateInfo : null,
    media,
    quoted,
    footer,
    inlineEl,
  );

  // Клик по карточке открывает страницу твита (кроме кликов по кнопкам и
  // внутри инлайн-композера ответа/цитирования)
  card.addEventListener("click", (e) => {
    if (e.target.closest("button, a, .sx-menu, .sx-inline-composer")) return;
    navigate(`/status/${inner.id}`);
  });

  return card;
}

// Футер действий + меню «ещё». Состояние живёт в объекте tweet
// (мутируется оптимистично), DOM обновляется через sync().
//
// Ответ и цитирование распахивают инлайн-панель композера под футером
// (inlineEl) — модалка осталась только для нового твита.
function actionBar(tweet, { onDeleted } = {}) {
  let busy = false;

  // Инлайн-композер ответа/цитирования (лениво: тело создаётся при первом
  // открытии). Одна панель на карточку; toggle свернёт её при повторном клике.
  const composer = createInlineComposerHost();

  const replyBtn = h(
    "button",
    {
      class: "sx-action",
      title: t("action.reply"),
      onClick: () =>
        composer.toggle("reply", {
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

  const { menuBtn, menu } = moreMenu(tweet, {
    onQuote: () =>
      composer.toggle("quote", {
        quoteUrl: `https://x.com/i/status/${tweet.id}`,
        preview: { kind: "quote", screenName: tweet.user?.screenName, text: tweet.text },
      }),
    onDeleted,
  });

  function sync() {
    rtValue.textContent = formatCount(tweet.retweetCount);
    rtBtn.classList.toggle("active", tweet.retweeted);
    rtBtn.title = tweet.retweeted ? t("action.unretweet") : t("action.retweet");
    favValue.textContent = formatCount(tweet.favoriteCount);
    favBtn.classList.toggle("active", tweet.favorited);
    favBtn.title = tweet.favorited ? t("action.unlike") : t("action.like");
    bkBtn.classList.toggle("active", tweet.bookmarked);
    bkBtn.title = tweet.bookmarked ? t("action.unbookmark") : t("action.bookmark");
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

  return { footer, inlineEl: composer.el };
}

// Меню «ещё»: подписка, блокировка и (для своих твитов) удаление.
// Состояние (following/blocked) неизвестно из ленты заранее — ведём локально
// и обновляем после успеха. Цитирование делегируется наружу через onQuote
// (распахивает инлайн-панель); удаление — через onDeleted (убирает карточку).
//
// Принадлежность твита текущему пользователю определяется асинхронно
// (viewerQuery кэшируется в user.js): до ответа меню рендерится без пункта
// «Удалить», после — перерендеривается, если меню ещё открыто.
function moreMenu(tweet, { onQuote, onDeleted }) {
  const user = tweet.user ?? {};
  const state = {
    following: !!user.following,
    blocked: false,
  };
  let isOwn = false; // твит принадлежит текущему пользователю
  let ownChecked = false; // viewerQuery уже запрашивали для этой карточки

  const menu = h("div", { class: "sx-menu", hidden: true });

  const menuBtn = h(
    "button",
    {
      class: "sx-action sx-action--more",
      title: t("action.more"),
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

  async function open() {
    renderItems();
    menu.hidden = false;
    // Откладываем: иначе текущий клик сразу закрыл бы только что открытое меню
    setTimeout(() => document.addEventListener("click", onOutside, true), 0);
    // Принадлежность твита — асинхронно; если viewerQuery уже был (кэш),
    // ответ придёт тем же микрозадачей и меню перерендерится сразу.
    if (!ownChecked && user.id) {
      ownChecked = true;
      try {
        const viewer = await getCurrentUser();
        isOwn = !!viewer && viewer.id === user.id;
      } catch {
        /* нет сессии/ошибка — кнопка удаления не показывается */
      }
      if (!menu.hidden) renderItems();
    }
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
      menu.replaceChildren(item(t("action.noActions"), () => {}));
      return;
    }
    const items = [
      item(t("action.quote"), quoteTweet),
      item(
        state.following
          ? t("action.unfollow", { user: user.screenName })
          : t("action.follow", { user: user.screenName }),
        toggleFollow,
      ),
      item(
        state.blocked
          ? t("action.unblock", { user: user.screenName })
          : t("action.block", { user: user.screenName }),
        toggleBlock,
      ),
    ];
    // Удаление доступно только для своих твитов (как в оригинальном X)
    if (isOwn) items.push(item(t("action.delete"), deleteTweetAction));
    menu.replaceChildren(...items);
  }

  function quoteTweet() {
    onQuote();
  }

  async function toggleFollow() {
    if (
      state.following &&
      !confirm(t("action.confirmUnfollow", { user: user.screenName }))
    ) {
      return;
    }
    state.following = !state.following;
    user.following = state.following;
    try {
      await (state.following
        ? followUser(user.screenName)
        : unfollowUser(user.screenName));
      toast(state.following ? t("toast.followed") : t("toast.unfollowed"), {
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
      !confirm(t("action.confirmBlock", { user: user.screenName }))
    ) {
      return;
    }
    state.blocked = !state.blocked;
    try {
      await (state.blocked
        ? blockUser(user.id)
        : unblockUser(user.id));
      toast(state.blocked ? t("toast.blocked") : t("toast.unblocked"), {
        type: "ok",
      });
    } catch (err) {
      state.blocked = !state.blocked;
      toast(err.message);
    }
  }

  async function deleteTweetAction() {
    if (!confirm(t("action.confirmDelete"))) return;
    try {
      await deleteTweet(tweet.id);
      toast(t("toast.deleted"), { type: "ok" });
      onDeleted?.();
    } catch (err) {
      toast(err.message);
    }
  }

  return { menuBtn, menu };
}
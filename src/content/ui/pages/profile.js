import { h, formatCount } from "../dom.js";
import { t } from "../../../shared/i18n.js";
import { tweetCard } from "../components/tweet-card.js";
import { getUserByScreenName, getUserTweets, getUserMedia } from "../../api/profile.js";
import { navigate } from "../app.js";

// Страница «Профиль» (этап 7): шапка пользователя + вкладки «Твиты» /
// «Медиа» с бесконечным скроллом.
//
// Загружаем пользователя по screen_name (получаем id), затем вкладки
// тянут UserTweets / UserMedia по userId. Смена вкладки сбрасывает список
// и cursor; generation-счётчик отбрасывает устаревшие ответы.

export function renderProfile(root, { screenName }) {
  const status = h("p", { class: "sx-status sx-muted" }, t("profile.loading"));
  root.append(h("h1", { class: "sx-page-title" }, t("profile.title")), status);

  (async () => {
    let user;
    try {
      user = await getUserByScreenName(screenName);
    } catch (err) {
      status.textContent = t("common.error", { message: err.message });
      return;
    }
    status.remove();
    root.append(renderHeader(user), buildTabsAndList(user));
  })();
}

function renderHeader(user) {
  const joined = user.joined ? new Date(user.joined) : null;
  const joinedStr =
    joined && !Number.isNaN(joined.getTime())
      ? joined.toLocaleDateString(undefined, { month: "long", year: "numeric" })
      : null;

  return h(
    "div",
    { class: "sx-profile-header" },
    user.avatarUrl
      ? h("img", { class: "sx-avatar sx-avatar--xl", src: user.avatarUrl, alt: "" })
      : h("div", { class: "sx-avatar sx-avatar--xl sx-avatar--empty" }),
    h(
      "div",
      { class: "sx-profile-header-body" },
      h(
        "div",
        { class: "sx-profile-name-row" },
        h("span", { class: "sx-profile-name" }, user.name),
        user.verified ? h("span", { class: "sx-verified" }, "✓") : null,
        user.protected ? h("span", { class: "sx-profile-locked sx-muted" }, t("profile.locked")) : null,
      ),
      h("div", { class: "sx-author-handle" }, `@${user.screenName}`),
      user.description
        ? h("div", { class: "sx-profile-bio" }, user.description)
        : null,
      h(
        "div",
        { class: "sx-profile-meta sx-muted" },
        user.location ? h("span", {}, user.location) : null,
        joinedStr ? h("span", {}, t("profile.joined", { date: joinedStr })) : null,
      ),
      h(
        "div",
        { class: "sx-profile-stats" },
        h("span", {}, h("b", {}, formatCount(user.tweetsCount)), ` ${t("profile.tweets")}`),
        h("span", {}, h("b", {}, formatCount(user.followingCount)), ` ${t("profile.following")}`),
        h("span", {}, h("b", {}, formatCount(user.followersCount)), ` ${t("profile.followers")}`),
      ),
    ),
  );
}

// Вкладки «Твиты» / «Медиа» + список с бесконечным скроллом.
function buildTabsAndList(user) {
  const tabs = h("div", { class: "sx-tabs" });
  const status = h("p", { class: "sx-status sx-muted" });
  const list = h("div", { class: "sx-tweet-list" });
  const sentinelHint = h("span", {});
  const sentinel = h("div", { class: "sx-sentinel" }, sentinelHint);

  let activeTab = "tweets";
  let cursor = null;
  let loading = false;
  let sentinelVisible = false;
  let generation = 0;
  let mediaCount = 0; // число ячеек медиа-сетки (для счётчика статуса)

  const observer = new IntersectionObserver(
    (entries) => {
      sentinelVisible = entries[0].isIntersecting;
      maybeLoadMore();
    },
    { rootMargin: "600px 0px" },
  );
  observer.observe(sentinel);

  function maybeLoadMore() {
    if (sentinelVisible && sentinel.isConnected && cursor && !loading) {
      load(true);
    }
  }

  function renderTabs() {
    const defs = [
      { key: "tweets", labelKey: "profile.tabTweets" },
      { key: "media", labelKey: "profile.tabMedia" },
    ];
    tabs.replaceChildren(
      ...defs.map(({ key, labelKey }) =>
        h(
          "button",
          {
            class: `sx-tab${key === activeTab ? " active" : ""}`,
            onClick: () => {
              if (activeTab === key) return;
              activeTab = key;
              cursor = null;
              mediaCount = 0;
              list.replaceChildren();
              renderTabs();
              load(false);
            },
          },
          t(labelKey),
        ),
      ),
    );
  }

  // Медиа-сетка: добавляет ячейки медиа из твитов в постоянный grid
  // (фото — img, видео — плэйховер). Счётчик ячеек ведёт mediaCount.
  function appendMedia(tweets) {
    let grid = list.querySelector(".sx-media-grid");
    if (!grid) {
      grid = h("div", { class: "sx-media-grid" });
      list.append(grid);
    }
    for (const tweet of tweets) {
      for (const m of tweet.media ?? []) {
        const isVideo = m.type === "video" || m.type === "animated_gif";
        grid.append(
          h(
            "button",
            {
              class: "sx-media-grid-cell",
              onClick: () => navigate(`/status/${tweet.id}`),
              title: tweet.text,
            },
            h("img", {
              class: "sx-media-grid-img",
              src: m.url,
              alt: m.altText ?? "",
              loading: "lazy",
            }),
            isVideo ? h("span", { class: "sx-media-grid-play" }, "▶") : null,
          ),
        );
        mediaCount++;
      }
    }
  }

  async function load(append) {
    if (append && loading) return;
    const gen = ++generation;
    loading = true;
    sentinelHint.textContent = append ? t("common.loading") : "";
    status.textContent = append ? "" : t("profile.loadingFeed");
    try {
      const loader = activeTab === "media" ? getUserMedia : getUserTweets;
      const { tweets, cursorBottom } = await loader(user.id, cursor);
      if (gen !== generation) return;
      cursor = cursorBottom;
      if (!append) {
        list.replaceChildren();
        mediaCount = 0;
      }
      if (activeTab === "media") {
        appendMedia(tweets);
        status.textContent = mediaCount
          ? t("profile.shownCount", { count: mediaCount })
          : t("profile.none");
      } else {
        list.append(...tweets.map(tweetCard));
        status.textContent = tweets.length
          ? t("profile.shownCount", { count: list.children.length })
          : t("profile.none");
      }
    } catch (err) {
      if (gen !== generation) return;
      status.textContent = t("common.error", { message: err.message });
    } finally {
      if (gen === generation) {
        loading = false;
        sentinelHint.textContent = "";
        maybeLoadMore();
      }
    }
  }

  renderTabs();
  const wrap = h("div", {}, tabs, status, list, sentinel);
  load(false);
  return wrap;
}

import { h } from "../dom.js";
import { t } from "../../../shared/i18n.js";
import { tweetCard } from "../components/tweet-card.js";
import { getBookmarks } from "../../api/bookmarks.js";

// Страница «Закладки»: сохранённые твиты, бесконечный скролл по
// cursor-bottom. Схема та же, что у ленты (pages/home.js), но без вкладок.

export function renderBookmarks(root) {
  let cursor = null;
  let loading = false;
  let sentinelVisible = false;
  let generation = 0;

  const status = h("p", { class: "sx-status sx-muted" });
  const list = h("div", { class: "sx-tweet-list" });
  const sentinelHint = h("span", {});
  const sentinel = h("div", { class: "sx-sentinel" }, sentinelHint);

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

  async function load(append) {
    if (append && loading) return;
    const gen = ++generation;
    loading = true;
    sentinelHint.textContent = append ? t("common.loading") : "";
    status.textContent = append ? "" : t("bookmarks.loading");
    try {
      const { tweets, cursorBottom } = await getBookmarks(cursor);
      if (gen !== generation) return;
      cursor = cursorBottom;
      if (!append) list.replaceChildren();
      list.append(...tweets.map(tweetCard));
      status.textContent = tweets.length
        ? t("bookmarks.shownCount", { count: list.children.length })
        : t("bookmarks.none");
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

  root.append(
    h("h1", { class: "sx-page-title" }, t("bookmarks.title")),
    status,
    list,
    sentinel,
  );
  load(false);
}
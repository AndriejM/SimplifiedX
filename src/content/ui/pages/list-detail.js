import { h } from "../dom.js";
import { t } from "../../../shared/i18n.js";
import { tweetCard } from "../components/tweet-card.js";
import { getListTweets } from "../../api/lists.js";

// Страница «Список» (этап 7): твиты списка с бесконечным скроллом.
// Название списка берём из query (?name=...) — его передала страница
// /lists, лишний запрос за названием не нужен.

export function renderListDetail(root, { id }) {
  const params = new URLSearchParams(location.search);
  const name = (params.get("name") ?? "").trim();

  root.append(
    h("h1", { class: "sx-page-title" }, name || t("lists.detailTitle")),
  );

  const status = h("p", { class: "sx-status sx-muted" });
  const list = h("div", { class: "sx-tweet-list" });
  const sentinelHint = h("span", {});
  const sentinel = h("div", { class: "sx-sentinel" }, sentinelHint);
  root.append(status, list, sentinel);

  let cursor = null;
  let loading = false;
  let sentinelVisible = false;
  let generation = 0;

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
    status.textContent = append ? "" : t("lists.loadingTweets");
    try {
      const { tweets, cursorBottom } = await getListTweets(id, cursor);
      if (gen !== generation) return;
      cursor = cursorBottom;
      if (!append) list.replaceChildren();
      list.append(...tweets.map(tweetCard));
      status.textContent = tweets.length
        ? t("lists.shownCount", { count: list.children.length })
        : t("lists.noneTweets");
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

  load(false);
}

import { h } from "../dom.js";
import { t } from "../../../shared/i18n.js";
import { tweetCard } from "../components/tweet-card.js";
import { userCard } from "../components/user-card.js";
import { searchTimeline, SEARCH_PRODUCTS } from "../../api/search.js";
import { navigate } from "../app.js";

// Страница «Поиск» (этап 7): поле ввода, вкладки «Топ/Актуальные/Люди»,
// смешанная выдача (твиты + пользователи), бесконечный скролл.
//
// Запрос берётся из URL (?q=...). Смена вкладки — состояние компонента
// (перезапуск поиска с другим product). Ключ кеша страницы включает query
// string, поэтому разные запросы — разные страницы.

export function renderSearch(root) {
  const params = new URLSearchParams(location.search);
  const query = (params.get("q") ?? "").trim();

  // --- Поле ввода ---
  const input = h("input", {
    class: "sx-search-input",
    type: "text",
    placeholder: t("search.placeholder"),
    value: query,
    "aria-label": t("search.placeholder"),
  });
  const form = h(
    "form",
    {
      class: "sx-search-form",
      onSubmit: (e) => {
        e.preventDefault();
        const q = input.value.trim();
        if (q) navigate(`/search?q=${encodeURIComponent(q)}`);
      },
    },
    input,
    h("button", { class: "sx-search-submit", type: "submit" }, t("search.submit")),
  );

  root.append(
    h("h1", { class: "sx-page-title" }, t("search.title")),
    form,
  );

  if (!query) {
    root.append(h("p", { class: "sx-status sx-muted" }, t("search.prompt")));
    return;
  }

  // --- Вкладки product ---
  let activeProduct = "top"; // ключ SEARCH_PRODUCTS
  const tabs = h("div", { class: "sx-tabs" });

  // --- Список результатов ---
  const status = h("p", { class: "sx-status sx-muted" });
  const list = h("div", { class: "sx-tweet-list" });
  const sentinelHint = h("span", {});
  const sentinel = h("div", { class: "sx-sentinel" }, sentinelHint);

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

  function renderTabs() {
    tabs.replaceChildren(
      ...Object.keys(SEARCH_PRODUCTS).map((key) =>
        h(
          "button",
          {
            class: `sx-tab${key === activeProduct ? " active" : ""}`,
            onClick: () => {
              if (activeProduct === key) return;
              activeProduct = key;
              cursor = null;
              list.replaceChildren();
              renderTabs();
              load(false);
            },
          },
          t(`search.product.${key}`),
        ),
      ),
    );
  }

  function renderItem(item) {
    return item.kind === "tweet" ? tweetCard(item.tweet) : userCard(item.user);
  }

  async function load(append) {
    if (append && loading) return;
    const gen = ++generation;
    loading = true;
    sentinelHint.textContent = append ? t("common.loading") : "";
    status.textContent = append ? "" : t("search.loading");
    try {
      const { items, cursorBottom } = await searchTimeline(
        query,
        SEARCH_PRODUCTS[activeProduct],
        cursor,
      );
      if (gen !== generation) return;
      cursor = cursorBottom;
      if (!append) list.replaceChildren();
      list.append(...items.map(renderItem));
      status.textContent = items.length
        ? t("search.shownCount", { count: list.children.length })
        : t("search.none");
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
  root.append(tabs, status, list, sentinel);
  load(false);
}
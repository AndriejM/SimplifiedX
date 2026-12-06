import { h } from "../dom.js";
import { tweetCard } from "../components/tweet-card.js";
import { getFollowingTimeline, getForYouTimeline } from "../../api/timeline.js";

// Страница «Лента» — smoke-тест этапа 0:
// проверка всего конвейера (блокировка оригинала → API-клиент → аутентификация
// → парсинг → рендер). Этап 1 превратит её в полноценную ленту с вкладками,
// бесконечным скроллом и футером действий.

const FEEDS = {
  following: { label: "Подписки", load: getFollowingTimeline },
  forYou: { label: "Для тебя", load: getForYouTimeline },
};

export function renderHome(root) {
  let activeFeed = "following";
  let cursor = null;
  let loading = false;

  const status = h("p", { class: "sx-status sx-muted" });
  const list = h("div", { class: "sx-tweet-list" });
  const tabs = h("div", { class: "sx-tabs" });
  const loadMore = h(
    "button",
    { class: "sx-button", onClick: () => load(true) },
    "Загрузить ещё",
  );

  function renderTabs() {
    tabs.replaceChildren(
      ...Object.entries(FEEDS).map(([key, feed]) =>
        h(
          "button",
          {
            class: `sx-tab${key === activeFeed ? " active" : ""}`,
            onClick: () => {
              if (activeFeed === key) return;
              activeFeed = key;
              cursor = null;
              list.replaceChildren();
              renderTabs();
              load(false);
            },
          },
          feed.label,
        ),
      ),
    );
  }

  async function load(append) {
    if (loading) return;
    loading = true;
    loadMore.disabled = true;
    status.textContent = append ? "Загрузка..." : "Загрузка ленты...";
    try {
      const { tweets, cursorBottom } = await FEEDS[activeFeed].load(cursor);
      cursor = cursorBottom;
      if (!append) list.replaceChildren();
      list.append(...tweets.map(tweetCard));
      status.textContent = tweets.length
        ? `Показано твитов: ${list.children.length}`
        : "Твитов нет";
      loadMore.hidden = !cursorBottom;
    } catch (err) {
      status.textContent = `Ошибка: ${err.message}`;
    } finally {
      loading = false;
      loadMore.disabled = false;
    }
  }

  renderTabs();
  root.append(
    h("h1", { class: "sx-page-title" }, "Лента"),
    tabs,
    status,
    list,
    loadMore,
  );
  load(false);
}
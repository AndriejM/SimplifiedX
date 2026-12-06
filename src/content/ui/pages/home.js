import { h } from "../dom.js";
import { tweetCard } from "../components/tweet-card.js";
import { getFollowingTimeline, getForYouTimeline } from "../../api/timeline.js";

// Страница «Лента»: вкладки «Подписки» / «Для тебя»,
// бесконечный скролл по cursor-bottom.

const FEEDS = {
  following: { label: "Подписки", load: getFollowingTimeline },
  forYou: { label: "Для тебя", load: getForYouTimeline },
};

export function renderHome(root) {
  let activeFeed = "following";
  let cursor = null;
  let loading = false;
  let sentinelVisible = false;
  // Счётчик поколений: переключение вкладки инвалидирует уже запущенные,
  // но не завершившиеся запросы (иначе их ответ попадёт в список другой
  // вкладки). Та же схема, что в pages/notifications.js.
  let generation = 0;

  const status = h("p", { class: "sx-status sx-muted" });
  const list = h("div", { class: "sx-tweet-list" });
  const tabs = h("div", { class: "sx-tabs" });
  const sentinelHint = h("span", {});
  const sentinel = h("div", { class: "sx-sentinel" }, sentinelHint);

  // Бесконечный скролл: когда sentinel у нижнего края экрана (с запасом
  // rootMargin) и есть cursor-bottom — грузим следующую страницу.
  // sentinelVisible + вызов в finally обрабатывают случай, когда первая
  // страница не заполнила экран (повторного события IntersectionObserver
  // не будет).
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
    // Догрузку блокируем, если уже грузим; свежую загрузку (вкладки/первый
    // вход) — нет: она инвалидирует предыдущую через gen.
    if (append && loading) return;
    const gen = ++generation;
    loading = true;
    sentinelHint.textContent = append ? "Загрузка..." : "";
    status.textContent = append ? "" : "Загрузка ленты...";
    try {
      const { tweets, cursorBottom } = await FEEDS[activeFeed].load(cursor);
      if (gen !== generation) return; // устаревший ответ — отбрасываем
      cursor = cursorBottom;
      if (!append) list.replaceChildren();
      list.append(...tweets.map(tweetCard));
      status.textContent = tweets.length
        ? `Показано твитов: ${list.children.length}`
        : "Твитов нет";
    } catch (err) {
      if (gen !== generation) return;
      status.textContent = `Ошибка: ${err.message}`;
    } finally {
      if (gen === generation) {
        loading = false;
        sentinelHint.textContent = "";
        maybeLoadMore();
      }
    }
  }

  renderTabs();
  root.append(
    h("h1", { class: "sx-page-title" }, "Лента"),
    tabs,
    status,
    list,
    sentinel,
  );
  load(false);
}
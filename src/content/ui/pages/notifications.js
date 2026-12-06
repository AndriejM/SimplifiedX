import { h } from "../dom.js";
import { t } from "../../../shared/i18n.js";
import { notificationCard } from "../components/notification-card.js";
import { getNotifications, markNotificationsRead } from "../../api/notifications.js";

// Страница «Уведомления»: вкладки «Все» / «Упоминания»,
// бесконечный скролл по cursor-bottom.
//
// После первой загрузки вкладки «Все» отмечаем уведомления прочитанными
// (last_seen_cursor.json) и снимаем подсветку непрочитанных.

const TABS = {
  all: { labelKey: "notifications.all", onlyMentions: false },
  mentions: { labelKey: "notifications.mentions", onlyMentions: true },
};

export function renderNotifications(root) {
  let activeTab = "all";
  let cursor = null;
  let loading = false;
  let sentinelVisible = false;
  // Счётчик поколений: переключение вкладки/повторный load() инвалидирует
  // уже запущенные (но ещё не завершившиеся) запросы, чтобы их ответ не
  // попал в список другой вкладки. API отвечает несколько секунд, поэтому
  // гонка реальна.
  let generation = 0;

  const status = h("p", { class: "sx-status sx-muted" });
  const list = h("div", { class: "sx-notification-list" });
  const tabs = h("div", { class: "sx-tabs" });
  const sentinelHint = h("span", {});
  const sentinel = h("div", { class: "sx-sentinel" }, sentinelHint);

  // Бесконечный скролл — та же схема, что на ленте (см. pages/home.js)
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
      ...Object.entries(TABS).map(([key, tab]) =>
        h(
          "button",
          {
            class: `sx-tab${key === activeTab ? " active" : ""}`,
            onClick: () => {
              if (activeTab === key) return;
              activeTab = key;
              cursor = null;
              list.replaceChildren();
              renderTabs();
              load(false);
            },
          },
          t(tab.labelKey),
        ),
      ),
    );
  }

  async function load(append) {
    // Догрузку (append) блокируем, если уже грузим; свежую загрузку
    // (вкладки/первый вход) — нет, она инвалидирует предыдущую через gen.
    if (append && loading) return;
    const gen = ++generation;
    loading = true;
    sentinelHint.textContent = append ? t("common.loading") : "";
    status.textContent = append ? "" : t("notifications.loading");
    try {
      const { notifications, cursorTop, cursorBottom } =
        await getNotifications(cursor, {
          onlyMentions: TABS[activeTab].onlyMentions,
        });
      if (gen !== generation) return; // устаревший ответ — отбрасываем
      cursor = cursorBottom;
      if (!append) list.replaceChildren();
      list.append(...notifications.map(notificationCard));
      status.textContent = notifications.length ? "" : t("notifications.none");

      // Первая страница «Всех» — отмечаем прочитанными
      if (!append && activeTab === "all" && cursorTop) {
        markAsRead(cursorTop);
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

  // Отметка прочитанным: best-effort. После успеха снимаем подсветку
  // непрочитанных на уже отрисованных карточках.
  async function markAsRead(topCursor) {
    try {
      await markNotificationsRead(topCursor);
      for (const card of list.querySelectorAll(".sx-notification--unread")) {
        card.classList.remove("sx-notification--unread");
        card.querySelector(".sx-notification-dot")?.remove();
      }
    } catch {
      /* не критично: подсветка уйдёт после перезагрузки страницы */
    }
  }

  renderTabs();
  root.append(
    h("h1", { class: "sx-page-title" }, t("notifications.title")),
    tabs,
    status,
    list,
    sentinel,
  );
  load(false);
}
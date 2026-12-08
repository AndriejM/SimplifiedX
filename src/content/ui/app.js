import { h } from "./dom.js";
import { t, tPlural } from "../../shared/i18n.js";
import { renderHome } from "./pages/home.js";
import { renderTweetPage } from "./pages/tweet.js";
import { renderNotifications } from "./pages/notifications.js";
import { renderBookmarks } from "./pages/bookmarks.js";
import { renderSearch } from "./pages/search.js";
import { renderProfile } from "./pages/profile.js";
import { renderLists } from "./pages/lists.js";
import { renderListDetail } from "./pages/list-detail.js";
import { renderSettings } from "./pages/settings.js";
import { openComposer } from "./components/composer.js";
import { syncActiveDownloads } from "../downloads.js";
import { externalIcon } from "./icons.js";
import { urlWithOriginal } from "../block-original.js";
import { saveScroll, restoreScroll } from "../scroll-memory.js";
import {
  startNotificationPolling,
  markNotificationsSeen,
  onNotificationBadgeChange,
  getNotificationBadgeCount,
} from "../notification-badge.js";

// Оболочка приложения: боковая навигация + область контента + роутер.
// Оригинальный клиент X заблокирован, поэтому навигация полностью наша:
// ссылки перехватываются, history.pushState + перерисовка.
//
// Кеш страниц (keep-alive): каждая страница рендерится в собственный
// контейнер, который запоминается вместе с позицией скролла. При возврате
// контейнер просто возвращается в DOM — без повторного запроса и спиннера.
// Записи живут PAGE_CACHE_TTL_MS, затем страница перерисовывается заново
// (свежесть); общее число записей ограничено PAGE_CACHE_MAX (вытеснение
// давно не посещавшихся).

const routes = {
  "/": { render: renderHome },
  "/home": { render: renderHome },
  "/notifications": { render: renderNotifications },
  "/bookmarks": { render: renderBookmarks },
  "/search": { render: renderSearch },
  "/lists": { render: renderLists },
  "/lists/:id": {
    render: (root, params) => renderListDetail(root, params),
  },
  "/settings": { render: renderSettings },
  "/status/:id": {
    render: (root, params) => renderTweetPage(root, params.id),
  },
  "/user/:screenName": {
    render: (root, params) => renderProfile(root, params),
  },
};

// Сколько времени запись кеша считается свежей (иначе — перерисовка)
const PAGE_CACHE_TTL_MS = 5 * 60 * 1000;
// Максимум хранимых страниц (вытесняем давно не посещавшиеся)
const PAGE_CACHE_MAX = 30;

// key (путь) -> { container, scrollY, at }
const pageCache = new Map();
let activeKey = null;

// Сопоставление пути с маршрутом: точное совпадение или шаблон с :param
function matchRoute(path) {
  if (routes[path]) return { route: routes[path], params: {} };
  for (const [pattern, route] of Object.entries(routes)) {
    if (!pattern.includes(":")) continue;
    const patParts = pattern.split("/").filter(Boolean);
    const pathParts = path.split("/").filter(Boolean);
    if (patParts.length !== pathParts.length) continue;
    const params = {};
    let matched = true;
    for (let i = 0; i < patParts.length; i++) {
      if (patParts[i].startsWith(":")) {
        params[patParts[i].slice(1)] = decodeURIComponent(pathParts[i]);
      } else if (patParts[i] !== pathParts[i]) {
        matched = false;
        break;
      }
    }
    if (matched) return { route, params };
  }
  return { route: routes["/"], params: {} };
}

let navigateFn = null;
let rerenderFn = null;
let popstateHandler = null;
// Отписка от счётчика новых уведомлений (перевешивается при перемонтировании)
let unsubBadge = null;

export function navigate(path) {
  navigateFn?.(path);
}

// Инвалидация кеша страниц (например, после публикации твита: лента
// должна показать новый твит). Если среди сброшенных страниц есть
// активная — она перерисовывается заново (с свежим запросом).
export function invalidatePages(paths) {
  let activeInvalidated = false;
  for (const path of paths) {
    if (pageCache.delete(path) && path === activeKey) activeInvalidated = true;
  }
  if (activeInvalidated) {
    // Снимаем activeKey, иначе render() выйдет по раннему возврату
    // «та же страница — ничего не делаем»
    activeKey = null;
    rerenderFn?.();
  }
}

export function mountApp() {
  // Повторный монтаж (смена языка) — убираем предыдущую оболочку и её
  // слушатель popstate, иначе их накопилось бы несколько. Кеш страниц
  // сбрасываем: контейнеры старой оболочки уже удалены из DOM.
  document.getElementById("sx-root")?.remove();
  if (popstateHandler) window.removeEventListener("popstate", popstateHandler);
  unsubBadge?.();
  pageCache.clear();
  activeKey = null;

  const root = h("div", { id: "sx-root" });

  const navLink = (path, labelKey, ...extra) =>
    h(
      "a",
      {
        href: path,
        class: "sx-nav-link",
        dataset: { path },
        onClick: (e) => {
          e.preventDefault();
          navigate(path);
        },
      },
      t(labelKey),
      ...extra,
    );

  // Бейдж с количеством новых уведомлений на ссылке «Уведомления» —
  // заполняется из notification-badge.js (таймер опроса там же).
  const notifBadge = h("span", { class: "sx-nav-badge", hidden: true });

  const updateNotifBadge = (count) => {
    if (count > 0) {
      notifBadge.textContent = count > 99 ? "99+" : String(count);
      notifBadge.title = tPlural("notifications.newBadge", count, {
        count,
      });
      notifBadge.hidden = false;
    } else {
      notifBadge.hidden = true;
    }
  };

  const composeBtn = h(
    "button",
    { class: "sx-compose-btn", onClick: () => openComposer({}) },
    t("composer.button"),
  );

  // Сквозной переключатель интерфейсов: открывает оригинальный X на том же
  // URL (с ?original=true). Запоминание позиции — в scroll-memory.
  const uiToggleBtn = h(
    "button",
    {
      class: "sx-ui-toggle",
      title: t("ui.toggleTitle"),
      onClick: () => {
        saveScroll();
        location.href = urlWithOriginal();
      },
    },
    externalIcon(),
    t("ui.toOriginal"),
  );

  const nav = h(
    "nav",
    { class: "sx-nav" },
    h("div", { class: "sx-logo" }, "Simplified X"),
    composeBtn,
    navLink("/", "nav.feed"),
    navLink("/notifications", "nav.notifications", notifBadge),
    navLink("/bookmarks", "nav.bookmarks"),
    navLink("/lists", "nav.lists"),
    navLink("/search", "nav.search"),
    navLink("/settings", "nav.settings"),
    uiToggleBtn,
  );

  const main = h("main", { class: "sx-main" });
  root.append(nav, main);
  document.body.append(root);

  // Бейдж уведомлений: подписка на обновления + текущее значение (например,
  // при перемонтировании из-за смены языка счётчик уже мог быть nonzero).
  unsubBadge = onNotificationBadgeChange(updateNotifBadge);
  updateNotifBadge(getNotificationBadgeCount());

  const updateNav = (path) => {
    for (const link of nav.querySelectorAll(".sx-nav-link")) {
      const linkPath = link.dataset.path;
      const active =
        linkPath === "/"
          ? path === "/" || path === "/home"
          : // точное совпадение или подстраница (напр. /lists/:id → «Списки»)
            linkPath === path || path.startsWith(linkPath + "/");
      link.classList.toggle("active", active);
    }
  };

  const render = () => {
    const path = location.pathname === "/home" ? "/" : location.pathname;
    // Открытие страницы уведомлений — отмечаем всё просмотренным: сбрасываем
    // бейдж (в этой вкладке и, через storage, в остальных).
    if (path === "/notifications") markNotificationsSeen();
    const { route, params } = matchRoute(path);
    // Ключ кеша включает query string: разные запросы поиска — разные
    // страницы (иначе /search?q=cat и /search?q=dog делили бы одну запись).
    // Для остальных страниц search пуст, ключ совпадает с путём.
    const key = location.search ? path + location.search : path;

    // Та же страница — ничего не перерисовываем (keep-alive)
    if (key === activeKey) {
      updateNav(path);
      return;
    }

    // Сохраняем скролл уходящей страницы
    if (activeKey !== null) {
      const entry = pageCache.get(activeKey);
      if (entry) entry.scrollY = window.scrollY;
    }

    const entry = pageCache.get(key);
    const fresh = entry && Date.now() - entry.at < PAGE_CACHE_TTL_MS;

    if (fresh) {
      // Возвращаем сохранённый контейнер (без повторного запроса)
      pageCache.delete(key);
      pageCache.set(key, entry); // LRU: обновляем порядок использования
      main.replaceChildren(entry.container);
      requestAnimationFrame(() => window.scrollTo(0, entry.scrollY));
    } else {
      // Первая visit или кеш протух — рендерим заново в свой контейнер
      if (entry) pageCache.delete(key);
      const container = h("div", { class: "sx-page" });
      main.replaceChildren(container);
      route.render(container, params);
      pageCache.set(key, { container, scrollY: 0, at: Date.now() });
      window.scrollTo(0, 0);
      // Вернулись из оригинального интерфейса — best-effort возвращаем
      // позицию прокрутки, с которой уходили (контент грузится асинхронно).
      restoreScroll();
    }

    activeKey = key;
    evictPageCache();
    updateNav(path);
  };

  navigateFn = (path) => {
    // Сравниваем с полным текущим URL (путь + query), иначе переход на тот
    // же запрос поиска плодил бы дубли в истории.
    const current = location.pathname + location.search;
    if (path !== current) history.pushState(null, "", path);
    render();
  };

  rerenderFn = render;
  popstateHandler = render;
  window.addEventListener("popstate", popstateHandler);
  render();
  // Скачивание, начавшееся до перезагрузки страницы, должно снова
  // показаться «идущим» на соответствующих кнопках (этап 6).
  syncActiveDownloads();
  // Таймер проверки новых уведомлений (бейдж в навигации).
  startNotificationPolling();
}

// Вытеснение старых записей кеша (активную страницу не трогаем).
function evictPageCache() {
  while (pageCache.size > PAGE_CACHE_MAX) {
    let evicted = false;
    for (const key of pageCache.keys()) {
      if (key !== activeKey) {
        pageCache.delete(key);
        evicted = true;
        break;
      }
    }
    if (!evicted) break; // осталась только активная страница
  }
}
import { h } from "./dom.js";
import { renderHome } from "./pages/home.js";
import { renderTweetPage } from "./pages/tweet.js";
import { renderNotifications } from "./pages/notifications.js";
import { openComposer } from "./components/composer.js";
import { syncActiveDownloads } from "../downloads.js";

// Оболочка приложения: боковая навигация + область контента + роутер.
// Оригинальный клиент X заблокирован, поэтому навигация полностью наша:
// ссылки перехватываются, history.pushState + перерисовка.

const routes = {
  "/": { render: renderHome },
  "/home": { render: renderHome },
  "/notifications": { render: renderNotifications },
  "/status/:id": {
    render: (root, params) => renderTweetPage(root, params.id),
  },
};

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

export function navigate(path) {
  navigateFn?.(path);
}

export function mountApp() {
  const root = h("div", { id: "sx-root" });

  const navLink = (path, label) =>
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
      label,
    );

  const composeBtn = h(
    "button",
    { class: "sx-compose-btn", onClick: () => openComposer({}) },
    "Написать",
  );

  const nav = h(
    "nav",
    { class: "sx-nav" },
    h("div", { class: "sx-logo" }, "Simplified X"),
    composeBtn,
    navLink("/", "Лента"),
    navLink("/notifications", "Уведомления"),
  );

  const main = h("main", { class: "sx-main" });
  root.append(nav, main);
  document.body.append(root);

  const render = () => {
    const path = location.pathname === "/home" ? "/" : location.pathname;
    const { route, params } = matchRoute(path);
    main.replaceChildren();
    route.render(main, params);
    window.scrollTo(0, 0);
    for (const link of nav.querySelectorAll(".sx-nav-link")) {
      const linkPath = link.dataset.path;
      const active =
        linkPath === "/" ? path === "/" || path === "/home" : linkPath === path;
      link.classList.toggle("active", active);
    }
  };

  navigateFn = (path) => {
    if (path !== location.pathname) history.pushState(null, "", path);
    render();
  };

  window.addEventListener("popstate", render);
  render();
  // Скачивание, начавшееся до перезагрузки страницы, должно снова
  // показаться «идущим» на соответствующих кнопках (этап 6).
  syncActiveDownloads();
}
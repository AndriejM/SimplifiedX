import { h } from "./dom.js";
import { renderHome } from "./pages/home.js";

// Оболочка приложения: боковая навигация + область контента + роутер.
// Оригинальный клиент X заблокирован, поэтому навигация полностью наша:
// ссылки перехватываются, history.pushState + перерисовка.

const routes = {
  "/": { render: renderHome },
  "/home": { render: renderHome },
  "/notifications": {
    render: (root) =>
      root.append(
        h("h1", { class: "sx-page-title" }, "Уведомления"),
        h("p", { class: "sx-muted" }, "Страница уведомлений появится на этапе 3."),
      ),
  },
};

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

  const nav = h(
    "nav",
    { class: "sx-nav" },
    h("div", { class: "sx-logo" }, "Simplified X"),
    navLink("/", "Лента"),
    navLink("/notifications", "Уведомления"),
  );

  const main = h("main", { class: "sx-main" });
  root.append(nav, main);
  document.body.append(root);

  const render = () => {
    const path = location.pathname === "/home" ? "/" : location.pathname;
    const route = routes[path] ?? routes["/"];
    main.replaceChildren();
    route.render(main);
    for (const link of nav.querySelectorAll(".sx-nav-link")) {
      link.classList.toggle("active", link.dataset.path === path);
    }
  };

  navigateFn = (path) => {
    if (path !== location.pathname) history.pushState(null, "", path);
    render();
  };

  window.addEventListener("popstate", render);
  render();
}
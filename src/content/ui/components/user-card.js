import { h } from "../dom.js";
import { navigate } from "../app.js";

// Карточка пользователя (результаты поиска «Люди», будущие списки).
// Клик ведёт на профиль /user/:screenName.

export function userCard(user) {
  const handle = `@${user.screenName ?? ""}`;
  return h(
    "a",
    {
      class: "sx-user-card",
      href: `/user/${encodeURIComponent(user.screenName ?? "")}`,
      onClick: (e) => {
        e.preventDefault();
        navigate(`/user/${encodeURIComponent(user.screenName ?? "")}`);
      },
    },
    user.avatarUrl
      ? h("img", { class: "sx-avatar sx-avatar--lg", src: user.avatarUrl, alt: "" })
      : h("div", { class: "sx-avatar sx-avatar--lg sx-avatar--empty" }),
    h(
      "div",
      { class: "sx-user-card-body" },
      h(
        "div",
        { class: "sx-user-card-name" },
        h("span", { class: "sx-author-name" }, user.name ?? ""),
        user.verified ? h("span", { class: "sx-verified" }, "✓") : null,
      ),
      h("div", { class: "sx-author-handle" }, handle),
      user.description
        ? h("div", { class: "sx-user-card-bio sx-muted" }, user.description)
        : null,
    ),
  );
}

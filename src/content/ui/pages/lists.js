import { h, formatCount } from "../dom.js";
import { t } from "../../../shared/i18n.js";
import { getMyLists } from "../../api/lists.js";
import { navigate } from "../app.js";

// Страница «Списки» (этап 7): список списков пользователя. Клик по списку
// ведёт на /lists/:id (таймлайн списка). Имя списка передаём в query,
// чтобы на странице списка не делать лишний запрос за названием.

export function renderLists(root) {
  const status = h("p", { class: "sx-status sx-muted" }, t("lists.loading"));
  const list = h("div", { class: "sx-lists" });
  root.append(
    h("h1", { class: "sx-page-title" }, t("lists.title")),
    status,
    list,
  );

  (async () => {
    let lists;
    try {
      lists = await getMyLists();
    } catch (err) {
      status.textContent = t("common.error", { message: err.message });
      return;
    }
    status.remove();
    if (!lists.length) {
      list.append(h("p", { class: "sx-muted" }, t("lists.none")));
      return;
    }
    for (const l of lists) list.append(listCard(l));
  })();
}

function listCard(l) {
  const href = `/lists/${encodeURIComponent(l.id)}?name=${encodeURIComponent(l.name)}`;
  return h(
    "a",
    {
      class: "sx-list-card",
      href,
      onClick: (e) => {
        e.preventDefault();
        navigate(href);
      },
    },
    h(
      "div",
      { class: "sx-list-card-body" },
      h("div", { class: "sx-list-card-name" }, l.name || t("lists.untitled")),
      l.description
        ? h("div", { class: "sx-list-card-desc sx-muted" }, l.description)
        : null,
      l.memberCount != null
        ? h(
            "div",
            { class: "sx-list-card-meta sx-muted" },
            t("lists.memberCount", { count: formatCount(l.memberCount) }),
          )
        : null,
    ),
  );
}

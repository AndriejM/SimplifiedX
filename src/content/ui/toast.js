import { h } from "./dom.js";

// Минимальные тосты: ошибки действий и подтверждения.
// Контейнер создаётся лениво и живёт всё время сессии на странице.

export function toast(message, { type = "error", timeout = 4000 } = {}) {
  let container = document.querySelector(".sx-toasts");
  if (!container) {
    container = h("div", { class: "sx-toasts" });
    document.body.append(container);
  }
  const el = h("div", { class: `sx-toast sx-toast--${type}` }, message);
  container.append(el);
  setTimeout(() => {
    el.classList.add("sx-toast--hide");
    setTimeout(() => el.remove(), 300);
  }, timeout);
}
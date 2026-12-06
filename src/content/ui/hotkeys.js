import { h } from "./dom.js";
import { t } from "../../shared/i18n.js";
import { navigate } from "./app.js";
import { openComposer } from "./components/composer.js";

// Горячие клавиши (этап 7).
//
// Схемы «g, затем буква» (как в Gmail): "g" переводит в режим ожидания
// перехода (~1 сек), следующая буква открывает страницу. Одинарные:
//   n  — новый твит,  ?  — справка,  Esc — закрыть окно (в самих окнах).
//
// Шорткаты не срабатывают при наборе текста (input/textarea/contenteditable)
// и при открытом модальном окне (? работает как переключатель справки).

// "g <буква>" → путь
const GO_KEYS = {
  h: "/",
  n: "/notifications",
  b: "/bookmarks",
  s: "/settings",
};

// Список для окна справки: [клавиши, ключ описания]
const SHORTCUTS = [
  ["n", "hotkeys.newTweet"],
  ["g h", "hotkeys.goHome"],
  ["g n", "hotkeys.goNotifications"],
  ["g b", "hotkeys.goBookmarks"],
  ["g s", "hotkeys.goSettings"],
  ["?", "hotkeys.help"],
  ["Esc", "common.close"],
];

let pendingGo = false;
let pendingTimer = null;
let help = null; // { close } открытого окна справки или null

export function initHotkeys() {
  document.addEventListener("keydown", onKeyDown, true);
}

function isTypingTarget(e) {
  const el = e.target;
  if (!el || !el.tagName) return false;
  return (
    el.tagName === "INPUT" ||
    el.tagName === "TEXTAREA" ||
    el.tagName === "SELECT" ||
    el.isContentEditable === true
  );
}

function onKeyDown(e) {
  if (isTypingTarget(e)) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;

  // "?" — переключатель справки (закрыть, если открыта; открыть, если нет
  // других модальных окон)
  if (e.key === "?") {
    e.preventDefault();
    if (help) help.close();
    else if (!document.querySelector(".sx-modal-backdrop")) openHelp();
    return;
  }

  // С открытым модальным окном остальные шорткаты не срабатывают
  if (document.querySelector(".sx-modal-backdrop")) return;

  const key = e.key.toLowerCase();

  if (pendingGo) {
    const target = GO_KEYS[key];
    clearPending();
    if (target) {
      e.preventDefault();
      navigate(target);
    }
    return;
  }

  if (key === "g") {
    pendingGo = true;
    clearTimeout(pendingTimer);
    pendingTimer = setTimeout(clearPending, 1000);
    return;
  }

  if (key === "n") {
    e.preventDefault();
    openComposer({});
  }
}

function clearPending() {
  pendingGo = false;
  clearTimeout(pendingTimer);
  pendingTimer = null;
}

// Окно справки со списком шорткатов (стили переиспользуют .sx-modal).
function openHelp() {
  const modal = h(
    "div",
    { class: "sx-modal sx-help-modal", role: "dialog", ariaModal: "true" },
    h(
      "div",
      { class: "sx-modal-header" },
      h("span", { class: "sx-modal-title" }, t("hotkeys.title")),
      h("button", {
        class: "sx-modal-close",
        text: "✕",
        title: t("common.close"),
        onClick: () => close(),
      }),
    ),
    h(
      "div",
      { class: "sx-modal-body sx-help-body" },
      ...SHORTCUTS.map(([keys, descKey]) =>
        h(
          "div",
          { class: "sx-help-row" },
          h("kbd", { class: "sx-kbd" }, keys),
          h("span", { class: "sx-help-desc" }, t(descKey)),
        ),
      ),
    ),
  );

  const backdrop = h("div", { class: "sx-modal-backdrop" }, modal);
  document.body.append(backdrop);

  function close() {
    backdrop.remove();
    document.removeEventListener("keydown", onKeydown, true);
    if (help?.close === close) help = null;
  }

  function onKeydown(e) {
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
    }
  }

  document.addEventListener("keydown", onKeydown, true);
  backdrop.addEventListener("mousedown", (e) => {
    if (e.target === backdrop) close();
  });

  help = { close };
}
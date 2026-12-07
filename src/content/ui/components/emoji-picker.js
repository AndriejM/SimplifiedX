import { h } from "../dom.js";
import { t } from "../../../shared/i18n.js";
import { smileIcon } from "../icons.js";
import { EMOJI_GROUPS } from "../emoji-data.js";

// Пикер эмодзи для композера: кнопка-смайлик + попап с вкладками категорий
// и сеткой эмодзи (форма сверена с OldTwitter: кнопка рядом с кнопкой
// «Добавить медиа», попап с выбором смайлов).
//
// Клик по эмодзи вызывает onPick(эмодзи) — вставка в позицию курсора
// textarea на стороне композера; попап остаётся открытым для серии
// вставок и закрывается кликом вне, повторным кликом по кнопке или Escape
// (Escape обрабатывает композер: сначала пикер, затем модалка).
//
// Попап — ребёнок .sx-modal и позиционируется абсолютно над футером:
// внутри .sx-modal-body (overflow-y: auto) он обрезался бы прокруткой.

export function createEmojiPicker({ onPick }) {
  let open = false;
  let activeGroup = 0;

  const tabsEl = h("div", { class: "sx-emoji-tabs" });
  const gridEl = h("div", { class: "sx-emoji-grid" });

  const popup = h(
    "div",
    {
      class: "sx-emoji-popup",
      hidden: true,
      role: "dialog",
      "aria-label": t("composer.addEmoji"),
    },
    tabsEl,
    gridEl,
  );

  const button = h(
    "button",
    {
      class: "sx-composer-emoji-btn",
      type: "button",
      title: t("composer.addEmoji"),
      "aria-label": t("composer.addEmoji"),
      onClick: toggle,
    },
    smileIcon(),
  );

  function renderTabs() {
    tabsEl.replaceChildren(
      ...EMOJI_GROUPS.map((group, i) =>
        h("button", {
          class:
            "sx-emoji-tab" + (i === activeGroup ? " sx-emoji-tab--active" : ""),
          type: "button",
          text: t(`emoji.cat.${group.id}`),
          title: t(`emoji.cat.${group.id}`),
          onClick: () => {
            if (activeGroup === i) return;
            activeGroup = i;
            renderTabs();
            renderGrid();
          },
        }),
      ),
    );
  }

  function renderGrid() {
    gridEl.replaceChildren(
      ...EMOJI_GROUPS[activeGroup].emojis.split(" ").map((emoji) =>
        h("button", {
          class: "sx-emoji-item",
          type: "button",
          text: emoji,
          title: emoji,
          onClick: () => onPick(emoji),
        }),
      ),
    );
  }

  function show() {
    if (open) return;
    open = true;
    popup.hidden = false;
    renderTabs();
    renderGrid();
    document.addEventListener("mousedown", onDocMousedown, true);
  }

  function hide() {
    if (!open) return;
    open = false;
    popup.hidden = true;
    document.removeEventListener("mousedown", onDocMousedown, true);
  }

  function toggle() {
    if (open) hide();
    else show();
  }

  // Клик вне попапа закрывает пикер; саму кнопку не трогаем — её
  // переключение обрабатывает onClick кнопки (toggle).
  function onDocMousedown(e) {
    if (!popup.contains(e.target) && !button.contains(e.target)) hide();
  }

  return { button, popup, toggle, hide, isOpen: () => open };
}

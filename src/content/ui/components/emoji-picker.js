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
// Попап позиционируется абсолютно ПОД кнопкой (открывается вниз от кнопки
// активации, не закрывая поле ввода). Якорь — ближайший .sx-modal (модалка:
// попап — её ребёнок, внутри .sx-modal-body с overflow-y: auto он обрезался
// бы прокруткой) либо .sx-composer (инлайн-режим: попап — ребёнок тела
// композера, которое и служит якорем).

export function createEmojiPicker({ onPick }) {
  let open = false;
  let activeGroup = 0;
  let scrollHostEl = null; // контейнер прокрутки тела модалки (для пересчёта позиции)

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
    position();
    document.addEventListener("mousedown", onDocMousedown, true);
    scrollHostEl = button.closest(".sx-modal-body");
    scrollHostEl?.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
  }

  function hide() {
    if (!open) return;
    open = false;
    popup.hidden = true;
    document.removeEventListener("mousedown", onDocMousedown, true);
    scrollHostEl?.removeEventListener("scroll", position, true);
    scrollHostEl = null;
    window.removeEventListener("resize", position);
  }

  // Позиция привязана к кнопке: попап открывается вниз от неё (top/left —
  // относительно якоря: .sx-modal в модалке или .sx-composer в инлайн-режиме,
  // оба position: relative). Высота ограничивается свободным местом до низа
  // вьюпорта, чтобы на коротких окнах попап не выпадал за границу браузера;
  // если и минимальной высоты под кнопкой не хватает — попап прижимается
  // вверх (всё равно целиком видим). Пересчитывается при прокрутке тела
  // модалки и ресайзе окна.
  function position() {
    const anchor = button.closest(".sx-modal") ?? button.closest(".sx-composer");
    if (!anchor) return;
    const b = button.getBoundingClientRect();
    const m = anchor.getBoundingClientRect();
    const gap = 6; // зазор под кнопкой
    const margin = 8; // запас до края вьюпорта

    // 1) Высота: не больше 320px и не больше места под кнопкой
    // (сетка сжимается: min-height: 0 + overflow-y: auto)
    const below = window.innerHeight - b.bottom - gap - margin;
    popup.style.maxHeight = `${Math.max(120, Math.min(320, below))}px`;

    // 2) Вертикаль: под кнопкой, но целиком во вьюпорте
    const h = popup.offsetHeight;
    let top = b.bottom + gap;
    const maxTop = window.innerHeight - h - margin;
    if (top > maxTop) top = Math.max(m.top + margin, maxTop);

    popup.style.top = `${Math.round(top - m.top)}px`;
    popup.style.left = `${Math.round(b.left - m.left)}px`;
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

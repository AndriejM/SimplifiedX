// SVG-иконки действий.
//
// Почему не эмодзи: эмодзи рисуются цветными глифами, и CSS color над
// ними не работает — активное состояние кнопки (лайк/закладка/ретвит)
// оставалось незаметным. SVG с fill="currentColor" наследует цвет из CSS.

const NS = "http://www.w3.org/2000/svg";

function icon(path) {
  const span = document.createElement("span");
  span.className = "sx-action-icon";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "20");
  svg.setAttribute("height", "20");
  svg.setAttribute("fill", "currentColor");
  svg.setAttribute("aria-hidden", "true");
  const p = document.createElementNS(NS, "path");
  p.setAttribute("d", path);
  svg.append(p);
  span.append(svg);
  return span;
}

// Ответ (пузырь)
export const replyIcon = () =>
  icon("M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z");

// Ретвит (две стрелки)
export const retweetIcon = () =>
  icon("M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z");

// Лайк (сердце)
export const heartIcon = () =>
  icon(
    "M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z",
  );

// Закладка
export const bookmarkIcon = () =>
  icon("M17 3H7c-1.1 0-2 .9-2 2v16l7-3 7 3V5c0-1.1-.9-2-2-2z");

// Подписчик (человек)
export const personIcon = () =>
  icon(
    "M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z",
  );

// Колокол (выделенные/системные уведомления)
export const bellIcon = () =>
  icon(
    "M12 22c1.1 0 2-.9 2-2h-4c0 1.1.89 2 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z",
  );

// Скачивание (стрелка вниз на черту) — кнопка на медиа (этап 6)
export const downloadIcon = () =>
  icon("M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z");

// Галочка (скачивание завершено)
export const checkIcon = () =>
  icon("M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z");

// Фото (рамка с горой и солнцем) — кнопка медиа в композере (этап 4)
export const photoIcon = () =>
  icon(
    "M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z",
  );

// Смайлик (улыбающееся лицо) — кнопка эмодзи в композере
export const smileIcon = () =>
  icon(
    "M11.99 2C6.47 2 2 6.48 2 12s4.47 10 10 10 10-4.48 10-10S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm3.5-9c.83 0 1.5-.67 1.5-1.5S16.33 8 15.5 8 14 8.67 14 9.5s.67 1.5 1.5 1.5zm-7 0c.83 0 1.5-.67 1.5-1.5S9.33 8 8.5 8 7 8.67 7 9.5 7.67 11 8.5 11zm3.5 6.5c2.33 0 4.31-1.46 5.11-3.5H6.89c.8 2.04 2.78 3.5 5.11 3.5z",
  );

// Переход в оригинальный интерфейс (стрелка из прямоугольника) —
// кнопка переключения интерфейсов в навигации
export const externalIcon = () =>
  icon(
    "M19 19H5V5h7V3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z",
  );
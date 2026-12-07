// Плавающая кнопка на оригинальном интерфейсе X (?original=true).
//
// Здесь оригинальный клиент работает как обычно (мы его скрипты не
// блокируем), но в углу экрана висит наша кнопка — «сквозной» переключатель
// обратно в интерфейс плагина. Стили — в app.css (.sx-original-toggle),
// класс единственный, чужому CSS X не мешает.

import { h } from "./ui/dom.js";
import { t, initI18n } from "../shared/i18n.js";
import { getSettings } from "../shared/settings.js";
import { urlWithoutOriginal } from "./block-original.js";
import { saveScroll, restoreScroll } from "./scroll-memory.js";

export function mountOriginalToggle() {
  // Кнопку вешаем после DOMContentLoaded и дожидаемся настроек — иначе
  // подпись успела бы мелькнуть на языке по умолчанию.
  const domReady =
    document.readyState === "loading"
      ? new Promise((resolve) =>
          document.addEventListener("DOMContentLoaded", resolve, { once: true }),
        )
      : Promise.resolve();

  domReady
    .then(() => getSettings().catch(() => null))
    .then((settings) => {
      initI18n(settings);
      appendButton();
      // Вернуться на место, с которого ушли в оригинальный интерфейс
      // (best-effort: лента X грузится асинхронно).
      restoreScroll();
    });
}

function appendButton() {
  const btn = h(
    "button",
    {
      class: "sx-original-toggle",
      title: t("ui.toggleTitle"),
      onClick: () => {
        saveScroll();
        location.href = urlWithoutOriginal();
      },
    },
    t("ui.backToPlugin"),
  );
  document.body.append(btn);
}
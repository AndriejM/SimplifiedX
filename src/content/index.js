import "./styles/app.css";
import { shouldReplaceUi, blockOriginalScripts } from "./block-original.js";
import { mountApp } from "./ui/app.js";
import { initHotkeys } from "./ui/hotkeys.js";
import {
  getSettings,
  getSettingsSync,
  onSettingsChange,
} from "../shared/settings.js";
import { initI18n, getLanguage, resolveLanguage } from "../shared/i18n.js";

// Точка входа контент-скрипта (document_start).
// ?original=true — escape hatch: не трогаем страницу, оставляем оригинальный X.
if (shouldReplaceUi()) {
  // Блокировку запускаем сразу (MutationObserver работает и до появления body),
  // а монтирование откладываем: до DOMContentLoaded body ещё null, а до чтения
  // настроек неизвестны язык и тема (иначе была бы вспышка чужой темы/языка).
  blockOriginalScripts();

  // Настройки грузим сразу (document_start): <html> существует уже сейчас,
  // поэтому палитру можно применить до появления body — это уменьшает
  // «вспышку» неверной темы при загрузке.
  const settingsReady = getSettings().catch(() => null);

  settingsReady.then((settings) => {
    if (settings) {
      initI18n(settings);
      applyTheme(settings.theme);
    }
  });

  const start = () => {
    settingsReady.then((settings) => {
      if (settings) {
        initI18n(settings);
        applyTheme(settings.theme);
      } else {
        // storage недоступен — запускаемся с настройками по умолчанию
        initI18n(null);
        applyTheme("auto");
      }
      mountApp();
      initHotkeys();

      // Реакция на изменения настроек (эта страница, другая вкладка,
      // options-страница): тема применяется сразу, смена языка — перерисовкой.
      onSettingsChange((next) => {
        applyTheme(next.theme);
        if (resolveLanguage(next.language) !== getLanguage()) {
          initI18n(next);
          mountApp();
        }
      });

      // Смена системной схемы при теме "auto" — перерисовываем палитру.
      matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
        if (getSettingsSync().theme === "auto") applyTheme("auto");
      });
    });
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
}

// Тема: на <html> ставится атрибут data-sx-theme со значением "light"|"dark"
// (разрешённое, т.е. "auto" уже раскрыт по системной схеме). По нему CSS
// выбирает палитру (см. app.css).
function applyTheme(theme) {
  const resolved =
    theme === "auto"
      ? matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light"
      : theme;
  // Вызывается и в document_start — на случай, если <html> ещё не готов,
  // молча пропускаем (тема применится при следующем вызове/монтировании).
  if (document.documentElement) document.documentElement.dataset.sxTheme = resolved;
}
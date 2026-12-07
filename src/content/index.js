import "./styles/app.css";
import {
  shouldReplaceUi,
  hasOriginalParam,
  isExcludedPath,
  blockOriginalScripts,
} from "./block-original.js";
import { mountOriginalToggle } from "./original-toggle.js";
import { mountApp } from "./ui/app.js";
import { initHotkeys } from "./ui/hotkeys.js";
import {
  getSettings,
  getSettingsSync,
  onSettingsChange,
  DEFAULT_SETTINGS,
} from "../shared/settings.js";
import { initI18n, getLanguage, resolveLanguage } from "../shared/i18n.js";

// Точка входа контент-скрипта (document_start).
// ?original=true — escape hatch: оригинальный X работает как обычно,
// но с нашей плавающей кнопкой возврата в интерфейс плагина.
if (shouldReplaceUi()) {
  // Атрибут-скоуп для CSS: глобальные правила (скрытие оригинального
  // клиента, фон, шрифты) применяются только когда активен наш интерфейс.
  // Ставится синхронно — до первой отрисовки; на ?original=true его нет,
  // и оригинальный X остаётся нетронутым.
  if (document.documentElement) document.documentElement.dataset.sxApp = "1";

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
      applyLayout(settings);
    }
  });

  const start = () => {
    settingsReady.then((settings) => {
      if (settings) {
        initI18n(settings);
        applyTheme(settings.theme);
        applyLayout(settings);
      } else {
        // storage недоступен — запускаемся с настройками по умолчанию
        initI18n(null);
        applyTheme("auto");
        applyLayout(DEFAULT_SETTINGS);
      }
      mountApp();
      initHotkeys();

      // Реакция на изменения настроек (эта страница, другая вкладка,
      // options-страница): тема и раскладка применяются сразу, смена языка —
      // перерисовкой.
      onSettingsChange((next) => {
        applyTheme(next.theme);
        applyLayout(next);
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
} else if (hasOriginalParam() && !isExcludedPath()) {
  // ?original=true — оригинальный X, но с нашей плавающей кнопкой возврата
  // в интерфейс плагина (сквозной переключатель интерфейсов).
  mountOriginalToggle();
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

// Раскладка: размер шрифта карточки и ширина колонки контента задаются
// CSS-переменными на <html> (см. app.css). Значения — в пикселях.
function applyLayout(settings) {
  if (!document.documentElement) return;
  document.documentElement.style.setProperty(
    "--sx-card-font",
    `${settings.cardFont}px`,
  );
  document.documentElement.style.setProperty(
    "--sx-feed-width",
    `${settings.feedWidth}px`,
  );
}
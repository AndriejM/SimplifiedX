import { h } from "../dom.js";
import { t } from "../../../shared/i18n.js";
import {
  getSettingsSync,
  saveSettings,
  THEMES,
  LANGUAGE_PREFS,
} from "../../../shared/settings.js";

// Экран настроек (этап 7): тема оформления и язык интерфейса.
//
// Изменения сразу сохраняются в chrome.storage; применение (тема/язык)
// выполняет глобальный обработчик в content/index.js, чтобы настройки
// синхронизировались и между вкладками.

// Подписи вариантов темы: ключи settings.themeAuto/Light/Dark
const THEME_LABEL_KEYS = {
  auto: "settings.themeAuto",
  light: "settings.themeLight",
  dark: "settings.themeDark",
};

// Антонимы для языка: названия на своём языке (не переводятся)
const LANGUAGE_LABELS = {
  en: "English",
  ru: "Русский",
};

export function renderSettings(root) {
  const settings = getSettingsSync();

  const themeGroup = segmented({
    name: "sx-setting-theme",
    options: THEMES.map((value) => ({ value, label: t(THEME_LABEL_KEYS[value]) })),
    selected: settings.theme,
    onChange: (value) => saveSettings({ theme: value }),
  });

  const languageGroup = segmented({
    name: "sx-setting-language",
    options: LANGUAGE_PREFS.map((value) => ({
      value,
      label: value === "auto" ? t("settings.languageAuto") : LANGUAGE_LABELS[value],
    })),
    selected: settings.language,
    onChange: (value) => saveSettings({ language: value }),
  });

  const cardFontSlider = slider({
    min: 14,
    max: 40,
    step: 1,
    value: settings.cardFont,
    unit: "px",
    cssVar: "--sx-card-font",
    onChange: (value) => saveSettings({ cardFont: value }),
  });

  const feedWidthSlider = slider({
    min: 480,
    max: 1600,
    step: 20,
    value: settings.feedWidth,
    unit: "px",
    cssVar: "--sx-feed-width",
    onChange: (value) => saveSettings({ feedWidth: value }),
  });

  const countRetweetsToggle = toggle({
    checked: settings.countRetweets,
    label: t("settings.countRetweets"),
    onChange: (value) => saveSettings({ countRetweets: value }),
  });

  root.append(
    h("h1", { class: "sx-page-title" }, t("settings.title")),
    h(
      "section",
      { class: "sx-settings-section" },
      h("h2", { class: "sx-settings-heading" }, t("settings.appearance")),
      settingRow(t("settings.theme"), themeGroup),
      settingRow(t("settings.language"), languageGroup),
      settingRow(t("settings.cardFont"), cardFontSlider),
      settingRow(t("settings.feedWidth"), feedWidthSlider),
    ),
    h(
      "section",
      { class: "sx-settings-section" },
      h("h2", { class: "sx-settings-heading" }, t("settings.feed")),
      settingRow(
        t("settings.countRetweets"),
        countRetweetsToggle,
        t("settings.countRetweetsHint"),
      ),
    ),
  );
}

// Строка настройки: подпись слева, контрол справа. Необязательная подсказка —
// мелким приглушённым текстом под подписью.
function settingRow(label, control, hint) {
  const labelEl = h("div", { class: "sx-setting-label" }, label);
  if (hint) labelEl.append(h("div", { class: "sx-setting-hint" }, hint));
  return h("div", { class: "sx-setting-row" }, labelEl, control);
}

// Переключатель (булева настройка): чекбокс, стилизованный в «тумблер».
function toggle({ checked, label, onChange }) {
  const input = h("input", {
    type: "checkbox",
    class: "sx-setting-switch-input",
    "aria-label": label,
  });
  input.checked = checked;
  input.addEventListener("change", () => onChange(input.checked));
  return h(
    "label",
    { class: "sx-setting-switch" },
    input,
    h("span", { class: "sx-setting-switch-track" }),
    h("span", { class: "sx-setting-switch-thumb" }),
  );
}

// Сегментированный контрол из радиокнопок (тема/язык).
function segmented({ name, options, selected, onChange }) {
  const group = h("div", { class: "sx-segmented", role: "radiogroup" });
  for (const opt of options) {
    const input = h("input", {
      type: "radio",
      name,
      value: opt.value,
      class: "sx-segmented-input",
    });
    input.checked = opt.value === selected;
    input.addEventListener("change", () => {
      if (input.checked) onChange(opt.value);
    });
    group.append(
      h(
        "label",
        { class: "sx-segmented-option" },
        input,
        h("span", { class: "sx-segmented-text" }, opt.label),
      ),
    );
  }
  return group;
}

// Слайдер (размер шрифта карточки / ширина ленты). Во время перетаскивания
// (input) обновляется только подпись со значением; сама CSS-переменная
// выставляется по отпуске ползунка (change).
//
// Отложенное применение принципиально для слайдера ширины: он лежит внутри
// колонки контента, которую сам же и меняет. Если применять ширину на каждом
// движении, колонка ресайзится → ползунок уезжает под курсор → его значение
// пересчитывается от нового положения → снова ресайз. Получается петля
// обратной связи (дрожание интерфейса). Применение по отпуске разрывает петлю:
// во время драга раскладка не меняется. applyLayout в index.js выставляет те
// же переменные при загрузке и внешних изменениях.
function slider({ min, max, step, value, unit, cssVar, onChange }) {
  const input = h("input", {
    type: "range",
    min,
    max,
    step,
    value,
    class: "sx-setting-range",
  });
  const valueEl = h("span", { class: "sx-setting-value" }, `${value}${unit}`);
  input.addEventListener("input", () => {
    valueEl.textContent = `${input.value}${unit}`;
  });
  input.addEventListener("change", () => {
    document.documentElement.style.setProperty(cssVar, `${input.value}${unit}`);
    onChange(Number(input.value));
  });
  return h("div", { class: "sx-setting-slider" }, input, valueEl);
}
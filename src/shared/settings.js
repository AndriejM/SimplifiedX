// Настройки расширения (этап 7).
//
// Хранятся в chrome.storage.local под ключом "settings":
//   theme         — "auto" | "light" | "dark"   (auto = системная схема)
//   language      — "auto" | "en" | "ru"        (auto = язык браузера)
//   cardFont      — px, базовый размер шрифта карточки твита (14–40)
//   feedWidth     — px, ширина колонки контента (480–1600)
//   countRetweets — boolean, учитывать ли ретвиты в счётчике новых твитов
//
// Модуль не зависит от DOM: только чтение/запись и уведомление об изменениях.
// Держит синхронный кэш (getSettingsSync), чтобы UI мог читать настройки
// без ожидания storage.

const STORAGE_KEY = "settings";

export const DEFAULT_SETTINGS = {
  theme: "auto",
  language: "auto",
  cardFont: 15,
  feedWidth: 640,
  countRetweets: true,
};

export const THEMES = ["auto", "light", "dark"];
export const LANGUAGE_PREFS = ["auto", "en", "ru"];

// Синхронный кэш последних известных настроек (обновляется при чтении,
// записи и внешнем изменении storage).
let cache = { ...DEFAULT_SETTINGS };

export function getSettingsSync() {
  return cache;
}

export async function getSettings() {
  const data = await chrome.storage.local.get(STORAGE_KEY);
  cache = { ...DEFAULT_SETTINGS, ...(data[STORAGE_KEY] ?? {}) };
  return cache;
}

export async function saveSettings(patch) {
  cache = { ...cache, ...patch };
  await chrome.storage.local.set({ [STORAGE_KEY]: cache });
  return cache;
}

// Подписка на изменения настроек (в т.ч. из других вкладок). Колбэк
// получает свежие настройки. Возвращает функцию отписки.
export function onSettingsChange(callback) {
  const listener = (changes, areaName) => {
    if (areaName !== "local" || !changes[STORAGE_KEY]) return;
    cache = { ...DEFAULT_SETTINGS, ...(changes[STORAGE_KEY].newValue ?? {}) };
    callback(cache);
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}
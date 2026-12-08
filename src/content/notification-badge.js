// Бейдж «новых уведомлений» в левом меню + таймер их проверки.
//
// По аналогии с опросом новых твитов на ленте (pages/home.js), но проверка
// идёт на уровне приложения (не привязана к открытой странице): бейдж должен
// быть виден с любой страницы плагина.
//
// Как работает:
// - В chrome.storage.local хранится метка времени «последний раз, когда
//   пользователь видел уведомления» (sxNotifSeenAt). При первом запуске
//   ставится текущее время — старые уведомления «новыми» не считаются.
// - Каждые NOTIF_POLL_MS (если вкладка видима и мы НЕ на странице
//   уведомлений) тянем первую страницу уведомлений и считаем те, что новее
//   метки.
// - Открытие страницы уведомлений (markNotificationsSeen) обновляет метку;
//   chrome.storage.onChanged сбрасывает бейдж и в других вкладках.

import { getNotifications } from "./api/notifications.js";

// Как часто проверять новые уведомления (мс) — как у ленты.
const NOTIF_POLL_MS = 60_000;

// Ключ в chrome.storage.local: метка времени «последний раз просмотренных»
// уведомлений. Общая для всех вкладок — сброс в одной гасит бейджи везде.
const SEEN_AT_KEY = "sxNotifSeenAt";

// Таймер и состояние — на уровне модуля: mountApp вызывается повторно
// (смена языка → перемонтирование), дубли таймеров не копим.
let pollTimer = null;
let storageListenerAdded = false;
let polling = false;
let badgeCount = 0;

// Подписчики (app.js обновляет бейдж в навигации).
const listeners = new Set();

export function getNotificationBadgeCount() {
  return badgeCount;
}

// Подписка на изменение счётчика бейджа. Возвращает функцию отписки.
export function onNotificationBadgeChange(cb) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function setBadge(count) {
  if (count === badgeCount) return;
  badgeCount = count;
  for (const cb of listeners) cb(count);
}

// Запуск таймера проверки и слушателя storage. Вызывается из mountApp.
export function startNotificationPolling() {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = setInterval(poll, NOTIF_POLL_MS);
  if (!storageListenerAdded) {
    storageListenerAdded = true;
    // Другая вкладка открыла страницу уведомлений (или сама обновила метку) —
    // сбрасываем бейдж и здесь.
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes[SEEN_AT_KEY]) setBadge(0);
    });
  }
  // Первая проверка — сразу, не дожидаясь первого тика.
  poll();
}

// Отметить уведомления «просмотренными»: сбросить бейдж (в этой вкладке и,
// через storage, в остальных). Вызывается при открытии страницы уведомлений.
export async function markNotificationsSeen() {
  setBadge(0);
  try {
    await chrome.storage.local.set({ [SEEN_AT_KEY]: Date.now() });
  } catch {
    /* best-effort: в своей вкладке бейдж уже сброшен */
  }
}

// Метка времени «последний раз просмотренных» уведомлений. При первом запуске
// — текущее время (старые уведомления не считаем новыми).
async function getSeenAt() {
  const data = await chrome.storage.local.get(SEEN_AT_KEY);
  const stored = data[SEEN_AT_KEY];
  if (typeof stored === "number") return stored;
  const now = Date.now();
  await chrome.storage.local.set({ [SEEN_AT_KEY]: now });
  return now;
}

// Проверка: тянем первую страницу уведомлений и считаем новее метки.
// Best-effort: ошибки глотаем — повторим на следующем тике.
async function poll() {
  // Не опрашиваем, пока вкладка в фоне, проверка уже идёт, или пользователь
  // уже на странице уведомлений (она сама отмечает всё прочитанным).
  if (document.hidden || polling || isNotificationsPage()) return;
  polling = true;
  try {
    const [seenAt, { notifications }] = await Promise.all([
      getSeenAt(),
      getNotifications(null),
    ]);
    setBadge(notifications.filter((n) => n.createdAt > seenAt).length);
  } catch {
    /* best-effort: опрос не критичен */
  } finally {
    polling = false;
  }
}

function isNotificationsPage() {
  return location.pathname === "/notifications";
}

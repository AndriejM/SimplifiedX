// Service worker (MV3).
//
// Этап 6: скачивание медиа через chrome.downloads.
//
// Поток: контент-скрипт шлёт {type:"download-media", url, filename} —
// запускаем загрузку в папку загрузок браузера (saveAs:false,
// conflictAction:"uniquify") и отслеживаем состояние через
// chrome.downloads.onChanged, пробрасывая статус во вкладку-отправитель
// ({type:"download-status", filename, state, error}).
//
// MV3: service worker может засыпать, и in-memory реестр загрузок теряется.
// Восстанавливаем его из chrome.downloads.search: при каждом пробуждении
// (resyncActive) и по запросу get-active-downloads. Для восстановленных
// загрузок вкладка неизвестна — статус рассылается всем вкладкам x.com.

const EXTENSION_URLS = ["https://x.com/*", "https://twitter.com/*"];

// downloadId -> { tabId, filename }; удаляется по завершении/прерывании
const tracked = new Map();

chrome.runtime.onInstalled.addListener(() => {
  console.log("Simplified X: расширение установлено");
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "ping") {
    sendResponse({ ok: true, version: chrome.runtime.getManifest().version });
    return;
  }
  if (message?.type === "download-media") {
    startDownload(message, sender.tab?.id).then(sendResponse);
    return true; // ответ асинхронный
  }
  if (message?.type === "get-active-downloads") {
    resyncActive().then(() => sendResponse({ ok: true, downloads: activeList() }));
    return true;
  }
  return undefined;
});

async function startDownload({ url, filename }, tabId) {
  try {
    const downloadId = await chrome.downloads.download({
      url,
      filename, // относительное имя: папка загрузок браузера
      saveAs: false,
      conflictAction: "uniquify",
    });
    tracked.set(downloadId, { tabId, filename });
    return { ok: true, downloadId };
  } catch (err) {
    return { ok: false, error: err?.message ?? String(err) };
  }
}

// Проброс статуса: complete/interrupted → вкладка (или все вкладки x.com,
// если вкладка неизвестна). in_progress не пересылаем — кнопка уже в
// состоянии «скачивается» с момента клика.
chrome.downloads.onChanged.addListener((delta) => {
  handleDelta(delta).catch(() => {});
});

async function handleDelta(delta) {
  if (!delta.state) return;
  const state = delta.state.current;
  let info = tracked.get(delta.id);
  if (!info) {
    // SW проснулся после сна и пропустил регистрацию — восстанавливаем
    // запись из chrome.downloads.search.
    const [item] = await chrome.downloads.search({ id: delta.id });
    if (!item) return;
    info = { tabId: null, filename: baseName(item.filename) };
    if (item.state === "in_progress") tracked.set(delta.id, info);
  }
  if (state === "in_progress") return;
  tracked.delete(delta.id);
  broadcast(
    {
      type: "download-status",
      filename: info.filename,
      state: state === "complete" ? "complete" : "interrupted",
      error: delta.error?.current,
    },
    info.tabId,
  );
}

// Восстановление состояния после сна SW: идущие загрузки регистрируем
// заново (вкладка неизвестна — статус пойдёт во все вкладки расширения).
function resyncActive() {
  return chrome.downloads
    .search({ orderBy: ["-startTime"], limit: 50 })
    .then((items) => {
      for (const item of items) {
        if (item.state === "in_progress" && !tracked.has(item.id)) {
          tracked.set(item.id, { tabId: null, filename: baseName(item.filename) });
        }
      }
    })
    .catch(() => {});
}

function activeList() {
  return [...tracked.values()].map((info) => ({ filename: info.filename }));
}

function baseName(path) {
  return String(path ?? "").split(/[\\/]/).filter(Boolean).pop() ?? "";
}

function broadcast(message, tabId) {
  if (tabId != null) {
    chrome.tabs.sendMessage(tabId, message).catch(() => {});
    return;
  }
  chrome.tabs
    .query({ url: EXTENSION_URLS })
    .then((tabs) => {
      for (const tab of tabs) {
        chrome.tabs.sendMessage(tab.id, message).catch(() => {});
      }
    })
    .catch(() => {});
}

// При каждом пробуждении SW: подхватываем идущие загрузки.
resyncActive();

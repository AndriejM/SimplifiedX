// Service worker (MV3).
//
// Этап 0: заглушка. Здесь появятся:
//  - скачивание медиа через chrome.downloads (этап 6);
//  - обработчики сообщений от контент-скрипта;
//  - восстановление состояния загрузок после засыпания SW.

chrome.runtime.onInstalled.addListener(() => {
  console.log("Simplified X: расширение установлено");
});

chrome.runtime.onMessage.addListener((message, sender) => {
  if (message?.type === "ping") {
    return Promise.resolve({ ok: true, version: chrome.runtime.getManifest().version });
  }
  return undefined;
});
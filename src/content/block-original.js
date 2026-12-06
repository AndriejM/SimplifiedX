// Блокировка оригинального клиента X.
//
// Подход OldTwitter: контент-скрипт работает в document_start, до парсинга
// страницы, поэтому все <script> X попадают под MutationObserver и удаляются
// до исполнения — React-приложение не монтируется.

const EXCLUDED_PATHS = [
  /^\/i\/flow\//, // логин/регистрация — не ломаем
  /^\/intent\//, // виджеты intent
];

export function shouldReplaceUi() {
  if (new URLSearchParams(location.search).has("original")) return false;
  return !EXCLUDED_PATHS.some((re) => re.test(location.pathname));
}

export function blockOriginalScripts() {
  const block = (el) => {
    if (el.tagName !== "SCRIPT") return;
    el.type = "javascript/blocked";
    el.remove();
  };

  // Скрипты, которые уже попали в DOM
  document.querySelectorAll("script").forEach(block);

  // И все, что добавит парсер позже
  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        block(node);
        node.querySelectorAll?.("script").forEach(block);
      }
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
}
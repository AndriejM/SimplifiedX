// Блокировка оригинального клиента X.
//
// Подход OldTwitter: контент-скрипт работает в document_start, до парсинга
// страницы, поэтому все <script> X попадают под MutationObserver и удаляются
// до исполнения — React-приложение не монтируется.

const EXCLUDED_PATHS = [
  /^\/i\/flow\//, // логин/регистрация — не ломаем
  /^\/intent\//, // виджеты intent
];

// Параметр ?original в URL — переключатель интерфейсов: с ним работает
// оригинальный X (наш UI не монтируется, но добавляется кнопка возврата),
// без него — интерфейс плагина.
export function hasOriginalParam() {
  return new URLSearchParams(location.search).has("original");
}

export function isExcludedPath() {
  return EXCLUDED_PATHS.some((re) => re.test(location.pathname));
}

export function shouldReplaceUi() {
  if (hasOriginalParam()) return false;
  return !isExcludedPath();
}

// URL для переключения интерфейса: добавляют/убирают параметр original,
// сохраняя остальной query (например, запрос поиска /search?q=cat).
export function urlWithOriginal() {
  const params = new URLSearchParams(location.search);
  params.set("original", "true");
  return `${location.pathname}?${params}`;
}

export function urlWithoutOriginal() {
  const params = new URLSearchParams(location.search);
  params.delete("original");
  const qs = params.toString();
  return location.pathname + (qs ? `?${qs}` : "");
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
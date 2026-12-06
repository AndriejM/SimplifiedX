import "./styles/app.css";
import { shouldReplaceUi, blockOriginalScripts } from "./block-original.js";
import { mountApp } from "./ui/app.js";

// Точка входа контент-скрипта (document_start).
// ?original=true — escape hatch: не трогаем страницу, оставляем оригинальный X.
if (shouldReplaceUi()) {
  // Блокировку запускаем сразу (MutationObserver работает и до появления body),
  // а монтирование откладываем до DOMContentLoaded: в document_start
  // document.body ещё null.
  blockOriginalScripts();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountApp, { once: true });
  } else {
    mountApp();
  }
}
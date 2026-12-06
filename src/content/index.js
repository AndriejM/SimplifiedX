import "./styles/app.css";
import { shouldReplaceUi, blockOriginalScripts } from "./block-original.js";
import { mountApp } from "./ui/app.js";

// Точка входа контент-скрипта (document_start).
// ?original=true — escape hatch: не трогаем страницу, оставляем оригинальный X.
if (shouldReplaceUi()) {
  blockOriginalScripts();
  mountApp();
}
// Память прокрутки при переключении интерфейсов (плагин ↔ оригинальный X).
//
// Переключение — полная перезагрузка страницы, поэтому браузер позицию
// не восстанавливает. Здесь scrollY сохраняется в sessionStorage под
// «чистым» ключом (путь + query без параметра original — один и тот же
// ключ для обоих интерфейсов одной страницы) и восстанавливается
// best-effort: контент грузится асинхронно, поэтому позиция «удерживается»
// несколько раз с растущими задержками. Если пользователь прокрутил сам —
// не вмешиваемся.

import { urlWithoutOriginal } from "./block-original.js";

const PREFIX = "sx:scroll:";
const key = () => PREFIX + urlWithoutOriginal();

export function saveScroll() {
  try {
    sessionStorage.setItem(key(), String(Math.round(window.scrollY)));
  } catch {
    /* storage недоступен — переключение без запоминания позиции */
  }
}

// Восстановление позиции (0 — если не сохраняли). Задержки: контент
// дорисовывается асинхронно, несколько заходов «догоняют» позицию по мере
// роста страницы. Если пользователь ушёл с этой страницы — отменяемся.
export function restoreScroll(delays = [0, 500, 1200, 2500]) {
  let target;
  try {
    target = Number(sessionStorage.getItem(key()));
  } catch {
    return;
  }
  if (!Number.isFinite(target) || target <= 0) return;

  const here = () => location.pathname + location.search;
  const url = here();
  for (const delay of delays) {
    setTimeout(() => {
      if (here() !== url) return;
      if (window.scrollY < target) window.scrollTo(0, target);
    }, delay);
  }
  // После последнего захода позиция либо восстановлена, либо страница
  // короче сохранённой — дальше не удерживаем, ключ убираем.
  setTimeout(() => {
    if (here() !== url) return;
    try {
      sessionStorage.removeItem(key());
    } catch {
      /* нечего убирать */
    }
  }, delays[delays.length - 1] + 500);
}
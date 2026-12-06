import { h } from "../dom.js";
import { toast } from "../toast.js";
import { downloadIcon, checkIcon } from "../icons.js";
import {
  requestDownload,
  registerDownloadButton,
  mediaDownloadUrl,
  mediaFilename,
} from "../../downloads.js";

// Кнопка «Скачать» поверх единицы медиа (фото/видео/GIF) — этап 6.
//
// Скачивание выполняет service worker (chrome.downloads недоступна в
// контент-скрипте); статус приходит сообщениями и применяется через
// registerDownloadButton → setState. Состояния: idle → busy → done/error.

export function downloadButton(tweetId, user, index, media) {
  const filename = mediaFilename(user, tweetId, index, media);
  let state = "idle";
  let resetTimer = null;

  const btn = h(
    "button",
    {
      class: "sx-media-download",
      title: "Скачать",
      onClick: (e) => {
        e.stopPropagation();
        e.preventDefault();
        start();
      },
    },
    downloadIcon(),
  );

  function setState(next, error) {
    state = next;
    clearTimeout(resetTimer);
    btn.classList.toggle("sx-media-download--busy", next === "busy");
    btn.classList.toggle("sx-media-download--done", next === "done");
    btn.classList.toggle("sx-media-download--error", next === "error");
    btn.disabled = next === "busy";
    btn.title =
      next === "busy"
        ? "Скачивается…"
        : next === "done"
          ? "Скачано"
          : next === "error"
            ? "Ошибка скачивания"
            : "Скачать";
    if (next === "done" || next === "error") {
      // Короткая индикация результата, затем возврат в idle
      btn.replaceChildren(next === "done" ? checkIcon() : downloadIcon());
      if (next === "error") {
        toast(`Скачивание не удалось: ${error ?? "неизвестная ошибка"}`);
      }
      resetTimer = setTimeout(() => {
        btn.replaceChildren(downloadIcon());
        setState("idle");
      }, 2500);
    }
  }

  async function start() {
    if (state === "busy") return;
    setState("busy");
    try {
      const res = await requestDownload({
        url: mediaDownloadUrl(media),
        filename,
      });
      if (!res?.ok) throw new Error(res?.error ?? "неизвестная ошибка");
      // Дальше статус придёт сообщением download-status из фона
    } catch (err) {
      setState("idle");
      toast(`Не удалось начать скачивание: ${err.message}`);
    }
  }

  registerDownloadButton(filename, btn, setState);
  return btn;
}

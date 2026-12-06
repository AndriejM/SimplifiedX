import { h } from "../dom.js";
import { t } from "../../../shared/i18n.js";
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
      title: t("download.title"),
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
        ? t("download.downloading")
        : next === "done"
          ? t("download.done")
          : next === "error"
            ? t("download.error")
            : t("download.title");
    if (next === "done" || next === "error") {
      // Короткая индикация результата, затем возврат в idle
      btn.replaceChildren(next === "done" ? checkIcon() : downloadIcon());
      if (next === "error") {
        toast(t("download.failed", { error: error ?? t("common.unknownError") }));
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
      if (!res?.ok) throw new Error(res?.error ?? t("common.unknownError"));
      // Дальше статус придёт сообщением download-status из фона
    } catch (err) {
      setState("idle");
      toast(t("download.startFailed", { error: err.message }));
    }
  }

  registerDownloadButton(filename, btn, setState);
  return btn;
}
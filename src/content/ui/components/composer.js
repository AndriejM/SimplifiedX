import { h } from "../dom.js";
import { t } from "../../../shared/i18n.js";
import { toast } from "../toast.js";
import { createTweet, weightedLength } from "../../api/compose.js";
import { getCurrentUser } from "../../api/user.js";
import { invalidatePages } from "../app.js";
import {
  uploadMedia,
  mediaKind,
  validateMedia,
  MEDIA_LIMITS,
} from "../../api/media.js";
import { photoIcon } from "../icons.js";
import { createEmojiPicker } from "./emoji-picker.js";

// Модальный композер (этап 4): новый твит, ответ, цитирование.
//
// Один композер открыт одновременно максимум один. Открытие/закрытие —
// через openComposer()/внутренний close(). После успешной публикации
// вызывается onPosted(созданныйТвит), затем модалка закрывается.

const LIMIT = 280;
let active = null; // { close } текущего открытого композера

// options: {
//   replyTo?:     string  — id твита, на который отвечаем,
//   quoteUrl?:    string  — attachment_url цитируемого твита,
//   initialText?: string  — предзаполненный текст (например, "@user "),
//   preview?:     { kind: "reply"|"quote", screenName?, text? },
//   onPosted?:    (tweet) => void,
// }
export function openComposer(options = {}) {
  const {
    replyTo = null,
    quoteUrl = null,
    initialText = "",
    preview = null,
    onPosted = null,
  } = options;

  if (active) active.close();

  const isReply = !!replyTo;
  const isQuote = !!quoteUrl;
  const title = isReply
    ? t("composer.titleReply")
    : isQuote
      ? t("composer.titleQuote")
      : t("composer.titleNew");

  // Аватар/имя текущего пользователя (подгружается асинхронно)
  const avatar = h("div", { class: "sx-avatar sx-avatar--empty" });
  const authorName = h("span", { class: "sx-author-name" });

  const context = preview ? renderPreview(preview) : null;

  const textarea = h("textarea", {
    class: "sx-composer-input",
    placeholder: isReply ? t("composer.placeholderReply") : t("composer.placeholder"),
    rows: "4",
  });
  textarea.value = initialText;

  const counter = h("span", { class: "sx-composer-counter" });
  const noteHint = h("span", { class: "sx-composer-note-hint", hidden: true }, t("composer.noteHint"));
  const postBtn = h(
    "button",
    { class: "sx-button sx-composer-post" },
    isReply ? t("composer.titleReply") : t("composer.post"),
  );

  // --- Медиа (этап 4): фото/GIF/видео ---
  // mediaItems: { file, kind, url (objectURL), mediaId (после загрузки),
  //               el, statusEl }. Загруженные mediaId кешируются — при
  // повторной попытке публикации файл не загружается заново (как в
  // OldTwitter: dataset.mediaId).
  const mediaItems = [];
  const mediaStrip = h("div", { class: "sx-composer-media", hidden: true });
  const fileInput = h("input", {
    type: "file",
    name: "sx-composer-media",
    class: "sx-composer-file-input",
    accept: "image/*,video/mp4,video/webm,.gif,.mp4,.webm,.mov",
    multiple: true,
  });
  const mediaBtn = h(
    "button",
    {
      class: "sx-composer-media-btn",
      title: t("composer.addMedia"),
      "aria-label": t("composer.addMedia"),
      onClick: () => fileInput.click(),
    },
    photoIcon(),
  );
  fileInput.addEventListener("change", () => {
    const files = [...fileInput.files];
    fileInput.value = ""; // повторный выбор того же файла
    for (const file of files) {
      const err = addMediaFile(file);
      if (err) toast(err);
    }
    updateCounter();
  });

  // --- Эмодзи: пикер с выбором смайлов (как в OldTwitter) ---
  const emojiPicker = createEmojiPicker({ onPick: insertEmoji });

  // Вставить эмодзи в позицию курсора (заменяет выделение, если оно есть).
  // Попап остаётся открытым — можно вставить несколько эмодзи подряд.
  function insertEmoji(emoji) {
    const start = textarea.selectionStart ?? textarea.value.length;
    const end = textarea.selectionEnd ?? start;
    textarea.value = textarea.value.slice(0, start) + emoji + textarea.value.slice(end);
    const pos = start + emoji.length; // UTF-16: суррогатная пара = 2
    textarea.focus();
    textarea.setSelectionRange(pos, pos);
    updateCounter();
    autoGrow();
  }

  const modal = h(
    "div",
    { class: "sx-modal", role: "dialog", ariaModal: "true" },
    h(
      "div",
      { class: "sx-modal-header" },
      h("span", { class: "sx-modal-title" }, title),
      h("button", { class: "sx-modal-close", text: "✕", title: t("common.close"), onClick: () => close() }),
    ),
    h(
      "div",
      { class: "sx-modal-body" },
      h("div", { class: "sx-composer-author" }, avatar, authorName),
      context,
      textarea,
      mediaStrip,
      fileInput,
      h(
        "div",
        { class: "sx-composer-footer" },
        h(
          "div",
          { class: "sx-composer-tools" },
          mediaBtn,
          emojiPicker.button,
          h("div", { class: "sx-composer-counter-wrap" }, counter, noteHint),
        ),
        postBtn,
      ),
    ),
    // Попап эмодзи — ребёнок модалки (позиционируется JS-ом под кнопкой
    // пикера, открывается вниз), а не тела: тело прокручивается и обрезало
    // бы попап.
    emojiPicker.popup,
  );

  const backdrop = h("div", { class: "sx-modal-backdrop" }, modal);
  document.body.append(backdrop);

  // --- Счётчик ---
  function updateCounter() {
    const len = weightedLength(textarea.value);
    const remaining = LIMIT - len;
    counter.textContent = String(Math.max(remaining, -99999));
    counter.classList.toggle("sx-composer-counter--over", remaining < 0);
    noteHint.hidden = remaining >= 0;
    // Публиковать можно и без текста, если есть медиа
    postBtn.disabled =
      (!textarea.value.trim() && mediaItems.length === 0) || posting;
  }

  // --- Публикация ---
  let posting = false;
  async function post() {
    if (posting) return;
    const text = textarea.value.trim();
    if (!text && mediaItems.length === 0) return;
    posting = true;
    postBtn.disabled = true;
    postBtn.textContent = t("composer.posting");
    try {
      let mediaIds = [];
      if (mediaItems.length) {
        postBtn.textContent = t("composer.uploadingMedia");
        mediaIds = await uploadAllMedia();
      }
      const tweet = await createTweet({ text, replyTo, quoteUrl, mediaIds });
      // Сбрасываем кеш ленты: новый твит должен появиться при следующем
      // просмотре (а если пользователь сейчас на ленте — она перерисуется).
      invalidatePages(["/", "/home"]);
      toast(t("toast.posted"), { type: "ok" });
      close();
      onPosted?.(tweet);
    } catch (err) {
      toast(err.message);
      posting = false;
      postBtn.disabled = false;
      postBtn.textContent = isReply ? t("composer.titleReply") : t("composer.post");
    }
  }

  // Загрузить всё незагруженное медиа (последовательно). Уже загруженные
  // файлы (есть mediaId) не трогаем — при повторной попытке после ошибки
  // некачественная загрузка не повторяется.
  async function uploadAllMedia() {
    const ids = [];
    for (const item of mediaItems) {
      if (!item.mediaId) {
        item.statusEl.hidden = false;
        item.statusEl.textContent = "0%";
        item.mediaId = await uploadMedia(item.file, {
          onProgress: ({ phase, progress }) => {
            item.statusEl.textContent =
              phase === "processing"
                ? t("composer.mediaProcessing")
                : `${progress}%`;
          },
        });
      }
      ids.push(item.mediaId);
      item.statusEl.hidden = true;
    }
    return ids;
  }

  // --- Закрытие ---
  function close() {
    backdrop.remove();
    document.removeEventListener("keydown", onKeydown, true);
    document.removeEventListener("paste", onPaste);
    emojiPicker.hide(); // снимаем слушатель «клик вне» пикера
    clearMedia(); // освобождаем objectURL превью
    if (active?.close === close) active = null;
  }

  // --- Медиа: добавление/удаление ---

  // Добавить файл. Возвращает текст ошибки (лимиты X) или null.
  function addMediaFile(file) {
    const kind = mediaKind(file);
    const err = validateMedia(file);
    if (err) return err;

    // Правила X: видео/GIF — не больше одного и не смешивается с фото
    if (kind !== "image") {
      if (mediaItems.some((m) => m.kind !== "image")) {
        return t("composer.mediaSingleVideo");
      }
      if (mediaItems.length) clearMedia(); // фото заменяются видео/GIF
    } else if (mediaItems.some((m) => m.kind !== "image")) {
      return t("composer.mediaNoMix");
    }

    const limit = MEDIA_LIMITS[kind];
    if (mediaItems.length >= limit.maxCount) {
      return kind === "image"
        ? t("composer.mediaTooManyImages")
        : t("composer.mediaSingleVideo");
    }

    const item = { file, kind, mediaId: null };
    item.url = URL.createObjectURL(file);
    item.statusEl = h("span", { class: "sx-composer-media-status", hidden: true });
    item.el = h(
      "div",
      { class: "sx-composer-media-item" },
      kind === "video"
        ? h("video", { src: item.url, muted: true, playsInline: true, preload: "metadata" })
        : h("img", { src: item.url, alt: "" }),
      item.statusEl,
      h("button", {
        class: "sx-composer-media-remove",
        text: "✕",
        title: t("common.close"),
        onClick: () => removeMedia(item),
      }),
    );
    mediaItems.push(item);
    mediaStrip.append(item.el);
    mediaStrip.hidden = false;
    return null;
  }

  function removeMedia(item) {
    const idx = mediaItems.indexOf(item);
    if (idx === -1) return;
    mediaItems.splice(idx, 1);
    URL.revokeObjectURL(item.url);
    item.el.remove();
    mediaStrip.hidden = mediaItems.length === 0;
    updateCounter(); // состояние кнопки публикации (текст/медиа)
  }

  function clearMedia() {
    for (const item of mediaItems) URL.revokeObjectURL(item.url);
    mediaItems.length = 0;
    mediaStrip.replaceChildren();
    mediaStrip.hidden = true;
  }

  function onKeydown(e) {
    if (e.key === "Escape") {
      e.stopPropagation();
      // Сначала закрываем попап эмодзи, и только потом — модалку
      if (emojiPicker.isOpen()) {
        emojiPicker.hide();
        return;
      }
      close();
    }
  }

  // Вставка медиа из буфера обмена (Ctrl+V): скриншот, скопированная
  // картинка/GIF или видеофайл из проводника. Если в буфере есть медиа —
  // вставляем только его, текстовое содержимое буфера игнорируем (как в X:
  // при копировании картинки со страницы буфер часто содержит ещё и URL).
  function onPaste(e) {
    // Фокус мог уйти на страницу под модалкой — там вставка не наша
    if (e.target !== document.body && !backdrop.contains(e.target)) return;
    const dt = e.clipboardData;
    if (!dt) return;
    let files = [...dt.files].filter(isMediaFile);
    if (!files.length) {
      // Часть браузеров отдаёт картинку только через items
      files = [...dt.items]
        .map((it) => (it.kind === "file" ? it.getAsFile() : null))
        .filter(isMediaFile);
    }
    if (!files.length) return; // в буфере только текст — вставляем как обычно
    e.preventDefault();
    for (const file of files) {
      const err = addMediaFile(file);
      if (err) toast(err);
    }
    updateCounter();
  }

  // --- События ---
  function autoGrow() {
    textarea.style.height = "auto";
    textarea.style.height = `${textarea.scrollHeight}px`;
  }
  textarea.addEventListener("input", () => {
    updateCounter();
    autoGrow();
  });
  textarea.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      post();
    }
  });
  postBtn.addEventListener("click", post);
  backdrop.addEventListener("mousedown", (e) => {
    if (e.target === backdrop) close();
  });
  document.addEventListener("keydown", onKeydown, true);
  document.addEventListener("paste", onPaste);

  active = { close };
  updateCounter();

  // Фокус и курсор в конец предзаполненного текста
  textarea.focus();
  textarea.setSelectionRange(textarea.value.length, textarea.value.length);
  autoGrow();

  // Аватар/имя текущего пользователя (не блокируем открытие)
  getCurrentUser()
    .then((user) => {
      if (user.avatarUrl) {
        avatar.replaceWith(h("img", { class: "sx-avatar", src: user.avatarUrl, alt: "" }));
      }
      authorName.textContent = user.screenName ? `@${user.screenName}` : "";
    })
    .catch(() => {
      /* не авторизованы или ошибка — оставляем заглушку */
    });

  return { close };
}

// Файл подходит для вставки из буфера как медиа (фото/GIF/видео).
// mediaKind считает «image» всё подряд, поэтому фильтруем явно: в буфере
// может лежать, например, скопированный из проводника .txt.
function isMediaFile(file) {
  if (!file) return false;
  const type = (file.type || "").toLowerCase();
  if (type.startsWith("image/") || type.startsWith("video/")) return true;
  return /\.(gif|png|jpe?g|webp|avif|mp4|webm|mov|m4v)$/i.test(file.name || "");
}

// Превью цитируемого/отвечаемого твита над полем ввода.
function renderPreview(preview) {
  const { kind, screenName, text } = preview;
  const label = kind === "quote" ? t("composer.previewQuote") : t("composer.previewReply");
  return h(
    "div",
    { class: "sx-composer-preview" },
    h("div", { class: "sx-composer-preview-label" }, label),
    screenName ? h("div", { class: "sx-composer-preview-author" }, `@${screenName}`) : null,
    text ? h("div", { class: "sx-composer-preview-text" }, text) : null,
  );
}
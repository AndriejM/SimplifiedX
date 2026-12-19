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

// Композер (этап 4): новый твит, ответ, цитирование.
//
// Две формы записи:
//   • модальная (openComposer) — только для нового твита;
//   • инлайн (createInlineComposerHost) — ответ/цитирование распахиваются
//     панелью вниз под футером карточки.
//
// Тело композера (createComposer) общее для обеих форм: одно и то же поле
// ввода, медиа, эмодзи, счётчик и логика публикации. Отличается только
// «оболочка» (подложка модалки vs раскрывающаяся обёртка в карточке).
//
// Одновременно открыт максимум один композер (реестр `active`): открытие
// модалки закрывает открытый инлайн-композер и наоборот.

const LIMIT = 280;
let active = null; // { close } текущего открытого композера

// options: {
//   replyTo?:     string  — id твита, на который отвечаем,
//   quoteUrl?:    string  — attachment_url цитируемого твита,
//   initialText?: string  — предзаполненный текст (например, "@user "),
//   preview?:     { kind: "reply"|"quote", screenName?, text? },
//   onPosted?:    (tweet) => void,
//   popupHost?:   Element — куда класть попап эмодзи. В модалке — .sx-modal
//                    (тело прокручивается и обрезало бы попап); без значения
//                    попап становится ребёнком тела композера (.sx-composer)
//                    — так в инлайн-режиме, где якорем позиционирования он и
//                    служит.
//   onDismiss?:   () => void — «снять» по Escape: закрыть модалку / свернуть
//                    панель. Вызывается после закрытия попапа эмодзи.
// }
function createComposer(options = {}) {
  const {
    replyTo = null,
    quoteUrl = null,
    initialText = "",
    preview = null,
    onPosted = null,
    popupHost = null,
    onDismiss = null,
  } = options;

  const isReply = !!replyTo;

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

  // Тело композера — общий корень для модалки и инлайн-формы.
  // position: relative — якорь для абсолютно позиционированного попапа эмодзи
  // в инлайн-режиме (там попап — его ребёнок).
  const el = h(
    "div",
    { class: "sx-composer" },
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
  );

  // Попап эмодзи: в модалке — ребёнок .sx-modal (позиционируется JS-ом под
  // кнопкой пикера, открывается вниз), а не тела: тело прокручивается и
  // обрезало бы попап. В инлайн-режиме — ребёнок тела композера, которое и
  // служит якорем позиционирования.
  (popupHost ?? el).append(emojiPicker.popup);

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

  // --- Глобальные слушатели (Escape, вставка медиа из буфера) ---
  // В модалке включены на всё время жизни; в инлайн-режиме — только пока
  // панель раскрыта (attach при открытии, detach при сворачивании), чтобы
  // свёрнутые композеры не перехватывали клавиши/вставку на странице.
  let listenersOn = false;
  function attach() {
    if (listenersOn) return;
    listenersOn = true;
    document.addEventListener("keydown", onKeydown, true);
    document.addEventListener("paste", onPaste);
  }
  function detach() {
    if (!listenersOn) return;
    listenersOn = false;
    document.removeEventListener("keydown", onKeydown, true);
    document.removeEventListener("paste", onPaste);
  }

  function onKeydown(e) {
    // Композер отсоединён от DOM (страница ушла в кеш) — игнорируем, но
    // слушатель не снимаем: при возврате на страницу он снова заработает.
    if (!el.isConnected) return;
    if (e.key === "Escape") {
      e.stopPropagation();
      // Сначала закрываем попап эмодзи, и только потом — сам композер
      if (emojiPicker.isOpen()) {
        emojiPicker.hide();
        return;
      }
      onDismiss?.();
    }
  }

  // Вставка медиа из буфера обмена (Ctrl+V): скриншот, скопированная
  // картинка/GIF или видеофайл из проводника. Если в буфере есть медиа —
  // вставляем только его, текстовое содержимое буфера игнорируем (как в X:
  // при копировании картинки со страницы буфер часто содержит ещё и URL).
  function onPaste(e) {
    if (!el.isConnected) return;
    // Фокус мог уйти на страницу под композером — там вставка не наша
    if (e.target !== document.body && !el.contains(e.target)) return;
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

  // --- События тела ---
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

  updateCounter();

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

  return {
    el,
    attach,
    detach,
    // Фокус и курсор в конец предзаполненного текста
    focus() {
      textarea.focus();
      textarea.setSelectionRange(textarea.value.length, textarea.value.length);
      autoGrow();
    },
    blur() {
      textarea.blur();
    },
    hidePopup() {
      emojiPicker.hide(); // снимаем слушатель «клик вне» пикера
    },
    post,
    // Полная очистка: слушатели, попап эмодзи, objectURL превью медиа.
    // Сам el из DOM не убирает — это забота вызывающей стороны.
    destroy() {
      detach();
      emojiPicker.hide();
      clearMedia();
    },
  };
}

// Модальный композер — только для нового твита (кнопка «Написать», хоткей n).
// Ответ/цитирование больше не открывают модалку: они распахиваются инлайн
// через createInlineComposerHost(). Параметры replyTo/quoteUrl сохранены для
// совместимости, но вызывающие стороны их не передают.
export function openComposer(options = {}) {
  if (active) active.close();

  const isReply = !!options.replyTo;
  const isQuote = !!options.quoteUrl;
  const title = isReply
    ? t("composer.titleReply")
    : isQuote
      ? t("composer.titleQuote")
      : t("composer.titleNew");

  const modal = h("div", { class: "sx-modal", role: "dialog", ariaModal: "true" });
  const body = h("div", { class: "sx-modal-body" });
  modal.append(
    h(
      "div",
      { class: "sx-modal-header" },
      h("span", { class: "sx-modal-title" }, title),
      h("button", { class: "sx-modal-close", text: "✕", title: t("common.close"), onClick: () => close() }),
    ),
    body,
  );

  const core = createComposer({
    ...options,
    popupHost: modal,
    onDismiss: () => close(),
    onPosted: (tweet) => {
      close();
      options.onPosted?.(tweet);
    },
  });
  body.append(core.el);

  const backdrop = h("div", { class: "sx-modal-backdrop" }, modal);
  document.body.append(backdrop);
  backdrop.addEventListener("mousedown", (e) => {
    if (e.target === backdrop) close();
  });

  const handle = { close };
  active = handle;
  core.attach();
  core.focus();

  function close() {
    backdrop.remove();
    core.destroy();
    if (active === handle) active = null;
  }

  return { close };
}

// Инлайн-композер (ответ/цитирование): панель, распахивающаяся вниз под
// футером карточки. Одна обёртка на карточку; её el вставляется после
// футера действий.
//
// toggle(mode, options):
//   • повторный вызов с той же mode — свернуть панель (черновик сохраняется:
//     тело композера не пересоздаётся);
//   • другая mode — тело пересоздаётся под новый превью/цель.
//
// Одновременно раскрыта максимум одна панель (реестр `active` в модуле).
export function createInlineComposerHost() {
  const inner = h("div", { class: "sx-inline-composer-inner" });
  const el = h("div", { class: "sx-inline-composer" }, inner);

  let core = null;
  let mode = null;
  let expanded = false;
  let settledTimer = null;
  const handle = { close: collapse };

  function isOpen() {
    return expanded;
  }

  function collapse() {
    if (!expanded) return;
    expanded = false;
    el.classList.remove("sx-inline-composer--open", "sx-inline-composer--settled");
    clearTimeout(settledTimer);
    if (core) {
      core.detach(); // глобальные слушатели — только пока панель раскрыта
      core.blur(); // иначе фокус остаётся в спрятанном поле
      core.hidePopup();
    }
    if (active === handle) active = null;
  }

  function destroyCore() {
    if (core) {
      core.destroy();
      core = null;
    }
    inner.replaceChildren();
    mode = null;
    expanded = false;
  }

  function toggle(nextMode, options = {}) {
    // Та же mode и уже раскрыта — сворачиваем (черновик сохраняем)
    if (expanded && mode === nextMode) {
      collapse();
      return;
    }
    // Другая mode или тела ещё нет — пересоздаём под новые параметры
    if (!core || mode !== nextMode) {
      destroyCore();
      core = createComposer({
        ...options,
        // popupHost не задан → попап эмодзи станет ребёнком .sx-composer
        onDismiss: () => collapse(),
        onPosted: () => collapse(),
      });
      inner.append(core.el);
      mode = nextMode;
    }
    expand();
  }

  function expand() {
    // Закрываем любой другой открытый композер (модалку или чужую панель)
    if (active && active !== handle) active.close();
    expanded = true;
    active = handle;
    el.classList.add("sx-inline-composer--open");
    clearTimeout(settledTimer);
    // После анимации раскрывания разрешаем overflow, чтобы попап эмодзи не
    // обрезался обёрткой (во время анимации он закрыт и не нужен).
    settledTimer = setTimeout(() => {
      if (expanded) el.classList.add("sx-inline-composer--settled");
    }, 240);
    core.attach();
    core.focus();
  }

  // Полная очистка (например, при удалении карточки).
  function destroy() {
    clearTimeout(settledTimer);
    destroyCore();
    if (active === handle) active = null;
  }

  return { el, toggle, collapse, destroy, isOpen };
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
import { h } from "../dom.js";
import { t } from "../../../shared/i18n.js";
import { toast } from "../toast.js";
import { createTweet, weightedLength } from "../../api/compose.js";
import { getCurrentUser } from "../../api/user.js";
import { invalidatePages } from "../app.js";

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
      h(
        "div",
        { class: "sx-composer-footer" },
        h("div", { class: "sx-composer-counter-wrap" }, counter, noteHint),
        postBtn,
      ),
    ),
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
    postBtn.disabled = !textarea.value.trim() || posting;
  }

  // --- Публикация ---
  let posting = false;
  async function post() {
    if (posting) return;
    const text = textarea.value.trim();
    if (!text) return;
    posting = true;
    postBtn.disabled = true;
    postBtn.textContent = t("composer.posting");
    try {
      const tweet = await createTweet({ text, replyTo, quoteUrl });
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

  // --- Закрытие ---
  function close() {
    backdrop.remove();
    document.removeEventListener("keydown", onKeydown, true);
    if (active?.close === close) active = null;
  }

  function onKeydown(e) {
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
    }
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
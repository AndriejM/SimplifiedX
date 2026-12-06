import { h } from "../dom.js";
import { tweetCard } from "../components/tweet-card.js";
import { getTweetDetail } from "../../api/tweet.js";
import { navigate } from "../app.js";

// Страница твита: ледер-твит + ответы (TweetDetail),
// догрузка ответов по cursor-bottom.

export function renderTweetPage(root, tweetId) {
  let cursor = null;
  let loading = false;
  let totalReplies = 0;

  const status = h("p", { class: "sx-status sx-muted" }, "Загрузка...");
  const back = h(
    "button",
    {
      class: "sx-back",
      onClick: () => (history.length > 1 ? history.back() : navigate("/")),
    },
    "← Назад",
  );
  const lead = h("div", { class: "sx-tweet-lead" });
  const repliesTitle = h("h2", { class: "sx-section-title", hidden: true }, "Ответы");
  const noReplies = h("p", { class: "sx-muted", hidden: true }, "Ответов нет");
  const replies = h("div", { class: "sx-tweet-list" });
  const loadMore = h(
    "button",
    { class: "sx-button", hidden: true, onClick: () => loadReplies(true) },
    "Показать ещё ответы",
  );

  async function loadReplies(append) {
    if (loading) return;
    loading = true;
    loadMore.disabled = true;
    if (!append) status.textContent = "Загрузка...";
    try {
      const { tweet, replies: newReplies, cursorBottom } = await getTweetDetail(
        tweetId,
        cursor,
      );
      if (!append) {
        if (!tweet) {
          status.textContent = "Твит не найден";
          return;
        }
        lead.replaceChildren(tweetCard(tweet, { lead: true }));
        status.hidden = true;
      }
      cursor = cursorBottom;
      if (newReplies.length) {
        totalReplies += newReplies.length;
        replies.append(...newReplies.map((t) => tweetCard(t)));
        repliesTitle.hidden = false;
        noReplies.hidden = true;
      } else if (!append) {
        repliesTitle.hidden = true;
        noReplies.hidden = false;
      }
      // X возвращает cursor-bottom даже для твитов без ответов —
      // не показываем кнопку, если ответов нет и счётчик тоже нулевой
      loadMore.hidden =
        !cursorBottom || (totalReplies === 0 && (tweet?.replyCount ?? 0) === 0);
    } catch (err) {
      status.hidden = false;
      status.textContent = `Ошибка: ${err.message}`;
    } finally {
      loading = false;
      loadMore.disabled = false;
    }
  }

  root.append(back, status, lead, repliesTitle, noReplies, replies, loadMore);
  loadReplies(false);
}
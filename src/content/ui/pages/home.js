import { h } from "../dom.js";
import { t, tPlural } from "../../../shared/i18n.js";
import { tweetCard } from "../components/tweet-card.js";
import { getFollowingTimeline, getForYouTimeline } from "../../api/timeline.js";
import { getSettingsSync } from "../../../shared/settings.js";

// Страница «Лента»: вкладки «Подписки» / «Для тебя»,
// бесконечный скролл по cursor-bottom.
//
// Плюс опрос новых твитов по таймеру (как оригинальный X и OldTwitter):
// каждые NEW_TWEETS_POLL_MS тянем первую страницу активной ленты и, если
// появились твиты, которых ещё нет в списке, показываем над лентой кнопку
// «Показать N новых твитов». По клику лента перезагружается с начала.

const FEEDS = {
  following: { labelKey: "home.following", load: getFollowingTimeline },
  forYou: { labelKey: "home.forYou", load: getForYouTimeline },
};

// Как часто проверять появление новых твитов (мс).
const NEW_TWEETS_POLL_MS = 60_000;

// Таймер опроса — на уровне модуля: renderHome вызывается заново при каждой
// свежей отрисовке страницы (истёк кеш, публикация твита), поэтому предыдущий
// таймер гасим, чтобы не накапливать дубли. Пока страница лежит в кеше
// страниц (неактивна), таймер продолжает тикать, но ничего не делает —
// проверку root.isConnected пропускает.
let homePollTimer = null;

// Эффективное время создания контента твита (мс). У ретвита собственное
// created_at — время репоста (свежее), а контент — старый оригинал, поэтому
// для ретвитов берём время оригинального твита: репост старого твита не должен
// считаться «новым» (как и переранжированный алгоритмом старый твит).
function tweetContentTime(tw) {
  const source =
    tw.isRetweet && tw.retweetedStatus?.createdAt ? tw.retweetedStatus : tw;
  const time = new Date(source.createdAt).getTime();
  return Number.isNaN(time) ? 0 : time;
}

export function renderHome(root) {
  if (homePollTimer) clearInterval(homePollTimer);

  let activeFeed = "following";
  let cursor = null;
  let loading = false;
  let sentinelVisible = false;
  // Счётчик поколений: переключение вкладки инвалидирует уже запущенные,
  // но не завершившиеся запросы (иначе их ответ попадёт в список другой
  // вкладки). Та же схема, что в pages/notifications.js.
  let generation = 0;
  // id твитов, уже отрисованных в списке. Нужны опросу, чтобы считать только
  // по-настоящему новые. Берём tweet.id (для ретвита — id самой записи
  // ретвита, а не оригинального твита) — та же дедупликация, что в OldTwitter.
  const shownIds = new Set();
  // Время самого свежего твита, уже показанного в списке (мс). Опрос считает
  // «новыми» только твиты, созданные позже этой метки — иначе в счётчик
  // попадали бы старые твиты, которые алгоритм («Для тебя») поднял заново
  // после новых лайков, или репосты старых твитов. Сбрасывается при каждой
  // свежей загрузке ленты и пересчитывается по загруженным твитам.
  let lastSeenAt = 0;
  // Сколько новых твитов нашёл опрос (0 — кнопка скрыта).
  let newCount = 0;

  const status = h("p", { class: "sx-status sx-muted" });
  const list = h("div", { class: "sx-tweet-list" });
  const tabs = h("div", { class: "sx-tabs" });
  const sentinelHint = h("span", {});
  const sentinel = h("div", { class: "sx-sentinel" }, sentinelHint);

  // Кнопка «Показать N новых твитов» над лентой (скрыта, когда newCount = 0).
  const newTweetsBtn = h("button", {
    class: "sx-new-tweets",
    onClick: () => {
      newCount = 0;
      renderNewTweetsButton();
      load(false); // перезагружаем ленту с начала
      window.scrollTo(0, 0);
    },
  });
  newTweetsBtn.hidden = true;

  function renderNewTweetsButton() {
    if (newCount > 0) {
      newTweetsBtn.textContent = tPlural("home.newTweets", newCount, {
        count: newCount,
      });
      newTweetsBtn.hidden = false;
    } else {
      newTweetsBtn.hidden = true;
    }
  }

  // Опрос: тянем первую страницу активной ленты и считаем по-настоящему новые
  // твиты. Best-effort: ошибки глотаем — повторим на следующем тике.
  async function pollNewTweets() {
    // Не опрашиваем, пока страницы нет в DOM (лежит в кеше страниц) или вкладка
    // в фоне, и не вмешиваемся в уже идущую загрузку.
    if (!root.isConnected || document.hidden || loading) return;
    const feedKey = activeFeed;
    try {
      const { tweets } = await FEEDS[feedKey].load(null);
      // Пока ждали ответ, вкладку переключили или началась загрузка —
      // результат уже неактуален.
      if (activeFeed !== feedKey || loading) return;
      // Считаем только по-настоящему новые: ещё не отрисованных И созданных
      // позже самого свежего уже показанного. Фильтр по дате отсекает старые
      // твиты, поднятые алгоритмом заново («Для тебя» переранжирует и даёт
      // новый импульс постам с чужими лайками), и репосты старых твитов —
      // у них свежий ID записи, но старый контент (см. tweetContentTime).
      // Ретвиты можно полностью исключить настройкой countRetweets.
      const countRetweets = getSettingsSync().countRetweets;
      newCount = tweets.filter((tw) => {
        if (shownIds.has(tw.id)) return false;
        if (tw.isRetweet && !countRetweets) return false;
        return tweetContentTime(tw) > lastSeenAt;
      }).length;
      renderNewTweetsButton();
    } catch {
      /* best-effort: опрос не критичен */
    }
  }

  // Бесконечный скролл: когда sentinel у нижнего края экрана (с запасом
  // rootMargin) и есть cursor-bottom — грузим следующую страницу.
  // sentinelVisible + вызов в finally обрабатывают случай, когда первая
  // страница не заполнила экран (повторного события IntersectionObserver
  // не будет).
  const observer = new IntersectionObserver(
    (entries) => {
      sentinelVisible = entries[0].isIntersecting;
      maybeLoadMore();
    },
    { rootMargin: "600px 0px" },
  );
  observer.observe(sentinel);

  function maybeLoadMore() {
    if (sentinelVisible && sentinel.isConnected && cursor && !loading) {
      load(true);
    }
  }

  function renderTabs() {
    tabs.replaceChildren(
      ...Object.entries(FEEDS).map(([key, feed]) =>
        h(
          "button",
          {
            class: `sx-tab${key === activeFeed ? " active" : ""}`,
            onClick: () => {
              if (activeFeed === key) return;
              activeFeed = key;
              cursor = null;
              list.replaceChildren();
              renderTabs();
              load(false);
            },
          },
          t(feed.labelKey),
        ),
      ),
    );
  }

  async function load(append) {
    // Догрузку блокируем, если уже грузим; свежую загрузку (вкладки/первый
    // вход) — нет: она инвалидирует предыдущую через gen.
    if (append && loading) return;
    const gen = ++generation;
    loading = true;
    // Свежая загрузка (переключение вкладки / первый вход / перезагрузка после
    // кнопки «показать новые»): показываем свежую ленту, поэтому сбрасываем
    // счётчик новых твитов и прячем кнопку.
    if (!append) {
      // Свежая загрузка всегда начинается с первой страницы: сбрасываем cursor,
      // иначе подхватится «нижний» курсор последней страницы бесконечного
      // скролла и вместо свежих твитов загрузится следующая (старая) страница —
      // именно из-за этого кнопка «показать новые» показывала старые записи.
      cursor = null;
      newCount = 0;
      renderNewTweetsButton();
    }
    sentinelHint.textContent = append ? t("common.loading") : "";
    status.textContent = append ? "" : t("home.loadingFeed");
    try {
      const { tweets, cursorBottom } = await FEEDS[activeFeed].load(cursor);
      if (gen !== generation) return; // устаревший ответ — отбрасываем
      cursor = cursorBottom;
      if (!append) {
        list.replaceChildren();
        shownIds.clear();
        lastSeenAt = 0;
      }
      list.append(...tweets.map(tweetCard));
      for (const tw of tweets) {
        shownIds.add(tw.id);
        const time = tweetContentTime(tw);
        if (time > lastSeenAt) lastSeenAt = time;
      }
      status.textContent = tweets.length
        ? t("home.shownCount", { count: list.children.length })
        : t("home.noTweets");
    } catch (err) {
      if (gen !== generation) return;
      status.textContent = t("common.error", { message: err.message });
    } finally {
      if (gen === generation) {
        loading = false;
        sentinelHint.textContent = "";
        maybeLoadMore();
      }
    }
  }

  renderTabs();
  root.append(
    h("h1", { class: "sx-page-title" }, t("home.title")),
    tabs,
    newTweetsBtn,
    status,
    list,
    sentinel,
  );
  load(false);
  homePollTimer = setInterval(pollNewTweets, NEW_TWEETS_POLL_MS);
}
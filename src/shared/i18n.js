// Локализация интерфейса (этап 7).
//
// Поддерживаемые языки: английский (en) и русский (ru). Настройка
// language = "auto" определяет язык по браузеру (ru-* → русский, иначе
// английский).
//
// t(key, params) подставляет {placeholder} из params. Если ключ не найден —
// fallback на английский, затем на сам ключ.
//
// ВАЖНО: i18n должен быть инициализирован (initI18n) до первого рендера UI.
// Строки на уровне модулей не вычисляются — все t() вызываются внутри
// функций рендера/обработчиков.

const dictionaries = {
  en: {
    // Общие
    "common.loading": "Loading...",
    "common.error": "Error: {message}",
    "common.close": "Close",
    "common.unknownError": "unknown error",

    // Навигация
    "nav.feed": "Home",
    "nav.notifications": "Notifications",
    "nav.bookmarks": "Bookmarks",
    "nav.lists": "Lists",
    "nav.search": "Search",
    "nav.settings": "Settings",

    // Переключение интерфейсов
    "ui.toOriginal": "Original X",
    "ui.backToPlugin": "Simplified X",
    "ui.toggleTitle":
      "Switch between the simplified interface and the original X",

    // Лента
    "home.title": "Home",
    "home.following": "Following",
    "home.forYou": "For you",
    "home.loadingFeed": "Loading feed...",
    "home.shownCount": "Tweets shown: {count}",
    "home.noTweets": "No tweets",
    "home.newTweets": {
      one: "Show {count} new post",
      other: "Show {count} new posts",
    },

    // Закладки
    "bookmarks.title": "Bookmarks",
    "bookmarks.loading": "Loading bookmarks...",
    "bookmarks.shownCount": "Bookmarks shown: {count}",
    "bookmarks.none": "No bookmarks",

    // Поиск
    "search.title": "Search",
    "search.placeholder": "Search on X",
    "search.submit": "Search",
    "search.prompt": "Enter a search query.",
    "search.loading": "Searching...",
    "search.shownCount": "Results shown: {count}",
    "search.none": "No results",
    "search.product.top": "Top",
    "search.product.latest": "Latest",
    "search.product.people": "People",

    // Профиль
    "profile.title": "Profile",
    "profile.loading": "Loading profile...",
    "profile.loadingFeed": "Loading posts...",
    "profile.locked": "This account is private",
    "profile.joined": "Joined {date}",
    "profile.tweets": "Posts",
    "profile.following": "Following",
    "profile.followers": "Followers",
    "profile.tabTweets": "Posts",
    "profile.tabMedia": "Media",
    "profile.shownCount": "Shown: {count}",
    "profile.none": "Nothing here yet",

    // Списки
    "lists.title": "Lists",
    "lists.loading": "Loading lists...",
    "lists.none": "You don't have any lists",
    "lists.untitled": "Untitled list",
    "lists.memberCount": "{count} members",
    "lists.detailTitle": "List",
    "lists.loadingTweets": "Loading list...",
    "lists.shownCount": "Tweets shown: {count}",
    "lists.noneTweets": "This list is empty",

    // Уведомления
    "notifications.title": "Notifications",
    "notifications.all": "All",
    "notifications.mentions": "Mentions",
    "notifications.loading": "Loading notifications...",
    "notifications.none": "No notifications",
    "notifications.newBadge": {
      one: "{count} new notification",
      other: "{count} new notifications",
    },

    // Страница твита
    "tweet.back": "← Back",
    "tweet.replies": "Replies",
    "tweet.noReplies": "No replies",
    "tweet.showMoreReplies": "Show more replies",
    "tweet.notFound": "Tweet not found",
    "tweet.translateFrom": "Translate from {lang}",
    "tweet.translating": "Translating...",
    "tweet.translatedFrom": "Translated from {lang}",
    "tweet.showOriginal": "Show original",
    "tweet.retweetedBy": "{name} retweeted",
    "tweet.someone": "Someone",

    // Действия
    "action.reply": "Reply",
    "action.retweet": "Retweet",
    "action.unretweet": "Undo retweet",
    "action.like": "Like",
    "action.unlike": "Unlike",
    "action.bookmark": "Bookmark",
    "action.unbookmark": "Remove bookmark",
    "action.more": "More",
    "action.quote": "Quote",
    "action.follow": "Follow @{user}",
    "action.unfollow": "Unfollow @{user}",
    "action.block": "Block @{user}",
    "action.unblock": "Unblock @{user}",
    "action.noActions": "No actions",
    "action.delete": "Delete post",
    "action.confirmDelete": "Delete this post? This can't be undone.",
    "action.confirmUnfollow": "Unfollow @{user}?",
    "action.confirmBlock":
      "Block @{user}? They won't be able to follow you or see your posts.",

    // Композер
    "composer.titleReply": "Reply",
    "composer.titleQuote": "Quote",
    "composer.titleNew": "New post",
    "composer.placeholderReply": "Post your reply?",
    "composer.placeholder": "What's happening?!",
    "composer.noteHint": "will be posted as a note",
    "composer.post": "Post",
    "composer.posting": "Posting...",
    "composer.previewQuote": "Quoted post",
    "composer.previewReply": "Reply",
    "composer.button": "Post",
    "composer.addMedia": "Add media",
    "composer.addEmoji": "Add emoji",
    "composer.uploadingMedia": "Uploading media…",
    "composer.mediaProcessing": "Processing…",
    "composer.mediaTooManyImages": "Up to 4 photos per post",
    "composer.mediaSingleVideo": "Only one video or GIF per post",
    "composer.mediaNoMix": "Can't mix video/GIF with photos",
    "composer.mediaTooLarge": "File is too large (max {size})",

    // Эмодзи (пикер композера)
    "emoji.cat.smileys": "Faces",
    "emoji.cat.people": "People",
    "emoji.cat.animals": "Animals",
    "emoji.cat.food": "Food",
    "emoji.cat.activity": "Activity",
    "emoji.cat.travel": "Travel",
    "emoji.cat.objects": "Objects",
    "emoji.cat.symbols": "Symbols",

    // Скачивание
    "download.title": "Download",
    "download.downloading": "Downloading…",
    "download.done": "Downloaded",
    "download.error": "Download error",
    "download.failed": "Download failed: {error}",
    "download.startFailed": "Couldn't start download: {error}",

    // Тосты
    "toast.followed": "You followed",
    "toast.unfollowed": "You unfollowed",
    "toast.blocked": "User blocked",
    "toast.unblocked": "User unblocked",
    "toast.posted": "Posted",
    "toast.deleted": "Post deleted",

    // API
    "api.notLoggedIn": "Not logged in to X — sign in on the site",
    "api.unparsable": "HTTP {status}: unparsable response",
    "api.error": "API error (code {code})",
    "api.userNotFound": "viewerQuery: user data not received",
    "api.staleQueryId":
      "Request {operation} failed (404): queryId is likely outdated — update it in queries.js",
    "api.rateLimited": "Rate limit exceeded — retry after {time}",
    "api.rateLimitedNoTime": "Rate limit exceeded — retry later",

    // Публикация
    "compose.emptyError": "Post can't be empty",
    "compose.emptyResponse": "Empty API response when posting",
    "compose.unexpectedResponse": "Unexpected API response when posting",

    // Загрузка медиа
    "media.uploadFailed": "Media upload failed (HTTP {status})",
    "media.noMediaId": "X didn't return a media ID",
    "media.processingTimeout": "Media processing timed out",
    "media.processingFailed": "X rejected the media (code {code})",

    // Перевод
    "translate.unavailable":
      "Translation temporarily unavailable (rate limit until {time})",
    "translate.notReceived": "Translation not received",

    // Время (относительные метки)
    "time.sec": "s",
    "time.min": "m",
    "time.hour": "h",
    "time.day": "d",

    // Настройки
    "settings.title": "Settings",
    "settings.appearance": "Appearance",
    "settings.theme": "Theme",
    "settings.themeAuto": "Auto",
    "settings.themeLight": "Light",
    "settings.themeDark": "Dark",
    "settings.language": "Language",
    "settings.languageAuto": "Auto (browser)",
    "settings.cardFont": "Card font size",
    "settings.feedWidth": "Feed width",
    "settings.feed": "Feed",
    "settings.countRetweets": "Count retweets",
    "settings.countRetweetsHint":
      "Affects the \"new tweets\" counter. Retweets of old posts are never counted.",

    // Горячие клавиши
    "hotkeys.title": "Keyboard shortcuts",
    "hotkeys.newTweet": "New post",
    "hotkeys.goHome": "Go to Home",
    "hotkeys.goNotifications": "Go to Notifications",
    "hotkeys.goBookmarks": "Go to Bookmarks",
    "hotkeys.goSettings": "Go to Settings",
    "hotkeys.help": "Show this help",
  },

  ru: {
    // Общие
    "common.loading": "Загрузка...",
    "common.error": "Ошибка: {message}",
    "common.close": "Закрыть",
    "common.unknownError": "неизвестная ошибка",

    // Навигация
    "nav.feed": "Лента",
    "nav.notifications": "Уведомления",
    "nav.bookmarks": "Закладки",
    "nav.lists": "Списки",
    "nav.search": "Поиск",
    "nav.settings": "Настройки",

    // Переключение интерфейсов
    "ui.toOriginal": "Оригинальный X",
    "ui.backToPlugin": "Упрощённый X",
    "ui.toggleTitle":
      "Переключаться между упрощённым интерфейсом и оригинальным X",

    // Лента
    "home.title": "Лента",
    "home.following": "Подписки",
    "home.forYou": "Для тебя",
    "home.loadingFeed": "Загрузка ленты...",
    "home.shownCount": "Показано твитов: {count}",
    "home.noTweets": "Твитов нет",
    "home.newTweets": {
      one: "Показать {count} новый твит",
      few: "Показать {count} новых твита",
      many: "Показать {count} новых твитов",
    },

    // Закладки
    "bookmarks.title": "Закладки",
    "bookmarks.loading": "Загрузка закладок...",
    "bookmarks.shownCount": "Показано закладок: {count}",
    "bookmarks.none": "Закладок нет",

    // Поиск
    "search.title": "Поиск",
    "search.placeholder": "Поиск в X",
    "search.submit": "Найти",
    "search.prompt": "Введите поисковый запрос.",
    "search.loading": "Ищем...",
    "search.shownCount": "Показано результатов: {count}",
    "search.none": "Ничего не найдено",
    "search.product.top": "Топ",
    "search.product.latest": "Актуальные",
    "search.product.people": "Люди",

    // Профиль
    "profile.title": "Профиль",
    "profile.loading": "Загрузка профиля...",
    "profile.loadingFeed": "Загрузка твитов...",
    "profile.locked": "Аккаунт закрытый",
    "profile.joined": "На X с {date}",
    "profile.tweets": "Твитов",
    "profile.following": "Подписок",
    "profile.followers": "Подписчиков",
    "profile.tabTweets": "Твиты",
    "profile.tabMedia": "Медиа",
    "profile.shownCount": "Показано: {count}",
    "profile.none": "Здесь пока пусто",

    // Списки
    "lists.title": "Списки",
    "lists.loading": "Загрузка списков...",
    "lists.none": "У вас пока нет списков",
    "lists.untitled": "Список без названия",
    "lists.memberCount": "Участников: {count}",
    "lists.detailTitle": "Список",
    "lists.loadingTweets": "Загрузка списка...",
    "lists.shownCount": "Показано твитов: {count}",
    "lists.noneTweets": "В этом списке пусто",

    // Уведомления
    "notifications.title": "Уведомления",
    "notifications.all": "Все",
    "notifications.mentions": "Упоминания",
    "notifications.loading": "Загрузка уведомлений...",
    "notifications.none": "Уведомлений нет",
    "notifications.newBadge": {
      one: "{count} новое уведомление",
      few: "{count} новых уведомления",
      many: "{count} новых уведомлений",
    },

    // Страница твита
    "tweet.back": "← Назад",
    "tweet.replies": "Ответы",
    "tweet.noReplies": "Ответов нет",
    "tweet.showMoreReplies": "Показать ещё ответы",
    "tweet.notFound": "Твит не найден",
    "tweet.translateFrom": "Перевести с {lang}",
    "tweet.translating": "Переводим...",
    "tweet.translatedFrom": "Переведено с {lang}",
    "tweet.showOriginal": "Показать оригинал",
    "tweet.retweetedBy": "{name} ретвитнул(а)",
    "tweet.someone": "Кто-то",

    // Действия
    "action.reply": "Ответить",
    "action.retweet": "Ретвит",
    "action.unretweet": "Убрать ретвит",
    "action.like": "Нравится",
    "action.unlike": "Убрать лайк",
    "action.bookmark": "В закладки",
    "action.unbookmark": "Убрать из закладок",
    "action.more": "Ещё",
    "action.quote": "Цитировать",
    "action.follow": "Подписаться на @{user}",
    "action.unfollow": "Отписаться от @{user}",
    "action.block": "Заблокировать @{user}",
    "action.unblock": "Разблокировать @{user}",
    "action.noActions": "Нет действий",
    "action.delete": "Удалить твит",
    "action.confirmDelete": "Удалить этот твит? Действие необратимо.",
    "action.confirmUnfollow": "Отписаться от @{user}?",
    "action.confirmBlock":
      "Заблокировать @{user}? Пользователь не сможет подписаться на вас и смотреть ваши твиты.",

    // Композер
    "composer.titleReply": "Ответить",
    "composer.titleQuote": "Цитировать",
    "composer.titleNew": "Новый твит",
    "composer.placeholderReply": "Твитнуть ответ?",
    "composer.placeholder": "Что происходит?!",
    "composer.noteHint": "будет опубликован как заметка",
    "composer.post": "Твитнуть",
    "composer.posting": "Публикация...",
    "composer.previewQuote": "Цитируемый твит",
    "composer.previewReply": "Ответ",
    "composer.button": "Написать",
    "composer.addMedia": "Добавить медиа",
    "composer.addEmoji": "Эмодзи",
    "composer.uploadingMedia": "Загрузка медиа…",
    "composer.mediaProcessing": "Обработка…",
    "composer.mediaTooManyImages": "Не больше 4 фото в твите",
    "composer.mediaSingleVideo": "Только одно видео или GIF в твите",
    "composer.mediaNoMix": "Нельзя смешивать видео/GIF с фото",
    "composer.mediaTooLarge": "Файл слишком большой (макс. {size})",

    // Эмодзи (пикер композера)
    "emoji.cat.smileys": "Смайлы",
    "emoji.cat.people": "Люди",
    "emoji.cat.animals": "Животные",
    "emoji.cat.food": "Еда",
    "emoji.cat.activity": "Активность",
    "emoji.cat.travel": "Путешествия",
    "emoji.cat.objects": "Предметы",
    "emoji.cat.symbols": "Символы",

    // Скачивание
    "download.title": "Скачать",
    "download.downloading": "Скачивается…",
    "download.done": "Скачано",
    "download.error": "Ошибка скачивания",
    "download.failed": "Скачивание не удалось: {error}",
    "download.startFailed": "Не удалось начать скачивание: {error}",

    // Тосты
    "toast.followed": "Вы подписались",
    "toast.unfollowed": "Вы отписались",
    "toast.blocked": "Пользователь заблокирован",
    "toast.unblocked": "Пользователь разблокирован",
    "toast.posted": "Опубликовано",
    "toast.deleted": "Твит удалён",

    // API
    "api.notLoggedIn": "Не авторизованы в X — войдите в аккаунт на сайте",
    "api.unparsable": "HTTP {status}: ответ не разобран",
    "api.error": "Ошибка API (код {code})",
    "api.userNotFound": "viewerQuery: данные пользователя не получены",
    "api.staleQueryId":
      "Запрос {operation} не сработал (404): queryId, вероятно, устарел — обнови его в queries.js",
    "api.rateLimited": "Превышен лимит запросов — повторите после {time}",
    "api.rateLimitedNoTime": "Превышен лимит запросов — повторите позже",

    // Публикация
    "compose.emptyError": "Твит не может быть пустым",
    "compose.emptyResponse": "Пустой ответ API при публикации",
    "compose.unexpectedResponse": "Неожиданный ответ API при публикации",

    // Загрузка медиа
    "media.uploadFailed": "Не удалось загрузить медиа (HTTP {status})",
    "media.noMediaId": "X не вернул ID медиа",
    "media.processingTimeout": "Обработка медиа не завершилась",
    "media.processingFailed": "X отклонил медиа (код {code})",

    // Перевод
    "translate.unavailable":
      "Перевод временно недоступен (rate-limit до {time})",
    "translate.notReceived": "Перевод не получен",

    // Время (относительные метки)
    "time.sec": "с",
    "time.min": "м",
    "time.hour": "ч",
    "time.day": "д",

    // Настройки
    "settings.title": "Настройки",
    "settings.appearance": "Оформление",
    "settings.theme": "Тема",
    "settings.themeAuto": "Авто",
    "settings.themeLight": "Светлая",
    "settings.themeDark": "Тёмная",
    "settings.language": "Язык",
    "settings.languageAuto": "Авто (язык браузера)",
    "settings.cardFont": "Размер шрифта карточки",
    "settings.feedWidth": "Ширина ленты",
    "settings.feed": "Лента",
    "settings.countRetweets": "Учитывать ретвиты",
    "settings.countRetweetsHint":
      "Влияет на счётчик «новых твитов». Ретвиты старых постов не учитываются.",

    // Горячие клавиши
    "hotkeys.title": "Горячие клавиши",
    "hotkeys.newTweet": "Новый твит",
    "hotkeys.goHome": "Перейти к ленте",
    "hotkeys.goNotifications": "Перейти к уведомлениям",
    "hotkeys.goBookmarks": "Перейти к закладкам",
    "hotkeys.goSettings": "Перейти к настройкам",
    "hotkeys.help": "Показать эту справку",
  },
};

// Языки, для которых есть словарь (порядок — для будущих расширений).
export const SUPPORTED_LANGUAGES = ["en", "ru"];

let currentLanguage = "en";

// "auto" → язык браузера; иначе — сам язык, если он поддержится.
export function resolveLanguage(pref) {
  if (!pref || pref === "auto") {
    const browser = (navigator.language || "en").split(/[-_]/)[0].toLowerCase();
    return SUPPORTED_LANGUAGES.includes(browser) ? browser : "en";
  }
  return SUPPORTED_LANGUAGES.includes(pref) ? pref : "en";
}

// Установить текущий язык из настроек. Возвращает разрешённый язык.
export function initI18n(settings) {
  currentLanguage = resolveLanguage(settings?.language);
  return currentLanguage;
}

export function getLanguage() {
  return currentLanguage;
}

// Категория множественного числа для количества n.
// В русском три формы (one/few/many), в английском — две (one/other).
function pluralCategory(lang, n) {
  if (lang === "ru") {
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return "one"; // 1, 21, 31...
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20))
      return "few"; // 2–4, 22–24...
    return "many"; // 5–20, 25–31...
  }
  return n === 1 ? "one" : "other";
}

// Перевод строки с подстановкой {placeholder}.
export function t(key, params = {}) {
  const dict = dictionaries[currentLanguage] ?? dictionaries.en;
  let str = dict[key] ?? dictionaries.en[key] ?? key;
  // Склоняемые ключи хранятся объектом форм (см. tPlural) — если t() вызвали
  // на таком ключе, возвращаем сам ключ, а не объект.
  if (typeof str !== "string") str = key;
  if (params && typeof str === "string") {
    str = str.replace(/\{(\w+)\}/g, (match, name) =>
      params[name] !== undefined ? String(params[name]) : match,
    );
  }
  return str;
}

// Перевод с выбором формы по количеству: tPlural(key, count).
// Склоняемые записи словаря — объект { one, few?, many?, other }.
export function tPlural(key, count, params = {}) {
  const dict = dictionaries[currentLanguage] ?? dictionaries.en;
  const forms = dict[key] ?? dictionaries.en[key];
  if (!forms || typeof forms !== "object") return t(key, params);
  const cat = pluralCategory(currentLanguage, count);
  let str = forms[cat] ?? forms.other ?? forms.few ?? forms.many ?? forms.one;
  if (typeof str !== "string") return t(key, params);
  if (params) {
    str = str.replace(/\{(\w+)\}/g, (match, name) =>
      params[name] !== undefined ? String(params[name]) : match,
    );
  }
  return str;
}
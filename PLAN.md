# Simplified X — план проекта

Хром-расширение, которое заменяет интерфейс x.com на упрощённый и удобный:
ленты, уведомления, публикация твитов, перевод, скачивание медиа.

---

## 1. Результаты изучения примеров

### 1.1 OldTwitter (`jgejdcdoeeabklepnkdbglgccjpdgpmf`, v1.9.12)

Полная замена клиента Twitter. Архитектура:

- **Блокировка оригинала**: content-script стартует в `document_start` и
  MutationObserver'ом блокирует все `<script>` страницы (меняет `type` и
  удаляет узлы), поэтому React-приложение X не монтируется. Расширение
  строит собственный DOM.
- **Аутентификация** (всё из сессии пользователя, никаких ключей):
  - `Authorization: Bearer <публичный токен веб-клиента>` — захардкожен,
    стабилен годами (`AAAAAAAA...ANRILg...`);
  - `x-csrf-token` — читается из cookie `ct0` (не HttpOnly);
  - `x-twitter-auth-type: OAuth2Session`, `credentials: "include"`.
- **API** — внутренние эндпоинты X, запросы с того же origin:
  - GraphQL: `/i/api/graphql/<queryId>/<Operation>?variables=...&features=...`
    (GET для чтения, POST `{variables, queryId}` для мутаций);
  - REST v1.1: `/i/api/1.1/...` (подписки, блоки, закладки, перевод);
  - REST v2: `/i/api/2/notifications/all.json`.
- **Перевод** — через собственный сервис X
  (`/i/api/1.1/strato/.../translation/service/translateTweet`, бэкенд Google),
  фallback на `api.x.com/1.1/translations/show.json` (Microsoft).
  Кэш в `chrome.storage.local` на 4 часа, учёт rate-limit заголовков.
  **Ключей не требует** — работает через сессию пользователя.
- **declarativeNetRequest**: снимает CSP/X-Frame-Options, блокирует `sw.js`.
-Escape hatch: `?newtwitter=true` возвращает оригинальный клиент.

### 1.2 Twitter Media Downloader (`mnhplkjdinbjioeikmegofbaihlepagb`, v2.0.1)

Работает поверх оригинального UI:

- `capture.js` (MAIN world): перехватывает `fetch`/`XHR`, ловит GraphQL-ответы
  ~25 эндпоинтов таймлайнов и пересылает их в изолированный content-script;
  дополнительно парсит inline SSR-скрипты (`kind: "Result.Ok"`).
- Content-script: кэш твитов (id → media URL), сопоставление с `<article>`
  в DOM, инъекция кнопки «Скачать».
- Service worker: `chrome.downloads.download({url, filename, conflictAction:
  "uniquify"})`, отслеживание статуса через `chrome.downloads.onChanged`.

**Вывод для нас**: перехват не нужен — свой клиент и так получает media URL
(`media_url_https`, `video_info.variants[]`) из ответов API. Остаётся только
кнопка + `chrome.downloads`.

### 1.3 DeepL (`cofdbpoegempjloogbagkncekinflcnj`, v1.109.0)

Универсальный переводчик страниц: свой тяжёлый бандл (1.4 MB), авторизация
через сессию deepl.com или API-ключ. Для перевода твитов **не нужен**:
встроенный сервис перевода X (как в OldTwitter) покрывает фичу без ключей
и без сторонних зависимостей. DeepL можно оставить как опциональный fallback
на будущее (требует аккаунт/ключ).

---

## 2. Архитектурное решение

**Полная замена клиента** (подход OldTwitter), а не оверлей поверх React:

- Полный контроль над интерфейсом → «упрощённый ГУИ» без борьбы с виртуальным
  DOM X.
- Футер твита с кнопками и счётчиками, кнопка перевода, кнопка скачивания —
  часть наших собственных карточек.
- Медиа-скачивание тривиально: URL уже есть в данных API.
- Перевод — через сервис X, без ключей.

Издержки: нужно самим поддерживать список queryId (хэши меняются при
деплоях X). Митигация: единый реестр `api/queries.js` + документированный
процесс обновления + в перспективе авто-извлечение из бандлов страницы.

**Escape hatch**: `?original=true` в URL — оригинальный клиент без изменений.

## 3. Стек

- Manifest V3, чистый JS (ES-модули) + CSS. Без фреймворков.
- Сборка: **esbuild** (контент-скрипт и service worker бандлятся по одному
  файлу; CSS из импортов извлекается автоматически).
- Хранение: `chrome.storage.local` (кэш переводов, настройки), в-memory
  состояние UI.

## 4. Структура проекта

```
├── examples/                  # референс (не в git — сторонний код)
├── public/
│   └── manifest.json
├── scripts/
│   └── build.mjs              # esbuild: dev (watch) / build
├── src/
│   ├── background/
│   │   └── index.js           # service worker (скачивание, сообщения)
│   ├── content/
│   │   ├── index.js           # точка входа: блокировка оригинала, mount
│   │   ├── block-original.js  # блокировка скриптов X
│   │   ├── api/
│   │   │   ├── client.js      # fetch-обёртка: bearer + ct0 + заголовки
│   │   │   ├── queries.js     # реестр GraphQL queryId/operations
│   │   │   ├── timeline.js    # HomeLatestTimeline / HomeTimeline
│   │   │   └── parse.js       # GraphQL-ответ → модель Tweet
│   │   ├── ui/
│   │   │   ├── app.js         # оболочка + роутер
│   │   │   ├── dom.js         # h()-хелпер
│   │   │   ├── components/    # tweet-card, action-bar, composer, ...
│   │   │   └── pages/         # home, notifications, tweet, settings
│   │   └── styles/
│   │       └── app.css
│   └── shared/
│       ├── constants.js
│       ├── i18n.js            # словари en/ru + t(key, params)
│       └── settings.js        # тема/язык: chrome.storage + кэш + подписка
├── dist/                      # сборка (в gitignore)
├── package.json
├── PLAN.md
├── LICENSE                    # MIT
├── README.md                  # English
└── README.ru.md               # Русский
```

## 5. Этапы

### Этап 0 — Скелет (готово)
- [x] Структура проекта, manifest V3, esbuild-сборка
- [x] Блокировка оригинального клиента + escape hatch `?original=true`
- [x] Оболочка с навигацией (Лента / Уведомления)
- [x] API-клиент (bearer + ct0) и реестр запросов
- [x] Smoke-тест: загрузка хронологической ленты «Подписки» и рендер
- [x] Git-репозиторий

### Этап 1 — Ленты
- [x] Карточка твита: аватар, имя, @screen_name, время, текст, медиа
      (фото/видео/GIF), цитирование, retweet-метка
- [x] Футер с кнопками и счётчиками: Ответ, Ретвит, В любимое/Убрать,
      Закладки; доп. меню: Подписаться/Отписаться, Заблокировать
- [x] Вкладки «Подписки» (HomeLatestTimeline) и «Для тебя» (HomeTimeline)
- [x] Бесконечный скролл (cursor-bottom), оптимистичные обновления счётчиков
- [x] Страница твита (TweetDetail): ледер-твит + ответы
- [x] Кнопка «Показать N новых твитов» над лентой (добавлено позже)

Примечание по кнопке «Показать N новых твитов» (`src/content/ui/pages/home.js`):
раз в минуту — только пока страница активна (`root.isConnected`) и вкладка
видна (`!document.hidden`) — тянется первая страница активной ленты (запрос
без курсора, cursor бесконечного скролла не трогает). Твиты, которых ещё нет
в отрисованном списке (множество `shownIds`, ключ — `tweet.id`, т.е. для
ретвита id самой записи ретвита — та же дедупликация, что у OldTwitter),
считаются новыми; если они есть, над лентой показывается кнопка с числом
(склонение — `tPlural` в `shared/i18n.js`, русские формы one/few/many). По
клику лента перезагружается с начала (`load(false)`) и скролл вверху. Таймер
опроса — на уровне модуля и гасится при каждой перерисовке страницы, чтобы
не накапливать дубли; ошибки опроса проглатываются (best-effort).

### Этап 2 — Действия
- [x] Favorite/Unfavorite, Retweet/Unretweet, Bookmark/Unbookmark
      (реализованы в рамках этапа 1)
- [x] Follow/Unfollow (`friendships/create|cancel`), Block/Unblock
      (реализованы в рамках этапа 1)
- [x] Удаление своих твитов (`deleteTweetMutation`): пункт «Удалить твит»
      в меню «⋯» карточки, только для своих (принадлежность проверяется
      асинхронно через viewerQuery — он кэшируется в `api/user.js`), с
      подтверждением; после успеха тост и карточка убирается из списка
      (лента/профиль/ответы/страница твита). Проверено живьём 2026-12-19
- [x] Rate-limit handling: учёт `x-rate-limit-reset`/`remaining` для мутаций
      (`api/rateLimit.js`) — при 429 / GraphQL-кодах 88/130 клиент запоминает
      время сброса по ключу операции (имя мутации / путь REST-эндпоинта) и до
      сброса не отправляет мутации под этим ключом: сразу понятная ошибка
      «Превышен лимит запросов — повторите после HH:MM» вместо сжигания
      запросов. Покрывает лайк/ретвит/закладки/публикацию/подписки/блоки;
      у перевода (этап 5) свой backoff был уже раньше

### Этап 3 — Уведомления (готово)
- [x] `/i/api/2/notifications/all.json` + `mentions.json`, пагинация
      (cursor-top/bottom; mark-as-read через `all/last_seen_cursor.json`)
- [x] Типы: лайк, ретвит, ответ, подписка + прочие (тип из `template.type`,
      fallback — `icon.id`); подсветка непрочитанных
      (`markEntriesUnreadGreaterThanSortIndex.sortIndex`)
- [x] Ответ и лайк прямо из уведомления: «Ответить» открывает ветку
      (инлайн-композер — этап 4), «Лайк» — оптимистичный favorite
      целевого твита

### Этап 4 — Публикация твита
- [x] Композер (модальное окно): текст, счётчик 280 (взвешенная длина,
      URL=23), автоответ на >280 — «заметка», Ctrl/Cmd+Enter, Escape,
      аватар текущего пользователя (viewerQuery)
- [x] CreateTweet / CreateNoteTweet (>280 символов; NoteTweet требует
      Premium-подписку аккаунта)
- [x] Ответы (in_reply_to_tweet_id) и цитирование (attachment_url):
      кнопка «Ответить» в карточке/уведомлениях, «Цитировать» в меню твита
- [x] Загрузка медиа (v1.1 `upload.<host>/1.1/media/upload.json`:
      INIT → APPEND чанками по ~1 МБ → FINALIZE → STATUS-опрос обработки;
      форма сверена с OldTwitter 1.9.12): в композере кнопка «Добавить
      медиа», превью фото/GIF/видео с удалением, прогресс загрузки по
      каждому файлу; лимиты X — до 4 фото (≤5 МБ) либо одно видео/GIF
      (≤512 МБ / ≤15 МБ), без смешивания; media_id → CreateTweet
      `media.media_entities`; твит без текста — допустим, если есть медиа;
      уже загруженные mediaId кешируются (повторная попытка после ошибки
      не перекачивает файлы); сетевые сбои — ретраи с backoff
- [x] Пикер эмодзи в композере (как в OldTwitter): кнопка-смайлик рядом
      с «Добавить медиа», попап с вкладками категорий (смайлы, люди,
      животные, еда, активность, путешествия, предметы, символы) и
      сеткой эмодзи; вставка в позицию курсора (заменяет выделение),
      попап остаётся открытым для серии вставок; закрывается кликом вне,
      повторным кликом по кнопке и Escape (сначала попап, затем модалка);
      наборы эмодзи офлайн (`ui/emoji-data.js`), без внешних зависимостей
- [x] Заголовок `x-client-transaction-id` (tx) для всех мутаций
      (`api/txId.js` — порт пакета Lqm1/x-client-transaction-id, MIT):
      без валидного tx анти-автоматизация X молча отбрасывает медиа и
      превращает твит в tombstone (api.x.com → 200 + rest_id, но твит
      удаляется) либо отдаёт жёсткий 344 (same-origin). Сессия: документ
      `/i/jf/` один раз (vk_bytes + ключ анимации спиннера, TTL 5 мин),
      новый tx на каждую мутацию; при 344 — инвалидация сессии и повтор со
      следующим кандидатом tx-пути (канонический `/graphql/<id>/<op>`,
      затем полный путь запроса). Проверено живьём 2026-12-07: твит с
      картинкой создаётся и остаётся

Примечание: только что опубликованный твит появляется в ленте через пару
секунд — это задержка консистентности таймлайнов X (HomeLatestTimeline не
включает твит мгновенно), а не кеш расширения: после публикации кеш ленты
сбрасывается (`invalidatePages`), следующий рендер тянет свежие данные.
Зафиксировано 2026-12-07, оставлено как есть.

### Этап 5 — Перевод
- [x] Определение языка твита (`legacy.lang`) vs язык браузера
- [x] Иконка-кнопка «Перевести с <lang>» в правом верхнем углу карточки
      при несовпадении (текст в тултипе/aria-label)
- [x] Запрос в strato `translateTweet` (Google, живой probe 2026-12-06);
      fallback `translations/show.json` мёртв (404) — оставлен в коде,
      при провале показывается ошибка strato; кэш в storage (4 ч),
      rate-limit через x-rate-limit-* заголовки
- [x] Замена текста на месте; та же иконка-кнопка переключается на «Показать
      оригинал», под текстом — пометка «Переведено с <lang>»

### Этап 6 — Скачивание медиа (готово)
- [x] Кнопка «Скачать» на медиа (оверлей при наведении): фото — оригинал
      (`name=orig`), видео/GIF — лучший mp4 из `video_info.variants`
- [x] `chrome.downloads.download` в папку загрузок браузера
      (без `saveAs`), `conflictAction: "uniquify"`; запрос из контент-скрипта
      в service worker (`download-media`), статус обратно (`download-status`)
- [x] Именование: `<screen_name>_<tweetId>_<index>.<ext>`
      (индекс с 1; расширение фото из `format=`, видео/GIF — mp4)
- [x] Индикация статуса: спиннер «скачивается» → галочка «скачано» /
      красная подсветка + тост при ошибке; сверка идущих загрузок при
      монтировании страницы (`get-active-downloads`)

### Этап 7 — Полировка
- [x] Тёмная тема: светлая / тёмная / авто (по системной схеме). Палитра —
      CSS-переменные, тема разрешается в JS (`data-sx-theme="light|dark"`
      на `<html>`), поэтому в CSS нет медиа-запросов на тему
- [x] Экран настроек — встроенная страница `/settings` (пункт навигации
      «Настройки»), а не отдельная options-страница: клиент и так полностью
      заменяет x.com, так настройки доступнее и применяются без перезагрузки
- [x] Регулировка оформления слайдерами: **размер шрифта карточки** (14–40px)
      и **ширина колонки контента** (480–1600px). Значения — CSS-переменные
      `--sx-card-font` / `--sx-feed-width` на `<html>` (выставляет
      `applyLayout` в `content/index.js`); типографика карточки задаётся
      пропорцией от базы через `calc()`, поэтому масштабируется целиком.
      Во время перетаскивания обновляется только числовая подпись; ширина
      применяется по отпуске ползунка — иначе слайдер лежит внутри ресайзящейся
      колонки и даёт петлю обратной связи (колонка шире → ползунок уезжает →
      значение пересчитывается) и дрожание интерфейса
- [x] Локализация интерфейса: **английский + русский**. Выбор языка в
      настройках («Авто (язык браузера)» / English / Русский). Все строки UI
      вынесены в `src/shared/i18n.js` (словари + `t(key, params)`); смена
      языка перерисовывает интерфейс на лету
- [x] Закладки: страница `/bookmarks` — сохранённые твиты с бесконечным
      скроллом (GraphQL Bookmarks, форма сверена с OldTwitter)
- [x] Горячие клавиши: `n` — новый твит, `g` + буква (`h`/`n`/`b`/`s`) —
      переходы по страницам, `?` — окно справки со списком шорткатов
      (`src/content/ui/hotkeys.js`)
- [x] Кеш страниц (keep-alive): посещённые страницы хранятся в памяти вместе
      с позицией скролла, при возврате контейнер просто возвращается в DOM —
      без повторного запроса и спиннера. TTL 5 мин (затем перерисовка для
      свежести), лимит 30 записей с вытеснением LRU. После публикации твита
      кеш ленты сбрасывается (`invalidatePages`), чтобы новый твит появился
- [x] Поиск: страница `/search?q=...` — GraphQL SearchTimeline, вкладки
      «Топ/Актуальные/Люди», смешанная выдача (твиты + пользователи),
      бесконечный скролл. Ключ кеша учитывает query string
- [x] Профиль: страница `/user/:screenName` — шапка (UserByScreenName: bio,
      статистика, дата регистрации) + вкладки «Твиты» (UserTweets) / «Медиа»
      (UserMedia, сетка). Клик по пользователю в поиске ведёт на профиль
- [x] Списки: страница `/lists` (мои списки, ListsManagementPageTimeline) +
      `/lists/:id` (твиты списка, ListLatestTweetsTimeline, треды
      list-conversation-* разворачиваются в плоский список). Устойчивость к
      частичным ошибкам GraphQL: X отвечает 200 с данными И errors[] (например
      DecodeException на вложенном поле) — чтения терпимы к таким ошибкам при
      наличии data, мутации строги (`allowPartial` в client.js)
- [x] Устойчивость queryId: `graphqlRead` (GET→POST fallback на двух роутерах)
      + диагностируемая ошибка «queryId устарел» при 404 на всех попытках +
      задокументированный manual-процесс обновления хэшей (шапка queries.js).
      Полный авто-поиск queryId из бандлов X — отложен как опциональное
      развитие (требует host_permissions на abs.twimg.com и парсинга бандла)

Примечание по настройкам: хранятся в `chrome.storage.local` (ключ `settings`:
`theme`, `language`, `cardFont`, `feedWidth`), модуль `src/shared/settings.js`
держит синхронный кэш и подписку `onSettingsChange` — изменения синхронизируются
между вкладками. Перевод твитов (этап 5) по-прежнему ориентирован на язык
браузера и от настройки языка интерфейса не зависит.

## 6. Справочник API (изучено в примерах)

### Аутентификация
```
Authorization: Bearer AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA
x-csrf-token: <cookie ct0>
x-twitter-auth-type: OAuth2Session
x-twitter-active-user: yes
x-client-transaction-id: <tx — генерируется на каждую мутацию, api/txId.js>
credentials: include
```

### GraphQL (queryId из реестра `api/queries.js`)
| Операция | queryId | Метод |
|---|---|---|
| HomeLatestTimeline (Подписки) | `ZibLTUqUvOqCmyVWrey-GA` | GET |
| HomeTimeline (Для тебя) | `k3YiLNE_MAy5J-NANLERdg` | GET |
| TweetDetail | `KwGBbJZc6DBx8EKmyQSP7g` | GET |
| FavoriteTweet | `gWHQmsY1Atd_XuOoMR2v5A` | POST |
| UnfavoriteTweet | `ZYKSe-w7KEslx3JhSIk5LA` | POST |
| CreateRetweet | `lBRHQaQKWQwF0eaGzH209w` | POST |
| retweetButtonUnretweetMutation | `TSIYEnua4u_yleM5nrWzFw` | POST |
| BookmarkAdd | `9559L3Eb62SZndMSVHIeNw` | POST |
| BookmarkDelete | `jTTS9lZmxUq-eYwmY8pHiA` | POST |
| deleteTweetMutation | `6DqoQrCrai4VWFRVzm9pDg` | POST |
| CreateTweet | `k_VCwXXmI3UK310g-HTKLg` | POST |
| CreateNoteTweet | `cuvrhmg0s4pGaLWV68NNnQ` | POST |
| viewerQuery (текущий пользователь) | `HcYiSYyoBzhBjXZILa031w` | GET |
| UserByScreenName | `q_Fp7aw0NeAi6XWtDrMRTQ` | GET |
| UserByRestId | `Bbaot8ySMtJD7K2t01gW7A` | GET |
| UserTweets | `VgitpdpNZ-RUIp5D1Z_D-A` | GET |
| UserMedia | `1dmA2m-qIsGm2XfqQtcD3A` | GET |
| SearchTimeline | `flaR-PUMshxFWZWPNpq4zA` | POST |
| Bookmarks | `3OjEFzT2VjX-X7w4KYBJRg` | GET |
| Likes | `vni8vUvtZvJoIsl49VPudg` | GET |
| ListsManagementPageTimeline | `cl2dF-zeGiLvZDsMGZhL4g` | GET |
| ListLatestTweetsTimeline | `2Vjeyo_L0nizAUhHe3fKyA` | GET |

Примечания (сверено живьём 2026-12):
- «GET»-чтения идут через `graphqlRead`: GET на `/i/api/graphql`, при 404 —
  POST на том же роутере, затем POST на `api.<hostname>/graphql`.
- **CreateTweet**: старый `zkcFc6F-RKRgWN8HUkJfZg` — silent no-op (200 без
  ошибок, твит НЕ создаётся). Новый требует 8 relay-провайдеров
  (`RELAY_PROVIDERS` в compose.js); ответ «тощий» — только
  `create_tweet.tweet_results.{id,rest_id}`.
- **Все мутации** требуют заголовок `x-client-transaction-id` (tx). Без
  него анти-автоматизация X: same-origin `/i/api/graphql` → жёсткий 344;
  `api.<hostname>/graphql` → 200 + rest_id, но медиа молча отбрасывается и
  твит превращается в tombstone (удаляется). tx генерирует `txId.js`:
  vk_bytes из `<meta name="twitter-site-verification">` документа `/i/jf/`
  + ключ анимации спиннера загрузки (CubicBezier из gfx::Cubic) + sha256 от
  `` `${METHOD}!${path}!${ts}obfiowerehiring${animKey}` ``; индексы байтов
  извлекаются из бандла динамически (ротируются). Сессия кэшируется на
  5 мин; при 344 — `invalidateTxSession()` и повтор. Проверено живьём
  2026-12-07.
- **UserByScreenName** — новая схема: переменные `screenName` (camelCase) +
  `withIdentity` + 2 relay-провайдера; ответ по пути
  `data.user_result_by_screen_name.result` (парсер помнит и старую форму
  `data.user.result`). Без новых переменных — 422 «must be defined».
- **SearchTimeline** требует POST (GET → 404 с пустым телом).
- **UserMedia** гостю отвечает 404; с авторизацией работает.
- Мутации: POST на `api.<hostname>/graphql` (старый роутер не содержит часть
  новых операций); переменная `tweetId` (camelCase) — см. `varName` в
  реестре queries.js.

### REST
| Действие | Эндпоинт |
|---|---|
| Уведомления | `/i/api/2/notifications/all.json`, `.../mentions.json` |
| Подписаться | `https://api.x.com/1.1/friendships/create.json` (POST `user_id=`) |
| Отписаться | `/i/api/1.1/friendships/cancel.json` (POST `user_id=`) |
| Заблокировать | `/i/api/1.1/blocks/create.json` (POST `user_id=`) |
| Разблокировать | `/i/api/1.1/blocks/destroy.json` (POST `user_id=`) |
| Перевод | `/i/api/1.1/strato/column/None/tweetId=<id>,destinationLanguage=None,translationSource=Some(Google),feature=None,timeout=None,onlyCached=None/translation/service/translateTweet` |
| Перевод (fallback) | `https://api.x.com/1.1/translations/show.json?id=<id>&dest=<lang>&...` |
| Загрузка медиа | `https://upload.x.com/1.1/media/upload.json` (INIT/APPEND/FINALIZE/STATUS, см. `api/media.js`) |

### Форма данных твита (GraphQL)
Ответы содержат `legacy`-объекты (обратная совместимость) + новые поля:
```
result.legacy                      # текст, счётчики, created_at, lang, media
result.core.user_results.result    # автор: rest_id, core.{name,screen_name},
                                   # avatar.image_url, verification, ...
result.quoted_status_result        # цитирование
result.retweeted_status_result     # если это retweet
```
Счётчики: `legacy.favorite_count`, `legacy.retweet_count`,
`legacy.reply_count` (для точных — `results.result.legacy.ext.*`).

### Форма данных уведомлений (REST v2)
```
timeline.instructions[]:
  { addEntries: { entries: [...] } }        # entries лежат ВЛОЖЕННО
  { markEntriesUnreadGreaterThanSortIndex: { sortIndex } }  # граница unread
entries:
  cursor-top-* / cursor-bottom-*            # content.operation.cursor.value
  notification-*                            # item.content.notification.id →
                                            # globalObjects.notifications[id]
globalObjects.notifications[id]:
  template.type                             # like/retweet/follow/reply/mention/...
  template.aggregateUserActionsV1.fromUsers[].user.id   # акторы
  template.aggregateUserActionsV1.targetObjects[].tweet.id  # целевой твит
  message.text (с <a>-разметкой), icon.id, created_at (мс)
globalObjects.tweets / .users               # legacy v1.1 (tweet_mode=extended)
```
Legacy-твиты парсятся `parseLegacyTweet()` в `api/parse.js` в ту же модель
Tweet, что и GraphQL-твиты.

## 7. Риски

| Риск | Митигация |
|---|---|
| Хэши queryId меняются при деплоях X | Реестр в одном файле; процесс обновления в README; позже — авто-извлечение. Обновление 2026-12: мутации переименованы (BookmarkAdd и т.п.), переменная tweetId вместо tweet_id, база api.x.com/graphql (старый роутер /i/api/graphql не содержит часть новых операций — 404) |
| Rate-limit (особенно перевод) | Учёт `x-rate-limit-*` заголовков (`api/rateLimit.js`): мутации не отправляются до сброса лимита, понятная ошибка со временем; кэш переводов, backoff strato |
| Анти-автоматизация X удаляет записи без tx (твиты с медиа → tombstone, same-origin → 344) | `api/txId.js` генерирует `x-client-transaction-id` на каждую мутацию (сессия 5 мин); при 344 — инвалидация сессии + повтор со следующим tx-путём; при сбое генерации — отправка без tx с предупреждением в консоль |
| Изменение формы GraphQL-ответов | Парсер с фallback'ами legacy/новый формат |
| Частичные ошибки GraphQL (200 + data + errors[], напр. DecodeException на вложенном поле) | Чтения терпимы (`allowPartial` в client.js): при наличии data рендерим без «битых» полей; мутации строги — нет «тихого успеха» |
| Блокировка оригинала ломает служебные страницы | Исключения (`/i/flow/*`) + `?original=true` |
| MV3 service worker засыпает | Реализовано (этап 6): при пробуждении SW и по запросу `get-active-downloads` состояние идущих загрузок восстанавливается из `chrome.downloads.search`; для загрузок с неизвестной вкладкой статус рассылается всем вкладкам x.com |
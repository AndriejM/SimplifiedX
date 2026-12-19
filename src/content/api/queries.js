// Реестр GraphQL-запросов X: queryId (хэш) + имя операции.
//
// ВАЖНО: queryId — это хэши, которые X меняет при своих деплоях.
// Если запрос начинает возвращать ошибку (404/422) — обновите хэш.
//
// Как найти актуальный queryId (проверено в декабре 2026):
//   1. Откройте x.com/?original=true, DevTools → Network → фильтр "graphql".
//   2. Найдите нужную операцию в URL: /i/api/graphql/<queryId>/<Operation>.
//   3. Либо извлеките из бандлов: на странице ?original=true выполните в
//      консоли поиск по загруженным скриптам паттерна
//      params:{id:`<queryId>`,metadata:{},name:`<Operation>`,operationKind:...}
//      (см. историю коммитов / PLAN.md).
//
// ВНИМАНИЕ: новые мутации X ожидают переменную tweetId (camelCase),
// старые — tweet_id. Поле varName ниже фиксирует это для actions.js.

export const Q = {
  // Ленты (старые хэши всё ещё работают; новые — HomeLatestTimelineQuery /
  // HomeTimeline — могут отличаться формой variables)
  homeLatestTimeline: { id: "ZibLTUqUvOqCmyVWrey-GA", name: "HomeLatestTimeline" }, // Подписки (хронология)
  homeTimeline: { id: "k3YiLNE_MAy5J-NANLERdg", name: "HomeTimeline" }, // Для тебя (алгоритм)

  // Твит
  tweetDetail: { id: "KwGBbJZc6DBx8EKmyQSP7g", name: "TweetDetail" },
  // Публикация (этап 4). Свершено живым запросом 2026-12-06:
  //   - новый CreateTweet (k_VCwXXmI3UK310g-HTKLg) РАБОТАЕТ, но требует 8
  //     relay-провайдеров (RELAY_PROVIDERS в compose.js). Ответ содержит
  //     только create_tweet.tweet_results.{id,rest_id} — без полного тела.
  //   - старый CreateTweet (zkcFc6F-RKRgWN8HUkJfZg) — silent no-op: 200 без
  //     ошибок, tweet_results:{} и твит НЕ создаётся.
  //   - CreateNoteTweet (>280) требует Premium-подписку аккаунта (ошибка 37).
  createTweet: { id: "k_VCwXXmI3UK310g-HTKLg", name: "CreateTweet" },
  createNoteTweet: { id: "cuvrhmg0s4pGaLWV68NNnQ", name: "CreateNoteTweet" }, // >280 символов (нужен Premium)
  // Удаление твита (проверено живьём 2026-12-19: работает, карточка
  // исчезает из списка после подтверждения)
  deleteTweet: { id: "6DqoQrCrai4VWFRVzm9pDg", name: "deleteTweetMutation", varName: "tweetId" },

  // Действия (хэши обновлены 2026-12: старые CreateRetweet/DeleteRetweet/
  // CreateBookmark дают 404/422; X переименовал операции и переменные)
  favoriteTweet: { id: "gWHQmsY1Atd_XuOoMR2v5A", name: "FavoriteTweet", varName: "tweetId" },
  unfavoriteTweet: { id: "ZYKSe-w7KEslx3JhSIk5LA", name: "UnfavoriteTweet", varName: "tweet_id" }, // новой замены не найдено, старый работает
  retweet: { id: "lBRHQaQKWQwF0eaGzH209w", name: "CreateRetweet", varName: "tweetId" },
  unretweet: { id: "TSIYEnua4u_yleM5nrWzFw", name: "retweetButtonUnretweetMutation", varName: "tweetId" },
  bookmark: { id: "9559L3Eb62SZndMSVHIeNw", name: "BookmarkAdd", varName: "tweetId" },
  unbookmark: { id: "jTTS9lZmxUq-eYwmY8pHiA", name: "BookmarkDelete", varName: "tweetId" },

  // Пользователи
  // Текущий пользователь. Требует две переменные Relay-провайдеров
  // (см. user.js) — без них 422. verify_credentials (REST) для веб-сессии = 404.
  viewer: { id: "HcYiSYyoBzhBjXZILa031w", name: "viewerQuery" },
  // UserByScreenName — НОВАЯ схема (декабрь 2026): queryId валиден, но требует
  // переменные screenName (camelCase) + withIdentity + 2 Relay-провайдера
  // (см. profile.js). Без них 422 «must be defined». Ответ по новому пути
  // data.user_result_by_screen_name.result. Старые queryId (sLVLhk0bGj3MVFEKTdax1w
  // и др.) отвечают 200 со СТАРОЙ формой (data.user.result, legacy.*) — могут
  // отвалиться в любой момент, поэтому используем текущий.
  userByScreenName: { id: "q_Fp7aw0NeAi6XWtDrMRTQ", name: "UserByScreenName" },
  userByRestId: { id: "Bbaot8ySMtJD7K2t01gW7A", name: "UserByRestId" },
  userMedia: { id: "1dmA2m-qIsGm2XfqQtcD3A", name: "UserMedia" },
  // Твиты пользователя (вкладка «Твиты» профиля). Ответ:
  // data.user.result.timeline_v2.timeline.instructions (парсится общим
  // extractTimelineEntries). queryId добавлен из референса OldTwitter 1.9.12.
  userTweets: { id: "VgitpdpNZ-RUIp5D1Z_D-A", name: "UserTweets" },

  // Списки/лайки/закладки
  likes: { id: "vni8vUvtZvJoIsl49VPudg", name: "Likes" },
  bookmarks: { id: "3OjEFzT2VjX-X7w4KYBJRg", name: "Bookmarks" },
  searchTimeline: { id: "flaR-PUMshxFWZWPNpq4zA", name: "SearchTimeline" },
  // Списки (этап 7). queryId из референса OldTwitter 1.9.12 (тот же источник,
  // что и у SearchTimeline, который проверен живьём 2026-12). Отправляются
  // через graphqlRead (GET→POST fallback): X переводит часть чтений на POST.
  listManagementTimeline: { id: "cl2dF-zeGiLvZDsMGZhL4g", name: "ListsManagementPageTimeline" },
  listLatestTweetsTimeline: { id: "2Vjeyo_L0nizAUhHe3fKyA", name: "ListLatestTweetsTimeline" },
};
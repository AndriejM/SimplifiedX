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
  // Публикация (этап 4). Свершено живым запросом 2026-12:
  //   - старый CreateTweet (zkcFc6F…) работает: POST {variables:{tweet_text,…}, queryId}
  //     на api.<host>/graphql даёт бизнес-ответ (ожидался нетекстовый твит).
  //   - новый хэш CreateTweet (k_VCwXXmI3UK310g-HTKLg) требует relay-провайдеры
  //     (__relay_internal__pv__…relayprovider) — 422 GRAPHQL_VALIDATION_FAILED,
  //     поэтому не используем.
  //   - CreateNoteTweet (>280) требует Premium-подписку аккаунта.
  createTweet: { id: "zkcFc6F-RKRgWN8HUkJfZg", name: "CreateTweet" },
  createNoteTweet: { id: "cuvrhmg0s4pGaLWV68NNnQ", name: "CreateNoteTweet" }, // >280 символов (нужен Premium)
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
  userByScreenName: { id: "q_Fp7aw0NeAi6XWtDrMRTQ", name: "UserByScreenName" },
  userByRestId: { id: "Bbaot8ySMtJD7K2t01gW7A", name: "UserByRestId" },
  userMedia: { id: "1dmA2m-qIsGm2XfqQtcD3A", name: "UserMedia" },

  // Списки/лайки/закладки
  likes: { id: "vni8vUvtZvJoIsl49VPudg", name: "Likes" },
  bookmarks: { id: "3OjEFzT2VjX-X7w4KYBJRg", name: "Bookmarks" },
  searchTimeline: { id: "flaR-PUMshxFWZWPNpq4zA", name: "SearchTimeline" },
};
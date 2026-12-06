// Реестр GraphQL-запросов X: queryId (хэш) + имя операции.
//
// ВАЖНО: queryId — это хэши, которые X меняет при своих деплоях.
// Если запрос начинает возвращать ошибку — обновите хэш:
//   1. Откройте x.com, DevTools → Network → фильтр "graphql".
//   2. Найдите нужную операцию (имя в URL: /i/api/graphql/<queryId>/<Operation>).
//   3. Скопируйте <queryId> и замените значение ниже.
// (Хэши взяты из OldTwitter 1.9.12, актуальны на конец 2026.)

export const Q = {
  // Ленты
  homeLatestTimeline: { id: "ZibLTUqUvOqCmyVWrey-GA", name: "HomeLatestTimeline" }, // Подписки (хронология)
  homeTimeline: { id: "k3YiLNE_MAy5J-NANLERdg", name: "HomeTimeline" }, // Для тебя (алгоритм)

  // Твит
  tweetDetail: { id: "KwGBbJZc6DBx8EKmyQSP7g", name: "TweetDetail" },
  createTweet: { id: "zkcFc6F-RKRgWN8HUkJfZg", name: "CreateTweet" },
  createNoteTweet: { id: "cuvrhmg0s4pGaLWV68NNnQ", name: "CreateNoteTweet" }, // >280 символов
  deleteTweet: { id: "nxpZCY2K-I6QoFHAHeojFQ", name: "DeleteTweet" },

  // Действия
  favoriteTweet: { id: "lI07N6Otwv1PhnEgXILM7A", name: "FavoriteTweet" },
  unfavoriteTweet: { id: "ZYKSe-w7KEslx3JhSIk5LA", name: "UnfavoriteTweet" },
  createRetweet: { id: "mbRO74GrOvSfRcJnlMapnQ", name: "CreateRetweet" },
  deleteRetweet: { id: "ZyZigVsNiFO6v1dEks1eWg", name: "DeleteRetweet" },
  createBookmark: { id: "aoDbu3RHznuiSkQ9aNM67Q", name: "CreateBookmark" },
  deleteBookmark: { id: "Wlmlj2-xzyS1GN3a6cj-mQ", name: "DeleteBookmark" },

  // Пользователи
  userByScreenName: { id: "sLVLhk0bGj3MVFEKTdax1w", name: "UserByScreenName" },
  userByRestId: { id: "Bbaot8ySMtJD7K2t01gW7A", name: "UserByRestId" },
  userMedia: { id: "1dmA2m-qIsGm2XfqQtcD3A", name: "UserMedia" },

  // Списки/лайки/закладки
  likes: { id: "vni8vUvtZvJoIsl49VPudg", name: "Likes" },
  bookmarks: { id: "3OjEFzT2VjX-X7w4KYBJRg", name: "Bookmarks" },
  searchTimeline: { id: "flaR-PUMshxFWZWPNpq4zA", name: "SearchTimeline" },
};
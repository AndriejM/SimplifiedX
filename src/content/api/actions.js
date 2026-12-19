import { graphqlPost, apiPost } from "./client.js";
import { assertNotLimited } from "./rateLimit.js";
import { Q } from "./queries.js";

// Действия с твитами (GraphQL-мутации) и с пользователями (REST v1.1).
// Формы запросов сверены с OldTwitter 1.9.12:
//   - мутации твита: POST { variables: { tweet_id }, queryId };
//   - подписки: REST v1.1 form-urlencoded (screen_name);
//   - блоки: REST v1.1 form-urlencoded (user_id).

function tweetAction(query) {
  // Новые мутации X ожидают tweetId (camelCase), старые — tweet_id
  return (tweetId) =>
    graphqlPost(query.id, query.name, {
      [query.varName ?? "tweet_id"]: tweetId,
    });
}

export const favoriteTweet = tweetAction(Q.favoriteTweet);
export const unfavoriteTweet = tweetAction(Q.unfavoriteTweet);
export const retweet = tweetAction(Q.retweet);
export const unretweet = tweetAction(Q.unretweet);
export const bookmark = tweetAction(Q.bookmark);
export const unbookmark = tweetAction(Q.unbookmark);
export const deleteTweet = tweetAction(Q.deleteTweet);

function restPost(path, fields) {
  // Rate-limit (этап 2): не долбим эндпоинт, пока действует лимит
  assertNotLimited(path);
  return apiPost(path, fields, { json: false, rateLimitKey: path });
}

export function followUser(screenName) {
  return restPost(
    `https://api.${location.hostname}/1.1/friendships/create.json`,
    { screen_name: screenName },
  );
}

export function unfollowUser(screenName) {
  return restPost("/i/api/1.1/friendships/cancel.json", {
    screen_name: screenName,
  });
}

export function blockUser(userId) {
  return restPost("/i/api/1.1/blocks/create.json", { user_id: userId });
}

export function unblockUser(userId) {
  return restPost("/i/api/1.1/blocks/destroy.json", { user_id: userId });
}
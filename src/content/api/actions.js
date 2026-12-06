import { graphqlPost, apiPost } from "./client.js";
import { Q } from "./queries.js";

// Действия с твитами (GraphQL-мутации) и с пользователями (REST v1.1).
// Формы запросов сверены с OldTwitter 1.9.12:
//   - мутации твита: POST { variables: { tweet_id }, queryId };
//   - подписки: REST v1.1 form-urlencoded (screen_name);
//   - блоки: REST v1.1 form-urlencoded (user_id).

function tweetAction(query) {
  return (tweetId) => graphqlPost(query.id, query.name, { tweet_id: tweetId });
}

export const favoriteTweet = tweetAction(Q.favoriteTweet);
export const unfavoriteTweet = tweetAction(Q.unfavoriteTweet);
export const retweet = tweetAction(Q.createRetweet);
export const unretweet = tweetAction(Q.deleteRetweet);
export const bookmark = tweetAction(Q.createBookmark);
export const unbookmark = tweetAction(Q.deleteBookmark);

function restPost(path, fields) {
  return apiPost(path, fields, { json: false });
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
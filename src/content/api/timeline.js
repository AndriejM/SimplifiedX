import { graphqlGet } from "./client.js";
import { Q } from "./queries.js";
import { extractTimelineEntries } from "./parse.js";

// Хронологическая лента подписок (HomeLatestTimeline)
export async function getFollowingTimeline(cursor) {
  const variables = {
    count: 40,
    includePromotedContent: false,
    enableRanking: false,
    requestContext: "launch",
  };
  if (cursor) variables.cursor = cursor;
  const data = await graphqlGet(
    Q.homeLatestTimeline.id,
    Q.homeLatestTimeline.name,
    variables,
  );
  return extractTimelineEntries(data);
}

// Алгоритмическая лента «Для тебя» (HomeTimeline)
export async function getForYouTimeline(cursor) {
  const variables = {
    count: 20,
    includePromotedContent: false,
  };
  if (cursor) variables.cursor = cursor;
  const data = await graphqlGet(Q.homeTimeline.id, Q.homeTimeline.name, variables);
  return extractTimelineEntries(data);
}
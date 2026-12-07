import { graphqlPost } from "./client.js";
import { Q } from "./queries.js";
import { parseTweetResult } from "./parse.js";
import { t } from "../../shared/i18n.js";

// Публикация твитов (этап 4).
//
// CreateTweet          — обычные твиты (<= 280 «взвешенных» символов).
// createTweetNoteTweetMutation — длинные твиты (> 280), «заметки» (notes).
//
// Форма переменных сверена с бандлами X (декабрь 2026): tweet_text, media,
// semantic_annotation_ids, reply, attachment_url. safety_level зашит в
// операцию литералом (TweetWritesApi), его передавать не нужно.
//
//   reply:        { in_reply_to_tweet_id, exclude_reply_user_ids } — ответ;
//   attachment_url: URL цитируемого твита — цитирование.
//
// ВАЖНО: новый CreateTweet требует восемь relay-провайдеров (RELAY_PROVIDERS
// ниже) — без них 422 GRAPHQL_VALIDATION_FAILED. Старый CreateTweet
// (zkcFc6F…) — silent no-op (200, tweet_results:{}, твит не создаётся).
const RELAY_PROVIDERS = {
  "__relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider": true,
  "__relay_internal__pv__replydownvoteenabledrelayprovider": false,
  "__relay_internal__pv__xclientsfeaturestweetcomponentspostctapostctafetchenabledrelayprovider": false,
  "__relay_internal__pv__xclientsfeaturestweetcomponentsgrokanalyzepostrelayprovider": false,
  "__relay_internal__pv__xclientsfeaturestranslationgroktranslatedpostenabledrelayprovider": false,
  "__relay_internal__pv__xclientsfeaturestranslationnoteautotranslationenabledrelayprovider": false,
  "__relay_internal__pv__liveeventpostcontextenabledrelayprovider": false,
  "__relay_internal__pv__xclientsfeaturestweetsportspostcontextenabledrelayprovider": false,
};

const URL_RE = /https?:\/\/[^\s<]+/g;

// «Взвешенная» длина по алгоритму X (twitter-text):
//   - каждая ссылка считается за 23 символа (обёртка t.co);
//   - «широкие» символы (CJK, хангыль, эмодзи и т.п.) — за 2, остальные — за 1.
// Это приближение точного алгоритма twitter-text, но на практике совпадает
// со счётчиком X для обычных текстов.
export function weightedLength(text) {
  if (!text) return 0;
  let len = 0;
  const urls = text.match(URL_RE);
  if (urls?.length) {
    len += urls.length * 23;
    text = text.replace(URL_RE, "");
  }
  for (const ch of text) {
    len += charWeight(ch.codePointAt(0));
  }
  return len;
}

function charWeight(cp) {
  // Восточноазиатские «широкие»/полноширинные диапазоны + эмодзи
  if (
    (cp >= 0x1100 && cp <= 0x115f) ||
    (cp >= 0x2e80 && cp <= 0x303e) ||
    (cp >= 0x3041 && cp <= 0x33ff) ||
    (cp >= 0x3400 && cp <= 0x4dbf) ||
    (cp >= 0x4e00 && cp <= 0x9fff) ||
    (cp >= 0xa000 && cp <= 0xa4cf) ||
    (cp >= 0xa960 && cp <= 0xa97f) ||
    (cp >= 0xac00 && cp <= 0xd7a3) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xfe30 && cp <= 0xfe6b) ||
    (cp >= 0xff01 && cp <= 0xff60) ||
    (cp >= 0xffe0 && cp <= 0xffe6) ||
    (cp >= 0x1f000 && cp <= 0x1faff) ||
    (cp >= 0x20000 && cp <= 0x3fffd)
  ) {
    return 2;
  }
  return 1;
}

// Опубликовать твит. options: { text, replyTo?, quoteUrl?, mediaIds? }
// mediaIds — id загруженного медиа (см. media.js uploadMedia); до 4 фото
// либо одно видео/GIF. Пустой текст допустим, если есть медиа.
// Возвращает модель Tweet созданного твита (parseTweetResult).
export async function createTweet({ text, replyTo = null, quoteUrl = null, mediaIds = null } = {}) {
  const trimmed = (text ?? "").trim();
  if (!trimmed && !mediaIds?.length) throw new Error(t("compose.emptyError"));

  const variables = {
    tweet_text: trimmed,
    media: { media_entities: [], possibly_sensitive: false },
    semantic_annotation_ids: [],
  };
  if (mediaIds?.length) {
    // Форма media_entities сверена с OldTwitter (postV2) и бандлами X:
    // { media_id, tagged_users }.
    variables.media.media_entities = mediaIds.map((id) => ({
      media_id: id,
      tagged_users: [],
    }));
  }
  if (replyTo) {
    variables.reply = {
      in_reply_to_tweet_id: replyTo,
      exclude_reply_user_ids: [],
    };
  }
  if (quoteUrl) {
    variables.attachment_url = quoteUrl;
  }

  const isLong = weightedLength(trimmed) > 280;
  const query = isLong ? Q.createNoteTweet : Q.createTweet;
  // Relay-провайдеры нужны только новому CreateTweet; лишние переменные
  // для операций, которые их не объявляют, не добавляем.
  const vars = isLong ? variables : { ...variables, ...RELAY_PROVIDERS };

  let data;
  try {
    data = await graphqlPost(query.id, query.name, vars);
  } catch (err) {
    // Если обычный твит отвергнут из-за длины (расхождение подсчёта) —
    // повторяем как заметку.
    if (!isLong && /long|280|note|exceed|characters/i.test(err.message)) {
      data = await graphqlPost(Q.createNoteTweet.id, Q.createNoteTweet.name, variables);
    } else {
      throw err;
    }
  }

  return extractCreatedTweet(data);
}

// Разбор ответа: data.data.create_tweet.tweet_results.result (полное тело)
// или create_tweet.tweet_results.{id,rest_id} — «тощий» ответ нового
// CreateTweet (только id, без legacy/автора). На случай переименований —
// общий поиск tweet_results.result.
function extractCreatedTweet(data) {
  const d = data?.data;
  if (!d) throw new Error(t("compose.emptyResponse"));

  for (const key of ["create_tweet", "notetweet_create"]) {
    const tr = d[key]?.tweet_results;
    if (tr?.result) return parseTweetResult(tr.result);
    if (tr?.rest_id) return { id: tr.rest_id };
  }

  const result = findTweetResult(d);
  if (result) return parseTweetResult(result);

  throw new Error(t("compose.unexpectedResponse"));
}

function findTweetResult(obj, depth = 0) {
  if (!obj || typeof obj !== "object" || depth > 5) return null;
  const result = obj.tweet_results?.result;
  if (result?.__typename) return result;
  for (const value of Object.values(obj)) {
    const found = findTweetResult(value, depth + 1);
    if (found) return found;
  }
  return null;
}
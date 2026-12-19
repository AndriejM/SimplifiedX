# Simplified X

**Language:** [English](README.md) | [Русский](README.ru.md)

A Chrome extension that replaces the [x.com](https://x.com) interface with a
simplified and convenient one: timelines, notifications, posting, translation,
media downloads.

**The plan and findings from the reference extensions — in [PLAN.md](PLAN.md).**

## Author

Andriy Melnyk (Андрей Мельник) — [andriejsoft@gmail.com](mailto:andriejsoft@gmail.com)

## License

Released under the MIT License — see [LICENSE](LICENSE). You may use, copy, modify, merge,
publish, distribute, sublicense and/or sell copies of this software, provided the copyright
notice and the license notice are kept with it. The software is provided without any warranty.

## Features

- [x] Skeleton: original client blocking, shell with navigation, API client,
      smoke test loading the "Following" timeline
- [x] "Following" / "For you" timelines: infinite scroll, tweet cards with
      media and quotes, action footer (Reply/Retweet/Like/Bookmark, menu:
      Follow/Block/Delete own post), tweet page with replies
- [x] "Show N new posts" button above the timeline: background polling of the
      first page on a timer (like the original X / OldTwitter), click reloads
      the timeline
- [x] Notifications with replies and likes
- [x] Posting tweets (including replies, quotes and media: photos/GIF/videos,
      also via clipboard paste — Ctrl+V)
- [x] Tweet translation (built-in X service, no API keys)
- [x] Media downloads to the browser's downloads folder (button on
      photos/videos/GIFs)
- [x] Bookmarks: a separate page with saved tweets
- [x] Dark theme (light / dark / auto by system scheme)
- [x] Settings screen `/settings`: theme, interface language, card font size
      and timeline width (sliders, applied on the fly)
- [x] Localization: English and Russian (language choice, "auto" = browser
      language)
- [x] Keyboard shortcuts (`n`, `g`+letter, `?` — help)
- [x] Page cache: returning from a tweet card is instant, without reloading
      the timeline (keep-alive + scroll restoration)
- [x] Search: "Top/Latest/People" tabs, tweets and users
- [x] User profile: header + "Posts" / "Media" tabs
- [x] Lists: my lists and the selected list's timeline

## Installation (for development)

1. Install dependencies and build:

   ```sh
   npm install
   npm run build   # or npm run dev — rebuild on changes
   ```

2. Open `chrome://extensions`, enable "Developer mode".
3. "Load unpacked" → select the `dist/` folder.
4. Open [x.com](https://x.com) (you need to be signed in).

## Escape hatch

To view the original X interface, click the "Original X" button at the bottom
of the extension navigation (or add `?original=true` to the URL). On the
original screen there is a floating "Simplified X" button in the bottom-right
corner — it takes you back to the extension UI. The scroll position is
restored on switch where possible.

## Maintenance

X rotates its GraphQL hashes (queryId) with its deploys — every few weeks.
If a page starts failing with "queryId is likely outdated" or 404/422:

1. Open `x.com/?original=true`, DevTools → Network → filter `graphql`.
2. Find the operation in the URL: `/i/api/graphql/<queryId>/<Operation>`.
3. Update the hash in the registry `src/content/api/queries.js` (the process
   is described in the file header).

Reads go through `graphqlRead` (GET → POST fallback on two routers), so the
extension survives some X migrations automatically. Partial GraphQL errors
(200 + data + errors[]) are tolerated for reads, mutations are strict
(see `client.js`).

All mutations are sent with an `x-client-transaction-id` header (tx, generated
by `src/content/api/txId.js`) — without it X's anti-automation silently drops
media and deletes tweets. If posting starts failing with 344 or tweets
disappear, check tx generation (the `/i/jf/` document and the spinner bundle
may change with X deploys).

## Structure

```
public/manifest.json   # MV3 manifest
scripts/build.mjs      # esbuild build
src/
  background/          # service worker
  content/
    api/               # X internal API client (bearer + ct0)
    ui/                # shell, router, pages, components
    styles/
  shared/
examples/              # reference extensions (not in git)
```

Architecture details and the API reference — in [PLAN.md](PLAN.md).
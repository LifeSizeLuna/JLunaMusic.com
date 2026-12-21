# JLuna Signal Feed (draft; not merged)

## Current status — 2026-12-21

- Instagram professional account `@jlunamusic`, ID `17841400701106542`, authenticated successfully through GitHub Actions. Its restricted environment `signal-feed-test` is available only to `test/signal-feed-connectivity`. [Successful read-only test](https://github.com/LifeSizeLuna/JLunaMusic.com/actions/runs/50868290006) returned 12 recent posts and 1 active Story.
- Worker `jluna-signal-feed` is on Workers Free. Its active snapshot implementation is deployed, with the encrypted read-only `INSTAGRAM_ACCESS_TOKEN` and the production-only `SIGNAL_KV` binding. It is not connected to the website and contains no successful snapshot yet.
- The end-to-end sync cannot run: the GitHub Actions runner received upstream HTTP 403 for its unsigned request to the Worker, with a response not matching the Worker. Direct Worker-to-Meta requests previously failed at the network layer. [Verified sync probe](https://github.com/LifeSizeLuna/JLunaMusic.com/actions/runs/50870142347). Do not weaken authentication or repeatedly retry the same blocked route.
- Main, GitHub Pages source, DNS, and public homepage are unchanged. Do not merge until a working end-to-end preview is approved by the owner.

## Snapshot design

`index.mjs` accepts a signed, short-lived server-to-server snapshot at POST `/api/signal-sync`. A purpose-separated HMAC key is derived from the encrypted read-only credential; the token itself never crosses this endpoint. It normalizes allowed media URLs, strips nonpublic fields, rejects unauthorized/invalid snapshots and prevents stale snapshot replays. No Story payloads are written to Git, logs, or persistent artifacts. Posts expire from KV after 12 hours and Stories after 30 minutes; the reader additionally filters individual Stories by their 24-hour expiration on every request. The website component also removes expired Stories while open. The Worker returns normalized public JSON from GET `/api/signal` to the allowed official site origins.

Changing or rotating the Instagram token requires updating both encrypted copies. An exposed initial token should be revoked; the new token tested in this integration has finite Meta data-access authorization despite no listed token expiration. Do not copy it into code, Git, logs, URLs, or chat.

## Alternative if direct transfer remains blocked

With the owner's explicit approval, prepare a GitHub Pages Actions build that fetches Meta using a main-only protected environment, generates static JSON **in the build output only**, and deploys that artifact rather than committing snapshots into Git. Test the build and preview before switching the live Pages source. Stories should be filtered by current time in the client and should be kept only for the shortest practical artifact retention; a static deployment cannot guarantee instant removal from raw URLs if a scheduled build fails or is delayed. For maximum privacy, show a direct Instagram Stories link instead of archived Stories if reliable short-lived storage cannot be provided.

## Local verification

```sh
node --check worker/index.mjs
node --check assets/signal-feed.js
node worker/test.mjs
```

Tests cover HMAC, replay rejection, CORS, normalization, expiry, retention, error handling and token isolation. An actual successful public endpoint read and browser-layout test are still required.

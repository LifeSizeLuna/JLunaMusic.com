# JLuna Signal Feed

The existing GitHub Pages site remains static. This separate Cloudflare Worker provides only the normalized public Instagram media for @jlunamusic to the site.

## Deploy

1. Deploy `index.mjs` as a Cloudflare Worker (Workers Free is sufficient for normal small-site traffic within its quotas). Use `wrangler.toml` with Wrangler or paste the module into the Cloudflare dashboard's Worker code editor. A separate `workers.dev` endpoint is sufficient; do not change DNS or GitHub Pages hosting.
2. Set `INSTAGRAM_ACCESS_TOKEN` as an **encrypted Worker secret**, never a plain variable, repo file, frontend parameter or log. Use a fresh, long-lived read-only token for the JLuna Instagram account. The tested Facebook Login scopes were `instagram_basic`, `pages_read_engagement` and `pages_show_list`. Do not grant publishing, ads or messaging scopes.
3. Open `https://<worker>.workers.dev/api/signal` to verify the sanitized response. Confirm `account: "jlunamusic"`, both availability flags, recent posts, and either active Stories or an empty Stories array. An empty array is valid; an availability flag of false is not a successful endpoint test.
4. Set the site's `data-endpoint` attribute to the exact deployed HTTPS endpoint. Before merging, verify the feed with the site origin, mobile and desktop layouts, post/reel filters, viewer and expired Stories.
5. Track the production token's expiration in Meta's access token debugger. Rotate it securely before it expires or if authorization is revoked. If it has appeared in chat or source code, revoke/reissue it; never reuse an exposed token.

The endpoint caches sanitized successful responses for up to 90 seconds. Visitors refresh the component every two minutes while visible. Stories automatically disappear at their 24-hour expiration; Meta may omit Stories or media it cannot return, including certain licensed content. Visitors can open original posts on Instagram if a media URL is unavailable. The Worker does not proxy media or change Instagram content.

## Test

```sh
node --check worker/index.mjs
node --check assets/signal-feed.js
node worker/test.mjs
```

The tests mock Meta's response and assert allowed origins, expired Story removal, missing token handling, sanitized media, partial response behavior and credential isolation. A deployed API and browser layout check is also needed before merging.

/* JLuna Signal Feed — Cloudflare Worker. Only the read-only server secret
   INSTAGRAM_ACCESS_TOKEN is required. Nothing sensitive is sent to visitors. */
const IG_ID = "17841400701106542";
const GRAPH_VERSION = "v27.0";
const ORIGINS = new Set(["https://jlunamusic.com", "https://www.jlunamusic.com"]);
const TYPES = new Set(["IMAGE", "VIDEO", "CAROUSEL_ALBUM"]);
const TTL = 90;
const STORY_LIFETIME = 24 * 60 * 60 * 1000;
const MEDIA_FIELDS = "id,media_type,media_product_type,media_url,thumbnail_url,permalink,caption,timestamp,children{id,media_type,media_url,thumbnail_url}";
const STORY_FIELDS = "id,media_type,media_url,timestamp";

function urlFor(value, hosts) {
  if (typeof value !== "string") return null;
  try {
    const u = new URL(value);
    if (u.protocol === "https:" && !u.username && !u.password &&
        hosts.some(host => u.hostname === host || u.hostname.endsWith("." + host))) return u.href;
  } catch {}
  return null;
}
function mediaUrl(value) { return urlFor(value, ["cdninstagram.com","fbcdn.net","fbsbx.com","instagram.com"]); }
function timestamp(value) {
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}
function cleanMedia(m) {
  if (!m || !/^\d+$/.test(String(m.id)) || !TYPES.has(m.media_type)) return null;
  return {
    id: String(m.id), mediaType: m.media_type,
    mediaUrl: mediaUrl(m.media_url), thumbnailUrl: mediaUrl(m.thumbnail_url),
  };
}
function cleanPost(m) {
  const base = cleanMedia(m), publishedAt = timestamp(m?.timestamp);
  if (!base || !publishedAt) return null;
  const children = Array.isArray(m.children?.data) ? m.children.data.map(cleanMedia).filter(Boolean).slice(0,20) : [];
  return {...base, productType: typeof m.media_product_type === "string" ? m.media_product_type : "",
    permalink: urlFor(m.permalink, ["instagram.com"]),
    caption: typeof m.caption === "string" ? m.caption.slice(0,2200) : "",
    publishedAt, children};
}
function cleanStory(m) {
  const base = cleanMedia(m), publishedAt = timestamp(m?.timestamp);
  if (!base || !publishedAt) return null;
  return {...base, publishedAt, expiresAt: new Date(Date.parse(publishedAt)+STORY_LIFETIME).toISOString()};
}
async function graph(edge, fields, token, limit) {
  const u = new URL("https://graph.facebook.com/" + GRAPH_VERSION + "/" + IG_ID + "/" + edge);
  u.searchParams.set("fields", fields);
  u.searchParams.set("limit", String(limit));
  const r = await fetch(u, {method:"GET",headers:{Authorization:"Bearer "+token,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(10000)});
  if (!r.ok) throw new Error("Instagram request failed");
  const body = await r.json();
  if (!Array.isArray(body.data) || body.error) throw new Error("Instagram response invalid");
  return body.data;
}
function response(body,status=200,cacheControl="no-store") {
  return new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":cacheControl,"X-Content-Type-Options":"nosniff"}});
}
function withCors(r,origin) {
  const headers = new Headers(r.headers);
  headers.set("Vary","Origin");
  if (origin && ORIGINS.has(origin)) headers.set("Access-Control-Allow-Origin",origin);
  headers.set("Access-Control-Allow-Methods","GET, OPTIONS");
  headers.set("Access-Control-Max-Age","600");
  return new Response(r.body,{status:r.status,headers});
}
export default {
  async fetch(request,env,ctx) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    if (origin && !ORIGINS.has(origin)) return response({error:"Origin not allowed"},403);
    if (url.pathname !== "/api/signal") return withCors(response({error:"Not found"},404),origin);
    if (request.method === "OPTIONS") return withCors(new Response(null,{status:204}),origin);
    if (request.method !== "GET") return withCors(response({error:"Method not allowed"},405),origin);
    if (!env.INSTAGRAM_ACCESS_TOKEN) return withCors(response({error:"Feed unavailable"},503),origin);

    // Cache only normalized public content, not headers, upstream URLs, tokens or raw responses.
    const cacheUrl = new URL("/api/signal",url.origin);
    const key = new Request(cacheUrl);
    let cache;
    try {
      cache = globalThis.caches?.default;
      const hit = await cache?.match(key);
      if (hit) return withCors(hit,origin);
    } catch { /* Cache failures never block feed delivery. */ }

    const results = await Promise.allSettled([
      graph("media",MEDIA_FIELDS,env.INSTAGRAM_ACCESS_TOKEN,12),
      graph("stories",STORY_FIELDS,env.INSTAGRAM_ACCESS_TOKEN,50),
    ]);
    const [p,s] = results;
    const now = Date.now();
    const posts = p.status === "fulfilled" ? p.value.map(cleanPost).filter(Boolean).sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt)).slice(0,12) : [];
    const stories = s.status === "fulfilled" ? s.value.map(cleanStory).filter(x=>x && Date.parse(x.expiresAt)>now).sort((a,b)=>Date.parse(a.publishedAt)-Date.parse(b.publishedAt)) : [];
    const ok = p.status === "fulfilled" || s.status === "fulfilled";
    if (!ok) return withCors(response({error:"Feed temporarily unavailable"},503),origin);
    const both = p.status === "fulfilled" && s.status === "fulfilled";
    const data = {version:1,account:"jlunamusic",updatedAt:new Date(now).toISOString(),
      availability:{posts:p.status==="fulfilled",stories:s.status==="fulfilled"},posts,stories};
    const r = response(data,200,both?"public, max-age="+TTL:"no-store");
    if (both && cache) ctx.waitUntil(cache.put(key,r.clone()).catch(()=>{}));
    return withCors(r,origin);
  }
};

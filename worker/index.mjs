/* JLuna Signal Feed — authenticated snapshot ingestion and expiring KV delivery.
   Instagram's read-only credential stays in encrypted server secrets. It is used
   to derive a purpose-specific signing key; the credential never crosses the sync endpoint. */
const ORIGINS = new Set(["https://jlunamusic.com", "https://www.jlunamusic.com"]);
const TYPES = new Set(["IMAGE", "VIDEO", "CAROUSEL_ALBUM"]);
const STORY_LIFETIME = 24 * 60 * 60 * 1000;
const encoder = new TextEncoder();
const MAX_BODY = 512 * 1024;
const SYNC_WINDOW = 5 * 60 * 1000;
const STORY_SNAPSHOT_TTL = 30 * 60;
const POST_SNAPSHOT_TTL = 12 * 60 * 60;
function urlFor(value, hosts) {
  if (typeof value !== "string") return null;
  try {
    const u = new URL(value);
    if (u.protocol === "https:" && !u.username && !u.password &&
        hosts.some(host => u.hostname === host || u.hostname.endsWith("." + host)) &&
        ![...u.searchParams.keys()].some(k=>/^(access_token|appsecret_proof|client_secret)$/i.test(k))) return u.href;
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
async function verifySignature(secret, stamp, body, signature) {
  if (!secret || !/^\d{13}$/.test(stamp || "") || !/^[a-f0-9]{64}$/.test(signature || "")) return false;
  if (Math.abs(Date.now()-Number(stamp)) > SYNC_WINDOW) return false;
  const master = await crypto.subtle.importKey("raw",encoder.encode(secret.trim()),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const derived = await crypto.subtle.sign("HMAC", master, encoder.encode("JLUNA-SIGNAL-SYNC-KEY-v1"));
  const key = await crypto.subtle.importKey("raw",derived,{name:"HMAC",hash:"SHA-256"},false,["verify"]);
  const supplied = Uint8Array.from(signature.match(/../g), hex=>parseInt(hex,16));
  return crypto.subtle.verify("HMAC", key, supplied, encoder.encode("JLUNA-SIGNAL-SYNC-v1\n"+stamp+"\n"+body));
}
async function ingest(request, env) {
  if (request.method !== "POST") return response({error:"Method not allowed"},405);
  if (request.headers.get("Origin")) return response({error:"Origin not allowed"},403);
  if (!env.INSTAGRAM_ACCESS_TOKEN || !env.SIGNAL_KV) return response({error:"Feed unavailable"},503);
  if (!/^application\/json(?:;|$)/i.test(request.headers.get("Content-Type") || "")) return response({error:"Unsupported content type"},415);
  if ((Number(request.headers.get("Content-Length")) || 0) > MAX_BODY) return response({error:"Body too large"},413);
  const stamp=request.headers.get("X-Signal-Timestamp"), sig=request.headers.get("X-Signal-Signature");
  if (!/^\d{13}$/.test(stamp || "") || !/^[a-f0-9]{64}$/.test(sig || "") || Math.abs(Date.now()-Number(stamp))>SYNC_WINDOW) return response({error:"Unauthorized"},401);
  // Bound body before allocating or parsing untrusted content.
  const reader=request.body?.getReader(); if(!reader) return response({error:"Invalid body"},400);
  const chunks=[]; let size=0;
  try { while(true) { const {done,value}=await reader.read(); if(done) break; size+=value.byteLength; if(size>MAX_BODY){await reader.cancel();return response({error:"Body too large"},413);} chunks.push(value); } } catch {return response({error:"Invalid body"},400);}
  const bytes=new Uint8Array(size); let offset=0; for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  let body;
  try{body=new TextDecoder("utf-8",{fatal:true}).decode(bytes);if(!await verifySignature(env.INSTAGRAM_ACCESS_TOKEN,stamp,body,sig))return response({error:"Unauthorized"},401);}catch{return response({error:"Unauthorized"},401);}
  let input;try{input=JSON.parse(body)}catch{return response({error:"Invalid body"},400);}
  if(input?.account!=="jlunamusic"||!Array.isArray(input.posts)||!Array.isArray(input.stories)||input.posts.length>12||input.stories.length>50)return response({error:"Invalid snapshot"},400);
  const now=Date.now(), updatedAt=new Date(Number(stamp)).toISOString();
  const posts=input.posts.map(cleanPost).filter(Boolean).filter(x=>Date.parse(x.publishedAt)<=now+SYNC_WINDOW).sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt));
  const stories=input.stories.map(cleanStory).filter(x=>x && Date.parse(x.publishedAt)<=now+SYNC_WINDOW && Date.parse(x.expiresAt)>now).sort((a,b)=>Date.parse(a.publishedAt)-Date.parse(b.publishedAt));
  if (input.posts.length>0 && !posts.length) return response({error:"Invalid snapshot"},400);
  if (input.stories.length>0 && !input.stories.map(cleanStory).some(Boolean)) return response({error:"Invalid snapshot"},400);
  try {
    const prior=await env.SIGNAL_KV.get("posts",{type:"json",cacheTtl:30});
    if(prior && Date.parse(prior.updatedAt)>=Number(stamp))return response({error:"Snapshot is not newer"},409);
    await Promise.all([
      env.SIGNAL_KV.put("posts",JSON.stringify({updatedAt,items:posts}),{expirationTtl:POST_SNAPSHOT_TTL}),
      env.SIGNAL_KV.put("stories",JSON.stringify({updatedAt,items:stories}),{expirationTtl:STORY_SNAPSHOT_TTL})
    ]);
  } catch { return response({error:"Snapshot storage unavailable"},503); }
  return response({ok:true,posts:posts.length,stories:stories.length},200);
}
async function readSnapshot(env) {
  if(!env.SIGNAL_KV)return response({error:"Feed temporarily unavailable"},503);
  try {
    const [p,s]=await Promise.all([env.SIGNAL_KV.get("posts",{type:"json",cacheTtl:30}),env.SIGNAL_KV.get("stories",{type:"json",cacheTtl:30})]);
    const now=Date.now(), valid=(x,ttl)=>x && Array.isArray(x.items) && Number.isFinite(Date.parse(x.updatedAt)) && Date.parse(x.updatedAt)+ttl*1000>now;
    const posts=valid(p,POST_SNAPSHOT_TTL),stories=valid(s,STORY_SNAPSHOT_TTL);
    if(!posts&&!stories)return response({error:"Feed temporarily unavailable"},503);
    const updatedAt=new Date(Math.max(posts?Date.parse(p.updatedAt):0,stories?Date.parse(s.updatedAt):0)).toISOString();
    return response({version:1,account:"jlunamusic",updatedAt,availability:{posts:!!posts,stories:!!stories},posts:posts?p.items:[],stories:stories?s.items.filter(x=>Date.parse(x.expiresAt)>now):[]},200,"no-store");
  } catch{return response({error:"Feed temporarily unavailable"},503);}
}
export default {async fetch(request,env) {
  const url=new URL(request.url),origin=request.headers.get("Origin");
  if(url.pathname==="/api/signal-sync")return ingest(request,env);
  if(origin&&!ORIGINS.has(origin))return response({error:"Origin not allowed"},403);
  if(url.pathname!=="/api/signal")return withCors(response({error:"Not found"},404),origin);
  if(request.method==="OPTIONS")return withCors(new Response(null,{status:204}),origin);
  if(request.method!=="GET")return withCors(response({error:"Method not allowed"},405),origin);
  return withCors(await readSnapshot(env),origin);
}};

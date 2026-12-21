import assert from "node:assert/strict";
import worker from "./index.mjs";

const token="UNIT_TEST_ONLY";
const now=Date.now(), timestamp=new Date(now-3600000).toISOString();
const mockMedia={id:"100",media_type:"VIDEO",media_product_type:"REELS",media_url:"https://test.cdninstagram.com/test.mp4",thumbnail_url:"https://test.cdninstagram.com/test.jpg",permalink:"https://www.instagram.com/reel/test/",caption:"New transmission",timestamp,access_token:"NEVER_SERIALIZE"};
const calls=[];
globalThis.fetch=async (url,options)=>{
  const u=new URL(url);calls.push(u.pathname);
  assert.equal(options.headers.Authorization,"Bearer "+token);
  assert.equal(u.searchParams.has("access_token"),false);
  return Response.json({data:u.pathname.endsWith("/media")?[mockMedia,{...mockMedia,id:"101",media_url:"https://evil.example/video",permalink:"javascript:alert(1)"}]:[
    {...mockMedia,id:"102",timestamp},{...mockMedia,id:"103",timestamp:new Date(now-90000000).toISOString()}
  ],paging:{next:"https://graph.facebook.com/x?access_token=NEVER_SERIALIZE"}});
};
const env={INSTAGRAM_ACCESS_TOKEN:token},ctx={waitUntil:()=>{}};
const req=(path="/api/signal",opts={})=>new Request("https://jluna-signal-feed.example"+path,opts);
const response=await worker.fetch(req("/api/signal",{headers:{Origin:"https://jlunamusic.com"}}),env,ctx);
assert.equal(response.status,200);
assert.equal(response.headers.get("Access-Control-Allow-Origin"),"https://jlunamusic.com");
const body=await response.json();
assert.equal(body.posts.length,2);assert.equal(body.stories.length,1);
assert.equal(body.posts[1].mediaUrl,null);assert.equal(body.posts[1].permalink,null);
assert.ok(!JSON.stringify(body).includes("NEVER_SERIALIZE"));assert.ok(!JSON.stringify(body).includes(token));
assert.equal(calls.length,2);
assert.equal((await worker.fetch(req("/api/signal",{headers:{Origin:"https://evil.example"}}),env,ctx)).status,403);
assert.equal((await worker.fetch(req("/api/signal",{method:"POST"}),env,ctx)).status,405);
assert.equal((await worker.fetch(req("/"),env,ctx)).status,404);
assert.equal((await worker.fetch(req(),{},ctx)).status,503);
globalThis.fetch=async url=>new URL(url).pathname.endsWith("/stories")?Response.json({error:{message:"internal"}},{status:400}):Response.json({data:[mockMedia]});
const partial=await (await worker.fetch(req(),env,ctx)).json();assert.equal(partial.availability.posts,true);assert.equal(partial.availability.stories,false);
globalThis.fetch=async()=>Response.json({error:{message:"sensitive error"}},{status:400});
const fail=await worker.fetch(req(),env,ctx);assert.equal(fail.status,503);assert.ok(!(await fail.text()).includes("sensitive error"));
console.log("Worker tests passed: normalization, expired Stories, CORS, authorized GETs, token isolation and error handling.");

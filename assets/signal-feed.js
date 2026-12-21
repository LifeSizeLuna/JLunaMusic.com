/* JLuna Signal Feed — standalone Shadow DOM component; no dependencies. */
(() => {
  "use strict";
  const IG = "https://www.instagram.com/jlunamusic/";
  const STORIES_URL = "https://www.instagram.com/stories/jlunamusic/";
  const refreshMs = 120000, STORY_FRESH_MS=30*60*1000, POST_FRESH_MS=12*60*60*1000;
  const template = document.createElement("template");
  template.innerHTML = `
    <style>
    :host{display:block;background:#060504;color:#F0EDE6;font-family:"DM Sans",Arial,sans-serif;--gold:#C6A04B;--dim:#9c968c;--line:#352b19;--display:"Bebas Neue","Arial Narrow",Impact,sans-serif;--mono:"Space Mono",Consolas,monospace;scroll-margin-top:85px}
    *,*::before,*::after{box-sizing:border-box}
    a{color:inherit;text-decoration:none}button{font:inherit;color:inherit;cursor:pointer;background:none;border:0}button:focus-visible,a:focus-visible{outline:2px solid var(--gold);outline-offset:4px}button:disabled{cursor:default;opacity:.38}
    h2,h3,h4,p{margin:0} .wrap{max-width:1296px;margin:0 auto;padding:86px 48px}
    .head{display:flex;align-items:flex-end;justify-content:space-between;gap:24px;margin-bottom:28px}
    .section-label{color:var(--gold);font:.69rem var(--mono);letter-spacing:.23em;text-transform:uppercase;display:flex;align-items:center;gap:12px;margin-bottom:12px}.section-label:before{content:"";height:1px;width:24px;background:var(--gold)}
    h2{font:400 clamp(4rem,8vw,7.2rem)/.9 var(--display);letter-spacing:.04em}h2 span{color:var(--gold)}
    .sub{color:#b5b0a7;font-size:.92rem;line-height:1.5;margin-top:12px}
    .ig-btn{white-space:nowrap;display:inline-flex;justify-content:space-between;align-items:center;gap:16px;border:1px solid var(--gold);padding:13px 17px;color:var(--gold);font:.65rem var(--mono);letter-spacing:.12em;text-transform:uppercase;transition:background .2s,color .2s}.ig-btn:hover{background:var(--gold);color:#000}
    .signal-status{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:14px 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line);margin-bottom:24px}
    .mono{font:.66rem var(--mono);letter-spacing:.12em;text-transform:uppercase}.state{display:flex;align-items:center;gap:10px;color:var(--gold)}.state.off{color:var(--dim)}.dot{width:7px;height:7px;border-radius:50%;background:var(--gold);box-shadow:0 0 12px #C6A04B80;animation:pulse 2.3s infinite}.off .dot{background:var(--dim);animation:none;box-shadow:none}@keyframes pulse{50%{opacity:.4;box-shadow:none}}.updated{color:var(--dim);text-align:right}
    .body-grid{display:grid;grid-template-columns:minmax(220px,.92fr) minmax(0,2fr);gap:26px;align-items:start}.linehead{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:40px;margin-bottom:10px}.linehead h3{font:400 1.8rem/1.1 var(--display);letter-spacing:.07em}.minor{font:.65rem var(--mono);letter-spacing:.09em;color:var(--dim);white-space:nowrap}
    .story-card{position:relative;display:block;width:100%;aspect-ratio:9/13.5;text-align:left;padding:0;overflow:hidden;background:#100c07;border:1px solid #604920}
    .story-card:after,.post:after{content:"";position:absolute;inset:0;background:linear-gradient(to top,#000e,transparent 55%,#0005);pointer-events:none}.media-cover{width:100%;height:100%;object-fit:cover;display:block;transition:transform .4s}.story-card:hover .media-cover,.post:hover .media-cover{transform:scale(1.035)}
    .story-progress{position:absolute;z-index:2;top:15px;left:15px;right:15px;display:flex;gap:4px}.story-progress i{height:2px;flex:1;background:#fff7}.story-progress i.done{background:var(--gold)}
    .story-top{position:absolute;z-index:2;top:30px;left:15px;right:15px;display:flex;justify-content:space-between;text-shadow:0 1px 8px #000;color:var(--white)}.story-tag{font:.64rem var(--mono);letter-spacing:.13em;color:var(--gold)}
    .story-info{position:absolute;bottom:20px;left:18px;right:18px;z-index:2}.story-info h4{font:400 2.2rem/1 var(--display);letter-spacing:.05em;margin:9px 0 8px}.story-action{color:var(--gold)}
    .story-empty{aspect-ratio:9/13.5;border:1px solid var(--line);background:radial-gradient(ellipse at 50% 45%,#211908,#080706 65%);display:flex;align-items:center;justify-content:center;flex-direction:column;text-align:center;padding:28px;gap:12px}.story-empty .radar{width:63px;height:63px;border:1px solid #96763d;border-radius:50%;position:relative;opacity:.8;margin-bottom:12px;display:grid;place-items:center}.radar:before{content:"";width:42px;height:42px;border:1px solid #594621;border-radius:50%;position:absolute}.radar:after{content:"";width:20px;height:20px;border:1px solid var(--gold);border-radius:50%;position:absolute}.story-empty .ig-btn{margin-top:8px;white-space:normal;text-align:center}.story-empty h4{font:400 1.9rem/1 var(--display);letter-spacing:.07em}.story-empty p{font-size:.84rem;color:var(--dim);line-height:1.5;max-width:22ch}
    .filters{display:flex;gap:3px;align-items:center}.filter{font:10px var(--mono);letter-spacing:.08em;color:var(--dim);text-transform:uppercase;padding:7px 9px;white-space:nowrap;border:1px solid transparent}.filter[aria-pressed="true"]{color:var(--gold);border-color:var(--line);background:#161108}.filter:hover{color:var(--gold)}
    .post-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.post{position:relative;width:100%;aspect-ratio:1.35;padding:0;text-align:left;overflow:hidden;border:1px solid #292318;background:#13100a}.post .media-cover{filter:brightness(.91)}.post:hover .media-cover{filter:brightness(1.12)}
    .post-type{position:absolute;z-index:2;top:12px;left:12px;padding:6px 8px;background:#080806e8;color:var(--gold);font:10px var(--mono);letter-spacing:.12em;text-transform:uppercase}.post-info{position:absolute;z-index:2;left:13px;right:13px;bottom:13px;display:flex;justify-content:space-between;align-items:end;gap:9px}.post-info h4{font:400 clamp(1.35rem,2.2vw,1.85rem)/1.03 var(--display);letter-spacing:.04em;text-transform:uppercase;overflow-wrap:anywhere}.post-info p{font:.58rem var(--mono);margin-top:6px;color:#c6bda9;letter-spacing:.08em}.open-icon{color:var(--gold);font-size:1.2rem}
    .archive-note{padding:16px 0 2px;color:var(--dim);font:.66rem var(--mono);letter-spacing:.05em;line-height:1.5}.empty-grid{grid-column:1/-1;min-height:160px;border:1px solid var(--line);display:grid;place-content:center;text-align:center;padding:24px;color:var(--dim);font-size:.87rem;line-height:1.5}
    .more{margin-top:12px;color:var(--gold);font:.66rem var(--mono);letter-spacing:.13em;text-transform:uppercase;border:1px solid var(--line);padding:12px 16px;width:100%}
    .cover-fallback{height:100%;width:100%;display:grid;place-content:center;text-align:center;gap:8px;background:radial-gradient(ellipse at 50% 45%,#2c210c,#080706 65%);color:var(--dim);font:.65rem var(--mono);letter-spacing:.12em}.cover-fallback strong{font:400 2rem var(--display);color:var(--gold)}
    dialog{color:#F0EDE6;background:#0b0a08;padding:0;border:1px solid #524021;width:min(94vw,900px);max-height:92vh;overflow:auto;box-shadow:0 12px 80px #000;max-width:none}dialog::backdrop{background:#000e;backdrop-filter:blur(8px)}.viewer{display:grid;grid-template-columns:minmax(0,1fr) 280px;position:relative}.viewer-media{height:min(75vh,720px);background:#000;position:relative;display:flex;align-items:center;justify-content:center;overflow:hidden}.viewer-media img,.viewer-media video{width:100%;height:100%;object-fit:contain}.viewer-side{padding:30px 22px;display:flex;flex-direction:column;justify-content:center;gap:13px;min-width:0}.viewer-title{font:400 2.5rem/1 var(--display);letter-spacing:.055em;overflow-wrap:anywhere}.caption{font-size:.88rem;color:#c4bfb5;line-height:1.5;white-space:pre-wrap;overflow:auto;max-height:220px;overflow-wrap:anywhere}.close{position:absolute;z-index:4;top:9px;right:9px;padding:9px 12px;background:#000d;border:1px solid #69542d;color:var(--gold);font-size:1.1rem}.viewer-nav,.album-nav{display:grid;grid-template-columns:1fr 1fr;gap:8px}.viewer-nav button,.album-nav button{border:1px solid var(--line);color:var(--gold);padding:10px 6px;font:10px var(--mono);text-transform:uppercase}.viewer-nav button:hover:not(:disabled),.album-nav button:hover:not(:disabled){background:#251b0d}
    [hidden]{display:none!important}
    @media(max-width:900px){.wrap{padding:64px 24px}.body-grid{grid-template-columns:minmax(190px,.85fr) minmax(0,1.5fr);gap:18px}.linehead{flex-wrap:wrap}.post{aspect-ratio:1/1.04}.story-card,.story-empty{aspect-ratio:9/16}.head{align-items:flex-start}.viewer{grid-template-columns:minmax(0,1fr) 245px}}
    @media(max-width:600px){:host{scroll-margin-top:64px}.wrap{padding:52px 18px}.head{display:block;margin-bottom:24px}.head .ig-btn{margin-top:18px}.head h2{font-size:4.2rem}.sub{font-size:.86rem}.mono{font-size:.58rem}.body-grid{grid-template-columns:1fr;gap:28px}.linehead{min-height:0}.story-card,.story-empty{aspect-ratio:4/4.5;max-height:440px}.linehead h3{font-size:1.55rem}.archive .linehead{flex-wrap:wrap}.filter{font-size:9px;padding:6px 7px}.post-grid{gap:8px}.post{aspect-ratio:1/1.1}.post-type{font-size:9px;top:9px;left:9px}.post-info{bottom:10px;left:10px;right:10px}.post-info h4{font-size:1.4rem}.viewer{display:flex;flex-direction:column}.viewer-media{height:min(61vh,560px)}.viewer-side{padding:16px;gap:9px}.viewer-title{font-size:1.8rem}.caption{max-height:120px}.viewer .ig-btn{font-size:.61rem}.story-info h4{font-size:2.4rem}}
    @media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}
    </style>
    <section class="wrap" aria-labelledby="signal-title">
      <div class="head"><div><div class="section-label">Instagram / @jlunamusic</div><h2 id="signal-title">SIGNAL<span> FEED</span></h2><p class="sub">Behind the mask. Inside the frequency.</p></div><a class="ig-btn" href="${IG}" target="_blank" rel="noopener noreferrer">Follow the Signal <span aria-hidden="true">↗</span></a></div>
      <div class="signal-status"><div class="state off mono" role="status"><span class="dot"></span><span id="status">Connecting to Instagram</span></div><span class="updated mono" id="updated"></span></div>
      <div class="body-grid">
        <section class="stories" aria-labelledby="stories-title"><div class="linehead"><h3 id="stories-title">ACTIVE TRANSMISSIONS</h3><span class="minor" id="story-count"></span></div><div id="story-slot" aria-live="polite"></div></section>
        <section class="archive" aria-labelledby="archive-title"><div class="linehead"><h3 id="archive-title">SIGNAL ARCHIVE</h3><div class="filters" role="group" aria-label="Filter archive"><button type="button" class="filter" data-filter="all" aria-pressed="true">All</button><button type="button" class="filter" data-filter="reel" aria-pressed="false">Reels</button><button type="button" class="filter" data-filter="post" aria-pressed="false">Posts</button></div></div><div class="post-grid" id="post-grid"></div><p class="archive-note" id="archive-note" aria-live="polite"></p><button type="button" id="more" class="more" hidden>Load more transmissions</button></section>
      </div>
    </section>
    <dialog aria-labelledby="viewer-title" aria-modal="true"><div class="viewer"><button class="close" type="button" aria-label="Close viewer">✕</button><div class="viewer-media" id="viewer-media"></div><div class="viewer-side"><span class="section-label" id="viewer-kind"></span><h3 class="viewer-title" id="viewer-title"></h3><p class="caption" id="viewer-caption"></p><span class="minor" id="viewer-count"></span><div class="album-nav" hidden><button type="button" id="slide-prev">← Slide</button><button type="button" id="slide-next">Slide →</button></div><span class="minor" id="album-count" hidden></span><div class="viewer-nav"><button type="button" id="viewer-prev">← Prev</button><button type="button" id="viewer-next">Next →</button></div><a class="ig-btn" id="viewer-link" href="${IG}" target="_blank" rel="noopener noreferrer">View on Instagram <span aria-hidden="true">↗</span></a></div></div></dialog>
  `;
  const element=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
  const safeURL=(s,hosts)=>{try{const u=new URL(s);return u.protocol==="https:"&&!u.username&&!u.password&&hosts.some(h=>u.hostname===h||u.hostname.endsWith("."+h))?u.href:null}catch{return null}};
  const mediaURL=s=>safeURL(s,["cdninstagram.com","fbcdn.net","fbsbx.com","instagram.com"]);
  const permalink=s=>safeURL(s,["instagram.com"])||IG;
  const date=s=>{const n=Date.parse(s);return Number.isFinite(n)?new Intl.DateTimeFormat(undefined,{month:"short",day:"numeric",year:"numeric"}).format(n):""};
  const isReel=p=>p.productType==="REELS";
  const type=p=>isReel(p)?"Reel":p.mediaType==="CAROUSEL_ALBUM"?"Carousel":p.mediaType==="VIDEO"?"Video":"Post";
  const title=p=>{const line=(p.caption||"").split(/\r?\n/).find(s=>s.trim()&&!s.trim().startsWith("#"));return line?.trim().slice(0,58)||type(p)+" · "+date(p.publishedAt)};
  function fallback(){const box=element("div","cover-fallback");box.append(element("strong","","JLUNA"),element("span","","VIEW ON INSTAGRAM"));return box}
  function preview(item){
    const child=item.children?.find(c=>c.thumbnailUrl||c.mediaUrl)||item;
    const imgURL=mediaURL(child.thumbnailUrl)||(child.mediaType!=="VIDEO"?mediaURL(child.mediaUrl):null);
    let el;
    if(imgURL){el=element("img","media-cover");el.src=imgURL;el.alt="";el.loading="lazy"}
    else if(child.mediaType==="VIDEO"&&mediaURL(child.mediaUrl)){el=element("video","media-cover");el.src=mediaURL(child.mediaUrl);el.muted=true;el.playsInline=true;el.preload="metadata";el.tabIndex=-1;el.setAttribute("aria-hidden","true")}
    else return fallback();
    el.addEventListener("error",()=>el.replaceWith(fallback()),{once:true});return el;
  }
  function fullMedia(item){
    const url=mediaURL(item.mediaUrl)||mediaURL(item.thumbnailUrl);
    if(!url)return fallback();
    let el;
    if(item.mediaType==="VIDEO"&&mediaURL(item.mediaUrl)){el=element("video");el.src=mediaURL(item.mediaUrl);el.controls=true;el.playsInline=true;el.preload="metadata";el.poster=mediaURL(item.thumbnailUrl)||""}
    else{el=element("img");el.src=url;el.alt="Instagram media"}
    el.addEventListener("error",()=>el.replaceWith(fallback()),{once:true});return el;
  }
  class SignalFeed extends HTMLElement{
    constructor(){super();this.attachShadow({mode:"open"}).append(template.content.cloneNode(true));this.posts=[];this.stories=[];this.availability={posts:false,stories:false};this.storyMode="external";this.snapshotTime=0;this.filter="all";this.limit=6;this.viewerItems=[];this.index=0;this.slide=0;this.timer=null;this.expiryTimer=null;this.controller=null;this.q=s=>this.shadowRoot.querySelector(s);}
    connectedCallback(){
      if(this._bound)return;this._bound=true;
      this.q(".filters").addEventListener("click",e=>{const b=e.target.closest("[data-filter]");if(!b)return;this.filter=b.dataset.filter;this.limit=6;this.shadowRoot.querySelectorAll("[data-filter]").forEach(x=>x.setAttribute("aria-pressed",String(x===b)));this.renderArchive()});
      this.q("#more").addEventListener("click",()=>{this.limit+=6;this.renderArchive()});
      const d=this.q("dialog");this.q(".close").addEventListener("click",()=>d.close());d.addEventListener("click",e=>{if(e.target===d)d.close()});d.addEventListener("close",()=>{this.q("#viewer-media").replaceChildren();(this.opener?.isConnected?this.opener:this.q(".story-card, .post, .filter"))?.focus()});
      this.q("#viewer-prev").addEventListener("click",()=>this.go(-1));this.q("#viewer-next").addEventListener("click",()=>this.go(1));this.q("#slide-prev").addEventListener("click",()=>this.changeSlide(-1));this.q("#slide-next").addEventListener("click",()=>this.changeSlide(1));
      d.addEventListener("keydown",e=>{if(e.target.tagName==="VIDEO")return;if(e.key==="ArrowRight"){e.preventDefault();this.go(1)}if(e.key==="ArrowLeft"){e.preventDefault();this.go(-1)}});
      this.visibility=()=>{if(!document.hidden){this.expireStories();this.load()}};document.addEventListener("visibilitychange",this.visibility);
      this.renderStories();this.renderArchive();this.load();this.timer=setInterval(()=>{if(!document.hidden)this.load()},refreshMs);
    }
    disconnectedCallback(){clearInterval(this.timer);clearTimeout(this.expiryTimer);this.controller?.abort();document.removeEventListener("visibilitychange",this.visibility);this._bound=false}
    status(text,on=false){this.q("#status").textContent=text;this.q(".state").classList.toggle("off",!on)}
    async load(){
      const endpoint=this.getAttribute("data-endpoint");
      if(!endpoint){this.availability={posts:false,stories:false};this.status("Feed connection pending");this.renderStories();this.renderArchive();return}
      if(this.controller)return;
      this.controller=new AbortController();const timeout=setTimeout(()=>this.controller?.abort(),15000);
      try{
        const response=await fetch(endpoint,{signal:this.controller.signal,credentials:"omit",cache:"no-store",headers:{Accept:"application/json"}});
        if(!response.ok)throw Error("Feed unavailable");
        const d=await response.json();
        if(d.version!==1||d.account!=="jlunamusic"||!Array.isArray(d.posts)||!Array.isArray(d.stories))throw Error("Unexpected response");
        const updated=Date.parse(d.updatedAt), age=Date.now()-updated;
        if(!Number.isFinite(updated)||age < -5*60*1000)throw Error("Invalid snapshot time");
        this.snapshotTime=updated;this.storyMode=d.storyMode==="mirror"?"mirror":"external";
        this.availability={posts:d.availability?.posts===true&&age<POST_FRESH_MS,stories:d.availability?.stories===true&&age<STORY_FRESH_MS};
        this.posts=this.availability.posts?d.posts:[];this.stories=this.storyMode==="mirror"&&this.availability.stories?d.stories:[];
        this.q("#updated").textContent=this.availability.posts?"Updated "+new Intl.DateTimeFormat(undefined,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}).format(updated):"";
      }catch{this.availability={posts:false,stories:false};this.snapshotTime=0;this.posts=[];this.stories=[];this.q("#updated").textContent=""}
      finally{clearTimeout(timeout);this.controller=null}
      this.expireStories();this.renderArchive();
    }
    expireStories(){
      clearTimeout(this.expiryTimer);const now=Date.now(),fresh=this.snapshotTime+STORY_FRESH_MS>now;
      if(!fresh)this.availability.stories=false;
      this.stories=fresh?this.stories.filter(s=>Date.parse(s.expiresAt)>now):[];
      const current=this.viewerItems[this.index];
      if(this.kind==="story"&&this.q("dialog").open&&(!current||!this.stories.some(s=>s.id===current.id)))this.q("dialog").close();
      this.renderStories();
      if(this.stories.length){const next=Math.min(this.snapshotTime+STORY_FRESH_MS,...this.stories.map(s=>Date.parse(s.expiresAt)));this.expiryTimer=setTimeout(()=>this.expireStories(),Math.max(10,next-now+25))}
    }
    renderStories(){
      const slot=this.q("#story-slot");slot.replaceChildren();const count=this.stories.length;this.q("#story-count").textContent=this.storyMode==="mirror"&&this.availability.stories?String(count).padStart(2,"0")+" STORIES":"ON INSTAGRAM";
      if(this.storyMode==="external"){
        this.status(this.availability.posts?"Archive connected":this.getAttribute("data-endpoint")?"Signal temporarily unavailable":"Feed connection pending",this.availability.posts);
        const card=element("div","story-empty");
        const open=element("a","ig-btn","View Stories ↗");open.href=STORIES_URL;open.target="_blank";open.rel="noopener noreferrer";
        card.append(element("div","radar"),element("h4","","LIVE TRANSMISSIONS"),element("p","","Follow the latest moments directly on Instagram."),open);slot.append(card);return;
      }
      if(count){
        this.status(count+" active transmission"+(count===1?"":"s"),true);
        const active=this.stories[0];const b=element("button","story-card");b.type="button";b.setAttribute("aria-label","Open "+count+" active Instagram "+(count===1?"Story":"Stories"));
        const progress=element("div","story-progress");progress.setAttribute("aria-hidden","true");for(let i=0;i<count;i++)progress.append(element("i",i===0?"done":""));
        const top=element("div","story-top mono");top.append(element("span","","24H STORY"),element("span","story-tag","● ACTIVE"));
        const info=element("div","story-info");info.append(element("span","story-tag",String(count).padStart(2,"0")+" ACTIVE"),element("h4","","CURRENT TRANSMISSIONS"),element("span","story-action mono","OPEN STORY ↗"));b.append(preview(active),progress,top,info);b.addEventListener("click",()=>this.open(this.stories,0,"story",b));slot.append(b);
      }else{
        if(this.availability.stories)this.status("No active transmissions");else if(this.availability.posts)this.status("Stories temporarily unavailable");else if(this.getAttribute("data-endpoint"))this.status("Signal temporarily unavailable");
        const empty=element("div","story-empty");empty.append(element("div","radar"),element("h4","",this.availability.stories?"AWAITING NEXT TRANSMISSION":"STORIES UNAVAILABLE"),element("p","",this.availability.stories?"New Stories appear here when the signal returns.":"Check @jlunamusic on Instagram for the latest Stories."));const open=element("a","ig-btn","View Stories ↗");open.href=STORIES_URL;open.target="_blank";open.rel="noopener noreferrer";empty.append(open);slot.append(empty);
      }
    }
    renderArchive(){
      const visible=this.posts.filter(p=>this.filter==="all"||(this.filter==="reel"?isReel(p):!isReel(p)));
      const grid=this.q("#post-grid");grid.replaceChildren();
      for(const p of visible.slice(0,this.limit)){
        const b=element("button","post");b.type="button";b.setAttribute("aria-label","Open "+title(p));
        const info=element("div","post-info"),text=element("div");text.append(element("h4","",title(p)),element("p","",date(p.publishedAt)));info.append(text,element("span","open-icon","↗"));b.append(preview(p),element("span","post-type",type(p)),info);b.addEventListener("click",()=>this.open(visible,visible.indexOf(p),"post",b));grid.append(b);
      }
      if(!visible.length)grid.append(element("div","empty-grid",this.availability.posts?"No "+(this.filter==="all"?"posts":"matching "+this.filter+"s")+" to display.":"The live archive is temporarily unavailable. Follow @jlunamusic on Instagram."));
      this.q("#more").hidden=visible.length<=this.limit;
      this.q("#archive-note").textContent=this.availability.posts?(Math.min(visible.length,this.limit)+" of "+visible.length+" recent transmissions"):"";
    }
    open(list,i,kind,opener){if(kind==="story"&&(!list[i]||Date.parse(list[i].expiresAt)<=Date.now()||this.snapshotTime+STORY_FRESH_MS<=Date.now())){this.expireStories();return}this.viewerItems=list;this.index=i;this.slide=0;this.kind=kind;this.opener=opener;this.renderViewer();this.q("dialog").showModal();this.q(".close").focus()}
    go(dir){const n=this.index+dir;if(n>=0&&n<this.viewerItems.length){this.index=n;this.slide=0;this.renderViewer()}}
    changeSlide(dir){const p=this.viewerItems[this.index];const n=this.slide+dir;if(n>=0&&n<(p.children?.length||0)){this.slide=n;this.renderViewer()}}
    renderViewer(){
      const p=this.viewerItems[this.index];if(!p)return;
      const story=this.kind==="story";if(story&&(Date.parse(p.expiresAt)<=Date.now()||this.snapshotTime+STORY_FRESH_MS<=Date.now()||!this.stories.some(s=>s.id===p.id))){this.q("dialog").close();return}
      const album=!story&&p.children?.length>0;
      this.q("#viewer-media").replaceChildren(fullMedia(album?p.children[this.slide]:p));
      this.q("#viewer-kind").textContent=story?"Story / 24H":type(p);
      this.q("#viewer-title").textContent=story?"ACTIVE TRANSMISSION":title(p);
      this.q("#viewer-caption").textContent=story?date(p.publishedAt):(p.caption||date(p.publishedAt));
      this.q("#viewer-count").textContent=String(this.index+1).padStart(2,"0")+" / "+String(this.viewerItems.length).padStart(2,"0");
      this.q("#viewer-prev").disabled=this.index===0;this.q("#viewer-next").disabled=this.index===this.viewerItems.length-1;
      this.q(".album-nav").hidden=!album;this.q("#album-count").hidden=!album;
      if(album){this.q("#album-count").textContent="Slide "+(this.slide+1)+" / "+p.children.length;this.q("#slide-prev").disabled=this.slide===0;this.q("#slide-next").disabled=this.slide===p.children.length-1}
      this.q("#viewer-link").href=story?STORIES_URL:permalink(p.permalink);
    }
  }
  if(!customElements.get("jluna-signal-feed"))customElements.define("jluna-signal-feed",SignalFeed);
})();

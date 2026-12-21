"""Browser smoke tests using the runner's installed Chrome, with synthetic feed data."""
import datetime as dt
import json
import pathlib
import shutil
import subprocess
import tempfile
import sys
import build

BROWSER=next((x for name in ("google-chrome","google-chrome-stable","chromium","chromium-browser") if (x:=shutil.which(name))),None)
if BROWSER is None:
    print("Browser smoke test skipped: Chrome unavailable on runner.")
    sys.exit(0)
now=dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00","Z")
items=[{"id":str(i),"publishedAt":now,"caption":"Test card "+str(i),
        "mediaType":"CAROUSEL_ALBUM" if i==3 else "VIDEO" if i%2 else "IMAGE",
        "productType":"REELS" if i%2 and i!=3 else "FEED","mediaUrl":None,"thumbnailUrl":None,
        "permalink":"https://www.instagram.com/p/test/",
        "children":[{"id":"31","mediaType":"IMAGE","mediaUrl":None,"thumbnailUrl":None},{"id":"32","mediaType":"IMAGE","mediaUrl":None,"thumbnailUrl":None}] if i==3 else []}
       for i in range(1,9)]
data={"version":1,"account":"jlunamusic","updatedAt":now,"availability":{"posts":True,"stories":False},
      "posts":items,"stories":[],"storyMode":"external"}
test_script=r"""<script>
(async()=>{
const mark=(status)=>document.body.setAttribute("data-smoke",status);
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function assert(condition,label){if(!condition)throw Error(label);}
try {
 const f=document.getElementById("signal"), root=f.shadowRoot;
 for(let i=0;i<80&&root.querySelectorAll(".post").length===0;i++)await wait(50);
 assert(root.querySelectorAll(".post").length===6,"initial six cards");
 assert(!root.querySelector("#story-slot, .stories"),"no dedicated Stories panel");
 assert(getComputedStyle(root.querySelector(".post-grid")).gridTemplateColumns.split(/\s+/).length===(innerWidth>900?3:2),"responsive post columns");
 assert(!root.querySelector("#more").hidden,"load-more visible");root.querySelector("#more").click();
 assert(root.querySelectorAll(".post").length===8,"load-more expands archive");
 root.querySelector('[data-filter="reel"]').click();
 assert(root.querySelectorAll(".post").length===3,"Reel filter");
 root.querySelector('[data-filter="post"]').click();
 assert(root.querySelectorAll(".post").length===5,"post filter");
 root.querySelector('[data-filter="all"]').click();
 root.querySelectorAll(".post")[2].click();
 assert(root.querySelector("dialog").open,"post viewer opens");
 assert(!root.querySelector(".album-nav").hidden,"carousel navigation visible");
 root.querySelector("#slide-next").click();
 assert(root.querySelector("#album-count").textContent.includes("2 / 2"),"carousel next slide");
 root.querySelector(".close").click();
 assert(!root.querySelector("dialog").open,"viewer closes");
 assert(document.documentElement.scrollWidth<=innerWidth+1,"no horizontal overflow");
 mark("pass");
}catch(e){mark("fail:"+e.message);}
})();
</script>"""
with tempfile.TemporaryDirectory() as tmp:
    tmp=pathlib.Path(tmp)
    build.preview_html(pathlib.Path.cwd(),json.dumps(data),tmp)
    file=tmp/"JLuna-Signal-Feed-Live-Preview.html"
    file.write_text(file.read_text().replace("</body>",test_script+"</body>"))
    for size in ("390,844","1440,900"):
        try:
            result=subprocess.run([BROWSER,"--headless=new","--no-sandbox","--disable-dev-shm-usage","--disable-gpu","--disable-background-networking","--allow-file-access-from-files","--window-size="+size,"--virtual-time-budget=10000","--dump-dom",file.as_uri()],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=40,check=True,text=True)
        except (subprocess.SubprocessError,OSError):
            print("Browser smoke test failed to start at "+size,file=sys.stderr);sys.exit(1)
        if 'data-smoke="pass"' not in result.stdout:
            import re
            m=re.search(r'<body[^>]*data-smoke="([^"]+)"',result.stdout)
            print("Browser smoke failed at "+size+": "+(m.group(1) if m else "no browser result"),file=sys.stderr)
            sys.exit(1)
        print("Browser smoke passed at "+size+" (archive, filters, full-width posts, carousel, viewer, width).")

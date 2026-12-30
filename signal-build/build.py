"""Build a static Pages deployment with a fresh, sanitized Instagram post snapshot.
No credentials or Story media are written to the published output or workflow logs.
"""
from __future__ import annotations
import argparse
import datetime as dt
import json
import hashlib
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request

ACCOUNT = "jlunamusic"
IG_ID = "17841400701106542"
BASE = f"https://graph.facebook.com/v27.0/{IG_ID}"
LIMIT = 12
FIELDS = "id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,children{id,media_type,media_url,thumbnail_url}"
HOSTS = ("cdninstagram.com", "fbcdn.net", "fbsbx.com", "instagram.com")
TYPES = {"IMAGE", "VIDEO", "CAROUSEL_ALBUM"}
ENDPOINT_MARKER = '<jluna-signal-feed id="signal" data-endpoint=""></jluna-signal-feed>'
UTC = dt.timezone.utc

class BuildError(Exception):
    pass

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def iso(value):
    try:
        timestamp = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
        if timestamp.tzinfo is None:
            return None
        return timestamp.astimezone(UTC).isoformat().replace("+00:00", "Z")
    except (ValueError, TypeError, AttributeError):
        return None

def url(value, hosts=HOSTS):
    if not isinstance(value, str) or len(value) > 8192:
        return None
    try:
        parsed = urllib.parse.urlsplit(value)
        host = parsed.hostname or ""
        if (parsed.scheme != "https" or parsed.username is not None or parsed.password is not None
            or parsed.port not in (None, 443) or not any(host == h or host.endswith("." + h) for h in hosts)):
            return None
        if any(k.lower() in {"access_token", "appsecret_proof", "client_secret"} for k, v in urllib.parse.parse_qsl(parsed.query)):
            return None
        return value
    except (ValueError, TypeError):
        return None

def media(item):
    if not isinstance(item, dict):
        return None
    id_ = str(item.get("id", ""))
    kind = item.get("media_type")
    if not re.fullmatch(r"\d{1,40}", id_) or kind not in TYPES:
        return None
    return {"id":id_, "mediaType":kind, "mediaUrl":url(item.get("media_url")),
            "thumbnailUrl":url(item.get("thumbnail_url"))}

def post(item):
    base = media(item)
    if base is None:
        return None
    published = iso(item.get("timestamp"))
    if published is None:
        return None
    children = item.get("children")
    raw_children = children.get("data", []) if isinstance(children, dict) else []
    clean_children = [x for item_ in raw_children[:20] if (x := media(item_))] if isinstance(raw_children,list) else []
    caption = item.get("caption")
    product = item.get("media_product_type")
    return {**base, "publishedAt":published, "children":clean_children,
            "caption":caption[:2200] if isinstance(caption,str) else "",
            "productType":product if product in ("REELS","FEED","AD") else "",
            "permalink":url(item.get("permalink"), ("instagram.com",))}

def graph(token, label, path, fields, limit=None):
    params = {"fields":fields}
    if limit is not None:
        params["limit"] = str(limit)
    request = urllib.request.Request(BASE+path+"?"+urllib.parse.urlencode(params),
                                     headers={"Authorization":"Bearer "+token,"Accept":"application/json"})
    try:
        with urllib.request.build_opener(NoRedirect()).open(request, timeout=25) as response:
            raw = response.read(4*1024*1024+1)
            if len(raw) > 4*1024*1024:
                raise BuildError(label + " response exceeds safe limit")
            value = json.loads(raw)
            if not isinstance(value,dict) or "error" in value:
                raise BuildError(label + " returned invalid response")
            print(label + ": HTTP " + str(response.status))
            return value
    except urllib.error.HTTPError as exc:
        # No exception URL, response body, token, or headers in the logs.
        raise BuildError(label + " HTTP " + str(exc.code)) from None
    except (urllib.error.URLError, TimeoutError, ValueError) as exc:
        raise BuildError(label + " request or response failed ("+type(exc).__name__+")") from None

def snapshot(token, check_stories=False):
    account = graph(token,"Artist","","id,username")
    if account.get("id") != IG_ID or str(account.get("username","")).lower() != ACCOUNT:
        raise BuildError("Authorized artist identity did not match")
    result = graph(token,"Posts/Reels","/media",FIELDS,LIMIT)
    if not isinstance(result.get("data"), list):
        raise BuildError("Posts/Reels did not return a list")
    posts = []
    now = dt.datetime.now(UTC)
    for item in result["data"][:LIMIT]:
        cleaned = post(item)
        if cleaned and dt.datetime.fromisoformat(cleaned["publishedAt"].replace("Z","+00:00")) <= now + dt.timedelta(minutes=5):
            posts.append(cleaned)
    posts.sort(key=lambda p:p["publishedAt"],reverse=True)
    if result["data"] and not posts:
        raise BuildError("API returned posts but none passed normalization")
    # This test never requests Story media URLs or includes Story IDs in output.
    if check_stories:
        stories = graph(token,"Stories read check","/stories","id,timestamp",50)
        if not isinstance(stories.get("data"), list):
            raise BuildError("Story edge did not return a list")
        print("Stories read check passed; no Story media or metadata persisted.")
    print("Normalized feed: "+str(len(posts))+" posts, "+str(sum(p["productType"]=="REELS" for p in posts))+" Reels, "+str(sum(p["mediaType"]=="CAROUSEL_ALBUM" for p in posts))+" carousels.")
    return {"version":1,"account":ACCOUNT,"updatedAt":now.isoformat().replace("+00:00","Z"),
            "availability":{"posts":True,"stories":False},"storyMode":"external","posts":posts,"stories":[]}

def normalize_published_snapshot(data):
    """Revalidate only the previously public, posts-only snapshot, never its credentials."""
    if (not isinstance(data, dict) or data.get("version") != 1
        or data.get("account") != ACCOUNT or data.get("stories") != []
        or data.get("storyMode") != "external"
        or data.get("availability") != {"posts": True, "stories": False}
        or not isinstance(data.get("posts"), list) or len(data["posts"]) > LIMIT):
        raise BuildError("Previous public snapshot did not match the expected schema")
    updated = iso(data.get("updatedAt"))
    now = dt.datetime.now(UTC)
    if not updated or dt.datetime.fromisoformat(updated.replace("Z","+00:00")) > now + dt.timedelta(minutes=5):
        raise BuildError("Previous snapshot had an invalid update timestamp")

    def raw_media(item):
        if not isinstance(item, dict):
            return {}
        return {"id": item.get("id"), "media_type": item.get("mediaType"),
                "media_url": item.get("mediaUrl"), "thumbnail_url": item.get("thumbnailUrl")}

    posts = []
    for item in data["posts"]:
        if not isinstance(item, dict) or not isinstance(item.get("children"), list):
            raise BuildError("Previous snapshot had an invalid post")
        raw = raw_media(item)
        raw.update({"timestamp": item.get("publishedAt"), "caption": item.get("caption"),
                    "media_product_type": item.get("productType"), "permalink": item.get("permalink"),
                    "children": {"data": [raw_media(c) for c in item["children"][:20]]}})
        cleaned = post(raw)
        if not cleaned or dt.datetime.fromisoformat(cleaned["publishedAt"].replace("Z","+00:00")) > now + dt.timedelta(minutes=5):
            raise BuildError("Previous snapshot had an invalid post timestamp or identity")
        posts.append(cleaned)
    posts.sort(key=lambda p: p["publishedAt"], reverse=True)
    return {"version": 1, "account": ACCOUNT, "updatedAt": updated,
            "availability": {"posts": True, "stories": False}, "storyMode": "external",
            "posts": posts, "stories": []}

def previous_public_snapshot():
    """Retrieve only the existing same-site public archive; no token is ever sent."""
    request = urllib.request.Request("https://jlunamusic.com/assets/signal-feed.json",
                                     headers={"Accept": "application/json", "Cache-Control": "no-cache"})
    try:
        with urllib.request.build_opener(NoRedirect()).open(request, timeout=20) as response:
            raw = response.read(4*1024*1024+1)
            if len(raw) > 4*1024*1024:
                raise BuildError("Previous public snapshot exceeds safe limit")
            data = json.loads(raw)
    except (urllib.error.URLError, TimeoutError, ValueError) as exc:
        raise BuildError("Previous public snapshot could not be retrieved ("+type(exc).__name__+")") from None
    return normalize_published_snapshot(data)

def position_feed(html):
    """Place the feed after the featured release and before the artist bio."""
    anchor = '<section class="bio" id="bio">'
    if html.count(ENDPOINT_MARKER)!=1 or html.count(anchor)!=1:
        raise BuildError("Expected exactly one feed placeholder and artist bio")
    feed = ENDPOINT_MARKER.replace('data-endpoint=""','data-endpoint="assets/signal-feed.json"')
    html = html.replace("<!-- JLuna Signal Feed: configure the verified Worker endpoint before merging. -->\n", "").replace(ENDPOINT_MARKER, "").replace(anchor, feed + "\n\n" + anchor)
    # Keep both navigation menus aligned with the new section order.
    for signal, about in (
        ('    <li><a href="#signal">Signal</a></li>\n', '    <li><a href="#bio">About</a></li>\n'),
        ('  <a href="#signal" onclick="toggleMenu()">Signal</a>\n', '  <a href="#bio" onclick="toggleMenu()">About</a>\n'),
    ):
        if html.count(signal)!=1 or html.count(about)!=1:
            raise BuildError("Expected unique Signal and About navigation links")
        html = html.replace(signal, "").replace(about, signal + about)
    return html

def stage(repo, output):
    repo, output = repo.resolve(), output.resolve()
    if output.exists():
        raise BuildError("Build path already exists; use a new destination")
    if output == repo or repo not in output.parents:
        raise BuildError("Build path must be inside repository")
    listing = subprocess.check_output(["git","ls-files","-z"],cwd=repo)
    output.mkdir()
    count=0
    for name in listing.decode("utf-8").split("\0"):
        if not name:
            continue
        rel = Path(name)
        if rel.is_absolute() or ".." in rel.parts:
            raise BuildError("Invalid tracked path")
        if rel.parts[0] in (".github","worker","signal-build") or any(part.startswith(".") and part not in (".well-known",".nojekyll") for part in rel.parts):
            continue
        src = repo / rel
        if src.is_symlink() or not src.is_file():
            raise BuildError("Unsupported tracked website entry")
        dest = output / rel
        dest.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(src,dest)
        count+=1
    index = output/"index.html"
    js = output/"assets"/"signal-feed.js"
    if not index.is_file() or not js.is_file():
        raise BuildError("Website index or Signal Feed script missing")
    html=index.read_text(encoding="utf-8")
    if html.count(ENDPOINT_MARKER)!=1:
        raise BuildError("Expected exactly one Signal Feed placeholder")
    html=position_feed(html)
    # Content-address the component so cached older releases cannot reappear.
    script = 'src="assets/signal-feed.js"'
    if html.count(script)!=1:
        raise BuildError("Expected exactly one Signal Feed script")
    versioned = "signal-feed." + hashlib.sha256(js.read_bytes()).hexdigest()[:16] + ".js"
    shutil.copyfile(js, js.with_name(versioned))
    html = html.replace(script, 'src="assets/' + versioned + '"')
    index.write_text(html,encoding="utf-8")
    (output/".nojekyll").touch()
    print("Staged "+str(count)+" existing website files; custom domain configuration unchanged.")

def write_snapshot(out, data, secret):
    output = json.dumps(data,ensure_ascii=True,separators=(",",":"))
    if secret in output or '"access_token"' in output or '"appsecret_proof"' in output or data["stories"]:
        raise BuildError("Snapshot failed secret/Story exclusion checks")
    path=out/"assets"/"signal-feed.json"
    path.write_text(output,encoding="utf-8")
    return output

def preview_html(repo, data_json, destination):
    # Self-contained preview: no external fetch for snapshot JSON. Only public
    # post media URLs are loaded from Instagram's CDN when the visitor opens it.
    js=(repo/"assets"/"signal-feed.js").read_text(encoding="utf-8")
    if "</script" in js.lower():
        raise BuildError("Unexpected script terminator in preview component")
    safe_json=data_json.replace("<","\\u003c").replace(">","\\u003e").replace("&","\\u0026")
    html="""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>JLuna • Signal Feed Preview</title>
<style>html,body{margin:0;background:#060504;color:#f0ede6;font-family:Arial,sans-serif}header{padding:20px clamp(18px,4vw,48px);border-bottom:1px solid #352b19;display:flex;justify-content:space-between;align-items:center;gap:16px}header strong{color:#c6a04b;letter-spacing:.18em}header span{color:#9c968c;font-size:12px}footer{text-align:center;color:#9c968c;padding:26px;font:12px Arial,sans-serif}</style>
</head><body><header><strong>JLUNA</strong><span>UNPUBLISHED WEBSITE PREVIEW</span></header>
<jluna-signal-feed id="signal"></jluna-signal-feed><footer>Snapshot captured during a verified Instagram build. This preview does not update automatically.</footer>
<script id="snapshot" type="application/json">"""+safe_json+"""</script>
<script>const data=document.getElementById("snapshot").textContent;document.getElementById("signal").setAttribute("data-endpoint",URL.createObjectURL(new Blob([data],{type:"application/json"})));</script>
<script>"""+js+"""</script></body></html>"""
    destination.mkdir(parents=True,exist_ok=True)
    (destination/"JLuna-Signal-Feed-Live-Preview.html").write_text(html,encoding="utf-8")

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--output",default="_site")
    parser.add_argument("--preview",action="store_true")
    parser.add_argument("--check-stories",action="store_true")
    parser.add_argument("--allow-previous-public-feed",action="store_true",help="On authorization failure only, retain the existing public snapshot for website changes")
    args=parser.parse_args()
    # Website deployments may preserve the last public archive. Scheduled runs
    # must not publish stale data; known authorization failures skip deployment.
    allow_previous = args.allow_previous_public_feed or os.environ.get("GITHUB_EVENT_NAME") in ("push", "workflow_dispatch")
    repo=Path.cwd()
    token=os.environ.pop("INSTAGRAM_ACCESS_TOKEN","").strip()
    if not token:
        raise BuildError("Encrypted Instagram credential not available")
    out=repo/args.output
    stage(repo,out)
    try:
        data=snapshot(token,args.check_stories)
    except BuildError as exc:
        if (os.environ.get("GITHUB_EVENT_NAME") == "schedule" and not args.check_stories
            and not args.allow_previous_public_feed and str(exc) in ("Artist HTTP 401", "Artist HTTP 403", "Posts/Reels HTTP 401", "Posts/Reels HTTP 403")):
            print("::warning::Instagram authorization rejected. Scheduled refresh skipped; existing deployment remains unchanged. Renew the Instagram access token.")
            return False
        if not allow_previous or args.check_stories or str(exc) not in ("Artist HTTP 401", "Artist HTTP 403", "Posts/Reels HTTP 401", "Posts/Reels HTTP 403"):
            raise
        data=previous_public_snapshot()
        print("::warning::Instagram authorization failed; website change uses the previous public snapshot with its original update timestamp. Scheduled refreshes never publish the stale snapshot.")
    content=write_snapshot(out,data,token)
    if args.preview:
        preview_html(repo,content,repo/"_preview")
    print("Static deployment output verified; credentials and Story media excluded.")

if __name__=="__main__":
    try:
        if main() is False:
            sys.exit(78)  # Scheduled authorization failure; handled by workflow.
    except BuildError as exc:
        print("Build failed:",str(exc),file=sys.stderr)
        sys.exit(1)
    except Exception as exc:
        print("Build failed:",type(exc).__name__,file=sys.stderr)
        sys.exit(1)

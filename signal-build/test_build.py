import datetime as dt
import json
import pathlib
import subprocess
import tempfile
import unittest
from unittest.mock import patch
import build

class SnapshotTests(unittest.TestCase):
    data={"id":"100","timestamp":"2026-12-20T18:30:00+0000","media_type":"VIDEO","media_product_type":"REELS",
          "caption":"Signal </script>","media_url":"https://test.cdninstagram.com/video.mp4",
          "thumbnail_url":"https://test.cdninstagram.com/cover.jpg","permalink":"https://www.instagram.com/reel/xyz/",
          "access_token":"NEVER_PERSIST_ME"}
    def test_filter_and_normalize(self):
        cleaned=build.post(self.data)
        self.assertEqual(cleaned["productType"],"REELS")
        self.assertEqual(cleaned["publishedAt"],"2026-12-20T18:30:00Z")
        self.assertNotIn("access_token",cleaned)
        for u in ("http://instagram.com/p/x","https://instagram.com.evil.example/x","https://user@instagram.com/x","https://instagram.com/x?access_token=xx","https://instagram.com:444/x","javascript:alert(1)"):
            self.assertIsNone(build.url(u))
        self.assertIsNone(build.post({"id":"x","media_type":"IMAGE","timestamp":"bad"}))
    def test_live_schema_and_no_story_data(self):
        with patch.object(build,"graph",side_effect=[{"id":build.IG_ID,"username":build.ACCOUNT},{"data":[self.data]},{"data":[{"id":"999","timestamp":"2026-12-20T20:00:00+0000","media_url":"NEVER_PERSIST_STORY"}]}]) as g:
            d=build.snapshot("test-token",True)
        self.assertEqual(d["storyMode"],"external")
        self.assertEqual(d["stories"],[])
        self.assertFalse(d["availability"]["stories"])
        self.assertEqual(len(d["posts"]),1)
        self.assertEqual(g.call_args_list[-1].args[3],"id,timestamp")
        self.assertNotIn("NEVER_PERSIST",json.dumps(d))
        with patch.object(build,"graph",return_value={"id":"wrong","username":"other"}):
            with self.assertRaises(build.BuildError): build.snapshot("test-token")
    def test_previous_public_snapshot_validation(self):
        updated="2026-12-20T21:00:00Z"
        d={"version":1,"account":build.ACCOUNT,"updatedAt":updated,"stories":[],
           "storyMode":"external","availability":{"posts":True,"stories":False},
           "posts":[build.post(self.data)]}
        clean=build.normalize_published_snapshot(d)
        self.assertEqual(clean["updatedAt"],updated)
        self.assertEqual(clean["posts"],d["posts"])
        d["posts"][0]["mediaUrl"]="https://evil.example/unsafe"
        self.assertIsNone(build.normalize_published_snapshot(d)["posts"][0]["mediaUrl"])
        for key,value in (("account","other"),("stories",[{"id":"1"}]),("updatedAt","bad")):
            invalid={**d,key:value}
            with self.assertRaises(build.BuildError): build.normalize_published_snapshot(invalid)
    def test_build_fallback_is_only_explicit_and_authorization_related(self):
        d={"version":1,"account":build.ACCOUNT,"stories":[],"posts":[]}
        with patch.object(build,"stage"), patch.object(build,"write_snapshot"), patch.object(build,"previous_public_snapshot",return_value=d) as cached, patch.object(build,"snapshot",side_effect=build.BuildError("Artist HTTP 401")), patch.dict(build.os.environ,{"INSTAGRAM_ACCESS_TOKEN":"test-token"}), patch.object(build.sys,"argv",["build.py","--allow-previous-public-feed"]):
            build.main()
            cached.assert_called_once()
        with patch.object(build,"stage"), patch.object(build,"write_snapshot"), patch.object(build,"previous_public_snapshot",return_value=d) as cached, patch.object(build,"snapshot",side_effect=build.BuildError("Artist HTTP 401")), patch.dict(build.os.environ,{"INSTAGRAM_ACCESS_TOKEN":"test-token","GITHUB_EVENT_NAME":"push"}), patch.object(build.sys,"argv",["build.py"]):
            build.main()
            cached.assert_called_once()
        for args,error in ((["build.py"],"Authorized artist identity did not match"),(["build.py"],"Artist HTTP 500"),(["build.py","--allow-previous-public-feed"],"Authorized artist identity did not match"),(["build.py","--allow-previous-public-feed","--check-stories"],"Artist HTTP 401")):
            with patch.object(build,"stage"), patch.object(build,"write_snapshot"), patch.object(build,"previous_public_snapshot") as cached, patch.object(build,"snapshot",side_effect=build.BuildError(error)), patch.dict(build.os.environ,{"INSTAGRAM_ACCESS_TOKEN":"test-token","GITHUB_EVENT_NAME":"schedule"}), patch.object(build.sys,"argv",args):
                with self.assertRaises(build.BuildError): build.main()
                cached.assert_not_called()
    def test_scheduled_auth_failure_skips_publish(self):
        for error in ("Artist HTTP 401", "Artist HTTP 403", "Posts/Reels HTTP 401", "Posts/Reels HTTP 403"):
            with patch.object(build,"stage"), patch.object(build,"write_snapshot") as write, patch.object(build,"previous_public_snapshot") as cached, patch.object(build,"snapshot",side_effect=build.BuildError(error)), patch.dict(build.os.environ,{"INSTAGRAM_ACCESS_TOKEN":"test-token","GITHUB_EVENT_NAME":"schedule"}), patch.object(build.sys,"argv",["build.py"]):
                self.assertIs(build.main(), False)
                cached.assert_not_called()
                write.assert_not_called()
    def test_stage_and_preview(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=pathlib.Path(tmp);(p/"assets").mkdir();(p/"worker").mkdir();(p/"signal-build").mkdir()
            (p/"index.html").write_text(
                '    <li><a href="#bio">About</a></li>\n'
                '    <li><a href="#signal">Signal</a></li>\n'
                '  <a href="#bio" onclick="toggleMenu()">About</a>\n'
                '  <a href="#signal" onclick="toggleMenu()">Signal</a>\n'
                '<div id="release"></div>\n'
                '<section class="bio" id="bio"></section>\n'
                '<section id="gallery"></section>\n'
                '<script src="assets/signal-feed.js" defer></script>\n'+build.ENDPOINT_MARKER);(p/"assets"/"signal-feed.js").write_text("/* preview */")
            (p/"aurevoid").mkdir();(p/"aurevoid"/"index.html").write_text("<h1>Aurevoid</h1>")
            (p/"CNAME").write_text("jlunamusic.com");(p/"worker"/"server.js").write_text("not public")
            (p/"signal-build"/"build.py").write_text("not public")
            subprocess.run(["git","init","-q"],cwd=p,check=True);subprocess.run(["git","add","."],cwd=p,check=True)
            out=p/"_site";build.stage(p,out)
            staged=(out/"index.html").read_text()
            self.assertIn('data-endpoint="assets/signal-feed.json"',staged)
            self.assertEqual(staged.count('<jluna-signal-feed'),1)
            scripts=list((out/"assets").glob("signal-feed.*.js"))
            self.assertEqual(len(scripts),1)
            self.assertIn('src="assets/'+scripts[0].name+'"',staged)
            self.assertEqual((out/"assets"/"signal-feed.js").read_bytes(), scripts[0].read_bytes())
            self.assertLess(staged.index('id="release"'),staged.index('<jluna-signal-feed'))
            self.assertLess(staged.index('<jluna-signal-feed'),staged.index('<section class="bio"'))
            self.assertLess(staged.index('href="#signal"'),staged.index('href="#bio"'))
            self.assertIn('<section id="gallery"></section>',staged)
            self.assertEqual((out/"CNAME").read_text(),"jlunamusic.com")
            self.assertEqual((out/"aurevoid"/"index.html").read_text(),"<h1>Aurevoid</h1>")
            self.assertFalse((out/"worker").exists());self.assertFalse((out/"signal-build").exists())
            d={"version":1,"account":"jlunamusic","stories":[],"posts":[build.post(self.data)]}
            result=build.write_snapshot(out,d,"test-secret")
            build.preview_html(p,result,p/"_preview")
            html=(p/"_preview"/"JLuna-Signal-Feed-Live-Preview.html").read_text()
            self.assertIn("\\u003c/script\\u003e",html)
            self.assertNotIn("test-secret",html)
            with self.assertRaises(build.BuildError): build.write_snapshot(out,{"stories":[{"id":"1"}]},"test-secret")
if __name__=="__main__":unittest.main()

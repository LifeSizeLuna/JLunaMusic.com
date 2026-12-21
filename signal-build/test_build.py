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
            self.assertFalse((out/"worker").exists());self.assertFalse((out/"signal-build").exists())
            d={"version":1,"account":"jlunamusic","stories":[],"posts":[build.post(self.data)]}
            result=build.write_snapshot(out,d,"test-secret")
            build.preview_html(p,result,p/"_preview")
            html=(p/"_preview"/"JLuna-Signal-Feed-Live-Preview.html").read_text()
            self.assertIn("\\u003c/script\\u003e",html)
            self.assertNotIn("test-secret",html)
            with self.assertRaises(build.BuildError): build.write_snapshot(out,{"stories":[{"id":"1"}]},"test-secret")
if __name__=="__main__":unittest.main()

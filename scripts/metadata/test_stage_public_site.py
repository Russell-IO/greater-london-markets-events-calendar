import json
import tempfile
import unittest
from pathlib import Path
from stage_public_site import stage_site

class SiteTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.repo = self.root / "repo"
        self.repo.mkdir()
        for name in ("index.html", "favicon.png", "README.md"):
            (self.repo / name).write_text("fixture")
        for name in ("config", "css", "data", "js", "docs/architecture", "tests"):
            (self.repo / name).mkdir(parents=True)
        self.config = self.repo / "config/postcode.config.js"
        self.config.write_text("// Disabled by default\nexport const POSTCODE_RELEASE = Object.freeze({enabled:false,snapshotSha256:null});\n")
        self.dest = self.root / "site"
        self.feeds = []

    def fake_feed(self, repo, path):
        self.feeds.append(path)
        if path.parent.exists():
            path.write_text("BEGIN:VCALENDAR")

    def test_disabled_allowlist(self):
        report = stage_site(self.repo, self.dest, lambda *args: self.fail("Unexpected fetch"), self.fake_feed)
        self.assertIsNone(report["snapshotId"])
        self.assertEqual({p.name for p in self.dest.iterdir()}, {"index.html","favicon.png","config","css","data","js","calendar.ics"})
        self.assertFalse((self.dest / "data/postcodes").exists())

    def test_reject_unreviewed_assets(self):
        (self.repo / "data/postcodes").mkdir()
        with self.assertRaises(ValueError):
            stage_site(self.repo, self.dest, feed=self.fake_feed)
        self.assertFalse(self.dest.exists())

    def test_enabled_requires_matching_published_lock(self):
        digest = "a"*64
        self.config.write_text('export const POSTCODE_RELEASE = Object.freeze({enabled:true,snapshotSha256:"'+digest+'"});')
        with self.assertRaises(FileNotFoundError):
            stage_site(self.repo, self.dest)
        lock = {"schemaVersion":1,"scope":"GB","status":"approved-published",
                "archiveSha256":"b"*64,"provenanceSha256":"c"*64}
        path = self.repo / "docs/architecture/postcode-published-lock.json"
        path.write_text(json.dumps(lock))
        with self.assertRaises(ValueError):
            stage_site(self.repo, self.dest)
        lock["provenanceSha256"] = digest
        path.write_text(json.dumps(lock))
        result = stage_site(self.repo, self.dest, lambda repo, selected, dest: selected, self.fake_feed)
        self.assertEqual(result, lock)
        self.assertEqual(self.feeds, [self.dest.resolve() / "calendar.ics"])

if __name__ == "__main__":
    unittest.main()

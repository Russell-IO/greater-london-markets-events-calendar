import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from stage_public_site import stage_site

FEED = "BEGIN:VCALENDAR END:VCALENDAR"

def write_feed(repo, path):
    path.write_text(FEED)

def failing_feed(repo, path):
    path.write_text("partial")
    raise RuntimeError("generator failed")

def staging_consumer(repo, lock, destination):
    # Stands in for consume(): stages a site into the destination it is given.
    destination.mkdir()
    (destination / "index.html").write_text("fixture")
    (destination / "data").mkdir()
    (destination / "data/postcodes.json").write_text("{}")
    return {"schemaVersion": 1, "mode": "dry-run only", "snapshotId": "snapshot", "files": 2, "bytes": 9, "largestFileBytes": 7}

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

    def disabled_site_bytes(self):
        return len("fixture") * 2 + self.config.stat().st_size + len(FEED)

    def enable_postcodes(self):
        digest = "a"*64
        self.config.write_text('export const POSTCODE_RELEASE = Object.freeze({enabled:true,snapshotSha256:"'+digest+'"});')
        lock = {"schemaVersion":1,"scope":"GB","status":"approved-published",
                "archiveSha256":"b"*64,"provenanceSha256":digest}
        (self.repo / "docs/architecture/postcode-published-lock.json").write_text(json.dumps(lock))

    def test_disabled_allowlist_includes_feed(self):
        report = stage_site(self.repo, self.dest, lambda *args: self.fail("Unexpected fetch"), write_feed)
        self.assertIsNone(report["snapshotId"])
        self.assertEqual({p.name for p in self.dest.iterdir()}, {"index.html","favicon.png","config","css","data","js","calendar.ics"})
        self.assertEqual((self.dest / "calendar.ics").read_text(), FEED)
        self.assertEqual(report["files"], 4)  # index, favicon, postcode config, feed
        self.assertEqual(report["bytes"], self.disabled_site_bytes())
        self.assertFalse((self.dest / "data/postcodes").exists())

    def test_reject_unreviewed_assets(self):
        (self.repo / "data/postcodes").mkdir()
        with self.assertRaises(ValueError):
            stage_site(self.repo, self.dest, feed=write_feed)
        self.assertFalse(self.dest.exists())

    def test_enabled_requires_matching_published_lock(self):
        digest = "a"*64
        self.config.write_text('export const POSTCODE_RELEASE = Object.freeze({enabled:true,snapshotSha256:"'+digest+'"});')
        with self.assertRaises(FileNotFoundError):
            stage_site(self.repo, self.dest, staging_consumer, write_feed)
        lock = {"schemaVersion":1,"scope":"GB","status":"approved-published",
                "archiveSha256":"b"*64,"provenanceSha256":"c"*64}
        (self.repo / "docs/architecture/postcode-published-lock.json").write_text(json.dumps(lock))
        with self.assertRaises(ValueError):
            stage_site(self.repo, self.dest, staging_consumer, write_feed)
        self.assertFalse(self.dest.exists())

    def test_enabled_stages_feed_and_reports_totals_including_it(self):
        self.enable_postcodes()
        report = stage_site(self.repo, self.dest, staging_consumer, write_feed)
        self.assertEqual((self.dest / "calendar.ics").read_text(), FEED)
        self.assertTrue((self.dest / "data/postcodes.json").exists())
        self.assertEqual(report["snapshotId"], "snapshot")
        self.assertEqual(report["files"], 3)
        self.assertEqual(report["bytes"], len("fixture") + len("{}") + len(FEED))
        self.assertEqual(report["largestFileBytes"], len(FEED))

    def test_feed_failure_leaves_no_destination_in_either_mode(self):
        with self.assertRaises(RuntimeError):
            stage_site(self.repo, self.dest, feed=failing_feed)
        self.assertFalse(self.dest.exists())
        self.enable_postcodes()
        with self.assertRaises(RuntimeError):
            stage_site(self.repo, self.dest, staging_consumer, failing_feed)
        self.assertFalse(self.dest.exists())

    def test_feed_counts_towards_file_budget_in_enabled_mode(self):
        self.enable_postcodes()
        with patch("stage_public_site.MAX_SITE_FILES", 3):
            stage_site(self.repo, self.dest, staging_consumer, write_feed)
        self.dest.rename(self.root / "first")
        with patch("stage_public_site.MAX_SITE_FILES", 2), self.assertRaises(ValueError):
            stage_site(self.repo, self.dest, staging_consumer, write_feed)
        self.assertFalse(self.dest.exists())

    def test_feed_counts_towards_byte_budgets(self):
        total = self.disabled_site_bytes()
        with patch("stage_public_site.MAX_SITE_BYTES", total - 1), self.assertRaises(ValueError):
            stage_site(self.repo, self.dest, feed=write_feed)
        with patch("stage_public_site.MAX_FILE_BYTES", len(FEED) - 1), self.assertRaises(ValueError):
            stage_site(self.repo, self.dest, feed=write_feed)
        self.assertFalse(self.dest.exists())
        with patch("stage_public_site.MAX_SITE_BYTES", total):
            stage_site(self.repo, self.dest, feed=write_feed)

    def test_enabled_byte_budgets_include_feed_at_exact_and_over_limits(self):
        self.enable_postcodes()
        total = len("fixture") + len("{}") + len(FEED)
        largest = len(FEED)
        for limit, value in (("MAX_SITE_BYTES", total - 1), ("MAX_FILE_BYTES", largest - 1)):
            with self.subTest(limit=limit), patch("stage_public_site." + limit, value), self.assertRaises(ValueError):
                stage_site(self.repo, self.dest, staging_consumer, write_feed)
            self.assertFalse(self.dest.exists())
        with patch("stage_public_site.MAX_SITE_BYTES", total), patch("stage_public_site.MAX_FILE_BYTES", largest):
            report = stage_site(self.repo, self.dest, staging_consumer, write_feed)
        self.assertEqual((report["bytes"], report["largestFileBytes"]), (total, largest))
        self.assertEqual((self.dest / "calendar.ics").read_text(), FEED)

if __name__ == "__main__":
    unittest.main()

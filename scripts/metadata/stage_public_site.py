"""Stage only public assets; fetch a pinned approved release only when enabled."""
import argparse
import json
import re
import shutil
import subprocess
import tempfile
from pathlib import Path
from assemble_postcode_preview import PUBLIC_FILES, PUBLIC_DIRS, MAX_SITE_FILES, MAX_SITE_BYTES, MAX_FILE_BYTES
from consume_postcode_release import consume, release_identity

FEED_NAME = "calendar.ics"

def write_calendar_feed(repo, path):
    subprocess.run(["node", str(repo / "scripts/build-calendar-feed.mjs"), str(path)], check=True)

def measure_within_budget(site):
    sizes = [p.stat().st_size for p in site.rglob("*") if p.is_file()]
    if not sizes or len(sizes) > MAX_SITE_FILES or sum(sizes) > MAX_SITE_BYTES or max(sizes) > MAX_FILE_BYTES:
        raise ValueError("Site exceeds project budget")
    return {"files": len(sizes), "bytes": sum(sizes), "largestFileBytes": max(sizes)}

CONFIG = re.compile(r'export const POSTCODE_RELEASE = Object\.freeze\(\{enabled:(true|false),snapshotSha256:(null|"[0-9a-f]{64}")\}\);')

def stage_site(repo, destination, consumer=consume, feed=write_calendar_feed):
    repo, destination = repo.resolve(), destination.resolve()
    if destination.exists() or destination.is_relative_to(repo):
        raise ValueError("Use a fresh destination outside checkout")
    config = (repo / "config/postcode.config.js").read_text(encoding="utf-8")
    match = CONFIG.fullmatch("\n".join(line for line in config.splitlines() if line.strip() and not line.lstrip().startswith("//")))
    if not match:
        raise ValueError("Unrecognised postcode release configuration")
    enabled = match.group(1) == "true"
    selected = json.loads(match.group(2))
    if (repo / "data/postcodes").exists() or (repo / "data/postcodes").is_symlink():
        raise ValueError("Do not stage unreviewed checkout postcode assets")
    if enabled:
        lock = json.loads((repo / "docs/architecture/postcode-published-lock.json").read_text())
        release_identity(lock)
        if selected != lock["provenanceSha256"]:
            raise ValueError("Configuration and published lock differ")
    elif selected is not None:
        raise ValueError("Disabled release must not select a snapshot")
    # Both modes stage into one temporary tree, add the feed, check the whole
    # budget, then rename: a failure at any step leaves no destination.
    with tempfile.TemporaryDirectory(dir=destination.parent) as tmp:
        site = Path(tmp) / "site"
        if enabled:
            report = dict(consumer(repo, lock, site))
        else:
            copy_public_files(repo, site)
            report = {"schemaVersion": 1, "mode": "postcode disabled", "snapshotId": None}
        feed(repo, site / FEED_NAME)
        report.update(measure_within_budget(site))
        site.rename(destination)
    return report

def copy_public_files(repo, site):
    site.mkdir()
    for name in (*PUBLIC_FILES, *PUBLIC_DIRS):
        source = repo / name
        if source.is_symlink() or any(p.is_symlink() for p in source.rglob("*")):
            raise ValueError("Unsafe site input: " + name)
        if name in PUBLIC_FILES:
            shutil.copy2(source, site / name)
        else:
            shutil.copytree(source, site / name)

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", type=Path, required=True)
    parser.add_argument("--destination", type=Path, required=True)
    args = parser.parse_args()
    print(json.dumps(stage_site(args.repo, args.destination), sort_keys=True))

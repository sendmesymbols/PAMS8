"""Add the rain-day grid to an EXISTING bundle without rebuilding it (the live MS/Data/terrain-bundle).

package.py does this for a full build (copies work/rain/, writes grotbc.rain). This does the same in place:

    1. copies work/rain/rain.json + rain.bin to <bundle>/rain/
    2. inserts `grotbc.rain` after `grotbc.visibility` (else after `grotbc.climate`) and refreshes the `gsod` entry of
       manifest.sources from sources.lock (its name now says precipitation); the manifest keeps its formatting
       (indent 1, UTF-8, the line ending it has, no trailing newline)
    3. refreshes the GSOD block and the sharing note of LICENSES.txt (rain/ joins visibility/ under GSOD's limits)

The manifest is backed up first; a re-run replaces the entries instead of adding a second set. After writing, the
script proves that removing the entries it owns from the new manifest and the old one gives the same manifest.

    python scripts/add_rain_to_bundle.py --bundle ../../MS/Data/terrain-bundle --backup work/backup/manifest_20261202.json
"""
from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path

from add_visibility_to_bundle import read_text, refresh_sharing_note
from common import load_json, load_yaml, setup_logging, source_ref
from package import PRODUCT_SOURCES, sources_block

log = setup_logging("add_rain")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--bundle", type=Path, default=Path("../../MS/Data/terrain-bundle"))
    ap.add_argument("--rain", type=Path, default=Path("work/rain"))
    ap.add_argument("--lock", type=Path, default=Path("sources.lock"))
    ap.add_argument("--checksums", type=Path, default=Path("work/raw/checksums.json"))
    ap.add_argument("--backup", type=Path, default=None, help="copy of the old manifest.json (skipped when it exists)")
    args = ap.parse_args()

    mpath = args.bundle / "manifest.json"
    old_text, nl = read_text(mpath)
    old = json.loads(old_text)
    if args.backup and not args.backup.exists():
        args.backup.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(mpath, args.backup)
        log.info("backup: %s", args.backup)

    # 1. the grid
    dest = args.bundle / "rain"
    dest.mkdir(exist_ok=True)
    for name in ("rain.json", "rain.bin"):
        shutil.copyfile(args.rain / name, dest / name)

    # 2. the manifest
    lock = load_yaml(args.lock)
    checks = load_json(args.checksums) if args.checksums.exists() else {}
    gsod = next(s for s in sources_block(lock, checks) if s["id"] == "gsod")
    new = json.loads(old_text)
    at = next((i for i, s in enumerate(new["sources"]) if s["id"] == "gsod"), None)
    if at is None:
        log.error("manifest.sources has no gsod entry: run add_visibility_to_bundle.py first")
        return 1
    new["sources"][at] = gsod
    after = "visibility" if "visibility" in new["grotbc"] else "climate"
    g = {}
    for k, v in new["grotbc"].items():
        if k == "rain":
            continue
        g[k] = v
        if k == after:
            g["rain"] = {"index": "rain/rain.json", "data": "rain/rain.bin", "sources": PRODUCT_SOURCES["rain"]}
    if "rain" not in g:
        log.error("grotbc.%s not found: nothing to insert after", after)
        return 1
    new["grotbc"] = g
    out = json.dumps(new, indent=1, ensure_ascii=False, allow_nan=False).replace("\n", nl)
    mpath.write_bytes(out.encode("utf-8"))

    def bare(m: dict) -> dict:
        m = json.loads(json.dumps(m))
        m["sources"] = [s for s in m["sources"] if s["id"] != "gsod"]
        m["grotbc"].pop("rain", None)
        return m
    if bare(json.loads(mpath.read_bytes().decode("utf-8"))) != bare(old):
        log.error("the manifest differs from the old one beyond the added entries; backup at %s", args.backup)
        return 1
    log.info("manifest: + grotbc.rain after grotbc.%s, sources[gsod] refreshed; nothing else changed", after)

    # 3. LICENSES.txt: the GSOD block (its name) and the sharing note
    lpath = args.bundle / "LICENSES.txt"
    if lpath.exists():
        text, lnl = read_text(lpath)
        s = next(s for s in lock["sources"] if s["id"] == "gsod")
        ref = source_ref(lock, "gsod")
        block = [f"{s['name']}  [{s.get('version', '')}]",
                 f"  data date   : {s.get('dataDate', '')}",
                 f"  released    : {s.get('released', '')}",
                 f"  licence     : {s['licence']}",
                 f"  attribution : {s.get('attribution', '')}",
                 f"  source      : {s.get('landing', '')}"] + [f"  location    : {u}" for u in ref["location"]]
        block += ([f"  *** RESTRICTED USE: {s['restriction']} ***"] if s.get("restriction") else [])
        head = "NOAA NCEI Global Summary of the Day (GSOD)"
        i = text.find(head)
        if i < 0:
            log.warning("LICENSES.txt: no GSOD block (run add_visibility_to_bundle.py first); left as it is")
        else:
            j = text.find("\n\n", i)
            text = text[:i] + "\n".join(block) + (text[j:] if j >= 0 else "\n")
        text = refresh_sharing_note(text)
        lpath.write_bytes(text.replace("\n", lnl).encode("utf-8"))
        log.info("LICENSES.txt: GSOD block and sharing note refreshed")
    return 0


if __name__ == "__main__":
    sys.exit(main())

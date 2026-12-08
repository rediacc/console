#!/usr/bin/env python3
"""Regenerate .ci/config/bao-secret-map.json and say what moved.

    scripts/ops/bao-map-refresh.py [--dry-run]

THE MAP IS GENERATED, NOT LISTED. `rediacc_ci.quality.bao_map` derives it from the two committed Bitwarden records (`.ci/config/bws-secret-map.json` for the names, `.ci/config/bws-pr-path.json` for each name's class), so there is no store to list and no token to read: unlike `bws-map-refresh.py`, this script contacts nothing and prints no value. It is the one verb that runs the generator (`bao_map.generate` and `bao_map.render`, the same functions `bao_map --write` and the `check:ci-bao-map` gate use), compares the result with the committed map and prints the delta: `added`, `removed` and `moved` (same name, other path) counts, with the NAMES (never a value; the map holds none) when there are at most 20 of them.

REFUSALS. A generated map under `bao_map.MIN_MAP_ENTRIES` names is a vacuous map and is never written; a record that cannot be read is a refusal naming the file.

`--dry-run` prints the delta and exits 1 when the committed map is stale, 0 when it is current, writing nothing. Without it the map is written and the exit code is 0.

Seam (tests only): BAO_MAP_ROOT, read by `bao_map`.
"""

from __future__ import annotations

import importlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / ".ci"))
bao_map = importlib.import_module("rediacc_ci.quality.bao_map")

TAG = "bao-map-refresh: "
SHOW_LIMIT = 20


def delta(old: dict, new: dict) -> dict[str, list[str]]:
    added = sorted(set(new) - set(old))
    removed = sorted(set(old) - set(new))
    moved = sorted(n for n in set(old) & set(new) if old[n] != new[n])
    return {"added": added, "removed": removed, "moved": moved}


def describe(change: dict[str, list[str]]) -> list[str]:
    lines = []
    for kind, names in change.items():
        if not names:
            continue
        shown = " " + " ".join(names) if len(names) <= SHOW_LIMIT else ""
        lines.append("%s: %d%s" % (kind, len(names), shown))
    return lines


def run(root: Path, *, dry_run: bool) -> int:
    try:
        bws_map = bao_map._load(bao_map.BWS_MAP_REL, root)
        pr_path = bao_map._load(bao_map.PR_PATH_REL, root)
    except (OSError, ValueError, TypeError) as exc:
        print(TAG + "cannot read the records the map derives from: %s" % exc, file=sys.stderr)
        return 1
    doc = bao_map.generate(bws_map, pr_path)
    if len(doc["secrets"]) < bao_map.MIN_MAP_ENTRIES:
        print(
            TAG
            + "refusing a vacuous map: %d names, fewer than %d"
            % (len(doc["secrets"]), bao_map.MIN_MAP_ENTRIES),
            file=sys.stderr,
        )
        return 1
    target = root / bao_map.MAP_REL
    try:
        old = json.loads(target.read_text(encoding="utf-8")).get("secrets") or {}
    except (OSError, ValueError, AttributeError):
        old = {}
    text = bao_map.render(doc)
    stale = not target.is_file() or target.read_text(encoding="utf-8") != text
    change = delta(old if isinstance(old, dict) else {}, doc["secrets"])
    for line in describe(change):
        print(line)
    if not stale:
        print("current: %s (%d names)" % (bao_map.MAP_REL, len(doc["secrets"])))
        return 0
    if dry_run:
        print("stale: %s would change" % bao_map.MAP_REL)
        return 1
    target.write_text(text, encoding="utf-8")
    print("wrote %s (%d names)" % (bao_map.MAP_REL, len(doc["secrets"])))
    return 0


def main(argv: list[str]) -> int:
    if any(a != "--dry-run" for a in argv):
        print(TAG + "usage: bao-map-refresh.py [--dry-run]", file=sys.stderr)
        return 2
    return run(bao_map.ROOT, dry_run="--dry-run" in argv)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

#!/usr/bin/env python3
"""Regenerate .ci/config/bao-secret-map.json and say what moved.

    scripts/ops/bao-map-refresh.py [--dry-run]

THE MAP IS GENERATED, NOT LISTED. `rediacc_ci.quality.bao_map` derives it from committed files only: the Bitwarden names (`.ci/config/bws-secret-map.json`), each name's pr-path class (`.ci/config/bws-pr-path.json`), the `bws-secrets`/`bao-secrets` steps of every workflow and action file with their jobs' environments, the consumer profiles of `.ci/config/secret-supply.json`, and the hand-edited `classes` lists of the committed map itself. So there is no store to list and no token to read: unlike `bws-map-refresh.py`, this script contacts nothing and prints no value. It runs the same generator as `bao_map --write` and the `check:ci-bao-map` gate (`bao_map.generate`, `bao_map.render`, `bao_map.write_all`), compares the result with the committed map and its rendered policies under `.ci/config/bao-policies/`, and prints the delta: `added`, `removed` and `moved` (same name, other path) counts, with the NAMES (never a value; the map holds none) when there are at most 20 of them, plus the pending-decision count.

REFUSALS. A generated map under `bao_map.MIN_MAP_ENTRIES` names is a vacuous map and is never written; a record that cannot be read is a refusal naming the file.

`--dry-run` prints the delta and exits 1 when the committed map or any policy file is stale, 0 when both are current, writing nothing. Without it the map and the policy files are written and the exit code is 0.

Seam (tests only): BAO_MAP_ROOT, read by `bao_map`.
"""

from __future__ import annotations

import importlib
import importlib.util
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
_SPEC = importlib.util.spec_from_file_location(
    "_rediacc_paths", ROOT / ".ci" / "rediacc_ci" / "paths.py"
)
if _SPEC is None or _SPEC.loader is None:
    raise ImportError("cannot load the bootstrap module")
_PATHS = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(_PATHS)
_PATHS.on_sys_path(ROOT / ".ci")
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
        consumers = bao_map._load(bao_map.SUPPLY_REL, root)["consumers"]
        requests = bao_map.collect_requests(root)
    except (OSError, ValueError, TypeError, KeyError) as exc:
        print(TAG + "cannot read the records the map derives from: %s" % exc, file=sys.stderr)
        return 1
    doc = bao_map.generate(bws_map, pr_path, requests, consumers, bao_map.committed_classes(root))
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
    stale = (
        not target.is_file()
        or target.read_text(encoding="utf-8") != text
        or bao_map.committed_policy_files(root) != bao_map.render_policy_files(doc)
    )
    change = delta(old if isinstance(old, dict) else {}, doc["secrets"])
    for line in describe(change):
        print(line)
    shape = "%d names, %d pending decision" % (len(doc["secrets"]), len(doc["pending"]))
    if not stale:
        print("current: %s and %s (%s)" % (bao_map.MAP_REL, bao_map.POLICY_DIR_REL, shape))
        return 0
    if dry_run:
        print("stale: %s or %s would change" % (bao_map.MAP_REL, bao_map.POLICY_DIR_REL))
        return 1
    n = bao_map.write_all(doc, root)
    print(
        "wrote %s (%s) and %d file(s) under %s"
        % (bao_map.MAP_REL, shape, n, bao_map.POLICY_DIR_REL)
    )
    return 0


def main(argv: list[str]) -> int:
    if any(a != "--dry-run" for a in argv):
        print(TAG + "usage: bao-map-refresh.py [--dry-run]", file=sys.stderr)
        return 2
    return run(bao_map.ROOT, dry_run="--dry-run" in argv)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

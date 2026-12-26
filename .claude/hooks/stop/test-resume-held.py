#!/usr/bin/env python3
"""wl_checks.held_leases keeps a held lease out of the resume-the-author routing.

2026-12-15: lease d778be9d-1729 was held `--until lease:d778be9d-1731` (its only red was the hashes that lease repairs), and the Stop hook still ordered a SendMessage to its author on every stop, because only a `--never` hold was skipped. Any readable hold now parks the lease; a broken hold still routes it (the control).

Runs as `python3 .claude/hooks/stop/test-resume-held.py`; exit 0 when every check holds.
"""

from __future__ import annotations

import importlib
import json
import pathlib
import sys
import tempfile

# Run as a script, so its own directory (the Stop hook directory) is sys.path[0] and the wl_* modules import by name.
C = importlib.import_module("wl_checks")
W = importlib.import_module("wl_worktrees")

FAILS: list[str] = []


def check(name: str, ok: bool) -> None:
    print(("PASS  " if ok else "FAIL  ") + name)
    if not ok:
        FAILS.append(name)


def main() -> int:
    with tempfile.TemporaryDirectory() as tmp:
        common = pathlib.Path(tmp)
        records = common / W.RECORD_DIR
        records.mkdir(parents=True)
        rows = {
            "cafe0000-1": {
                "reason": "waits on the hashes repair",
                "session": "cafe0000",
                "until": "lease:cafe0000-2",
            },
            "cafe0000-3": {"reason": "superseded", "session": "cafe0000", "never": True},
            "cafe0000-4": {"reason": "behind an item", "session": "cafe0000", "item": "abcd1234"},
            "cafe0000-5": {"session": "cafe0000", "until": "lease:cafe0000-2"},
        }
        for lease_id, row in rows.items():
            (records / ("%s%s" % (lease_id, W.HOLD_SUFFIX))).write_text(
                json.dumps(row), encoding="utf-8"
            )
        (records / ("cafe0000-6%s" % W.HOLD_SUFFIX)).write_text("{not json", encoding="utf-8")
        held = C.held_leases(W.read_holds(common))
    check("an --until hold parks the lease", "cafe0000-1" in held)
    check("a --never hold parks the lease", "cafe0000-3" in held)
    check("an item hold parks the lease", "cafe0000-4" in held)
    check("a hold with no reason is broken and stays routed", "cafe0000-5" not in held)
    check("an unreadable hold stays routed", "cafe0000-6" not in held)
    check("a lease with no hold stays routed", "cafe0000-7" not in held)
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())

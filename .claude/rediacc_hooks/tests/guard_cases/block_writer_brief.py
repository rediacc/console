"""The test tables of `block_writer_brief`, kept out of the guard so a hook call imports no test data; the guard forwards each name here through `guards.tables`."""

import json
import pathlib

from rediacc_hooks import hookio
from rediacc_hooks.tests.fixtures.guards.loader import load_table

# ---- the differential's world: a project root with a lease snapshot, two leases and the shared-generated list ------
WORLD = hookio.golden_world("rediacc-guard-writerbriefcheck-world")

# Stamped far ahead of any clock, so the snapshot reads as fresh however long after the build a case runs (the guard reads a future stamp as fresh).
FRESH_AT = 4102444800.0

SNAPSHOT = {
    "version": 1,
    "written_at": FRESH_AT,
    "leases": {
        "fx-writing": {
            "owner": "cafe0000",
            "status": "writing",
            "why": "agent a1 has no finished mark",
            "changed": ["a/w.py", "agent/plans/QUEUE.md"],
            "dirty": [],
            "hold": None,
        },
        "fx-finished": {
            "owner": "cafe0000",
            "status": "finished",
            "why": "the harness's finished mark",
            "changed": ["b/f.py"],
            "dirty": [],
            "hold": None,
        },
    },
}

SHARED = {"version": 1, "paths": ["agent/plans/QUEUE.md", "**/.translation-hashes.json"]}


def _world(_unused):
    """WORLD/tree: a `.git` directory holding a record store, the snapshot under `.ci/cache`, and `.claude/config/shared-generated.json`."""
    tree = pathlib.Path(WORLD) / "tree"
    (tree / ".git" / "rediacc-worktrees").mkdir(parents=True, exist_ok=True)
    (tree / ".ci" / "cache").mkdir(parents=True, exist_ok=True)
    (tree / ".claude" / "config").mkdir(parents=True, exist_ok=True)
    hookio.write_world_file(
        tree / ".ci" / "cache" / "leases-snapshot.json", json.dumps(SNAPSHOT, sort_keys=True)
    )
    hookio.write_world_file(
        tree / ".claude" / "config" / "shared-generated.json", json.dumps(SHARED, sort_keys=True)
    )
    return WORLD


FIXTURES = {"writerbriefcheck-world": _world}

# CLAUDE_PROJECT_DIR is read by wl_core's root resolution, never by this guard.
ENVS: list[tuple[str, dict[str, str], dict[str, str]]] = [
    ("writerbriefcheck", {"CLAUDE_PROJECT_DIR": "{FIXTURE:writerbriefcheck-world}/tree"}, {})
]

EDGE_CASES = load_table("block_writer_brief", "EDGE_CASES")

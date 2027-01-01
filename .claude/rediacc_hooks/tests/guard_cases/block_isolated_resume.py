"""The test tables of `block_isolated_resume`, kept out of the guard so a hook call imports no test data; the guard forwards each name here through `guards.tables`."""

import json
import pathlib

from rediacc_hooks import hookio

WORLD = hookio.golden_world("rediacc-guard-isolatedresume-world")

ISO, PLAIN = "aiso0000000000001", "aplain00000000002"

# The rows `wl_spawntrack.isolation_record` writes for one isolated and one plain spawn.
ROWS = [
    {
        "agent": ISO,
        "name": "iso-writer",
        "isolated": True,
        "tree": ".claude/worktrees/agent-%s" % ISO,
        "at": "2026-12-16T00:00:00Z",
    },
    {
        "agent": PLAIN,
        "name": "plain-writer",
        "isolated": False,
        "tree": "",
        "at": "2026-12-16T00:00:00Z",
    },
]


def _world(_unused):
    """WORLD/tree: a `.git` directory, so the tree is its own root, and the isolation record under `.ci/cache`."""
    tree = pathlib.Path(WORLD) / "tree"
    (tree / ".git").mkdir(parents=True, exist_ok=True)
    (tree / ".ci" / "cache").mkdir(parents=True, exist_ok=True)
    hookio.write_world_file(
        tree / ".ci" / "cache" / "isolated-agents.jsonl",
        "".join(json.dumps(r, sort_keys=True) + "\n" for r in ROWS),
    )
    return WORLD


FIXTURES = {"isolatedresume-world": _world}

# CLAUDE_PROJECT_DIR is read by wl_core's root resolution, never by this guard.
ENVS: list[tuple[str, dict[str, str], dict[str, str]]] = [
    ("isolatedresume", {"CLAUDE_PROJECT_DIR": "{FIXTURE:isolatedresume-world}/tree"}, {})
]


def _send(to, message):
    return {"tool_name": "SendMessage", "tool_input": {"to": to, "message": message}}


EDGE_CASES = [
    ("isolated agent sent into a lease", _send(ISO, "Works-In-Lease: d778be9d-1688")),
    (
        "isolated agent sent into another tree",
        _send(ISO, "Continue in .claude/worktrees/d778be9d-1688."),
    ),
    ("isolated agent asked for a new lease", _send(ISO, "Cut a new lease for it.")),
    (
        "isolated agent on its own tree",
        _send(ISO, "Fix it in .claude/worktrees/agent-%s." % ISO),
    ),
    ("plain agent sent into a lease", _send(PLAIN, "Works-In-Lease: d778be9d-1688")),
    ("unknown agent", _send("a-stranger", "Works-In-Lease: d778be9d-1688")),
]

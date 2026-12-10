"""No registered gate reads a live pull-request body (operator ruling R1, ASKED:2026-12-09T09:41Z, agent/plans/PLAN-local-load-github-feed.md box LG1).

A PR is a CI/CD vehicle and an empty body is allowed, so a gate whose verdict moves with the body flips with the tree byte-identical. This test reads every registered gate's leaf files from `scripts/ci-runner/gates.lock.json` and fails while any of them holds a body read. The gate and leaf counts are asserted large: a lock that resolves to nothing would pass this vacuously.

Hooks under `.claude/` are not gates and are out of scope here (LG1q).
"""

import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parents[4]

# A body read: the event payload's body, `gh pr view` asked for the body, the API's `.body` field, or the retired readers' names.
BODY_READS = re.compile(
    r"pull_request\.body|pr_event_body|pr_body_for|\bpr_body\b"
    r"|gh pr view[^\n]*body|--json[ =]body|\.body // "
)

# Code suffixes the scan reads. A leaf file of any suffix in neither tuple fails `test_every_leaf_suffix_is_classified`, so a new suffix is a decision and never a silent skip.
CODE_SUFFIXES = (
    ".py",
    ".ts",
    ".tsx",
    ".mts",
    ".cts",
    ".js",
    ".jsx",
    ".cjs",
    ".mjs",
    ".sh",
    ".bash",
    ".yml",
    ".yaml",
    ".ps1",
)
# Suffixes that hold data or prose, no runnable read.
NON_CODE_SUFFIXES = (".json", ".md", ".txt")


def body_readers(root):
    """(gates seen, leaves read, [(gate id, leaf, matched text)])."""
    lock = json.loads((root / "scripts/ci-runner/gates.lock.json").read_text(encoding="utf-8"))
    gates, leaves, found = 0, 0, []
    for gate in lock:
        gates += 1
        for leaf in gate.get("leaves") or []:
            path = root / leaf
            if not path.is_file() or path.suffix not in CODE_SUFFIXES:
                continue
            leaves += 1
            match = BODY_READS.search(path.read_text(encoding="utf-8", errors="replace"))
            if match:
                found.append((gate["id"], leaf, match.group(0)))
    return gates, leaves, found


def test_no_registered_gate_reads_a_pr_body():
    gates, leaves, found = body_readers(ROOT)
    assert gates > 100, "the lock resolves to %d gates: the scan is blind" % gates
    assert leaves > 100, "the lock resolves to %d leaves: the scan is blind" % leaves
    assert not found, "gates reading a PR body (R1 retires them): %r" % found


def test_every_leaf_suffix_is_classified():
    lock = json.loads((ROOT / "scripts/ci-runner/gates.lock.json").read_text(encoding="utf-8"))
    suffixes = {
        pathlib.Path(leaf).suffix
        for gate in lock
        for leaf in gate.get("leaves") or []
        if (ROOT / leaf).is_file()
    }
    assert len(suffixes) >= 3, "only %d leaf suffixes seen: the classification scan is blind" % len(
        suffixes
    )
    unknown = sorted(suffixes - set(CODE_SUFFIXES + NON_CODE_SUFFIXES))
    assert not unknown, "leaf suffixes the body scan neither reads nor excludes: %r" % unknown


def test_the_scan_fires_on_a_planted_body_read(tmp_path):
    """CONTROL: a one-gate lock whose leaf reads the body is named, and a clean leaf is not."""
    (tmp_path / "scripts/ci-runner").mkdir(parents=True)
    (tmp_path / "bad.py").write_text("x = 'gh pr view 7 --json body'\n", encoding="utf-8")
    (tmp_path / "good.py").write_text("print('no body here')\n", encoding="utf-8")
    (tmp_path / "bad.js").write_text("const b = event.pull_request.body;\n", encoding="utf-8")
    lock = [
        {"id": "check:ci-bad", "leaves": ["bad.py"]},
        {"id": "check:ci-good", "leaves": ["good.py"]},
        {"id": "check:ci-bad-js", "leaves": ["bad.js"]},
    ]
    (tmp_path / "scripts/ci-runner/gates.lock.json").write_text(json.dumps(lock), encoding="utf-8")
    gates, leaves, found = body_readers(tmp_path)
    assert (gates, leaves) == (3, 3)
    assert [f[0] for f in found] == ["check:ci-bad", "check:ci-bad-js"]

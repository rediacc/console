"""wl_previewsmoke: whether an open PR's head carries a green preview smoke (agent/plans/PLAN-preprod-simulation.md D-merge, box M1).

A PR merges only when its head commit has a `Smoke Test Preview` job that concluded `success`, or a receipt from the landing tree's local run (`rediacc_ci.ops.preview_smoke_local`). `skipped` and `cancelled` never admit: CI Complete treats a skipped smoke as passing, so a green CI Complete says nothing about the preview.

THE JOB READ. `gh pr view --json statusCheckRollup` is the same latest-check-run-per-context rollup `ci-trace.py` reads, so a watchdog rerun replaces a failed attempt and a run of an older head is absent. A head with no `Smoke Test Preview` entry reads `absent`.

THE RECEIPT. `.ci/cache/preview-smoke/<head sha>.json` in the tree that holds the PR head carries `head_sha` and `tree` (the head commit's tree hash). A receipt admits only when both match the head being merged, so a receipt for another sha, or one whose recorded tree differs from the head's, never admits.

Three consumers share this module: `block_admin_merge` (the merge refusal), the Stop hook (`text`, the landing tree's block under effort key `preview-smoke`) and `preview_smoke_local` (which writes the receipt through `write_receipt`).

Never raises into the Stop hook: an unreadable answer is silence there, and a refusal in the guard (which fails closed on its own).
"""

from __future__ import annotations

import json
import pathlib
import subprocess

import wl_effort
import wl_gh

KEY = "preview-smoke"
JOB_NAME = "Smoke Test Preview"
RECEIPT_DIR = ".ci/cache/preview-smoke"
SHA_LEN = 40

V_PREVIEW_SMOKE = (
    "PREVIEW SMOKE: PR #%s (head %s) has no green Smoke Test Preview (job: %s) and no local receipt.\n"
    "  The merge guard refuses `gh pr merge` on it. Wait for the job, or run from the landing tree:\n"
    "  PYTHONPATH=.ci python3 -m rediacc_ci.ops.preview_smoke_local\n"
    "  (agent/plans/PLAN-preprod-simulation.md D-merge)."
)


def job_state(rollup) -> str:
    """The conclusion of the `Smoke Test Preview` job in a `statusCheckRollup` list, lower-cased: `success`, `failure`, `skipped`, `cancelled`, `pending` (no conclusion yet), or `absent` (no such entry or an unreadable rollup)."""
    if not isinstance(rollup, list):
        return "absent"
    found = [n for n in rollup if isinstance(n, dict) and n.get("name") == JOB_NAME]
    if not found:
        return "absent"
    value = found[0].get("conclusion")
    if not isinstance(value, str) or not value:
        return "pending"
    return value.lower()


def receipt_path(root, sha) -> pathlib.Path:
    return pathlib.Path(root) / RECEIPT_DIR / ("%s.json" % sha)


def tree_hash(root, sha) -> str:
    """The tree hash of commit `sha` in the checkout `root`, "" when git cannot resolve it."""
    try:
        proc = subprocess.run(
            ["git", "-C", str(root), "rev-parse", "--verify", "-q", "%s^{tree}" % sha],
            capture_output=True,
            text=True,
            timeout=20,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return ""
    return proc.stdout.strip() if proc.returncode == 0 else ""


def write_receipt(root, sha, at="") -> pathlib.Path:
    """Write the receipt for head `sha`, keyed on the sha and its tree hash. The tree hash is required: a receipt is never written for a commit git cannot resolve."""
    tree = tree_hash(root, sha)
    if not tree:
        raise ValueError("cannot resolve the tree of %s in %s" % (sha, root))
    path = receipt_path(root, sha)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps({"head_sha": sha, "tree": tree, "at": at}, sort_keys=True) + "\n",
        encoding="utf-8",
    )
    return path


def receipt_ok(root, sha) -> bool:
    """True when a receipt for exactly `sha` exists in `root` and its recorded tree is the head's tree."""
    if not isinstance(sha, str) or len(sha) != SHA_LEN:
        return False
    try:
        doc = json.loads(receipt_path(root, sha).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return False
    if not isinstance(doc, dict) or doc.get("head_sha") != sha:
        return False
    tree = doc.get("tree")
    return isinstance(tree, str) and tree != "" and tree == tree_hash(root, sha)


def refusal(rollup, root, sha) -> str:
    """ "" when the head is admitted (a `success` job or a matching receipt), else the reason."""
    state = job_state(rollup)
    if state == "success":
        return ""
    if receipt_ok(root, sha):
        return ""
    return "the Smoke Test Preview job is %s and no matching local receipt exists at %s" % (
        state,
        "%s/%s.json" % (RECEIPT_DIR, sha or "<head sha>"),
    )


def open_heads(root, run=None):
    """([(number, head sha, rollup), ...], error) of the open console PRs, read with one `gh pr list`."""
    data, err = wl_gh.call(
        [
            "pr",
            "list",
            "--state",
            "open",
            "--json",
            "number,headRefOid,statusCheckRollup,isDraft",
        ],
        cwd=root,
        run=run,
    )
    if data is None:
        return None, err
    if not isinstance(data, list):
        return None, "gh pr list did not answer a list"
    return [
        (r.get("number"), r.get("headRefOid") or "", r.get("statusCheckRollup"))
        for r in data
        if isinstance(r, dict) and not r.get("isDraft")
    ], ""


def text(root, run=None):
    """The block text for the landing tree, or None when every open ready PR head is admitted or nothing could be read."""
    heads, _err = open_heads(root, run)
    if heads is None:
        return None
    lines = []
    for number, sha, rollup in heads:
        why = refusal(rollup, root, sha)
        if why:
            lines.append(V_PREVIEW_SMOKE % (number, (sha or "?")[:8], job_state(rollup)))
    return "\n".join(lines) if lines else None


def verdict(root, level, table=None, run=None):
    """(`block`|`advise`|`off`, text), or (None, None) when no open head lacks the smoke. Never raises."""
    try:
        t = text(root, run)
    except Exception:  # a report must never wedge a stop
        return None, None
    if t is None:
        return None, None
    return wl_effort.verdict(KEY, level, table), t

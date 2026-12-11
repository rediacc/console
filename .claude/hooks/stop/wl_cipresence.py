"""wl_cipresence: an open PR head with no Console CI run reaches an agent session (agent/plans/PLAN-preprod-simulation.md D-presence, box M2).

WHY. From 2026-11-01 to 2026-11-28 GitHub did not trigger Console CI on pushes and nothing saw it: a check inside CI cannot see a run that never started. `rediacc_ci.ops.ci_run_presence` reads it from this machine, and `ops_health refresh` runs it as source `local-ci-presence` every `local_ttl_minutes.ci_presence` (.ci/config/ops-health.json).

WHAT IT READS. The `ci-presence` entry of `.ci/cache/ops-health/state.json`, through wl_opshealth.read_state; it makes no `gh` call of its own, and wl_opshealth's assess (which runs first in the same stop) spawns the refresher when the entry is due. Only `red` reports: an `unknown` entry and an unparseable cache are wl_opshealth's `ops-health-unreadable` advisory, and wl_opshealth.red_rows leaves this entry to this key (OWN_KEY_CHECKS), so one red is reported once.

OWNERSHIP is wl_opshealth's: an open item whose text opens with `ci-presence` (behind an optional `(<hex prefix>)` tag) belongs to its owner; with none, wl_schedred.claim picks ONE session, keyed on the red heads, which is blocked (effort key `ci-presence`), and every other session gets the `ops-health-peer` advisory.
"""

import hashlib
import re

import wl_opshealth

KEY = "ci-presence"
CLAIM = "cipresence"
TRACK_RE = re.compile(r"^\s*(?:\([0-9a-f]{4,12}\)\s*)?ci-presence(?![\w-]|\.\w)", re.IGNORECASE)
_DETAIL_LINES = 12

V_CI_PRESENCE = (
    "CI PRESENCE RED, UNTRACKED, and this session holds its claim (ops-health cache, read %(at)s): "
    "an open PR head has no Console CI run 30 minutes after its push, and nothing inside CI can see "
    "a run that never started.\n"
    "%(rows)s\n"
    "A new push to the PR branch is the retrigger (`pull_request: [opened, synchronize]` in "
    ".github/workflows/ci.yml; `workflow_dispatch` is guarded to main). A push that still starts no "
    "run means GitHub is not delivering the event. Track it, retrigger, then re-check:\n"
    "    .claude/hooks/stop/worklist.py --add %(me)s '%(add)s'\n"
    "    PYTHONPATH=.ci python3 -m rediacc_ci.ops.ci_run_presence"
)
N_CI_PRESENCE_PEER = "ci-presence: session %(owner)s holds the red (%(subjects)s)."


def red_heads(entry):
    """The detail lines naming a head with no run, from a red `ci-presence` cache entry; [] for anything else."""
    if not isinstance(entry, dict) or entry.get("state") != "red":
        return []
    lines = [ln.strip() for ln in str(entry.get("detail") or "").splitlines()]
    heads = [ln for ln in lines if ln.startswith("PR ")]
    # A red whose detail names no head is still a red: report its first line rather than nothing.
    return heads or [ln for ln in lines if ln][:1] or ["ci_run_presence: RED (no detail)"]


def assess(root, worklist, items, session_id):
    """{block, peer} for this stop. Never raises for a bad or missing cache."""
    out = {"block": "", "peer": ""}
    doc, error = wl_opshealth.read_state(root)
    if error or not doc:
        return out
    entry = (doc.get("checks") or {}).get(KEY)
    heads = red_heads(entry)
    if not heads:
        return out
    sig = hashlib.sha256("\n".join(sorted(heads)).encode("utf-8")).hexdigest()[:16]
    who, owner = wl_opshealth._owner(worklist, items, session_id, CLAIM, sig, track_re=TRACK_RE)
    if who == wl_opshealth.CLAIMED:
        out["block"] = V_CI_PRESENCE % {
            "at": (entry or {}).get("at") or doc.get("updated_at") or "?",
            "rows": "\n".join("  " + h for h in heads[:_DETAIL_LINES]),
            "me": (session_id or "")[:8] or "<me>",
            "add": "ci-presence: %s" % "; ".join(heads)[:200],
        }
    elif who == wl_opshealth.PEER:
        out["peer"] = N_CI_PRESENCE_PEER % {"owner": owner, "subjects": "; ".join(heads)[:200]}
    return out

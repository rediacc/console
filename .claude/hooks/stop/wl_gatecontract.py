"""wl_gatecontract: the Stop hook's gate-contract duty (agent/plans/PLAN-ciquick-gate-contract.md C3).

check:ci-gate-contract (C1) holds every gate to inputs, a reuse kind and a budget, against the shrink-only `.ci/policy/gate-contract-baseline.json`; block_gate_contract_edit (C2) refuses a new gate without its contract at edit time. This duty is the third point: a baseline that GREW since the merge base (an id in `wholeTree` or `overBudget` the base did not hold, which only a hand edit can produce, since `--write-baseline` refuses to add) becomes owed work naming each gate and the C1 fix line, so a session that slipped one past the other two cannot stop without facing it.

The effort row is `gate-contract` in .claude/config/effort.json (block at smart, advise at low, the shape `phantom-gate` uses); `verdict` reads it through wl_effort, so the level decides whether the text holds the stop or rides the advisory queue.

It reads two blobs through git (the baseline at the merge base and at HEAD's working copy) and nothing else. A missing merge base, a base that predates the baseline file, or an unreadable file is silence: "not measured" never becomes a refusal to stop.
"""

from __future__ import annotations

import json
import pathlib
import subprocess

import wl_effort

KEY = "gate-contract"
_BASELINE_REL: list[str] = []


def baseline_rel():
    """`.ci/policy/gate-contract-baseline.json` through rediacc_ci.policy_paths (check:ci-policy-inventory), resolved on first use and cached; lazy for the reason wl_reggate.legacy_rel gives."""
    if not _BASELINE_REL:
        from rediacc_ci.policy_paths import policy_rel

        _BASELINE_REL.append(policy_rel("gate-contract-baseline.json"))
    return _BASELINE_REL[0]


BASE_REFS = ("origin/main", "main")
SECTIONS = ("wholeTree", "overBudget")
MAX_LISTED = 8

V_GATE_CONTRACT = (
    "GATE CONTRACT: %s grew since the merge base %s:\n%s\n"
    "  The baseline only shrinks (agent/plans/PLAN-ciquick-gate-contract.md). Give each gate its contract and drain the row:\n"
    "    npx tsx scripts/ci-runner/path-trace.ts --gate <id> --write   (inputs; a slow gate also needs budgetS)\n"
    "    npx tsx scripts/gates/check-gate-contract.ts --write-baseline\n"
    "  then npm run check:ci-gate-contract."
)


def _git(root, *args):
    try:
        done = subprocess.run(
            ["git", "-C", str(root), *args], capture_output=True, text=True, timeout=15, check=False
        )
    except (OSError, subprocess.SubprocessError):
        return None
    return done.stdout if done.returncode == 0 else None


def merge_base(root):
    """The merge base of HEAD with the first base ref that resolves, or None."""
    for ref in BASE_REFS:
        out = _git(root, "merge-base", "HEAD", ref)
        if out and out.strip():
            return out.strip()
    return None


def _ids(text):
    try:
        doc = json.loads(text)
    except (TypeError, ValueError):
        return None
    if not isinstance(doc, dict):
        return None
    return {
        s: set((doc.get(s) or {}).keys()) for s in SECTIONS if isinstance(doc.get(s) or {}, dict)
    }


def grown(root, base=None):
    """{section: sorted new ids} the working baseline holds and the base's does not; {} when nothing grew or nothing could be measured."""
    root = pathlib.Path(root)
    base = base or merge_base(root)
    if not base:
        return {}
    then = _ids(_git(root, "show", "%s:%s" % (base, baseline_rel())))
    try:
        now = _ids((root / baseline_rel()).read_text(encoding="utf-8"))
    except OSError:
        now = None
    if then is None or now is None:
        return {}
    out = {}
    for s in SECTIONS:
        added = sorted(now.get(s, set()) - then.get(s, set()))
        if added:
            out[s] = added
    return out


def text(root, base=None):
    """The owed-work text, or None when the baseline did not grow."""
    base = base or merge_base(pathlib.Path(root))
    found = grown(root, base)
    if not found:
        return None
    lines = []
    for s, ids in found.items():
        shown = ", ".join(ids[:MAX_LISTED]) + (
            " (+%d more)" % (len(ids) - MAX_LISTED) if len(ids) > MAX_LISTED else ""
        )
        lines.append("  %s +%d: %s" % (s, len(ids), shown))
    return V_GATE_CONTRACT % (baseline_rel(), (base or "?")[:10], "\n".join(lines))


def verdict(root, level, table=None, base=None):
    """(`block`|`advise`|`off`, text), or (None, None) when the baseline did not grow."""
    t = text(root, base)
    if t is None:
        return None, None
    return wl_effort.verdict(KEY, level, table), t

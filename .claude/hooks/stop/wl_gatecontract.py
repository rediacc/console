"""wl_gatecontract: the Stop hook's gate-contract duty (agent/plans/PLAN-ciquick-gate-contract.md C3).

check:ci-gate-contract (C1) holds every gate to inputs, a reuse kind and a budget, against the shrink-only `.ci/policy/gate-contract-baseline.json`; block_gate_contract_edit (C2) refuses a new gate without its contract at edit time. This duty is the third point: a baseline that GREW since the merge base (an id in `wholeTree` or `overBudget` the base did not hold, which only a hand edit can produce, since `--write-baseline` refuses to add) becomes owed work naming each gate and the C1 fix line, so a session that slipped one past the other two cannot stop without facing it.

`verdict` reads the `gate-contract` row of .claude/config/effort.json through wl_effort (with no `table` argument, the table wl_effort.load reads), so the level decides whether the text holds the stop or rides the advisory queue. The row C3 asks for blocks at smart and is off at quiet, the shape `phantom-gate` uses; a table that does not carry the row blocks at every level, wl_effort's fail-closed rule for an unknown key.

It reads two blobs through git (the baseline at the merge base and at HEAD's working copy) and nothing else. A missing merge base, a base that predates the baseline file or an unreadable file is silence. A checkout where `rediacc_ci.policy_paths` cannot be loaded (the hop file missing, unparsable or raising) is not: `text` then reports that the baseline could not be measured (V_UNMEASURED), because a duty that goes quiet when it cannot look is indistinguishable from a clean baseline (review 50e4cc01.1, 50e4cc01.3).
"""

from __future__ import annotations

import importlib.util
import json
import pathlib

import wl_core
import wl_effort

KEY = "gate-contract"
_BASELINE_REL: list[str] = []


# The canonical `.claude` hop, loaded BY FILE: this module lives outside the `rediacc_hooks` package (the wl_boxready shape).
SYSPATH_HOP = pathlib.Path(__file__).resolve().parents[2] / "rediacc_hooks" / "syspath.py"


def baseline_rel():
    """`.ci/policy/gate-contract-baseline.json` through rediacc_ci.policy_paths (check:ci-policy-inventory), resolved on first use and cached; lazy for the reason wl_reggate.legacy_rel gives. The import goes through SYSPATH_HOP's scoped `.ci` loader, so it does not depend on another module having put `.ci` on sys.path; ImportError when it cannot load."""
    if not _BASELINE_REL:
        spec = importlib.util.spec_from_file_location("_wl_gatecontract_syspath", SYSPATH_HOP)
        if spec is None or spec.loader is None:
            raise ImportError("no loadable %s" % SYSPATH_HOP)
        syspath = importlib.util.module_from_spec(spec)
        try:
            spec.loader.exec_module(syspath)
        except (
            Exception
        ) as exc:  # OSError, SyntaxError or anything the hop file raises while loading
            raise ImportError("cannot load %s: %s" % (SYSPATH_HOP, exc)) from exc
        try:
            policy_paths = syspath.import_from_ci("rediacc_ci.policy_paths")
            rel = policy_paths.policy_rel("gate-contract-baseline.json")
        except ImportError:
            raise
        except (
            Exception
        ) as exc:  # a SyntaxError in policy_paths.py, or policy_rel raising (review 916f0783.1)
            raise ImportError("cannot load rediacc_ci.policy_paths: %s" % exc) from exc
        _BASELINE_REL.append(rel)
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

V_UNMEASURED = (
    "GATE CONTRACT: the gate-contract baseline could not be measured (%s).\n"
    "  The duty reads .ci/policy/gate-contract-baseline.json through rediacc_ci.policy_paths; until that import loads, growth of the baseline is unseen. Repair the import (.claude/rediacc_hooks/syspath.py, .ci/rediacc_ci/policy_paths.py) and re-run the stop."
)


def _git(root, *args):
    """stdout text of `git -C root <args>`, or None when git fails. Through wl_core.git_run, the Stop hook's owned git helper, so `merge-base` and `show` are answered from the HEAD-keyed cache on a warm stop (PLAN-tooling-speed.md SP2, test_wl_stop_speed_git.py)."""
    got = wl_core.git_run(root, args, timeout=15)
    if got is None or got[0] != 0:
        return None
    return wl_core.git_text(got[1])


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
    """{section: sorted new ids} the working baseline holds and the base's does not; {} when nothing grew or the base/file is absent; ImportError when the policy seam cannot load."""
    root = pathlib.Path(root)
    base = base or merge_base(root)
    if not base:
        return {}
    rel = baseline_rel()  # ImportError propagates: text() reports it as unmeasured
    then = _ids(_git(root, "show", "%s:%s" % (base, rel)))
    try:
        now = _ids((root / rel).read_text(encoding="utf-8"))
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
    if base:
        try:
            baseline_rel()
        except ImportError as exc:
            return V_UNMEASURED % exc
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

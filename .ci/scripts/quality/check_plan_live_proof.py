#!/usr/bin/env python3
"""check:ci-plan-live-proof -- a plan that touches a deployable surface closes only on a live receipt from bench or hostinger.

The design is agent/plans/PLAN-tested-on-bench.md (Design items 2, 3 and 7, box V6). The operator asked on 2026-10-27 for a CI rule behind a "tested on bench" box; the rulings of the same day narrowed the live targets to bench and hostinger (`--config eu-bench`), made `Live-Proof: none` pass only under a resolvable ruling, and made LP1 to LP6 red from the landing commit.

NOTHING IS RE-IMPLEMENTED HERE. The header grammar is `wl_plandeps` (`live_proof_findings`, `resolve_live_proof_waiver`), the box parser is `wl_plandeps.plan_boxes` (the Stop hook's `wl_planrec` reader), the surface map is `rediacc_ci.proof.surfaces` (`owns_surfaces`, `inputs`), the registry, the Accept line, the match and the row judge are `rediacc_ci.proof.live_tier`, the forward-only machinery (`moved_to_done`, `after_baseline`) is check_plan_implementation's, imported, and the rebase successor map (`lazy_successor_of`) is `rediacc_ci.review.successor`, the one both gates use. This file only composes them into rules.

WHICH PLANS ARE REQUIRED: a top-level, non-stub plan whose Status is not finished and whose `Owns:` globs hit at least one surface of `.ci/config/proof-tiers.json` (minus its excludes), by `surfaces.owns_surfaces`, the reading the pre-edit guard `block_plan_without_depends` and the recorder share.

THE RULES, EACH WITH A PLANTED CONTROL IN `--selftest`:

    LP1 a required plan has no `Live-Proof:` line, or the line is malformed,
        emphasised, duplicated or outside the 12-line window. While
        `baseline_at` is unset, a committed plan that has NO line yet is the V7
        migration set: printed as PENDING, not LP1 (LP7 reds that tree anyway).
        Setting `baseline_at` closes the window. Once a line exists it is judged
        in full.
    LP2 a declared target that no touched surface admits, a touched surface no
        declared target covers, or a `none` whose cited ruling does not resolve.
    LP3 a plan that declares targets without exactly one `LP-<target> [live]` box
        per target, or a box with no `Accept: live-proof <target> <check-id> [args]`
        sub-line, an Accept naming another target, a check that does not run on the
        target, arguments the registry refuses, or a check that covers none of the
        plan's surfaces the target admits. An `LP-<target>` box on a `none` plan or
        for an undeclared target is LP3 too, unless the box is ticked and its block
        retires it (`superseded_reason`, as in LP4): a retired step runs nowhere.
    LP4 an `LP-<target>` box this branch moved open -> done, in a commit authored
        strictly after `baseline_at` (the author date, which a rebase keeps), with no ledger row matching plan, box sig,
        target, VERIFIED, rc 0, clean tree and the Accept line's check and arguments.
        A box whose block retires it (`superseded_reason`: a `(corrected ...)` line
        `wl_survey.retiring_line` reads as retiring, or tick evidence opening with
        Superseded, Retired, Withdrawn or Closed by) proves nothing and owes no row:
        it prints `SUPERSEDED <plan> box LP-<target> (<sig>): <line>`, ADVISORY,
        every run, never LP4 (worklist #881a3569).
    LP5 every matching row is invalid: `live_tier.validate_row` (envelope, id,
        registry argv AT THE ROW'S OWN TREE: the map's `tiers.live`, well-known.env
        and regions.json read from that tree with `git show`, so a later move of an
        origin or a step does not void a past receipt, while an argv that was not
        that tree's registry argv, or a tree whose registry cannot be read, is still
        LP5; deploy at head and confirmed live, version id, identity
        rules, secret shapes, head/tree resolve, inputs at the row's tree, the kept
        log), plus its head is not an ancestor of the ticking commit (through the
        rebase successor map), plus the inputs digest at the ticking commit differs
        from the row's while the branch's trailers cannot be read (with them read,
        a moved digest is the advisory below). An unparseable ledger line is LP5
        too.
        THE SNAPSHOT RULE (agent/plans/PLAN-proof-tree.md D5, ruling R3): when
        the branch holds commits, up to the ticking commit, whose trailer block
        carries `Plan-Box: <plan>#<sig8>` for the box (`wl_planbox.parse_plan_box`
        reads them), the row's head must contain every one of them instead, and
        a digest that moved prints the advisory `STALE-BY <n>` (n the commits
        between the row's head and the tick that touch the row's surfaces) and
        is not a finding. An LP box proves its plan's code (lead ruling on
        PT8), so a box with no trailer commit of its own is judged against
        every commit carrying `Plan-Box: <same plan>#<any sig>` up to the tick
        (`served_commits`). A plan with no trailer commit up to the tick has no
        snapshot set: its moved digest is the same `STALE-BY <n>` advisory,
        worded as a warning, not a finding (operator ruling
        ASKED:2026-12-20T06:00Z, worklist #5c0976ef, under ruling R3), and the
        handover re-proof owes it a newer row like any other; a trailer read
        that fails keeps the digest rule. Two commits are never owed: the
        ticking commit itself (no receipt can contain the commit that ticks its
        box), and a commit that touches no path of the row's surfaces
        (`surface_shas`, the selection `STALE-BY` counts with), which cannot
        make a proof of them stale.
    LP6 a required plan reached a finished Status or `_done/` on this branch, after
        `baseline_at`, without a valid receipt per declared target, unless its
        `Ruling:` line resolves and names the live-proof waiver. An LP box already
        ticked at the base, and ticked through the whole branch, was judged by LP4/LP5
        on the branch that ticked it, so LP6 does not judge its receipt again.
        THE DOOR for a finished plan that still owes a receipt is in place, and the
        plan never moves: move its LP box back into the `_done/` plan byte-identical
        (same signature, open), then `worklist.py --live-proof <me> <rel> <sig> --write
        --tick` in the same commit. The recorder admits a `_done/` plan only for a
        target `--owed` names, and LP4/LP5 judge the restored tick like any other.
    HANDOVER (`--handover` only, agent/plans/PLAN-proof-tree.md D6): a box this
        branch closed whose newest valid matching row LP5 admitted as `STALE-BY`
        (the snapshot rule, or the no-Plan-Box warning), with no VERIFIED, clean,
        rc 0 row of the same target, check and arguments whose head is the
        handed-over head (HEAD) or a descendant,
        or an ancestor no surface commit of the row separates from HEAD (the
        record commit that carries the re-proof rows). The re-proof row's plan
        and box are not compared: one batch cycle at the PR head re-proves the
        whole branch. The plain run prints the same rows as advisories; the
        landing tree's finish condition runs `--handover`.
    LP7 vacuity: the surface map or the live registry is empty or unparsable,
        `baseline_at` is unset or not a date, a surface admits a target that no
        registry check covers, an Accept line names a check the registry lacks, or
        zero required plans are derived while live plans' Owns plainly name surface
        paths, or LP4 to LP6 cannot run (no merge-base, or plan-boxes.json
        unreadable at HEAD or at the base), or `tiers.live.github_waits` is empty
        (LP8 would judge nothing). ZERO parsed plans is CANNOT RUN (exit 77), never green.
    LP8 an open box of a live plan names a `tiers.live.github_waits` phrase (it waits
        on GitHub: "released", "after the merge", "CD", "nightly", ...) and carries
        neither `GitHub-only: <CD|CI parity|native-runner|soak|preview> -- <why, 20+
        chars>` nor `Local-route: <runner>[, ...] -- <how, 20+ chars>` (runners from
        `tiers.live.local_runners`), on its line or in an indented `(corrected ...)`
        line under it; a malformed tag or route is LP8 too. So is a malformed
        `Needs: none|bench-deploy|verified-vmcheck|pushed-head` sub-line
        (agent/plans/PLAN-push-decoupling.md D3.2): an unknown value, a value on the
        box line (that line is the signature), or a value that differs from the one
        a valid tag derives. A ticked box is not judged. The rule is `wl_plandeps.github_wait_findings`, which the pre-edit
        guard shares (agent/plans/PLAN-local-first-delivery.md Design L, operator
        ruling R2: "The planner should really find no way to test/deploy locally to
        go with github.").

ADVISORY, printed every run, red or green: every `Live-Proof: none` on a required plan, the PENDING (V7) set, every WAIVED VM LADDER still owed a confirmation, and every `STALE-BY` row LP5 admitted, by the snapshot rule or as the no-Plan-Box warning (the landing tree's handover re-proof owes it a newer row, D6).

WAIVED VM LADDERS (operator ruling 2026-11-10, `live_proof record --vm-waived ASKED:<minute>Z`). A ledger row whose `ladder` carries `waived` was recorded with no VM receipt admitting its head tree. It is CONFIRMED when a VERIFIED `vm:check` receipt that ran every VM phase the row's surfaces need (`live_tier.ladder_phases`) has the row's `ladder.head_tree` as its tree, or a head that descends from the row's head (through the rebase successor map); until then it prints `OWED-VM <row id> <plan> <target>` with the receipt count it searched. ADVISORY, not a finding, for two reasons: the VM receipts live in the gitignored `.ci/cache/vm-check/`, so CI's fresh clone reads zero of them and a finding there could never clear, while the same tree would read green on the one machine that ran vm:check; and the ruling keeps a box ticked on a waived receipt tickable, so the owed confirmation is what stays visible, every run, never folded into green. The summary line counts waived, confirmed and owed rows and the receipts read, so "0 receipt(s) read" says the confirmation was not judgeable here rather than that nothing is owed. LP5 still judges a waived row's shape (`validate_row`: the minute form, `head_tree` equal to the row's tree, no run id beside the waiver, a VM phase to waive).

FORWARD-ONLY. LP4 to LP6 judge only transitions committed strictly after `baseline_at` (`.ci/config/proof-tiers.json` `tiers.live.baseline_at`), the device P-A2 uses: on the landing commit they are silent by construction. No allowlist and no suppression: the waiver is a named operator ruling, never a config entry.

Exit codes: 0 green, 1 findings, 2 a control failed or bad usage, 77 cannot run.

    --selftest            the planted controls alone
    --root <dir>          judge another tree (the gate test's door)
    --base <ref>          judge transitions against merge-base(HEAD, <ref>) (default:
                          plan_boxes.base_ref for this checkout, else the
                          merge-base with origin/main or main)
    --proof-map <path>    read baseline_at and the registry for LP7 from another map
                          (what-if; the surfaces themselves are the committed map's)
    --baseline-at <date>  override baseline_at (what-if)
    --lp8-enforce         judge LP8 as findings for this run (default: LP8_ENFORCED)
    --handover            the whole run plus the handover rule (D6), HEAD as the handed-over
                          head; the landing tree's finish condition
    --owed <rel>          the LP6 half alone for one plan: print `owed <rel> <target>` per
                          declared target with no valid receipt. Exit 0 with lines, 1 when
                          nothing is owed, 77 when LP6 cannot run (no merge-base, or
                          plan-boxes.json unreadable). The recorder's `_done/` door reads it.

---- gate ----
step: Plan live proof
needs: none
selftest: true
lane: quality-branch
needs-not: submodules
blocker: BLOCKER: the gate reads plan headers, agent/ledgers/live-proof.jsonl and
     the console's own git history. A submodule surface is judged by its glob in
     proof-tiers.json and by the gitlink pointer in the inputs digest, which
     `git ls-tree` reads from the console tree with no submodule checkout.
why: a plan that changes deployable code must close on a live receipt from bench or
     hostinger (operator request and rulings of 2026-10-27, PLAN-tested-on-bench).
     The receipt ledger is committed, so CI judges it with no secrets and no network.
---- end gate ----
"""

from __future__ import annotations

import argparse
import dataclasses
import datetime as dt
import importlib
import json
import pathlib
import re
import subprocess
import sys
from typing import TYPE_CHECKING, Any

import _cipath
from rediacc_ci import controls, paths

paths.on_sys_path(paths.hooks_stop_dir())

try:
    import wl_core
    import wl_planbox as PB
    import wl_plandeps as D
    import wl_planfile as PF
    import wl_survey as SV
    from rediacc_ci.proof import live_tier as LT
    from rediacc_ci.proof import surfaces as S
    from rediacc_ci.proof import vm_tier as VT
    from rediacc_ci.quality import plan_implementation as PI
    from rediacc_ci.review import successor as SUCC
except ImportError as _exc:  # pragma: no cover -- a tree without the hook or proof modules
    print(
        "VACUOUS INPUT: cannot import the live-proof modules (%s). The grammar, the surface map "
        "and the row judge live only there, so without them there is nothing to judge." % _exc,
        file=sys.stderr,
    )
    sys.exit(77)

if TYPE_CHECKING:
    from collections.abc import Callable, Iterable

REPO_ROOT = paths.repo_root()
BOXES_REL = ".ci/config/plan-boxes.json"
MAP_REL = ".ci/config/proof-tiers.json"
CANNOT_RUN = 77
CONTROL_FLOOR = 104
LP_BOX_RE = re.compile(r"^LP-([A-Za-z0-9_-]+)\b(.*)$")
LIVE_MARK = "[live]"
# A Ruling line that waives the live proof names it in so many words.
WAIVER_WORD_RE = re.compile(r"live[- ]proof", re.IGNORECASE)
FINISHED_FOLDERS = ("agent/plans/_done",)
# See the module docstring: box L4 of PLAN-local-first-delivery has landed, so LP8 is enforced; False would restore the advisory print path.
LP8_ENFORCED = True


class CannotRunError(RuntimeError):
    """No verdict is possible: exit 77, which is not a pass."""


@dataclasses.dataclass(frozen=True)
class Finding:
    code: str
    rel: str
    message: str

    def __str__(self) -> str:
        return "%s %s: %s" % (self.code, self.rel, self.message)


@dataclasses.dataclass
class Plan:
    rel: str
    text: str
    header: Any
    folder: str
    stub: bool
    finished: bool
    touched: dict[str, list[str]]

    @property
    def live(self) -> bool:
        return self.folder == D.PLANS_DIR and not self.stub and not self.finished

    @property
    def required(self) -> bool:
        return self.live and bool(self.touched)

    @property
    def owns_globs(self) -> tuple[str, ...]:
        owns = self.header.owns
        return tuple(owns.globs) if owns is not None else ()


def make_plan(rel: str, text: str, finished_states: Iterable[str]) -> Plan:
    header = D.parse_header(text)
    folder = rel.rsplit("/", 1)[0]
    stub = D.is_stub_header(header)
    status = header.status
    finished = status in set(finished_states) or status == D.REMOVED_STATUS
    owns = header.owns
    touched = S.owns_surfaces(owns.globs) if owns is not None and not stub else {}
    return Plan(rel, text, header, folder, stub, finished, touched)


def identity(rel: str) -> str:
    return PI._plan_identity(rel)


# ----------------------------------------------------------------------------- the map (LP7)


@dataclasses.dataclass
class MapView:
    """What LP7 reads from a proof map: surface name -> admitted live targets, the parsed registry (or its error) and baseline_at."""

    live_of: dict[str, tuple[str, ...]]
    checks: dict[str, LT.Check]
    registry_error: str
    baseline_at: object
    # LP8's inputs: `tiers.live.github_waits` and the ids of `tiers.live.local_runners`.
    github_waits: tuple[str, ...] = ()
    local_runners: tuple[str, ...] = ()


def map_view(raw: object) -> MapView:
    live_of: dict[str, tuple[str, ...]] = {}
    checks: dict[str, LT.Check] = {}
    error = ""
    baseline = None
    if not isinstance(raw, dict):
        return MapView(live_of, checks, "the map is not a JSON object", baseline)
    surfaces = raw.get("surfaces")
    for name, entry in (surfaces if isinstance(surfaces, dict) else {}).items():
        if isinstance(entry, dict):
            live_of[name] = tuple(entry.get("live") or ())
    tiers = raw.get("tiers")
    live = tiers.get("live") if isinstance(tiers, dict) else None
    try:
        checks = LT.parse_checks(live)
    except LT.RegistryError as exc:
        error = str(exc)
    waits: tuple[str, ...] = ()
    runners: tuple[str, ...] = ()
    if isinstance(live, dict):
        baseline = live.get("baseline_at")
        raw_waits = live.get("github_waits")
        if isinstance(raw_waits, list):
            waits = tuple(w for w in raw_waits if isinstance(w, str) and w.strip())
        raw_runners = live.get("local_runners")
        if isinstance(raw_runners, dict):
            runners = tuple(raw_runners)
    return MapView(live_of, checks, error, baseline, waits, runners)


def parse_baseline(value: object) -> dt.date | None:
    try:
        return dt.date.fromisoformat(str(value or "").strip())
    except ValueError:
        return None


def map_findings(view: MapView) -> list[Finding]:
    out: list[Finding] = []
    if not view.live_of:
        out.append(
            Finding("LP7", MAP_REL, "the surface map is empty or unparsable; no plan can be judged")
        )
    if view.registry_error:
        out.append(
            Finding("LP7", MAP_REL, "the live registry cannot be read: %s" % view.registry_error)
        )
    if parse_baseline(view.baseline_at) is None:
        out.append(
            Finding(
                "LP7",
                MAP_REL,
                "tiers.live.baseline_at is %r, not a YYYY-MM-DD date, so LP4 to LP6 have no "
                "forward-only cut. Set it to the landing date." % (view.baseline_at,),
            )
        )
    if not view.github_waits:
        out.append(
            Finding(
                "LP7",
                MAP_REL,
                "tiers.live.github_waits is empty or missing, so LP8 judges no box; it is the "
                "phrase list of a box that waits on GitHub (PLAN-local-first-delivery Design L)",
            )
        )
    out.extend(
        Finding(
            "LP7",
            MAP_REL,
            "surface %s admits target %s but no registry check covers it there; add "
            "a named entry under tiers.live.checks" % (name, target),
        )
        for name, targets in view.live_of.items()
        for target in targets
        if not any(target in c.targets and name in c.surfaces for c in view.checks.values())
    )
    return out


def surface_prefixes() -> list[str]:
    out = []
    for surface in S.MAP.surfaces.values():
        for glob in surface.globs:
            lit = re.split(r"[*?{\[]", glob, maxsplit=1)[0]
            if "/" in lit:
                out.append(lit)
    return out


def plainly_hit(plans: Iterable[Plan], prefixes: list[str]) -> int:
    """How many live plans name a surface path in Owns by its literal prefix: the independent count LP7 compares the derived required set against."""
    return sum(
        1
        for p in plans
        if p.live and any(g.startswith(pre) for g in p.owns_globs for pre in prefixes)
    )


# ----------------------------------------------------------------------------- LP1 to LP3


def header_findings(
    plan: Plan,
    live_of: dict[str, tuple[str, ...]],
    pending: bool,
    resolve_waiver: Callable[[Plan], tuple[bool, str]],
) -> tuple[list[Finding], list[str]]:
    """(findings, advisories) for one required plan's `Live-Proof:` line. `pending` marks a committed plan while baseline_at is unset (the V7 window): a MISSING line on it is an advisory, never a finding."""
    out: list[Finding] = []
    notes: list[str] = []
    absent = plan.header.get(D.LIVE_PROOF) is None and not plan.header.field_errors(D.LIVE_PROOF)
    if absent and pending:
        notes.append(
            "PENDING (V7) %s: no Live-Proof line yet; surfaces %s"
            % (plan.rel, ", ".join(sorted(plan.touched)))
        )
        return out, notes
    out.extend(
        Finding(code, plan.rel, msg) for code, msg in D.live_proof_findings(plan.header, True)
    )
    proof = plan.header.live_proof
    if proof is None:
        return out, notes
    if proof.none:
        ok, why = resolve_waiver(plan)
        notes.append(
            "ADVISORY %s: Live-Proof: none on a plan touching %s (%s)"
            % (plan.rel, ", ".join(sorted(plan.touched)), "ruling resolves" if ok else "UNRESOLVED")
        )
        if not ok:
            out.append(Finding("LP2", plan.rel, why))
        return out, notes
    for name in sorted(plan.touched):
        admitted = live_of.get(name, ())
        if not set(proof.targets) & set(admitted):
            out.append(
                Finding(
                    "LP2",
                    plan.rel,
                    "surface %s (Owns %s) is left uncovered: it admits %s, the plan declares %s"
                    % (
                        name,
                        ", ".join(plan.touched[name][:3]),
                        " or ".join(admitted) or "no target",
                        ", ".join(proof.targets),
                    ),
                )
            )
    out.extend(
        Finding(
            "LP2",
            plan.rel,
            "target %s is admissible for none of the touched surfaces (%s)"
            % (target, ", ".join(sorted(plan.touched))),
        )
        for target in proof.targets
        if not any(target in live_of.get(n, ()) for n in plan.touched)
    )
    return out, notes


def lp_boxes(plan: Plan) -> list[tuple[str, Any]]:
    """[(target, box)] for every `LP-<target>` box of the plan, `LP-none` excluded.

    The label suffix names the target when it is a live target (`wl_plandeps.LIVE_TARGETS`). When it is not (a label kept unique by a suffix after a move, `LP-benchm`, whose sig the ledgers cite), the box's `Accept: live-proof <target> ...` sub-line names it, the line every other reader takes as the authority. A known label that disagrees with its Accept line is left to `_one_box`, which reds it.
    """
    out = []
    for box in D.plan_boxes(plan.text):
        m = LP_BOX_RE.match(box.body.strip())
        if not m or m.group(1) == D.LIVE_NONE:
            continue
        target = m.group(1)
        if target not in D.LIVE_TARGETS:
            accept = LT.accept_of(plan.text, box.line)
            if accept is not None and accept.target in D.LIVE_TARGETS:
                target = accept.target
        out.append((target, box))
    return out


def _one_box(
    plan: Plan,
    target: str,
    box: Any,
    checks: dict[str, LT.Check],
    live_of: dict[str, tuple[str, ...]],
) -> Finding | None:
    """The first defect of one `LP-<target>` box on a plan that declares `target`, else None."""
    where = "box LP-%s (%s)" % (target, box.sig)
    m = LP_BOX_RE.match(box.body.strip())
    if m is None:
        # lp_boxes() only hands over boxes this regex matched, so this is a caller bug, not a plan defect.
        raise ValueError(
            "%s: _one_box was handed a box that is not an LP box: %r" % (plan.rel, box.body)
        )
    rest = m.group(2).lstrip(" :")
    if not rest.startswith(LIVE_MARK):
        return Finding(
            "LP3", plan.rel, "%s lacks the `%s` marker after its id" % (where, LIVE_MARK)
        )
    accept = LT.accept_of(plan.text, box.line)
    if accept is None:
        return Finding(
            "LP3",
            plan.rel,
            "%s carries no `Accept: live-proof %s <check-id> [args]` sub-line" % (where, target),
        )
    if accept.target != target:
        return Finding(
            "LP3", plan.rel, "%s accepts a run on %s, not %s" % (where, accept.target, target)
        )
    check = checks.get(accept.check)
    if check is None:
        return Finding(
            "LP7",
            plan.rel,
            "%s names check %r, which is not in tiers.live.checks" % (where, accept.check),
        )
    if target not in check.targets:
        return Finding(
            "LP3", plan.rel, "%s: check %s does not run on %s" % (where, check.id, target)
        )
    try:
        LT.expand(check, target, LT.machine_of_args(accept.args))
    except LT.RegistryError as exc:
        return Finding("LP3", plan.rel, "%s: %s" % (where, exc))
    owed = {n for n in plan.touched if target in live_of.get(n, ())}
    if owed and not (check.surfaces & owed):
        return Finding(
            "LP3",
            plan.rel,
            "%s: check %s covers %s, none of the plan's %s surfaces (%s), so its pass proves "
            "nothing about this plan"
            % (where, check.id, ", ".join(sorted(check.surfaces)), target, ", ".join(sorted(owed))),
        )
    return None


def box_findings(
    plan: Plan, checks: dict[str, LT.Check], live_of: dict[str, tuple[str, ...]]
) -> list[Finding]:
    """LP3 (and LP7 for an unregistered check) over one plan's `LP-<target>` boxes."""
    proof = plan.header.live_proof
    if proof is None:
        return []
    out: list[Finding] = []
    boxes = lp_boxes(plan)
    for target in proof.targets:
        mine = [b for t, b in boxes if t == target]
        if not mine:
            out.append(
                Finding(
                    "LP3",
                    plan.rel,
                    "declares %s but has no `- [ ] LP-%s [live] ...` box with an `Accept: "
                    "live-proof %s <check-id>` sub-line" % (target, target, target),
                )
            )
        elif len(mine) > 1:
            out.append(
                Finding("LP3", plan.rel, "%d LP-%s boxes; one per target" % (len(mine), target))
            )
    for target, box in boxes:
        where = "box LP-%s (%s)" % (target, box.sig)
        if proof.none:
            out.append(Finding("LP3", plan.rel, "%s on a plan that declares `none`" % where))
        elif target not in proof.targets:
            if box.done and superseded_reason(plan, box):
                continue
            out.append(
                Finding("LP3", plan.rel, "%s names a target the header does not declare" % where)
            )
        else:
            found = _one_box(plan, target, box, checks, live_of)
            if found is not None:
                out.append(found)
    return out


# ----------------------------------------------------------------------------- LP4 to LP6


@dataclasses.dataclass
class Oracles:
    """Every git- or ledger-backed answer the transition rules need, injected so the controls drive the same functions the real run does."""

    done_commit_of: Callable[[str, str], str]
    date_of: Callable[[str], str]
    judge_row: Callable[[dict[str, Any], str], list[str]]
    ticked_at_base: Callable[[str, str], bool] = lambda _r, _s: False
    # Whether `judge_row(row, commit)`, already called, admitted the row with a `STALE-BY` advisory, under the snapshot rule or as the no-Plan-Box warning (the handover rule's input, D6).
    stale_of: Callable[[dict[str, Any], str], bool] = lambda _r, _c: False


def matching_rows(
    rows: Iterable[dict[str, Any]], rel: str, sig: str, target: str, accept: Any
) -> list[dict[str, Any]]:
    """The rows `live_tier.matches` accepts for one box, the plan compared by identity so a `_done/` move keeps its receipts."""
    ident = identity(rel)
    return [
        r
        for r in rows
        if identity(str(r.get("plan") or "")) == ident
        and LT.matches(r, str(r.get("plan")), sig, target, accept)
    ]


def _bump(tally: dict[str, int], key: str) -> None:
    tally[key] = tally.get(key, 0) + 1


SUPERSEDED = "SUPERSEDED"
# The evidence of a `(ticked) <stamp> by <me>: <evidence>` line.
_TICK_EVIDENCE_RE = re.compile(r"^\s*(?:[-*+]\s+)?\(ticked\)\s+\S+\s+by\s+[^\s:]+:\s*(.*)$")


def superseded_reason(plan: Plan, box: Any) -> str:
    """The line of the box's block that retires it, "" when none does. Two readings, both the one the Stop hook's survey uses (`wl_survey.retiring_line` and its word set): a `(corrected ...)` line opening with Superseded, Retired, Withdrawn or Closed by (or saying so of the box's own id), or a `(ticked)` line whose evidence opens with one of those words. A correction that only narrows scope, or tick evidence that merely mentions another box's supersession, retires nothing."""
    block = D.box_block(plan.text, box.line)
    line = SV.retiring_line(block, box.id)
    if line:
        return line
    for ln in SV._plain(block).splitlines()[1:]:
        m = _TICK_EVIDENCE_RE.match(ln)
        if m and SV._RETIRES_RE.match(m.group(1)):
            return ln.strip()
    return ""


def tick_findings(
    judged: Iterable[tuple[str, str]],
    plans: dict[str, Plan],
    rows: list[dict[str, Any]],
    baseline: object,
    oracles: Oracles,
    tally: dict[str, int] | None = None,
    advise: Callable[[str], None] | None = None,
) -> list[Finding]:
    """LP4 and LP5 over the boxes this branch closed. A box with no matching row whose block retires it (`superseded_reason`) is the `SUPERSEDED` advisory, handed to `advise`, never LP4: a superseded or dropped live-proof box proves nothing, so it owes no receipt."""
    out: list[Finding] = []
    tally = {} if tally is None else tally
    for rel, sig in judged:
        plan = plans.get(rel)
        if plan is None:
            continue
        hit = next(((t, b) for t, b in lp_boxes(plan) if b.sig == sig), None)
        if hit is None:
            continue
        target, box = hit
        _bump(tally, "lp_closed")
        commit = oracles.done_commit_of(rel, sig)
        if not PI.after_baseline(baseline, oracles.date_of(commit) if commit else ""):
            continue
        _bump(tally, "lp_bound")
        accept = LT.accept_of(plan.text, box.line)
        found = matching_rows(rows, rel, sig, target, accept) if accept is not None else []
        if not found:
            retired = superseded_reason(plan, box)
            if retired:
                _bump(tally, "lp_superseded")
                if advise is not None:
                    advise(
                        "%s %s box LP-%s (%s): ticked with no receipt, owed none: %s"
                        % (SUPERSEDED, rel, target, sig, retired)
                    )
                continue
            want = (
                "live-proof %s %s%s" % (target, accept.check, "".join(" " + a for a in accept.args))
                if accept is not None
                else "an Accept line the box does not carry"
            )
            out.append(
                Finding(
                    "LP4",
                    rel,
                    "box LP-%s (%s) was ticked in %s with no VERIFIED, clean, rc 0 row in "
                    "agent/ledgers/live-proof.jsonl for `%s`. Record it before the tick: "
                    "worklist.py --live-proof <me> %s %s --tick --write"
                    % (target, sig, commit[:12], want, rel, sig),
                )
            )
            continue
        problems = [oracles.judge_row(r, commit) for r in found]
        if all(problems):
            out.append(
                Finding(
                    "LP5",
                    rel,
                    "box LP-%s (%s): every matching receipt is invalid; %s: %s"
                    % (target, sig, found[0].get("id"), "; ".join(problems[0])),
                )
            )
    return out


STALE_BY = "STALE-BY"
# Operator ruling ASKED:2026-12-20T06:00Z ("Count as warnings", worklist #5c0976ef): a plan with no `Plan-Box:` commit up to the tick has no snapshot set, so its moved digest is a `STALE-BY` warning, never LP5 (ruling R3 of agent/plans/PLAN-proof-tree.md: drift is advisory); the handover re-proof still owes it a newer row.
NO_PLAN_BOX = "has no Plan-Box commit up to the tick"
NO_PLAN_BOX_RULING = "ASKED:2026-12-20T06:00Z"


def judge_row(
    row: dict[str, Any],
    commit: str,
    *,
    validate: Callable[[dict[str, Any]], list[str]],
    successor_of: Callable[[str], str | None],
    ancestor_fn: Callable[[str, str], bool],
    inputs_at: Callable[[str, list[str]], str | None],
    box_commits: Callable[[dict[str, Any], str], list[str] | None] = lambda _r, _c: None,
    stale_by: Callable[[str, str, list[str]], int | None] = lambda _o, _n, _s: None,
    advise: Callable[[str], None] = lambda _m: None,
    touches: Callable[[str, list[str]], bool] = lambda _c, _n: True,
) -> list[str]:
    """LP5's reasons one matching row is invalid, judged against the commit that ticked its box.

    `box_commits(row, commit)` are the branch commits up to `commit` whose trailer block names the row's box, or its plan when the box has none of its own (`served_commits`). With at least one, the snapshot rule judges: the row's head must contain each of them that `touches(sha, surfaces)` says changes a path of the row's surfaces (a commit that changes none cannot make a proof of them stale; an unknown surface list touches everything), and a moved digest is `advise`d as `STALE-BY <n>` (`stale_by` counting the surface commits between the head and the tick), never a problem. With none, the plan has no snapshot set, and a moved digest is the same `STALE-BY <n>` advisory worded as a warning (operator ruling ASKED:2026-12-20T06:00Z, `NO_PLAN_BOX`). None (the default, a caller wiring no trailer reader) means the trailers could not be read, which is not "none": the digest at the tick must then equal the row's, so an unread branch never admits a drifted row.
    """
    problems = list(validate(row))
    head = str(row.get("head") or "")
    if not commit:
        return problems
    mapped = successor_of(head) or head
    if not ancestor_fn(mapped, commit):
        problems.append(
            "head %s is not an ancestor of the ticking commit %s" % (head[:12], commit[:12])
        )
    read = box_commits(row, commit)
    served = [] if read is None else list(read)
    names = row.get("surfaces")
    known = [str(n) for n in names] if isinstance(names, list) else []
    box = "%s#%s" % (str(row.get("plan") or "").rsplit("/", 1)[-1], row.get("box"))
    problems.extend(
        "head %s does not contain %s, a `Plan-Box:` commit of %s the proof of box %s must "
        "cover: the proof predates part of the code; record it again from a snapshot that "
        "contains it" % (head[:12], c[:12], box.split("#", 1)[0], box)
        for c in served
        if touches(c, known) and not ancestor_fn(c, mapped)
    )
    if not (isinstance(names, list) and names):
        return problems
    at_tick = inputs_at(commit, names)
    if at_tick is None:
        problems.append(
            "the inputs digest at the ticking commit %s cannot be read, so the row's surfaces "
            "are unchecked: fix the surface read and run the gate again" % commit[:12]
        )
        return problems
    if at_tick == row.get("inputs"):
        return problems
    if read is None:
        problems.append(
            "the inputs digest at the ticking commit %s differs from the row's, and the "
            "branch's `Plan-Box:` trailers cannot be read, so the drift is unjudged: fix the "
            "trailer read (git log of the branch) and run the gate again" % commit[:12]
        )
        return problems
    n = stale_by(mapped, commit, names)
    count = "?" if n is None else str(n)
    why = (
        "admitted by the snapshot rule, since the head contains the box's %d Plan-Box "
        "commit(s)" % len(served)
        if served
        else "admitted as a warning, since %s %s (operator ruling %s)"
        % (box.split("#", 1)[0], NO_PLAN_BOX, NO_PLAN_BOX_RULING)
    )
    advise(
        "%s %s %s %s box %s: the %s inputs digest at the ticking commit %s differs from the "
        "row's head %s (%s surface commit(s) between them); %s, and the handover re-proof "
        "owes a newer row"
        % (
            STALE_BY,
            count,
            row.get("id"),
            row.get("plan"),
            box,
            ",".join(str(x) for x in names),
            commit[:12],
            head[:12],
            count,
            why,
        )
    )
    return problems


HANDOVER = "HANDOVER"


def _newest(rows: list[dict[str, Any]]) -> dict[str, Any]:
    """The newest of `rows` (ledger order, oldest first) by its `at` stamp; a tie, or an unstamped row, goes to the later ledger line."""
    return max(enumerate(rows), key=lambda pair: (str(pair[1].get("at") or ""), pair[0]))[1]


def reproves(
    row: dict[str, Any],
    target: str,
    accept: Any,
    *,
    validate: Callable[[dict[str, Any]], list[str]],
    descends: Callable[[str, str], bool],
    head: str,
    unchanged: Callable[[str, str, list[str]], bool] = lambda _o, _n, _s: False,
) -> bool:
    """Whether `row` is the handover re-proof for a box accepted by `accept` on `target` (D6): a VERIFIED, clean, rc 0 run of the same target, check and arguments whose head is the handed-over `head` or a descendant, with a valid envelope. A row whose head is an ancestor of `head` counts too when `unchanged(row head, head, row surfaces)` says no commit between them touches the row's surfaces: the landing tree commits the re-proof rows after the run, so its HEAD is a record commit past the row's head. The row's plan and box are not compared: one batch cycle at the PR head re-proves the whole branch, so its row for any box stands for every box of that target and check."""
    body = row.get("check") or {}
    return (
        row.get("target") == target
        and row.get("status") == "VERIFIED"
        and row.get("dirty") is False
        and body.get("rc") == 0
        and body.get("id") == accept.check
        and list(body.get("args") or []) == list(accept.args)
        and _at_head(row, head, descends, unchanged)
        and not validate(row)
    )


def _at_head(
    row: dict[str, Any],
    head: str,
    descends: Callable[[str, str], bool],
    unchanged: Callable[[str, str, list[str]], bool],
) -> bool:
    at = str(row.get("head") or "")
    if descends(head, at):
        return True
    names = row.get("surfaces")
    return (
        isinstance(names, list)
        and bool(names)
        and descends(at, head)
        and unchanged(at, head, [str(n) for n in names])
    )


def handover_findings(
    judged: Iterable[tuple[str, str]],
    plans: dict[str, Plan],
    rows: list[dict[str, Any]],
    baseline: object,
    oracles: Oracles,
    reproved: Callable[[dict[str, Any], str, Any], bool],
    head: str,
    tally: dict[str, int] | None = None,
) -> list[Finding]:
    """The handover rule (agent/plans/PLAN-proof-tree.md D6), `--handover` only: a box this branch closed whose newest valid matching row LP5 admitted as `STALE-BY` (the snapshot rule, or the no-Plan-Box warning) is a finding until a row `reproved(row, target, accept)` exists, so the landing tree re-proves the branch once at its head before the merge. A box with no valid row is LP4's or LP5's, never judged twice."""
    out: list[Finding] = []
    tally = {} if tally is None else tally
    for rel, sig in judged:
        plan = plans.get(rel)
        hit = next(((t, b) for t, b in lp_boxes(plan) if b.sig == sig), None) if plan else None
        if plan is None or hit is None:
            continue
        target, box = hit
        commit = oracles.done_commit_of(rel, sig)
        if not PI.after_baseline(baseline, oracles.date_of(commit) if commit else ""):
            continue
        accept = LT.accept_of(plan.text, box.line)
        if accept is None:
            continue
        valid = [
            r
            for r in matching_rows(rows, rel, sig, target, accept)
            if not oracles.judge_row(r, commit)
        ]
        if not valid:
            continue
        _bump(tally, "handover_judged")
        newest = _newest(valid)
        if not oracles.stale_of(newest, commit):
            continue
        _bump(tally, "handover_stale")
        if any(reproved(r, target, accept) for r in rows):
            continue
        _bump(tally, "handover_owed")
        out.append(
            Finding(
                HANDOVER,
                rel,
                "box LP-%s (%s), target %s, check %s: its newest row %s (head %s) is %s at the "
                "tick %s, and no VERIFIED row of target %s and check %s sits at the handed-over "
                "head %s or a descendant. Re-prove the branch once at that head (one proof-tree "
                "batch cycle, `live_proof record --ledger-root <main checkout>`), then run "
                "`--handover` again"
                % (
                    target,
                    sig,
                    target,
                    accept.check,
                    newest.get("id"),
                    str(newest.get("head") or "")[:12],
                    STALE_BY,
                    commit[:12],
                    target,
                    accept.check,
                    head[:12],
                ),
            )
        )
    return out


def ruling_waives(plan: Plan, resolve: Callable[[Plan], tuple[bool, str]]) -> bool:
    line = PF.ruling_line(plan.text) or ""
    return bool(line and WAIVER_WORD_RE.search(line) and resolve(plan)[0])


def _has_receipt(
    plan: Plan, target: str, rows: list[dict[str, Any]], commit: str, oracles: Oracles
) -> bool:
    """Whether a row proves `target`, judged at the commit that ticked its box: staleness is read only there, so surface code landing between the tick and the close-out does not unprove it. A box still open (a `Ruling:` finish) has no tick, and its row is judged at the finishing `commit`. A box ticked at the base, and still ticked through the whole branch, was judged by LP4/LP5 on the branch that ticked it, so LP6 does not judge it again."""
    for t, box in lp_boxes(plan):
        accept = LT.accept_of(plan.text, box.line) if t == target else None
        if accept is None:
            continue
        if oracles.ticked_at_base(plan.rel, box.sig):
            return True
        at = oracles.done_commit_of(plan.rel, box.sig) or commit
        for row in matching_rows(rows, plan.rel, box.sig, t, accept):
            if not oracles.judge_row(row, at):
                return True
    return False


def owed_targets(
    plan: Plan,
    rows: list[dict[str, Any]],
    commit: str,
    oracles: Oracles,
    resolvers: tuple[Callable[[Plan], tuple[bool, str]], Callable[[Plan], tuple[bool, str]]],
    baseline: object,
) -> list[str]:
    """The declared targets of one plan this branch finished in `commit` that have no valid receipt: LP6's per-plan judgement, which `finish_findings` words and `--owed` prints. [] when the finish is not after `baseline`, a `Ruling:` names the live-proof waiver, or the plan declares no target (a missing line and a `none` are judged by `finish_findings` itself, since neither owes a receipt for a target)."""
    if not PI.after_baseline(baseline, oracles.date_of(commit) if commit else ""):
        return []
    if ruling_waives(plan, resolvers[0]):
        return []
    proof = plan.header.live_proof
    if proof is None or proof.none:
        return []
    return [t for t in proof.targets if not _has_receipt(plan, t, rows, commit, oracles)]


def finish_findings(
    finished: Iterable[tuple[str, str]],
    plans: dict[str, Plan],
    rows: list[dict[str, Any]],
    baseline: object,
    oracles: Oracles,
    resolvers: tuple[Callable[[Plan], tuple[bool, str]], Callable[[Plan], tuple[bool, str]]],
    tally: dict[str, int] | None = None,
) -> list[Finding]:
    """LP6 over the (rel, finishing commit) pairs of plans this branch finished. `resolvers` is (the `Ruling:` resolver, the `none` waiver resolver)."""
    resolve_ruling, resolve_waiver = resolvers
    out: list[Finding] = []
    tally = {} if tally is None else tally
    for rel, commit in finished:
        plan = plans.get(rel)
        if plan is None or not plan.touched:
            continue
        _bump(tally, "finished")
        if not PI.after_baseline(baseline, oracles.date_of(commit) if commit else ""):
            continue
        _bump(tally, "finished_bound")
        if ruling_waives(plan, resolve_ruling):
            continue
        proof = plan.header.live_proof
        if proof is None:
            out.append(
                Finding(
                    "LP6",
                    rel,
                    "finished in %s touching %s with no valid Live-Proof line"
                    % (commit[:12], ", ".join(sorted(plan.touched))),
                )
            )
            continue
        if proof.none:
            ok, why = resolve_waiver(plan)
            if not ok:
                out.append(
                    Finding(
                        "LP6",
                        rel,
                        "finished in %s under an unresolved none: %s" % (commit[:12], why),
                    )
                )
            continue
        out.extend(
            Finding(
                "LP6",
                rel,
                "finished in %s without a valid receipt for its declared target %s; move its "
                "LP box back into this plan byte-identical, then worklist.py --live-proof <me> "
                "%s <sig> --write --tick in the same commit, or close under a Ruling: naming "
                "the live-proof waiver" % (commit[:12], target, rel),
            )
            for target in owed_targets(plan, rows, commit, oracles, resolvers, baseline)
        )
    return out


def finished_on_branch(
    base_plans: dict[str, Any],
    head_plans: dict[str, Any],
    is_finished: Callable[[dict[str, Any], str], bool],
) -> list[str]:
    """Head rels (non-stub rows) whose plan identity is finished at head and was not finished, or absent, at the base.

    A plan with every box ticked at the base is finished there too, whatever its Status says. Its LP boxes were judged by LP4 and LP5 when they were ticked, and RF asks for the close-out on the next branch after the merge, by which time surface code has moved and rewritten heads have lost their successor, so judging the close-out as a new finish refused the documented path (PR 602's eight plans, 2026-11-03).
    """
    base_by: dict[str, bool] = {}
    for rel, row in (base_plans or {}).items():
        if isinstance(row, dict) and row.get("status") != D.STUB_STATUS:
            ticked = row.get("open") == 0 and bool(row.get("done"))
            base_by[identity(rel)] = (
                base_by.get(identity(rel), False) or ticked or is_finished(row, rel)
            )
    return [
        rel
        for rel, row in sorted((head_plans or {}).items())
        if isinstance(row, dict)
        and row.get("status") != D.STUB_STATUS
        and is_finished(row, rel)
        and not base_by.get(identity(rel), False)
    ]


def first_of_latest_run(
    history: list[tuple[str, dict[str, Any]]], pred: Callable[[dict[str, Any]], bool]
) -> str:
    """The first commit of the latest unbroken run of `history` (oldest first) that satisfies `pred`, the `wl_planrec.done_commit` rule, or "" when the newest does not."""
    start = ""
    for commit, doc in history:
        start = (start or commit) if pred(doc) else ""
    return start


# ----------------------------------------------------------------------------- git and the tree


#: Answers of the readings `surfaces.pinned` accepts, by repository and arguments, "not an ancestor" included. Any other failure is asked again.
_PINNED: dict[tuple[str, tuple[str, ...]], str | None] = {}


def _git(root: pathlib.Path, *args: str) -> str | None:
    key = (str(root), args) if S.pinned(args) else None
    if key is not None and key in _PINNED:
        return _PINNED[key]
    r = subprocess.run(
        ["git", "-C", str(root), "-c", "core.quotePath=false", *args],
        capture_output=True,
        text=True,
        check=False,
        env=wl_core.commit_only_env(args),
    )
    out = r.stdout if r.returncode == 0 else None
    if key is not None and (out is not None or (args[0] == "merge-base" and r.returncode == 1)):
        _PINNED[key] = out
    return out


def load_plans(root: pathlib.Path, finished_states: Iterable[str]) -> dict[str, Plan]:
    out: dict[str, Plan] = {}
    states = frozenset(finished_states)
    for folder in D.PLAN_DIRS:
        try:
            names = sorted(p.name for p in (root / folder).iterdir())
        except OSError:
            continue
        for name in names:
            if not (name.startswith("PLAN-") and name.endswith(".md")):
                continue
            rel = "%s/%s" % (folder, name)
            try:
                text = (root / rel).read_text(encoding="utf-8", errors="replace")
            except OSError:
                continue
            out[rel] = make_plan(rel, text, states)
    return out


def added_dates(root: pathlib.Path) -> dict[str, str]:
    """{rel: author date of the first commit that added it} for every plan path git knows."""
    raw = (
        _git(
            root,
            "log",
            "--reverse",
            "--no-renames",
            "--diff-filter=A",
            "--format=%x00%aI",
            "--name-only",
            "--",
            D.PLANS_DIR,
        )
        or ""
    )
    out: dict[str, str] = {}
    when = ""
    for line in raw.splitlines():
        if line.startswith("\x00"):
            when = line[1:].strip()
        elif line.strip():
            out.setdefault(line.strip(), when)
    return out


def pending_migration(rel: str, added: dict[str, str], baseline: dt.date | None) -> bool:
    """A committed plan is in the V7 migration set only while baseline_at is unset (LP7 already reds that tree). Setting baseline_at is V7 landing, so from then on a missing line is LP1 on every plan, old or new. An uncommitted plan is new, so never pending."""
    return baseline is None and bool(added.get(rel, ""))


def base_of(root: pathlib.Path, explicit: str | None) -> str:
    if explicit:
        return (_git(root, "merge-base", "HEAD", explicit) or "").strip()
    if root.resolve() == REPO_ROOT.resolve():
        try:
            return importlib.import_module("rediacc_ci.quality.plan_boxes").base_ref() or ""
        except ImportError:
            return ""
    for ref in ("origin/main", "main"):
        got = (_git(root, "merge-base", "HEAD", ref) or "").strip()
        if got:
            return got
    return ""


def boxes_at(root: pathlib.Path, rev: str | None) -> dict[str, Any] | None:
    """The `plans` block of plan-boxes.json in the working tree (`rev` None) or at a commit."""
    if rev is None:
        try:
            raw: str | None = (root / BOXES_REL).read_text(encoding="utf-8")
        except OSError:
            return None
    else:
        raw = _git(root, "show", "%s:%s" % (rev, BOXES_REL))
    if raw is None:
        return None
    try:
        doc = json.loads(raw)
    except ValueError:
        return None
    plans = doc.get("plans") if isinstance(doc, dict) else None
    return plans if isinstance(plans, dict) else None


def branch_history(root: pathlib.Path, base: str) -> list[tuple[str, dict[str, Any]]]:
    out = []
    # One request for every version the walk below reads: in CI's `filter: blob:none` clone each `git show` was a fetch of its own, 249 of them, which outlived the test's limit.
    importlib.import_module("wl_review").prefetch_diff_blobs(root, "%s..HEAD" % base, BOXES_REL)
    listing = _git(root, "log", "--reverse", "--format=%H", "%s..HEAD" % base, "--", BOXES_REL)
    for sha in (listing or "").split():
        plans = boxes_at(root, sha)
        if plans is not None:
            out.append((sha, {"plans": plans}))
    return out


def trailer_commits(root: pathlib.Path, base: str) -> dict[tuple[str, str], list[str]] | None:
    """{(plan basename, sig8): [commit, oldest first]} for every commit in `base..HEAD` whose trailer block carries `Plan-Box: <plan>#<sig8>`, read by `wl_planbox.parse_plan_box` (the grammar of the lease hook and of land). None when git cannot list the range."""
    raw = _git(root, "log", "--reverse", "--format=%H%x00%B%x01", "%s..HEAD" % base)
    if raw is None:
        return None
    out: dict[tuple[str, str], list[str]] = {}
    for record in raw.split("\x01"):
        sha, sep, body = record.strip("\n").partition("\x00")
        if not sep:
            continue
        for box in PB.parse_plan_box(body).boxes:
            out.setdefault((box.plan, box.sig), []).append(sha)
    return out


def served_commits(
    trailers: dict[tuple[str, str], list[str]],
    plan: str,
    sig: str,
    commit: str,
    ancestor_fn: Callable[[str, str], bool],
) -> list[str]:
    """The commits up to `commit` a row for `plan`'s box `sig` must contain under the snapshot rule (lead ruling on PT8): the box's own `Plan-Box: <plan>#<sig>` commits when it has any; else, since an LP box proves its plan's code, every commit carrying `Plan-Box: <plan>#<any sig>`; [] when the plan has none, which leaves the digest rule judging. The ticking commit itself is never one: no receipt can contain the commit that ticks its box, so a tick carrying the box's own trailer neither counts as the box's code nor hides the plan's."""
    own = [c for c in trailers.get((plan, sig), []) if c != commit and ancestor_fn(c, commit)]
    if own:
        return own
    seen: set[str] = set()
    out: list[str] = []
    for (p, _s), shas in trailers.items():
        if p != plan:
            continue
        for c in shas:
            if c != commit and c not in seen and ancestor_fn(c, commit):
                seen.add(c)
                out.append(c)
    return out


def surface_shas(root: pathlib.Path, rng: str, names: list[str]) -> set[str] | None:
    """The commits in the git range `rng` that touch a path the inputs digest of `names` covers (a console path by `surfaces.selection`, or a selected submodule's gitlink). None for an unknown or empty surface list, or an unreadable range."""
    if not names or not all(n in S.MAP.surfaces for n in names):
        return None
    sel = S.selection(names)
    raw = _git(root, "log", "--no-renames", "--format=%x00%H", "--name-only", rng)
    if raw is None:
        return None
    out: set[str] = set()
    for chunk in raw.split("\x00")[1:]:
        lines = [line.strip() for line in chunk.splitlines() if line.strip()]
        if lines and any(f in sel.submodules or sel.covers(f) for f in lines[1:]):
            out.add(lines[0])
    return out


def surface_commits(root: pathlib.Path, old: str, new: str, names: list[str]) -> int | None:
    """How many commits in `old..new` touch a path the inputs digest of `names` covers (`surface_shas`): the `STALE-BY` count. None for an unknown surface or an unreadable range."""
    got = surface_shas(root, "%s..%s" % (old, new), names)
    return None if got is None else len(got)


def _ledger_rel() -> str:
    """The ledger's repo-relative path, for a finding's location. A function rather than a module name on purpose: the pre-bash guard block_live_proof_ledger_shell_write reads a name bound to the ledger path and then passed to `.append()` as a write to the ledger, and refuses to run this gate."""
    return "/".join(LT.LEDGER)


def read_rows(root: pathlib.Path) -> tuple[list[dict[str, Any]], list[Finding]]:
    rows: list[dict[str, Any]] = []
    bad: list[Finding] = []
    for entry in LT.read_ledger(LT.ledger_path(root)):
        if entry.row is None:
            bad.append(
                Finding(
                    "LP5",
                    _ledger_rel(),
                    "line %d is not a receipt row: %s" % (entry.lineno, entry.error),
                )
            )
        else:
            rows.append(entry.row)
    return rows, bad


# ----------------------------------------------------------------------------- waived VM ladders

OWED_VM = "OWED-VM"
CONFIRMED_VM = "CONFIRMED-VM"


def waiver_of(row: dict[str, Any]) -> str | None:
    """The `ASKED:` token a row's ladder was waived on, or None for a VM-admitted or unphased row."""
    ladder = row.get("ladder")
    waived = ladder.get("waived") if isinstance(ladder, dict) else None
    return waived if isinstance(waived, str) and waived else None


def vm_receipts(root: pathlib.Path) -> list[dict[str, Any]]:
    """Every VERIFIED, schema-valid `vm:check` receipt under `.ci/cache/vm-check/` (`vm_tier.receipt_files`: `receipt.json` and the `<tree>.json` archives), each once."""
    out: list[dict[str, Any]] = []
    for path in VT.receipt_files(root):
        try:
            parsed = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if (
            isinstance(parsed, dict)
            and not VT.validate(parsed)
            and parsed.get("status") == VT.VERIFIED
            and parsed not in out
        ):
            out.append(parsed)
    return out


def _ran(receipt: dict[str, Any]) -> frozenset[str]:
    phases = receipt.get("phases") or {}
    return frozenset(
        s for s in VT.SIDES if isinstance(phases.get(s), dict) and phases[s].get("ran")
    )


def row_phases(row: dict[str, Any], checks: dict[str, Any]) -> frozenset[str]:
    """The VM phases a row's ladder stands for: `live_tier.ladder_phases` of its known surfaces and its check."""
    names = row.get("surfaces")
    known = (
        [n for n in names if isinstance(n, str) and n in S.MAP.surfaces]
        if isinstance(names, list)
        else []
    )
    return LT.ladder_phases(known, checks.get(str((row.get("check") or {}).get("id"))))


def confirming_receipt(
    row: dict[str, Any],
    receipts: Iterable[dict[str, Any]],
    phases: frozenset[str],
    descends: Callable[[str, str], bool],
) -> dict[str, Any] | None:
    """The first VERIFIED receipt that ran every phase in `phases` and covers the row: its tree is the row's `ladder.head_tree`, or its head descends from the row's head. None when no receipt confirms the waiver."""
    tree = (row.get("ladder") or {}).get("head_tree")
    head = str(row.get("head") or "")
    for receipt in receipts:
        if receipt.get("status") != VT.VERIFIED or not phases <= _ran(receipt):
            continue
        if (tree and receipt.get("tree") == tree) or descends(head, str(receipt.get("head") or "")):
            return receipt
    return None


def waiver_notes(
    rows: Iterable[dict[str, Any]],
    receipts: list[dict[str, Any]],
    checks: dict[str, Any],
    descends: Callable[[str, str], bool],
) -> tuple[list[str], dict[str, int]]:
    """(advisory lines, counts) for every waived row: CONFIRMED-VM naming the receipt, or OWED-VM naming what would confirm it."""
    notes: list[str] = []
    counts = {"waived": 0, "confirmed": 0, "owed_vm": 0, "vm_receipts": len(receipts)}
    for row in rows:
        waived = waiver_of(row)
        if waived is None:
            continue
        counts["waived"] += 1
        name = "%s %s %s" % (row.get("id"), row.get("plan"), row.get("target"))
        tree = str((row.get("ladder") or {}).get("head_tree") or row.get("tree") or "")
        phases = row_phases(row, checks)
        hit = confirming_receipt(row, receipts, phases, descends)
        if hit is not None:
            counts["confirmed"] += 1
            notes.append(
                "%s %s: waived %s, confirmed by VERIFIED vm:check %s (tree %s)"
                % (CONFIRMED_VM, name, waived, hit.get("runId"), str(hit.get("tree"))[:12])
            )
            continue
        counts["owed_vm"] += 1
        notes.append(
            "%s %s: recorded with the VM ladder waived (%s) at tree %s; no VERIFIED vm:check "
            "receipt that ran the %s phase(s) for that tree or a descendant of head %s among the "
            "%d on this machine (.ci/cache/vm-check/, gitignored). Run `npm run vm:check` from "
            "that head or a later one"
            % (
                OWED_VM,
                name,
                waived,
                tree[:12],
                ", ".join(sorted(phases)) or "no",
                str(row.get("head") or "")[:12],
                len(receipts),
            )
        )
    return notes, counts


def descends_in(
    root: pathlib.Path, successor_of: Callable[[str], str | None] | None
) -> Callable[[str, str], bool]:
    """`descends(old, new)`: `new` is `old` or a descendant of it in the checkout at `root`; an `old` a rebase rewrote is re-resolved through `successor_of` first."""

    def descends(old: str, new: str) -> bool:
        if not old or not new:
            return False
        if _git(root, "cat-file", "-e", old) is None and successor_of is not None:
            old = successor_of(old) or old
        return _git(root, "merge-base", "--is-ancestor", old, new) is not None

    return descends


# ----------------------------------------------------------------------------- the run


@dataclasses.dataclass
class Context:
    root: pathlib.Path
    view: MapView
    plans: dict[str, Plan]
    rows: list[dict[str, Any]]
    states: dict[str, dict[str, str]] = dataclasses.field(default_factory=dict)
    # The `STALE-BY` advisories the snapshot rule raised while LP4 to LP6 judged, each once.
    advisories: list[str] = dataclasses.field(default_factory=list)
    # The ids of the rows the snapshot rule judged (their box has a Plan-Box commit), so the summary shows the rule ran.
    snapshot_rows: set[str] = dataclasses.field(default_factory=set)
    # (row id, ticking commit) of every row admitted as `STALE-BY`, by the snapshot rule or as the no-Plan-Box warning: what `Oracles.stale_of` answers.
    stale: set[tuple[str, str]] = dataclasses.field(default_factory=set)

    def advise(self, line: str) -> None:
        if line not in self.advisories:
            self.advisories.append(line)

    def item_states(self) -> dict[str, str]:
        if "s" not in self.states:
            self.states["s"] = PF.store_item_states(str(self.root))
        return self.states["s"]

    def resolve_waiver(self, plan: Plan) -> tuple[bool, str]:
        return D.resolve_live_proof_waiver(
            str(self.root), plan.rel, plan.header.live_proof, self.item_states()
        )

    def resolve_ruling(self, plan: Plan) -> tuple[bool, str]:
        return PF.resolve_ruling(str(self.root), plan.rel, plan.text, self.item_states())


def _attests(ident: str, sig: str) -> Callable[[dict[str, Any]], bool]:
    """Whether a plan-boxes document records `sig` done for the plan `ident`, by identity, the way matching_rows and finished_on_branch read a plan: keyed on the path, a plan ticked and then moved to `_done/` on one branch named the move as its tick."""

    def attests(doc: dict[str, Any]) -> bool:
        return any(
            identity(r) == ident and isinstance(v, dict) and sig in (v.get("done_sigs") or [])
            for r, v in (doc.get("plans") or {}).items()
        )

    return attests


def _transition_oracles(
    ctx: Context, base: str, history: Callable[[], list], base_plans: dict[str, Any]
) -> Oracles:
    root = ctx.root
    checks = ctx.view.checks or LT.registry()
    successor_of = SUCC.lazy_successor_of(str(root), base, importlib.import_module("wl_planrec"))

    def done_commit_of(rel: str, sig: str) -> str:
        return first_of_latest_run(history(), _attests(identity(rel), sig))

    def ticked_at_base(rel: str, sig: str) -> bool:
        # Ticked at the base and never reopened on the branch: the tick, and its receipt, belong to the branch that made it. A box reopened and ticked again here is judged.
        attests = _attests(identity(rel), sig)
        if not attests({"plans": base_plans}):
            return False
        h = history()
        return not h or first_of_latest_run(h, attests) == h[0][0]

    def date_of(commit: str) -> str:
        # The author date, which a rebase keeps: the committer date would move every tick on a rebased branch past baseline_at.
        return (_git(root, "log", "-1", "--format=%aI", commit) or "").strip()

    def inputs_at(commit: str, names: list[str]) -> str | None:
        if not all(n in S.MAP.surfaces for n in names):
            return None
        tree = (_git(root, "rev-parse", "%s^{tree}" % commit) or "").strip()
        return S.inputs(root, tree, names) if tree else None

    def ancestor(a: str, b: str) -> bool:
        return bool(a) and _git(root, "merge-base", "--is-ancestor", a, b) is not None

    def validate(row: dict[str, Any]) -> list[str]:
        return LT.validate_row(row, checks=checks, root=root, successor_of=successor_of)

    memo: dict[str, dict[tuple[str, str], list[str]] | None] = {}

    def box_commits(row: dict[str, Any], commit: str) -> list[str] | None:
        # An unreadable range is None, never "no trailer commit": judge_row keeps the stricter digest rule for it, so a failed read never admits a drifted row as a warning.
        if "t" not in memo:
            memo["t"] = trailer_commits(root, base)
        trailers = memo["t"]
        if trailers is None:
            return None
        got = served_commits(
            trailers,
            str(row.get("plan") or "").rsplit("/", 1)[-1],
            str(row.get("box") or ""),
            commit,
            ancestor,
        )
        if got:
            ctx.snapshot_rows.add(str(row.get("id")))
        return got

    def stale_by(old: str, new: str, names: list[str]) -> int | None:
        return surface_commits(root, old, new, names)

    touched: dict[tuple[str, ...], set[str] | None] = {}

    def touches(sha: str, names: list[str]) -> bool:
        # The branch's surface commits per surface list, read once. An unknown surface list or an unreadable range touches everything, which keeps the stricter containment judging.
        key = tuple(sorted(names))
        if key not in touched:
            touched[key] = surface_shas(root, "%s..HEAD" % base, list(key))
        got = touched[key]
        return got is None or sha in got

    def judge(row: dict[str, Any], commit: str) -> list[str]:
        raised: list[str] = []

        def advise(line: str) -> None:
            raised.append(line)
            ctx.advise(line)

        problems = judge_row(
            row,
            commit,
            validate=validate,
            successor_of=successor_of,
            ancestor_fn=ancestor,
            inputs_at=inputs_at,
            box_commits=box_commits,
            stale_by=stale_by,
            advise=advise,
            touches=touches,
        )
        if raised and not problems:
            ctx.stale.add((str(row.get("id")), commit))
        return problems

    def stale_of(row: dict[str, Any], commit: str) -> bool:
        return (str(row.get("id")), commit) in ctx.stale

    return Oracles(done_commit_of, date_of, judge, ticked_at_base, stale_of)


def _skip_finding(why: str) -> Finding:
    return Finding(
        "LP7",
        BOXES_REL,
        "LP4 to LP6 did not run (%s), so a green would mean nothing; fetch the base "
        "(CI needs fetch-depth 0 and GITHUB_BASE_REF) or pass --base <ref>" % why,
    )


def is_finished(row: dict[str, Any], rel: str) -> bool:
    """A plan-boxes row is finished by its Status or by sitting in a finished folder."""
    return row.get("status") in PF.FINISHED_STATES or rel.rsplit("/", 1)[0] in FINISHED_FOLDERS


def finished_pairs(
    base_plans: dict[str, Any],
    head_plans: dict[str, Any],
    history: Callable[[], list[tuple[str, dict[str, Any]]]],
) -> list[tuple[str, str]]:
    """[(head rel, finishing commit)] for every plan this branch finished: the commit is the first of the latest unbroken run of branch commits in which the plan's identity reads finished ("" when the finish is uncommitted)."""
    pairs = []
    for rel in finished_on_branch(base_plans, head_plans, is_finished):
        ident = identity(rel)

        def done(doc: dict[str, Any], ident: str = ident) -> bool:
            return any(
                identity(r) == ident
                and isinstance(v, dict)
                and v.get("status") != D.STUB_STATUS
                and is_finished(v, r)
                for r, v in (doc.get("plans") or {}).items()
            )

        pairs.append((rel, first_of_latest_run(history(), done)))
    return pairs


@dataclasses.dataclass
class Branch:
    """What LP4 to LP6 read from git: the merge-base, plan-boxes.json at it and at HEAD, and the memoised branch history."""

    base: str
    base_plans: dict[str, Any]
    head_plans: dict[str, Any]
    history: Callable[[], list[tuple[str, dict[str, Any]]]]


def branch_of(root: pathlib.Path, base_override: str | None) -> Branch | str:
    """The Branch, or the reason LP4 to LP6 cannot run (no merge-base, or plan-boxes.json unreadable)."""
    base = base_of(root, base_override)
    if not base:
        return "no merge-base to judge transitions against"
    head_plans = boxes_at(root, None)
    base_plans = boxes_at(root, base)
    if head_plans is None or base_plans is None:
        where = "HEAD" if head_plans is None else base[:12]
        return "%s is unreadable at %s" % (BOXES_REL, where)
    memo: dict[str, list] = {}

    def history() -> list[tuple[str, dict[str, Any]]]:
        if "h" not in memo:
            memo["h"] = branch_history(root, base)
        return memo["h"]

    return Branch(base, base_plans, head_plans, history)


def transitions(
    ctx: Context, base_override: str | None, handover: bool = False
) -> tuple[list[Finding], str]:
    """LP4 to LP6 and the summary line that says what they judged (or why they did not run); with `handover`, the handover rule too (D6), judged against HEAD as the handed-over head, and its own summary line."""
    branch = branch_of(ctx.root, base_override)
    # A skip is a finding, never a green: with no base LP4 to LP6 judge nothing, and every tick on the branch would pass unchecked.
    if isinstance(branch, str):
        return [_skip_finding(branch)], "SKIPPED: " + branch
    base, base_plans, head_plans, history = (
        branch.base,
        branch.base_plans,
        branch.head_plans,
        branch.history,
    )
    oracles = _transition_oracles(ctx, base, history, base_plans)
    tally: dict[str, int] = {}
    judged = PI.moved_to_done(base_plans, head_plans)
    found = tick_findings(
        judged, ctx.plans, ctx.rows, ctx.view.baseline_at, oracles, tally, ctx.advise
    )
    pairs = finished_pairs(base_plans, head_plans, history)
    found += finish_findings(
        pairs,
        ctx.plans,
        ctx.rows,
        ctx.view.baseline_at,
        oracles,
        (ctx.resolve_ruling, ctx.resolve_waiver),
        tally,
    )
    head = ""
    if handover:
        handed, head = _handover(ctx, base, judged, oracles, tally)
        found += handed
    line = (
        "base %s: %d box(es) closed on the branch, %d LP box(es) among them, %d bound after %s, "
        "%d superseded with no receipt (advisory); %d surface plan(s) finished, %d bound; %d row(s) judged by the snapshot rule, "
        "%d %s advisory(ies), %d of them for a plan with no Plan-Box commit (ruling %s)"
        % (
            base[:12],
            len(judged),
            tally.get("lp_closed", 0),
            tally.get("lp_bound", 0),
            ctx.view.baseline_at,
            tally.get("lp_superseded", 0),
            tally.get("finished", 0),
            tally.get("finished_bound", 0),
            len(ctx.snapshot_rows),
            sum(a.startswith(STALE_BY) for a in ctx.advisories),
            STALE_BY,
            sum(NO_PLAN_BOX in a for a in ctx.advisories),
            NO_PLAN_BOX_RULING,
        )
    )
    if handover:
        line += "\n  handover: %d ticked LP box(es) judged, %d %s, %d owed (head %s)" % (
            tally.get("handover_judged", 0),
            tally.get("handover_stale", 0),
            STALE_BY,
            tally.get("handover_owed", 0),
            head[:12],
        )
    return found, line


def _handover(
    ctx: Context,
    base: str,
    judged: list[tuple[str, str]],
    oracles: Oracles,
    tally: dict[str, int],
) -> tuple[list[Finding], str]:
    """The handover rule wired to git: HEAD is the handed-over head, `descends_in` (through the rebase successor map) reads "at the head or a descendant", and `live_tier.validate_row` judges a re-proof row's envelope the way LP5 judges any row."""
    root = ctx.root
    head = (_git(root, "rev-parse", "HEAD") or "").strip()
    if not head:
        return [
            Finding("LP7", BOXES_REL, "--handover cannot read HEAD, so no head is handed over")
        ], ""
    successor_of = SUCC.lazy_successor_of(str(root), base, importlib.import_module("wl_planrec"))
    checks = ctx.view.checks or LT.registry()
    descends = descends_in(root, successor_of)

    def validate(row: dict[str, Any]) -> list[str]:
        return LT.validate_row(row, checks=checks, root=root, successor_of=successor_of)

    # Every owed box of one target and check asks each row the same question, and each answer costs git reads (a `git log --name-only` over the row's head..HEAD), so each is read once: unmemoised, the walk read the same range once per owed box per row, and the no-Plan-Box warning made many more boxes owed at once.
    same: dict[tuple[str, str, tuple[str, ...]], bool] = {}
    answers: dict[tuple[int, str, str, tuple[str, ...]], bool] = {}

    def unchanged(old: str, new: str, names: list[str]) -> bool:
        # An unknown surface or an unreadable range is None, never 0, so it does not clear.
        key = (old, new, tuple(names))
        if key not in same:
            same[key] = surface_commits(root, old, new, names) == 0
        return same[key]

    def reproved(row: dict[str, Any], target: str, accept: Any) -> bool:
        key = (id(row), target, str(accept.check), tuple(str(a) for a in accept.args))
        if key not in answers:
            answers[key] = reproves(
                row,
                target,
                accept,
                validate=validate,
                descends=descends,
                head=head,
                unchanged=unchanged,
            )
        return answers[key]

    found = handover_findings(
        judged, ctx.plans, ctx.rows, ctx.view.baseline_at, oracles, reproved, head, tally
    )
    return found, head


def github_wait_judged(
    plans: Iterable[Plan], view: MapView, enforce: bool
) -> tuple[list[Finding], list[str], int]:
    """(findings, advisories, count) of LP8 over every live plan's open boxes. With `enforce` False each finding is an `ADVISORY LP8` line instead (see the module docstring)."""
    found = [
        Finding(code, plan.rel, msg)
        for plan in plans
        if plan.live
        for code, msg in D.github_wait_findings(plan.text, view.github_waits, view.local_runners)
    ]
    if enforce:
        return found, [], len(found)
    return [], ["ADVISORY %s" % f for f in found], len(found)


def evaluate(
    root: pathlib.Path,
    view: MapView,
    base_override: str | None,
    enforce_lp8: bool = LP8_ENFORCED,
    handover: bool = False,
) -> tuple[list[Finding], list[str], dict[str, Any]]:
    plans = load_plans(root, PF.FINISHED_STATES)
    live = [p for p in plans.values() if p.live]
    if not live:
        raise CannotRunError(
            "zero live plans parsed under %s; a tree with no live plan is not a clean one"
            % (root / D.PLANS_DIR)
        )
    rows, bad_lines = read_rows(root)
    ctx = Context(root, view, plans, rows)
    findings = map_findings(view) + bad_lines
    notes: list[str] = []
    baseline = parse_baseline(view.baseline_at)
    required = [p for p in live if p.required]
    hits = plainly_hit(live, surface_prefixes()) if view.live_of else 0
    if not required and hits:
        findings.append(
            Finding(
                "LP7",
                D.PLANS_DIR,
                "zero required plans derived, yet %d live plan(s) name surface paths in Owns; "
                "the surface reading stopped matching" % hits,
            )
        )
    added = added_dates(root)
    for plan in required:
        pending = pending_migration(plan.rel, added, baseline)
        found, more = header_findings(plan, view.live_of, pending, ctx.resolve_waiver)
        findings.extend(found)
        notes.extend(more)
        findings.extend(box_findings(plan, view.checks, view.live_of))
    lp8_found, lp8_notes, lp8_count = github_wait_judged(live, view, enforce_lp8)
    findings.extend(lp8_found)
    notes.extend(lp8_notes)
    # A conditional box with no `Trigger:` sub-line (PLAN-box-lease-binding.md D6), advisory: the grammar is `wl_plandeps.contingency_findings`.
    notes.extend(
        "ADVISORY %s %s: %s" % (code, plan.rel, msg)
        for plan in live
        for code, msg in D.contingency_findings(plan.text)
    )
    moved, line = transitions(ctx, base_override, handover)
    findings.extend(moved)
    notes.extend(ctx.advisories)
    base = base_of(root, base_override)
    successor_of = (
        SUCC.lazy_successor_of(str(root), base, importlib.import_module("wl_planrec"))
        if base
        else None
    )
    waived_notes, waived = waiver_notes(
        rows, vm_receipts(root), view.checks or LT.registry(), descends_in(root, successor_of)
    )
    notes.extend(waived_notes)
    stats: dict[str, Any] = {
        "plans": len(plans),
        "live": len(live),
        "required": len(required),
        "plainly": hits,
        "rows": len(rows),
        "baseline_at": view.baseline_at,
        "pending": sum(n.startswith("PENDING") for n in notes),
        "transitions": line,
        "lp8": lp8_count,
        "lp8_mode": "enforced" if enforce_lp8 else "advisory until PLAN-local-first-delivery L4",
        **waived,
    }
    return findings, notes, stats


def owed(
    root: pathlib.Path, view: MapView, base_override: str | None, rel: str
) -> list[tuple[str, str]]:
    """[(plan rel, target)] LP6 owes for the plan whose identity is `rel`'s: plans, rows and the map read the way `evaluate` reads them, then only the LP6 half. CannotRunError when LP6 cannot run, since an empty answer there would read as "nothing owed"."""
    plans = load_plans(root, PF.FINISHED_STATES)
    if not plans:
        raise CannotRunError("zero plans parsed under %s" % (root / D.PLANS_DIR))
    rows, _bad = read_rows(root)
    ctx = Context(root, view, plans, rows)
    branch = branch_of(root, base_override)
    if isinstance(branch, str):
        raise CannotRunError("LP6 cannot run (%s)" % branch)
    oracles = _transition_oracles(ctx, branch.base, branch.history, branch.base_plans)
    ident = identity(rel)
    out: list[tuple[str, str]] = []
    for head_rel, commit in finished_pairs(branch.base_plans, branch.head_plans, branch.history):
        plan = plans.get(head_rel)
        if identity(head_rel) != ident or plan is None or not plan.touched:
            continue
        out.extend(
            (head_rel, target)
            for target in owed_targets(
                plan,
                rows,
                commit,
                oracles,
                (ctx.resolve_ruling, ctx.resolve_waiver),
                view.baseline_at,
            )
        )
    return out


# ----------------------------------------------------------------------------- selftest

_HEAD = (
    "# PLAN: fixture\n\nStatus: in-progress\nOwner: cafe0000\n"
    "Depends-On: no-dep -- a fixture plan that stands alone\nPriority: P2\n"
    "Concurrency: parallel\nOwns: %s\n%s\n## Tasks\n\n%s"
)
_GOOD_BOX = "- [ ] LP-bench [live] the bench smoke\n  - Accept: `live-proof bench account-smoke`\n"
_ACCOUNT = "Live-Proof: bench -- the account surface runs on bench"
_NONE = "Live-Proof: none -- no live run is owed here, ruling #deadbeef"
_RENET = "Live-Proof: hostinger -- renet runs on hostinger"
_FX = "agent/plans/PLAN-fx.md"
_FX_DONE = "agent/plans/_done/PLAN-fx.md"
_BASE = "2026-10-28"
_C = "c" * 40
# Fixture Owns paths are assembled from these roots so no whole dead path literal sits in this file for `test_gate_paths_exist` (Tier B) to resolve against the real tree.
_ACCOUNT_DIR = "private/account"
_RENET_DIR = "private/renet"
_CLI_DIR = "packages/cli"
_ACCOUNT_X = _ACCOUNT_DIR + "/src/x.ts"
_RENET_X = _RENET_DIR + "/pkg/x.go"


def _fixture(
    owns: str = _ACCOUNT_X,
    proof: str | None = _ACCOUNT,
    boxes: str = _GOOD_BOX,
    rel: str = _FX,
    status: str = "in-progress",
    extra: str = "",
) -> Plan:
    text = (_HEAD % (owns, proof or "", boxes)).replace(
        "Status: in-progress\nOwner: cafe0000\n",
        "Status: %s\nOwner: cafe0000\n%s" % (status, extra),
    )
    return make_plan(rel, text, PF.FINISHED_STATES)


def _complete_map() -> dict[str, Any]:
    """The committed map plus a bench www check and a baseline, so the negative LP7 control has a map with every surface covered."""
    raw = json.loads(S.MAP_PATH.read_text(encoding="utf-8"))
    raw["tiers"]["live"]["baseline_at"] = _BASE
    raw["tiers"]["live"]["checks"]["www-smoke"] = {
        "targets": ["bench"],
        "surfaces": ["www"],
        "deploy": "unrecorded",
        "what": "fixture",
        "steps": [{"id": "root", "argv": ["curl", "-fsS", "{origin}/"]}],
    }
    return raw


def _codes(findings: Iterable[Finding]) -> list[str]:
    return sorted({f.code for f in findings})


def _ok(_plan: Plan) -> tuple[bool, str]:
    return True, "ok"


def _refused(_plan: Plan) -> tuple[bool, str]:
    return False, "`Live-Proof: none` cites #deadbeef, which is not an item in the worklist store"


class _Suite:
    def __init__(self) -> None:
        self.c = controls.Controls("check_plan_live_proof", CONTROL_FLOOR)
        full = map_view(_complete_map())
        self.full = full
        self.live_of = full.live_of
        self.checks = full.checks

    def lp13(self, plan: Plan, pending: bool = False, waiver=_ok) -> list[Finding]:
        found, _notes = header_findings(plan, self.live_of, pending, waiver)
        return found + box_findings(plan, self.checks, self.live_of)

    def has(self, label: str, plan: Plan, code: str, **kw: Any) -> None:
        self.c.check(label, code in _codes(self.lp13(plan, **kw)), True)

    def only(self, label: str, plan: Plan, codes: list[str]) -> None:
        self.c.check(label, _codes(self.lp13(plan)), codes)

    def map_rules(self) -> None:
        c = self.c
        c.check("complete map: no LP7", _codes(map_findings(self.full)), [])
        raw = _complete_map()
        del raw["tiers"]["live"]["checks"]["www-smoke"]
        c.truthy(
            "a surface with an admissible target and no check is LP7",
            any(
                "surface www admits target bench" in f.message for f in map_findings(map_view(raw))
            ),
        )
        c.truthy("empty map is LP7", "LP7" in _codes(map_findings(map_view({}))))
        c.truthy("non-object map is LP7", "LP7" in _codes(map_findings(map_view([1, 2]))))
        raw = _complete_map()
        raw["tiers"]["live"]["baseline_at"] = None
        c.truthy(
            "unset baseline_at is LP7",
            any("baseline_at" in f.message for f in map_findings(map_view(raw))),
        )
        raw = _complete_map()
        raw["tiers"]["live"]["checks"] = {}
        c.truthy(
            "empty registry is LP7",
            any("registry" in f.message for f in map_findings(map_view(raw))),
        )
        c.check("parse_baseline reads a date", parse_baseline(_BASE), dt.date(2026, 10, 28))
        c.check("parse_baseline refuses junk", parse_baseline("soon"), None)
        pre = surface_prefixes()
        c.truthy("surface prefixes are derived from the map", "private/renet/cmd/" in pre)
        c.check("plainly_hit counts a surface-path Owns", plainly_hit([_fixture()], pre), 1)
        c.check("plainly_hit ignores docs Owns", plainly_hit([_fixture(owns="docs/x.md")], pre), 0)

    def lp8(self) -> None:
        c = self.c
        raw = _complete_map()
        del raw["tiers"]["live"]["github_waits"]
        c.truthy(
            "a map with no github_waits is LP7",
            any("github_waits" in f.message for f in map_findings(map_view(raw))),
        )

        def judged(boxes: str, enforce: bool = True) -> tuple[list[str], int]:
            plan = _fixture(owns="docs/x.md", proof=None, boxes=boxes)
            found, notes, count = github_wait_judged([plan], self.full, enforce)
            return (_codes(found) if enforce else notes), count

        wait = "- [ ] T9 the edge check after the merge\n"
        why = " -- only the CD pipeline deploys the edge channel"
        c.check("an untagged after-the-merge box is LP8", judged(wait), (["LP8"], 1))
        c.check(
            "the same box tagged in a (corrected ...) line passes",
            judged(wait + "  (corrected 2026-11-12, R2) GitHub-only: CD" + why + ")\n"),
            ([], 0),
        )
        c.check(
            "a Local-route correction naming a runner passes",
            judged(wait + "  (corrected 2026-11-12, R2) Local-route: deploy-bench" + why + "\n"),
            ([], 0),
        )
        c.check(
            "a route naming no known runner is LP8",
            judged(wait + "  (corrected 2026-11-12) Local-route: nowhere" + why + "\n"),
            (["LP8"], 1),
        )
        c.check(
            "a why under 20 characters is LP8",
            judged(wait + "  (corrected 2026-11-12) GitHub-only: CD -- edge only\n"),
            (["LP8"], 1),
        )
        c.check(
            "an unknown kind is LP8",
            judged(wait + "  (corrected) GitHub-only: later" + why + "\n"),
            (["LP8"], 1),
        )
        c.check(
            "a tag on a plain continuation line does not count",
            judged(wait + "  GitHub-only: CD" + why + "\n"),
            (["LP8"], 1),
        )
        c.check("a ticked box is not judged", judged(wait.replace("[ ]", "[x]")), ([], 0))
        c.check("a box with no phrase passes", judged("- [ ] T9 deploy to bench\n"), ([], 0))
        c.check("`cd` in a command is not CD", judged("- [ ] T9 `cd packages/www`\n"), ([], 0))
        c.check(
            "a Needs: sub-line with a known value passes",
            judged("- [ ] T9 deploy to bench\n    Needs: bench-deploy\n"),
            ([], 0),
        )
        c.check(
            "a Needs: value outside the grammar is LP8",
            judged("- [ ] T9 deploy to bench\n    Needs: soon\n"),
            (["LP8"], 1),
        )
        c.check(
            "a Needs: value that contradicts a valid tag is LP8",
            judged(wait + "  (corrected 2026-11-18) GitHub-only: CD" + why + "\n    Needs: none\n"),
            (["LP8"], 1),
        )
        notes, count = judged(wait, enforce=False)
        c.check("advisory mode: no finding, one ADVISORY LP8 note", (count, len(notes)), (1, 1))
        c.truthy(
            "the advisory note names LP8", bool(notes) and notes[0].startswith("ADVISORY LP8 ")
        )

    def required_rules(self) -> None:
        c = self.c
        good = _fixture()
        c.truthy("account Owns make a plan required", good.required)
        c.check("account Owns touch account", sorted(good.touched), ["account"])
        c.falsy("docs-only Owns are not required", _fixture(owns="docs/x.md").required)
        c.falsy(
            "a test path is not a surface", _fixture(owns=_ACCOUNT_DIR + "/src/x.test.ts").required
        )
        c.falsy(
            "a bare submodule gitlink is not a surface", _fixture(owns="private/renet").required
        )
        c.truthy("renet build.sh is a surface", _fixture(owns="private/renet/build.sh").required)
        c.falsy("a finished plan is not required", _fixture(status="done").required)
        c.falsy("a _done plan is not required", _fixture(rel=_FX_DONE).required)

    def lp1(self) -> None:
        c = self.c
        self.only("healthy plan: no LP1-LP3", _fixture(), [])
        self.only("missing line on a new plan is LP1", _fixture(proof=None, boxes=""), ["LP1"])
        found, notes = header_findings(_fixture(proof=None, boxes=""), self.live_of, True, _ok)
        c.check("missing line on a pre-baseline plan: no finding", found, [])
        c.truthy(
            "missing line in the V7 window prints PENDING",
            any(n.startswith("PENDING") for n in notes),
        )
        emph = _fixture(proof="**Live-Proof**: bench -- the account surface runs on bench")
        c.truthy(
            "emphasised line is LP1 even when pending",
            "LP1" in _codes(header_findings(emph, self.live_of, True, _ok)[0]),
        )
        self.has("malformed line is LP1", _fixture(proof="Live-Proof: bench"), "LP1")
        self.has(
            "edge target is LP1",
            _fixture(proof="Live-Proof: edge -- the account surface runs on edge"),
            "LP1",
        )
        late = _fixture(proof=None).text.replace("## Tasks", _ACCOUNT + "\n\n## Tasks")
        self.has(
            "out-of-window line is LP1", make_plan(_FX, "\n" * 4 + late, PF.FINISHED_STATES), "LP1"
        )
        twice = _fixture(proof=_ACCOUNT + "\n" + _ACCOUNT)
        self.has("duplicated line is LP1", twice, "LP1")
        self.has(
            "rulingless none is LP1 (grammar)",
            _fixture(proof="Live-Proof: none -- no live run is owed for this plan", boxes=""),
            "LP1",
        )

    def lp2(self) -> None:
        c = self.c
        self.has(
            "hostinger on an account plan is LP2",
            _fixture(
                proof="Live-Proof: hostinger -- the account surface runs on hostinger", boxes=""
            ),
            "LP2",
        )
        both = _fixture(owns=_ACCOUNT_X + ", " + _RENET_X)
        c.truthy(
            "renet left uncovered is LP2",
            any(f.code == "LP2" and "renet" in f.message for f in self.lp13(both)),
        )
        self.has(
            "none with an unresolved ruling is LP2",
            _fixture(proof=_NONE, boxes=""),
            "LP2",
            waiver=_refused,
        )
        found, notes = header_findings(_fixture(proof=_NONE, boxes=""), self.live_of, False, _ok)
        c.check("none with a resolving ruling: no finding", found, [])
        c.truthy("none prints the ADVISORY line", any(n.startswith("ADVISORY") for n in notes))
        cli = _fixture(
            owns=_CLI_DIR + "/src/commands/x.ts",
            proof="Live-Proof: hostinger -- the cli runs against hostinger",
            boxes="- [ ] LP-hostinger [live] h\n  - Accept: live-proof hostinger renet-live\n",
        )
        self.only("cli covered by hostinger alone is fine", cli, [])

    def lp3(self) -> None:
        self.only("targets without an LP box is LP3", _fixture(boxes="- [ ] T1 code\n"), ["LP3"])
        self.only(
            "LP box without Accept is LP3", _fixture(boxes="- [ ] LP-bench [live] smoke\n"), ["LP3"]
        )
        self.only(
            "LP box without [live] is LP3",
            _fixture(boxes=_GOOD_BOX.replace(" [live]", "")),
            ["LP3"],
        )
        self.has(
            "Accept on another target is LP3",
            _fixture(boxes=_GOOD_BOX.replace("live-proof bench", "live-proof hostinger")),
            "LP3",
        )
        self.only(
            "an LP-benchm label takes its target from its Accept line",
            _fixture(boxes=_GOOD_BOX.replace("LP-bench ", "LP-benchm ")),
            [],
        )
        self.has(
            "control: an LP-benchm label accepting hostinger is LP3",
            _fixture(
                boxes=_GOOD_BOX.replace("LP-bench ", "LP-benchm ").replace(
                    "live-proof bench", "live-proof hostinger"
                )
            ),
            "LP3",
        )
        self.only(
            "a hollow check (cli-bench on account) is LP3",
            _fixture(boxes=_GOOD_BOX.replace("account-smoke", "cli-bench")),
            ["LP3"],
        )
        self.only(
            "a free argument is LP3",
            _fixture(boxes=_GOOD_BOX.replace("account-smoke", "account-smoke --x")),
            ["LP3"],
        )
        self.only(
            "two LP-bench boxes is LP3",
            _fixture(boxes=_GOOD_BOX + _GOOD_BOX.replace("smoke\n", "smoke again\n")),
            ["LP3"],
        )
        hbox = "- [ ] LP-hostinger [live] h\n  - Accept: live-proof hostinger renet-live\n"
        self.has("LP box for an undeclared target is LP3", _fixture(boxes=_GOOD_BOX + hbox), "LP3")
        self.has("LP box on a none plan is LP3", _fixture(proof=_NONE), "LP3")
        self.only(
            "LP-none box on a none plan is fine",
            _fixture(proof=_NONE, boxes="- [ ] LP-none: tooling only\n"),
            [],
        )
        renet = _RENET_X
        self.only(
            "renet-live with a registry machine is fine",
            _fixture(
                owns=renet,
                proof=_RENET,
                boxes=hbox.replace("renet-live", "renet-live machine=hostinger"),
            ),
            [],
        )
        self.only(
            "renet-live with an unknown machine is LP3",
            _fixture(
                owns=renet,
                proof=_RENET,
                boxes=hbox.replace("renet-live", "renet-live machine=nope"),
            ),
            ["LP3"],
        )
        self.only(
            "an unknown check id is LP7",
            _fixture(boxes=_GOOD_BOX.replace("account-smoke", "no-such-check")),
            ["LP7"],
        )

    def transitions(self) -> None:
        c = self.c
        good = _fixture()
        box = lp_boxes(good)[0][1]
        plans = {_FX: good}
        accept = LT.accept_of(good.text, box.line)
        row = {
            "plan": _FX,
            "box": box.sig,
            "target": "bench",
            "status": "VERIFIED",
            "dirty": False,
            "check": {"id": "account-smoke", "args": [], "rc": 0},
            "id": "lp-x",
        }
        self.row = row

        def oracles(
            date: str = "2026-10-29T10:00:00Z", problems: list[str] | None = None
        ) -> Oracles:
            def judge(_row: dict[str, Any], _commit: str) -> list[str]:
                return list(problems or [])

            def commit_of(_rel: str, _sig: str) -> str:
                return _C

            def date_of(_commit: str) -> str:
                return date

            return Oracles(commit_of, date_of, judge)

        self.oracles = oracles
        judged = [(_FX, box.sig)]
        c.truthy("matching_rows finds the row", matching_rows([row], _FX, box.sig, "bench", accept))
        c.truthy(
            "matching_rows follows a _done move",
            matching_rows([{**row, "plan": _FX_DONE}], _FX, box.sig, "bench", accept),
        )
        c.falsy(
            "matching_rows refuses a dirty row",
            matching_rows([{**row, "dirty": True}], _FX, box.sig, "bench", accept),
        )
        other = {**row, "check": {**row["check"], "id": "cli-bench"}}
        c.falsy(
            "matching_rows refuses another check",
            matching_rows([other], _FX, box.sig, "bench", accept),
        )
        c.check(
            "ticked after baseline with no row is LP4",
            _codes(tick_findings(judged, plans, [], _BASE, oracles())),
            ["LP4"],
        )
        c.check(
            "ticked after baseline with a valid row: silent",
            tick_findings(judged, plans, [row], _BASE, oracles()),
            [],
        )
        c.check(
            "ticked ON the baseline day: exempt",
            tick_findings(judged, plans, [], _BASE, oracles("2026-10-28T23:00:00Z")),
            [],
        )
        unc = Oracles(lambda _r, _s: "", lambda _c: "", lambda _r, _c: [])
        c.check("an uncommitted tick: exempt", tick_findings(judged, plans, [], _BASE, unc), [])
        c.check(
            "a non-LP box closing is not judged",
            tick_findings([(_FX, "00000000")], plans, [], _BASE, oracles()),
            [],
        )
        c.check(
            "a matching row with problems is LP5",
            _codes(tick_findings(judged, plans, [row], _BASE, oracles(problems=["bad id"]))),
            ["LP5"],
        )
        tally: dict[str, int] = {}
        tick_findings(judged, plans, [row], _BASE, oracles(), tally)
        c.check("the tally counts the bound box", tally.get("lp_bound"), 1)
        self.superseded(oracles)
        self.handover(judged, plans, row, oracles)

    def superseded(self, oracles: Callable[..., Oracles]) -> None:
        """A retired LP box owes no receipt (worklist #881a3569): SUPERSEDED, advisory, never LP4. The controls keep LP4 for a plain tick and for a correction that only narrows scope."""
        c = self.c
        ticked = _GOOD_BOX.replace("- [ ]", "- [x]")

        def judged_with(under: str) -> tuple[list[str], list[str], int]:
            plan = _fixture(boxes=ticked + under)
            sig = lp_boxes(plan)[0][1].sig
            notes: list[str] = []
            tally: dict[str, int] = {}
            found = tick_findings(
                [(_FX, sig)], {_FX: plan}, [], _BASE, oracles(), tally, notes.append
            )
            return _codes(found), [n.split()[0] for n in notes], tally.get("lp_superseded", 0)

        corrected = "    (corrected 2026-12-19, lead cafe0000) superseded by PLAN-y.md#dd264104.\n"
        dropped = "    (ticked) 2026-12-02 by cafe0000: superseded: dropped by ruling a29a1916d1\n"
        retired = "    (ticked) 2026-12-02T10:00:00Z by cafe0000: Retired with the old route\n"
        plain = "    (ticked) 2026-12-02 by cafe0000: the bench smoke passed\n"
        narrow = "    (corrected 2026-12-19, lead cafe0000) narrowed to one page.\n" + plain
        mention = "    (ticked) 2026-12-02 by cafe0000: passed; PLAN-y.md#1 is superseded\n"
        for label, under in (
            ("a superseding correction line", corrected),
            ("tick evidence opening with superseded", dropped),
            ("tick evidence opening with Retired", retired),
        ):
            c.check(
                "SU: %s is SUPERSEDED, not LP4" % label,
                judged_with(under),
                ([], [SUPERSEDED], 1),
            )
        for label, under in (
            ("a plain tick", plain),
            ("a correction that only narrows scope", narrow),
            ("tick evidence that only mentions another box's supersession", mention),
            ("no line under the box", ""),
        ):
            c.check("SU CONTROL: %s stays LP4" % label, judged_with(under), (["LP4"], [], 0))
        c.check(
            "SU CONTROL: the lines under the box keep its sig",
            len({lp_boxes(_fixture(boxes=ticked + u))[0][1].sig for u in ("", corrected, dropped)}),
            1,
        )

    def handover(
        self,
        judged: list[tuple[str, str]],
        plans: dict[str, Plan],
        row: dict[str, Any],
        oracles: Callable[..., Oracles],
    ) -> None:
        """The handover rule (D6): a closed box whose newest valid row is STALE-BY is a finding until a re-proof row exists; THE CONTROL is `stale_of` answering False, the plain run's judgement, which raises nothing."""
        c = self.c
        head = "e" * 40
        stale = dataclasses.replace(oracles(), stale_of=lambda _r, _c: True)

        def judge(rows: list[dict[str, Any]], o: Oracles, reproved: Any = None) -> list[Finding]:
            return handover_findings(
                judged, plans, rows, _BASE, o, reproved or (lambda _r, _t, _a: False), head
            )

        got = judge([row], stale)
        c.check("handover: a STALE-BY box with no re-proof is one finding", _codes(got), [HANDOVER])
        c.truthy(
            "handover: the finding names the target and the check",
            bool(got) and "target bench, check account-smoke" in got[0].message,
        )
        c.check("handover: a re-proof row clears it", judge([row], stale, lambda *_a: True), [])
        c.check(
            "control: a row judged like the plain run raises nothing", judge([row], oracles()), []
        )
        c.check(
            "handover: a box with no valid row is LP4/LP5's, not judged twice",
            judge([row], dataclasses.replace(stale, judge_row=lambda _r, _c: ["bad"])),
            [],
        )
        newer = {**row, "id": "lp-y", "at": "2026-10-30T00:00:00Z"}
        only_old = dataclasses.replace(stale, stale_of=lambda r, _c: r.get("id") == "lp-x")
        c.check("handover: only the newest row is judged", judge([row, newer], only_old), [])
        accept = LT.Accept("bench", "account-smoke", ())
        at = {**row, "head": head}

        def rep(r: dict[str, Any], descends: bool = True) -> bool:
            return reproves(
                r,
                "bench",
                accept,
                validate=lambda _r: [],
                descends=lambda _o, _n: descends,
                head=head,
            )

        c.truthy("reproves: a VERIFIED row at the head", rep(at))
        c.falsy("reproves: a row off the head's line", rep(at, descends=False))
        c.falsy("reproves: another target", rep({**at, "target": "hostinger"}))
        c.falsy("reproves: another check", rep({**at, "check": {**at["check"], "id": "cli-bench"}}))
        c.falsy("reproves: a dirty row", rep({**at, "dirty": True}))
        behind = {**at, "head": "f" * 40, "surfaces": ["account"]}

        def rep_behind(same: bool) -> bool:
            return reproves(
                behind,
                "bench",
                accept,
                validate=lambda _r: [],
                descends=lambda o, n: (o, n) == ("f" * 40, head),
                head=head,
                unchanged=lambda _o, _n, _s: same,
            )

        c.truthy("reproves: an ancestor head with no surface commit since", rep_behind(True))
        c.falsy("reproves: an ancestor head with surface code since", rep_behind(False))

    def judge(self) -> None:
        c = self.c
        c.truthy(
            "validate_row refuses a hand-written stub",
            LT.validate_row({"id": "lp-0", "schema": 1}, checks=self.checks),
        )
        base_kw: dict[str, Any] = {
            "validate": lambda _r: [],
            "successor_of": lambda s: s,
            "ancestor_fn": lambda _a, _b: True,
            "inputs_at": lambda _c, _n: "d" * 64,
        }
        row = {"head": "a" * 40, "surfaces": ["account"], "inputs": "d" * 64}
        c.check("judge_row: a clean row passes", judge_row(row, _C, **base_kw), [])
        c.truthy(
            "judge_row: head not an ancestor fires",
            judge_row(row, _C, **{**base_kw, "ancestor_fn": lambda _a, _b: False}),
        )
        c.truthy(
            "judge_row: inputs moved after the proof, with no trailer read, fires",
            judge_row(row, _C, **{**base_kw, "inputs_at": lambda _c, _n: "e" * 64}),
        )
        c.truthy(
            "judge_row: unreadable inputs at the tick fires",
            judge_row(row, _C, **{**base_kw, "inputs_at": lambda _c, _n: None}),
        )
        c.truthy(
            "judge_row: validate problems carry through",
            judge_row(row, _C, **{**base_kw, "validate": lambda _r: ["schema 9 is not 1"]}),
        )
        seen: list[str] = []

        def record(a: str, _b: str) -> bool:
            seen.append(a)
            return True

        judge_row(
            row, _C, **{**base_kw, "successor_of": lambda _s: "f" * 40, "ancestor_fn": record}
        )
        c.check("judge_row: a rewritten head is judged by its successor", seen, ["f" * 40])
        self.snapshot_rule(base_kw, row)
        self.argv_at_tree()

    def snapshot_rule(self, base_kw: dict[str, Any], row: dict[str, Any]) -> None:
        """LP5's snapshot rule (PLAN-proof-tree D5): a row whose head contains every Plan-Box commit of its box is admitted past a moved digest with one STALE-BY note; one missing commit refuses; a plan with no trailer commit is admitted past a moved digest with one STALE-BY warning (operator ruling ASKED:2026-12-20T06:00Z), while a trailer read that failed keeps the digest rule."""
        c = self.c
        box_c, late = "b" * 40, "9" * 40
        moved = {**base_kw, "inputs_at": lambda _c, _n: "e" * 64}

        def judged(contains: set[str], served: list[str]) -> tuple[list[str], list[str]]:
            notes: list[str] = []
            got = judge_row(
                row,
                _C,
                **{
                    **moved,
                    "ancestor_fn": lambda a, _b: a not in served or a in contains,
                    "box_commits": lambda _r, _c: served,
                    "stale_by": lambda _o, _n, _s: 3,
                    "advise": notes.append,
                },
            )
            return got, notes

        got, notes = judged({box_c}, [box_c])
        c.check("snapshot: a head containing the box's commit is admitted", got, [])
        c.check(
            "snapshot: a moved digest is one STALE-BY 3 note",
            [n.split(" ", 2)[:2] for n in notes],
            [[STALE_BY, "3"]],
        )
        got, notes = judged({box_c}, [box_c, late])
        c.check("snapshot: a head missing one box commit fires once", len(got), 1)
        c.truthy("snapshot: the refusal names the missing commit", late[:12] in "".join(got))
        trailers = {("PLAN-a.md", "11111111"): [box_c], ("PLAN-a.md", "22222222"): [late]}
        trailers[("PLAN-b.md", "33333333")] = ["7" * 40]

        def reach(_a: str, _b: str) -> bool:
            return True

        c.check(
            "served: a box with its own commits keeps the box-level set",
            served_commits(trailers, "PLAN-a.md", "11111111", _C, reach),
            [box_c],
        )
        c.check(
            "served: an LP box with none of its own takes its plan's commits",
            served_commits(trailers, "PLAN-a.md", "44444444", _C, reach),
            [box_c, late],
        )
        c.check(
            "served: a plan with no trailer commit gives none (the no-Plan-Box warning)",
            served_commits(trailers, "PLAN-c.md", "44444444", _C, reach),
            [],
        )
        trailers[("PLAN-a.md", "44444444")] = [_C]
        c.check(
            "served: the ticking commit is never owed, even with the box's own trailer",
            served_commits(trailers, "PLAN-a.md", "44444444", _C, reach),
            [box_c, late],
        )
        got = judge_row(
            row,
            _C,
            **{
                **moved,
                "ancestor_fn": lambda a, _b: a != late,
                "box_commits": lambda _r, _c: [box_c, late],
                "touches": lambda sha, _n: sha != late,
            },
        )
        c.check("snapshot: an uncontained commit touching no surface path is not owed", got, [])
        got = judge_row(
            row,
            _C,
            **{
                **moved,
                "ancestor_fn": lambda a, _b: a != late,
                "box_commits": lambda _r, _c: [box_c, late],
                "touches": lambda _sha, _n: True,
            },
        )
        c.check("control: an uncontained surface commit still fires", len(got), 1)
        got, notes = judged(set(), [])
        c.check("no trailer commit: a moved digest is no problem", got, [])
        c.check(
            "no trailer commit: one STALE-BY 3 warning naming the ruling",
            [(n.split(" ", 2)[:2], NO_PLAN_BOX in n and NO_PLAN_BOX_RULING in n) for n in notes],
            [([STALE_BY, "3"], True)],
        )
        notes = []
        got = judge_row(
            row, _C, **{**moved, "box_commits": lambda _r, _c: None, "advise": notes.append}
        )
        c.truthy("control: a trailer read that failed keeps the digest rule", got)
        c.check("control: the digest rule prints no STALE-BY", notes, [])

    def argv_at_tree(self) -> None:
        """LP5's argv clause reads the registry of the row's own tree (`LT.sources_at`), so a later origin move does not void a past receipt. Planted in memory: sources whose well-known origin differs from the checkout's."""
        c = self.c
        check = LT.registry()["account-smoke"]
        today = LT.checkout_sources()
        then = LT.Sources(
            today.live,
            {**today.well_known, "WK_BENCH_ORIGIN": "https://bench-then.example.invalid"},
            today.regions,
            "tree planted",
        )
        old = [r.argv for r in LT.expand(LT.check_at(check, then), "bench", sources=then)]
        now = [r.argv for r in LT.expand(check, "bench")]
        c.check(
            "argv at a tree: the tree's origin fills {origin}",
            all(a[-1].startswith("https://bench-then.example.invalid/") for a in old),
            True,
        )
        c.check("argv at a tree: the checkout's origin does not", old == now, False)
        c.check(
            "argv at the checkout's own sources is the checkout's argv",
            [r.argv for r in LT.expand(LT.check_at(check, today), "bench", sources=today)],
            now,
        )
        gone = LT.Sources({**today.live, "checks": {}}, today.well_known, today.regions, "tree x")
        try:
            LT.check_at(check, gone)
            refused = ""
        except LT.RegistryError as exc:
            refused = str(exc)
        c.check(
            "argv at a tree that lacks the check is refused, naming it",
            refused,
            "check account-smoke is not in the registry in tree x",
        )

    def lp6(self) -> None:
        c = self.c
        oracles, row = self.oracles, self.row
        done = _fixture(rel=_FX_DONE, status="done")
        pair = [(_FX_DONE, _C)]
        refused = (_refused, _ok)
        c.check(
            "finished after baseline with no receipt is LP6",
            _codes(finish_findings(pair, {_FX_DONE: done}, [], _BASE, oracles(), refused)),
            ["LP6"],
        )
        c.check(
            "finished after baseline with a valid receipt: silent",
            finish_findings(
                pair, {_FX_DONE: done}, [{**row, "plan": _FX_DONE}], _BASE, oracles(), refused
            ),
            [],
        )
        c.check(
            "finished before baseline: exempt",
            finish_findings(
                pair, {_FX_DONE: done}, [], _BASE, oracles("2026-10-20T00:00:00Z"), refused
            ),
            [],
        )
        tick_at = "1" * 40

        def tick_only(_row: dict[str, Any], at: str) -> list[str]:
            return [] if at == tick_at else ["surface code changed after the proof"]

        c.check(
            "finished after surface code moved past the tick: judged at the tick, silent",
            finish_findings(
                pair,
                {_FX_DONE: done},
                [{**row, "plan": _FX_DONE}],
                _BASE,
                Oracles(lambda _r, _s: tick_at, lambda _c: "2026-10-29T10:00:00Z", tick_only),
                refused,
            ),
            [],
        )
        c.check(
            "finished over an open box: no tick, so the finishing commit judges the row",
            _codes(
                finish_findings(
                    pair,
                    {_FX_DONE: done},
                    [{**row, "plan": _FX_DONE}],
                    _BASE,
                    Oracles(lambda _r, _s: "", lambda _c: "2026-10-29T10:00:00Z", tick_only),
                    refused,
                )
            ),
            ["LP6"],
        )

        def at_base(flag: bool) -> Oracles:
            return Oracles(
                lambda _r, _s: _C,
                lambda _c: "2026-10-29T10:00:00Z",
                lambda _row, _at: ["the row fails a rule that landed after the tick"],
                lambda _r, _s: flag,
            )

        c.check(
            "finished with the LP box ticked at the base: judged on the branch that ticked it, silent",
            finish_findings(pair, {_FX_DONE: done}, [], _BASE, at_base(True), refused),
            [],
        )
        c.check(
            "CONTROL: the same box ticked on this branch is judged, LP6",
            _codes(finish_findings(pair, {_FX_DONE: done}, [], _BASE, at_base(False), refused)),
            ["LP6"],
        )
        boxless = _fixture(boxes="", rel=_FX_DONE, status="done")
        c.check(
            "CONTROL: a declared target with no LP box is LP6 even when ticked_at_base says yes",
            _codes(finish_findings(pair, {_FX_DONE: boxless}, [], _BASE, at_base(True), refused)),
            ["LP6"],
        )
        ruled = _fixture(
            rel=_FX_DONE, status="done", extra="Ruling: live-proof waived, operator #deadbeef\n"
        )
        c.check(
            "finished under a Ruling naming the live-proof waiver: silent",
            finish_findings(pair, {_FX_DONE: ruled}, [], _BASE, oracles(), (_ok, _ok)),
            [],
        )
        plain = _fixture(
            rel=_FX_DONE, status="done", extra="Ruling: closed by the operator #deadbeef\n"
        )
        c.check(
            "a Ruling that does not name the waiver does not excuse",
            _codes(finish_findings(pair, {_FX_DONE: plain}, [], _BASE, oracles(), (_ok, _ok))),
            ["LP6"],
        )
        bare = _fixture(proof=None, rel=_FX_DONE, status="done")
        c.check(
            "finished with no Live-Proof line is LP6",
            _codes(finish_findings(pair, {_FX_DONE: bare}, [], _BASE, oracles(), refused)),
            ["LP6"],
        )
        nonep = _fixture(proof=_NONE, boxes="", rel=_FX_DONE, status="done")
        c.check(
            "finished under an unresolved none is LP6",
            _codes(
                finish_findings(pair, {_FX_DONE: nonep}, [], _BASE, oracles(), (_refused, _refused))
            ),
            ["LP6"],
        )

        def fin(r: dict[str, Any], rel: str) -> bool:
            return r.get("status") == "done" or rel.startswith("agent/plans/_done/")

        c.check(
            "finished_on_branch: a _done move is a finish",
            finished_on_branch(
                {_FX: {"status": "executing"}},
                {_FX: {"status": "moved"}, _FX_DONE: {"status": "done"}},
                fin,
            ),
            [_FX_DONE],
        )
        c.check(
            "finished_on_branch: done at the base already is not",
            finished_on_branch({_FX_DONE: {"status": "done"}}, {_FX_DONE: {"status": "done"}}, fin),
            [],
        )
        c.check(
            "finished_on_branch: every box ticked at the base is a close-out, not a finish",
            finished_on_branch(
                {_FX: {"status": "executing", "open": 0, "done": 7}},
                {_FX: {"status": "moved"}, _FX_DONE: {"status": "done", "open": 0, "done": 7}},
                fin,
            ),
            [],
        )
        c.check(
            "finished_on_branch: CONTROL an open box at the base still makes it a finish",
            finished_on_branch(
                {_FX: {"status": "executing", "open": 1, "done": 6}},
                {_FX: {"status": "moved"}, _FX_DONE: {"status": "done", "open": 0, "done": 7}},
                fin,
            ),
            [_FX_DONE],
        )
        c.check(
            "finished_on_branch: CONTROL a plan with no boxes at the base is not ticked",
            finished_on_branch(
                {_FX: {"status": "executing", "open": 0, "done": 0}},
                {_FX: {"status": "moved"}, _FX_DONE: {"status": "done"}},
                fin,
            ),
            [_FX_DONE],
        )
        hist = [("a", {"x": 1}), ("b", {}), ("c", {"x": 1}), ("d", {"x": 1})]
        c.check(
            "first_of_latest_run: a re-tick names the second run",
            first_of_latest_run(hist, bool),
            "c",
        )

    def owed_door(self) -> None:
        """The `_done/` door: a finished plan owes a target until its LP box comes back, is ticked, and a matching row the judge accepts proves it."""
        c = self.c
        oracles, row = self.oracles, self.row
        resolvers = (_refused, _ok)
        moved = _fixture(
            rel=_FX_DONE, status="done", boxes="(moved 2026-11-08 to PLAN-other.md) LP-bench\n"
        )
        c.check(
            "owed: a finished _done plan whose LP box was moved out owes its target",
            owed_targets(moved, [], _C, oracles(), resolvers, _BASE),
            ["bench"],
        )
        back = _fixture(rel=_FX_DONE, status="done", boxes=_GOOD_BOX.replace("- [ ]", "- [x]"))
        sig = lp_boxes(back)[0][1].sig
        mine = {**row, "plan": _FX_DONE, "box": sig}
        c.check(
            "owed: box restored and ticked with a matching accepted row owes nothing",
            owed_targets(back, [mine], _C, oracles(), resolvers, _BASE),
            [],
        )
        c.check(
            "owed: CONTROL restored and ticked with no row still owes",
            owed_targets(back, [], _C, oracles(), resolvers, _BASE),
            ["bench"],
        )
        c.check(
            "owed: CONTROL the restored tick with no row is LP4",
            _codes(tick_findings([(_FX_DONE, sig)], {_FX_DONE: back}, [], _BASE, oracles())),
            ["LP4"],
        )
        c.check(
            "owed: CONTROL a row for another plan with the same sig and Accept is no receipt",
            owed_targets(
                back,
                [{**mine, "plan": "agent/plans/PLAN-other.md"}],
                _C,
                oracles(),
                resolvers,
                _BASE,
            ),
            ["bench"],
        )
        c.check(
            "owed: CONTROL a row the judge rejects still owes",
            owed_targets(back, [mine], _C, oracles(problems=["bad id"]), resolvers, _BASE),
            ["bench"],
        )

    def forward_only(self) -> None:
        c = self.c
        day = dt.date(2026, 10, 28)
        c.check(
            "pending: committed while baseline_at is unset",
            pending_migration("p", {"p": "2026-10-01T00:00:00Z"}, None),
            True,
        )
        c.check(
            "not pending: added before a set baseline (the V7 window is closed)",
            pending_migration("p", {"p": "2026-10-01T00:00:00Z"}, day),
            False,
        )
        c.check(
            "not pending: added on the baseline day",
            pending_migration("p", {"p": "2026-10-28T09:00:00Z"}, day),
            False,
        )
        c.check(
            "not pending: added after baseline",
            pending_migration("p", {"p": "2026-10-29T00:00:00Z"}, day),
            False,
        )
        c.check(
            "not pending: never committed, no baseline", pending_migration("p", {}, None), False
        )
        c.check("not pending: never committed", pending_migration("p", {}, day), False)

    def waivers(self) -> None:
        c = self.c
        tree, head, other_tree, other_head = "b" * 40, "a" * 40, "c" * 40, "d" * 40
        waived = {
            "id": "lp-0123456789ab",
            "plan": _FX,
            "target": "hostinger",
            "head": head,
            "tree": tree,
            "surfaces": ["renet"],
            "check": {"id": "renet-live"},
            "ladder": {"vm": None, "waived": "ASKED:2026-11-10T13:38Z", "head_tree": tree},
        }
        plain = {**waived, "id": "lp-111111111111", "ladder": {"vm": "vmc-0"}}

        def receipt(**over: Any) -> dict[str, Any]:
            base = {
                "status": VT.VERIFIED,
                "tree": tree,
                "head": head,
                "runId": "vmc-1",
                "phases": {"renet": {"required": True, "ran": True}},
            }
            base.update(over)
            return base

        def never(_old: str, _new: str) -> bool:
            return False

        def child(old: str, new: str) -> bool:
            return (old, new) == (head, other_head)

        def owed_of(receipts: list[dict[str, Any]], descends=never) -> int:
            notes, _counts = waiver_notes([waived, plain], receipts, self.checks, descends)
            return sum(n.startswith(OWED_VM) for n in notes)

        elsewhere = receipt(tree=other_tree, head=other_head)
        no_renet = receipt(phases={"renet": {"required": False, "ran": False}})
        c.check(
            "a waived row stands for the renet phase",
            row_phases(waived, self.checks),
            frozenset({"renet"}),
        )
        c.check("a waived row with no VM receipt is OWED-VM", owed_of([]), 1)
        c.check("a VERIFIED receipt of its tree confirms it", owed_of([receipt()]), 0)
        c.check(
            "a VERIFIED receipt on a descendant head confirms it", owed_of([elsewhere], child), 0
        )
        c.check("a receipt of another tree and head stays owed", owed_of([elsewhere]), 1)
        c.check("a receipt that did not run the renet phase stays owed", owed_of([no_renet]), 1)
        c.check("a FAILED receipt of its tree stays owed", owed_of([receipt(status=VT.FAILED)]), 1)
        notes, counts = waiver_notes([plain], [], self.checks, never)
        c.check(
            "a VM-admitted row prints nothing and counts as no waiver",
            (notes, counts["waived"]),
            ([], 0),
        )

    def run(self) -> bool:
        for part in (
            self.map_rules,
            self.required_rules,
            self.lp1,
            self.lp2,
            self.lp3,
            self.transitions,
            self.judge,
            self.lp6,
            self.owed_door,
            self.forward_only,
            self.waivers,
            self.lp8,
        ):
            part()
        return self.c.report()


def selftest() -> bool:
    return _Suite().run()


# ----------------------------------------------------------------------------- main


def _owed_main(root: pathlib.Path, view: MapView, base: str | None, rel: str) -> int:
    """`--owed <rel>`: 0 with one `owed <rel> <target>` line per owed target, 1 when nothing is owed, 77 when LP6 cannot run."""
    if parse_baseline(view.baseline_at) is None:
        # No forward-only cut: every finish would read as exempt, which is "nothing owed" by default rather than by judgement.
        print(
            "CANNOT RUN: tiers.live.baseline_at is %r, not a date" % (view.baseline_at,),
            file=sys.stderr,
        )
        return CANNOT_RUN
    try:
        found = owed(root, view, base, rel)
    except CannotRunError as exc:
        print("CANNOT RUN: %s" % exc, file=sys.stderr)
        return CANNOT_RUN
    for plan_rel, target in found:
        print("owed %s %s" % (plan_rel, target))
    if not found:
        print("nothing owed: no LP6 finding on this branch for %s" % rel, file=sys.stderr)
        return 1
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="check:ci-plan-live-proof (LP1 to LP7)")
    ap.add_argument("--selftest", action="store_true")
    ap.add_argument("--root", default=None)
    ap.add_argument("--base", default=None)
    ap.add_argument("--proof-map", default=None)
    ap.add_argument("--baseline-at", default=None)
    ap.add_argument("--owed", default=None, metavar="REL")
    ap.add_argument("--lp8-enforce", action="store_true")
    ap.add_argument("--handover", action="store_true")
    args = ap.parse_args(argv)

    if controls.controls_first("plan live proof", lambda: not selftest()):
        return 2
    if args.selftest:
        return 0

    root = pathlib.Path(args.root).resolve() if args.root else REPO_ROOT
    map_path = pathlib.Path(args.proof_map) if args.proof_map else S.MAP_PATH
    try:
        raw = json.loads(map_path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raw = None
        print("  map %s unreadable: %s" % (map_path, exc), file=sys.stderr)
    view = map_view(raw)
    if args.baseline_at is not None:
        view.baseline_at = args.baseline_at
    if args.owed is not None:
        return _owed_main(root, view, args.base, args.owed)
    try:
        findings, notes, stats = evaluate(
            root,
            view,
            args.base,
            enforce_lp8=LP8_ENFORCED or args.lp8_enforce,
            handover=args.handover,
        )
    except CannotRunError as exc:
        print("CANNOT RUN: %s" % exc, file=sys.stderr)
        return CANNOT_RUN
    for line in notes:
        print("  " + line)
    print(
        "  %(plans)d plan file(s), %(live)d live, %(required)d required by the surface map "
        "(%(plainly)d name a surface path, %(pending)d PENDING V7), %(rows)d ledger row(s), "
        "baseline_at %(baseline_at)s" % stats
    )
    print("  transitions: %s" % stats["transitions"])
    print("  github waits (LP8, %(lp8_mode)s): %(lp8)d open box finding(s)" % stats)
    print(
        "  waived VM ladders: %(waived)d row(s), %(confirmed)d confirmed, %(owed_vm)d owed "
        "(%(vm_receipts)d VERIFIED vm:check receipt(s) read on this machine)" % stats
    )
    if findings:
        for f in sorted(findings, key=lambda f: (f.code, f.rel, f.message)):
            print("  %s" % f, file=sys.stderr)
        print("x plan live proof: %d finding(s)" % len(findings), file=sys.stderr)
        return 1
    print("ok plan live proof: %d required plan(s) judged, no finding" % stats["required"])
    return 0


if __name__ == "__main__":
    sys.exit(main())

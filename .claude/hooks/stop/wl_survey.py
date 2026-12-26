"""wl_survey: the writers-now survey compiler (operator ruling ASKED:2026-12-04T05:47Z).

WHY. Every /r-writers round paid one strongest-model agent to re-read the whole Promoted queue (756 open boxes on 2026-12-03) and to re-derive, by reading, verdicts the hooks already compute: the ready file, the lease bindings, the `GitHub-only:` and `Local-route:` tags, the `LP-<target>` boxes. The ruling: the survey is compiled; the model judges only the boxes no rule decides (UNSURE), its answers are cached in a judgment ledger, and a round whose compiled state has not moved is recorded with no agent at all.

THE COMPILER. `compile_survey` is a function from repo state to a `Model`: one `Row` per open box of the Promoted plans with its class and the rule that classed it, the blockers of every held box resolved against the class map, the file-disjoint CODE clusters, the live queue of each target, the pre-classified seeds, the UNSURE list (box block, candidate classes, failing check), the judgment-ledger replay and the deterministic `state_sig`. Every reader that needs git, a session or the clock is a parameter (`bindings`, `ready`, `trees`, `probe`, `items`, `now`), and each defaults to the real reader, so the same call compiles a fixture tree and the live one. `render` writes the model in the survey's section format, so `wl_writersnow.parse_survey`, `survey_rows`, `staffing_table`, `held_clusters`, `capacity` and `wl_armed.survey_rows` read it unchanged; it carries no timestamp, HEAD or round id, so an unchanged state renders the same bytes.

THE RULE ORDER, first match wins, and the rule's name is in each row's evidence:

1. `1-correction-retires`: a `(corrected ...)` line under the box opens with Superseded, Retired, Withdrawn or Closed by (or says so of the box's own id) -> CLOSED-BY-RULING. Then `2-trigger`: a box with a `Trigger:` sub-line (`wl_boxready.trigger_hold`) is CONTINGENT while no `trigger` row records it, PRESENT when it did not fire, OPERATOR when it fired and names a ruling.
2. `2-github-only`: a valid `GitHub-only:` tag (`wl_plandeps.box_github_wait`) -> GITHUB, or TIME for `soak`.
3. `3-operator`: an `[operator]` tag word -> OPERATOR.
4. `4-lp-box`, `4-local-route`, `4-target-tag`, `4-live-keyword`: an `LP-<target>` box, a valid `Local-route:` correction, a target tag word, or a `[live]` box whose text names exactly one target -> LIVE-<target>. A live box naming none or several, an `LP-<name>` naming no target and a `Local-route:` naming several runner targets take THE ACCEPT ROUTE before any guess (`4-accept-route`): a live-proof accept -> that target, an enterprise bench proof -> bench, a vm:check accept -> VMCHECK-SUITE, anything else -> HAND-DRILL on the one target the text names or on none (judge of 2026-12-21). A binding only annotates "code landed" or "code in lease"; it never changes the group. THE ACCEPT ROUTE below then reads the box's Accept lines.
5. `5-binding`, `5-landed-trailer`: a writer box (`[writer]` or `[docs]`, WRITER_TAGS) with an IN-FLIGHT binding -> IN-LEASE; a box of any tag with a LANDED-AWAITING-TICK binding, or with no binding and a `Plan-Box:` trailer on a commit of the branch (check 2, `landed_trailers`) -> LANDED-UNTICKED, `local` or `live` read from its accept (`wl_boxaudit.bindings`), so LANDED-UNTICKED is exactly the set `worklist.py --box-judge <me> --landed` judges. A JUDGED-PARTIAL box is never LANDED-UNTICKED (a judge already found clauses unmet; worklist #377d3dc9): a code remainder goes on to rules 6-8, where rule 8 makes a READY one CODE-START (`8-partial`) whatever files exist; an operator remainder -> OPERATOR, ci or post-push -> GITHUB, live -> UNSURE with the live candidates (`5-partial-*`).
6. `6-conditional`: the block says CONTINGENCY, Conditional, Only if, optional, or "After <an open live box>" -> UNSURE, candidate HELD.
7. `7-held-*`: the ready file holds the box (`wl_boxready.ready_boxes`) -> HELD, each blocker re-resolved against the class map: every blocker LANDED-UNTICKED, PRESENT or CLOSED-BY-RULING releases the box to rule 8 with "the lead ticks or closes X" as its unlock (closes for a blocker CLOSED-BY-RULING); a blocker IN-LEASE arms it behind that landing; a ref that names no box is UNSURE (the parser hold of check 4).
8. `8-absent`: a READY (or released) box is CODE-START only when a file it names is absent in the main checkout and in every lease tree; with every named file present, a file a lease holds work on (an unlanded commit or a dirty path there; a stale copy in a lease cut before the main checkout moved it is absence), or no file named, it is UNSURE, candidate PRESENT (`8-present`, `8-in-lease`, `8-no-file`). A block with no root-anchored path has its bare names and package-relative paths resolved through `git ls-files` first, each only when exactly one tracked path ends with it (`resolved_names`). A `[docs]` box the ready file does not list has its post-merge, `Needs:` and blocker holds read by `docs_hold`.
9. `9-lead`: a `[lead]` box -> CODE-LEAD, unless its text names a live target, then UNSURE (`9-lead-target`).
10. `10-untagged`, `10-no-rule`: everything else -> UNSURE.
11. `11-note-hold` (after the rules, `apply_notes`): the box's newest `note` row of `agent/ledgers/plan-box-progress.jsonl` is shown in its evidence, and a note whose `lease:`, `item:` or `box:` unblocker has not moved since the note (or whose `time:`/`retry_after` lies ahead) turns a CODE-START box into HELD and makes a live box not startable (its needs cell reads `note-hold (<needs>)`). A moved unblocker or a past time releases it.

Boxes are keyed on (plan, sig): the `LP-<target> [live]` receipts share one sig across plans.

THE ACCEPT ROUTE (worklist #e1ff7b2e). A runner is staffed for a LIVE target only to have the proof cycle record its boxes, and the cycle's collector (`proof_cycle.collect_boxes`) takes only an `Accept: live-proof <target> <check>` line; `vm` is the lane that writes the vm:check receipt, not a recorder target. So every row a rule or a judge classes LIVE-<target> is routed by its Accept lines (`accept_route`, first match wins): a `live-proof <target> <check>` accept moves it to that target, and for a recorder target (bench, hostinger) only when `wl_boxready.cycle_accept`, the rule `collect_boxes` itself calls, takes the box (the sub-line form, the target in the plan's `Live-Proof:`, the plan's Owns reaching the check's surfaces); otherwise the row is a HAND-DRILL whose evidence names the refusal. An `enterprise proof ... --bench` accept is a HAND-DRILL on bench: no live-proof check records it (worklist #4a985ab0, where the survey counted 10 startable bench boxes and the cycle collected 3). A row of any LIVE class with neither becomes VMCHECK-SUITE when an accept runs `npm run vm:check` or its `Local-route:` names the `vm-check` runner: it is owed to the VERIFIED receipt the cycle's vm lane writes, the receipt the `verified-vmcheck` need reads, and the lead ticks it from that receipt. Any other LIVE row (an `rdc` verb, a drill script, a curl, an e2e suite, no accept at all) becomes HAND-DRILL, which the lead runs by hand on the target the row names (`HAND-DRILL (on <target>)` in its group cell, `(on <target>)` in the HAND-DRILL list, `run by hand on <target>` in its evidence; `Row.drill_on`). Neither class has a target, so neither enters a target's queue; a free VMCHECK-SUITE box still adds to the `vm` startable count (operator ruling ASKED:2026-12-17T05:50Z), since the vm lane's run writes the receipt that settles it, and a free HAND-DRILL box adds to the startable count of the target it names (operator order ASKED:2026-12-17T13:26Z), shown as `<n> run by hand` in its `## Staffing` cell, since a per-target runner works the `### HAND-DRILL` list. Bench, hostinger and prod rows route the same way as VM rows: the cycle collects none of them without a live-proof accept either. The row's rule is unchanged and its evidence ends with the route. Both classes are still owed a live run, so an open box of either is an "open live box" for rules 5 and 6 (LIVE_RUN_CLASSES).

THE SURVEY GROUP CELL. `wl_writersnow.survey_rows` reads a section 1 row by the first token of its group cell, and only the survey groups (`wl_writersnow.SURVEY_GROUPS`, the groups of /r-writers, VMCHECK-SUITE, HAND-DRILL and CONTINGENT among them) are tokens. A class outside them is therefore written behind its group, `CODE (CODE-START)`, `CODE (HELD)`, `PRESENT (IN-LEASE)`, `PRESENT (LANDED-UNTICKED local)`: a held box reads as CODE (what `held_clusters` needs to call it a cluster's own box), and a leased or landed box reads as PRESENT, the lead's group, so `missed_ready` never offers written work to a new writer. An unjudged UNSURE row names no group.

THE JUDGMENT LEDGER. `agent/ledgers/survey-judgments.jsonl`, one JSON row per answer: `plan` (basename), `sig`, `block` (sha256 of the box block, 16 hex), `binding` (the binding state, "" for none), `class`, `evidence`, `by`, `at`. The key is the first four; the last row of a key wins; a row whose class is not a judged class is ignored. A box whose block or binding state moved has a new key, so it is UNSURE again. A seed's key is (`seed`, seed id, text hash, "").

THE STATE SIGNATURE. sha256 over the sorted rows (plan, sig, class, rule, blockers, needs, needs-met, the binding state with its lease, commit count and landed shas), the cluster membership, each target's startable count with its runner or hold state, the seed ids, the unjudged UNSURE keys the clusters a `runner-hold:<cluster-id>` item holds (only when one does) and the `## Proof leverage` top in rank order (only when it is not empty). No timestamp, HEAD or round id enters it: it moves on a tick, a new lease commit, a closed blocker, an expired hold and a hold released by its `until:` clauses (a landed lease), and stands still while only the clock moves. `Model.quiet` is the other half of the skip rule: no free startable cluster (a held cluster is not free), no unstaffed target with startable boxes and no unjudged UNSURE row.

NO CLI HERE. The verb `--writers-now-survey` (writer W4) calls `compile_survey`, has the UNSURE rows judged, appends the answers with `append_judgment`, compiles again and writes `render(model)`.
"""

from __future__ import annotations

import dataclasses
import datetime
import functools
import hashlib
import json
import os
import pathlib
import re
import sys
from typing import Any, cast

LEDGER_REL = "agent/ledgers/survey-judgments.jsonl"

CODE_START = "CODE-START"
CODE_LEAD = "CODE-LEAD"
HELD = "HELD"
IN_LEASE = "IN-LEASE"
LANDED_UNTICKED = "LANDED-UNTICKED"
CLOSED_BY_RULING = "CLOSED-BY-RULING"
PRESENT = "PRESENT"
GITHUB = "GITHUB"
TIME = "TIME"
OPERATOR = "OPERATOR"
# A box whose `Trigger:` sub-line has no recorded verdict (PLAN-box-lease-binding.md D6).
CONTINGENT = "CONTINGENT"
UNSURE = "UNSURE"
LIVE_PREFIX = "LIVE-"
# The live targets in the order `wl_writersnow.LIVE_TARGETS` lists them, restated so the module's constants need no import; `test_wl_survey` holds RUNNER_TARGET equal to the runner ids.
TARGETS = ("bench", "hostinger", "vm", "prod")
LIVE_CLASSES = tuple(LIVE_PREFIX + t.upper() for t in TARGETS)
# The two classes a would-be LIVE box of any target takes when the proof cycle cannot collect it (module docstring, THE ACCEPT ROUTE): owed to the vm:check receipt, or run by the lead by hand. Neither is a runner target.
VMCHECK_SUITE = "VMCHECK-SUITE"
HAND_DRILL = "HAND-DRILL"
OFF_RUNNER_CLASSES = (VMCHECK_SUITE, HAND_DRILL)
# Every class whose box is still owed a live run: what a box that comes after one, or takes a value from one's output, waits on.
LIVE_RUN_CLASSES = (*LIVE_CLASSES, *OFF_RUNNER_CLASSES)
# The line under each one's `## LIVE run order per target` section.
OFF_RUNNER_NOTE = {
    VMCHECK_SUITE: (
        "Owed to the VERIFIED vm:check receipt the proof cycle's vm lane writes; "
        "each free box adds to the vm count of `## Staffing`, and the lead ticks each box from that receipt."
    ),
    HAND_DRILL: (
        "Run by the lead by hand on the target each row names: no `Accept: live-proof "
        "<target> <check>` line, so the proof cycle collects none of them and no runner is staffed."
    ),
}
CLASSES = (
    CODE_START,
    CODE_LEAD,
    HELD,
    IN_LEASE,
    LANDED_UNTICKED,
    CLOSED_BY_RULING,
    PRESENT,
    *LIVE_CLASSES,
    *OFF_RUNNER_CLASSES,
    GITHUB,
    TIME,
    OPERATOR,
    CONTINGENT,
    UNSURE,
)
# What a judge may answer: every class but UNSURE.
JUDGED_CLASSES = tuple(c for c in CLASSES if c != UNSURE)
# The survey group `wl_writersnow.survey_rows` reads for each class (module docstring, THE SURVEY GROUP CELL).
GROUP_OF = {
    CODE_START: "CODE",
    CODE_LEAD: "CODE",
    HELD: "CODE",
    IN_LEASE: PRESENT,
    LANDED_UNTICKED: PRESENT,
    CLOSED_BY_RULING: PRESENT,
    PRESENT: PRESENT,
    GITHUB: GITHUB,
    TIME: TIME,
    OPERATOR: OPERATOR,
    CONTINGENT: CONTINGENT,
    UNSURE: "",
    **{c: c for c in LIVE_CLASSES},
    **{c: c for c in OFF_RUNNER_CLASSES},
}
# A blocker in one of these classes holds nothing: its code is on the branch (the lead ticks it) or a ruling retired it.
RELEASING = (LANDED_UNTICKED, PRESENT, CLOSED_BY_RULING)

# The target a tag word names, and the tag words that say "live" without naming one.
TAG_TARGET = {
    "bench": "bench",
    "hostinger": "hostinger",
    "fleet": "vm",
    "ops": "vm",
    "drill": "vm",
    "vm": "vm",
    "prod": "prod",
    "production": "prod",
}
LIVE_TAG = "live"
# The target each `tiers.live.local_runners` id runs on; "" for a runner with no live target (a local build, the Windows peer), which decides nothing.
RUNNER_TARGET = {
    "deploy-bench": "bench",
    "bench-cli": "bench",
    "d1-migrations": "bench",
    "deploy-proxy-bench": "bench",
    "enterprise-bench": "bench",
    "vm-check": "vm",
    "hostinger": "hostinger",
    "e2e-local": "vm",
    "www-local": "",
    "win-check": "",
}
# What a box text says when it names a target. Read only where a tag already says the box is live (rule 4) or to refuse a mechanical CODE-LEAD (rule 9); never to move a `[writer]` box.
TARGET_WORDS = {
    "bench": re.compile(
        r"(?<![\w-])(?:eu-bench|bench|deploy_bench|deploy-bench)(?![\w-])", re.IGNORECASE
    ),
    "hostinger": re.compile(r"(?<![\w-])hostinger(?![\w-])", re.IGNORECASE),
    "vm": re.compile(
        r"vm:check|(?<![\w-])(?:e2e-local|fleet|ops VMs?|KVM|drills?)(?![\w-])|192\.168\.111\.",
        re.IGNORECASE,
    ),
    "prod": re.compile(
        r"release:local|(?<![\w-])(?:production|prod)(?![\w-])"
        r"|--channel[ =](?:edge|stable)",
        re.IGNORECASE,
    ),
}
ALIAS_TARGET = {**{t: t for t in TARGETS}, **TAG_TARGET}

_CORRECTED_RE = re.compile(r"^\s*(?:[-*+]\s+)?\(corrected\b[^)]*\)\s*")
_RETIRES_RE = re.compile(r"(?:superseded|retired|withdrawn|closed by)\b", re.IGNORECASE)
_RETIRES_OWN = r"%s\s+is\s+(?:superseded|retired|withdrawn|closed)\b"
# `optional` is a condition only with its trigger phrasing ("optional, after X", "optional once X lands", "optional when X lands", "optional if"): the bare word names an optional field or team in finished work (PLAN-sma-byo-relay.md BR7, "optional team").
CONDITIONAL_RE = re.compile(
    r"\bCONTINGENCY\b|(?<![\w-])(?:conditional|only if)(?![\w-])"
    r"|(?<![\w-])optional\s*[,:;\u2014-]?\s*(?:and\s+)?(?:only\s+)?(?:after|once|when|until|if)(?![\w-])",
    re.IGNORECASE,
)
# A box text that takes its value from a live run's output ("the release tag the run used").
RUN_OUTPUT_RE = re.compile(
    r"\b(?:the|that|this)\s+(?:live\s+)?run\s+(?:used|produced|recorded|emitted)\b", re.IGNORECASE
)
# The ref takes `wl_plandeps.BOX_ID_PATTERN`'s two forms (kept literal here: this module loads wl_plandeps lazily), so `After SU-MA` names the box `SU-MA` as `Depends on:` would.
AFTER_RE = re.compile(r"\bAfter\s+([A-Z]{2,4}(?:-[A-Za-z0-9]+)+|[A-Z][A-Za-z]{0,3}\d[\w.\-]*)")
LP_RE = re.compile(r"^LP-([A-Za-z0-9_-]+)\b")
# A file path in a box block: at least one directory, a file extension, no glob or placeholder character.
PATH_RE = re.compile(
    r"(?<![\w./<>*{}@:-])((?:[\w.@-]+/)+[\w.@-]+\.[A-Za-z][A-Za-z0-9]{0,7})(?![\w/*<>{}-])"
)
ACCEPT_RE = re.compile(r"\bAccept:\s*([^\n]*)")
# The accept forms THE ACCEPT ROUTE reads (module docstring): the recorder form the proof cycle collects (`live_tier.accept_of`), the enterprise proof run against bench, and a vm:check run.
LIVE_PROOF_ACCEPT_RE = re.compile(r"(?<![\w-])live-proof\s+([A-Za-z][\w-]*)\s+\S")
ENTERPRISE_BENCH_RE = re.compile(r"(?<![\w-])enterprise\s+proof\b.*?(?<![\w-])--bench(?![\w-])")
VMCHECK_ACCEPT_RE = re.compile(r"(?<![\w-])npm\s+run\s+vm:check(?![\w-])")
# The `Local-route:` runner id whose run is the vm:check receipt.
VMCHECK_RUNNER = "vm-check"
LIVE_ACCEPT_WORDS = re.compile(
    r"\blive[- ]proof\b|(?<![\w-])rdc(?:\.sh)?(?![\w-])|--config\b", re.IGNORECASE
)
# The order of a target's queue: read-only and baselines, scenario runs, mutating steps, destructive steps, then the `LP-<target>` receipts, then what cannot start yet.
ORDER_NAMES = (
    "read-only and baselines first",
    "scenario runs",
    "mutating steps (deploy, install, create, apply)",
    "destructive and teardown steps last",
    "LP receipts, last per plan",
    "cannot start yet (a Needs: value or an open box it names)",
)
_READONLY_RE = re.compile(
    r"\b(?:read-only|baseline|status|inspect|measure|list|read)\b", re.IGNORECASE
)
_MUTATING_RE = re.compile(
    r"\b(?:deploy|install|create|apply|provision|migrate|enable)\w*\b", re.IGNORECASE
)
_DESTRUCTIVE_RE = re.compile(
    r"\b(?:delete|destroy|teardown|tear down|wipe|remove|prune|kill|drop)\w*\b", re.IGNORECASE
)
REVIEW_CLUSTER_ID = "CL-RF1"
BOX_TEXT_MAX = 60
EVIDENCE_MAX = 240
SEED_CLASSES = {"armed": "ARMED", "unblocked": "UNBLOCKED", "review": "REVIEW", "more": "MORE"}
SEED_PLAN = "seed"
# The tag words a writer agent's work carries: `[docs]` pages are written by a writer like `[writer]` code (judge of 2026-12-21, PLAN-d1-eu-jurisdiction.md D1).
WRITER_TAGS = ("writer", "docs")
# A file name with no directory, or a path relative to a package, that rule 8 resolves through the tracked files when no root-anchored path is named.
BARE_RE = re.compile(
    r"(?<![\w./<>*{}@:-])((?:[\w.@-]+/)*[\w@-][\w.@-]*\.[A-Za-z][A-Za-z0-9]{0,7})(?![\w/*<>{}-])"
)
# The binding states that are not a landed, unticked box: a lease holds the work, or a judge found the landed work partial.
_LANDED_STATES_SKIP = ("IN-FLIGHT", "JUDGED-PARTIAL")


def writer_box(tags) -> bool:
    """True when the box's tag words name a writer's work (WRITER_TAGS)."""
    return any(t in tags for t in WRITER_TAGS)


@dataclasses.dataclass(frozen=True)
class Blocker:
    """One unresolved dependency of a held box: the ref as written, the box it resolves to (`plan` rel and `sig`, "" when it names a whole plan or nothing), that box's id and class, and why it holds."""

    ref: str
    plan: str = ""
    sig: str = ""
    id: str = ""
    cls: str = ""
    why: str = ""


@dataclasses.dataclass(frozen=True)
class Row:
    """One open box. `cls` is its class and `rule` the rule that classed it (`judged:<rule>` when the ledger answered); `group` is the survey-group token; `binding`, `lease`, `commits` and `landed` restate its binding row; `accept` is `local` or `live` for a landed box; `candidates` and `check` are set while the row is UNSURE (kept after a judgment, as the record of what was asked); `drill_on` is the target a HAND-DRILL row is run on by hand (THE ACCEPT ROUTE), empty on every other row; `lease_status` is the bound lease's status (`wl_boxaudit`: `live`, `held`, `stranded`, `finished`, `doubt`), empty without a binding."""

    plan: str
    sig: str
    id: str
    text: str
    block: str
    tags: tuple[str, ...]
    cls: str
    rule: str
    evidence: str
    needs: str = "none"
    needs_met: bool = True
    blockers: tuple[Blocker, ...] = ()
    armed: bool = False
    unlock: str = ""
    binding: str = ""
    lease: str = ""
    commits: int = 0
    landed: tuple[str, ...] = ()
    accept: str = ""
    owns: tuple[str, ...] = ()
    files: tuple[str, ...] = ()
    candidates: tuple[str, ...] = ()
    check: str = ""
    judged: bool = False
    target: str = ""
    order: int = 1
    note: str = ""
    note_hold: str = ""
    drill_on: str = ""
    lease_status: str = ""

    @property
    def base(self) -> str:
        return self.plan.rsplit("/", 1)[-1]

    @property
    def group(self) -> str:
        return GROUP_OF.get(self.cls, "")

    @property
    def block_hash(self) -> str:
        return _hash(self.block)


@dataclasses.dataclass(frozen=True)
class Cluster:
    """One writer's worth of CODE: file-disjoint from every other cluster. `review` marks the standing review-findings cluster, which names no box."""

    id: str
    sigs: tuple[str, ...]
    plans: tuple[str, ...] = ()
    boxes: tuple[tuple[str, str, str], ...] = ()  # (plan rel, sig, id)
    files: tuple[str, ...] = ()
    unlock: str = ""
    accept: str = ""
    blockers: tuple[Blocker, ...] = ()
    review: bool = False


@dataclasses.dataclass(frozen=True)
class Seed:
    id: str
    kind: str
    ref: str
    text: str
    cls: str
    mechanical: bool
    box: tuple[str, str] | None = None
    judged: bool = False


@dataclasses.dataclass(frozen=True)
class Unsure:
    """One row the judge is asked about: the ledger key, the box block, the candidate classes (most likely first) and the check that failed."""

    plan: str
    sig: str
    id: str
    key: tuple[str, str, str, str]
    block: str
    candidates: tuple[str, ...]
    check: str
    rule: str


@dataclasses.dataclass(frozen=True)
class Lever:
    """One row of `## Proof leverage` (THE LEVERAGE AND THE SMALL PIECES): a free live box (`plan` rel, `sig`, `id`), the `target` it runs on, the `command` its first Accept names, `ticks` the open live boxes that name the same command (itself included), `held` the HELD boxes its run releases down HELD chains, `sole` those whose only root it is, and `drills` the live boxes waiting on it or on one of those HELD boxes."""

    plan: str
    sig: str
    id: str
    target: str
    command: str
    ticks: int
    held: int
    sole: int
    drills: int


@dataclasses.dataclass(frozen=True)
class Model:
    rows: tuple[Row, ...]
    clusters: tuple[Cluster, ...]
    held: tuple[Cluster, ...]
    targets: dict[str, dict[str, Any]]
    seeds: tuple[Seed, ...]
    unsure: tuple[Unsure, ...]
    totals: dict[str, int]
    quiet: bool
    state_sig: str
    free: tuple[str, ...] = ()
    staffing_error: str = ""
    leverage: tuple[Lever, ...] = ()

    def row(self, plan: str, sig: str) -> Row:
        """The row of (plan, sig); `plan` may be the rel path or the basename. KeyError when the box is not open."""
        base = plan.rsplit("/", 1)[-1]
        for r in self.rows:
            if r.sig == sig and r.base == base:
                return r
        raise KeyError((plan, sig))

    def by_class(self, cls: str) -> list[Row]:
        return [r for r in self.rows if r.cls == cls]


# ---- small helpers ---------------------------------------------------------------


def _hash(text: str) -> str:
    return hashlib.sha256((text or "").encode("utf-8")).hexdigest()[:16]


def _one_line(text, limit=EVIDENCE_MAX) -> str:
    one = " ".join(str(text or "").split()).replace("|", "/")
    return one if len(one) <= limit else one[: limit - 3] + "..."


def _plain(text: str) -> str:
    return (text or "").replace("`", "").replace("*", "")


def targets_named(text: str) -> tuple[str, ...]:
    """The live targets a text names, in TARGETS order (TARGET_WORDS)."""
    plain = _plain(text)
    return tuple(t for t in TARGETS if TARGET_WORDS[t].search(plain))


def live_class(target: str) -> str:
    return LIVE_PREFIX + target.upper()


def retiring_line(block: str, box_id: str) -> str:
    """The `(corrected ...)` line of `block` that retires the box, "" when none does: its text opens with Superseded, Retired, Withdrawn or Closed by, or says one of them of the box's own id. A correction that calls another box superseded, or says the box "stays open or is retired by the lead", retires nothing."""
    own = re.compile(_RETIRES_OWN % re.escape(box_id), re.IGNORECASE) if box_id else None
    for ln in _plain(block).splitlines()[1:]:
        m = _CORRECTED_RE.match(ln)
        if not m:
            continue
        rest = ln[m.end() :]
        if _RETIRES_RE.match(rest) or (own is not None and own.match(rest)):
            return ln.strip()
    return ""


def named_files(block: str) -> tuple[str, ...]:
    """The file paths a box block names, in order, each once: a directory, a name and an extension, with no glob or placeholder."""
    out: dict[str, None] = {}
    for m in PATH_RE.finditer(_plain(block)):
        path = m.group(1).rstrip(".")
        if "NNNN" in path or path.startswith(("http", "www.")) or "//" in path:
            continue
        out.setdefault(path)
    return tuple(out)


def accept_kind(block: str) -> str:
    """`live` when the box's accept is a live run (a live-proof form, an `rdc` command, a CI run id, a nightly, or a command naming a live target), else `local`."""
    import wl_boxaudit as BA

    plain = _plain(block)
    if BA.LIVE_ACCEPT_RE.search(plain):
        return "live"
    accepts = " ".join(ACCEPT_RE.findall(plain))
    if accepts and (LIVE_ACCEPT_WORDS.search(accepts) or targets_named(accepts)):
        return "live"
    return "local"


def accept_route(block: str, route=()) -> tuple[str, str]:
    """(class, why) the box's Accept lines route it to (module docstring, THE ACCEPT ROUTE), ("", "") when they name no route. First match wins: a `live-proof <target> <check>` accept -> that target's LIVE class (for a recorder target, only once `wl_boxready.cycle_accept` agrees, in `route_live`); an `npm run vm:check` accept, or the `vm-check` runner in `route` (the box's `Local-route:` ids) -> VMCHECK-SUITE. An `enterprise proof ... --bench` accept routes nowhere: no live-proof check records it, so the cycle never runs it and it is a hand drill on bench (`drill_target`)."""
    accepts = [a.strip() for a in ACCEPT_RE.findall(_plain(block))]
    for acc in accepts:
        m = LIVE_PROOF_ACCEPT_RE.search(acc)
        target = ALIAS_TARGET.get(m.group(1).lower()) if m else None
        if target:
            return live_class(target), "the accept is live-proof %s" % cast(
                "re.Match[str]", m
            ).group(1)
    for acc in accepts:
        if VMCHECK_ACCEPT_RE.search(acc):
            return VMCHECK_SUITE, "the accept is npm run vm:check, owed to its receipt"
    if VMCHECK_RUNNER in route:
        return VMCHECK_SUITE, "Local-route: vm-check, owed to the vm:check receipt"
    return "", ""


def drill_target(block: str, cls: str) -> str:
    """The target a HAND-DRILL row is run by hand on: bench for an `enterprise proof ... --bench` accept (the Enterprise tooling drives bench whatever the box text names), else the target of the LIVE class `cls` the rules or a judge gave it."""
    if any(ENTERPRISE_BENCH_RE.search(a) for a in ACCEPT_RE.findall(_plain(block))):
        return "bench"
    return cls[len(LIVE_PREFIX) :].lower() if cls.startswith(LIVE_PREFIX) else ""


def default_trees(root) -> list[str]:
    """Every lease tree under `<root>/.claude/worktrees/`, sorted: the trees the absence check reads beside the main checkout."""
    base = pathlib.Path(root) / ".claude" / "worktrees"
    try:
        return sorted(str(p) for p in base.iterdir() if (p / ".git").exists())
    except OSError:
        return []


# ---- the judgment ledger ---------------------------------------------------------


def judgment_key(row) -> tuple[str, str, str, str]:
    """(plan basename, sig, block hash, binding state) of a `Row`, or (`seed`, id, text hash, "") of a `Seed`."""
    if isinstance(row, Seed):
        return (SEED_PLAN, row.id, _hash(row.text), "")
    return (row.base, row.sig, row.block_hash, row.binding)


def judgment_row(row, cls: str, evidence: str, by: str = "", at: str = "") -> dict:
    """The ledger row that answers `row` (a `Row` or a `Seed`) with `cls`. ValueError for a class a judge may not answer (UNSURE, or a word that is no class)."""
    if cls not in JUDGED_CLASSES:
        raise ValueError(
            "%r is not a judged class (UNSURE is the question, not an answer); one of: %s"
            % (cls, ", ".join(JUDGED_CLASSES))
        )
    plan, sig, block, binding = judgment_key(row)
    return {
        "plan": plan,
        "sig": sig,
        "block": block,
        "binding": binding,
        "class": cls,
        "evidence": str(evidence or ""),
        "by": by,
        "at": at,
    }


def read_judgments(root) -> list[dict]:
    """The ledger's rows in file order; a missing file or an unreadable line adds nothing."""
    out: list[dict] = []
    try:
        lines = (pathlib.Path(root) / LEDGER_REL).read_text(encoding="utf-8").splitlines()
    except OSError:
        return out
    for line in lines:
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if isinstance(row, dict):
            out.append(row)
    return out


def append_judgment(root, row: dict) -> None:
    """Append one `judgment_row` to the ledger (one JSON line, keys sorted)."""
    path = pathlib.Path(root) / LEDGER_REL
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "a", encoding="utf-8") as fh:
        fh.write(json.dumps(row, sort_keys=True) + "\n")


def _judged(judgments) -> dict[tuple[str, str, str, str], dict]:
    out: dict[tuple[str, str, str, str], dict] = {}
    for j in judgments or ():
        if not isinstance(j, dict) or j.get("class") not in JUDGED_CLASSES:
            continue
        key = cast(
            "tuple[str, str, str, str]",
            tuple(str(j.get(k) or "") for k in ("plan", "sig", "block", "binding")),
        )
        out[key] = j
    return out


# ---- the compiler ----------------------------------------------------------------


@dataclasses.dataclass
class _Box:
    rel: str
    sig: str
    id: str
    body: str
    block: str
    shown: str
    line: int
    tags: tuple[str, ...]
    owns: tuple[str, ...]
    plan_owns: tuple[str, ...]
    plan_held: bool
    text: str


def _read_boxes(root, rels) -> list[_Box]:
    import wl_boxready as B
    import wl_plandeps as D
    import wl_planenforce
    import wl_planrec as R

    finished = D.finished_states() | {"moved", "removed"}
    out = []
    for rel in dict.fromkeys(rels):
        try:
            text = (pathlib.Path(root) / rel).read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        header = D.parse_header(text)
        if header.status in finished:
            continue
        owns = header.owns
        plan_owns = tuple(owns.globs) if owns is not None and not owns.none else ()
        held = bool(wl_planenforce.plan_held(text) or B.WRITERS_NONE_RE.search(text))
        for i, raw, body, sig in R.open_boxes(text):
            block = D.box_block(text, i)
            shown = B._BULLET_RE.sub("", raw).strip()
            out.append(
                _Box(
                    rel,
                    sig,
                    D.box_id(body) or (lp.group(0) if (lp := LP_RE.match(body)) else ""),
                    body,
                    block,
                    shown,
                    i,
                    B.tag_words(body),
                    B.box_owns(block),
                    plan_owns,
                    held,
                    text,
                )
            )
    return out


def _promoted(root) -> list[str]:
    import wl_planqueue as PQ

    try:
        text = (pathlib.Path(root) / PQ.QUEUE_REL).read_text(encoding="utf-8")
    except OSError:
        return []
    return PQ.entries(text)[0]


class _Compiler:
    def __init__(
        self, root, boxes, bindings, ready, skipped, judged, probe, trees, graph, static=False
    ):
        import wl_boxready as B
        import wl_plandeps as D
        import wl_writersnow as W

        self.B, self.D, self.W = B, D, W
        self.root = str(root)
        self.boxes = boxes
        self.by_key = {(b.rel, b.sig): b for b in boxes}
        self.bindings = bindings
        self.ready = {(r.rel, r.sig) for r in ready}
        self.skipped = {(s.rel, s.sig): s.why for s in skipped}
        self.judged = judged
        self.probe = probe
        self.trees = [str(t) for t in trees]
        self.graph = graph
        # `box_classes` compiles with `static`: the absence rule reads no file, so the class of a box depends on the plan files and the judgment ledger alone (`absence`).
        self.static = static
        self.rows: dict[tuple[str, str], Row] = {}
        self.pending: dict[tuple[str, str], _Box] = {}
        self.busy: set[tuple[str, str]] = set()
        self._vm: list[bool] = []
        self.triggers = B.trigger_rows(root)
        self._trailers: dict | None = None
        self._tracked: dict[str, list[str]] | None = None
        self._heads: dict[str, str] = {}

    # -- facts

    def vm_verified(self) -> bool:
        if not self._vm:
            try:
                self._vm.append(bool(self.probe.vmcheck(())))
            except Exception:
                self._vm.append(False)
        return self._vm[0]

    def bind(self, box) -> dict:
        return self.bindings.get((box.rel, box.sig)) or {}

    def exists_in(self, path: str) -> tuple[bool, list[str]]:
        """(in the main checkout, the lease trees that hold it)."""
        main = os.path.exists(os.path.join(self.root, path))
        leases = [os.path.basename(t) for t in self.trees if os.path.exists(os.path.join(t, path))]
        return main, leases

    def anchored(self, path: str) -> bool:
        """A path whose first directory exists at the root: its absence is a fact. A path relative to a package (`tests/unit/x.test.ts` after a `cd`) is not judged."""
        return os.path.isdir(os.path.join(self.root, path.split("/", 1)[0]))

    def _git(self, repo, *args) -> tuple[int, str]:
        import wl_core as C

        got = C.git_run(repo, list(args), timeout=60, opts=("--no-optional-locks",))
        if got is None:
            return 1, ""
        return got[0], got[1].decode("utf-8", "replace")

    def resolved_names(self, block: str) -> list[str]:
        """The tracked paths of the main checkout that the block's bare file names and package-relative paths name, each only when exactly one tracked path (`git ls-files --recurse-submodules`) is it or ends with `/<name>` (judge of 2026-12-21: `single-sign-on.md`, `guards/class-hold.ts`). A name no tracked path or several end with resolves to nothing, so a word like `e.g` never claims absence."""
        if self._tracked is None:
            self._tracked = {}
            rc, listing = self._git(self.root, "ls-files", "--recurse-submodules")
            for path in listing.splitlines() if rc == 0 else ():
                self._tracked.setdefault(path.rsplit("/", 1)[-1], []).append(path)
        out: dict[str, None] = {}
        for m in BARE_RE.finditer(_plain(block)):
            name = m.group(1).rstrip(".")
            if "." not in name or name.startswith(("http", "www.")):
                continue
            hits = [
                p
                for p in self._tracked.get(name.rsplit("/", 1)[-1], ())
                if p == name or p.endswith("/" + name)
            ]
            if len(hits) == 1:
                out.setdefault(hits[0])
        return list(out)

    def _repo_of(self, top: str, path: str) -> tuple[str, str]:
        """(the repository under `top` that holds `path`, the path inside it): the deepest directory on the way with its own `.git`, a submodule, else `top`."""
        parts = path.split("/")
        for i in range(len(parts) - 1, 0, -1):
            sub = os.path.join(top, *parts[:i])
            if os.path.exists(os.path.join(sub, ".git")):
                return sub, "/".join(parts[i:])
        return top, path

    def lease_touches(self, lease: str, path: str) -> bool:
        """True when the lease named `lease` (a tree basename) holds work on `path`: a commit of the lease's HEAD the main checkout's HEAD lacks touches it, or the path is dirty or untracked there. A lease git cannot read counts as holding it, so the box stays a question rather than CODE-START."""
        tree = next((t for t in self.trees if os.path.basename(t) == lease), "")
        if not tree:
            return True
        repo, rel = self._repo_of(tree, path)
        main_repo, _ = self._repo_of(self.root, path)
        if main_repo not in self._heads:
            rc, out = self._git(main_repo, "rev-parse", "HEAD")
            self._heads[main_repo] = out.strip() if rc == 0 else ""
        head = self._heads[main_repo]
        if not head:
            return True
        rc, out = self._git(repo, "status", "--porcelain", "--untracked-files=all", "--", rel)
        if rc != 0 or out.strip():
            return True
        rc, out = self._git(repo, "log", "--format=%H", "%s..HEAD" % head, "--", rel)
        return rc != 0 or bool(out.strip())

    # -- building a row

    def make(self, box, cls, rule, evidence, **extra) -> Row:
        bind = self.bind(box)
        state = str(bind.get("state") or "")
        need = self.B.box_need(box.block)
        base = {
            "needs": need or "malformed",
            "binding": state,
            "lease": str(bind.get("lease") or ""),
            "commits": int(bind.get("commits") or 0),
            "landed": tuple(str(s) for s in bind.get("landed") or ()),
            "lease_status": str(bind.get("status") or ""),
            "owns": box.owns,
            "files": named_files(box.block),
        }
        base.update(extra)
        row = Row(
            plan=box.rel,
            sig=box.sig,
            id=box.id,
            text=box.shown,
            block=box.block,
            tags=box.tags,
            cls=cls,
            rule=rule,
            evidence="",
            **base,
        )
        if cls == UNSURE:
            answer = self.judged.get(judgment_key(row))
            if answer is not None:
                cls = str(answer["class"])
                evidence = "judged %s (%s); asked because: %s" % (
                    cls,
                    _one_line(answer.get("evidence"), 120),
                    row.check or evidence,
                )
                row = dataclasses.replace(row, cls=cls, rule="judged:" + rule, judged=True)
        if cls in LIVE_CLASSES:
            routed, why = self.route_live(box, cls)
            if routed != cls:
                drill_on = drill_target(box.block, cls) if routed == HAND_DRILL else ""
                cls = routed
                evidence = "%s; %s -> %s" % (evidence, why, routed)
                row = dataclasses.replace(row, cls=cls, drill_on=drill_on)
        target = row.target
        if cls in LIVE_CLASSES:
            target = cls[len(LIVE_PREFIX) :].lower()
        elif cls in OFF_RUNNER_CLASSES:
            target = ""
        if target:
            met = self.W.startable_for(target, row.needs, self.vm_verified)
        elif row.needs == "none":
            met = True
        else:
            met = not self.B.needs_hold(box.block, self.probe, box.owns or box.plan_owns)
        if cls in (LANDED_UNTICKED, PRESENT) and not row.accept:
            row = dataclasses.replace(row, accept=accept_kind(box.block))
        note = ""
        if state and row.rule.split(":")[-1][:2] != "5-":
            note = (
                "; code in lease %s" % row.lease
                if state == "IN-FLIGHT"
                else "; code landed %s" % " ".join(s[:10] for s in row.landed)
            )
        return dataclasses.replace(
            row,
            target=target,
            needs_met=bool(met),
            evidence=_one_line("%s: %s%s" % (row.rule, evidence, note)),
        )

    def route_live(self, box, cls) -> tuple[str, str]:
        """(class, why) of a box a rule or a judge classed `cls`, one of the LIVE classes, after THE ACCEPT ROUTE (module docstring): a live-proof accept moves it to the target it names, and for a recorder target (`wl_plandeps.LIVE_TARGETS`, vm included, as `proof_cycle.collect_boxes` applies the same rule) only when `wl_boxready.cycle_accept`, the proof cycle's own collector rule, takes the box; a box of any LIVE class without that becomes VMCHECK-SUITE (a vm:check accept or `Local-route: vm-check`) or HAND-DRILL (anything else, the target named in the why)."""
        route = self.D.box_github_wait(box.block, (), tuple(RUNNER_TARGET)).route
        routed, why = accept_route(box.block, route)
        target = routed[len(LIVE_PREFIX) :].lower() if routed in LIVE_CLASSES else ""
        if target in self.D.LIVE_TARGETS:
            try:
                accept, gap = self.B.cycle_accept(box.text, box.line)
            except ImportError as exc:
                print(
                    "wl_survey: the proof cycle's rule could not be read for %s %s (%r), so the box keeps its accept's route"
                    % (box.rel, box.id, exc),
                    file=sys.stderr,
                )
                return routed, why
            if accept is None:
                return HAND_DRILL, "%s; run by hand on %s" % (gap, target)
        if routed:
            return routed, why
        target = drill_target(box.block, cls)
        return HAND_DRILL, (
            "no live-proof %s accept, so the proof cycle collects nothing; run by hand on %s"
            % (target, target)
        )

    def unsure(self, box, rule, check, candidates, **extra) -> Row:
        bind = str(self.bind(box).get("state") or "")
        lead = {
            "IN-FLIGHT": IN_LEASE,
            "LANDED-AWAITING-TICK": LANDED_UNTICKED,
        }
        cands = list(candidates)
        if bind in lead and "5-" not in rule:
            cands.insert(0, lead[bind])
        cands_t = tuple(dict.fromkeys(cands))
        return self.make(box, UNSURE, rule, check, candidates=cands_t, check=check, **extra)

    # -- pass 1: the rules that read one box

    def first_pass(self, box) -> Row | None:
        deps = self.D
        tags = box.tags
        retired = retiring_line(box.block, box.id)
        if retired:
            return self.make(box, CLOSED_BY_RULING, "1-correction-retires", retired)
        state, why = self.B.trigger_hold(
            box.block, os.path.basename(box.rel), box.sig, self.triggers
        )
        if why:
            cls = {
                self.B.CONTINGENT: CONTINGENT,
                self.B.NOT_FIRED: PRESENT,
                self.B.OPERATOR: OPERATOR,
            }[state]
            return self.make(box, cls, "2-trigger", why)
        wait = deps.box_github_wait(box.block, (), tuple(RUNNER_TARGET))
        if wait.kind:
            cls = TIME if wait.kind == "soak" else GITHUB
            return self.make(box, cls, "2-github-only", "GitHub-only: %s" % wait.kind)
        if "operator" in tags:
            return self.make(box, OPERATOR, "3-operator", "the box is tagged [%s]" % " ".join(tags))
        live = self.live_rule(box, wait)
        if live is not None:
            return live
        bind = self.bind(box)
        state = str(bind.get("state") or "")
        if writer_box(tags):
            if state == "IN-FLIGHT":
                return self.make(
                    box,
                    IN_LEASE,
                    "5-binding",
                    "IN-FLIGHT in lease %s (%s unlanded commit(s), %s)"
                    % (bind.get("lease"), bind.get("commits") or 0, bind.get("status") or "?"),
                )
            if state == "JUDGED-PARTIAL":
                return self.partial_rule(box, bind)
        if state and state not in _LANDED_STATES_SKIP:
            kind = accept_kind(box.block)
            return self.make(
                box,
                LANDED_UNTICKED,
                "5-binding",
                "%s, accept %s, landed %s"
                % (state, kind, " ".join(str(s)[:10] for s in bind.get("landed") or ())),
                accept=kind,
            )
        landed = () if state else self.landed_trailers(box)
        if landed:
            kind = accept_kind(box.block)
            return self.make(
                box,
                LANDED_UNTICKED,
                "5-landed-trailer",
                "a Plan-Box trailer on the branch names the box, accept %s, landed %s"
                % (kind, " ".join(s[:10] for s in landed)),
                accept=kind,
                landed=landed,
            )
        return None

    def landed_trailers(self, box) -> tuple[str, ...]:
        """The shas of the branch's commits (merge base..HEAD, submodules included, `wl_boxaudit.trailer_links`) whose `Plan-Box:` trailer names the box: check 2 of the survey, read for every box whatever its tag, since the binding reader drops a box once an investigation row follows its landing. Compiled `static`, no git runs and the answer is ()."""
        if self.static:
            return ()
        if self._trailers is None:
            import wl_boxaudit as BA

            try:
                self._trailers = BA.trailer_links(self.root, BA.merge_base(self.root))
            except Exception as exc:
                print(
                    "wl_survey: the branch's Plan-Box trailers could not be read (%r)" % exc,
                    file=sys.stderr,
                )
                self._trailers = {}
        got = self._trailers.get((os.path.basename(box.rel), box.sig)) or ()
        return tuple(dict.fromkeys(str(sha) for sha, _clauses in got))

    def partial_rule(self, box, bind) -> Row | None:
        """Rule 5 for a JUDGED-PARTIAL writer box: a box-judge row read every landed commit and named clauses unmet, so nothing is left for the lead to tick (`--box-judge --landed` skips it too). A code remainder returns None, so the ready file (which lists it READY with the remainder, D3) and rules 6-8 class it; `absence` makes it CODE-START. Any other owed kind is held where it points: operator -> OPERATOR, ci or post-push -> GITHUB, live -> UNSURE with the live candidates."""
        owed = str(bind.get("owed") or "").strip().lower()
        if owed in self.B.CODE_REMAINDER_KINDS:
            return self.partial_live_run(box, bind)
        left = ", ".join(str(c) for c in bind.get("remaining") or () if c) or "unnamed"
        why = "JUDGED-PARTIAL, owes %s (remaining %s)" % (owed, left)
        if owed == "operator":
            return self.make(box, OPERATOR, "5-partial-operator", why)
        if owed in ("ci", "post-push"):
            return self.make(box, GITHUB, "5-partial-github", why)
        return self.unsure(box, "5-partial-live", why, LIVE_CLASSES)

    def partial_live_run(self, box, bind) -> Row | None:
        """A judged-partial box whose judge named the remainder `code` but whose text takes a value from a live run's output ("the release tag the run used") while the same plan holds an open live box: the remainder is owed to that run, so the box is UNSURE with the classes of the plan's open live boxes (LIVE_RUN_CLASSES, `5-partial-live-run`), never CODE-START (PLAN-cncf-conformance.md C5 waits on C3). Any other partial returns None for rules 6-8."""
        if not RUN_OUTPUT_RE.search(_plain(box.block)):
            return None
        cands: list[str] = []
        for other in self.boxes:
            if other.rel != box.rel or other is box or LIVE_TAG not in other.tags:
                continue
            got = self.resolve((other.rel, other.sig))
            if got.cls in LIVE_RUN_CLASSES and got.cls not in cands:
                cands.append(got.cls)
        if not cands:
            return None
        left = ", ".join(str(c) for c in bind.get("remaining") or () if c) or "unnamed"
        why = (
            "JUDGED-PARTIAL, the remainder takes a value from a live run's output (remaining %s)"
            % left
        )
        return self.unsure(box, "5-partial-live-run", why, tuple(cands))

    def live_rule(self, box, wait) -> Row | None:
        tags = box.tags
        lp = LP_RE.match(box.body)
        if lp and lp.group(1) != "none":
            target = ALIAS_TARGET.get(lp.group(1).lower())
            if target:
                return self.live(box, target, "4-lp-box", "an LP-%s receipt box" % lp.group(1), 4)
            return self.accept_rule(
                box, wait, "LP-%s names no live target (%s)" % (lp.group(1), ", ".join(TARGETS)), ()
            )
        if wait.route:
            routed = tuple(dict.fromkeys(RUNNER_TARGET.get(r, "") for r in wait.route))
            named = tuple(t for t in routed if t)
            if len(named) == 1:
                return self.live(
                    box, named[0], "4-local-route", "Local-route: %s" % ", ".join(wait.route)
                )
            if len(named) > 1:
                return self.accept_rule(
                    box,
                    wait,
                    "Local-route: %s runs on %s" % (", ".join(wait.route), " and ".join(named)),
                    named,
                )
        if writer_box(tags):
            return None
        tagged = tuple(dict.fromkeys(TAG_TARGET[w] for w in tags if w in TAG_TARGET))
        if len(tagged) == 1:
            return self.live(
                box, tagged[0], "4-target-tag", "the box is tagged [%s]" % " ".join(tags)
            )
        if not tagged and LIVE_TAG not in tags:
            return None
        named = tagged if len(tagged) > 1 else targets_named(box.block)
        if len(named) == 1:
            return self.live(
                box, named[0], "4-live-keyword", "a [live] box whose text names only %s" % named[0]
            )
        check = (
            "a [live] box whose text names no target"
            if not named
            else "a [live] box whose text names %s" % " and ".join(named)
        )
        return self.accept_rule(box, wait, check, named)

    def accept_rule(self, box, wait, check, named) -> Row:
        """Rule 4 for a live box whose text gives no single target (`check` says why; `named` are the targets it names): THE ACCEPT ROUTE decides before any guess (`4-accept-route`, judge of 2026-12-21). A `live-proof <target> <check>` accept -> that target's LIVE class (which `make` still routes through the proof cycle's rule), an `enterprise proof ... --bench` accept -> bench, which `make` routes to a hand drill on bench, a vm:check accept or `Local-route: vm-check` -> VMCHECK-SUITE, and anything else -> HAND-DRILL, on the one target the text names or on none."""
        routed, why = accept_route(box.block, wait.route)
        rule = "4-accept-route"
        if routed in LIVE_CLASSES:
            return self.live(box, routed[len(LIVE_PREFIX) :].lower(), rule, "%s; %s" % (check, why))
        if any(ENTERPRISE_BENCH_RE.search(a) for a in ACCEPT_RE.findall(_plain(box.block))):
            return self.live(
                box, "bench", rule, "%s; the accept is enterprise proof --bench" % check
            )
        if routed == VMCHECK_SUITE:
            return self.live(box, "", rule, "%s; %s" % (check, why), cls=VMCHECK_SUITE)
        on = named[0] if len(named) == 1 else ""
        return self.live(
            box,
            "",
            rule,
            "%s; no live-proof accept, so the proof cycle collects nothing; run by hand%s"
            % (check, " on %s" % on if on else ""),
            cls=HAND_DRILL,
            drill_on=on,
        )

    def live(self, box, target, rule, evidence, order=None, cls="", drill_on="") -> Row:
        """The row of a box a rule places on a live run: `target`'s LIVE class, or `cls` (VMCHECK-SUITE, HAND-DRILL on `drill_on`) when the accept route already decided it, with its run order and the blockers of its own `Depends on:` line."""
        if order is None:
            plain = _plain(box.block)
            order = (
                3
                if _DESTRUCTIVE_RE.search(plain)
                else 2
                if _MUTATING_RE.search(plain)
                else 0
                if _READONLY_RE.search(plain)
                else 1
            )
        blockers: tuple[Blocker, ...] = ()
        if self.D.box_depends(box.block) is not None and box.rel in self.graph.plans:
            blockers = tuple(
                Blocker(ref=ref, why=why)
                for ref, why in self.graph.box_blockers(box.rel, box.block)
            )
        if blockers:
            evidence += "; waits on %s" % ", ".join(b.ref for b in blockers)
        if self.B.post_merge(box.block):
            evidence += "; post-merge"
        if cls:
            return self.make(
                box, cls, rule, evidence, order=order, blockers=blockers, drill_on=drill_on
            )
        return self.make(
            box, live_class(target), rule, evidence, target=target, order=order, blockers=blockers
        )

    # -- pass 2: the rules that read the class map

    def resolve(self, key) -> Row:
        if key in self.rows:
            return self.rows[key]
        box = self.pending[key]
        if key in self.busy:
            return self.make(box, HELD, "7-held-cycle", "its blockers form a cycle")
        self.busy.add(key)
        row = self.second_pass(box)
        self.busy.discard(key)
        self.rows[key] = row
        return row

    def second_pass(self, box) -> Row:
        key = (box.rel, box.sig)
        plain = _plain(box.block)
        # A box with a `Trigger:` line reaches here only once its trigger is recorded as fired.
        cond = None if self.D.box_trigger(box.block) else CONDITIONAL_RE.search(plain)
        if cond:
            return self.unsure(
                box,
                "6-conditional",
                "the box says %r: whether its trigger fired is not readable" % cond.group(0),
                (HELD, CODE_START if writer_box(box.tags) else CODE_LEAD),
            )
        for ref in AFTER_RE.findall(plain):
            other = next((b for b in self.boxes if b.rel == box.rel and b.id == ref), None)
            if other is not None and other is not box:
                got = self.resolve((other.rel, other.sig))
                if got.cls in LIVE_RUN_CLASSES:
                    return self.unsure(
                        box,
                        "6-conditional",
                        "the box comes after %s, an open %s box" % (ref, got.cls),
                        (HELD, CODE_START if writer_box(box.tags) else CODE_LEAD),
                    )
        if writer_box(box.tags):
            return self.writer_rule(box, key)
        named = targets_named(box.block)
        if "lead" in box.tags:
            if named:
                return self.unsure(
                    box,
                    "9-lead-target",
                    "a [lead] box whose text names the target %s" % ", ".join(named),
                    (CODE_LEAD, *(live_class(t) for t in named)),
                )
            return self.make(box, CODE_LEAD, "9-lead", "the box is tagged [lead]")
        cands = (CODE_START, CODE_LEAD, *(live_class(t) for t in named))
        if not box.tags:
            return self.unsure(box, "10-untagged", "the box carries no tag", cands)
        return self.unsure(
            box, "10-no-rule", "the tag [%s] matches no rule" % " ".join(box.tags), cands
        )

    def writer_rule(self, box, key) -> Row:
        if key in self.ready:
            return self.absence(box, "")
        why = self.skipped.get(key)
        if why is None and not box.plan_held and not self.B.writer_tagged(box.body):
            # The ready file reads `[writer]` boxes only; a `[docs]` box gets its holds read here, in the ready file's order (post-merge, `Needs:`, blockers).
            why = self.docs_hold(box)
            if not why:
                return self.absence(box, "")
        if why is None:
            reason = (
                "its plan is held or says Writers: none"
                if box.plan_held
                else "the ready file lists it neither READY nor HELD"
            )
            if box.plan_held:
                return self.make(box, HELD, "7-held-plan", reason)
            return self.unsure(box, "7-held-unlisted", reason, (HELD, CODE_START))
        if not why.startswith("waits on"):
            rule = (
                "7-held-post-merge"
                if why.startswith("post-merge")
                else "7-held-needs"
                if why.startswith("needs")
                else "7-held-tracked"
                if why.startswith("tracked by")
                else "7-held-owns"
            )
            return self.make(box, HELD, rule, why)
        blockers = self.blockers(box)
        missing = [b for b in blockers if not b.sig and b.why.startswith("missing")]
        if missing:
            return self.unsure(
                box,
                "7-held-parser",
                "the blocker ref %s names no box of its plan" % ", ".join(b.ref for b in missing),
                (HELD, CODE_START),
                blockers=tuple(blockers),
            )
        open_ = [b for b in blockers if b.cls not in RELEASING]
        if not open_:
            verb = {LANDED_UNTICKED: "ticks", PRESENT: "ticks", CLOSED_BY_RULING: "closes"}
            unlock = "the lead " + " and ".join(
                "%s %s" % (verb[b.cls], b.id or b.sig) for b in blockers
            )
            return self.absence(box, unlock)
        armed = all(b.cls in (*RELEASING, IN_LEASE) for b in blockers)
        return self.make(
            box,
            HELD,
            "7-held-blocker",
            "waits on %s"
            % ", ".join("%s (%s)" % (b.id or b.ref, b.cls or b.why or "open") for b in open_),
            blockers=tuple(open_),
            armed=armed,
        )

    def docs_hold(self, box) -> str:
        """The hold `wl_boxready.ready_boxes` would give a writer box, read for a `[docs]` box it does not list: "post-merge", the `Needs:` hold, or "waits on ..." for its open blockers; "" when nothing holds it."""
        if self.B.post_merge(box.block):
            return "post-merge"
        held = self.B.needs_hold(box.block, self.probe, box.owns or box.plan_owns)
        if held:
            return held
        if box.rel not in self.graph.plans:
            return ""
        refs = self.graph.box_blockers(box.rel, box.block, clear=self.B.writer_clear(self.root))
        if refs:
            return "waits on %s" % ", ".join("%s (%s)" % (t, why) for t, why in refs[:3])
        return ""

    def blockers(self, box) -> list[Blocker]:
        if box.rel not in self.graph.plans:
            return []
        out = []
        refs = self.graph.box_blockers(box.rel, box.block, clear=self.B.writer_clear(self.root))
        for ref, why in refs:
            rel, task = box.rel, ref
            if ref.startswith("PLAN-"):
                target = self.graph.resolve(ref)
                rel, task = target.rel, ref.split("#", 1)[1] if "#" in ref else ""
                if not task or not rel:
                    out.append(Blocker(ref=ref, why=why or target.state))
                    continue
            verdict = self.graph.task_verdict(rel, task)
            if verdict.box is None:
                out.append(Blocker(ref=ref, why="missing: %s" % (verdict.detail or why)))
                continue
            key = (rel, verdict.box.sig)
            if verdict.box.done or (key not in self.rows and key not in self.pending):
                # Ticked without its evidence line, or a box of a plan outside the round: nothing here can class it.
                out.append(Blocker(ref, rel, verdict.box.sig, verdict.box.id, "", why or "open"))
                continue
            got = self.resolve(key)
            out.append(Blocker(ref, rel, got.sig, got.id, got.cls, why))
        return out

    def absence(self, box, unlock) -> Row:
        """Rule 8 (check 6 of the survey): CODE-START needs a named file that is absent everywhere. Compiled `static`, no file is read: the box is CODE-START unless the judgment ledger answers it (rule `8-static`)."""
        files = [p for p in named_files(box.block) if self.anchored(p)]
        extra = {"unlock": unlock, "blockers": ()}
        note = ("; %s" % unlock) if unlock else ""
        if self.static:
            row = self.unsure(
                box,
                "8-static",
                "absence: not read for the queue block; code owed unless judged" + note,
                (CODE_START, PRESENT),
                **extra,
            )
            if row.cls == UNSURE:
                row = dataclasses.replace(row, cls=CODE_START, rule="8-static")
            return row
        bind = self.bind(box)
        if bind.get("state") == "JUDGED-PARTIAL":
            left = ", ".join(str(c) for c in bind.get("remaining") or () if c) or "unnamed"
            return self.make(
                box,
                CODE_START,
                "8-partial",
                "READY%s; judged partial on its landed code, the code remainder is owed: %s"
                % (note, left),
                **extra,
            )
        cands = (PRESENT, CODE_START)
        if not files:
            files = self.resolved_names(box.block)
        if not files:
            return self.unsure(
                box,
                "8-no-file",
                "absence: the box names no root-anchored file to look for" + note,
                (CODE_START, PRESENT),
                **extra,
            )
        absent, in_lease = [], []
        for path in files:
            main, leases = self.exists_in(path)
            if not main:
                # A lease cut before the main checkout moved or deleted the path still holds a stale copy: only an unlanded commit or a dirty path there is work on it.
                leases = [t for t in leases if self.lease_touches(t, path)]
            if not main and not leases:
                absent.append(path)
            elif not main:
                in_lease.append((path, leases))
        if in_lease:
            path, leases = in_lease[0]
            return self.unsure(
                box,
                "8-in-lease",
                "absence: %s exists in lease %s and not in the main checkout%s"
                % (path, ", ".join(leases[:3]), note),
                (IN_LEASE, *cands),
                **extra,
            )
        if absent:
            return self.make(
                box,
                CODE_START,
                "8-absent",
                "READY%s; absent in the main checkout and %d lease tree(s): %s"
                % (note, len(self.trees), ", ".join(absent[:3])),
                **extra,
            )
        return self.unsure(
            box,
            "8-present",
            "absence: every named file exists in the main checkout (%s)%s"
            % (", ".join(files[:3]), note),
            cands,
            **extra,
        )

    def run(self) -> list[Row]:
        for box in self.boxes:
            key = (box.rel, box.sig)
            if key in self.rows or key in self.pending:
                continue
            row = self.first_pass(box)
            if row is None:
                self.pending[key] = box
            else:
                self.rows[key] = row
        for key in list(self.pending):
            self.resolve(key)
        seen = set()
        out = []
        for box in self.boxes:
            key = (box.rel, box.sig)
            if key not in seen:
                seen.add(key)
                out.append(self.rows[key])
        return out


# ---- clusters --------------------------------------------------------------------


NOTE_RULE = "11-note-hold"
NOTE_CLASS = "NOTE"
NOTE_EVIDENCE_MAX = EVIDENCE_MAX + 200


def apply_notes(root, rows, notes, items, now, lease_tip=None) -> list[Row]:
    """Each row with its box's newest `note` (`wl_planbox.newest_notes`) shown in its evidence; a note whose unblocker has not moved (`wl_planbox.note_wait` answers `waiting`) holds the box: a CODE-START row becomes HELD under rule `11-note-hold`, and a live row gains the note as a blocker, so it counts as not startable. A blocker carries the box a `box:` unblocker names, so the held cluster is armed behind that box. A moved unblocker or a past `time:`/`retry_after` releases the box; any other class is only annotated."""
    import wl_planbox as PB

    notes = PB.read_progress(root) if notes is None else list(notes)
    newest = PB.newest_notes(notes)
    if not newest:
        return list(rows)
    tip = lease_tip or PB.default_lease_tip(root)
    open_cache: dict[str, Any] = {}

    def open_sigs_of(plan):
        if plan not in open_cache:
            try:
                got = PB.resolve_plan(root, plan)
            except PB.PlanBoxError:
                got = None
            open_cache[plan] = PB.open_sigs(got[1]) if got else None
        return open_cache[plan]

    out = []
    for r in rows:
        note = newest.get((r.base, r.sig))
        if note is None:
            out.append(r)
            continue
        status, why = PB.note_wait(
            root, note, now=now, items=items, rows=notes, lease_tip=tip, open_sigs_of=open_sigs_of
        )
        line = PB.note_line(note, now, (status, why))
        evidence = _one_line("%s / %s" % (_one_line(r.evidence, 140), line), NOTE_EVIDENCE_MAX)
        hold = status == "waiting" and (r.cls == CODE_START or r.cls in LIVE_CLASSES)
        if not hold:
            out.append(dataclasses.replace(r, note=line, evidence=evidence))
            continue
        kind, ref = PB.parse_unblocker(note.get("unblocker"))
        plan = sig = ""
        if kind == "box":
            plan, _, sig = ref.rsplit("/", 1)[-1].partition("#")
            plan = "agent/plans/" + plan
        blocker = Blocker(
            ref=str(note.get("unblocker") or "retry_after %s" % note.get("retry_after")),
            plan=plan,
            sig=sig,
            cls=NOTE_CLASS,
            why=why,
        )
        changed = {"note": line, "note_hold": why, "blockers": (*r.blockers, blocker)}
        if r.cls == CODE_START:
            changed.update(cls=HELD, rule=NOTE_RULE)
            evidence = _one_line(
                "%s: waiting on %s / %s" % (NOTE_RULE, why, line), NOTE_EVIDENCE_MAX
            )
        out.append(dataclasses.replace(r, evidence=evidence, **changed))
    return out


def _cluster_id(prefix: str, row: Row) -> str:
    name = re.sub(r"[^A-Za-z0-9_]+", "-", row.id).strip("-") or "box"
    return "%s%s-%s" % (prefix, name, row.sig)


def _row_files(row: Row, plan_owns: dict[str, tuple[str, ...]]) -> tuple[str, ...]:
    """What a CODE row touches: its own `Owns:`, else the file paths its text names, else its plan's header Owns."""
    return row.owns or row.files or plan_owns.get(row.plan, ())


def code_clusters(rows, plan_owns) -> list[Cluster]:
    """The file-disjoint clusters of the CODE-START rows: union-find over what each row touches (`_row_files`), two rows joined when `wl_planconc.owns_overlap` finds a shared path. A row that names nothing and whose plan states no Owns stands with its plan."""
    import wl_planconc as PC

    code = [r for r in rows if r.cls == CODE_START]
    files = [_row_files(r, plan_owns) for r in code]
    parent = list(range(len(code)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for i in range(len(code)):
        for j in range(i):
            if find(i) == find(j):
                continue
            if files[i] and files[j]:
                joined = bool(PC.owns_overlap(files[i], files[j]))
            else:
                joined = not files[i] and not files[j] and code[i].plan == code[j].plan
            if joined:
                parent[find(i)] = find(j)
    groups: dict[int, list[int]] = {}
    for i in range(len(code)):
        groups.setdefault(find(i), []).append(i)
    out = []
    for members in sorted(groups.values(), key=lambda m: m[0]):
        picked = [code[i] for i in members]
        touched = tuple(dict.fromkeys(f for i in members for f in files[i]))
        unlocks = tuple(dict.fromkeys(r.unlock for r in picked if r.unlock))
        accepts = tuple(
            dict.fromkeys(a.strip() for r in picked for a in ACCEPT_RE.findall(_plain(r.block)))
        )
        out.append(
            Cluster(
                id=_cluster_id("CL-", picked[0]),
                sigs=tuple(dict.fromkeys(r.sig for r in picked)),
                plans=tuple(dict.fromkeys(r.base for r in picked)),
                boxes=tuple((r.plan, r.sig, r.id) for r in picked),
                files=touched,
                unlock="; ".join(unlocks) or "none",
                accept="; ".join(accepts),
            )
        )
    return out


def held_clusters(rows) -> list[Cluster]:
    """The HELD rows that wait on named boxes, grouped per plan and blocker set: what the survey lists "blocked behind" and arms."""
    groups: dict[tuple, list[Row]] = {}
    for r in rows:
        named = tuple(b for b in r.blockers if b.sig)
        if r.cls != HELD or not named:
            continue
        groups.setdefault((r.plan, tuple((b.plan, b.sig) for b in named)), []).append(r)
    return [
        Cluster(
            id=_cluster_id("CL-H-", picked[0]),
            sigs=tuple(dict.fromkeys(r.sig for r in picked)),
            plans=(picked[0].base,),
            boxes=tuple((r.plan, r.sig, r.id) for r in picked),
            blockers=tuple(b for b in picked[0].blockers if b.sig),
        )
        for picked in groups.values()
    ]


# ---- seeds -----------------------------------------------------------------------


def classify_seeds(seeds, rows, judged) -> list[Seed]:
    """One `Seed` per `wl_writersnow.collect_seeds` row. A seed whose text names an open box (`PLAN-x.md#<sig8>` or `PLAN-x.md [<sig8>]`) inherits that row's class; `armed`, `unblocked`, `review` and `more` seeds are mechanical by kind; any other seed is UNSURE until the ledger answers its key."""
    import wl_planconc as PC

    by_box = {(r.base, r.sig): r for r in rows}
    out = []
    for raw in seeds or ():
        kind, ref, text = (str(raw.get(k) or "") for k in ("kind", "ref", "text"))
        sid = "S-" + hashlib.sha256(("%s\n%s\n%s" % (kind, ref, text)).encode()).hexdigest()[:10]
        named = sorted(k for k in PC.brief_boxes(text + " " + ref) if k in by_box)
        if named:
            row = by_box[named[0]]
            seed = Seed(sid, kind, ref, text, row.cls, row.cls != UNSURE, named[0])
        elif kind in SEED_CLASSES:
            seed = Seed(sid, kind, ref, text, SEED_CLASSES[kind], True)
        else:
            seed = Seed(sid, kind, ref, text, UNSURE, False)
            answer = judged.get(judgment_key(seed))
            if answer is not None:
                seed = dataclasses.replace(seed, cls=str(answer["class"]), judged=True)
        out.append(seed)
    return out


def _round_since(root, session, now):
    """The start of the round being compiled as `capacity` reads it: the instant of this session's latest recorded round, else the lookback window before `now` (`wl_writersnow.window_start`)."""
    import wl_writersnow as W

    return W.window_start(W.read_rounds(root), session, now)


def gather_seeds(root, session, items, now) -> list[dict]:
    """The seeds of a round starting `now`, read the way `wl_writersnow.start_round` reads them (the window since this session's previous round, the review records and the captured reports)."""
    import wl_writersnow as W

    since = W.window_start(W.read_rounds(root), session, now)
    return W.collect_seeds(
        list(items or ()),
        W.gather_reviews(root),
        W.gather_reports(root, session, since),
        session,
        since,
    )


# ---- the model -------------------------------------------------------------------


def _targets(rows, items, session, now, live_ids, resolve=None) -> dict[str, dict[str, Any]]:
    import wl_writersnow as W

    status = (
        W.runner_status(items, session, now, live_ids, resolve=resolve) if now is not None else {}
    )
    out: dict[str, dict[str, Any]] = {}
    for target in TARGETS:
        mine = [r for r in rows if r.cls == live_class(target)]
        queue = []
        needs: dict[str, int] = {}
        for r in mine:
            can = r.needs_met and not r.blockers
            if can:
                needs[r.needs] = needs.get(r.needs, 0) + 1
            queue.append((r.order if can else len(ORDER_NAMES) - 1, r))
        # The VM fleet check counts as startable (operator ruling ASKED:2026-12-17T05:50Z): a free VMCHECK-SUITE box is settled by the VERIFIED receipt the vm lane writes, so it raises the vm demand; it stays out of the LIVE-VM queue, listed under its own heading.
        suite = [r for r in rows if r.cls == VMCHECK_SUITE] if target == "vm" else []
        owed: list[tuple[str, str]] = []
        for r in suite:
            if not r.blockers and W.startable_for("vm", r.needs, None):
                needs[r.needs] = needs.get(r.needs, 0) + 1
                owed.append((r.plan, r.sig))
        # A free HAND-DRILL box of the target is startable live work too (operator order ASKED:2026-12-17T13:26Z): a per-target runner works the survey's `### HAND-DRILL` list for it, records evidence per box and continues past a failed one, so it raises the target's demand like a LIVE box. It stays out of the LIVE queue, listed under its own heading.
        drills = [r for r in rows if r.cls == HAND_DRILL and r.drill_on == target]
        drill = 0
        for r in drills:
            if _free(r):
                needs[r.needs] = needs.get(r.needs, 0) + 1
                drill += 1
        # Production is counted like every other live target (operator ruling ASKED:2026-12-17T05:50Z, after ASKED:2026-12-08T05:52Z allowed every target): no held-by-default state.
        state, note = status.get(target, ("unstaffed", ""))
        out[target] = {
            "total": len(mine) + len(suite) + len(drills),
            "startable": sum(needs.values()),
            "needs": dict(sorted(needs.items())),
            "vmcheck": len(owed),
            # The free VMCHECK-SUITE boxes the vm count holds, named in the LIVE-VM brief as the vm:check run that settles them (review 454f1002.3): a lane staffed for a count names every box of it.
            "vmcheck_boxes": owed,
            "drill": drill,
            "state": state,
            "note": note,
            "queue": [(o, r.plan, r.sig) for o, r in sorted(queue, key=lambda q: q[0])],
        }
    return out


# ---- the leverage and the small pieces ---------------------------------------------
#
# THE LEVERAGE AND THE SMALL PIECES (operator ruling ASKED:2026-12-17T05:50Z, "Rankings + VM fleet staffing"). A round with no startable cluster still has work: the live runs whose result releases held code, and the mechanical pieces the lead closes in minutes. Both are filters over what the compiler already holds. The reverse graph is built from `Row.blockers`: a blocker naming a box (its sig set) is an edge from that box to the row it holds. A root is any box that is not HELD; walking down from a root through HELD rows reaches the HELD boxes its run releases and the live boxes waiting on it. `## Proof leverage` ranks the free live roots by the HELD boxes they release, then by the HELD boxes they alone hold, then by the waiting live boxes and the boxes the same command ticks; `## Small pieces` lists seven buckets (SMALL_BUCKETS), each with its count and top items.

LEVERAGE_TOP = 10
PIECES_TOP = 8
# The why `wl_plandeps.Graph.task_verdict` gives a box ticked by hand with no `(ticked)` evidence line, carried into the blocker by `_Compiler.blockers`.
TICKED_NO_EVIDENCE = "ticked without"
_BACKTICK_RE = re.compile(r"`([^`\n]+)`")
# A backticked span that reads as a whole shell command (env assignments first, then a program or a shell keyword), not a word or a path quoted in the Accept prose (`privateKey`, `/v1/status`).
SHELL_COMMAND_RE = re.compile(
    r"^(?:[A-Z_][A-Z0-9_]*=\S*\s+)*"
    r"(?:\./\S+|sudo|npm|npx|node|python3?|bash|sh|curl|uv|go|git|gh|rdc|make|pytest|for|test)\s+\S"
)
# A note whose unblocker is the operator (`wl_planbox.note_line`: `[unblocker operator, free]`).
OPERATOR_UNBLOCKER_RE = re.compile(r"\[unblocker operator\b")
SMALL_BUCKETS = (
    ("a", "ticked boxes owed their `(ticked)` evidence line that still hold others"),
    ("b", "parser holds: a blocker ref names no box of its plan"),
    ("c", "landed or present, the lead runs the accept and ticks (by dependents)"),
    ("d", "held only behind finished leases: landing them closes the hold"),
    ("e", "free lead boxes whose note names no operator (by dependents)"),
    ("f", "lead boxes whose note says `unblocker operator`: move them to the batched ask"),
    ("g", "free hand drills with a single-command accept, per target"),
)


def _key(plan: str, sig: str) -> tuple[str, str]:
    return (plan.rsplit("/", 1)[-1], sig)


def accept_commands(block: str) -> list[str]:
    """Every backticked command of the box's Accept lines, in order."""
    out: list[str] = []
    for line in ACCEPT_RE.findall(block or ""):
        out.extend(c.strip() for c in _BACKTICK_RE.findall(line) if c.strip())
    return out


def _single_command(block: str) -> str:
    """The one command of a box whose Accept lines carry exactly one backticked span and that span reads as a whole shell command (SHELL_COMMAND_RE); "" otherwise."""
    cmds = accept_commands(block)
    return cmds[0] if len(cmds) == 1 and SHELL_COMMAND_RE.match(cmds[0]) else ""


def accept_command(block: str) -> str:
    """The command a box's first Accept names: its first backticked span, else the Accept text clipped, else ""."""
    cmds = accept_commands(block)
    if cmds:
        return cmds[0]
    m = ACCEPT_RE.search(block or "")
    return _one_line(m.group(1), 80) if m and m.group(1).strip() else ""


def _free(row: Row) -> bool:
    return row.needs_met and not row.blockers


def row_target(row: Row) -> str:
    """The target a live run of `row` happens on: its LIVE target, the target a HAND-DRILL names, `vm` for a VMCHECK-SUITE box; "" for any other row."""
    if row.target:
        return row.target
    if row.drill_on:
        return row.drill_on
    return "vm" if row.cls == VMCHECK_SUITE else ""


def dependents(rows) -> dict[tuple[str, str], list[Row]]:
    """{(plan basename, sig): the rows one of whose blockers names that box}: the reverse graph of `Row.blockers`."""
    out: dict[tuple[str, str], list[Row]] = {}
    for r in rows:
        for b in r.blockers:
            if b.sig:
                out.setdefault(_key(b.plan or r.plan, b.sig), []).append(r)
    return out


def walk_down(key, children) -> tuple[list[Row], list[Row]]:
    """(HELD rows, live rows) reached from `key` down the reverse graph, through HELD rows only: what a run of `key` releases, and the live boxes that then wait on nothing it holds."""
    held: list[Row] = []
    drills: list[Row] = []
    seen = {key}
    stack = [key]
    while stack:
        for c in children.get(stack.pop(), ()):
            ck = _key(c.plan, c.sig)
            if ck in seen:
                continue
            seen.add(ck)
            if c.cls == HELD:
                held.append(c)
                stack.append(ck)
            elif c.cls in LIVE_RUN_CLASSES:
                drills.append(c)
    return held, drills


def held_roots(rows) -> dict[tuple[str, str], frozenset[tuple[str, str]]]:
    """{HELD row key: the keys of the non-HELD boxes it waits on up HELD chains}; a blocker that names no box adds no root, a cycle adds nothing."""
    by_key = {_key(r.plan, r.sig): r for r in rows}
    memo: dict[tuple[str, str], frozenset[tuple[str, str]]] = {}

    def roots(k, trail) -> frozenset[tuple[str, str]]:
        r = by_key.get(k)
        if r is None or r.cls != HELD:
            return frozenset({k})
        if k in memo:
            return memo[k]
        if k in trail:
            return frozenset()
        got: set[tuple[str, str]] = set()
        for b in r.blockers:
            if b.sig:
                got |= roots(_key(b.plan or r.plan, b.sig), trail | {k})
        memo[k] = frozenset(got)
        return memo[k]

    return {k: roots(k, frozenset()) for k, r in by_key.items() if r.cls == HELD}


def proof_leverage(rows, top=LEVERAGE_TOP) -> tuple[Lever, ...]:
    """The free live roots (a LIVE, VMCHECK-SUITE or HAND-DRILL row with its needs met and no blocker) ranked by `held`, `sole`, `drills` and `ticks` (`Lever`), the first `top` of them."""
    rows = list(rows)
    children = dependents(rows)
    sole: dict[tuple[str, str], int] = {}
    for got in held_roots(rows).values():
        if len(got) == 1:
            (only,) = got
            sole[only] = sole.get(only, 0) + 1
    commands: dict[str, int] = {}
    for r in rows:
        cmd = accept_command(r.block) if r.cls in LIVE_RUN_CLASSES else ""
        if cmd:
            commands[cmd] = commands.get(cmd, 0) + 1
    out = []
    for r in rows:
        if r.cls not in LIVE_RUN_CLASSES or not _free(r):
            continue
        k = _key(r.plan, r.sig)
        held, drills = walk_down(k, children)
        cmd = accept_command(r.block)
        out.append(
            Lever(
                r.plan,
                r.sig,
                r.id,
                row_target(r) or "-",
                cmd or "-",
                commands.get(cmd, 1) if cmd else 1,
                len(held),
                sole.get(k, 0),
                len(drills),
            )
        )
    out.sort(key=lambda lv: (-lv.held, -lv.sole, -lv.drills, -lv.ticks, lv.plan, lv.sig))
    return tuple(out[:top])


def drill_bundles(rows) -> dict[str, dict[str, int]]:
    """{target: {needs: count}} of the live boxes no blocker holds, per target (`row_target`), the bundle a runner of that target takes in one go."""
    out: dict[str, dict[str, int]] = {}
    for r in rows:
        target = row_target(r) if r.cls in LIVE_RUN_CLASSES else ""
        if target and not r.blockers:
            needs = out.setdefault(target, {})
            needs[r.needs] = needs.get(r.needs, 0) + 1
    return {t: dict(sorted(out[t].items())) for t in TARGETS if t in out}


def small_pieces(rows) -> dict[str, list[tuple[Any, str]]]:
    """{bucket letter: [(row or Blocker, why it is small)]} for the seven SMALL_BUCKETS, each ranked as its title says. Bucket a carries the blocker (the ticked box is not an open row); every other bucket carries the row."""
    rows = list(rows)
    children = dependents(rows)
    by_key = {_key(r.plan, r.sig): r for r in rows}

    def reach(r) -> int:
        held, drills = walk_down(_key(r.plan, r.sig), children)
        return len(children.get(_key(r.plan, r.sig), ())) + len(held) + len(drills)

    out: dict[str, list[tuple[Any, str]]] = {k: [] for k, _t in SMALL_BUCKETS}
    owed: dict[tuple[str, str], tuple[Blocker, list[str]]] = {}
    for r in rows:
        for b in r.blockers:
            if b.sig and TICKED_NO_EVIDENCE in b.why:
                entry = owed.setdefault(_key(b.plan or r.plan, b.sig), (b, []))
                entry[1].append(r.id or r.sig)
            if not b.sig and b.why.startswith("missing"):
                out["b"].append(
                    (
                        r,
                        "the ref `%s` names no box (closest: %s)"
                        % (b.ref, _one_line(b.why.removeprefix("missing:").strip(), 80)),
                    )
                )
    for b, held in sorted(owed.values(), key=lambda e: (-len(e[1]), e[0].plan, e[0].sig)):
        out["a"].append((b, "ticked with no evidence line; holds %s" % ", ".join(held[:5])))
    ranked = []
    for r in rows:
        if r.cls in (LANDED_UNTICKED, PRESENT):
            n = reach(r)
            ranked.append(("c", n, r, "%s; %d box(es) wait on it" % (r.cls, n)))
        elif r.cls == CODE_LEAD and OPERATOR_UNBLOCKER_RE.search(r.note):
            ranked.append(("f", 0, r, "the note's unblocker is the operator"))
        elif r.cls == CODE_LEAD and _free(r) and "operator" not in r.note.lower():
            n = reach(r)
            ranked.append(("e", n, r, "a lead step; %d box(es) wait on it" % n))
        elif r.cls == HAND_DRILL and _free(r) and _single_command(r.block):
            ranked.append(
                ("g", 0, r, "on %s: `%s`" % (r.drill_on or "?", _single_command(r.block)))
            )
    ranked.sort(key=lambda q: (q[0], -q[1], q[2].drill_on, q[2].plan, q[2].sig))
    for bucket, _n, r, why in ranked:
        out[bucket].append((r, why))
    for k, got in held_roots(rows).items():
        leases = [by_key.get(g) for g in got]
        if got and all(
            lr is not None and lr.cls == IN_LEASE and lr.lease_status == "finished" for lr in leases
        ):
            names = sorted({lr.lease or "?" for lr in leases if lr is not None})
            out["d"].append((by_key[k], "land lease %s" % ", ".join(names)))
    return out


def state_signature(
    rows, clusters, held, targets, seeds, unjudged, on_hold=None, leverage=None
) -> str:
    """The deterministic signature of a compiled state (module docstring, THE STATE SIGNATURE). `on_hold` ({cluster id: note}, `wl_writersnow.held_cluster_ids`) enters it only when a cluster is held, so a state with no cluster hold signs as it did before cluster holds existed. `leverage` (the `proof_leverage` top) enters it, in rank order, whenever it is not empty, so a change in the top is a moved queue."""
    body = {
        "rows": sorted(
            [
                r.base,
                r.sig,
                r.cls,
                r.rule,
                sorted([b.ref, b.plan.rsplit("/", 1)[-1], b.sig, b.cls] for b in r.blockers),
                r.needs,
                r.needs_met,
                [r.binding, r.lease, r.commits, sorted(r.landed)],
                r.unlock,
            ]
            for r in rows
        ),
        "clusters": sorted([c.id, sorted(c.sigs)] for c in (*clusters, *held)),
        "targets": {t: [v["startable"], v["state"], v["note"]] for t, v in sorted(targets.items())},
        "seeds": sorted(s.id for s in seeds),
        "unjudged": sorted(list(k) for k in unjudged),
    }
    if on_hold:
        body["on_hold"] = sorted(on_hold)
    if leverage:
        body["leverage"] = [
            [lv.plan.rsplit("/", 1)[-1], lv.sig, lv.ticks, lv.held, lv.sole, lv.drills]
            for lv in leverage
        ]
    blob = json.dumps(body, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(blob.encode("utf-8")).hexdigest()


def compile_survey(
    root,
    *,
    session="",
    items=(),
    bindings=None,
    ready=None,
    seeds=None,
    judgments=None,
    now=None,
    live_ids=(),
    probe=None,
    plans=None,
    trees=None,
    graph=None,
    resolve=None,
    since=None,
    notes=None,
    lease_tip=None,
) -> Model:
    """The survey model of the checkout at `root`.

    `notes` are the rows of `agent/ledgers/plan-box-progress.jsonl` (None reads the ledger) and `lease_tip` the lease reader `wl_planbox.note_wait` ages a `lease:` unblocker with (None: the real lease trees); `apply_notes` shows each box's newest note and holds a box whose unblocker has not moved.

    `resolve` reads the `until:` clauses of the `runner-hold:` items (`wl_writersnow.runner_status`; None: the real `wl_writersnow.hold_resolver(root, items, session)`). A hold whose every clause holds gives its target the state `released`, which the `## Staffing` cell shows, which counts as unstaffed for `quiet`, and which moves the `state_sig`.

    `plans` are the plan rels of the round (default: the `## Promoted` entries of QUEUE.md). `items` are the worklist records and `session` the session they are read for (the runner and hold tokens, the staffed clusters). `bindings` is `wl_boxaudit.bindings`'s answer ({(rel, sig): row}; None reads it), `ready` the (ready, skipped) pair of `wl_boxready.ready_boxes` (None reads it with `probe`), `probe` a `wl_boxready.NeedsProbe` (None: `default_probe(root)`), `trees` the lease trees the absence check reads (None: `default_trees(root)`), `seeds` the `collect_seeds` rows (None: no seed; `gather_seeds` reads them), `judgments` the ledger rows (None reads the ledger), `now` the instant the runner and hold tokens are aged against (None: `wl_core.utcnow()`), `live_ids` the live worker ids (of which only the agents, `wl_writersnow.live_agent_ids`, staff a cluster), `since` the round's start that an item must be first written at or after to staff the review cluster by naming its id (None: `wl_writersnow.window_start` over the recorded rounds).
    """
    import wl_boxready as B
    import wl_core as C
    import wl_plandeps as D
    import wl_writersnow as W

    root = str(root)
    items = list(items or ())
    rels = list(plans) if plans is not None else _promoted(root)
    if graph is None:
        graph = D.Graph.load(root)
    if probe is None:
        probe = B.default_probe(root)
    if bindings is None:
        import wl_boxaudit as BA

        bindings = BA.bindings(root, items=items)
    if ready is None:
        ready = B.ready_boxes(
            root,
            rels,
            items=items,
            graph=graph,
            probe=probe,
            live_agents=B.live_agent_ids(root, session, live_ids),
            bindings=bindings,
        )
    if trees is None:
        trees = default_trees(root)
    judged = _judged(read_judgments(root) if judgments is None else judgments)
    boxes = _read_boxes(root, rels)
    comp = _Compiler(root, boxes, bindings, ready[0], ready[1], judged, probe, trees, graph)
    rows = apply_notes(root, comp.run(), notes, items, now or C.utcnow(), lease_tip)
    plan_owns = {b.rel: b.plan_owns for b in boxes}
    clusters = code_clusters(rows, plan_owns)
    seed_rows = classify_seeds(seeds, rows, judged)
    review = [s for s in seed_rows if s.kind == "review"]
    if review:
        clusters.append(Cluster(id=REVIEW_CLUSTER_ID, sigs=(), review=True))
    held = held_clusters(rows)
    if resolve is None:
        resolve = W.hold_resolver(root, items, session)
    targets = _targets(rows, items, session, now or C.utcnow(), live_ids, resolve)
    # A cluster a standing `runner-hold:<cluster-id>` item holds is no free work, as `wl_writersnow.capacity` reads it, so the verb's staffing order and the hook's agree; a released or expired hold puts it back.
    on_hold = W.held_cluster_ids(
        W.runner_status(items, session, now or C.utcnow(), live_ids, resolve=resolve)
    )
    unsure = tuple(
        Unsure(r.plan, r.sig, r.id, judgment_key(r), r.block, r.candidates, r.check, r.rule)
        for r in rows
        if r.cls == UNSURE
    )
    unjudged = [u.key for u in unsure] + [judgment_key(s) for s in seed_rows if s.cls == UNSURE]
    totals: dict[str, int] = {}
    for r in rows:
        totals[r.cls] = totals.get(r.cls, 0) + 1
    leverage = proof_leverage(rows)
    # Staffed: a sig a `[>]` item leased to a live agent names, or one an IN-FLIGHT binding holds; an open note or a shell lease never staffs (operator ruling #48709b8c, F1).
    # A read that raises staffs nothing through its source and is named in `staffing_error`, the rule `wl_writersnow.capacity` applies: the compile never aborts on it and a cluster it would have staffed is offered as free.
    staffing: dict[str, str] = {}
    named = W.named_sigs(
        items,
        session,
        W._staffing_read(staffing, "agents", lambda: W.live_agent_ids(root, session, live_ids)),
        W._staffing_read(staffing, "bound", lambda: W.in_flight_sigs(bindings)),
    )
    # The review cluster is free unless `wl_writersnow.review_cluster_staffed` says it is staffed, the decision `capacity` makes on the same items: an item of this session first written since the round began names its id, or one in-flight item names every finding id its seeds carry.
    review_staffed = W.review_staffed(
        items,
        session,
        since if since is not None else _round_since(root, session, now or C.utcnow()),
    )
    review_ids = [c.id for c in clusters if c.review]
    review_refs = " ".join(_one_line(s.ref, 40) for s in seed_rows if s.kind == "review")

    def _free(c) -> bool:
        if c.review:
            cluster = {"id": c.id, "findings": W.FINDING_ID_RE.findall(review_refs)}
            return not W.review_cluster_staffed(review_staffed, items, session, cluster, review_ids)
        return bool(c.sigs and not any(s in named for s in c.sigs))

    free = tuple(c.id for c in clusters if c.id not in on_hold and _free(c))
    unstaffed = [
        t for t, v in targets.items() if v["startable"] and v["state"] in W.UNSTAFFED_STATES
    ]
    return Model(
        rows=tuple(rows),
        clusters=tuple(clusters),
        held=tuple(held),
        targets=targets,
        seeds=tuple(seed_rows),
        unsure=unsure,
        totals={c: totals[c] for c in CLASSES if c in totals},
        quiet=not free and not unstaffed and not unjudged,
        state_sig=state_signature(
            rows, clusters, held, targets, seed_rows, unjudged, on_hold, leverage
        ),
        free=free,
        staffing_error=staffing.get("staffing_error", ""),
        leverage=leverage,
    )


def staffing_cap(model: Model, round_id=None, survey=None, me8=None, mem_gb=None) -> dict:
    """The facts `wl_writersnow.staffing_order` reads, from a compiled model: `free` the model's free clusters as `wl_writersnow.parse_survey` reads them back from `render(model)` (so each carries the head and files the hook will read from the written survey), `targets` one row per live target in the hook's order with the model's startable count, state and note, `round`, `survey`, `who` and the memory room of `mem_gb` (None: unknown, no cut)."""
    import wl_writersnow as W

    clusters, _table = W.parse_survey(render(model))
    free = set(model.free)
    return {
        "round": round_id,
        "survey": survey,
        "who": me8,
        "free": [c for c in clusters or () if c["id"] in free],
        "targets": [
            {
                "target": t,
                "startable": model.targets[t]["startable"],
                "needs": {},
                "drill": model.targets[t].get("drill", 0),
                "state": model.targets[t]["state"],
                "note": model.targets[t]["note"],
            }
            for t in W.LIVE_TARGETS
        ],
        "mem_gb": mem_gb,
        "mem_room": W.mem_room(mem_gb),
    }


def staffing_order(model: Model, round_id=None, survey=None, me8=None, mem_gb=None) -> str:
    """The staffing order of a compiled model, for the survey verb: `wl_writersnow.staffing_order(staffing_cap(...))`, the renderer the Stop hook's `ready-unstaffed` check prints from `capacity`, so the verb and the hook print the same bytes for the same state. "" when the model has no free cluster and no unstaffed target."""
    import wl_writersnow as W

    return W.staffing_order(staffing_cap(model, round_id, survey, me8, mem_gb), me8)


# ---- the survey text -------------------------------------------------------------


def needs_cell(row: Row) -> str:
    """The section 1 needs cell. A live box a note holds reads `note-hold (<needs>)`, which `wl_writersnow.survey_rows` reads as no known need, so the hook counts it as not startable exactly as the compiler does."""
    return "note-hold (%s)" % row.needs if row.note_hold and row.cls in LIVE_CLASSES else row.needs


def group_cell(row: Row) -> str:
    """The section 1 group cell: the survey-group token first, the class behind it when it says more. A HAND-DRILL row names its target behind the token, `HAND-DRILL (on bench)`."""
    if row.cls == UNSURE:
        return "UNSURE (%s)" % " or ".join(row.candidates)
    cls = row.cls
    if cls in (LANDED_UNTICKED, PRESENT) and row.accept and cls != row.group:
        cls = "%s %s" % (cls, row.accept)
    if row.drill_on:
        cls = "on %s" % row.drill_on
    if row.judged:
        cls += ", judged"
    return row.group if cls == row.group else "%s (%s)" % (row.group, cls)


def box_token(plan: str, sig: str) -> str:
    """`BOX:<plan rel>#<sig8>`, the token `wl_armed` arms on and `wl_writersnow.held_clusters` reads a blocker from."""
    return "BOX:%s#%s" % (plan, sig)


def _label(plan: str, sig: str, box_id: str) -> str:
    stem = plan.rsplit("/", 1)[-1].removesuffix(".md").removeprefix("PLAN-")
    return "%s#%s %s" % (stem, sig, box_id) if box_id else "%s#%s" % (stem, sig)


def render(model: Model, armed_dir: str | None = None) -> str:
    """The survey text of `model`, in the section order /r-writers reads. No timestamp, HEAD or round id is written: an unchanged state renders the same bytes. `armed_dir` is where the verb writes the armed brief drafts (`<armed_dir>/<blocker sig>.md`); without it the `## Armed` rows carry `-` for the draft, which `--arm-from-survey` refuses."""
    import wl_writersnow as W

    out: list[str] = []
    add = out.append
    add("# writers-now survey (compiled)")
    add("")
    # The line `wl_writersnow.embedded_state_sig` reads back, written by its own writer so the two cannot drift.
    add(W.state_sig_line(model.state_sig))
    add("")
    add(
        "Compiled by `.claude/hooks/stop/wl_survey.py`: every row carries the rule that classed it. "
        "A class outside the survey groups is written behind its group, so the hook's readers see every box."
    )
    add("")
    add("## Staffing")
    add("")
    add("| target | startable | runner item or hold reason |")
    add("|---|---|---|")
    for target in TARGETS:
        t = model.targets[target]
        needs = ", ".join("%s %d" % kv for kv in t["needs"].items()) or "none startable"
        if t.get("vmcheck"):
            needs += "; %d owed to the vm:check receipt" % t["vmcheck"]
        if t.get("drill"):
            needs += "; " + W.DRILL_CELL % t["drill"]
        state = t["state"] if not t["note"] else "%s: %s" % (t["state"], t["note"])
        add(
            "| %s | %d of %d (%s) | %s |"
            % (target, t["startable"], t["total"], needs, _one_line(state))
        )
    add("")
    add("## 1. Boxes per plan (table order)")
    add("")
    add("Columns: `sig8 | box (first %d characters) | group | needs | evidence`." % BOX_TEXT_MAX)
    plan = None
    for r in model.rows:
        if r.plan != plan:
            plan = r.plan
            add("")
            add("### %s" % r.base)
            add("")
            add("| sig8 | box | group | needs | evidence |")
            add("|---|---|---|---|---|")
        add(
            "| %s | %s | %s | %s | %s |"
            % (r.sig, _one_line(r.text, BOX_TEXT_MAX), group_cell(r), needs_cell(r), r.evidence)
        )
    add("")
    add("## Totals")
    add("")
    add("| group | boxes |")
    add("|---|---|")
    for cls, n in model.totals.items():
        add("| %s | %d |" % (cls, n))
    add("| total | %d |" % len(model.rows))
    add("")
    _render_leverage(model, add)
    _render_pieces(model, add)
    _render_code(model, add)
    _render_live(model, add)
    for title, cls in (("GITHUB", GITHUB), ("TIME", TIME)):
        add("## %s" % title)
        add("")
        for r in model.by_class(cls):
            add("- %s: %s" % (_label(r.plan, r.sig, r.id), r.evidence))
        add("")
    add("## OPERATOR items (verbatim)")
    add("")
    for r in model.by_class(OPERATOR):
        add("- %s: %s" % (_label(r.plan, r.sig, r.id), _one_line(r.text, 400)))
    add("")
    add("## UNSURE")
    add("")
    add(
        "One row per box no rule decides. The judge answers each with one class; the answer is "
        "appended to `%s` under the row's key and replayed until the key changes." % LEDGER_REL
    )
    add("")
    add("| key (plan, sig, block, binding) | candidates | failing check |")
    add("|---|---|---|")
    for u in model.unsure:
        add(
            "| %s | %s | %s |"
            % (" ".join(k or "-" for k in u.key), ", ".join(u.candidates), _one_line(u.check))
        )
    add("")
    add("## Seeds")
    add("")
    add("| id | kind | ref | class | text |")
    add("|---|---|---|---|---|")
    for s in model.seeds:
        cls = s.cls if s.box is None else "%s (%s#%s)" % (s.cls, s.box[0], s.box[1])
        add(
            "| %s | %s | %s | %s | %s |"
            % (s.id, s.kind, _one_line(s.ref, 60), cls, _one_line(s.text))
        )
    add("")
    add("## Armed")
    add("")
    armed = list(model.held)
    if armed:
        add("| blocker | dependent sigs | trigger | brief draft path |")
        add("|---|---|---|---|")
        for c in armed:
            tokens = [box_token(b.plan, b.sig) for b in c.blockers]
            draft = (
                "-"
                if armed_dir is None
                else "%s/%s.md" % (armed_dir.rstrip("/"), c.blockers[0].sig)
            )
            add(
                "| %s | %s | %s | %s |"
                % (" AND ".join(tokens), " ".join(c.sigs), " AND ".join(tokens), draft)
            )
    else:
        add("No box is held behind another box.")
    add("")
    return "\n".join(out)


def _render_leverage(model: Model, add) -> None:
    add("## Proof leverage")
    add("")
    add(
        "The free live runs ranked by the HELD boxes their result releases (THE LEVERAGE AND THE "
        "SMALL PIECES); with no startable cluster the lead staffs the top rows. A bundle row counts "
        "a target's live boxes no blocker holds, by need."
    )
    add("")
    add("| root | target | command | ticks directly | HELD released | sole-root HELD |")
    add("|---|---|---|---|---|---|")
    for lv in model.leverage:
        cmd = _sigless(_one_line(lv.command, 100))
        add(
            "| %s | %s | `%s` | %d | %d | %d |"
            % (_label(lv.plan, lv.sig, lv.id), lv.target, cmd, lv.ticks, lv.held, lv.sole)
        )
    for target, needs in drill_bundles(model.rows).items():
        counts = ", ".join("%s %d" % kv for kv in needs.items())
        add(
            "| bundle | %s | %d free drills (%s) | - | - | - |"
            % (target, sum(needs.values()), counts)
        )
    add("")


FACTS_VERSION = 1


def facts_path_for(survey) -> pathlib.Path:
    """`<survey stem>.facts.json` beside the survey and its `.sigs` sidecar."""
    p = pathlib.Path(survey)
    return p.with_name(p.stem + ".facts.json")


def _facts_cluster(c: Cluster) -> dict:
    return {
        "id": c.id,
        "boxes": [{"plan": plan, "sig": sig} for plan, sig, _id in c.boxes],
        "files": list(c.files),
    }


def facts_doc(model: Model, dry_run: bool, now=None) -> dict:
    """The machine-readable facts of a compiled survey (the reader is `scripts/dev/brief_facts.py`): `totals` equal the markdown `## Totals`, `clusters.startable` are the clusters in `Model.free` and `clusters.held` the held ones, `leverage` the `## Proof leverage` rows and `small_pieces` the `## Small pieces` buckets as {plan, sig, why}."""
    when = now or datetime.datetime.now(datetime.UTC)
    pieces = small_pieces(model.rows)
    return {
        "version": FACTS_VERSION,
        "dry_run": bool(dry_run),
        "written_at": when.astimezone(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "state_sig": model.state_sig,
        "totals": dict(model.totals),
        "targets": [
            {
                "target": t,
                "startable": v["startable"],
                "state": v["state"],
                "item": v.get("note", ""),
            }
            for t, v in model.targets.items()
        ],
        "clusters": {
            "startable": [_facts_cluster(c) for c in model.clusters if c.id in model.free],
            "held": [_facts_cluster(c) for c in model.held],
        },
        "leverage": [dataclasses.asdict(lv) for lv in model.leverage],
        "small_pieces": {
            letter: [
                {"plan": item.plan, "sig": item.sig, "why": why} for item, why in pieces[letter]
            ]
            for letter, _title in SMALL_BUCKETS
        },
    }


def write_facts(model: Model, survey, dry_run: bool, now=None) -> pathlib.Path:
    """Write `facts_doc` beside `survey` (`facts_path_for`) and return the path."""
    path = facts_path_for(survey)
    path.write_text(
        json.dumps(facts_doc(model, dry_run, now), sort_keys=True, indent=1) + "\n",
        encoding="utf-8",
    )
    return path


def _piece_label(item) -> str:
    return _label(item.plan, item.sig, item.id)


def _render_pieces(model: Model, add) -> None:
    add("## Small pieces")
    add("")
    add(
        "Mechanical pieces the lead closes in minutes, each bucket a filter over the compiled rows; "
        "with no startable cluster the lead works them top-down."
    )
    add("")
    pieces = small_pieces(model.rows)
    for letter, title in SMALL_BUCKETS:
        got = pieces[letter]
        add("### (%s) %s (%d)" % (letter, title, len(got)))
        add("")
        for item, why in got[:PIECES_TOP]:
            add("- %s: %s" % (_piece_label(item), _one_line(why, 160)))
        if len(got) > PIECES_TOP:
            add("- and %d more" % (len(got) - PIECES_TOP))
        add("")


def _render_code(model: Model, add) -> None:
    add("## CODE boxes clustered by shared files")
    add("")
    add("### Lead steps that come first (minutes, no writer)")
    add("")
    leases: dict[str, list[Row]] = {}
    for r in model.by_class(IN_LEASE):
        leases.setdefault(r.lease or "?", []).append(r)
    step = 0
    for lease, rows in sorted(leases.items()):
        step += 1
        add(
            "%d. Land lease %s: %s."
            % (step, lease, ", ".join(_label(r.plan, r.sig, r.id) for r in rows))
        )
    for kind, text in (
        ("local", "Run the accept and tick"),
        ("live", "Landed, the accept is a live run"),
    ):
        rows = [r for r in model.rows if r.cls in (LANDED_UNTICKED, PRESENT) and r.accept == kind]
        if rows:
            step += 1
            add("%d. %s: %s." % (step, text, ", ".join(_label(r.plan, r.sig, r.id) for r in rows)))
    closed = model.by_class(CLOSED_BY_RULING)
    if closed:
        step += 1
        add(
            "%d. Close by ruling: %s."
            % (step, ", ".join(_label(r.plan, r.sig, r.id) for r in closed))
        )
    if not step:
        add("None.")
    add("")
    add("### Startable now")
    add("")
    add("| id | plan | boxes (sig8) | unlock | Owns (files) | accept |")
    add("|---|---|---|---|---|---|")
    for c in model.clusters:
        if c.review:
            refs = ", ".join(_one_line(s.ref, 40) for s in model.seeds if s.kind == "review")
            add(
                "| %s | review findings (box none) | %s | none | the files the findings name | one `--review-mark` per finding |"
                % (c.id, refs)
            )
            continue
        boxes = ", ".join("%s `%s`" % (bid or "box", sig) for _p, sig, bid in c.boxes)
        add(
            "| %s | %s | %s | %s | %s | %s |"
            % (
                c.id,
                ", ".join(c.plans),
                boxes,
                _one_line(c.unlock),
                _one_line(", ".join(c.files)),
                _sigless(_one_line(c.accept)) or "the box's own accept",
            )
        )
    add("")
    add("### Blocked behind a landing or a live box (armed, not started)")
    add("")
    add("| cluster | boxes | blocker |")
    add("|---|---|---|")
    for c in model.held:
        boxes = ", ".join("%s `%s`" % (bid or "box", sig) for _p, sig, bid in c.boxes)
        blockers = " and ".join(
            "%s (%s, %s)" % (box_token(b.plan, b.sig), b.id or "box", b.cls or "open")
            for b in c.blockers
        )
        add("| %s | %s %s | %s |" % (c.id, c.plans[0], boxes, blockers))
    add("")
    add("### Held for another reason")
    add("")
    listed = {s for c in model.held for s in c.sigs}
    for r in model.by_class(HELD):
        if r.sig not in listed:
            add("- %s: %s" % (_label(r.plan, r.sig, r.id), r.evidence))
    add("")
    add("### Lead cluster (no lease)")
    add("")
    for r in model.by_class(CODE_LEAD):
        add("- %s: %s" % (_label(r.plan, r.sig, r.id), _one_line(r.text, 100)))
    add("")


def _render_live(model: Model, add) -> None:
    by_key = {(r.plan, r.sig): r for r in model.rows}
    add("## LIVE run order per target")
    add("")
    for target in ("vm", "bench", "hostinger", "prod"):
        t = model.targets[target]
        add("### %s (%d boxes)" % (live_class(target), len(t["queue"])))
        add("")
        step = 0
        for order, name in enumerate(ORDER_NAMES):
            rows = [by_key[(p, s)] for o, p, s in t["queue"] if o == order]
            if not rows:
                continue
            step += 1
            add(
                "%d. %s (%d): %s"
                % (step, name, len(rows), "; ".join(_label(r.plan, r.sig, r.id) for r in rows))
            )
        owed = [by_key[k] for k in t.get("vmcheck_boxes", ())]
        if owed:
            step += 1
            add(
                "%d. the vm:check run whose VERIFIED receipt settles the VMCHECK-SUITE boxes (%d): %s"
                % (step, len(owed), "; ".join(_label(r.plan, r.sig, r.id) for r in owed))
            )
        add("")
    for cls in OFF_RUNNER_CLASSES:
        rows = model.by_class(cls)
        add("### %s (%d boxes)" % (cls, len(rows)))
        add("")
        add(OFF_RUNNER_NOTE[cls])
        add("")
        for r in rows:
            on = " (on %s)" % r.drill_on if r.drill_on else ""
            add("- %s%s: %s" % (_label(r.plan, r.sig, r.id), on, r.evidence))
        add("")


_SIG_RE = re.compile(r"(?<![#0-9A-Za-z])([0-9a-f]{8})(?![0-9A-Za-z])")


def _sigless(text: str) -> str:
    """A cell with every bare 8-hex token broken, so `parse_survey` never reads an accept's commit sha or digest as one of the cluster's boxes."""
    return _SIG_RE.sub(lambda m: m.group(1)[:4] + "…" + m.group(1)[4:], text)


# ---- the class of every open box, for the QUEUE.md in-flight readings ------------------
# Operator ruling ASKED:2026-12-07T07:44Z: the operator sees what the open Promoted boxes wait on, by the class this compiler gives each box. The count rides the runtime in-flight block (`wl_planqueue.promoted_detail_lines`), never the committed progress block: it reads the judgment ledger, which the commit-time copy and the RC export of check:ci-plan-record do not hold the way the working tree does (worklist #30a6614f). `box_classes` runs the same rules over the PLAN FILES AND THE JUDGMENT LEDGER ONLY: no binding (a lease is local state), no worklist item, no lease tree, every `Needs:` taken as met (`static_probe`: a need gates staffing, not what the box waits on), and no file read by the absence rule (`8-static`: a READY writer box is CODE-START unless a judge answered it), so the count moves with a plan or a judgment and not with every code commit. A box whose class rests on a binding in the live survey (IN-LEASE, LANDED-UNTICKED) therefore reads here by its text and its judgment alone; the partly done line (`agent/ledgers/plan-box-progress.jsonl`) carries the landed parts.
#
# CACHED BY INPUT HASH. Classing the Promoted queue costs about 2 s cold (838 open boxes: the graph 0.2 s, `ready_boxes` 1.0 s, the box read 0.3 s, the rules 0.6 s; measured 2026-12-07), too slow for a render every Stop-hook run pays. The answer is cached under TMPDIR, keyed on the bytes of every plan file under agent/plans, the judgment ledger, the plan rels asked for and the source of the modules the rules live in; hashing those costs about 30 ms. A commit moves no key.

# The seven things an open box waits on, in the order the block names them, and the bucket of each class.
WAITS = ("code", "live", "unticked", "time", "operator", "github", "unsure")
WAIT_OF = {
    CODE_START: "code",
    CODE_LEAD: "code",
    HELD: "code",
    IN_LEASE: "code",
    LANDED_UNTICKED: "unticked",
    CLOSED_BY_RULING: "unticked",
    PRESENT: "unticked",
    GITHUB: "github",
    TIME: "time",
    OPERATOR: "operator",
    CONTINGENT: "code",
    UNSURE: "unsure",
    **dict.fromkeys(LIVE_CLASSES, "live"),
    **dict.fromkeys(OFF_RUNNER_CLASSES, "live"),
}
CLASS_CACHE_NAME = "planqueue-classes-%s.json"
# The modules whose rules decide a class: a change to any of them retires every cached answer.
_CLASS_SOURCES = (
    "wl_survey.py",
    "wl_boxready.py",
    "wl_plandeps.py",
    "wl_planrec.py",
    "wl_planenforce.py",
    "wl_writersnow.py",
)


def static_probe():
    """A `wl_boxready.NeedsProbe` that answers every need as met, so no class depends on a receipt, a deploy record or the upstream."""
    import wl_boxready as B

    def met(*_args) -> bool:
        return True

    return B.NeedsProbe(vmcheck=met, bench=met, pushed=met)


@dataclasses.dataclass(frozen=True)
class TrackedView:
    """Where the box ledger's HISTORY is read for the pace line (`wl_planqueue.pace`): `git` is the directory git runs in ("" when none) and `rev` the commit the history is walked from. The ledger itself is never read here: the pace reads it from the root being rendered, so every copy of a commit renders from the ledger that commit carries.

    ONE ROOT READS IT: the working tree the in-flight block is rendered in (`wl_planqueue.promoted_detail_lines`). The pace never reaches the committed progress block, so no export or commit-time copy reads a history. A root git does not take as its own work tree (a fixture, a copy) has no tracked view and renders no pace numbers.

    Every git query goes through `wl_core.git_run`, whose HEAD-keyed cache answers a warm Stop-hook run without a process (test_wl_stop_speed_git).
    """

    git: str = ""
    rev: str = "HEAD"

    def _run(self, *args) -> bytes | None:
        import wl_core as C

        if not self.git:
            return None
        got = C.git_run(self.git, list(args), timeout=60)
        if got is None or got[0] != 0:
            return None
        return got[1]

    def _text(self, *args) -> str | None:
        out = self._run(*args)
        return None if out is None else out.decode("utf-8", "replace")

    def log(self, rel: str) -> list[tuple[str, int]]:
        """[(sha, author epoch)] of the commits reachable from `rev` that touch `rel`, newest first."""
        out = []
        for line in (self._text("log", "--format=%H %at", self.rev, "--", rel) or "").splitlines():
            sha, _, at = line.partition(" ")
            if at.strip().isdigit():
                out.append((sha, int(at)))
        return out

    def show(self, sha: str, rel: str) -> str | None:
        return self._text("show", "%s:%s" % (sha, rel))


def tracked_view(root) -> TrackedView:
    """The `TrackedView` of `root`: `root` itself when git takes it as a work tree, else none."""
    import wl_core as C

    base = pathlib.Path(root).resolve()
    got = C.git_run(str(base), ["rev-parse", "--show-toplevel"])
    if got is not None and got[0] == 0:
        top = got[1].decode("utf-8", "replace").strip()
        if top and pathlib.Path(top).resolve() == base:
            return TrackedView(str(base))
    return TrackedView()


def classify_boxes(root, rels, *, judgments=None, graph=None, bindings=None, clusters=False):
    """{(plan rel, sig): class} of every open box of `rels`, by the compiler's rules over the plan files and the judgment ledger alone (the section comment above). `judgments` are the ledger rows (None reads the ledger). `bindings` (`wl_boxaudit.bindings`' answer; None: none) lets rule 5 and the judgment key read each box's binding state, so a judge's answer to a JUDGED-PARTIAL box applies; the IDLE CAPACITY block passes them (`wl_boxready.survey_holds`), the queue block does not. With `clusters` the answer is the pair (classes, [the sigs of each `code_clusters` cluster of the same rows]), the file-disjoint clusters a survey compiled now would write."""
    import wl_boxready as B
    import wl_plandeps as D

    root = str(root)
    rels = list(dict.fromkeys(rels))
    if graph is None:
        graph = D.Graph.load(root)
    probe = static_probe()
    ready, skipped = B.ready_boxes(
        root, rels, items=(), graph=graph, probe=probe, live_agents=(), bindings={}
    )
    judged = _judged(read_judgments(root) if judgments is None else judgments)
    boxes = _read_boxes(root, rels)
    comp = _Compiler(
        root, boxes, dict(bindings or {}), ready, skipped, judged, probe, (), graph, static=True
    )
    rows = comp.run()
    classes = {(r.plan, r.sig): r.cls for r in rows}
    if not clusters:
        return classes
    plan_owns = {b.rel: b.plan_owns for b in boxes}
    return classes, [tuple(c.sigs) for c in code_clusters(rows, plan_owns)]


def _class_digest(path, rel) -> bytes | None:
    """The digest of one plan file as `_class_key` reads it, None when it cannot be read.

    QUEUE.md is read without its in-flight block, which every stop rewrites with its own lease and writer rows and no rule here reads: with it in the key, each stop retired the answer the stop before had just computed."""
    import wl_planqueue

    try:
        data = path.read_bytes()
    except OSError:
        return None
    if rel == wl_planqueue.QUEUE_REL:
        text = data.decode("utf-8", "surrogateescape")
        if wl_planqueue.INFLIGHT_HEADING in text:
            data = wl_planqueue.with_inflight(text, "").encode("utf-8", "surrogateescape")
    return hashlib.sha256(data).digest()


def _class_key(root, rels) -> str:
    import wl_core
    import wl_planbox as PB

    h = hashlib.sha256()
    h.update(json.dumps(list(rels)).encode("utf-8"))
    base = pathlib.Path(root)
    for path in sorted((base / "agent" / "plans").rglob("*.md")):
        rel = path.relative_to(base).as_posix()
        digest = wl_core.file_memo("class-key", path, functools.partial(_class_digest, path, rel))
        if digest is not None:
            h.update(b"\0p\0" + rel.encode("utf-8") + b"\0" + digest)
    ledgers = [base / LEDGER_REL, PB.progress_path(base)]
    for path in ledgers + [pathlib.Path(__file__).with_name(n) for n in _CLASS_SOURCES]:
        try:
            h.update(b"\0s\0" + path.read_bytes())
        except OSError:
            h.update(b"\0missing\0" + str(path).encode("utf-8"))
    return h.hexdigest()


def _class_cache_path(root, bound=False) -> pathlib.Path:
    base = pathlib.Path(os.environ.get("TMPDIR", "/tmp"), "claude-worklist", ".judge")
    tag = hashlib.sha1(str(pathlib.Path(root).resolve()).encode("utf-8")).hexdigest()[:12]
    return base / (CLASS_CACHE_NAME % (tag + ("-bound" if bound else "")))


def box_classes(root, rels, bindings=None) -> dict[tuple[str, str], str]:
    """`classify_boxes`, cached by input hash (the section comment above). A cache that cannot be read or written is ignored: the answer is computed. With `bindings` the rows enter the key and the answer is kept in a file of its own, so the queue block's reading (no bindings) and the IDLE CAPACITY block's do not evict each other."""
    return _box_reading(root, rels, bindings)[0]


def box_clusters(root, rels, bindings=None) -> list[tuple[str, ...]]:
    """The sigs of each CODE-START cluster `classify_boxes(..., clusters=True)` compiles from the same rows as `box_classes`, read from the same cache entry. `wl_boxready.survey_holds` reads it so a `runner-hold:<cluster-id>` holds every box a survey compiled now would put beside the sig the id carries, not only the boxes the newest round's survey listed (Stop-hook misfire #4e3efd3b: CK1 17420246 joined CL-DO19-41ac618b after the 12:10Z round and the block named it while the hold stood)."""
    return _box_reading(root, rels, bindings)[1]


def _box_reading(root, rels, bindings=None):
    root = str(root)
    rels = list(dict.fromkeys(rels))
    key = _class_key(root, rels)
    if bindings is not None:
        bound = sorted(
            [str(rel), str(sig), json.dumps(row, sort_keys=True, default=repr)]
            for (rel, sig), row in bindings.items()
        )
        key = hashlib.sha256((key + json.dumps(bound)).encode("utf-8")).hexdigest()
    cache = _class_cache_path(root, bound=bindings is not None)
    try:
        doc = json.loads(cache.read_text(encoding="utf-8"))
        if doc.get("key") == key and isinstance(doc.get("clusters"), list):
            return (
                {(p, s): c for p, s, c in doc.get("classes") or []},
                [tuple(c) for c in doc["clusters"]],
            )
    except (OSError, ValueError, AttributeError, TypeError):
        pass
    got, clusters = classify_boxes(root, rels, bindings=bindings, clusters=True)
    _write_cache(
        cache,
        {
            "key": key,
            "classes": sorted([p, s, c] for (p, s), c in got.items()),
            "clusters": [list(c) for c in clusters],
        },
    )
    return got, clusters


def _write_cache(path: pathlib.Path, doc: dict) -> None:
    """Write a cache file atomically; a failure is ignored, since every cache here is a memo of a computed answer."""
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_name(path.name + ".%d.tmp" % os.getpid())
        tmp.write_text(json.dumps(doc), encoding="utf-8")
        os.replace(tmp, path)
    except OSError:
        pass

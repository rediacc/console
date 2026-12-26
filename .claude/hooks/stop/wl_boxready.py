"""wl_boxready: which open `[writer]` boxes a writer could start right now, and the IDLE CAPACITY block that names them (agent/plans/PLAN-idle-writer-capacity.md D1, D4, D5). There is no writer limit (agent/plans/PLAN-unlimited-writers.md), so the block counts no slots.

WHY. On 2026-11-09 the Stop hook printed that no queued plan was eligible for a free writer for hours while 17 of the then 25 writers' worth of capacity sat idle and PLAN-enterprise-isolation.md had `[writer]` boxes a writer could take. The plan picker of the time worked in whole plans and its ceiling counted live-only plans; nothing looked at boxes. The operator ruled (2026-11-09, R1-R4): a block that names the ready boxes and the spawn command, never an auto-spawn; only boxes explicitly tagged `[writer]` count; a box's own `Depends on:` line judges it, and a plan-level edge gates only the boxes that state none.

THE TAG GRAMMAR LIVES HERE, ONCE. The first bracketed tag after a box's id (`S2 [writer] ...`, `V1 [live, post-merge] ...`), split into lowercase words. The word `wire` marks a plan group's switch-on box (merge groups D2) and never decides who does the box; `box_wire` reads its `Wire: <path> ~ <literal>` lines for `rediacc_ci.quality.plan_groups`. `plan_gate.writer_startable` reads the same functions, so the two readings of "a writer can do this box" cannot drift. The grammar functions import nothing outside the standard library; `post_merge` imports `wl_planenforce` on first use and calls its `after_merge(line)`.

READY (D4). An open box is ready when it is writer-tagged and not post-merge; its plan is not held, not finished and has no `Writers: none` header; `wl_plandeps.Graph.box_blockers` finds nothing unresolved, where a LIVE plan-level edge is cleared for a writer box when the prerequisite's remaining open boxes (or the one box a task edge names) are all non-writer or post-merge, because a writer box builds on the prerequisite's code and code is writer work (an untagged open box of the prerequisite still holds it, failing closed); no open, deferred or leased worklist item names the plan and the box; and its `Owns:` line overlaps no box in flight, no other plan a live writer serves, and no box named before it.

NEEDS (agent/plans/PLAN-push-decoupling.md D3.3). A box's `Needs:` sub-line, read through `wl_plandeps.box_needs` (stated, else derived from a valid `GitHub-only:` or `Local-route:` tag), decides what else the box waits for: `none` (and a box that states none and derives none) is ready with no receipt and no push; `verified-vmcheck` once `rediacc_ci.proof.vm_tier.admit` admits HEAD's tree for the VM sides the box's `Owns:` charges (its own `Owns:` line, else its plan's header; `surfaces.owns_sides`), with HEAD's per-phase digests, so a receipt whose `inputsBy` matches on those sides admits after a commit that moved only another side (agent/plans/PLAN-proof-tree.md D2), and Owns reaching no side judge the tree whole-tier; `bench-deploy` once `rediacc_ci.proof.live_tier.admit_deploy_record`, the rule the recorder applies, admits a bench deploy record (`.ci/cache/live-deploys/bench-<region>.json`) for HEAD: clean, cut from HEAD or an ancestor, with HEAD's account surfaces digest; `pushed-head` once HEAD is on its upstream. A malformed value is held (LP8 names it). The three probes are `NeedsProbe` fields, built once per `ready_boxes` call and asked only for a box that needs them; a probe that cannot answer answers no, so a box is held rather than started early.

NEVER RAISES INTO A STOP from the grammar; `ready_boxes` and `idle_capacity_text` may raise, and the hook's arm reports that as a hook bug.
"""

from __future__ import annotations

import dataclasses
import functools
import hashlib
import importlib.util
import json
import os
import pathlib
import re
import subprocess
import sys
import time
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from collections.abc import Callable

# The first bracketed tag after the box's id, on a raw box line or a parsed body. `- [ ] V1 [live] x`, `V1 [live] x`, `- [ ] [live] x` all read `live`; a box whose second token is not a bracket has no tag.
TAG_RE = re.compile(r"^\s*(?:[-*+]\s+\[[ xX?>]\]\s+)?(?:\*\*)?(?:[^\s\[]+\s+)?\[([^\]\n]{1,60})\]")
WRITER = "writer"
POST_MERGE = "post-merge"
# The switch-on box of a plan group (merge groups D2, operator ruling R2 of 2026-12-05): the one box whose landing lights the group's code. A word beside writer/lead, never in NON_WRITER_WORDS, so `[writer, wire]` stays a writer box and `[lead, wire]` stays the lead's.
WIRE = "wire"
# A tag word that names work no writer agent does: a live system, the operator, the lead, a machine or fleet, a drill, a date.
NON_WRITER_WORDS = frozenset(
    {"live", "operator", "lead", "hostinger", "fleet", "ops", "drill", "deadline", "bench", "local"}
)
# `Writers: none -- <reason>` in a plan header: no open box of it is a writer's.
WRITERS_NONE_RE = re.compile(r"^Writers:\s*none\b", re.IGNORECASE | re.MULTILINE)
_BULLET_RE = re.compile(r"^\s*[-*+]\s+\[[ xX?>]\]\s+")
_OWNS_LINE_RE = re.compile(r"^\s*Owns:\s*(.+?)\s*$", re.MULTILINE)
# A wire box's `Wire: <path> ~ <literal>` continuation line: the group is lit when `<literal>` is in `<path>` at the judged tree. A line with no `~`, an empty side or a path holding a space is malformed and yields no pair.
_WIRE_LINE_RE = re.compile(r"^[ \t]*Wire:[ \t]*(\S+)[ \t]+~[ \t]+(.*?)[ \t]*$", re.MULTILINE)
# How many boxes the block lists before it says "and N more".
LIST_MAX = 10


def tag_words(line: str) -> tuple[str, ...]:
    """The lowercase words of the box's first bracketed tag, () when it has none."""
    m = TAG_RE.match(re.sub(r"[`]+", "", line or ""))
    if not m:
        return ()
    return tuple(w for w in re.split(r"[,\s/]+", m.group(1).strip().lower()) if w)


def writer_tagged(line: str) -> bool:
    """True when the box is explicitly tagged `[writer]` (ruling R3)."""
    return WRITER in tag_words(line)


def wire_tagged(line: str) -> bool:
    """True when the box's first tag carries `wire`: it is its group's switch-on step. Says nothing about who does it; `startable` and `non_writer` read the other words."""
    return WIRE in tag_words(line)


def box_wire(block: str | None) -> tuple[tuple[str, str], ...]:
    """The `(path, literal)` pairs of a box's `Wire: <path> ~ <literal>` continuation lines, in file order, backticks around the path dropped; () when it states none or every line is malformed. Never raises."""
    out = []
    for m in _WIRE_LINE_RE.finditer(block or ""):
        path = m.group(1).strip("`")
        literal = m.group(2)
        if path and path != "~" and literal:
            out.append((path, literal))
    return tuple(out)


def non_writer(line: str) -> bool:
    """True when the box's tag names work no writer does (`[live]`, `[operator window]`, `[hostinger rollout]`, ...) and does not also say `writer`."""
    words = tag_words(line)
    return WRITER not in words and any(w in NON_WRITER_WORDS for w in words)


def post_merge(line: str) -> bool:
    """True when the box waits for the merge: a `post-merge` tag word, or its own `Depends on:` clause naming a merge (`wl_planenforce.AFTER_MERGE`)."""
    if POST_MERGE in tag_words(line):
        return True
    try:
        import wl_planenforce
    except ImportError:
        return False
    return wl_planenforce.after_merge(line)


def startable(line: str) -> bool:
    """True when a writer could do the box before the merge as far as its tags say: neither non-writer nor post-merge. An untagged box is startable."""
    return not non_writer(line) and not post_merge(line)


@dataclasses.dataclass(frozen=True)
class NeedsProbe:
    """The three facts a `Needs:` value waits on, each a callable answering True when it holds: a VERIFIED vm:check receipt admits HEAD's tree for the sides of the box's Owns globs (`vmcheck`, called with that tuple), bench carries the branch's code (`bench`), HEAD is on its upstream (`pushed`); the last two take no argument."""

    vmcheck: Callable[[tuple[str, ...]], bool]
    bench: Callable[[], bool]
    pushed: Callable[[], bool]


BENCH_RECORD_DIR = (".ci", "cache", "live-deploys")
BENCH_RECORD_RE = re.compile(r"^bench-[a-z0-9-]+\.json$")
# What a held box's skip line says, per value.
NEEDS_HELD = {
    "verified-vmcheck": "needs verified-vmcheck: no VERIFIED vm:check receipt admits HEAD's tree",
    "bench-deploy": "needs bench-deploy: no bench deploy record serves HEAD's account code (clean, cut from HEAD or an ancestor, same account digest)",
    "pushed-head": "needs pushed-head: HEAD is not on its upstream",
}
# What a vm:check probe may raise while it judges: a failed import, a missing or unreadable receipt or map (MapError is a ValueError), a git call that failed.
_PROBE_ERRORS = (
    ImportError,
    OSError,
    ValueError,
    KeyError,
    TypeError,
    AttributeError,
    RuntimeError,
    SyntaxError,
    subprocess.SubprocessError,
)


def _git(root, *argv: str) -> tuple[int, str]:
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    try:
        done = subprocess.run(
            ["git", *argv],
            cwd=str(root),
            env=env,
            capture_output=True,
            text=True,
            timeout=20,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return 1, ""
    return done.returncode, done.stdout.strip()


def head_pushed(root) -> bool:
    """HEAD is its upstream's tip or an ancestor of it. No upstream (a detached lease, a branch never pushed) answers no."""
    rc, upstream = _git(root, "rev-parse", "--verify", "-q", "@{upstream}")
    if rc or not upstream:
        return False
    return _git(root, "merge-base", "--is-ancestor", "HEAD", upstream)[0] == 0


def bench_at_branch(root) -> bool:
    """A bench deploy record (`.ci/cache/live-deploys/bench-<region>.json`, the proxy records excluded) that `rediacc_ci.proof.live_tier.admit_deploy_record` admits for HEAD: a clean record whose head is HEAD or an ancestor of it and whose account surfaces digest equals HEAD's. The recorder (`live_proof._cache_record`) applies the same function, so a box this probe calls ready is a box the recorder accepts (agent/plans/PLAN-proof-tree.md D3). A failure to import or to judge answers no."""
    folder = pathlib.Path(root).joinpath(*BENCH_RECORD_DIR)
    try:
        names = sorted(p for p in folder.iterdir() if BENCH_RECORD_RE.match(p.name))
    except OSError:
        return False
    rc_head, head = _git(root, "rev-parse", "HEAD")
    rc_tree, tree = _git(root, "rev-parse", "HEAD^{tree}")
    if rc_head or rc_tree or not head or not tree or not names:
        return False
    try:
        surfaces, live_tier = live_tier_modules()
        where = pathlib.Path(root)
        wanted = live_tier.DEPLOY_RECORD_SURFACES[live_tier.BENCH_CACHE]
        digest = functools.cache(lambda: surfaces.inputs(where, tree, wanted))
        for path in names:
            try:
                rec = json.loads(path.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                continue
            if live_tier.admit_deploy_record(where, rec, wanted, head, head_inputs=digest).ok:
                return True
    except _PROBE_ERRORS as exc:
        if isinstance(exc, SyntaxError):
            sys.stderr.write(
                "wl_boxready: a proof module does not parse (%s); bench-deploy answers no\n" % exc
            )
        return False
    return False


# The canonical `.claude` hop, loaded BY FILE: this module lives outside the `rediacc_hooks` package (the wl_benchblock and wl_liveproof shape).
SYSPATH_HOP = pathlib.Path(__file__).resolve().parents[2] / "rediacc_hooks" / "syspath.py"


def _syspath_hop():
    """The `.claude/rediacc_hooks/syspath.py` module, loaded from SYSPATH_HOP; ImportError when it cannot load."""
    spec = importlib.util.spec_from_file_location("_wl_boxready_syspath", SYSPATH_HOP)
    if spec is None or spec.loader is None:
        raise ImportError("no loadable %s" % SYSPATH_HOP)
    syspath = importlib.util.module_from_spec(spec)
    try:
        spec.loader.exec_module(syspath)
    except OSError as exc:
        raise ImportError("cannot load %s: %s" % (SYSPATH_HOP, exc)) from exc
    return syspath


def proof_modules():
    """(`rediacc_ci.proof.surfaces`, `rediacc_ci.proof.vm_tier`) through SYSPATH_HOP; ImportError when the hop cannot load."""
    syspath = _syspath_hop()
    return (
        syspath.import_from_ci("rediacc_ci.proof.surfaces"),
        syspath.import_from_ci("rediacc_ci.proof.vm_tier"),
    )


def live_tier_modules():
    """(`rediacc_ci.proof.surfaces`, `rediacc_ci.proof.live_tier`) through SYSPATH_HOP: the digest and the one deploy-record rule `bench_at_branch` shares with the recorder; ImportError when the hop cannot load."""
    syspath = _syspath_hop()
    return (
        syspath.import_from_ci("rediacc_ci.proof.surfaces"),
        syspath.import_from_ci("rediacc_ci.proof.live_tier"),
    )


def cycle_accept(text: str, line: int, header=None, checks=None):
    """`(accept, why)`: the ONE reading of whether the proof cycle collects the open box at 0-based `line` of the plan `text`, shared by `proof_cycle.collect_boxes` and the writers-now survey's route (worklist #4a985ab0: the survey staffed a bench runner for 10 boxes while the cycle collected 3).
    `accept` is the box's `live_tier.Accept` when the recorder would take it, else None and `why` says what refuses it: no `Accept: live-proof <target> <check>` sub-line (an `enterprise proof ... --bench` or any other command is run by hand), a target the plan's `Live-Proof:` does not declare (`live_proof` refuses "declares Live-Proof targets ..."), or a known check whose surfaces the plan's Owns do not reach ("touches no surface").
    An unknown check, or a registry that cannot be read (`checks` None and `live_tier.registry` raising ValueError), keeps the box: the recorder refuses it with its own reason. The caller narrows to its targets and skips stub, finished and post-merge work. ImportError when the proof modules cannot load."""
    import wl_plandeps as D

    _surfaces, lt = live_tier_modules()
    accept = lt.accept_of(text, line)
    if accept is None:
        return (
            None,
            "no `Accept: live-proof <target> <check>` line, so the proof cycle collects nothing",
        )
    if header is None:
        header = D.parse_header(text)
    declared = header.live_proof.targets if header.live_proof is not None else ()
    if accept.target not in declared:
        return None, (
            "the plan's Live-Proof: declares %s, not %s, so the recorder refuses the box"
            % (", ".join(declared) or "no target", accept.target)
        )
    if checks is None:
        try:
            checks = lt.registry()
        except ValueError as exc:
            sys.stderr.write(
                "wl_boxready: the live-proof registry could not be read (%r), so the box keeps its accept\n"
                % (exc,)
            )
            checks = {}
    check = checks.get(accept.check)
    owns = header.owns.globs if header.owns is not None else ()
    if check is not None and not lt.plan_reaches(owns, check, accept.target):
        return None, (
            "the plan's Owns touches no surface check %s covers on %s, so the recorder would refuse it"
            % (accept.check, accept.target)
        )
    return accept, ""


def vmcheck_admits(root, owns=()) -> bool:
    """`rediacc_ci.proof.vm_tier.admit` admits HEAD's tree through the verified chain of HEAD, the reading `block_vm_unverified_push` takes, charged with the VM sides the `owns` globs reach (`surfaces.owns_sides`) and HEAD's per-phase digests. Owns reaching no side (the default) charge none, and the tree is judged whole-tier. A failure to import or to judge answers no.

    The verdict is a function of HEAD, its tree, the sides, the receipt folder and the proof code and map (`_vm_key`), so it is computed once per `wl_worktrees.run_memo()` scope for those, and a verdict judged without error is kept in VM_VERDICT_FILE under that key: two Owns lists reaching the same sides share one judgement, and a later process on an unchanged tree and receipt folder judges nothing. A failed judgement is never kept."""
    rc_head, head = _git(root, "rev-parse", "HEAD")
    rc_tree, tree = _git(root, "rev-parse", "HEAD^{tree}")
    if rc_head or rc_tree or not head or not tree:
        return False
    where = pathlib.Path(root)
    try:
        surfaces, vm_tier = proof_modules()
        sides = surfaces.owns_sides(owns)
        key = _vm_key(where, head, tree, sides, vm_tier)
    except _PROBE_ERRORS as exc:
        _say_broken_proof(exc, "vm:check")
        return False
    import wl_worktrees as W

    return W.memoized(
        ("vmcheck", key), lambda: _vm_verdict(where, head, tree, sides, surfaces, vm_tier, key)
    )


def _say_broken_proof(exc, probe):
    """A broken proof module answers no for every tree, so a SyntaxError is named on stderr rather than left as a silent no."""
    if isinstance(exc, SyntaxError):
        sys.stderr.write(
            "wl_boxready: a proof module does not parse (%s); %s answers no\n" % (exc, probe)
        )


def _vm_verdict(where, head, tree, sides, surfaces, vm_tier, key) -> bool:
    """The kept verdict under `key` (VM_VERDICT_FILE), else `vm_tier.admit` judged now and kept when it judged without error."""
    kept = verdict_get(VM_VERDICT_FILE, where, key)
    if kept is not None:
        return bool(kept)
    try:
        verdict = vm_tier.admit(
            where,
            tree,
            surfaces.inputs(where, tree),
            sides,
            vm_tier.chain_for(where, head),
            inputs_by=surfaces.inputs_by(where, tree) if sides else None,
        )
    except _PROBE_ERRORS as exc:
        _say_broken_proof(exc, "vm:check")
        return False
    ok = bool(verdict.ok)
    verdict_put(VM_VERDICT_FILE, where, key, ok)
    return ok


# ---- persisted verdicts ------------------------------------------------------
#
# WHY (2026-12-07): the writers-now note runs after every Bash call once its 60 s quiet stamp lapses, and its cold path re-judged the same vm:check receipts and the same ready queue each time, 15.1 s against the hook runner's 10 s kill. A verdict here is kept in a JSON file under the sha256 of everything it reads, the way `wl_survey` keys its compiled state by hash: an input that moves changes the key, so a kept answer is only ever the answer the same inputs gave. The files live beside `wl_boxaudit`'s caches, in `$TMPDIR/claude-worklist/.judge/`.
VM_VERDICT_FILE = "vmcheck-verdicts"
READY_VERDICT_FILE = "ready-verdict"
# A key schema version: bumped when what a key covers changes, so an older file's entries read as misses.
VERDICT_KEY_VERSION = 1
# The vm:check verdicts kept per checkout (one per HEAD and side set); the oldest go first.
VM_VERDICTS_KEEP = 64
# The proof code and maps a vm:check verdict and the ready verdict rest on, beside this module's own directory: a changed module or map is a new key.
CI_DIR = pathlib.Path(__file__).resolve().parents[3] / ".ci"


def _verdict_path(name, root) -> pathlib.Path:
    base = pathlib.Path(os.environ.get("TMPDIR", "/tmp"), "claude-worklist", ".judge")
    tag = re.sub(r"[^A-Za-z0-9]", "_", os.path.realpath(str(root)))[-40:]
    return base / ("%s-%s.json" % (name, tag))


def _verdict_doc(name, root) -> dict:
    """The kept verdicts of file `name` for `root`, {} when there is none yet. A file that exists and does not parse is named on stderr and read as empty, so the caller judges afresh and rewrites it."""
    path = _verdict_path(name, root)
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {}
    except (OSError, ValueError) as exc:
        sys.stderr.write(
            "wl_boxready: the verdict file %s is unreadable (%s); judging afresh\n" % (path, exc)
        )
        return {}
    if not isinstance(doc, dict):
        sys.stderr.write(
            "wl_boxready: the verdict file %s is not an object; judging afresh\n" % path
        )
        return {}
    return doc


def _persist_on() -> bool:
    """False under WORKLIST_READ_MEMO=off (`wl_core.read_memo_on`), the switch `wl_core`'s read memo and git cache honour too: nothing is read from or written to a verdict file then."""
    import wl_core as C

    return C.read_memo_on()


def verdict_get(name, root, key):
    """The value kept under `key` in file `name`, or None when none is (or persistence is off, `_persist_on`)."""
    if not _persist_on():
        return None
    return _verdict_doc(name, root).get(key)


def verdict_put(name, root, key, value, keep=VM_VERDICTS_KEEP) -> None:
    """Keep `value` under `key` in file `name` (tmp and rename), the newest `keep` keys only. A write that fails is named on stderr: the verdict stands, only the next run judges again."""
    if not _persist_on():
        return
    doc = _verdict_doc(name, root)
    doc.pop(key, None)
    doc[key] = value
    while len(doc) > keep:
        doc.pop(next(iter(doc)))
    path = _verdict_path(name, root)
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_name("%s.%d.tmp" % (path.name, os.getpid()))
        tmp.write_text(json.dumps(doc), encoding="utf-8")
        os.replace(tmp, path)
    except OSError as exc:
        sys.stderr.write("wl_boxready: cannot keep a verdict in %s (%s)\n" % (path, exc))


def stat_rows(folder, pattern="*") -> list:
    """[name, size, mtime_ns] of each entry of `folder` matching `pattern`, sorted; [] when the folder does not exist."""
    rows: list[Any] = []
    try:
        entries = sorted(pathlib.Path(folder).glob(pattern))
    except OSError:
        return rows
    for path in entries:
        try:
            st = path.stat()
        except OSError:
            continue
        rows.append([path.name, st.st_size, st.st_mtime_ns])
    return rows


def file_row(path) -> list:
    """[size, mtime_ns] of `path`, [] when it does not exist."""
    try:
        st = os.stat(path)
    except OSError:
        return []
    return [st.st_size, st.st_mtime_ns]


def code_stamp() -> list:
    """What the verdicts rest on in code: the stat rows of this hook directory's modules, the `.claude/rediacc_hooks` modules, the proof modules and the proof map beside them."""
    here = pathlib.Path(__file__).resolve().parent
    return [
        stat_rows(here, "*.py"),
        stat_rows(here.parents[1] / "rediacc_hooks", "*.py"),
        stat_rows(CI_DIR / "rediacc_ci" / "proof", "*.py"),
        file_row(CI_DIR / "config" / "proof-tiers.json"),
    ]


def verdict_digest(parts) -> str:
    return hashlib.sha256(json.dumps(parts, sort_keys=True).encode("utf-8")).hexdigest()


def _vm_key(where, head, tree, sides, vm_tier) -> str:
    """The sha256 a vm:check verdict is kept under: HEAD, its tree, the sides, every top-level entry of the receipt folder (`vm_tier.receipt_dir`: the archives, the latest receipt, the `runs` directory) by name, size and mtime, the checkout's proof map and `code_stamp`. The chain's other reads are commits and trees, which never change under a sha."""
    return verdict_digest(
        [
            VERDICT_KEY_VERSION,
            head,
            tree,
            sorted(sides),
            stat_rows(vm_tier.receipt_dir(where)),
            file_row(where / ".ci" / "config" / "proof-tiers.json"),
            code_stamp(),
        ]
    )


def lease_snapshot_rows(where) -> list:
    """What `lease_files` reads, as key material: the snapshot file and the shared-globs file by size and mtime, and whether the guard's `read_snapshot` still takes the snapshot as fresh. The freshness bit is what the file row cannot show: a snapshot goes stale with no change to the file (review ef910e03.1)."""
    try:
        hop = _syspath_hop()
        hop.on_sys_path(pathlib.Path(__file__).resolve().parents[2])
        guard = importlib.import_module("rediacc_hooks.guards.block_writer_brief")
        fresh = guard.read_snapshot(where, time.time())[0] is not None
    except (ImportError, OSError, ValueError, AttributeError):
        fresh = False
    return [
        file_row(where / ".ci" / "cache" / "leases-snapshot.json"),
        file_row(where / ".claude" / "config" / "shared-generated.json"),
        fresh,
    ]


def default_probe(root) -> NeedsProbe:
    """The probes against the checkout at `root`, each cached: `bench` and `pushed` run at most once, `vmcheck` once per distinct Owns tuple (its sides differ)."""
    return NeedsProbe(
        vmcheck=functools.cache(lambda owns=(): vmcheck_admits(root, tuple(owns))),
        bench=functools.cache(lambda: bench_at_branch(root)),
        pushed=functools.cache(lambda: head_pushed(root)),
    )


def box_need(block: str) -> str:
    """The box's `Needs:` value: stated, else derived from a valid tag, else `none`; "" when a stated value is malformed."""
    import wl_plandeps as D

    wait = D.box_needs(block)
    if wait.needs_malformed:
        return ""
    return wait.effective_needs or "none"


def needs_hold(block: str, probe: NeedsProbe, owns: tuple[str, ...] = ()) -> str:
    """Why the box's `Needs:` holds it, "" when it is met. Only the probe the value names is asked; `verified-vmcheck` is asked for the sides of `owns` (the box's Owns, else its plan's)."""
    need = box_need(block)
    if need == "none":
        return ""
    if not need:
        return "needs: the `Needs:` value is malformed (check:ci-plan-live-proof LP8 names it)"
    met = {
        "verified-vmcheck": lambda: probe.vmcheck(tuple(owns)),
        "bench-deploy": probe.bench,
        "pushed-head": probe.pushed,
    }
    return "" if met[need]() else NEEDS_HELD[need]


@dataclasses.dataclass(frozen=True)
class ReadyBox:
    rel: str
    sig: str
    id: str
    text: str
    owns: tuple[str, ...]


@dataclasses.dataclass(frozen=True)
class Skip:
    rel: str
    sig: str
    id: str
    why: str
    # The binding state that skipped the box (`wl_boxaudit.IN_FLIGHT`, `LANDED_AWAITING_TICK`, `JUDGED_PARTIAL`), "" for every other reason; `wl_writersnow.render_ready` tables the first two apart from HELD.
    state: str = ""


@dataclasses.dataclass(frozen=True)
class _Box:
    rel: str
    sig: str
    id: str
    body: str
    block: str
    owns: tuple[str, ...]
    shown: str


# (path) -> (mtime_ns, size, text): one read per plan per process, re-read when the file changes.
_TEXT_CACHE: dict[str, tuple[int, int, str]] = {}


def _read(root, rel: str) -> str | None:
    path = pathlib.Path(root) / rel
    try:
        st = os.stat(path)
    except OSError:
        return None
    key = str(path)
    hit = _TEXT_CACHE.get(key)
    if hit and hit[0] == st.st_mtime_ns and hit[1] == st.st_size:
        return hit[2]
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return None
    _TEXT_CACHE[key] = (st.st_mtime_ns, st.st_size, text)
    return text


def _split_outside_braces(value: str) -> list[str]:
    """`value` split on the commas that sit outside `{...}`, so `pkg/{a,b}.go` stays one glob (a naive split broke it into `pkg/{a` and `b}.go`, and the box judge crashed on the unbalanced brace, 2026-12-07)."""
    parts, depth, start = [], 0, 0
    for i, ch in enumerate(value):
        if ch == "{":
            depth += 1
        elif ch == "}" and depth:
            depth -= 1
        elif ch == "," and not depth:
            parts.append(value[start:i])
            start = i + 1
    parts.append(value[start:])
    return parts


def box_owns(block: str) -> tuple[str, ...]:
    """The globs of a box's own `Owns:` continuation line, `(note)`s and a closing period dropped; () when it states none."""
    import wl_plandeps as D

    m = _OWNS_LINE_RE.search(re.sub(r"[`]+", "", block or ""))
    if not m:
        return ()
    value = m.group(1).rstrip(".").strip()
    owns, errors = D.parse_owns(value)
    if not errors and owns is not None:
        return tuple(owns.globs)
    out = []
    for raw in _split_outside_braces(value):
        glob = re.sub(r"\s*\([^)]*\)\s*$", "", raw).strip()
        if glob and " " not in glob:
            out.append(glob)
    return tuple(out)


def _promoted(root) -> list[str]:
    import wl_planqueue

    text = _read(root, wl_planqueue.QUEUE_REL)
    if text is None:
        return []
    return wl_planqueue.entries(text)[0]


def _stem_re(rel: str) -> re.Pattern[str]:
    stem = pathlib.Path(rel).name
    stem = stem.removesuffix(".md")
    return re.compile(r"(?<![\w-])%s(?:\.md)?(?![\w-])" % re.escape(stem))


def _names_box(text: str, stem: re.Pattern[str], box: _Box) -> bool:
    if not stem.search(text):
        return False
    if box.sig and box.sig in text:
        return True
    return (
        bool(box.id) and re.search(r"(?<![\w-])%s(?![\w-])" % re.escape(box.id), text) is not None
    )


# (rel, text) -> the parsed open boxes. `writer_clear` re-reads a prerequisite once per dependent box, and the parse was half of a `ready_boxes` call over the whole Promoted queue (measured 2026-12-02: 319 parses of about 120 plans, 0.8 of 1.5 seconds). The key holds the text itself, so an edited plan parses again.
_BOX_CACHE: dict[tuple[str, str], list[_Box]] = {}


def _open_boxes(rel: str, text: str) -> list[_Box]:
    hit = _BOX_CACHE.get((rel, text))
    if hit is not None:
        return list(hit)
    out = _parse_open_boxes(rel, text)
    _BOX_CACHE[(rel, text)] = out
    return list(out)


def _parse_open_boxes(rel: str, text: str) -> list[_Box]:
    import wl_plandeps as D
    import wl_planrec as R

    out = []
    for i, raw, body, sig in R.open_boxes(text):
        block = D.box_block(text, i)
        # Shown from the raw line with only the bullet and checkbox dropped: the parsed body strips `_`, which mangles every path and name it carries.
        shown = _BULLET_RE.sub("", raw).strip()
        out.append(_Box(rel, sig, D.box_id(body), body, block, box_owns(block), shown))
    return out


def writer_clear(root):
    """The predicate `box_blockers` consults for a LIVE plan-level edge of a writer box: True when the prerequisite holds no writer work, i.e. every remaining open box of it (or the one box a task edge names) is non-writer or post-merge."""
    import wl_plandeps as D

    def clear(target, edge) -> bool:
        text = _read(root, target.rel)
        if text is None:
            return False
        if edge.task:
            box = next((b for b in D.plan_boxes(text) if edge.task in (b.id, b.sig)), None)
            if box is None:
                return False
            if box.done:
                return True
            block = D.box_block(text, box.line)
            return non_writer(box.body) or post_merge(block)
        if WRITERS_NONE_RE.search(text):
            return True
        return all(non_writer(b.body) or post_merge(b.block) for b in _open_boxes(target.rel, text))

    return clear


def live_agent_ids(root, session, live_ids) -> set[str]:
    """The ids of `live_ids` that are agents: the ones with a subagent meta file of `session` (`wl_roster.load_metas` over `wl_roster.session_subagents_dir`, workflow agents included). A shell id, `lead` and a placeholder have none; a subagents directory that cannot be located gives no agent. The same rule `wl_writersnow.live_agent_ids` applies to a cluster's staffing (commit e8ec657c0f, operator ruling #48709b8c F1), kept here until that commit is on the branch."""
    ids = {str(i) for i in live_ids or () if i}
    if not ids:
        return set()
    import wl_roster as R

    return ids & set(R.load_metas(R.session_subagents_dir(str(root), session)))


# A JUDGED-PARTIAL box whose remainder is one of these kinds is code a writer can finish, so it is READY again with the remainder named (PLAN-box-lease-binding.md D3); any other owed kind (live, ci, post-push, operator) holds it.
CODE_REMAINDER_KINDS = frozenset({"", "code"})


def binding_skip(row, me="") -> str:
    """Why a lease binding hides a writer box from READY, "" when it does not (no row, or a JUDGED-PARTIAL box with a code remainder). The reason carries the next command: the land line for IN-FLIGHT, the judge line for LANDED-AWAITING-TICK, the owed kind for a non-code JUDGED-PARTIAL remainder (agent/plans/PLAN-box-lease-binding.md D3). `row` is one `wl_boxaudit.bindings` row; `me` the session prefix the commands carry ("<me>" when unknown)."""
    import wl_boxaudit as BA
    import worklist_messages as M

    if not row:
        return ""
    state = row.get("state")
    who = str(me or "")[:8] or "<me>"
    if state == BA.IN_FLIGHT:
        status = str(row.get("status") or "")
        lease = str(row.get("lease") or "?")
        return M.BOX_BOUND_IN_FLIGHT % {
            "lease": lease,
            "status": "" if status in ("", "live") else " (%s)" % status,
            "n": int(row.get("commits") or 0),
            "me": who,
        }
    if state == BA.LANDED_AWAITING_TICK:
        landed = [str(s) for s in row.get("landed") or () if s]
        return M.BOX_BOUND_LANDED % {
            "sha": ", ".join(s[:12] for s in landed) or "?",
            "me": who,
            "plan": str(row.get("plan") or ""),
            "sig": str(row.get("sig") or ""),
        }
    if state == BA.JUDGED_PARTIAL:
        kind = str(row.get("owed") or "").strip().lower()
        if kind in CODE_REMAINDER_KINDS:
            return ""
        return M.BOX_BOUND_PARTIAL % {"kind": kind}
    return ""


def partial_remainder(row) -> str:
    """The suffix a JUDGED-PARTIAL box with a code remainder carries in its READY text: the clause ids still open, "" for any other row."""
    import wl_boxaudit as BA
    import worklist_messages as M

    if not row or row.get("state") != BA.JUDGED_PARTIAL:
        return ""
    if str(row.get("owed") or "").strip().lower() not in CODE_REMAINDER_KINDS:
        return ""
    left = [str(c) for c in row.get("remaining") or () if c]
    return M.BOX_PARTIAL_REMAINDER % (", ".join(left) or "unnamed")


def _binding_rows(bindings) -> dict[tuple[str, str], dict]:
    """`wl_boxaudit.bindings`' answer re-keyed by (plan basename, sig); None reads as none."""
    out = {}
    for (rel, sig), row in (bindings or {}).items():
        out[(pathlib.Path(str(rel)).name, str(row.get("sig") or sig))] = row
    return out


def in_flight_boxes(bindings) -> set[tuple[str, str]]:
    """{(plan basename, sig)} of the boxes an IN-FLIGHT lease binding holds, from `wl_boxaudit.bindings`'s answer ({(plan rel, sig): row}); None reads as no binding."""
    import wl_boxaudit as BA

    return {
        (pathlib.Path(str(rel)).name, str(row.get("sig") or sig))
        for (rel, sig), row in (bindings or {}).items()
        if row.get("state") == BA.IN_FLIGHT
    }


def tracking_items(items, live_agents) -> list:
    """The records of `items` that can hide a box in `ready_boxes`: `[>]` items whose `worker` is one of `live_agents` or names a landing (`land:<lease-id>`, LAND_WORKER_PREFIX). The only part of `items` the verdict reads, so `ready_key` signs exactly these."""
    agents = {str(a) for a in live_agents or () if a}
    # A `land:<lease>` worker tracks a box too: its code is built and waits in the land queue, so the box is not idle capacity (2026-12-11: three built boxes waiting on entries 1355, 1362 and 1363 were reported idle on every stop). A dead or stuck landing is policed by the worktree and land-queue checks, not here.
    return [
        r
        for r in items or ()
        if r.get("state") == ">"
        and (
            str(r.get("worker") or "") in agents
            or str(r.get("worker") or "").startswith(LAND_WORKER_PREFIX)
        )
    ]


# The prefix of the `worker` field of an item whose work waits in the land queue (the item is leased `worker:land:<lease-id>`, and the field holds `land:<lease-id>`).
LAND_WORKER_PREFIX = "land:"


# ---- contingency boxes (PLAN-box-lease-binding.md D6) ----------------------------------

# The `Skip.state` of each hold a `Trigger:` box can carry: no row yet, a measured trigger that did not fire (the lead ticks it with no commit), a fired one whose text names a ruling.
CONTINGENT = "CONTINGENT"
NOT_FIRED = "NOT-FIRED"
OPERATOR = "OPERATOR"
_RULING_RE = re.compile(r"\brulings?\b", re.IGNORECASE)


def trigger_rows(root) -> dict:
    """{(plan basename, sig): the newest `trigger` row} of the box progress ledger."""
    import wl_planbox as PB

    return PB.newest_triggers(PB.read_progress(root))


def trigger_hold(block: str, base: str, sig: str, rows) -> tuple[str, str]:
    """(state, why) of the hold a box's `Trigger:` sub-line puts on it, ("", "") when it states none or its trigger is recorded as fired and names no ruling. `base` is the plan's file name, `rows` `trigger_rows`."""
    import wl_plandeps as D

    condition = D.box_trigger(block)
    if not condition:
        return "", ""
    row = (rows or {}).get((base, sig))
    if row is None:
        return CONTINGENT, "contingency: trigger not recorded (%s)" % condition
    if row.get("state") != "fired":
        return NOT_FIRED, "contingency did not fire (%s): the lead ticks it with no commit" % (
            row.get("ref") or "?"
        )
    if _RULING_RE.search(condition) or _RULING_RE.search((block or "").split("\n", 1)[0]):
        return OPERATOR, "contingency fired (%s): waits on an operator ruling" % (
            row.get("ref") or "?"
        )
    return "", ""


def _ref_ticked(root, plan_text: str, ref: str) -> bool | None:
    """Whether the deciding box `ref` names is ticked: a same-plan id, `PLAN-y.md#T3`, or `PLAN-y.md` for all of it. None when the ref names no box (a measurement name such as M1)."""
    import wl_planbox as PB
    import wl_plandeps as D

    name, _, task = ref.partition("#")
    if name.startswith("PLAN-"):
        resolved = PB.resolve_plan(root, name)
        if resolved is None:
            return None
        boxes = D.plan_boxes(resolved[1])
        if not task:
            return bool(boxes) and all(b.done for b in boxes)
    else:
        boxes, task = D.plan_boxes(plan_text), name
    found = next((b for b in boxes if task in (b.id, b.sig)), None)
    return None if found is None else found.done


def verdicts_due(root, me="") -> list[tuple[str, str, str]]:
    """[(key, line, command)] of every open `Trigger:` box of the Promoted plans whose deciding boxes (the box refs its condition names) are all ticked while no `trigger` row records whether it fired."""
    import wl_plandeps as D

    rows = trigger_rows(root)
    out = []
    for rel in _promoted(root):
        text = _read(root, rel)
        if text is None or "Trigger:" not in text:
            continue
        base = pathlib.Path(rel).name
        for box in _open_boxes(rel, text):
            condition = D.box_trigger(box.block)
            if not condition or (base, box.sig) in rows:
                continue
            states = [_ref_ticked(root, text, r) for r in D.clause_refs(condition) if r != box.id]
            known = [s for s in states if s is not None]
            if not known or not all(known):
                continue
            out.append(
                (
                    "%s#%s" % (base, box.sig),
                    "%s#%s %s: %s" % (rel, box.sig, box.id, condition),
                    "worklist.py --box-trigger %s %s %s <fired|not-fired> <kind>:<token> -- '<note>' --write"
                    % (str(me or "")[:8] or "<me>", rel, box.sig),
                )
            )
    return out


def ready_key(root, items=(), live_agents=(), bindings=None, me="") -> str | None:
    """The sha256 the ready verdict of the Promoted queue is kept under (READY_VERDICT_FILE), or None when git does not read HEAD (nothing is kept then). It signs everything `ready_boxes` reads with its default plans, graph and probe: every entry of the plan folders (QUEUE.md included) and agent/INDEX.md, the investigation ledger and the box progress ledger by name, size and mtime; the `tracking_items` (id and text); the binding rows; `me`, which the skip lines carry; and for the three `Needs:` probes HEAD, its tree, the upstream's sha, the bench deploy records, the vm:check receipt folder and the proof map; and `code_stamp`. Commits, trees and ancestry under a sha never change, so these cover the probes' git reads."""
    import wl_planbox as PB
    import wl_plandeps as D
    import wl_planrec as R

    where = pathlib.Path(root)
    rc_head, head = _git(where, "rev-parse", "HEAD")
    rc_tree, tree = _git(where, "rev-parse", "HEAD^{tree}")
    if rc_head or rc_tree or not head or not tree:
        return None
    rc_up, upstream = _git(where, "rev-parse", "--verify", "-q", "@{upstream}")
    tracked = sorted(
        [str(r.get("id") or ""), str(r.get("text") or "")]
        for r in tracking_items(items, live_agents)
    )
    bound = sorted(
        [str(rel), str(sig), json.dumps(row, sort_keys=True, default=repr)]
        for (rel, sig), row in (bindings or {}).items()
    )
    return verdict_digest(
        [
            VERDICT_KEY_VERSION,
            os.path.realpath(str(root)),
            [[folder, stat_rows(where / folder)] for folder in D.PLAN_DIRS],
            file_row(where / D.INDEX_REL),
            file_row(R.investigation_path(where)),
            file_row(PB.progress_path(where)),
            tracked,
            bound,
            str(me or ""),
            head,
            tree,
            [rc_up, upstream],
            lease_snapshot_rows(where),
            stat_rows(where.joinpath(*BENCH_RECORD_DIR)),
            stat_rows(where / ".ci" / "cache" / "vm-check"),
            file_row(where / ".ci" / "config" / "proof-tiers.json"),
            code_stamp(),
        ]
    )


# The ready verdicts kept per checkout: a few, so a queue that flips back (a lease taken and released) still hits.
READY_VERDICTS_KEEP = 8


def promoted_ready_boxes(root, items=(), live_agents=(), bindings=None, me=""):
    """`ready_boxes` over the Promoted queue with the default graph and probe, answered from READY_VERDICT_FILE when `ready_key` matches a kept verdict. A fresh verdict is kept only when the key reads the same after judging, so a plan or a receipt that moved meanwhile keeps nothing. A kept entry that does not decode is named on stderr and judged afresh."""
    key = ready_key(root, items, live_agents, bindings, me)
    if key is not None:
        kept = verdict_get(READY_VERDICT_FILE, root, key)
        if kept is not None:
            got = _decode_ready(kept)
            if got is not None:
                return got
            sys.stderr.write("wl_boxready: a kept ready verdict does not decode; judging afresh\n")
    ready, skipped = ready_boxes(
        str(root), items=items, live_agents=live_agents, bindings=bindings, me=me
    )
    if key is not None and ready_key(root, items, live_agents, bindings, me) == key:
        verdict_put(
            READY_VERDICT_FILE, root, key, _encode_ready(ready, skipped), keep=READY_VERDICTS_KEEP
        )
    return ready, skipped


def _encode_ready(ready, skipped) -> dict:
    return {
        "ready": [[b.rel, b.sig, b.id, b.text, list(b.owns)] for b in ready],
        "skipped": [[k.rel, k.sig, k.id, k.why, k.state] for k in skipped],
    }


def _decode_ready(doc):
    """([ReadyBox], [Skip]) of an `_encode_ready` document, None when it is not one."""
    try:
        ready = [
            ReadyBox(str(rel), str(sig), str(bid), str(text), tuple(str(g) for g in owns))
            for rel, sig, bid, text, owns in doc["ready"]
        ]
        skipped = [
            Skip(str(rel), str(sig), str(bid), str(why), str(state))
            for rel, sig, bid, why, state in doc["skipped"]
        ]
    except (KeyError, TypeError, ValueError):
        return None
    return ready, skipped


def lease_files(root) -> list[tuple[str, list[str]]]:
    """[(who, repo-root paths)] of every lease in the lease snapshot that changed or dirtied a path, read through the writer-brief guard's own `read_snapshot` and `shared_globs` (one source of truth); never git. Console and submodule paths come as the snapshot spells them (`private/account/web/...`). A missing, stale or unreadable snapshot, or a guard that will not import, gives [] (the guard itself fails open the same way)."""
    try:
        hop = _syspath_hop()
        hop.on_sys_path(pathlib.Path(__file__).resolve().parents[2])
        guard = importlib.import_module("rediacc_hooks.guards.block_writer_brief")
        import wl_planconc

        snap, _why = guard.read_snapshot(root, time.time())
        if snap is None:
            return []
        shared, _w = guard.shared_globs(root)
        shared_res = [wl_planconc.glob_regex(g) for g in shared]
    except (ImportError, OSError, ValueError, AttributeError):
        return []
    out: list[tuple[str, list[str]]] = []
    for lease_id in sorted(snap.get("leases") or {}):
        row = snap["leases"][lease_id] or {}
        touched = [*(row.get("changed") or ()), *(row.get("dirty") or ())]
        touched = [
            str(t) for t in dict.fromkeys(touched) if not any(r.match(str(t)) for r in shared_res)
        ]
        if not touched:
            continue
        hold = row.get("hold")
        out.append(("lease %s (%s)" % (lease_id, "held" if hold else "in flight"), touched))
    return out


def ready_boxes(
    root,
    plans=None,
    live_plans=(),
    items=(),
    graph=None,
    probe=None,
    live_agents=(),
    bindings=None,
    me="",
):
    """([ReadyBox], [Skip]) over `plans` (default: the `## Promoted` entries of agent/plans/QUEUE.md), in queue and file order. `live_plans` are the plan basenames live writers serve (the roster's `plan_holders` keys); `items` are worklist records (`id`, `state`, `text`, `worker`); `probe` answers what a `Needs:` value waits on (default: `default_probe(root)`).

    Only work in flight or landed hides a box: a `[>]` item whose `worker` is one of `live_agents` (the live agent ids, `live_agent_ids`) that names it, or a lease binding in `bindings` (`wl_boxaudit.bindings`'s answer; None means none supplied). An IN-FLIGHT box is skipped with the land command, a LANDED-AWAITING-TICK box with the judge command, a JUDGED-PARTIAL box with a non-code remainder with the owed kind (`binding_skip`, `me` the session prefix those commands carry), each Skip carrying its `state`; a JUDGED-PARTIAL box with a code remainder is READY with the remaining clauses in its text (agent/plans/PLAN-box-lease-binding.md D3).
    An open or deferred note, a lease to a shell, `lead`, a `land:` placeholder or a gone worker names a box without anyone working it and hides nothing (operator ruling #48709b8c F1; review of #9cb7b1fd). A skip is listed only for a writer-tagged box."""
    import wl_planconc
    import wl_plandeps as D
    import wl_planenforce

    root = str(root)
    rels = list(plans) if plans is not None else _promoted(root)
    if graph is None:
        graph = D.Graph.load(root)
    finished = D.finished_states() | {"moved", "removed"}
    tracking = tracking_items(items, live_agents)
    bound = in_flight_boxes(bindings)
    rows_by_box = _binding_rows(bindings)
    per_plan: list[tuple[str, list[_Box]]] = []
    # Each plan's header Owns globs, the sides a `verified-vmcheck` box with no `Owns:` line of its own is charged with.
    plan_owns: dict[str, tuple[str, ...]] = {}
    for rel in rels:
        text = _read(root, rel)
        if text is None or "[writer" not in text:
            continue
        header = D.parse_header(text)
        if (
            header.status in finished
            or wl_planenforce.plan_held(text)
            or WRITERS_NONE_RE.search(text)
        ):
            continue
        per_plan.append((rel, _open_boxes(rel, text)))
        if header.owns is not None and not header.owns.none:
            plan_owns[rel] = tuple(header.owns.globs)
    # Work in flight: every box a leased item names, with its Owns; and the header Owns of each plan a live writer serves.
    busy: list[tuple[str, tuple[str, ...]]] = []
    for rel, boxes in per_plan:
        stem = _stem_re(rel)
        busy.extend(
            ("%s in flight" % (box.id or box.sig), box.owns)
            for box in boxes
            if box.owns
            and (
                (pathlib.Path(rel).name, box.sig) in bound
                or any(_names_box(str(r.get("text") or ""), stem, box) for r in tracking)
            )
        )
    live = {pathlib.Path(str(p)).name for p in live_plans or ()}
    for base in sorted(live):
        found = next((r for r in graph.by_base.get(base, []) if not graph.plans[r].stub), None)
        owns = graph.plans[found].header.owns if found else None
        if owns is not None and not owns.none:
            busy.append(("%s (a live writer's plan)" % base, tuple(owns.globs)))
    leases = lease_files(root)
    clear = writer_clear(root)
    triggers = trigger_rows(root)
    if probe is None:
        probe = default_probe(root)
    ready: list[ReadyBox] = []
    skipped: list[Skip] = []
    for rel, boxes in per_plan:
        stem = _stem_re(rel)
        base = pathlib.Path(rel).name
        for box in boxes:
            if not writer_tagged(box.body):
                continue

            def skip(why, box=box, rel=rel):
                skipped.append(Skip(rel, box.sig, box.id, why))

            # Bound work comes first: its next step is a landing or a judgement, whatever else would hold the box.
            brow = rows_by_box.get((base, box.sig))
            why_bound = binding_skip(brow, me)
            if why_bound:
                skipped.append(
                    Skip(rel, box.sig, box.id, why_bound, str((brow or {}).get("state") or ""))
                )
                continue
            state, why = trigger_hold(box.block, base, box.sig, triggers)
            if why:
                skipped.append(Skip(rel, box.sig, box.id, why, state))
                continue
            if post_merge(box.block):
                skip("post-merge")
                continue
            held = needs_hold(box.block, probe, box.owns or plan_owns.get(rel, ()))
            if held:
                skip(held)
                continue
            blockers = graph.box_blockers(rel, box.block, clear=clear) if rel in graph.plans else []
            if blockers:
                skip("waits on %s" % ", ".join("%s (%s)" % (t, why) for t, why in blockers[:3]))
                continue
            holder = next(
                (r for r in tracking if _names_box(str(r.get("text") or ""), stem, box)), None
            )
            if holder is not None:
                skip("tracked by #%s" % holder.get("id"))
                continue
            claims = [*busy, *(("%s named above" % (b.id or b.sig), b.owns) for b in ready)]
            claims = [(w, g) for w, g in claims if not w.startswith(base + " ")]
            clash = next(
                (
                    (who, hits[0][2])
                    for who, globs in claims
                    for hits in [wl_planconc.owns_overlap(box.owns, globs)]
                    if box.owns and hits
                ),
                None,
            )
            if clash is None and box.owns:
                for who, paths in leases:
                    hits = wl_planconc.materialise(box.owns, paths)
                    if hits:
                        clash = (who, hits[0])
                        break
            if clash is not None:
                skip("Owns overlap with %s at %s" % clash)
                continue
            ready.append(
                ReadyBox(rel, box.sig, box.id, box.shown + partial_remainder(brow), box.owns)
            )
    return ready, skipped


def survey_holds(root, ready, items=(), session="", now=None, live_ids=(), bindings=None) -> dict:
    """{(plan rel, sig): why} of the `ready` boxes the writers-now survey would not start, so the IDLE CAPACITY block names no box the survey classes held or staffed (worklist #a43284ad: the block named 46 boxes while the survey of the same tree read "startable clusters: 5, not yet staffed: none").

    Two readings of the survey's own rules:
    - the class `wl_survey.box_classes` gives the box (the compiler's rules over the plan files, the judgment ledger and `bindings`, cached by input hash) is not CODE-START: a box the ledger judged HELD or PRESENT, a box written "After <id>" of an open live box (rule 6), any UNSURE row;
    - a standing `runner-hold:<cluster-id>` item holds a cluster whose id carries the box's sig (`wl_writersnow.runner_status` read through `held_cluster_ids`, the reading `capacity` and `compile_survey` take), a released or expired hold holding nothing. The hold covers the boxes the newest round's survey listed in that cluster's row (`survey_cluster_sigs`) and the boxes of the cluster a survey compiled now puts the id's sig in (`wl_survey.box_clusters`), since a box can join the cluster after the round (misfire #4e3efd3b: CK1 17420246 joined CL-DO19-41ac618b after the 12:10Z round). An `until:lease:` clause holds while the lease's land-queue entry still runs (`wl_writersnow.landing_entry`)."""
    import wl_core as C
    import wl_survey as S
    import wl_writersnow as W

    ready = list(ready or ())
    if not ready:
        return {}
    root = str(root)
    out = {}
    rels = list(dict.fromkeys([*_promoted(root), *(b.rel for b in ready)]))
    classes = S.box_classes(root, rels, bindings=bindings)
    for b in ready:
        cls = classes.get((b.rel, b.sig))
        if cls is not None and cls != S.CODE_START:
            out[(b.rel, b.sig)] = "the survey classes it %s" % cls
    items = list(items or ())
    status = W.runner_status(
        items,
        session,
        now or C.utcnow(),
        live_ids,
        resolve=W.hold_resolver(root, items, session),
    )
    held = W.held_cluster_ids(status)
    members = survey_cluster_sigs(root, session) if held else {}
    live = S.box_clusters(root, rels, bindings=bindings) if held else []
    for cluster, note in held.items():
        sigs = set(members.get(cluster, set()))
        carried = CLUSTER_SIG_RE.search(cluster)
        if carried:
            for group in live:
                if carried.group(1) in group:
                    sigs.update(group)
        for b in ready:
            if b.sig in cluster or b.sig in sigs:
                out.setdefault((b.rel, b.sig), "held by %s (%s)" % (cluster, note))
    return out


# The sig a cluster id carries: `CL-DO19-41ac618b` carries 41ac618b, the sig of its first box (`wl_survey._cluster_id`).
CLUSTER_SIG_RE = re.compile(r"-([0-9a-f]{8})$")


def survey_cluster_sigs(root, session) -> dict[str, set[str]]:
    """{cluster id: the box sigs its row names} of section 4 of `session`'s newest writers-now survey, every subsection alike, a sig counting only when a plan table of that survey lists it (`wl_writersnow.parse_survey`'s rule, so a commit sha is never a box). A cluster id carries only its first box's sig (`CL-DO19-41ac618b` holds W8 and RA17 as well), so a hold on it holds every box the survey put in it. {} when there is no round or the survey does not read: a hold then holds the sig its id carries."""
    import wl_writersnow as W

    try:
        last = W.last_round(W.read_rounds(root), session)
        if last is None:
            return {}
        text = W.survey_file(root, last["survey"]).read_text(encoding="utf-8")
    except (OSError, KeyError, ValueError, UnicodeDecodeError):
        return {}
    body = W._section(text, W.CLUSTERS_HEAD_RE)
    if body is None:
        return {}
    listed = set(W.TABLE_SIG_RE.findall(text))
    out: dict[str, set[str]] = {}
    for _heading, rows in W.cluster_rows(body):
        for cid, head in rows:
            out.setdefault(cid, set()).update(
                t for t in W.SIG_TOKEN_RE.findall(head) if t in listed
            )
    return out


def idle_capacity_text(
    root,
    *,
    phase,
    plans=None,
    live_plans=(),
    items=(),
    me8="",
    graph=None,
    live_agents=(),
    bindings=None,
    session="",
) -> str:
    """The IDLE CAPACITY block (D5), "" when it stands down: a babysit or merge phase (`phase`), or no ready box the writers-now survey would also start (`survey_holds`). `session` is the session the `runner-hold:` items are read for (default `me8`)."""
    if phase:
        return ""
    ready, _skipped = ready_boxes(
        root, plans, live_plans, items, graph, live_agents=live_agents, bindings=bindings, me=me8
    )
    if ready:
        held = survey_holds(
            root, ready, items, session or me8, live_ids=live_agents, bindings=bindings
        )
        ready = [b for b in ready if (b.rel, b.sig) not in held]
    if not ready:
        return ""
    import worklist_messages as M

    rows = [
        M.IDLE_CAPACITY_BOX % (pathlib.Path(b.rel).name, b.sig, b.text[:110])
        for b in ready[:LIST_MAX]
    ]
    if len(ready) > LIST_MAX:
        rows.append(M.IDLE_CAPACITY_MORE % (len(ready) - LIST_MAX))
    order = list(dict.fromkeys(pathlib.Path(b.rel).name for b in ready))
    return M.V_IDLE_CAPACITY % {
        "n": len(ready),
        "boxes": "\n".join(rows),
        "spawn": "\n".join(M.IDLE_CAPACITY_SPAWN % base for base in order),
        "who": me8,
    }

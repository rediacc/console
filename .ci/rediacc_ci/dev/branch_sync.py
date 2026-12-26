"""`./run.sh worktree sync`: keep the landing PR branch and the development branch in step (operator rulings ASKED 2026-12-05).

THE TWO BRANCHES. The landing tree (the landing record, `rediacc-landing.json` in the common git dir) holds the open PR's `MMDD-N` branch; the main checkout holds the development branch. Four rulings decide what crosses:

  1. landing -> development, ALWAYS. Every landing commit is copied to the development branch in the `git cherry-pick -x` form (the original message and a `(cherry picked from commit <sha>)` line) right after it lands. A commit already present there (a patch-equivalent reachable from the development tip, or a development commit naming it in a `-x` line or a `Synced-From:` trailer) is skipped and reported present. A real conflict stops the copy at that commit, and the Stop hook FLOOR names the landing fix's writer (its `Writer-Agent:` trailer, else `lead`) to port it in a lease on the development tip with `Synced-From: <landing sha>` in the message.
  2. development -> landing ONLY to fix a red on the landing PR, found automatically: a development commit that touched a red gate's input paths and has that gate green on the development branch after it (a ci:quick receipt judging the gate `ok` at a head the commit is an ancestor of, the search starting at the newest receipt that judged it red). Only that commit goes up, with a `Synced-From: <development sha>` trailer, after `pr_freeze.verdict` admits it; the landing checks rerun on the next push.
  3. Plan work (a `Plan-Box:` trailer naming a box) never syncs either way. Record files (`agent/**`, the record set of the record-paths policy, the hook ledgers) and generated outputs (.ci/config/generated-artifacts.json) are never copied: a commit touching only those is skipped, and a mixed commit is copied without them (a generated output is rebuilt where it lands). A gitlink is never copied either: a submodule moves on its own branch.

OUT OF SCOPE: submodule commits. Only the console repository's two branches are synced; a landing commit's submodule commits, and the gitlink that moves to them, reach the development branch only through that submodule's own branch (and promote), and a red fix that lives in a submodule is not found or copied up. Nothing here reads a submodule's history.
  4. A hotfix on main (a subject ending in `[hotfix]`) reaches both branches.

DERIVED, NOTHING STORED. Every run computes the pending sets from the three tips (the landing branch, the development branch, origin/main). The dry trial runs `git merge-tree --write-tree` for each pending copy in order, chained through throwaway commit objects, and its verdict is cached per tip triple in `<common git dir>/rediacc-branch-sync/`, so a Stop hook reading the same tips again pays one file read. A conflict is recorded by being derivable: the same tips give the same trial.

THE FLOOR STATES (`floor_state`, read by the Stop hook through `wl_prscope.branch_sync_floor`): S-CONFLICT (a landing commit does not apply to the development tip), S-PENDING (landing commits wait to be copied and the trial is clean), S-NEEDED (the landing PR is red and a development commit fixed that gate). "" when nothing waits.

EXECUTION holds the land lock (`worktree_land_run.LandLock`, `<common git dir>/rediacc-land.lock`) for the whole copy, re-reads the tips under it and runs the trial again before it touches a tree. A copy whose trial conflicts is never started, so a tree is never left mid-pick: the pick is `cherry-pick --no-commit` of the trial-proven change followed by a pathspec commit of exactly the copied paths, which leaves another session's uncommitted work in the main checkout alone; a dirty path the copy would touch stops it first.

Only data lines go to stdout (one line per row, then the state line); notes and refusals go to stderr.
"""

from __future__ import annotations

import dataclasses
import hashlib
import importlib
import importlib.util
import json
import os
import pathlib
import re
import sys
import tempfile

from rediacc_ci.dev import land_preflight, land_resolvers, landing_promote
from rediacc_ci.dev import worktree_spike as spike

TO_DEV = "dev"
TO_LANDING = "landing"
S_PENDING = "S-PENDING"
S_CONFLICT = "S-CONFLICT"
S_NEEDED = "S-NEEDED"
STATES = (S_CONFLICT, S_PENDING, S_NEEDED)
CLEAN = "clean"

CACHE_DIR = "rediacc-branch-sync"
CACHE_KEEP = 16
# Bumped when a verdict's meaning changes, so a cache written by an older reading is never trusted.
CACHE_VERSION = 1
# The trial stops after this many copies: a backlog that long is reported as it stands, never trialed for minutes inside a Stop hook.
TRIAL_LIMIT = 60
# The development commits a red-fix search reads back from the green head.
FIX_SEARCH_LIMIT = 400
SHOWN = 5

HOTFIX_TAG = "[hotfix]"
SYNCED_KEY = "Synced-From"
LEAD = "lead"
PICKED_RE = re.compile(r"\(cherry picked from commit ([0-9a-f]{7,40})\)")
SYNCED_RE = re.compile(r"^%s:\s*([0-9a-f]{7,40})\s*$" % SYNCED_KEY, re.MULTILINE)
WRITER_RE = re.compile(r"^Writer-Agent:\s*(\S+)\s*$", re.MULTILINE)
PLAN_BOX_RE = re.compile(r"^Plan-Box:\s*(.+?)\s*$", re.MULTILINE)
TRAILER_LINE_RE = re.compile(r"^[A-Za-z][A-Za-z0-9-]*: ")
GITLINK_MODE = "160000"
RECORD_PREFIX = "agent/"
REGISTRY_REL = ".ci/config/generated-artifacts.json"
GATES_LOCK_REL = "scripts/ci-runner/gates.lock.json"
RECEIPTS_REL = ".ci/cache/receipts"

COPY = "copy"
PRESENT = "present"
PLAN = "plan"
RECORD = "record"
CONFLICT = "conflict"
UNTRIED = "untried"

SYNC_HELP = """\
Usage: ./run.sh worktree sync [--status] [--to dev|landing] [<sha>] [--gate <id>]...

Keep the landing PR branch and the development branch in step. With no
option, or with --status, print every pending row and the state, and change
no branch or tree (the dry trial writes throwaway objects and its cache in
the common git dir).

  --to dev        copy every pending landing commit (and main hotfix) to the
                  development branch in the main checkout, in the -x form,
                  stopping at the first one whose trial conflicts; <sha>
                  copies that one only
  --to landing    copy the main hotfixes, or the development commit <sha>
                  that fixed a red gate of the open landing PR, to the
                  landing branch with a Synced-From: trailer; with no <sha>
                  a single red-fix candidate is taken
  --gate <id>     a red gate of the landing PR, beside the ones read from
                  GitHub and from the landing tree's ci:quick receipt

Never synced: a commit whose Plan-Box: trailer names a box, record files
(agent/**, the record set, the hook ledgers), generated outputs and gitlinks.
A copy holds the land lock and runs the trial again first; nothing is pushed.
States: S-CONFLICT, S-PENDING, S-NEEDED, or clean.
"""


class SyncRefusedError(RuntimeError):
    """The sync stopped before changing anything more, and the message says why."""


@dataclasses.dataclass
class Row:
    """One commit a direction considers. `verdict` is COPY, PRESENT, PLAN, RECORD, CONFLICT or UNTRIED; `copy` the paths that cross, `drop` the ones that never do, `conflict` the paths the trial could not merge."""

    sha: str
    subject: str
    source: str
    verdict: str
    reason: str = ""
    copy: tuple[str, ...] = ()
    drop: tuple[str, ...] = ()
    conflict: tuple[str, ...] = ()
    writer: str = ""
    message: str = ""

    def line(self):
        tail = []
        if self.source:
            tail.append("from %s" % self.source)
        if self.reason:
            tail.append(self.reason)
        if self.conflict:
            tail.append("conflict in %s" % " ".join(self.conflict[:SHOWN]))
        if self.drop and self.verdict in (COPY, CONFLICT):
            tail.append("not copied: %s" % " ".join(self.drop[:SHOWN]))
        return "%-8s %s %s  (%s)" % (self.verdict, self.sha[:12], self.subject, "; ".join(tail))


@dataclasses.dataclass
class World:
    """The two trees and the three tips one run reads."""

    root: pathlib.Path
    dev_tree: pathlib.Path
    dev_branch: str
    landing_tree: pathlib.Path
    landing_branch: str
    landing_tip: str
    dev_tip: str
    main_tip: str


# --------------------------------------------------------------------------- git


def _git(cwd, *args, env=None):
    return spike.git(cwd, *args, env=env)


def _out(cwd, *args):
    done = _git(cwd, *args)
    return done.stdout.strip() if done.returncode == 0 else ""


def _must(cwd, *args, env=None):
    done = _git(cwd, *args, env=env)
    if done.returncode != 0:
        message = "git %s failed in %s (rc %d): %s" % (
            " ".join(args),
            cwd,
            done.returncode,
            (done.stderr or "").strip()[:400],
        )
        raise SyncRefusedError(message)
    return done.stdout.strip()


def _common_dir(root) -> pathlib.Path:
    return pathlib.Path(_must(root, "rev-parse", "--path-format=absolute", "--git-common-dir"))


def _tip(root, ref):
    return _out(root, "rev-parse", "--verify", "-q", "%s^{commit}" % ref)


def _ancestor(root, older, newer):
    return _git(root, "merge-base", "--is-ancestor", older, newer).returncode == 0


def _commits(root, rng, *paths):
    """Non-merge commits of `rng`, oldest first, limited to the pathspecs `paths` when given."""
    args = ["rev-list", "--reverse", "--no-merges", rng]
    if paths:
        args += ["--", *paths]
    return [s for s in _must(root, *args).split() if s]


def _message(root, sha):
    return _must(root, "log", "-1", "--format=%B", sha)


def _subject(message):
    return (message or "").split("\n", 1)[0].strip()


def _changes(root, sha):
    """`[(mode, path)]` of `sha` against its first parent (the new mode, the old one for a deletion), renames read as a delete and an add."""
    text = _must(root, "diff-tree", "--no-commit-id", "-r", "-z", "--no-renames", "--raw", sha)
    parts = text.split("\0")
    found = []
    for k in range(0, len(parts) - 1, 2):
        fields = parts[k].lstrip(":").split()
        if len(fields) < 5:
            continue
        found.append((fields[1] if fields[1] != "000000" else fields[0], parts[k + 1]))
    return found


# --------------------------------------------------------------------------- the trees


def world(root) -> World:
    """The landing record's tree and branch, the main checkout's branch and the three tips; SyncRefusedError naming what is missing."""
    root = pathlib.Path(root)
    policy = spike.load_commit_policy()
    record, problem = policy.read_landing_record(str(root))
    if record is None:
        message = problem or (
            "no landing record (%s in the common git dir), so there is no landing branch to sync with"
            % policy.LANDING_RECORD_NAME
        )
        raise SyncRefusedError(message)
    main = policy.main_checkout(str(root))
    if not main:
        message = (
            "the main checkout of %s cannot be placed, so the development branch is unknown" % root
        )
        raise SyncRefusedError(message)
    dev_tree = pathlib.Path(main)
    dev_branch = _out(dev_tree, "symbolic-ref", "-q", "--short", "HEAD")
    landing_branch = record["branch"]
    if not dev_branch or dev_branch in ("main", landing_branch):
        message = (
            "the main checkout holds %s, not a development branch beside the landing branch %s"
            % (
                dev_branch or "a detached HEAD",
                landing_branch,
            )
        )
        raise SyncRefusedError(message)
    landing_tip = _tip(root, "refs/heads/%s" % landing_branch)
    dev_tip = _tip(root, "refs/heads/%s" % dev_branch)
    if not landing_tip or not dev_tip:
        message = "branch %s cannot be read" % (dev_branch if landing_tip else landing_branch)
        raise SyncRefusedError(message)
    return World(
        root=root,
        dev_tree=dev_tree,
        dev_branch=dev_branch,
        landing_tree=pathlib.Path(record["path"]),
        landing_branch=landing_branch,
        landing_tip=landing_tip,
        dev_tip=dev_tip,
        main_tip=_tip(root, "refs/remotes/origin/main"),
    )


# --------------------------------------------------------------------------- what never crosses


class Filters:
    """The record globs (landing_promote's reading of the record-paths policy plus the hook ledgers) and the outputs of the generated-artifacts registry."""

    def __init__(self, tree):
        tree = pathlib.Path(tree)
        try:
            self.records = landing_promote._record_globs(tree)
        except landing_promote.PromoteRefusedError as exc:
            raise SyncRefusedError(str(exc)) from exc
        self.generated = _generated_globs(tree)

    def why_not(self, mode, path):
        """Why `path` never crosses, "" when it does."""
        if mode == GITLINK_MODE:
            return "gitlink"
        if path.startswith(RECORD_PREFIX) or path in landing_promote.LOCAL_ONLY:
            return "record"
        if landing_promote._is_record(path, self.records):
            return "record"
        if any(land_resolvers.glob_match(glob, path) for glob in self.generated):
            return "generated"
        return ""


def _generated_globs(tree):
    path = tree / REGISTRY_REL
    if not path.exists():
        return []
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return [g for a in data.get("artifacts") or [] for g in a.get("outputs") or []]
    except (OSError, ValueError, AttributeError, TypeError) as exc:
        message = (
            "the generated-artifacts registry %s cannot be read (%s), so a generated output cannot be told from code"
            % (path, exc)
        )
        raise SyncRefusedError(message) from exc


def plan_box(message):
    """The box a `Plan-Box:` trailer names, "" for none or a `none -- <reason>` value."""
    for value in PLAN_BOX_RE.findall(message or ""):
        if not value.lower().startswith("none"):
            return value
    return ""


def classify(root, sha, source, filters, message=None):
    """One Row for `sha`: PLAN, RECORD (nothing would cross), or COPY with the paths that cross and those that never do."""
    message = message if message is not None else _message(root, sha)
    row = Row(sha=sha, subject=_subject(message), source=source, verdict=COPY, message=message)
    writers = WRITER_RE.findall(message)
    row.writer = writers[-1] if writers else ""
    box = plan_box(message)
    if box:
        row.verdict, row.reason = PLAN, "plan work never syncs: Plan-Box %s" % box
        return row
    copy, drop, kinds = [], [], set()
    for mode, path in _changes(root, sha):
        why = filters.why_not(mode, path)
        if why:
            drop.append(path)
            kinds.add(why)
        else:
            copy.append(path)
    row.copy, row.drop = tuple(copy), tuple(drop)
    if not copy:
        row.verdict = RECORD
        row.reason = "nothing to copy: every path is %s" % ("/".join(sorted(kinds)) or "unchanged")
    return row


# --------------------------------------------------------------------------- presence


def _named(root, rng):
    """The shas the commits of `rng` name in a `-x` line or a `Synced-From:` trailer."""
    text = _out(root, "log", "--format=%B", rng)
    return set(PICKED_RE.findall(text)) | set(SYNCED_RE.findall(text))


def _named_hit(named, sha):
    return any(sha.startswith(n) for n in named)


def _equiv_module():
    """wl_git, the Stop hook's patch-identity oracle (`equivalent`), loaded by file."""
    path = spike.ROOT / ".claude" / "hooks" / "stop" / "wl_git.py"
    spec = importlib.util.spec_from_file_location("branch_sync_wl_git", path)
    if spec is None or spec.loader is None:
        message = "cannot load %s" % path
        raise SyncRefusedError(message)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def missing_from(root, target_tip, source_tip):
    """The commits of target..source with no patch-equivalent reachable from `target_tip`, through `wl_git.equivalent` (base and new tip both the target, so its `missing` is exactly that set)."""
    found = _equiv_module().equivalent(str(root), target_tip, source_tip, target_tip)
    if found is None:
        message = "git cherry %s %s could not be read, so presence is unknown" % (
            target_tip[:12],
            source_tip[:12],
        )
        raise SyncRefusedError(message)
    return set(found[2])


def _presence_row(root, sha, source, message, missing, named, target_tip, filters):
    if sha not in missing:
        return Row(sha, _subject(message), source, PRESENT, "a patch-equivalent is on the target")
    if _named_hit(named, sha):
        return Row(sha, _subject(message), source, PRESENT, "a target commit names it")
    back = [s for s in SYNCED_RE.findall(message) if _tip(root, s)]
    if any(_ancestor(root, s, target_tip) for s in back):
        return Row(sha, _subject(message), source, PRESENT, "it was synced from %s" % back[0][:12])
    return classify(root, sha, source, filters, message)


def _upstream_rows(w, target_tip, source, source_tip, filters, hotfix_only):
    """Rows for target..source: each commit present on the target, or classified for the copy."""
    shas = _commits(w.root, "%s..%s" % (target_tip, source_tip))
    if not shas:
        return []
    missing = missing_from(w.root, target_tip, source_tip)
    base = _out(w.root, "merge-base", target_tip, source_tip)
    named = _named(w.root, "%s..%s" % (base, target_tip) if base else target_tip)
    rows = []
    for sha in shas:
        message = _message(w.root, sha)
        if hotfix_only and not _subject(message).endswith(HOTFIX_TAG):
            continue
        rows.append(
            _presence_row(w.root, sha, source, message, missing, named, target_tip, filters)
        )
    return rows


def pending_to_dev(w, filters):
    """Rows for every landing commit the development branch may lack, then every main hotfix it lacks."""
    rows = _upstream_rows(w, w.dev_tip, TO_LANDING, w.landing_tip, filters, hotfix_only=False)
    if w.main_tip:
        seen = {r.sha for r in rows}
        rows += [
            r
            for r in _upstream_rows(w, w.dev_tip, "main", w.main_tip, filters, hotfix_only=True)
            if r.sha not in seen
        ]
    return rows


def hotfixes_to_landing(w, filters):
    """Main hotfixes the landing branch lacks."""
    if not w.main_tip:
        return []
    return _upstream_rows(w, w.landing_tip, "main", w.main_tip, filters, hotfix_only=True)


# --------------------------------------------------------------------------- the dry trial


def _restricted(root, sha, drop, scratch):
    """`sha` itself when nothing is dropped, else a throwaway commit on its parent whose tree is `sha`'s with every dropped path put back to the parent's version."""
    if not drop:
        return sha
    parent = "%s^" % sha
    env = {"GIT_INDEX_FILE": str(scratch)}
    _must(root, "read-tree", sha, env=env)
    for path in drop:
        entry = _out(root, "ls-tree", parent, "--", path)
        if entry:
            meta = entry.split("\t", 1)[0].split()
            _must(
                root,
                "update-index",
                "--add",
                "--cacheinfo",
                "%s,%s,%s" % (meta[0], meta[2], path),
                env=env,
            )
        else:
            _must(root, "update-index", "--force-remove", "--", path, env=env)
    tree = _must(root, "write-tree", env=env)
    return _must(root, "commit-tree", tree, "-p", parent, "-m", "branch-sync trial of %s" % sha)


def _scratch_index(root):
    return tempfile.NamedTemporaryFile(prefix="branch-sync-index.", dir=str(_common_dir(root)))


def trial(root, onto, rows, limit=TRIAL_LIMIT):
    """Run each COPY row onto `onto` in order with `git merge-tree --write-tree`, chained through throwaway commits. A conflicting row becomes CONFLICT with its paths, and every COPY row after it UNTRIED, as are rows past `limit` and a root commit."""
    ours, stopped, tried = onto, "", 0
    with _scratch_index(root) as scratch:
        for row in rows:
            if row.verdict != COPY:
                continue
            if stopped or tried >= limit:
                row.verdict = UNTRIED
                row.reason = (
                    "after the conflict of %s" % stopped[:12]
                    if stopped
                    else "past the trial limit of %d" % limit
                )
                continue
            tried += 1
            if not _tip(root, "%s^" % row.sha):
                row.verdict, row.reason = UNTRIED, "a root commit is never copied"
                continue
            theirs = _restricted(root, row.sha, row.drop, scratch.name)
            done = _git(
                root,
                "merge-tree",
                "--write-tree",
                "--name-only",
                "--no-messages",
                "--merge-base=%s^" % row.sha,
                ours,
                theirs,
            )
            lines = [ln for ln in (done.stdout or "").splitlines() if ln]
            if done.returncode == 1 and lines:
                row.verdict = CONFLICT
                row.conflict = tuple(dict.fromkeys(lines[1:]))
                stopped = row.sha
                continue
            if done.returncode != 0 or not lines:
                message = "git merge-tree of %s onto %s failed (rc %d): %s" % (
                    row.sha[:12],
                    ours[:12],
                    done.returncode,
                    (done.stderr or "").strip()[:300],
                )
                raise SyncRefusedError(message)
            ours = _must(root, "commit-tree", lines[0], "-p", ours, "-m", "branch-sync trial")


# --------------------------------------------------------------------------- the cache


def _cache_path(w):
    raw = "%d %s %s %s" % (CACHE_VERSION, w.landing_tip, w.dev_tip, w.main_tip or "-")
    return (
        _common_dir(w.root)
        / CACHE_DIR
        / ("%s.json" % hashlib.sha256(raw.encode()).hexdigest()[:24])
    )


def _cache_read(w):
    try:
        data = json.loads(_cache_path(w).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(data, dict) or data.get("version") != CACHE_VERSION:
        return None
    rows = []
    for raw in data.get("rows") or []:
        try:
            fields = {f.name: raw[f.name] for f in dataclasses.fields(Row)}
        except (KeyError, TypeError):
            return None
        for key in ("copy", "drop", "conflict"):
            fields[key] = tuple(fields[key] or ())
        rows.append(Row(**fields))
    return rows


def _cache_write(w, rows, note):
    target = _cache_path(w)
    try:
        target.parent.mkdir(exist_ok=True)
        payload = {
            "version": CACHE_VERSION,
            "tips": {"landing": w.landing_tip, "dev": w.dev_tip, "main": w.main_tip},
            "rows": [dataclasses.asdict(r) for r in rows],
        }
        temp = target.with_name(".%s.%d.tmp" % (target.name, os.getpid()))
        temp.write_text(json.dumps(payload, indent=1) + "\n", encoding="utf-8")
        temp.replace(target)
        kept = sorted(target.parent.glob("*.json"), key=lambda p: p.stat().st_mtime, reverse=True)
        for old in kept[CACHE_KEEP:]:
            old.unlink(missing_ok=True)
    except OSError as exc:
        if note:
            note(
                "note: the trial cache %s could not be written (%s); the next read trials again"
                % (target, exc)
            )


def to_dev_rows(w, filters=None, note=None, fresh=False):
    """The landing -> development rows at the world's tips, trialed onto the development tip; the cache answers for tips it holds, unless `fresh`."""
    if not fresh:
        cached = _cache_read(w)
        if cached is not None:
            return cached
    rows = pending_to_dev(w, filters or Filters(w.root))
    trial(w.root, w.dev_tip, rows)
    _cache_write(w, rows, note)
    return rows


# --------------------------------------------------------------------------- the red on the landing PR


def _receipts(tree):
    """The ci:quick receipts of `tree` that name a head and gates, oldest first."""
    folder = pathlib.Path(tree) / RECEIPTS_REL
    found = []
    for path in sorted(folder.glob("*.json")) if folder.is_dir() else []:
        try:
            doc = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if (
            isinstance(doc, dict)
            and isinstance(doc.get("head"), str)
            and isinstance(doc.get("gates"), dict)
        ):
            found.append(doc)
    found.sort(key=lambda d: str(d.get("finishedAt") or ""))
    return found


def receipt_red_gates(w):
    """The gates the newest ci:quick receipt of the landing tree at the landing tip judged red."""
    red = set()
    for doc in _receipts(w.landing_tree):
        if doc["head"] == w.landing_tip:
            red = {g for g in doc.get("failed") or [] if isinstance(g, str)}
    return red


def github_red_gates(w, gh):
    """`(gates, problem)`: the gates whose CI step failed in a run at the landing tip, through gates.lock.json (`ci.step`); `problem` names a read that failed."""
    rc, text = gh(
        [
            "run",
            "list",
            "--branch",
            w.landing_branch,
            "--commit",
            w.landing_tip,
            "--json",
            "databaseId,conclusion",
            "--limit",
            "20",
        ],
        w.landing_tree,
    )
    if rc != 0:
        return set(), "gh run list failed (rc %d)" % rc
    try:
        runs = json.loads(text or "[]")
    except ValueError:
        return set(), "gh run list printed no JSON"
    steps = set()
    for run in runs if isinstance(runs, list) else []:
        if not isinstance(run, dict) or run.get("conclusion") not in ("failure", "timed_out"):
            continue
        rc, text = gh(["run", "view", str(run.get("databaseId")), "--json", "jobs"], w.landing_tree)
        if rc != 0:
            return set(), "gh run view %s failed (rc %d)" % (run.get("databaseId"), rc)
        try:
            jobs = json.loads(text or "{}").get("jobs") or []
        except (ValueError, AttributeError):
            return set(), "gh run view %s printed no JSON object" % run.get("databaseId")
        steps |= {
            str(step.get("name"))
            for job in jobs
            for step in job.get("steps") or []
            if step.get("conclusion") == "failure"
        }
    if not steps:
        return set(), ""
    try:
        lock = json.loads((spike.ROOT / GATES_LOCK_REL).read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        return set(), "%s cannot be read (%s)" % (GATES_LOCK_REL, exc)
    return {
        g["id"]
        for g in lock
        if isinstance(g, dict) and isinstance(g.get("ci"), dict) and g["ci"].get("step") in steps
    }, ""


def _gate_paths(doc, gate):
    inputs = ((doc.get("gates") or {}).get(gate) or {}).get("inputs") or {}
    globs = [g for g in inputs.get("globs") or [] if isinstance(g, str) and g]
    files = [f for f in inputs.get("files") or [] if isinstance(f, str) and f]
    return [":(glob)%s" % g for g in globs] + [":(literal)%s" % f for f in files]


def fix_candidates(w, gate, filters=None):
    """`(rows, why)`: the development commits that fixed `gate`. The newest development ci:quick receipt judging the gate ok gives the green head and the gate's input paths; the newest one judging it red below that head bounds the search from below (else the landing tip does). The candidates are the commits in that range that touch the gate's inputs, are not present on the landing branch and would cross."""
    green = red = None
    for doc in _receipts(w.dev_tree):
        head = doc["head"]
        verdict = ((doc.get("gates") or {}).get(gate) or {}).get("verdict")
        if verdict is None or not _tip(w.root, head) or not _ancestor(w.root, head, w.dev_tip):
            continue
        if verdict == "ok":
            green = doc
        else:
            red = doc
    if green is None:
        return [], "no ci:quick receipt on %s judges %s ok" % (w.dev_branch, gate)
    paths = _gate_paths(green, gate)
    if not paths:
        return [], "the receipt at %s names no input path of %s" % (green["head"][:12], gate)
    low = w.landing_tip
    if (
        red is not None
        and red["head"] != green["head"]
        and _ancestor(w.root, red["head"], green["head"])
    ):
        low = red["head"]
    shas = _commits(w.root, "%s..%s" % (low, green["head"]), *paths)[-FIX_SEARCH_LIMIT:]
    if not shas:
        return [], "no development commit between %s and %s touches the inputs of %s" % (
            low[:12],
            green["head"][:12],
            gate,
        )
    filters = filters or Filters(w.root)
    missing = missing_from(w.root, w.landing_tip, green["head"])
    base = _out(w.root, "merge-base", w.landing_tip, w.dev_tip)
    named = _named(w.root, "%s..%s" % (base, w.landing_tip) if base else w.landing_tip)
    rows = []
    for sha in shas:
        row = _presence_row(
            w.root, sha, w.dev_branch, _message(w.root, sha), missing, named, w.landing_tip, filters
        )
        if row.verdict == COPY:
            row.reason = "fixed %s (green at %s)" % (gate, green["head"][:12])
            rows.append(row)
    if not rows:
        return [], (
            "every development commit touching the inputs of %s is present on the landing branch, plan work, or records only"
            % gate
        )
    return rows, ""


# --------------------------------------------------------------------------- the PR and the freeze


def _freeze_module():
    """pr_freeze.py, loaded by file as git/githooks.py loads it."""
    path = spike.ROOT / ".claude" / "rediacc_hooks" / "pr_freeze.py"
    spec = importlib.util.spec_from_file_location("branch_sync_pr_freeze", path)
    if spec is None or spec.loader is None:
        message = "cannot load %s" % path
        raise SyncRefusedError(message)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _default_pr(w):
    """`(number or None, problem)` of the landing branch's open PR, read through pr_freeze.open_pr."""
    return _freeze_module().open_pr(w.landing_tree, w.landing_branch)


def _default_gh(args, cwd):
    """landing.run_gh, imported at the first GitHub read: landing pulls in the lease module, which a status with no open PR never needs."""
    return importlib.import_module("rediacc_ci.dev.landing").run_gh(args, cwd)


def _red(w, gates, gh, note):
    red = set(gates) | receipt_red_gates(w)
    found, problem = github_red_gates(w, gh or _default_gh)
    if problem:
        note(
            "note: the landing PR's CI was not read (%s); only the named and receipt gates count"
            % problem
        )
    return red | found


def freeze_verdict(w, message, row, pr, freeze=None):
    """`pr_freeze.verdict` for the copy of `row` with `message` into the frozen landing tree of PR `pr`. A record policy the freeze cannot read is no record rule (the verdict then judges the subject and focus-fix alone)."""
    freeze = freeze or _freeze_module()
    try:
        records = freeze.record_res(str(w.root))
    except (OSError, ValueError, ImportError):
        records = []
    items = freeze.open_items(str(w.root)) if freeze.FOCUS_FIX_RE.search(message) else {}
    return freeze.verdict(
        message, list(row.copy), {}, {"branch": w.landing_branch, "pr": pr}, items, records
    )


# --------------------------------------------------------------------------- the floor


def port_trailers(sha):
    """The ready trailers of a hand port of the landing commit `sha` onto the development tip: `Synced-From:`, which makes the original read present, and the `Plan-Box: none` line the lease commit-msg hook asks for (a port serves no box of its own; plan work never syncs)."""
    return "%s: %s` and `Plan-Box: none -- branch-sync port of landing %s" % (
        SYNCED_KEY,
        sha,
        sha[:12],
    )


def floor_state(root, red_gates=None, note=None):
    """`(state, line)` for the Stop hook: S-CONFLICT, S-PENDING or S-NEEDED with the one line that names the next step, or ("", "") when nothing waits. `red_gates` are the landing PR's red gates when the caller read them; with None only the landing tree's own receipt is read. A read that fails (no landing record included) answers ("", "") and notes why: the floor never blocks on a sync it cannot see."""
    try:
        w = world(root)
        filters = Filters(w.root)
        rows = to_dev_rows(w, filters, note)
    except SyncRefusedError as exc:
        if note:
            note("branch-sync: %s" % exc)
        return "", ""
    conflict = next((r for r in rows if r.verdict == CONFLICT), None)
    if conflict is not None:
        writer = conflict.writer or LEAD
        who = writer if writer == LEAD else "%s (resume it with SendMessage)" % writer
        line = (
            "%s: landing commit %s (%s) conflicts with the development tip of %s in %s. Writer %s ports it in a "
            "lease on the development tip (`./run.sh worktree lease`) with the trailers `%s` in the message, then "
            "`./run.sh worktree sync --to dev`."
            % (
                S_CONFLICT,
                conflict.sha[:12],
                conflict.subject,
                w.dev_branch,
                " ".join(conflict.conflict[:SHOWN]),
                who,
                port_trailers(conflict.sha),
            )
        )
        return S_CONFLICT, line
    pending = [r for r in rows if r.verdict == COPY]
    if pending:
        line = (
            "%s: %d landing commit(s) wait for %s, the first %s %s: `./run.sh worktree sync --to dev`."
            % (
                S_PENDING,
                len(pending),
                w.dev_branch,
                pending[0].sha[:12],
                pending[0].subject,
            )
        )
        return S_PENDING, line
    for gate in sorted(set(red_gates or ()) | receipt_red_gates(w)):
        try:
            found, _why = fix_candidates(w, gate, filters)
        except SyncRefusedError as exc:
            if note:
                note("branch-sync: %s" % exc)
            continue
        if found:
            command = (
                "`./run.sh worktree sync --to landing %s`" % found[0].sha[:12]
                if len(found) == 1
                else "`./run.sh worktree sync --to landing <sha>` with one of them"
            )
            line = "%s: %s is red on the landing PR and %s fixed it on %s: %s." % (
                S_NEEDED,
                gate,
                ", ".join("%s %s" % (c.sha[:12], c.subject) for c in found[:SHOWN]),
                w.dev_branch,
                command,
            )
            return S_NEEDED, line
    return "", ""


# --------------------------------------------------------------------------- status


def status(root, gates=(), emit=None, note=None, pr_reader=None, gh=None):
    """Print every row that is not present and the state line; returns the state. Changes no branch and no tree."""
    emit = emit or _stdout
    note = note or _stderr
    w = world(root)
    filters = Filters(w.root)
    rows = to_dev_rows(w, filters, note)
    emit(
        "sync: landing %s %s (%s), development %s %s, origin/main %s"
        % (
            w.landing_branch,
            w.landing_tip[:12],
            w.landing_tree,
            w.dev_branch,
            w.dev_tip[:12],
            (w.main_tip or "absent")[:12],
        )
    )
    emit(
        "to dev: %d to copy, %d present, %d never synced, %d in conflict, %d untried"
        % tuple(
            sum(r.verdict in kinds for r in rows)
            for kinds in ((COPY,), (PRESENT,), (PLAN, RECORD), (CONFLICT,), (UNTRIED,))
        )
    )
    for row in rows:
        if row.verdict != PRESENT:
            emit("  " + row.line())
    up = []
    pr, problem = (pr_reader or _default_pr)(w)
    if problem:
        emit("to landing: the landing PR cannot be read (%s), so nothing goes up" % problem)
    elif pr is None:
        emit("to landing: no open PR on %s, so nothing goes up" % w.landing_branch)
    else:
        red = _red(w, gates, gh, note)
        emit("to landing: PR #%s open; red gates: %s" % (pr, ", ".join(sorted(red)) or "none read"))
        hot = [r for r in hotfixes_to_landing(w, filters) if r.verdict != PRESENT]
        trial(w.root, w.landing_tip, hot)
        up += hot
        for gate in sorted(red):
            found, why = fix_candidates(w, gate, filters)
            up += found
            if not found:
                emit("  %s: no fix to copy (%s)" % (gate, why))
        for row in up:
            emit("  " + row.line())
    state = (
        S_CONFLICT
        if any(r.verdict == CONFLICT for r in rows)
        else S_PENDING
        if any(r.verdict == COPY for r in rows)
        else S_NEEDED
        if any(r.verdict == COPY for r in up)
        else CLEAN
    )
    emit("state: %s" % state)
    return state


# --------------------------------------------------------------------------- execution


def _with_trailer(message, key, value):
    """`message` with `key: value` as its last trailer, through `git interpret-trailers` so the trailer block stays one block."""
    with tempfile.NamedTemporaryFile("w", suffix=".msg", delete=False, encoding="utf-8") as handle:
        handle.write(message.rstrip("\n") + "\n")
        name = handle.name
    try:
        done = _git(
            spike.ROOT,
            "interpret-trailers",
            "--no-divider",
            "--trailer",
            "%s: %s" % (key, value),
            name,
        )
    finally:
        pathlib.Path(name).unlink(missing_ok=True)
    if done.returncode != 0:
        message_ = "git interpret-trailers could not add %s (rc %d): %s" % (
            key,
            done.returncode,
            (done.stderr or "").strip(),
        )
        raise SyncRefusedError(message_)
    return done.stdout


def picked_message(message, sha):
    """The `git cherry-pick -x` message: the original, then `(cherry picked from commit <sha>)` inside its trailer block when it ends in one, else after a blank line."""
    body = (message or "").rstrip("\n")
    last = body.rsplit("\n\n", 1)[-1]
    in_block = "\n\n" in body and all(
        TRAILER_LINE_RE.match(ln) or ln.startswith(" ") for ln in last.splitlines()
    )
    return "%s%s(cherry picked from commit %s)\n" % (body, "\n" if in_block else "\n\n", sha)


def _dirty_paths(tree):
    """Every path `git status` names in `tree`, untracked ones included. Read unstripped: the first row's status column starts with a space, and a stripped row would lose the first letters of its path."""
    done = _git(tree, "--no-optional-locks", "status", "--porcelain", "-z", "--untracked-files=all")
    if done.returncode != 0:
        message = "git status failed in %s (rc %d), so a dirty path cannot be ruled out" % (
            tree,
            done.returncode,
        )
        raise SyncRefusedError(message)
    parts = done.stdout.split("\0")
    found, k = [], 0
    while k < len(parts):
        entry = parts[k]
        k += 1
        if len(entry) < 4:
            continue
        found.append(entry[3:])
        if entry[0] in "RC" and k < len(parts):
            found.append(parts[k])
            k += 1
    return found


def apply_row(tree, row, message, emit):
    """Copy `row` onto `tree`'s branch: the trial-proven change (`cherry-pick --no-commit` of the restricted commit), then a pathspec commit of exactly the copied paths. A dirty path the copy touches stops it before anything moves; a pick or commit that fails puts those paths back to HEAD (they were clean before the pick) and stops. Returns the new sha."""
    overlap = land_preflight.overlap_lines(_dirty_paths(tree), list(row.copy))
    if overlap:
        message_ = "%s: %s" % (row.sha[:12], overlap[0].removeprefix("stop: "))
        raise SyncRefusedError(message_)
    with _scratch_index(tree) as scratch:
        change = _restricted(tree, row.sha, row.drop, scratch.name)
    done = _git(tree, "cherry-pick", "--no-commit", change)
    if done.returncode == 0:
        with tempfile.NamedTemporaryFile(
            "w", suffix=".msg", delete=False, encoding="utf-8"
        ) as handle:
            handle.write(message)
            name = handle.name
        try:
            done = _git(tree, "commit", "--no-gpg-sign", "-q", "-F", name, "--", *row.copy)
        finally:
            pathlib.Path(name).unlink(missing_ok=True)
        step = "the commit"
    else:
        step = "cherry-pick --no-commit"
    if done.returncode != 0:
        said = (done.stderr or done.stdout or "").strip()
        # git refused before writing anything (a local change it would overwrite): nothing of the pick is in the tree, so nothing is put back.
        untouched = "would be overwritten" in said
        if not untouched:
            _put_back(tree, row.copy)
        message_ = "%s of %s failed (rc %d): %s; %s" % (
            step,
            row.sha[:12],
            done.returncode,
            said[:400],
            "nothing was written" if untouched else "the copied paths are back at HEAD",
        )
        raise SyncRefusedError(message_)
    new = _must(tree, "rev-parse", "HEAD")
    emit("step pick %s -> %s rc=0  %s" % (row.sha[:12], new[:12], row.subject))
    return new


def _put_back(tree, paths):
    """Every copied path back to HEAD: a tracked one from HEAD, a new one removed. Only paths the overlap check proved clean before the pick reach here, so no other work is touched."""
    for path in paths:
        if _git(tree, "cat-file", "-e", "HEAD:%s" % path).returncode == 0:
            _git(tree, "reset", "-q", "HEAD", "--", path)
            _git(tree, "checkout", "-q", "HEAD", "--", path)
        else:
            _git(tree, "rm", "-q", "-f", "--cached", "--ignore-unmatch", "--", path)
            (pathlib.Path(tree) / path).unlink(missing_ok=True)
    rel = _out(tree, "rev-parse", "--git-path", "CHERRY_PICK_HEAD")
    if rel:
        (pathlib.Path(tree) / rel).unlink(missing_ok=True)


class _HeldLock:
    """The lock of a caller (a land) that already holds the land lock."""

    def take(self, _wait):
        return ""

    def release(self):
        return None


def _lock(root, note, held):
    if held:
        return _HeldLock()
    land_run = importlib.import_module("rediacc_ci.dev.worktree_land_run")
    return land_run.LandLock(root, "branch-sync", note)


def _locked(root, note, held):
    lock = _lock(root, note, held)
    why = lock.take(0.0)
    if why:
        message = "the land lock is held (%s), so nothing is copied" % why
        raise SyncRefusedError(message)
    return lock


def sync_to_dev(root, sha="", emit=None, note=None, held=False):
    """Copy the pending landing commits and main hotfixes (or only `sha`) to the development branch under the land lock. Returns `(copied shas, the conflicting row or None)`; SyncRefusedError names why it stopped. `held`: the caller (a land) already holds the land lock."""
    emit = emit or _stdout
    note = note or _stderr
    lock = _locked(root, note, held)
    try:
        w = world(root)
        rows = to_dev_rows(w, Filters(w.root), note, fresh=True)
        if sha:
            full = _tip(w.root, sha)
            rows = [r for r in rows if r.sha == full]
            if not rows:
                message = "%s is no pending landing commit or hotfix for %s" % (sha, w.dev_branch)
                raise SyncRefusedError(message)
        copied: list[str] = []
        for row in rows:
            if row.verdict == CONFLICT:
                return copied, row
            if row.verdict == COPY:
                copied.append(
                    apply_row(w.dev_tree, row, picked_message(row.message, row.sha), emit)
                )
        return copied, None
    finally:
        lock.release()


def is_landing(live):
    """True when `live` is the landing tree the landing record binds (`commit_policy.tree_role`)."""
    policy = spike.load_commit_policy()
    return policy.tree_role(str(live)) == policy.ROLE_LANDING


def land_tail(live, emit, note=None):
    """The `sync-to-dev` step a land runs after its picks while it holds the land lock: in the landing tree, every landed commit goes to the development branch at once (`sync_to_dev` with `held`); any other tree has nothing to copy and prints nothing. Returns the step's rc for the land's own `step sync-to-dev rc=<n>` line: 1 on a conflict (naming the writer who ports it) or a refusal, each with its `stop:` line."""
    if not is_landing(live):
        return 0
    try:
        copied, conflict = sync_to_dev(live, emit=emit, note=note or emit, held=True)
    except SyncRefusedError as exc:
        emit("stop: the copy to the development branch was refused: %s" % exc)
        return 1
    if conflict is not None:
        emit(
            "stop: conflict: %s; writer %s ports it in a lease on the development tip with the trailers `%s`, %d copied before it"
            % (conflict.line(), conflict.writer or LEAD, port_trailers(conflict.sha), len(copied))
        )
        return 1
    emit("note: sync-to-dev copied %d landed commit(s) to the development branch" % len(copied))
    return 0


def _upward_row(w, sha, gates, filters, gh, note):
    """The Row for a named commit going up: a pending main hotfix, or a fix candidate of a red gate; anything else refuses by name."""
    full = _tip(w.root, sha)
    if not full:
        message = "%s is no commit" % sha
        raise SyncRefusedError(message)
    box = plan_box(_message(w.root, full))
    if box:
        message = "%s is plan work (Plan-Box %s), which never syncs" % (full[:12], box)
        raise SyncRefusedError(message)
    for row in hotfixes_to_landing(w, filters):
        if row.sha == full and row.verdict == COPY:
            return row
    red = _red(w, gates, gh, note)
    if not red:
        message = (
            "no red gate of the landing PR is known, so %s is no fix to copy up (name one with --gate)"
            % full[:12]
        )
        raise SyncRefusedError(message)
    whys = []
    for gate in sorted(red):
        found, why = fix_candidates(w, gate, filters)
        for row in found:
            if row.sha == full:
                return row
        whys.append(
            "%s: %s" % (gate, why or "its fixes are %s" % ", ".join(r.sha[:12] for r in found))
        )
    message = "%s fixed no red gate of the landing PR (%s)" % (full[:12], "; ".join(whys))
    raise SyncRefusedError(message)


def sync_to_landing(
    root, sha="", gates=(), emit=None, note=None, held=False, pr_reader=None, gh=None
):
    """Copy the main hotfixes, or the development commit that fixed a red landing gate, to the landing branch with a `Synced-From:` trailer, under the land lock. `pr_reader(world)` answers `(pr or None, problem)`, `gh(args, cwd)` reads GitHub for the red gates. Returns the copied shas; SyncRefusedError names why nothing more was copied."""
    emit = emit or _stdout
    note = note or _stderr
    lock = _locked(root, note, held)
    try:
        w = world(root)
        if _out(w.landing_tree, "symbolic-ref", "-q", "--short", "HEAD") != w.landing_branch:
            message = "the landing tree %s is not on %s, so nothing goes up" % (
                w.landing_tree,
                w.landing_branch,
            )
            raise SyncRefusedError(message)
        pr, problem = (pr_reader or _default_pr)(w)
        if problem:
            message = "the landing PR cannot be read (%s), so nothing goes up" % problem
            raise SyncRefusedError(message)
        if pr is None:
            message = "no open PR on %s, so nothing goes up" % w.landing_branch
            raise SyncRefusedError(message)
        filters = Filters(w.root)
        if sha:
            rows = [_upward_row(w, sha, gates, filters, gh, note)]
        else:
            rows = [r for r in hotfixes_to_landing(w, filters) if r.verdict == COPY]
            fixes = {
                c.sha: c
                for g in sorted(_red(w, gates, gh, note))
                for c in fix_candidates(w, g, filters)[0]
            }
            if len(fixes) == 1:
                rows += list(fixes.values())
            elif fixes:
                note(
                    "note: %d development commits fix a red gate (%s); name one with <sha>"
                    % (len(fixes), ", ".join(s[:12] for s in fixes))
                )
        if not rows:
            message = "nothing to copy to %s" % w.landing_branch
            raise SyncRefusedError(message)
        trial(w.root, w.landing_tip, rows)
        bad = next((r for r in rows if r.verdict != COPY), None)
        if bad is not None:
            message = "%s does not apply to %s: %s" % (bad.sha[:12], w.landing_branch, bad.line())
            raise SyncRefusedError(message)
        freeze = _freeze_module()
        messages = []
        for row in rows:
            message = _with_trailer(row.message, SYNCED_KEY, row.sha)
            ok, reason = freeze_verdict(w, message, row, pr, freeze)
            if not ok:
                message_ = "the PR freeze refuses %s: %s" % (row.sha[:12], reason)
                raise SyncRefusedError(message_)
            messages.append(message)
        copied = [
            apply_row(w.landing_tree, row, message, emit)
            for row, message in zip(rows, messages, strict=True)
        ]
        emit(
            "next: push %s so the landing checks rerun on %s" % (w.landing_branch, copied[-1][:12])
        )
        return copied
    finally:
        lock.release()


# --------------------------------------------------------------------------- the verb


def _stdout(line):
    sys.stdout.write(line + "\n")
    sys.stdout.flush()


def _stderr(line):
    sys.stderr.write(line + "\n")
    sys.stderr.flush()


def parse(args):
    """`(direction or "", sha, gates)`; ValueError names the bad word."""
    direction, sha, gates = "", "", []
    k = 0
    while k < len(args):
        word = args[k]
        if word == "--status":
            k += 1
        elif word in ("--to", "--gate"):
            if k + 1 >= len(args):
                raise ValueError("%s takes a value" % word)
            value = args[k + 1]
            if word == "--to" and value not in (TO_DEV, TO_LANDING):
                raise ValueError("--to takes dev or landing, not %s" % value)
            if word == "--to":
                direction = value
            else:
                gates.append(value)
            k += 2
        elif word.startswith("-"):
            raise ValueError("unknown option %s" % word)
        elif sha:
            raise ValueError("one <sha> at most, got %s and %s" % (sha, word))
        else:
            sha = word
            k += 1
    if "--status" in args and direction:
        raise ValueError("--status changes nothing, so it takes no --to")
    if sha and not direction:
        raise ValueError("<sha> needs --to dev or --to landing")
    return direction, sha, gates


def cmd_sync(args):
    """`worktree sync`: rc 0 on a status or a finished copy, 1 on a refusal or a conflict stop, 2 on bad arguments."""
    if any(a in ("-h", "--help") for a in args):
        sys.stdout.write(SYNC_HELP)
        return 0
    try:
        direction, sha, gates = parse(args)
    except ValueError as exc:
        _stderr("sync: %s" % exc)
        sys.stderr.write(SYNC_HELP)
        return 2
    root = pathlib.Path.cwd()
    try:
        if not direction:
            status(root, gates)
        elif direction == TO_DEV:
            copied, conflict = sync_to_dev(root, sha)
            if conflict is not None:
                _stderr("stop: %s; %d copied before it" % (conflict.line(), len(copied)))
                _stdout("state: %s" % S_CONFLICT)
                return 1
            _stdout("state: %s (%d copied)" % (CLEAN, len(copied)))
        else:
            sync_to_landing(root, sha, gates)
    except SyncRefusedError as exc:
        _stderr("refused: %s" % exc)
        return 1
    return 0

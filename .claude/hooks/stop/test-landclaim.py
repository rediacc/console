#!/usr/bin/env python3
"""Controls for the landed-claim guard (wl_landclaim; operator rulings ASKED:2026-12-08 R1-R4, worklist #634790e4).

    python3 .claude/hooks/stop/test-landclaim.py

Auto-discovered by TAILED in .claude/rediacc_hooks/tests/test_hooks_delegates.py.

THE INCIDENT. Six worklist items leased `worker:land:<lease>` were hand-ticked "landed <lease> as commit:<sha>" with shas from a text grep, while the leases still held 1, 13, 5 and 1 unlanded commits: the tick verb checked the evidence's shape only. Every control below plants a real console with a submodule, real lease trees under `.claude/worktrees/<id>`, real lease records and real picks, then drives the real `worklist.py` verbs in a child process (the store pinned by WORKLIST_STORE_DIR into the fixture, never the operator's) or the pure module over the same repository.

R1 records decide: a bound item closes only when the landing records show every commit of each bound lease landed, whatever the note says. R2 never-land needs `never-land:<lease>` and one of four admissions. R3 a gone lease needs a trace. R4 `--plan-tick` refuses a box IN-FLIGHT in an unlanded lease, and the stop audit names ticked items whose lease still holds unlanded commits.
"""

import concurrent.futures
import importlib.util
import json
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile
import threading

_REAL = pathlib.Path(__file__).resolve()
STOP = _REAL.parent
_CI = _REAL.parents[3] / ".ci" / "rediacc_ci"
ME = "cafe0000"
SID = ME + "-0000-4000-8000-000000000000"
FLOOR = 88


def _by_file(name):
    spec = importlib.util.spec_from_file_location(name, _CI / ("%s.py" % name))
    if spec is None or spec.loader is None:
        raise SystemExit("%s: .ci/rediacc_ci/%s.py is missing" % (__file__, name))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


controls = _by_file("controls")
T = controls.Controls("landclaim", floor=FLOOR, verbose=True)
_CHECK_LOCK = threading.Lock()


def check(*args, **kwargs):
    """`T.check`, one at a time: the cases run side by side and share the counter."""
    with _CHECK_LOCK:
        return T.check(*args, **kwargs)


_tmp_holder = tempfile.TemporaryDirectory(prefix="landclaim-")
TOP = pathlib.Path(_tmp_holder.name)
# Pinned before any wl_* module loads: several read a WORKLIST_* knob at import, and the in-process half must never resolve the operator's store.
(TOP / "store0").mkdir()
(TOP / "t0").mkdir()
os.environ.update(
    WORKLIST_STORE_DIR=str(TOP / "store0"),
    WORKLIST_SESSION_ID=SID,
    WORKLIST_READ_MEMO="off",
    TMPDIR=str(TOP / "t0"),
    CLAUDE_PROJECT_DIR=str(TOP),
)
_SYSPATH = importlib.util.spec_from_file_location(
    "syspath", _REAL.parents[2] / "rediacc_hooks" / "syspath.py"
)
if _SYSPATH is None or _SYSPATH.loader is None:
    raise SystemExit("%s: rediacc_hooks/syspath.py is missing" % __file__)
syspath = importlib.util.module_from_spec(_SYSPATH)
_SYSPATH.loader.exec_module(syspath)
syspath.on_sys_path(STOP)


def child_env(tmp, **extra):
    env = {
        k: v
        for k, v in os.environ.items()
        if not k.startswith(("CLAUDE_", "WORKLIST_", "GIT_")) and k != "TMPDIR"
    }
    env.update(
        TMPDIR=str(tmp / "t"),
        HOME=str(tmp / "home"),
        WORKLIST_SESSION_ID=SID,
        WORKLIST_READ_MEMO="off",
        PYTHONDONTWRITEBYTECODE="1",
        GIT_AUTHOR_NAME="t",
        GIT_AUTHOR_EMAIL="t@example.invalid",
        GIT_COMMITTER_NAME="t",
        GIT_COMMITTER_EMAIL="t@example.invalid",
    )
    env.update(extra)
    return env


SEED = r"""
import datetime, json, sys
sys.path.insert(0, sys.argv[1])
import wl_core as C
import wl_store as S
spec = json.loads(sys.argv[2])
wl = C.worklist_for(C.project_start())
me = spec["me"]
rid = S.add_item(wl, me, spec["text"])
until = (C.utcnow() + datetime.timedelta(minutes=60)).strftime("%Y-%m-%dT%H:%MZ")
for worker in spec.get("workers") or []:
    S.lease_item(wl, me, rid, until, worker, "")
if spec.get("release"):
    S.append_events(wl, [{"ev": "unlease", "id": rid, "at": C.stamp_now(), "by": me, "t": "released"}])
if spec.get("tick"):
    S.set_state(wl, me, rid, "x", spec["tick"])
print(rid)
"""


TEMPLATE_NAME = "_template"
_TEMPLATE: list = []
_TEMPLATE_LOCK = threading.Lock()


class Fx:
    """One planted console: a submodule `private/sm`, lease trees under `.claude/worktrees/<id>` with their records, and a store of its own."""

    def __init__(self, name):
        self.tmp = TOP / name
        self.tmp.mkdir()
        for sub in ("t", "home", "store"):
            (self.tmp / sub).mkdir()
        self.root = self.tmp / "console"
        self.origin = self.tmp / "sm-origin"
        self.records = self.root / ".git" / "rediacc-worktrees"
        self.env = child_env(
            self.tmp,
            CLAUDE_PROJECT_DIR=str(self.root),
            WORKLIST_STORE_DIR=str(self.tmp / "store"),
        )
        self._plant()

    def _plant(self):
        """A copy of the one console `_build` made: `git submodule add` for each case took most of the suite's computing time. The copies share the submodule's URL, which stays the template's origin: no case pushes or fetches through it."""
        if self.tmp.name == TEMPLATE_NAME:
            self._build()
            return
        with _TEMPLATE_LOCK:
            if not _TEMPLATE:
                _TEMPLATE.append(Fx(TEMPLATE_NAME))
        shutil.copytree(_TEMPLATE[0].origin, self.origin, symlinks=True)
        shutil.copytree(_TEMPLATE[0].root, self.root, symlinks=True)
        # A copied file has another inode, so the index takes the new stat data once.
        self.git(self.root, "update-index", "-q", "--refresh")

    def git(self, cwd, *args, ok=True):
        done = subprocess.run(
            [
                "git",
                "-c",
                "core.hooksPath=/dev/null",
                "-c",
                "commit.gpgsign=false",
                "-c",
                "protocol.file.allow=always",
                *map(str, args),
            ],
            cwd=cwd,
            env=self.env,
            capture_output=True,
            text=True,
            check=False,
        )
        if ok and done.returncode != 0:
            raise SystemExit("fixture: git %s: %s" % (" ".join(map(str, args)), done.stderr))
        return done.stdout.strip()

    def _build(self):
        self.origin.mkdir()
        self.git(self.origin, "init", "-q", "-b", "main")
        (self.origin / "s.txt").write_text("s0\n", encoding="utf-8")
        self.git(self.origin, "add", "-A")
        self.git(self.origin, "commit", "-q", "-m", "sub seed")
        self.root.mkdir()
        self.git(self.root, "init", "-q", "-b", "main")
        (self.root / ".gitignore").write_text(".claude/worktrees/\n", encoding="utf-8")
        (self.root / "README.md").write_text("console\n", encoding="utf-8")
        self.git(self.root, "add", "-A")
        self.git(self.root, "commit", "-q", "-m", "seed")
        self.git(self.root, "submodule", "add", "-q", str(self.origin), "private/sm")
        self.git(self.root, "commit", "-q", "-m", "add the submodule")
        self.records.mkdir(parents=True, exist_ok=True)

    def head(self, cwd=None):
        return self.git(cwd or self.root, "rev-parse", "HEAD")

    def lease(self, lid, sub=False):
        """A lease tree cut at HEAD with its record; `sub` also cuts the submodule's tree inside it."""
        path = self.root / ".claude" / "worktrees" / lid
        path.parent.mkdir(parents=True, exist_ok=True)
        self.git(self.root, "worktree", "add", "-q", "--detach", path, "HEAD")
        base = {".": self.head()}
        if sub:
            store = self.root / ".git" / "modules" / "private" / "sm"
            self.git(store, "worktree", "add", "-q", "--detach", path / "private" / "sm", "HEAD")
            base["private/sm"] = self.head(self.root / "private" / "sm")
        (self.records / ("%s.json" % lid)).write_text(
            json.dumps(
                {
                    "id": lid,
                    "path": str(path),
                    "base": base,
                    "owner": ME,
                    "cut_from": "main",
                    "agent": "",
                    "boxes": [],
                    "created_at": "2026-12-08T10:00:00Z",
                }
            ),
            encoding="utf-8",
        )
        return path

    def commit(self, tree, name, body, msg):
        (pathlib.Path(tree) / name).write_text(body, encoding="utf-8")
        self.git(tree, "add", "--", name)
        self.git(tree, "commit", "-q", "-m", msg)
        return self.head(tree)

    def pick(self, sha, lid=None, repo=".", branch=None):
        """`cherry-pick -x` into the main checkout (or its submodule), stamped `Lease: <lid>` the way the land run stamps every pick, when `lid` is given."""
        cwd = self.root if repo == "." else self.root / repo
        if branch:
            self.git(cwd, "checkout", "-q", "-B", branch)
        self.git(cwd, "cherry-pick", "-x", sha)
        if lid:
            self.git(cwd, "commit", "-q", "--amend", "--no-edit", "--trailer", "Lease: %s" % lid)
        got = self.head(cwd)
        if branch:
            self.git(cwd, "checkout", "-q", "main")
        return got

    def gitlink(self, lid):
        self.git(self.root, "add", "private/sm")
        message = (
            "chore(sm): land lease %s commits\n\n"
            "Submodule private/sm landed 0123456789ab from lease %s.\n" % (lid, lid)
        )
        self.git(self.root, "commit", "-q", "-m", message)
        return self.head()

    def ledger(self, *rows):
        with (self.records / "superseded.jsonl").open("a", encoding="utf-8") as fh:
            for row in rows:
                fh.write(json.dumps(row, sort_keys=True) + "\n")

    def collected(self, lid, old_path=False):
        """A collector row; the real path is directly under the git common dir (COLLECTED_LEDGER), the old one beside the lease records."""
        path = (
            self.records / "collected.jsonl"
            if old_path
            else self.root / ".git" / "rediacc-lease-collected.jsonl"
        )
        with path.open("a", encoding="utf-8") as fh:
            fh.write(
                json.dumps(
                    {
                        "id": lid,
                        "time": "2026-12-08T10:00:00Z",
                        "why": "gc collected it",
                        "landed": [],
                    }
                )
                + "\n"
            )

    def hold(self, lid, **fields):
        row = {"reason": "superseded copy", "session": ME, **fields}
        (self.records / ("%s.hold" % lid)).write_text(json.dumps(row), encoding="utf-8")

    def seed(self, text, workers=(), release=False, tick=""):
        done = subprocess.run(
            [
                sys.executable,
                "-c",
                SEED,
                str(STOP),
                json.dumps(
                    {
                        "me": ME,
                        "text": text + " (%s)" % ME,
                        "workers": list(workers),
                        "release": release,
                        "tick": tick,
                    }
                ),
            ],
            cwd=self.root,
            env=self.env,
            capture_output=True,
            text=True,
            check=False,
        )
        if done.returncode != 0 or not done.stdout.strip():
            raise SystemExit("fixture: seed failed: %s" % (done.stdout + done.stderr)[-600:])
        return done.stdout.strip().splitlines()[-1]

    def wl(self, *args):
        return subprocess.run(
            [sys.executable, str(STOP / "worklist.py"), *args],
            cwd=self.root,
            env=self.env,
            capture_output=True,
            text=True,
            check=False,
        )

    def tick(self, item, evidence):
        return self.wl("--tick", ME, item, evidence)


def ticked(done):
    return done.returncode == 0 and "ticked #" in done.stdout


def refused(done, *words):
    """The tick was refused and the refusal names every word."""
    text = done.stdout + done.stderr
    return done.returncode != 0 and "ticked #" not in done.stdout and all(w in text for w in words)


def tail(done):
    return (done.stdout + done.stderr)[-700:]


def lc():
    """The pure module, imported lazily so a missing module is one failed control per case, not a crash of the file."""
    try:
        import wl_landclaim

        return wl_landclaim
    except ImportError as exc:
        return exc


def landed_lease(fx, lid, name="a.txt"):
    """A lease with one commit, landed by a stamped pick. Returns (lease sha, landed sha)."""
    tree = fx.lease(lid)
    sha = fx.commit(tree, name, "%s\n" % lid, "feat: work of %s" % lid)
    return sha, fx.pick(sha, lid)


# ---------------------------------------------------------------- the incident replay (C, the claim check)


def case_incident_unrelated_sha():
    fx = Fx("incident-unrelated")
    landed_lease(fx, "cafe0000-1")
    unrelated = fx.commit(fx.root, "u.txt", "u\n", "fix: unrelated work")
    item = fx.seed("land cafe0000-1", workers=["land:cafe0000-1"])
    done = fx.tick(item, "landed cafe0000-1 as commit:%s rc=0" % unrelated[:10])
    check(
        "incident: an unrelated landed sha cited for a landed lease is refused",
        refused(done, "cafe0000-1", unrelated[:10]) or tail(done),
        True,
    )


def case_incident_other_lease_pick():
    fx = Fx("incident-other")
    landed_lease(fx, "cafe0000-1")
    other = fx.lease("cafe0000-2")
    osha = fx.commit(
        other,
        "o.txt",
        "o\n",
        "feat: follow-up of cafe0000-1\n\nContinues the work lease cafe0000-1 started.",
    )
    opick = fx.pick(osha, "cafe0000-2")
    item = fx.seed("land cafe0000-1", workers=["land:cafe0000-1"])
    done = fx.tick(item, "landed cafe0000-1 as commit:%s rc=0" % opick[:10])
    check(
        "incident: another lease's stamped pick that mentions this lease is refused",
        refused(done, "cafe0000-1", opick[:10]) or tail(done),
        True,
    )


def case_incident_unlanded():
    fx = Fx("incident-unlanded")
    tree = fx.lease("cafe0000-1")
    fx.commit(tree, "a.txt", "a\n", "feat: one")
    fx.commit(tree, "b.txt", "b\n", "feat: two")
    unrelated = fx.commit(fx.root, "u.txt", "u\n", "fix: unrelated work")
    item = fx.seed("land cafe0000-1", workers=["land:cafe0000-1"])
    done = fx.tick(item, "landed cafe0000-1 as commit:%s rc=0" % unrelated[:10])
    text = done.stdout + done.stderr
    check(
        "incident: a lease holding 2 unlanded commits refuses the tick, naming the count",
        refused(done, "cafe0000-1", "2 unlanded") or tail(done),
        True,
    )
    check("the refusal never reads `k of n`", " of 2" in text, False)
    check(
        "the refusal names the three exits",
        all(w in text for w in ("worktree land cafe0000-1", "--superseded-by", "never-land:"))
        or tail(done),
        True,
    )


# ---------------------------------------------------------------- R1: the bound leases, whatever the note says


def case_release_then_tick():
    fx = Fx("release")
    tree = fx.lease("cafe0000-1")
    fx.commit(tree, "a.txt", "a\n", "feat: one")
    head = fx.head()
    item = fx.seed("land cafe0000-1", workers=["land:cafe0000-1"], release=True)
    done = fx.tick(item, "work finished, see commit:%s rc=0" % head[:10])
    check(
        "R1: a released land: lease still binds the item (release-then-tick refused)",
        refused(done, "cafe0000-1", "1 unlanded") or tail(done),
        True,
    )


def case_relead_then_tick():
    fx = Fx("relead")
    tree = fx.lease("cafe0000-1")
    fx.commit(tree, "a.txt", "a\n", "feat: one")
    head = fx.head()
    item = fx.seed("land cafe0000-1", workers=["land:cafe0000-1", "lead"])
    done = fx.tick(item, "work finished, see commit:%s rc=0" % head[:10])
    check(
        "R1: re-leasing to the lead keeps the land: binding",
        refused(done, "cafe0000-1") or tail(done),
        True,
    )


def case_nocommit_research():
    fx = Fx("nocommit")
    tree = fx.lease("cafe0000-1")
    fx.commit(tree, "a.txt", "a\n", "feat: one")
    item = fx.seed("land cafe0000-1", workers=["land:cafe0000-1"])
    done = fx.tick(item, "looked into it, exit 0, nothing to land nocommit:research")
    check(
        "R1: nocommit:research on a bound item is refused",
        refused(done, "cafe0000-1", "1 unlanded") or tail(done),
        True,
    )


def case_unbound_untouched():
    fx = Fx("unbound")
    head = fx.head()
    item = fx.seed("ordinary work")
    done = fx.tick(item, "did the thing commit:%s rc=0" % head[:10])
    check(
        "an item bound to no lease and claiming none ticks as before",
        ticked(done) or tail(done),
        True,
    )


# ---------------------------------------------------------------- admitted picks


def case_real_pick_admitted():
    fx = Fx("real-pick")
    _sha, landed = landed_lease(fx, "cafe0000-1")
    item = fx.seed("land cafe0000-1", workers=["land:cafe0000-1"])
    done = fx.tick(item, "landed cafe0000-1 as commit:%s rc=0" % landed[:10])
    check("a real stamped pick of a landed lease is admitted", ticked(done) or tail(done), True)


def case_unstamped_x_pick_admitted():
    fx = Fx("x-pick")
    tree = fx.lease("cafe0000-1")
    sha = fx.commit(tree, "a.txt", "a\n", "feat: one")
    landed = fx.pick(sha)
    item = fx.seed("land cafe0000-1", workers=["land:cafe0000-1"])
    done = fx.tick(item, "landed cafe0000-1 as commit:%s rc=0" % landed[:10])
    check(
        "a pick whose -x line names the lease's own commit is admitted without a stamp",
        ticked(done) or tail(done),
        True,
    )


def case_submodule_only_pick():
    fx = Fx("sub-only")
    tree = fx.lease("cafe0000-1", sub=True)
    ssha = fx.commit(tree / "private" / "sm", "s1.txt", "s1\n", "feat(sm): sub work")
    fx.pick(ssha, "cafe0000-1", repo="private/sm")
    link = fx.gitlink("cafe0000-1")
    item = fx.seed("land cafe0000-1", workers=["land:cafe0000-1"])
    done = fx.tick(item, "landed cafe0000-1 as commit:%s rc=0" % link[:10])
    check(
        "a submodule-only lease landed is admitted with the gitlink commit's sha",
        ticked(done) or tail(done),
        True,
    )


def case_side_branch_only():
    fx = Fx("side-branch")
    tree = fx.lease("cafe0000-1")
    sha = fx.commit(tree, "a.txt", "a\n", "feat: one")
    fx.pick(sha, "cafe0000-1", branch="side")
    item = fx.seed("land cafe0000-1", workers=["land:cafe0000-1"])
    import wl_worktrees as W

    loose = W.unlanded_commits(fx.root, sha, "", fx.head(), fx.head())
    check(
        "control: the stop's own reading counts a side-branch -x line as landed",
        loose,
        [],
    )
    done = fx.tick(item, "landed on a branch, exit 0 nocommit:no-tracked-change")
    check(
        "a pick on a side branch only is not a landing (refused, 1 unlanded)",
        refused(done, "cafe0000-1", "1 unlanded") or tail(done),
        True,
    )


def case_pending_waiver():
    fx = Fx("pending")
    tree = fx.lease("cafe0000-1")
    sha = fx.commit(tree, "a.txt", "a\n", "feat: one")
    other = fx.lease("cafe0000-2")
    fx.commit(other, "a.txt", "a2\n", "feat: one, redone")
    fx.ledger({"sha": sha, "landed": "", "pending": "cafe0000-2", "lease": "cafe0000-1"})
    item = fx.seed("land cafe0000-1", workers=["land:cafe0000-1"])
    done = fx.tick(item, "waits on the other lease, exit 0 nocommit:no-tracked-change")
    check(
        "a pending waiver does not land a lease, and the refusal names the other lease",
        refused(done, "cafe0000-1", "1 unlanded", "cafe0000-2") or tail(done),
        True,
    )


def case_squash():
    fx = Fx("squash")
    tree = fx.lease("cafe0000-1")
    c1 = fx.commit(tree, "a.txt", "a\n", "feat: one")
    c2 = fx.commit(tree, "b.txt", "b\n", "feat: two")
    (fx.root / "a.txt").write_text("a\n", encoding="utf-8")
    (fx.root / "b.txt").write_text("b\n", encoding="utf-8")
    fx.git(fx.root, "add", "a.txt", "b.txt")
    fx.git(fx.root, "commit", "-q", "-m", "feat: one and two, squashed")
    squash = fx.head()
    item = fx.seed("land cafe0000-1", workers=["land:cafe0000-1"])
    done = fx.tick(item, "landed cafe0000-1 as commit:%s rc=0" % squash[:10])
    check(
        "a hand squash is refused until gc --superseded-by records it",
        refused(done, "cafe0000-1", "2 unlanded") or tail(done),
        True,
    )
    fx.ledger(
        {"sha": c1, "landed": squash, "lease": "cafe0000-1", "reason": "squashed"},
        {"sha": c2, "landed": squash, "lease": "cafe0000-1", "reason": "squashed"},
    )
    done = fx.tick(item, "landed cafe0000-1 as commit:%s rc=0" % squash[:10])
    check(
        "the recorded squash is admitted, its sha a ledger landed sha of the lease",
        ticked(done) or tail(done),
        True,
    )


# ---------------------------------------------------------------- R2: never-land


def _never_fx(name):
    fx = Fx(name)
    tree = fx.lease("cafe0000-1")
    sha = fx.commit(tree, "a.txt", "a\n", "feat: superseded work")
    return fx, sha


def case_never_land_by_landed():
    fx, _sha = _never_fx("never-landed-by")
    landed_lease(fx, "cafe0000-2", name="z.txt")
    fx.hold("cafe0000-1", never=True, by="cafe0000-2")
    item = fx.seed("land cafe0000-1", workers=["land:cafe0000-1"])
    done = fx.tick(item, "superseded, exit 0 never-land:cafe0000-1 nocommit:no-tracked-change")
    check(
        "R2: never-land with a never hold whose --by lease landed is admitted",
        ticked(done) or tail(done),
        True,
    )


def case_never_land_by_unlanded():
    fx, _sha = _never_fx("never-unlanded-by")
    other = fx.lease("cafe0000-2")
    fx.commit(other, "z.txt", "z\n", "feat: the redo")
    fx.hold("cafe0000-1", never=True, by="cafe0000-2")
    item = fx.seed("land cafe0000-1", workers=["land:cafe0000-1"])
    done = fx.tick(item, "superseded, exit 0 never-land:cafe0000-1 nocommit:no-tracked-change")
    check(
        "R2: never-land whose --by lease is itself unlanded is refused, naming it",
        refused(done, "cafe0000-1", "cafe0000-2") or tail(done),
        True,
    )


def case_never_land_by_commit():
    fx, _sha = _never_fx("never-by-commit")
    _lease_sha, landed = landed_lease(fx, "cafe0000-2", name="z.txt")
    fx.hold("cafe0000-1", never=True, by="commit:" + landed[:12])
    item = fx.seed("land cafe0000-1", workers=["land:cafe0000-1"])
    done = fx.tick(item, "superseded, exit 0 never-land:cafe0000-1 nocommit:no-tracked-change")
    check(
        "R2: a never hold whose --by commit:<sha> is a landed pick is admitted",
        ticked(done) or tail(done),
        True,
    )


def case_never_land_by_plain_commit():
    fx, _sha = _never_fx("never-by-plain-commit")
    plain = fx.commit(fx.root, "p.txt", "p\n", "fix: unrelated work")
    fx.hold("cafe0000-1", never=True, by="commit:" + plain[:12])
    item = fx.seed("land cafe0000-1", workers=["land:cafe0000-1"])
    done = fx.tick(item, "superseded, exit 0 never-land:cafe0000-1 nocommit:no-tracked-change")
    check(
        "R2: a never hold whose --by commit:<sha> carries no pick record is refused",
        refused(done, "cafe0000-1", "commit:") or tail(done),
        True,
    )


def case_never_land_bare():
    fx, _sha = _never_fx("never-bare")
    fx.hold("cafe0000-1", never=True)
    item = fx.seed("land cafe0000-1", workers=["land:cafe0000-1"])
    done = fx.tick(item, "superseded, exit 0 never-land:cafe0000-1 nocommit:no-tracked-change")
    check(
        "R2: a bare --never hold without --by does not admit",
        refused(done, "cafe0000-1", "--by") or tail(done),
        True,
    )


def case_never_land_bare_with_reason_and_retirement_evidence():
    fx, _sha = _never_fx("never-bare-retired")
    fx.hold("cafe0000-1", never=True)
    item = fx.seed("land cafe0000-1", workers=["land:cafe0000-1"])
    done = fx.tick(
        item, "superseded, held never, exit 0 never-land:cafe0000-1 nocommit:no-tracked-change"
    )
    check(
        "R2: a never hold with a written reason and no --by admits when the evidence names the retirement",
        ticked(done) or tail(done),
        True,
    )


def case_never_held_no_token_admitted():
    fx, _sha = _never_fx("never-held-no-token")
    fx.hold("cafe0000-1", never=True)
    item = fx.seed("land cafe0000-1", workers=["land:cafe0000-1"])
    done = fx.tick(
        item,
        "lease cafe0000-1 is held never (superseded design), exit 0 nocommit:no-tracked-change",
    )
    check(
        "#3090c862: a never-held lease's item closes on evidence naming the hold, without the token",
        ticked(done) or tail(done),
        True,
    )


def case_never_held_evidence_must_name_hold():
    fx, _sha = _never_fx("never-held-unnamed")
    fx.hold("cafe0000-1", never=True)
    item = fx.seed("land cafe0000-1", workers=["land:cafe0000-1"])
    done = fx.tick(item, "superseded, exit 0 nocommit:no-tracked-change")
    check(
        "#3090c862 control: evidence that does not name the hold still refuses",
        refused(done, "cafe0000-1", "1 unlanded") or tail(done),
        True,
    )


def case_never_held_unheld_plain_hold_refuses():
    fx, _sha = _never_fx("plain-hold-unnamed")
    fx.hold("cafe0000-1")
    item = fx.seed("land cafe0000-1", workers=["land:cafe0000-1"])
    done = fx.tick(item, "lease cafe0000-1 is held never, exit 0 nocommit:no-tracked-change")
    check(
        "#3090c862 control: a plain hold (no never flag) keeps refusing",
        refused(done, "cafe0000-1", "1 unlanded") or tail(done),
        True,
    )


def case_control_no_hold_still_refuses():
    fx, _sha = _never_fx("never-no-hold")
    item = fx.seed("land cafe0000-1", workers=["land:cafe0000-1"])
    done = fx.tick(
        item, "superseded, held never, exit 0 never-land:cafe0000-1 nocommit:no-tracked-change"
    )
    check(
        "R2 control: a lease with no hold refuses even with retirement evidence",
        refused(done, "cafe0000-1") or tail(done),
        True,
    )


def case_control_never_hold_without_reason_refuses():
    fx, _sha = _never_fx("never-no-reason")
    fx.hold("cafe0000-1", never=True, reason="")
    item = fx.seed("land cafe0000-1", workers=["land:cafe0000-1"])
    done = fx.tick(
        item, "superseded, never held, exit 0 never-land:cafe0000-1 nocommit:no-tracked-change"
    )
    check(
        "R2 control: a never hold with an empty reason refuses even with retirement evidence",
        refused(done, "cafe0000-1") or tail(done),
        True,
    )


def case_never_land_no_token():
    fx, _sha = _never_fx("never-token")
    landed_lease(fx, "cafe0000-2", name="z.txt")
    fx.hold("cafe0000-1", never=True, by="cafe0000-2")
    item = fx.seed("land cafe0000-1", workers=["land:cafe0000-1"])
    done = fx.tick(item, "superseded, exit 0 nocommit:no-tracked-change")
    check(
        "R2: a never hold without the never-land:<lease> token does not admit",
        refused(done, "cafe0000-1", "1 unlanded") or tail(done),
        True,
    )


def case_never_land_supersedes():
    fx, _sha = _never_fx("never-supersedes")
    (fx.root / "r.txt").write_text("redo\n", encoding="utf-8")
    fx.git(fx.root, "add", "r.txt")
    fx.git(fx.root, "commit", "-q", "-m", "feat: the redo\n\nSupersedes-Lease: cafe0000-1")
    item = fx.seed("land cafe0000-1", workers=["land:cafe0000-1"])
    done = fx.tick(item, "superseded, exit 0 never-land:cafe0000-1 nocommit:no-tracked-change")
    check(
        "R2: never-land with a landed Supersedes-Lease commit is admitted",
        ticked(done) or tail(done),
        True,
    )


def case_never_land_dropped():
    fx = Fx("never-dropped")
    tree = fx.lease("cafe0000-1")
    c1 = fx.commit(tree, "a.txt", "a\n", "feat: one")
    c2 = fx.commit(tree, "b.txt", "b\n", "feat: two")
    fx.ledger({"sha": c1, "landed": "", "dropped": True, "lease": "cafe0000-1", "reason": "drop"})
    item = fx.seed("land cafe0000-1", workers=["land:cafe0000-1"])
    ev = "dropped, exit 0 never-land:cafe0000-1 nocommit:no-tracked-change"
    done = fx.tick(item, ev)
    check(
        "R2: dropped rows covering only some commits do not admit",
        refused(done, "cafe0000-1") or tail(done),
        True,
    )
    fx.ledger({"sha": c2, "landed": "", "dropped": True, "lease": "cafe0000-1", "reason": "drop"})
    done = fx.tick(item, ev)
    check(
        "R2: dropped rows covering every commit admit never-land",
        ticked(done) or tail(done),
        True,
    )


def case_never_land_asked():
    fx, _sha = _never_fx("never-asked")
    mod = lc()
    check("wl_landclaim imports", not isinstance(mod, Exception) or str(mod), True)
    if isinstance(mod, Exception):
        return
    rec = {
        "id": "x",
        "state": " ",
        "lease_workers": ["land:cafe0000-1"],
        "worker": "land:cafe0000-1",
    }
    ev = "operator said drop it ASKED:2026-12-08T10:55Z never-land:cafe0000-1"
    check(
        "R2: never-land with a verified ASKED: is admitted",
        mod.tick_refusal(fx.root, rec, ev, asked=lambda _t: True),
        "",
    )
    got = mod.tick_refusal(fx.root, rec, ev, asked=lambda _t: False)
    check(
        "R2: an unverified ASKED: does not admit", "cafe0000-1" in got and "1 unlanded" in got, True
    )


# ---------------------------------------------------------------- R3: a gone lease


def case_gone_with_trailer():
    fx = Fx("gone-trailer")
    (fx.root / "g.txt").write_text("g\n", encoding="utf-8")
    fx.git(fx.root, "add", "g.txt")
    fx.git(fx.root, "commit", "-q", "-m", "feat: gone work\n\nLease: cafe0000-9")
    stamped = fx.head()
    item = fx.seed("land cafe0000-9", workers=["land:cafe0000-9"])
    done = fx.tick(item, "landed cafe0000-9 as commit:%s rc=0" % stamped[:10])
    check(
        "R3: a gone lease with a Lease: trailer commit on the tip is admitted",
        ticked(done) or tail(done),
        True,
    )


def case_gone_without_trace():
    fx = Fx("gone-none")
    head = fx.head()
    item = fx.seed("land cafe0000-9", workers=["land:cafe0000-9"])
    done = fx.tick(item, "it landed, see commit:%s rc=0" % head[:10])
    check(
        "R3: a gone lease with no trace is refused, naming ASKED: as the exit",
        refused(done, "cafe0000-9", "ASKED:") or tail(done),
        True,
    )
    fx.collected("cafe0000-9", old_path=True)
    done = fx.tick(item, "it landed, see commit:%s rc=0" % head[:10])
    check(
        "R3: a row at the old collected.jsonl path is not a trace",
        refused(done, "cafe0000-9", "ASKED:") or tail(done),
        True,
    )
    fx.collected("cafe0000-9")
    done = fx.tick(item, "it landed, see commit:%s rc=0" % head[:10])
    check("R3: a rediacc-lease-collected.jsonl row is a trace", ticked(done) or tail(done), True)


def case_gone_ledger_trace():
    fx = Fx("gone-ledger")
    head = fx.head()
    fx.ledger({"sha": "a" * 40, "landed": head, "lease": "cafe0000-9", "reason": "skipped"})
    item = fx.seed("land cafe0000-9", workers=["land:cafe0000-9"])
    done = fx.tick(item, "it landed, see commit:%s rc=0" % head[:10])
    check("R3: a ledger row naming the gone lease is a trace", ticked(done) or tail(done), True)


def case_unknown_refuses():
    fx = Fx("unknown")
    tree = fx.lease("cafe0000-1")
    fx.commit(tree, "a.txt", "a\n", "feat: one")
    (fx.records / "cafe0000-1.json").write_text("{not json", encoding="utf-8")
    head = fx.head()
    item = fx.seed("land cafe0000-1", workers=["land:cafe0000-1"])
    done = fx.tick(item, "landed, see commit:%s rc=0" % head[:10])
    check(
        "an unreadable lease is unknown and refuses, naming what failed",
        refused(done, "cafe0000-1", "could not be read") or tail(done),
        True,
    )


def case_raised_guard_fails_closed():
    """wl_cli._landclaim_refusal when the guard itself raises: every spelling of a `land:` binding that `bound_leases` reads refuses, naming the error, and an unbound tick that claims nothing is not the guard's to judge."""
    import wl_cli
    import wl_landclaim as LC

    def boom(*_a, **_k):
        raise RuntimeError("planted guard failure")

    saved = LC.tick_refusal
    LC.tick_refusal = boom
    try:
        for label, rec in (
            ("a land:<id> history entry", {"lease_workers": ["land:cafe0000-1"], "worker": ""}),
            (
                "a worker:land:<id> history entry",
                {"lease_workers": ["worker:land:cafe0000-1"], "worker": ""},
            ),
            ("a land:<id> current worker", {"lease_workers": [], "worker": "land:cafe0000-1"}),
            (
                "a worker:land:<id> current worker",
                {"lease_workers": [], "worker": "worker:land:cafe0000-1"},
            ),
        ):
            check(
                "raised guard: %s binds as bound_leases reads it" % label,
                LC.bound_leases(rec),
                ["cafe0000-1"],
            )
            got = wl_cli._landclaim_refusal(TOP, rec, "research only, rc=0", "", ME)
            check(
                "raised guard: %s refuses, naming the error" % label,
                "planted guard failure" in got and "not admitted" in got,
                True,
            )
        check(
            "raised guard: an unbound tick that claims no landing is not refused",
            wl_cli._landclaim_refusal(
                TOP, {"lease_workers": ["abc123"], "worker": "abc123"}, "done, rc=0", "", ME
            ),
            "",
        )
    finally:
        LC.tick_refusal = saved


# ---------------------------------------------------------------- --lease worker:land:<id>


def case_unreadable_submodules_named():
    """A `.gitmodules` that cannot be read is named as the reader's doubt, and a gone lease with no trace reports it as the probe that failed, never as a silent console-only search."""
    fx = Fx("gitmodules")
    mod = lc()
    if isinstance(mod, Exception):
        check("wl_landclaim imports (gitmodules)", str(mod), True)
        return
    check("submodules: a readable .gitmodules leaves no doubt", mod.Reader(fx.root).doubt, "")
    gm = fx.root / ".gitmodules"
    gm.unlink()
    gm.mkdir()
    r = mod.Reader(fx.root)
    check(
        "submodules: an unreadable .gitmodules is the reader's doubt",
        ".gitmodules" in getattr(r, "doubt", ""),
        True,
    )
    desc, why = r.trace("cafe0000-9")
    check(
        "submodules: a gone lease's trace names the unread submodule list",
        (desc, ".gitmodules" in why),
        ("", True),
    )
    gm.rmdir()
    check(
        "submodules: no .gitmodules at all is no submodule and no doubt",
        mod.Reader(fx.root).doubt,
        "",
    )


def case_lease_validation():
    fx = Fx("lease-verb")
    item = fx.seed("land something")
    done = fx.wl("--lease", ME, item, "+30", "worker:land:cafe0000-77")
    check(
        "--lease worker:land: to an unknown lease is refused",
        (done.returncode != 0 and "cafe0000-77" in done.stdout + done.stderr) or tail(done),
        True,
    )
    fx.lease("cafe0000-5")
    item = fx.seed("land something else")
    done = fx.wl("--lease", ME, item, "+30", "worker:land:cafe0000-5")
    check(
        "--lease worker:land: to a lease with no unlanded commit is refused",
        (done.returncode != 0 and "no unlanded commit" in done.stdout + done.stderr) or tail(done),
        True,
    )
    tree = fx.lease("cafe0000-6")
    fx.commit(tree, "a.txt", "a\n", "feat: one")
    item = fx.seed("land a third thing")
    done = fx.wl("--lease", ME, item, "+30", "worker:land:cafe0000-6")
    check(
        "--lease worker:land: to a lease holding an unlanded commit is leased",
        (done.returncode == 0 and "leased #" in done.stdout) or tail(done),
        True,
    )


# ---------------------------------------------------------------- R4: --plan-tick and the stop audit

PLAN = """# PLAN-lc

Status: executing

- [ ] [writer] build the landed claim guard
"""


def _plan_fx(name):
    fx = Fx(name)
    plans = fx.root / "agent" / "plans"
    plans.mkdir(parents=True)
    (plans / "PLAN-lc.md").write_text(PLAN, encoding="utf-8")
    fx.git(fx.root, "add", "agent/plans/PLAN-lc.md")
    fx.git(fx.root, "commit", "-q", "-m", "docs: the plan")
    import wl_planrec as R

    sig = R.open_boxes(PLAN)[0][3]
    tree = fx.lease("cafe0000-1")
    fx.commit(
        tree,
        "a.txt",
        "a\n",
        "feat: the guard\n\nPlan-Box: PLAN-lc.md#%s clauses=all" % sig,
    )
    return fx, sig


def _plantick(fx, sig):
    import wl_planrec as R

    try:
        R.plan_tick(
            fx.root,
            "agent/plans/PLAN-lc.md",
            sig,
            "built in lease cafe0000-1, exit 0, see README.md:1",
            ME,
        )
    except R.RecordError as exc:
        return str(exc)
    return ""


def case_plantick_inflight():
    fx, sig = _plan_fx("plantick")
    os.environ["TMPDIR"] = str(fx.tmp / "t")
    got = _plantick(fx, sig)
    check(
        "R4: --plan-tick refuses a box IN-FLIGHT in an unlanded lease",
        ("IN-FLIGHT" in got and "cafe0000-1" in got) or got[-400:],
        True,
    )
    fx.hold("cafe0000-1", never=True, by="cafe0000-2", reason="do not land: redone elsewhere")
    got = _plantick(fx, sig)
    check(
        "R4: a never-land hold whose superseder never landed still refuses (review 9731130d.1)",
        ("IN-FLIGHT" in got and "cafe0000-2" in got) or got[-400:],
        True,
    )
    landed_lease(fx, "cafe0000-2", name="superseder.txt")
    got = _plantick(fx, sig)
    check(
        "R4: a box IN-FLIGHT in a never-land lease whose superseder landed is not refused",
        "IN-FLIGHT" in got,
        False,
    )


def case_plantick_rows():
    mod = lc()
    if isinstance(mod, Exception):
        check("wl_landclaim imports (plan-tick rows)", str(mod), True)
        return
    rel = "agent/plans/PLAN-lc.md"
    row = {
        "state": "IN-FLIGHT",
        "plan": rel,
        "sig": "abcd1234",
        "lease": "x-1",
        "commits": 2,
        "hold": None,
    }
    rows = {(rel, "abcd1234"): row}
    check(
        "R4 rows: IN-FLIGHT with 2 unlanded refuses",
        "2 unlanded" in mod.plantick_refusal("/nonexistent", rel, "abcd1234", rows=rows, holds={}),
        True,
    )
    check(
        "R4 rows: another box is untouched",
        mod.plantick_refusal("/nonexistent", rel, "ffff0000", rows=rows, holds={}),
        "",
    )
    zero = {(rel, "abcd1234"): dict(row, commits=0)}
    check(
        "R4 rows: a lease with no unlanded commit (a landed lease awaiting its ticks) is untouched",
        mod.plantick_refusal("/nonexistent", rel, "abcd1234", rows=zero, holds={}),
        "",
    )
    awaiting = {(rel, "abcd1234"): dict(row, state="LANDED-AWAITING-TICK")}
    check(
        "R4 rows: LANDED-AWAITING-TICK is untouched",
        mod.plantick_refusal("/nonexistent", rel, "abcd1234", rows=awaiting, holds={}),
        "",
    )

    class _Sup:
        """A reader stub: lease x-2 landed, x-3 holds unlanded commits."""

        def superseder_problem(self, by):
            return (
                ""
                if by in ("x-2", "ASKED:2026-12-08T10:51Z")
                else "%s holds 1 unlanded commit(s)" % by
            )

    never = {"x-1": {"never": True, "by": "x-2", "reason": "do not land: redone"}}
    check(
        "R4 rows: a never hold naming a landed superseder admits",
        mod.plantick_refusal(
            "/nonexistent", rel, "abcd1234", rows=rows, holds=never, reader=_Sup()
        ),
        "",
    )
    check(
        "R4 rows: a never hold naming an unlanded superseder admits nothing (R2, review 9731130d.1)",
        "x-3 holds 1 unlanded"
        in mod.plantick_refusal(
            "/nonexistent",
            rel,
            "abcd1234",
            rows=rows,
            holds={"x-1": dict(never["x-1"], by="x-3")},
            reader=_Sup(),
        ),
        True,
    )

    class _Unlanded:
        """Every lease fails R1."""

        def passes_r1(self, lease_id):
            return False, "%s unlanded" % lease_id

    check(
        "R4 rows: superseder_problem reads an ASKED: ruling as admitted and a lease by R1",
        (
            mod.Reader.superseder_problem(_Unlanded(), "ASKED:2026-12-08T10:51Z"),
            mod.Reader.superseder_problem(_Unlanded(), "x-3"),
        ),
        ("", "x-3 unlanded"),
    )
    check(
        "R4 rows: a bare never hold with no superseder admits nothing (R2)",
        "IN-FLIGHT"
        in mod.plantick_refusal(
            "/nonexistent",
            rel,
            "abcd1234",
            rows=rows,
            holds={"x-1": {"never": True, "by": "", "reason": "do not land: redone"}},
        ),
        True,
    )
    held = {(rel, "abcd1234"): dict(row, hold={"item": "", "reason": "Do not land: redone"})}
    check(
        "R4 rows: a `do not land` reason on the box's hold row alone admits nothing",
        "IN-FLIGHT" in mod.plantick_refusal("/nonexistent", rel, "abcd1234", rows=held, holds={}),
        True,
    )
    check(
        "R4 rows: a `do not land` reason on a hold with no never flag admits nothing",
        "IN-FLIGHT"
        in mod.plantick_refusal(
            "/nonexistent",
            rel,
            "abcd1234",
            rows=rows,
            holds={"x-1": {"never": False, "by": "", "reason": "do not land: redone"}},
        ),
        True,
    )


def case_audit():
    fx = Fx("audit")
    mod = lc()
    if isinstance(mod, Exception):
        check("wl_landclaim imports (audit)", str(mod), True)
        return
    tree = fx.lease("cafe0000-1")
    fx.commit(tree, "a.txt", "a\n", "feat: one")
    landed_lease(fx, "cafe0000-2", name="z.txt")
    bad = {
        "id": "aa11",
        "state": "x",
        "owner": ME,
        "text": "land (cafe0000)",
        "lease_workers": ["land:cafe0000-1"],
        "worker": "",
    }
    good = {
        "id": "bb22",
        "state": "x",
        "owner": ME,
        "text": "land (cafe0000)",
        "lease_workers": ["land:cafe0000-2"],
        "worker": "",
    }
    gone = {
        "id": "cc33",
        "state": "x",
        "owner": ME,
        "text": "land (cafe0000)",
        "lease_workers": ["land:cafe0000-9"],
        "worker": "",
    }
    rows = mod.audit(fx.root, [bad, good, gone], SID)
    check(
        "audit: a ticked item whose bound lease holds unlanded commits is listed, once",
        [(r["item"], r["lease"], r["n"]) for r in rows],
        [("aa11", "cafe0000-1", 1)],
    )
    text = mod.audit_text(rows, ME)
    check(
        "audit: the text gives the --add and the worker:land: lease",
        ("--add %s" % ME in text and "worker:land:cafe0000-1" in text) or text,
        True,
    )
    reopened = {
        "id": "dd44",
        "state": " ",
        "owner": ME,
        "text": "land again (cafe0000)",
        "lease_workers": ["land:cafe0000-1"],
        "worker": "land:cafe0000-1",
    }
    check(
        "audit: an open item bound to the same lease stands the row down",
        mod.audit(fx.root, [bad, reopened], SID),
        [],
    )
    longer = dict(reopened, text="land cafe0000-10 again (cafe0000)", lease_workers=[], worker="")
    check(
        "audit: an open item naming a longer lease id does not stand down the shorter one",
        [(r["item"], r["lease"]) for r in mod.audit(fx.root, [bad, longer], SID)],
        [("aa11", "cafe0000-1")],
    )
    named = dict(longer, text="land cafe0000-1. again (cafe0000)")
    check(
        "audit: an open item naming the lease id itself stands the row down",
        mod.audit(fx.root, [bad, named], SID),
        [],
    )
    ftree = fx.lease("agent-a1b2c3d4")
    fx.commit(ftree, "f.txt", "f\n", "fix: follow-up")
    done = dict(bad, id="ee55", lease_workers=["land:agent-a1b2c3d4"])
    writer = dict(reopened, id="ff66", text="review fixes", lease_workers=[], worker="a1b2c3d4")
    check(
        "audit: an open item leased to the writer working in that agent lease stands the row down",
        mod.audit(fx.root, [done, writer], SID),
        [],
    )
    check(
        "audit: another session's open item leased to that writer does not stand the row down",
        [
            (r["item"], r["lease"])
            for r in mod.audit(fx.root, [done, dict(writer, owner="babe0000")], SID)
        ],
        [("ee55", "agent-a1b2c3d4")],
    )
    check(
        "audit: without that writer item the follow-up commit still lists the ticked item",
        [(r["item"], r["lease"]) for r in mod.audit(fx.root, [done], SID)],
        [("ee55", "agent-a1b2c3d4")],
    )
    peer = dict(bad, owner="babe0000")
    check(
        "audit: another session's ticked item is not this session's to reopen",
        mod.audit(fx.root, [peer], SID),
        [],
    )


def case_audit_never():
    """A lease held never-land is not a ticked-unlanded misfire; a hold without a landed superseder still is (item fbb7c7af)."""
    fx = Fx("audit-never")
    mod = lc()
    if isinstance(mod, Exception):
        check("wl_landclaim imports (audit never)", str(mod), True)
        return
    for lid in ("cafe0000-1", "cafe0000-3", "cafe0000-4"):
        fx.commit(fx.lease(lid), "a.txt", "a\n", "feat: superseded work")
    landed_lease(fx, "cafe0000-2", name="z.txt")
    other = fx.lease("cafe0000-5")
    fx.commit(other, "y.txt", "y\n", "feat: the redo")

    def bound(item, lid, text="land (cafe0000)"):
        return {
            "id": item,
            "state": "x",
            "owner": ME,
            "text": text,
            "lease_workers": ["land:%s" % lid],
            "worker": "",
        }

    def listed(rows):
        return [r["item"] for r in rows]

    fx.hold("cafe0000-1", never=True, by="cafe0000-2")
    check(
        "audit never: a never hold naming a landed superseder is not reported",
        listed(mod.audit(fx.root, [bound("aa11", "cafe0000-1")], SID)),
        [],
    )
    check(
        "audit never: the tick's never-land token beside that hold is not reported",
        listed(
            mod.audit(fx.root, [bound("aa12", "cafe0000-1", "done never-land:cafe0000-1")], SID)
        ),
        [],
    )
    check(
        "audit never: a lease with no hold is still reported",
        listed(mod.audit(fx.root, [bound("aa33", "cafe0000-3")], SID)),
        ["aa33"],
    )
    fx.hold("cafe0000-4", never=True, by="cafe0000-5")
    check(
        "audit never: a never hold naming an unlanded superseder is still reported",
        listed(mod.audit(fx.root, [bound("aa44", "cafe0000-4")], SID)),
        ["aa44"],
    )
    check(
        "audit never: a bare never hold with no superseder is still reported",
        (
            fx.hold("cafe0000-3", never=True),
            listed(mod.audit(fx.root, [bound("aa33", "cafe0000-3")], SID)),
        )[1],
        ["aa33"],
    )


def case_audit_wired():
    """The audit is called from the stop path that follows leases, under the `worktree-unlanded` key."""
    text = (STOP / "wl_checks.py").read_text(encoding="utf-8")
    seg = text.split("def _stop_roster(ns):", 1)[-1].split("\ndef ", 1)[0]
    check(
        "audit: wl_checks' roster segment calls wl_landclaim.audit beside worktree_check",
        "wl_landclaim" in seg and "audit(" in seg and '"worktree-unlanded"' in seg,
        True,
    )


def case_text_match_commit_keeps_item_open():
    """A commit whose message names the item id and its lease, but whose diff touches only b.txt, never closes an item whose subject is a.txt while the lease holds an unlanded commit (reggate:185b8bf9, items closed in error on a commit-message text match)."""
    fx = Fx("text-match")
    tree = fx.lease("cafe0000-1")
    fx.commit(tree, "a.txt", "a\n", "feat: a.txt of cafe0000-1")
    item = fx.seed("rework a.txt of cafe0000-1", workers=["land:cafe0000-1"])
    named = fx.commit(
        fx.root,
        "b.txt",
        "b\n",
        "fix: b.txt\n\nCloses #%s, the a.txt rework of lease cafe0000-1." % item,
    )
    done = fx.tick(item, "fixed in commit:%s rc=0" % named[:10])
    check(
        "text match: a commit naming the item and its lease, touching only b.txt, is refused",
        refused(done, "cafe0000-1", "1 unlanded") or tail(done),
        True,
    )
    listed = fx.wl("--list", "--open", ME)
    check("text match: the item is still open", item in listed.stdout, True)


def case_text_match_twin_touching_subject_closes():
    """The passing twin: the lease's own stamped pick, whose diff touches a.txt, closes the same kind of item."""
    fx = Fx("text-match-twin")
    _sha, landed = landed_lease(fx, "cafe0000-1", name="a.txt")
    item = fx.seed("rework a.txt of cafe0000-1", workers=["land:cafe0000-1"])
    done = fx.tick(item, "landed cafe0000-1 as commit:%s rc=0" % landed[:10])
    check(
        "text match twin: the pick touching a.txt closes the item", ticked(done) or tail(done), True
    )


CASES = [
    case_text_match_commit_keeps_item_open,
    case_text_match_twin_touching_subject_closes,
    case_incident_unrelated_sha,
    case_incident_other_lease_pick,
    case_incident_unlanded,
    case_release_then_tick,
    case_relead_then_tick,
    case_nocommit_research,
    case_unbound_untouched,
    case_real_pick_admitted,
    case_unstamped_x_pick_admitted,
    case_submodule_only_pick,
    case_side_branch_only,
    case_pending_waiver,
    case_squash,
    case_never_land_by_landed,
    case_never_land_by_unlanded,
    case_never_land_by_commit,
    case_never_land_by_plain_commit,
    case_never_land_bare,
    case_never_land_bare_with_reason_and_retirement_evidence,
    case_never_held_no_token_admitted,
    case_never_held_evidence_must_name_hold,
    case_never_held_unheld_plain_hold_refuses,
    case_control_no_hold_still_refuses,
    case_control_never_hold_without_reason_refuses,
    case_never_land_no_token,
    case_never_land_supersedes,
    case_never_land_dropped,
    case_never_land_asked,
    case_gone_with_trailer,
    case_gone_without_trace,
    case_gone_ledger_trace,
    case_unknown_refuses,
    case_raised_guard_fails_closed,
    case_unreadable_submodules_named,
    case_lease_validation,
    case_plantick_inflight,
    case_plantick_rows,
    case_audit,
    case_audit_never,
    case_audit_wired,
]


IN_PROCESS = (
    case_plantick_inflight,
    case_plantick_rows,
    case_audit,
    case_audit_never,
    case_audit_wired,
)


def run_case(case):
    try:
        case()
    except SystemExit as exc:
        check("%s fixture" % case.__name__, str(exc)[-500:], "no fixture failure")
    except Exception as exc:
        check("%s raised" % case.__name__, "%s: %s" % (type(exc).__name__, exc), "no exception")


def main():
    only = sys.argv[1:]
    chosen = [case for case in CASES if not only or case.__name__ in only]
    # Each case plants repositories of its own and spends its time in git, so they run side by side. The ones that set this process's environment or read its modules follow one by one.
    split = next((i for i, case in enumerate(chosen) if case in IN_PROCESS), len(chosen))
    with concurrent.futures.ThreadPoolExecutor(
        max_workers=max(2, (os.cpu_count() or 2) // 4)
    ) as pool:
        list(pool.map(run_case, chosen[:split]))
    for case in chosen[split:]:
        run_case(case)
    # The floor binds the whole file and is the exact count it runs, so a control that stops running fails the run instead of hiding under a lower floor; a named run checks only what it ran.
    if only:
        T.floor = 0
    else:
        check("the floor is the exact count of controls this file runs", T.count, FLOOR)
    code = 0 if T.report() else 1
    shutil.rmtree(TOP, ignore_errors=True)
    sys.exit(code)


if __name__ == "__main__":
    main()

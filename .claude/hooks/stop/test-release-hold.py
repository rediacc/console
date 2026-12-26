#!/usr/bin/env python3
"""release_local_running: a live release:local of THIS checkout holds the unlanded-lease block; another checkout's, an absent one or an unreadable /proc do not.

pinned_vm_check_cases (agent/plans/PLAN-push-decoupling.md R7): a real child process named as a vm:check run holds a real fleet lock file; a payload naming a pinned commit keeps a landing order, one with no pin (or an unreadable pin) rewrites it as before.

The wl_checks reads beside them each have a case here too: the staged-index and dirty-overlap holds of `worktree_check`, `armed_blocks_now` with no effort level, `note_read_failure`'s head-and-tail cut and the stuck-shell advisory binding."""

import importlib
import os
import sys
import tempfile
import time
from typing import Any, cast

wl_checks = importlib.import_module("wl_checks")

FAILURES: list[str] = []


def check(label, got, want):
    if got != want:
        FAILURES.append("%s: got %r, want %r" % (label, got, want))


# The boot time every fake /proc reports: a day ago, so a process's age is planted through its start ticks.
FAKE_UPTIME_S = 86400


def fake_proc(base, pid, argv, cwd, exe="/usr/bin/python3", age_min=1):
    """One process under the fake /proc `base`: its argv, cwd and exe links, and a `stat` whose start ticks put its start `age_min` minutes ago against the `btime` of `<base>/stat` (written once per base). `wl_review.land_tool_live` reads all four."""
    tick = os.sysconf("SC_CLK_TCK")
    os.makedirs(base, exist_ok=True)
    boot = os.path.join(base, "stat")
    if not os.path.exists(boot):
        with open(boot, "w", encoding="utf-8") as f:
            f.write("cpu 0 0 0 0\nbtime %d\n" % (int(time.time()) - FAKE_UPTIME_S))
    d = os.path.join(base, str(pid))
    os.makedirs(d)
    with open(os.path.join(d, "cmdline"), "wb") as f:
        f.write(b"\0".join(a.encode() for a in argv) + b"\0")
    os.symlink(cwd, os.path.join(d, "cwd"))
    os.symlink(exe, os.path.join(d, "exe"))
    start = int((FAKE_UPTIME_S - age_min * 60) * tick)
    with open(os.path.join(d, "stat"), "w", encoding="utf-8") as f:
        f.write("%d (python3) S %s %d 0 0\n" % (pid, " ".join(["0"] * 18), start))


def stub(value):
    """A callable that ignores its arguments and answers `value`."""

    def answer(*_args, **_kwargs):
        return value

    return answer


def worktree_check_cases():
    """Review 90118fb6.2: `worktree_check` routes an unlanded lease to the note of the first hold that applies (vm:check, release:local, then the unpushed green receipt) and blocks only when none does."""
    import types
    from unittest import mock

    import wl_boxaudit
    import wl_worktrees
    import worklist_messages as M

    got = {"unlanded": [{"id": "lease1"}], "cache": {}}

    def drive(vm, rel, rcpt, staged=(), overlap=(), land=False, cwd=None):
        notes, blocks = [], []
        # land=None leaves the real land_running in place (the lock-file cases).
        land_patch = wl_checks.land_running if land is None else stub(land)

        def queue(_wl, _sid, _state, _key, text, _prio, **_kw):
            notes.append(text)

        def block(key, *_args, **_kw):
            blocks.append(key)

        with (
            mock.patch.object(wl_worktrees, "survey", stub(got)),
            # d00852026b made worktree_check read the box bindings: unstubbed it reads the real repo (minutes) and leaves <TMPDIR>/claude-worklist behind.
            mock.patch.object(wl_boxaudit, "bindings", stub({})),
            mock.patch.object(wl_worktrees, "report_lines", stub("")),
            mock.patch.object(wl_worktrees, "unlanded_lines", stub("lease1")),
            mock.patch.object(wl_checks, "vm_check_running", stub(vm)),
            mock.patch.object(wl_checks, "land_running", land_patch),
            mock.patch.object(wl_checks, "drill_running", stub(False)),
            mock.patch.object(wl_checks, "release_local_running", stub(rel)),
            mock.patch.object(wl_checks, "green_receipt_on_unpushed_head", stub(rcpt)),
            mock.patch.object(wl_checks, "staged_index_paths", stub(list(staged))),
            mock.patch.object(wl_checks, "dirty_overlap", stub(list(overlap))),
            mock.patch.object(wl_checks, "outq_add", queue),
        ):
            wl_checks.worktree_check(
                None,
                "s",
                {},
                types.SimpleNamespace(items={}),
                None,
                {"cwd": cwd or os.getcwd()},
                block,
            )
        return notes, blocks

    notes, blocks = drive(False, True, False)
    check("a running release:local reports the lease and blocks nothing", blocks, [])
    check("...with the release note", notes, [M.N_WORKTREE_RELEASE % "lease1"])
    notes, blocks = drive(False, True, True)
    check("release:local outranks the unpushed receipt", notes, [M.N_WORKTREE_RELEASE % "lease1"])
    check("...and still blocks nothing", blocks, [])
    notes, blocks = drive(False, False, True)
    check(
        "control: the receipt hold applies once release:local is gone",
        notes,
        [M.N_WORKTREE_RECEIPT % "lease1"],
    )
    check("...and still blocks nothing", blocks, [])
    notes, blocks = drive(True, True, True)
    check(
        "vm:check outranks release:local and the receipt",
        notes,
        [M.N_WORKTREE_VMCHECK % "lease1"],
    )
    check("...and blocks nothing", blocks, [])
    # Worklist #4dba6a8d: a running `worktree land` of this checkout is the landing the block would order, so it reports instead; vm:check still outranks it, and it outranks release:local.
    notes, blocks = drive(False, True, True, land=True)
    check("a running landing reports the lease and blocks nothing", blocks, [])
    check("...with the landing note", notes, [M.N_WORKTREE_LANDING % "lease1"])
    notes, blocks = drive(True, False, False, land=True)
    check("vm:check outranks the running landing", notes, [M.N_WORKTREE_VMCHECK % "lease1"])
    notes, blocks = drive(False, False, False)
    check("control: with no hold the unlanded lease blocks", blocks, ["worktree-unlanded"])
    check("...and queues no hold note", notes, [])
    # Reviews d899ef8f.1 and 06522bc4.2: a staged index, and unstaged edits a pick would overwrite, each hold the lease with the staged note; the receipt hold ranks after them and vm:check before.
    staged_note = M.N_WORKTREE_STAGED % (1, "a.txt", "lease1")
    notes, blocks = drive(False, False, False, staged=["a.txt"])
    check("a staged index reports the lease and blocks nothing", blocks, [])
    check("...with the staged note", notes, [staged_note])
    notes, blocks = drive(False, False, False, overlap=["a.txt"])
    check("an unstaged edit a pick would overwrite reports the lease", blocks, [])
    check("...with the staged note too", notes, [staged_note])
    notes, blocks = drive(False, False, True, staged=["a.txt"])
    check("the staged hold outranks the unpushed receipt", notes, [staged_note])
    notes, blocks = drive(True, False, False, staged=["a.txt"])
    check("vm:check outranks the staged hold", notes, [M.N_WORKTREE_VMCHECK % "lease1"])
    land_lock_cases(drive)


def land_tool(tmp, cwd):
    """A live process that is the landing tool to every reader (`<python> -m rediacc_ci worktree land lease-x --all`, its cwd `cwd`): a throwaway `rediacc_ci` package whose `__main__` only sleeps, so nothing lands. Returned once its argv reads as the tool."""
    import subprocess

    pkg = os.path.join(tmp, "fake-land-tool", "rediacc_ci")
    os.makedirs(pkg, exist_ok=True)
    with open(os.path.join(pkg, "__init__.py"), "w", encoding="utf-8") as f:
        f.write("")
    with open(os.path.join(pkg, "__main__.py"), "w", encoding="utf-8") as f:
        f.write("import time\ntime.sleep(60)\n")
    child = subprocess.Popen(
        [sys.executable, "-m", "rediacc_ci", "worktree", "land", "lease-x", "--all"],
        cwd=cwd,
        env=dict(os.environ, PYTHONPATH=os.path.dirname(pkg)),
    )
    deadline = time.monotonic() + 10
    while time.monotonic() < deadline:
        try:
            with open("/proc/%d/cmdline" % child.pid, "rb") as fh:
                if fh.read().split(b"\0")[1:3] == [b"-m", b"rediacc_ci"]:
                    return child
        except (OSError, IndexError):
            pass
        time.sleep(0.02)
    child.kill()
    child.wait()
    raise AssertionError("the land-tool fixture never exec'd")


def land_lock_cases(drive):
    """The land lock file of the checkout (a REAL one in a temp git dir, `land_running` unmocked): a lock naming the running landing tool of this checkout keeps the unlanded-lease check silent; a spoof holder, an unusable lock, a dead pid and no lock block (#5de20999: the lock was read by `land_preflight.land_holder_alive`, which counted any argv carrying `worktree` and `land`, and an unusable lock was held)."""
    import subprocess
    from unittest import mock

    import worklist_messages as M

    with tempfile.TemporaryDirectory() as tmp:
        repo = os.path.join(tmp, "repo")
        os.makedirs(repo)
        subprocess.run(["git", "init", "-q", repo], check=True)
        with mock.patch.dict(os.environ, {"CLAUDE_PROJECT_DIR": repo}):
            lock = os.path.join(repo, ".git", "rediacc-land.lock")

            def under(pid_argv_cwd, label, want_blocks):
                """Run `worktree_check` with the lock naming a live child (`argv`, started in `cwd`), or the literal lock text when `argv` is a string."""
                argv, cwd = pid_argv_cwd
                if isinstance(argv, str):
                    with open(lock, "w", encoding="utf-8") as f:
                        f.write(argv)
                    notes, blocks = drive(False, False, False, land=None, cwd=repo)
                else:
                    child = argv(cwd) if callable(argv) else subprocess.Popen(argv, cwd=cwd)
                    try:
                        with open(lock, "w", encoding="utf-8") as f:
                            f.write("%d lease-x\n" % child.pid)
                        notes, blocks = drive(False, False, False, land=None, cwd=repo)
                    finally:
                        child.kill()
                        child.wait()
                check(label, blocks, want_blocks)
                return notes

            notes = under(
                (lambda cwd: land_tool(tmp, cwd), repo),
                "a lock naming the landing tool of this checkout keeps the check silent",
                [],
            )
            check("...and reports the landing note", notes, [M.N_WORKTREE_LANDING % "lease1"])
            under(
                ((lambda cwd: land_tool(tmp, cwd)), tmp),
                "a lock naming the landing tool of another checkout blocks",
                ["worktree-unlanded"],
            )
            spoof = [sys.executable, "-c", "import time; time.sleep(60)", "worktree", "land"]
            under(
                (spoof, repo),
                "spoof: a lock naming a pid that only carries the words blocks",
                ["worktree-unlanded"],
            )
            other = [sys.executable, "-c", "import time; time.sleep(60)"]
            under(
                (other, repo),
                "a lock naming a live pid that is no land blocks",
                ["worktree-unlanded"],
            )
            for text, what in (("", "empty"), ("garbage\n", "non-numeric"), ("0 x\n", "pid 0")):
                under(
                    (text, repo),
                    "an unusable lock (%s) relaxes nothing and blocks" % what,
                    ["worktree-unlanded"],
                )
            dead = subprocess.Popen(["true"])
            dead.wait()
            under(
                ("%d lease-x\n" % dead.pid, repo),
                "a lock naming a dead pid blocks",
                ["worktree-unlanded"],
            )
            os.unlink(lock)
            notes, blocks = drive(False, False, False, land=None, cwd=repo)
            check("no lock and no land process blocks", blocks, ["worktree-unlanded"])


# The child holds the lock the way vm_check.Lock.acquire does: an exclusive flock, then the payload written at offset 0. It prints "held" once the payload is on disk and sleeps until killed. Its file name ends in drills/vm_check.py, so wl_checks.argv_runs reads it as a vm:check run.
HOLDER_SRC = """
import fcntl, os, sys, time
fd = os.open(sys.argv[1], os.O_RDWR | os.O_CREAT, 0o600)
fcntl.flock(fd, fcntl.LOCK_EX)
os.ftruncate(fd, 0)
os.pwrite(fd, sys.argv[2].replace("PID", str(os.getpid())).encode(), 0)
print("held", flush=True)
time.sleep(120)
"""


def pinned_vm_check_cases(tmp):
    """R7: the receipt-in-flight hold stands down for a pinned vm:check and stays for an unpinned one, read end to end from a held lock through `_judge_receipt_run` into `wl_judge.sanitize_next_action`, and through `worktree_check`'s routing."""
    import subprocess
    import types
    from unittest import mock

    import wl_boxaudit
    import wl_judge
    import wl_worktrees
    import worklist_messages as M

    script = os.path.join(tmp, "drills", "vm_check.py")
    os.makedirs(os.path.dirname(script))
    with open(script, "w") as f:
        f.write(HOLDER_SRC)
    order = "land the two pending commits in the main checkout now"
    sha = "a" * 40

    def under_lock(payload, label):
        """Hold a fresh lock with `payload` (PID is the child's pid) and answer (receipt_run, next_action after the sanitiser, worktree_check's notes, its blocks)."""
        path = os.path.join(tmp, "%s.lock" % label)
        child = subprocess.Popen(
            [sys.executable, script, path, payload], stdout=subprocess.PIPE, text=True
        )
        try:
            held_line = child.stdout.readline() if child.stdout is not None else ""
            if held_line.strip() != "held":
                FAILURES.append("%s: the holder child never took the lock" % label)
                return None, order, [], []
            with mock.patch.object(wl_checks, "vm_check_lock_path", stub(path)):
                run = wl_checks._judge_receipt_run()
                out = wl_judge.sanitize_next_action({"next_action": order}, receipt_run=run)
                notes, blocks = [], []
                with (
                    mock.patch.object(
                        wl_worktrees, "survey", stub({"unlanded": [{"id": "l"}], "cache": {}})
                    ),
                    mock.patch.object(wl_worktrees, "report_lines", stub("")),
                    mock.patch.object(wl_worktrees, "unlanded_lines", stub("l")),
                    mock.patch.object(wl_boxaudit, "bindings", stub({})),
                    mock.patch.object(wl_checks, "land_running", stub(False)),
                    mock.patch.object(wl_checks, "drill_running", stub(False)),
                    mock.patch.object(wl_checks, "release_local_running", stub(False)),
                    mock.patch.object(wl_checks, "green_receipt_on_unpushed_head", stub(False)),
                    mock.patch.object(wl_checks, "dirty_overlap", stub([])),
                    mock.patch.object(wl_checks, "staged_index_paths", stub([])),
                    mock.patch.object(
                        wl_checks,
                        "outq_add",
                        lambda _w, _s, _st, _k, text, _p, **_kw: notes.append(text),
                    ),
                ):
                    wl_checks.worktree_check(
                        None,
                        "s",
                        {},
                        types.SimpleNamespace(items={}),
                        None,
                        {"cwd": tmp},
                        lambda key, *_a, **_kw: blocks.append(key),
                    )
            return run, out["next_action"], notes, blocks
        finally:
            child.kill()
            child.wait()

    run, action, notes, blocks = under_lock(
        '{"pid": PID, "session": "s", "commit": "%s"}' % sha, "pinned"
    )
    check("a pinned vm:check sets no receipt_run", run, None)
    check("...and the landing order is kept", action, order)
    check("...and the unlanded lease is not held for it (it blocks)", blocks, ["worktree-unlanded"])
    check("...with no vm:check note", notes, [])

    run, action, notes, blocks = under_lock('{"pid": PID, "session": "s"}', "unpinned")
    check("control: an unpinned vm:check sets receipt_run", run, "vm:check")
    check(
        "...and the landing order is rewritten as before",
        action,
        M.V_JUDGE_RECEIPT_ORDER_REJECTED % ("vm:check", order[:120]),
    )
    check(
        "...and the unlanded lease is held with the vm:check note",
        notes,
        [M.N_WORKTREE_VMCHECK % "l"],
    )
    check("...and blocks nothing", blocks, [])

    for label, value in (("short", '"abc1234"'), ("number", "42"), ("upper", '"%s"' % ("A" * 40))):
        run, action, _notes, _blocks = under_lock(
            '{"pid": PID, "commit": %s}' % value, "pin-" + label
        )
        check("an unreadable pin (%s) counts as unpinned" % label, run, "vm:check")

    for raw, label in (
        (b"", "empty"),
        (b"not json", "garbage"),
        (b"[1]", "list"),
        (b'{"commit": 7}', "number"),
        (('{"commit": "%s\\n"}' % sha).encode(), "trailing newline"),
    ):
        check(
            "vm_check_pin: an unreadable payload (%s) reads no pin" % label,
            wl_checks.vm_check_pin(raw),
            "",
        )
    check(
        "vm_check_pin: a full sha reads as the pin",
        wl_checks.vm_check_pin(('{"commit": "%s"}' % sha).encode()),
        sha,
    )


def staged_index_cases(tmp):
    """staged_index_paths: a real repo answers its staged path, a clean one answers [], and a path that does not exist or a directory outside any repo answers [] (worktree land refuses on a staged index, so the unlanded-lease block is held while it is non-empty)."""
    import subprocess
    from unittest import mock

    repo = os.path.join(tmp, "repo")
    os.makedirs(repo)

    def run(*a):
        return subprocess.run(["git", "-C", repo, *a], check=True, capture_output=True)

    run("init", "-q")
    run("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-q", "--allow-empty", "-m", "base")
    check("clean index", wl_checks.staged_index_paths(repo), [])
    with open(os.path.join(repo, "a.txt"), "w") as f:
        f.write("x")
    run("add", "a.txt")
    check("staged path", wl_checks.staged_index_paths(repo), ["a.txt"])
    check(
        "a path that does not exist", wl_checks.staged_index_paths(os.path.join(tmp, "absent")), []
    )
    # Review d899ef8f.3: a directory that exists outside any repository; the ceiling stops the search for one above it.
    plain = os.path.join(tmp, "plain")
    os.makedirs(plain)
    with mock.patch.dict(os.environ, {"GIT_CEILING_DIRECTORIES": tmp}):
        check("an existing directory outside any repo", wl_checks.staged_index_paths(plain), [])


def dirty_overlap_cases(tmp):
    """dirty_overlap: a lease commit touching a file with an unstaged edit in the main checkout names it; an untouched file, a clean checkout and a lease with no console commit name nothing."""
    import subprocess

    repo = os.path.join(tmp, "main")
    os.makedirs(repo)

    def git(*a):
        return subprocess.run(["git", "-C", repo, *a], check=True, capture_output=True, text=True)

    git("init", "-q")
    for name in ("a.txt", "b.txt"):
        with open(os.path.join(repo, name), "w") as f:
            f.write("base\n")
    git("add", "a.txt", "b.txt")
    git("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-q", "-m", "base")
    with open(os.path.join(repo, "a.txt"), "w") as f:
        f.write("lease\n")
    git("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-q", "-am", "lease edit")
    sha = git("rev-parse", "HEAD").stdout.strip()
    git("reset", "-q", "--hard", "HEAD~1")
    row = {"path": repo, "commits": {".": [sha]}}
    check("clean checkout", wl_checks.dirty_overlap(repo, [row]), [])
    with open(os.path.join(repo, "b.txt"), "w") as f:
        f.write("other agent\n")
    check("an untouched dirty file", wl_checks.dirty_overlap(repo, [row]), [])
    with open(os.path.join(repo, "a.txt"), "w") as f:
        f.write("other agent\n")
    check("the colliding file", wl_checks.dirty_overlap(repo, [row]), ["a.txt"])
    check("no console commit", wl_checks.dirty_overlap(repo, [{"path": repo, "commits": {}}]), [])


def armed_blocks_now_cases():
    """Review a4873334.1: with no effort level active the effort reader answers BLOCK, as the docstring says; `off` turns the check off (no block) and `on` blocks."""
    from unittest import mock

    for level, want in ((None, True), ("off", False), ("on", True)):
        with mock.patch.object(wl_checks.wl_effort, "active", stub(level)):
            check("armed_blocks_now at %r" % (level,), wl_checks.armed_blocks_now(), want)


def note_read_failure_cases():
    """Review b5b4e569.2: a reason up to 400 characters is kept whole; a longer one keeps its head and its tail around "...", at 400 characters."""
    short = "x" * 380
    wl_checks.note_read_failure("t-short", ValueError(short))
    check("a short reason is whole", wl_checks.READ_FAILURES.pop("t-short"), "ValueError: " + short)
    long_reason = "HEAD" + "m" * 900 + "TAIL"
    wl_checks.note_read_failure("t-long", ValueError(long_reason))
    got = wl_checks.READ_FAILURES.pop("t-long")
    check("a long reason is cut to 400", len(got), 400)
    check("...keeps its head", got.startswith("ValueError: HEAD"), True)
    check("...keeps its tail", got.endswith("TAIL"), True)
    check("...marks the cut", "..." in got, True)


def stuck_shell_advise_cases():
    """Review c5f4daa9.1: the advisory `wl_stuckshell.stop_check` hands back is filed under `stuck-shell-live`; any other key is not filed under it but recorded as a read failure naming the key."""
    from unittest import mock

    queued = []

    def queue(_wl, _sid, _state, key, text, _prio, **_kw):
        queued.append((key, text))

    with mock.patch.object(wl_checks, "outq_add", queue):
        advise = wl_checks.stuck_shell_advise(None, "s", {})
        advise("stuck-shell-live", "body")
        check("the live key is queued", queued, [("stuck-shell-live", "body")])
        advise("stuck-shell-other", "other body")
        check("an unexpected key queues nothing", queued, [("stuck-shell-live", "body")])
    got = wl_checks.READ_FAILURES.pop("stuck-shell-advise", "")
    check("...and is named as a read failure", "stuck-shell-other" in got, True)


def land_running_cases(tmp):
    """Worklist #4dba6a8d: `land_running` reads a landing run of this checkout only; the dry reading, another checkout and an unreadable /proc do not hold."""
    root = os.path.join(tmp, "console")
    other = os.path.join(tmp, "other")
    os.makedirs(root)
    os.makedirs(other)
    batch = ["python3", "-m", "rediacc_ci", "worktree", "land", "--batch-all", "--all", "--me", "x"]
    one = ["python3", "-m", "rediacc_ci", "worktree", "land", "agent-a1", "--all", "--me", "x"]
    dry = ["python3", "-m", "rediacc_ci", "worktree", "land", "agent-a1"]
    leases = ["python3", "-m", "rediacc_ci", "worktree", "leases", "--all"]
    # #5de20999: a process that only carries the words is no landing (the review 62bba439.1 class): `argv_land` looked for `rediacc_ci` anywhere in argv, with no argv[0], exe or age check.
    words_anywhere = ["python3", "-c", "pass", "rediacc_ci", "worktree", "land", "--all"]
    not_python = ["bash", "-m", "rediacc_ci", "worktree", "land", "--all"]
    for n, (label, argv, cwd, kw, want) in enumerate(
        (
            ("a --batch-all landing of this checkout holds", batch, root, {}, True),
            ("a single --all landing of this checkout holds", one, root, {}, True),
            ("control: the dry reading does not hold", dry, root, {}, False),
            ("control: another worktree verb does not hold", leases, root, {}, False),
            ("control: another checkout's landing does not hold", batch, other, {}, False),
            ("spoof: the words after a -c script do not hold", words_anywhere, root, {}, False),
            ("spoof: a non-python argv[0] does not hold", not_python, root, {}, False),
            (
                "spoof: the tool's argv under a non-python exe does not hold",
                batch,
                root,
                {"exe": "/usr/bin/bash"},
                False,
            ),
            (
                "spoof: a landing older than the age cap does not hold",
                batch,
                root,
                {"age_min": 24 * 60},
                False,
            ),
        )
    ):
        proc = os.path.join(tmp, "proc-land-%d" % n)
        fake_proc(proc, 200 + n, argv, cwd, **cast("dict[str, Any]", kw))
        check(label, wl_checks.land_running(root, proc=proc), want)
    check(
        "an unreadable /proc does not hold a landing",
        wl_checks.land_running(root, proc=os.path.join(tmp, "missing")),
        False,
    )


def main():
    with tempfile.TemporaryDirectory() as tmp:
        root = os.path.join(tmp, "console")
        other = os.path.join(tmp, "other")
        os.makedirs(root)
        os.makedirs(other)
        release = ["python3", "-m", "rediacc_ci.release.local", "--channel", "edge"]

        proc = os.path.join(tmp, "proc-live")
        fake_proc(proc, 101, release, root)
        check(
            "a release:local of this checkout holds",
            wl_checks.release_local_running(root, proc=proc),
            True,
        )

        proc = os.path.join(tmp, "proc-other")
        fake_proc(proc, 102, release, other)
        check(
            "a release:local of another checkout does not hold",
            wl_checks.release_local_running(root, proc=proc),
            False,
        )

        proc = os.path.join(tmp, "proc-none")
        fake_proc(proc, 103, ["python3", "-m", "rediacc_ci.release.local_gates"], root)
        fake_proc(proc, 104, ["bash", "/tmp/ent2.sh", "release"], root)
        check(
            "no release:local process does not hold",
            wl_checks.release_local_running(root, proc=proc),
            False,
        )

        check(
            "an unreadable /proc does not hold",
            wl_checks.release_local_running(root, proc=os.path.join(tmp, "missing")),
            False,
        )

    with tempfile.TemporaryDirectory() as tmp:
        land_running_cases(tmp)
    worktree_check_cases()
    armed_blocks_now_cases()
    note_read_failure_cases()
    stuck_shell_advise_cases()
    with tempfile.TemporaryDirectory() as tmp:
        pinned_vm_check_cases(tmp)
    with tempfile.TemporaryDirectory() as tmp:
        staged_index_cases(tmp)
    with tempfile.TemporaryDirectory() as tmp:
        dirty_overlap_cases(tmp)

    if FAILURES:
        print("FAILURES: %d" % len(FAILURES))
        for f in FAILURES:
            print("  " + f)
        return 1
    print("case(s) passed; FAILURES: 0")
    return 0


if __name__ == "__main__":
    sys.exit(main())

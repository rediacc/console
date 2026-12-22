#!/usr/bin/env python3
"""block-unverified-push.sh: both directions, against a real git repo.

HERMETIC BY CONSTRUCTION. Every case runs against a scratch repo with its own CLAUDE_PROJECT_DIR, so this never reads or writes the real .ci/cache/prepush-receipt.json. An earlier draft backed the real one up and restored it, which works right up until the process is killed between the two and leaves the session unable to push for a reason nothing explains.

The refusal arms need a receipt planted at a specific tree sha, which is why they live here rather than in `.claude/rediacc_hooks/tests/hookcases.py`: the `check` helper those cases use drives a guard against the live tree with no env or cwd control.
"""

import contextlib
import hashlib
import importlib.util
import io
import json
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile
import time
import types
from typing import Any, NoReturn
from unittest import mock

# EVERY NON-ZERO EXIT NAMES ITS CAUSE ON STDOUT (#fa8772e4). On 2026-12-03 a run ended rc=1 with both streams discarded, and the worklist item recorded it as "no FAIL line": a fixture abort (a `git` fixture's CalledProcessError, a `SystemExit("...")`) ends the run with no FAILURES line and its cause on stderr alone, which reads exactly like a case-free failure. `_abort` and the excepthook print an `ABORTED` line on stdout as well, so even a caller that keeps only stdout sees why.
ABORTED = "SUITE ABORTED before its verdict, so no FAILURES line follows: "


def _abort(why: str) -> NoReturn:
    print(ABORTED + why, flush=True)
    print(ABORTED + why, file=sys.stderr, flush=True)
    raise SystemExit(1)


def _excepthook(kind, exc, tb):
    detail = "an uncaught %s: %s" % (kind.__name__, exc)
    if isinstance(exc, subprocess.CalledProcessError):
        detail += " (stderr: %s)" % str(exc.stderr or "").strip()[-400:]
    print(ABORTED + detail + "; the traceback is on stderr", flush=True)
    sys.__excepthook__(kind, exc, tb)


sys.excepthook = _excepthook

# THIS HARNESS SITS BESIDE ITS GUARD, which is what .ci/scripts/quality/check-hook-integrity.sh means by a dedicated test file: `test-<stem>.py` next to `<stem>.py` credits the guard with BOTH directions, and it is the only credit these four have because their block direction needs fixture work `test-hooks.sh`'s one-line `check` helper cannot express.
#
# THE GUARD IS A PYTHON MODULE NOW. W5 P7 ported it from a bash original that PLAN-retire-bash-oracles A3 later deleted, once the differential compared the two byte for byte and froze the result as a golden (tests/goldens/<stem>.jsonl). This harness drives the LIVE guard, which is the dispatcher, for the reason the cutover exists at all: a suite that kept driving the retired file would keep passing while the thing that actually runs went unchecked.
DISPATCH = str(pathlib.Path(__file__).resolve().parents[1] / "dispatch.py")
GUARD_ARGV = [sys.executable, DISPATCH, "block_unverified_push"]

# THE GUARD MODULE ITSELF, for the v2 fixtures and the helper unit tests. `rediacc_hooks.syspath` is loaded BY FILE for the reason its docstring gives (a script outside the package cannot import it by name before `.claude` is on the path).
_SYSPATH = importlib.util.spec_from_file_location(
    "syspath", pathlib.Path(__file__).resolve().parents[1] / "syspath.py"
)
if _SYSPATH is None or _SYSPATH.loader is None:
    _abort("%s: rediacc_hooks/syspath.py is missing" % __file__)
syspath = importlib.util.module_from_spec(_SYSPATH)
_SYSPATH.loader.exec_module(syspath)
syspath.on_sys_path(syspath.CLAUDE_DIR)
GM: Any = importlib.import_module("rediacc_hooks.guards.block_unverified_push")
# The shared AskUserQuestion transcript builder the push and release suites use, for the whole-gate ruling cases.
_edit_suite: Any = importlib.import_module("rediacc_hooks.guards._edit_suite")

# `rediacc_ci.runtmp`, loaded BY FILE rather than through a `sys.path` hop (test_canonical_sys_path_hop.py freezes those): a pid-stamped run directory, removed at exit and swept by the next run when this one was killed before `atexit` could fire, which is how /tmp hit its inode cap on 2026-09-24.
_RUNTMP = importlib.util.spec_from_file_location(
    "runtmp", pathlib.Path(__file__).resolve().parents[3] / ".ci" / "rediacc_ci" / "runtmp.py"
)
if _RUNTMP is None or _RUNTMP.loader is None:
    _abort("%s: .ci/rediacc_ci/runtmp.py is missing; this suite cannot make its run dir" % __file__)
runtmp = importlib.util.module_from_spec(_RUNTMP)
_RUNTMP.loader.exec_module(runtmp)
RUN_TMP = runtmp.run_dir("unverified-push-test-")
# THE SUITE'S OWN TEMP, FOR ITSELF AND EVERY CHILD (#fa8772e4). The guard makes temp entries of its own (`ci-receipt-verify-*` while it verifies a CI receipt, and mkdtemp scratch), and an strace of one run found them in the INHERITED TMPDIR: the session's or lease's shared directory, where a concurrent ci:quick's gates and the Stop hook's host_temp sweeper work too. Pointed at a directory under RUN_TMP, nothing this run makes is shared, and the atexit removal (or the next run's sweep) reclaims it with the rest.
SCRATCH_TMP = os.path.join(RUN_TMP, "tmp")
os.makedirs(SCRATCH_TMP, exist_ok=True)
os.environ["TMPDIR"] = SCRATCH_TMP
tempfile.tempdir = SCRATCH_TMP
# A guard child that exits outside (0, 2) crashed, which no case wants: `_guard_run` prints it on stdout as it happens and the verdict counts it, so a crash fails the run under a name even where a case only compares text.
CRASHED: list[str] = []


def _guard_run(argv, **kw):
    """`subprocess.run` for a guard child, never `check`ed; a crash is named, never only a wrong return code."""
    kw.pop("check", None)
    proc = subprocess.run(argv, check=False, **kw)
    if proc.returncode not in (0, 2):
        err = (proc.stderr or "").strip()
        # The last stderr line is a traceback's exception line; the summary keeps that one, the CRASH line the tail.
        line = "guard child crashed rc=%d (%s) on %s" % (
            proc.returncode,
            err.splitlines()[-1] if err else "no stderr",
            str(kw.get("input", ""))[:200],
        )
        CRASHED.append(line)
        print("  CRASH %s\n%s" % (line, err[-1200:]), flush=True)
    return proc


def _verdict(case_rows, crashed):
    """The run's failure count and verdict lines; an empty run aborts, because a green over zero cases judges nothing."""
    if not case_rows:
        _abort("zero cases were collected; a green here would judge nothing")
    lines: list[str] = []
    count = 0
    for want, got, label in case_rows:
        if want != got:
            count += 1
            lines.append(f"  FAIL [{want}] {label} (got {got})")
    for line in crashed:
        count += 1
        lines.append(f"  FAIL [crash] {line}")
    return count, lines


def _report(case_rows, crashed):
    """Print the verdict lines and the FAILURES tally; the process exit code (1 on any failure, else 0)."""
    bad, verdict_lines = _verdict(case_rows, crashed)
    for line in verdict_lines:
        print(line)
    print(
        f"FAILURES: {bad}  ({len(case_rows)} case(s), {sum(1 for w, _, _ in case_rows if w == 2)} block / "
        f"{sum(1 for w, _, _ in case_rows if w == 0)} allow / "
        f"{sum(1 for w, _, _ in case_rows if w is True)} message)"
    )
    return 1 if bad else 0


# Inside RUN_TMP: the rmtree at the bottom runs only when the suite reaches it.
d = tempfile.mkdtemp(dir=RUN_TMP)


def git(*a, **kw):
    # check=True: these are fixtures, not assertions. Nothing here inspects a
    # return code, so a failed setup step must abort loudly rather than leave
    # an empty TREE that fails every later case for the wrong reason.
    return subprocess.run(["git", "-C", d, *a], capture_output=True, text=True, check=True, **kw)


git("init", "-q", "-b", "0827-1")
git("config", "user.email", "p@example.invalid")
git("config", "user.name", "p")
with open(os.path.join(d, "f.txt"), "w", encoding="utf-8") as fh:
    fh.write("x\n")
GM._write_fixture_lock(pathlib.Path(d))
git("add", "-A")
git("commit", "-qm", "base")
TREE = git("rev-parse", "HEAD^{tree}").stdout.strip()
# The tree the planted receipt names. A dict rather than a rebound global: carrying is a commit, so it moves.
CURRENT = {"tree": TREE}

RECEIPT = os.path.join(d, ".ci", "cache", "prepush-receipt.json")


def put(**over):
    base = {
        "headTree": CURRENT["tree"],
        "head": "x",
        "branch": "0827-1",
        "dirtyDigest": "",
        "selection": "--quick",
        "whole": True,
        "exitCode": 0,
        "failed": [],
        "wallMs": 1,
        "finishedAt": "now",
        "droppedTouched": [],
        "droppedVerified": {},
    }
    base.update(over)
    base = GM._v2_body(base)
    os.makedirs(os.path.dirname(RECEIPT), exist_ok=True)
    with open(RECEIPT, "w", encoding="utf-8") as fh:
        json.dump(base, fh)


CARRIED = os.path.join(d, ".ci", "config", "carried-reds.json")

# A reason long enough to clear the substance bar the guard applies (>= 80
# chars), so these cases test the CARRYING logic rather than accidentally testing the length check. The low-effort case below uses a short one on purpose.
GOOD_REASON = (
    "BLOCKER: the repair is a rebase reword and block-git-amend.sh has no override, "
    "so it belongs to the operator rather than this session."
)

# The stricter bar a `"*"` (whole-gate) carry must clear: at least 160 characters AND an operator ruling, `ASKED:<YYYY-MM-DDTHH:MM>Z` (STAR_ASKED_RE, operator ruling 2026-11-29). STAR_REASON_UNASKED clears the length bar alone, so case 5b proves the ruling is what decides.
STAR_REASON_UNASKED = GOOD_REASON + (
    " It emits no finding keys yet, so the whole gate is carried until it does."
)
STAR_REASON = STAR_REASON_UNASKED + " Operator ruling ASKED:2026-11-27T15:26Z."
if not (80 <= len(GOOD_REASON) < 160 <= len(STAR_REASON_UNASKED)):
    _abort("fixture reasons no longer straddle the 80/160 bars the cases below test")
if "ASKED:" in STAR_REASON_UNASKED or "ASKED:" not in STAR_REASON:
    _abort("fixture reasons no longer split on the operator-ruling token case 5b tests")
TRAILERS = "check:ci-pr-task-trailers"
K1 = "P-A2:no-row:agent/plans/PLAN-a.md#0a1b2c3d"
K2 = "P-A2:no-row:agent/plans/_done/PLAN-b.md#4e5f6a7b"


def keyed(*keys, gate=TRAILERS, reason=GOOD_REASON):
    """One v2 entry carrying `keys` (or `"*"`) for `gate`."""
    return {"gate": gate, "findings": keys[0] if keys == ("*",) else list(keys), "reason": reason}


def _rekey():
    """Point the planted receipt at the CURRENT HEAD^{tree}. The guard reads carried-reds.json from HEAD, so carrying is a commit, and a commit moves the tree the receipt must name."""
    CURRENT["tree"] = git("rev-parse", "HEAD^{tree}").stdout.strip()
    if os.path.exists(RECEIPT):
        with open(RECEIPT, encoding="utf-8") as fh:
            body = json.load(fh)
        body["headTree"] = CURRENT["tree"]
        with open(RECEIPT, "w", encoding="utf-8") as fh:
            json.dump(body, fh)


def write_carried(*entries, version=2):
    """The WORKTREE copy only, uncommitted: what another writer's in-flight edit looks like. v2 unless a case plants another version."""
    os.makedirs(os.path.dirname(CARRIED), exist_ok=True)
    doc = {"carried": list(entries)}
    if version is not None:
        doc["version"] = version
    with open(CARRIED, "w", encoding="utf-8") as fh:
        json.dump(doc, fh)


def carry(*entries, version=2):
    write_carried(*entries, version=version)
    git("add", "--", CARRIED)
    git("commit", "-q", "--allow-empty", "-m", "carry")
    _rekey()


def uncarry():
    if git("ls-files", "--", CARRIED).stdout.strip():
        git("rm", "-q", "-f", "--", CARRIED)
        git("commit", "-qm", "uncarry")
        _rekey()
    elif os.path.exists(CARRIED):
        os.remove(CARRIED)


def drop():
    if os.path.exists(RECEIPT):
        os.remove(RECEIPT)


def run(cmd):
    env = dict(os.environ, CLAUDE_PROJECT_DIR=d)
    return _guard_run(
        GUARD_ARGV,
        input=json.dumps({"tool_input": {"command": cmd}}),
        capture_output=True,
        text=True,
        cwd=d,
        env=env,
        check=False,
    ).returncode


PUSH = "git push origin 0827-1"
cases: list[tuple[Any, Any, str]] = []


def run_err(cmd):
    """The guard's stderr, for the cases that assert what a refusal NAMES."""
    env = dict(os.environ, CLAUDE_PROJECT_DIR=d)
    return _guard_run(
        GUARD_ARGV,
        input=json.dumps({"tool_input": {"command": cmd}}),
        capture_output=True,
        text=True,
        cwd=d,
        env=env,
        check=False,
    ).stderr


# --- the guard's whole purpose -----------------------------------------------
drop()
cases.append((2, run(PUSH), "no receipt at all: nothing has judged this tree"))

put()
cases.append((0, run(PUSH), "a WHOLE, GREEN, tree-matching receipt is honoured"))

# THE WORKING-TREE NOTE: a receipt from the kept clean clone judged another tree, so comparing its digest with this checkout's says nothing. Both directions, on a digest that differs from this checkout's.
DIRTY_NOTE = "working tree has changed since the gates ran"
put(dirtyDigest="0" * 16)
cases.append(
    (True, DIRTY_NOTE in run_err(PUSH), "NOTE: a receipt judged here still warns on drift")
)
put(dirtyDigest="0" * 16, judgedRoot=d)
cases.append((True, DIRTY_NOTE in run_err(PUSH), "NOTE: naming this checkout changes nothing"))
put(dirtyDigest="0" * 16, judgedRoot="/elsewhere/kept-clone")
cases.append(
    (False, DIRTY_NOTE in run_err(PUSH), "NOTE: a receipt judged in the clone has no such drift")
)
cases.append((0, run(PUSH), "NOTE: and the clone's receipt is honoured by the tree comparison"))
put()

put(headTree="0" * 40)
cases.append((2, run(PUSH), "a receipt for a DIFFERENT tree is not a receipt"))

# A `--quick --only <one-gate>` run produces a receipt otherwise identical to one from all 254 gates. Without this the guard would honour a push proven by a single gate -- a hole the runner closes by recording `whole`.
put(whole=False)
cases.append((2, run(PUSH), "a NARROWED run (--only/--skip) cannot authorise a push"))

put(exitCode=1, failed=["check:format", "check:ci-parity"])
cases.append((2, run(PUSH), "a RED receipt refuses, and names the failures"))

# --- a touched slow gate the lane DROPPED (PLAN-gate-drop-receipt-verify) ------ On 2026-10-03 ci:quick dropped check:ci-plan-record, a gate the diff touched; the receipt said nothing and CI run 37129843955 went red on it.
PLAN_RECORD = "check:ci-plan-record"
DROP = {
    "id": PLAN_RECORD,
    "why": "agent/INDEX.md matches its paths",
    "reason": "it writes the shared tree (tree:repo), which the quick lane does not do",
    "kind": "tree",
    "run": "npx tsx scripts/ci-runner/run.ts --only %s" % PLAN_RECORD,
}


def passed_at(tree, code=0):
    return {
        PLAN_RECORD: {
            "exitCode": code,
            "headTree": tree,
            "finishedAt": "now",
            "judgedRoot": d,
            "stable": True,
        }
    }


put(droppedTouched=[DROP])
cases.append((2, run(PUSH), "DROPPED: an outstanding touched-but-dropped gate refuses"))
_err = run_err(PUSH)
cases.append(
    (
        True,
        PLAN_RECORD in _err and DROP["run"] in _err,
        "DROPPED: the refusal names the gate and its --only command",
    )
)
put(droppedTouched=[DROP], droppedVerified=passed_at(CURRENT["tree"]))
cases.append((0, run(PUSH), "DROPPED CONTROL: a passing --only run at this tree clears it"))
put(droppedTouched=[DROP], droppedVerified=passed_at("0" * 40))
cases.append((2, run(PUSH), "DROPPED: a passing run at ANOTHER tree does not clear it"))
put(droppedTouched=[DROP], droppedVerified=passed_at(CURRENT["tree"], code=1))
cases.append((2, run(PUSH), "DROPPED: a red --only run does not clear it"))
put(
    droppedTouched=[DROP],
    droppedVerified=passed_at(CURRENT["tree"], code=1),
    exitCode=1,
    failed=[PLAN_RECORD],
)
cases.append((2, run(PUSH), "DROPPED: a red re-run listed in failed and NOT carried refuses"))
carry(keyed("*", gate=PLAN_RECORD, reason=STAR_REASON))
put(
    droppedTouched=[DROP],
    droppedVerified=passed_at(CURRENT["tree"], code=1),
    exitCode=1,
    failed=[PLAN_RECORD],
    findings={PLAN_RECORD: None},
)
cases.append(
    (0, run(PUSH), "DROPPED: a red re-run listed in failed and carried is judged by the carry")
)
uncarry()
put(
    droppedTouched=[DROP],
    droppedVerified=passed_at(CURRENT["tree"], code=77),
    blocked=[PLAN_RECORD],
)
cases.append(
    (
        0,
        run(PUSH),
        "DROPPED: a could-not-run (77) re-run the merge listed as blocked is judged as blocked",
    )
)
put(droppedTouched=[DROP], droppedVerified=passed_at(CURRENT["tree"], code=77))
cases.append((2, run(PUSH), "DROPPED CONTROL: a 77 re-run NOT listed as blocked still refuses"))
put(droppedTouched=[DROP], droppedVerified=passed_at(CURRENT["tree"], code=False))
cases.append((2, run(PUSH), "DROPPED: an exitCode of false is not a pass"))
put()
with open(RECEIPT, encoding="utf-8") as _fh:
    _body = json.load(_fh)
del _body["droppedTouched"]
with open(RECEIPT, "w", encoding="utf-8") as _fh:
    json.dump(_body, _fh)
cases.append((2, run(PUSH), "DROPPED: a receipt with NO droppedTouched field fails closed"))
put(droppedTouched=[])
cases.append((0, run(PUSH), "DROPPED CONTROL: an empty droppedTouched allows"))

# --- the allow direction, which decides whether the guard is tolerable ------- A guard whose usual outcome is a false positive is one that gets bypassed.
put()
cases.append((0, run("git status"), "CONTROL: a non-push is out of scope"))
cases.append((0, run("git push --dry-run origin 0827-1"), "CONTROL: a dry run buys no CI round"))
drop()
cases.append(
    (
        2,
        run("git push --dry-run origin x; git push origin 0827-1"),
        "#641e2fce: with no receipt, a dry run beside a real push does not exempt it",
    )
)
cases.append(
    (0, run("git -C . push --dry-run origin 0827-1"), "CONTROL: a dry run behind -C is still one")
)
put()
cases.append((0, run("echo 'remember to git push once green'"), "CONTROL: prose is not a push"))
cases.append(
    (
        0,
        run("cd private/account && git push origin x"),
        "CONTROL: a submodule push advances no console branch",
    )
)

drop()
cases.append((0, run("git status"), "CONTROL: no receipt is still fine for a non-push"))
# DELETE-ONLY PUSHES, driven with NO receipt so the exemption is the only thing that can let them through; under the green receipt above every push is allowed and these would prove nothing.
cases.append(
    (0, run("git push origin --delete 0914-1"), "CONTROL: a --delete push publishes no tree")
)
cases.append((0, run("git push origin -d 0914-1 tooling-w0"), "CONTROL: the -d spelling, two refs"))
cases.append((0, run("git push origin :0914-1"), "CONTROL: a colon refspec is a delete too"))


def run_from(cmd, payload_cwd):
    """`run`, with the tool's working directory in the payload the way the harness sends it."""
    env = dict(os.environ, CLAUDE_PROJECT_DIR=d)
    return _guard_run(
        GUARD_ARGV,
        input=json.dumps({"tool_input": {"command": cmd}, "cwd": payload_cwd}),
        capture_output=True,
        text=True,
        cwd=d,
        env=env,
        check=False,
    ).returncode


# A PLAIN PUSH WHOSE TOOL CWD IS A NESTED REPOSITORY (#e83d9ba9), driven with NO receipt so the cwd is the only thing that can let it through; the inverse keeps the same command, from this tree's own root, refused.
_sub = os.path.join(d, "private", "sub")
os.makedirs(_sub, exist_ok=True)
subprocess.run(["git", "init", "-q", _sub], check=True)
cases.append(
    (0, run_from(PUSH, _sub), "CONTROL: a plain push from a submodule cwd is that repo's push")
)
cases.append((2, run_from(PUSH, d), "the same push from this tree's own cwd is still judged"))
# A RELATIVE `-C` OR `cd` COMPOSES FROM THE CWD, as git and bash compose it (class sweep of 2026-12-02): joined onto the toplevel instead, `..` from `<tree>/plain` named the tree's parent, which is no repository, and the push went unjudged.
_plain = os.path.join(d, "plain")
os.makedirs(_plain, exist_ok=True)
cases.append(
    (2, run_from("git -C .. " + PUSH[4:], _plain), "-C .. from a subdirectory is this tree")
)
cases.append((2, run_from("cd .. && " + PUSH, _plain), "cd .. from a subdirectory is this tree"))
cases.append(
    (0, run_from("git -C .. " + PUSH[4:], d), "CONTROL: -C .. from the root names no repository")
)
# A DOUBT KEEPS THE CWD'S OWN TREE (review 3a8acae5.1): a `-C` word not known before the command runs places nothing, so the push is judged in the tree the cwd is in; "" (another repository's push) is only ever a directory naming no repository.
cases.append(
    (
        2,
        run_from('git -C "$D" ' + PUSH[4:], _plain),
        "an unknown -C from a subdirectory is this tree",
    )
)
cases.append(
    (
        2,
        run("git push origin --delete 0914-1 && git push origin 0827-1"),
        "a delete chained with a real push is still a push",
    )
)
cases.append(
    (2, run("git push origin :old 0827-1"), "one publishing refspec beside a delete publishes")
)
cases.append(
    (
        2,
        run("git push --tags origin --delete old"),
        "--tags publishes whatever else the segment says",
    )
)

# --- carried reds: a RED receipt may authorise a push only when NAMED --------- All-or-nothing is the shape that gets a guard bypassed, so a red may be carried -- but only with every failure named, no stale entry, and a substantive reason.
uncarry()
put(exitCode=1, failed=[TRAILERS], findings={TRAILERS: [K1]})
cases.append((2, run(PUSH), "a red with NO carried-reds file still refuses"))

carry(keyed(K1))
cases.append((0, run(PUSH), "a red whose every failure is NAMED and justified is allowed"))

# A CORRUPT carry file committed at HEAD: it used to read as None ("nothing carried"), the same as no file, so the refusal never said the file was broken (#e3fca920). The verdict was already a refusal; the reason must name the parse failure.
with open(CARRIED, "w", encoding="utf-8") as _fh:
    _fh.write('{"version": 2, "carried": [')
git("add", "--", CARRIED)
git("commit", "-q", "-m", "corrupt carry")
_rekey()
cases.append((2, run(PUSH), "a corrupt committed carry file refuses"))
_corrupt = run_err(PUSH)
if "does not parse as JSON" not in _corrupt:
    _abort("the corrupt carry refusal does not name the parse failure: %r" % _corrupt[-400:])
carry(keyed(K1))
cases.append((0, run(PUSH), "CONTROL: the same red with the carry repaired is allowed again"))

put(exitCode=1, failed=[TRAILERS, "check:lint"], findings={TRAILERS: [K1], "check:lint": None})
cases.append((2, run(PUSH), "a SECOND, unnamed red still refuses -- carrying is per-gate"))

# The rot guard: an excuse must not outlive the failure it excuses. The npm side of this repo once carried 101 dead allowlist entries for exactly this reason.
# Two failed gates, one carried and one green-but-carried: the gate-level stale arm, isolated from the unnamed arm.
put(exitCode=1, failed=[TRAILERS], findings={TRAILERS: [K1]})
carry(keyed(K1), keyed(K1, gate="check:lint"))
cases.append((2, run(PUSH), "a STALE carried entry (its gate now green) refuses"))


# NOT RUN IS NOT GREEN: the same two carries, with the second gate recorded as deferred by the lane. Refused before, as if a gate that never ran had gone green.
def _two_carried(second):
    return {
        "check:fixture-ok": GM._gate_entry("ok"),
        "check:fixture-cionly": GM._gate_entry("ciOnly"),
        TRAILERS: GM._gate_entry("fail"),
        "check:lint": GM._gate_entry(second),
    }


put(exitCode=1, failed=[TRAILERS], findings={TRAILERS: [K1]}, gates=_two_carried("deferred"))
cases.append((0, run(PUSH), "a carried gate the lane DEFERRED is not stale"))
put(exitCode=1, failed=[TRAILERS], findings={TRAILERS: [K1]}, gates=_two_carried("ciOnly"))
cases.append((0, run(PUSH), "a carried gate recorded as ciOnly is not stale"))
put(
    exitCode=1,
    failed=[TRAILERS],
    blocked=["check:lint"],
    findings={TRAILERS: [K1]},
    gates=_two_carried("blocked"),
)
_blocked_err = run_err(PUSH)
cases.append(
    (
        False,
        "NOT failing" in _blocked_err,
        "a carried gate recorded as blocked is not called stale",
    )
)
put(exitCode=1, failed=[TRAILERS], findings={TRAILERS: [K1]}, gates=_two_carried("ok"))
cases.append((2, run(PUSH), "CONTROL: the same carried gate recorded as ok is stale"))

# The same rot on a WHOLLY GREEN receipt: nothing failing means every carried entry is stale. Measured 2026-10-02, this arm ran only on a red receipt, so the check:ci-external-links carry rode the green push of b72969998 unremarked.
put(exitCode=0)
carry(keyed(K1))
cases.append(
    (2, run(PUSH), "a GREEN receipt with a carried entry refuses: the excuse outlived its failure")
)
uncarry()
_rekey()
put(exitCode=0)
cases.append((0, run(PUSH), "CONTROL: a GREEN receipt with nothing carried is honoured"))

# A bare excuse is not a justification -- the bar .dead-bash-allowlist applies.
put(exitCode=1, failed=[TRAILERS], findings={TRAILERS: [K1]})
carry(keyed(K1, reason="known issue"))
cases.append((2, run(PUSH), "a LOW-EFFORT reason does not carry anything"))

# ORDERING: `whole` is checked BEFORE carrying, so carrying cannot become a second way to launder a --only run. That hole is what the whole flag closed.
put(exitCode=1, failed=[TRAILERS], findings={TRAILERS: [K1]}, whole=False)
carry(keyed(K1))
cases.append((2, run(PUSH), "a NARROWED run is refused even when its red is carried"))

# THE TREE BEING PUSHED DECIDES, not the worktree. The receipt is keyed on HEAD^{tree}, so its excuses must come from the same tree.
put(exitCode=1, failed=[TRAILERS], findings={TRAILERS: [K1]})
carry(keyed(K1))
write_carried()  # another writer's uncommitted copy DROPS the entry
cases.append(
    (0, run(PUSH), "an uncommitted worktree edit that DROPS an entry does not change the verdict")
)

uncarry()
put(exitCode=1, failed=[TRAILERS], findings={TRAILERS: [K1]})
write_carried(keyed(K1))  # worktree only
cases.append(
    (2, run(PUSH), "an entry present ONLY in the worktree, absent at HEAD, carries nothing")
)
if os.path.exists(CARRIED):
    os.remove(CARRIED)

# --- finding keys (PLAN-carried-red-finding-keys): a carried gate carries the findings it names ------------------------------------------------ Each planted defect sits beside its clean control.
FULL = {TRAILERS: [K1, K2]}

# 1. NEW FINDING: the gate emitted K2 as well, and only K1 is carried.
put(exitCode=1, failed=[TRAILERS], findings=FULL)
carry(keyed(K1))
cases.append((2, run(PUSH), "1: a NEW finding under a carried gate refuses"))
cases.append((True, K2 in run_err(PUSH), "1: the refusal names the new key"))
carry(keyed(K1, K2))
cases.append((0, run(PUSH), "1/2 CONTROL: every emitted key carried, none stale"))

# 2. STALE FINDING: K2 is carried and the gate did not report it this run. A WARNING, not a refusal (PLAN-ciquick-gate-contract R3): flapping keys refused push after push with nothing new red.
put(exitCode=1, failed=[TRAILERS], findings={TRAILERS: [K1]})
cases.append((0, run(PUSH), "2/R3: a carried key the run did not report warns, it does not refuse"))
_stale_err = run_err(PUSH)
cases.append(
    (
        True,
        "WARNING:" in _stale_err and K2 in _stale_err,
        "2/R3: the warning is printed and names the unreported key",
    )
)

# R3. FINDING PATTERNS: a keyed gate whose keys flap may carry a glob, with a reason and an `expires` date.
K3 = "pytest-slow:.ci/rediacc_ci/tests/test_x.py::test_slow_one"
K4 = "pytest-slow:.ci/rediacc_ci/tests/test_y.py::test_slow_two"
KNEW = "P-A2:no-row:agent/plans/PLAN-new.md#99999999"


def pattern(*globs, expires="2999-12-31", gate=TRAILERS, reason=GOOD_REASON):
    """One v2 pattern entry; `expires=None` leaves the date out."""
    entry = {"gate": gate, "patterns": list(globs), "reason": reason}
    if expires is not None:
        entry["expires"] = expires
    return entry


put(exitCode=1, failed=[TRAILERS], findings={TRAILERS: [K1, K3, K4]})
carry(keyed(K1), pattern("pytest-slow:*"))
cases.append((0, run(PUSH), "R3: keys a live pattern matches are carried"))
put(exitCode=1, failed=[TRAILERS], findings={TRAILERS: [K1, K3, KNEW]})
cases.append((2, run(PUSH), "R3: a NEW red no key or pattern covers still refuses"))
cases.append((True, KNEW in run_err(PUSH), "R3: the refusal names the new key"))
put(exitCode=1, failed=[TRAILERS], findings={TRAILERS: [K1, K3]})
carry(keyed(K1), pattern("pytest-slow:*", expires="2020-01-01"))
cases.append((2, run(PUSH), "R3: a pattern past its expiry refuses"))
cases.append(
    (True, "past their `expires`" in run_err(PUSH), "R3: the refusal names the expired pattern")
)
carry(keyed(K1), pattern("pytest-slow:*", expires=None))
cases.append((2, run(PUSH), "R3: a pattern with no expiry is refused"))
cases.append((True, "no `expires`" in run_err(PUSH), "R3: the refusal names the missing expiry"))
carry(keyed(K1), pattern("pytest-slow:*"))
put(exitCode=1, failed=[TRAILERS], findings={TRAILERS: [K1, K3]})
cases.append((0, run(PUSH), "R3 CONTROL: the same pattern with a live expiry is admitted"))
# Review f3d07ec8.1: a RED gate that names no finding ([]) is not carried by keys or patterns; before this it only warned per carried key and admitted the red.
put(exitCode=1, failed=[TRAILERS], findings={TRAILERS: []})
cases.append(
    (2, run(PUSH), "f3d07ec8.1: a keyed+pattern carry of a red gate with NO finding key refuses")
)
cases.append(
    (
        True,
        "reported no finding key" in run_err(PUSH),
        "f3d07ec8.1: the refusal says the red names no key",
    )
)
carry(keyed(K1))
cases.append((2, run(PUSH), "f3d07ec8.1: a keyed carry of a red gate with NO finding key refuses"))
carry(pattern("pytest-slow:*"))
cases.append(
    (2, run(PUSH), "f3d07ec8.1: a pattern carry of a red gate with NO finding key refuses")
)
# Review f3d07ec8.2: a pattern that matches every key is a whole-gate carry in disguise.
put(exitCode=1, failed=[TRAILERS], findings={TRAILERS: [K1, K3]})
carry(keyed(K1), pattern("*"))
cases.append((2, run(PUSH), "f3d07ec8.2: a match-all pattern '*' is refused"))
cases.append(
    (
        True,
        "matches every finding key" in run_err(PUSH),
        "f3d07ec8.2: the refusal names the match-all pattern",
    )
)
carry(keyed(K1), pattern("**"))
cases.append((2, run(PUSH), "f3d07ec8.2: a match-all pattern '**' is refused"))
carry(keyed(K1), pattern("pytest-slow:*"))
cases.append((0, run(PUSH), "f3d07ec8.2 CONTROL: a prefix pattern over the same keys is admitted"))
carry(keyed(K1, K2))
put(exitCode=1, failed=[TRAILERS], findings={TRAILERS: [K1]})

# 3. KEYED CARRY OF A GATE THAT EMITS NOTHING: the receipt has null, so the keys cannot be checked.
put(exitCode=1, failed=[TRAILERS], findings={TRAILERS: None})
carry(keyed(K1))
cases.append((2, run(PUSH), "3: a keyed carry of a gate with no parsable findings refuses"))
carry(keyed("*", reason=STAR_REASON))
cases.append((0, run(PUSH), "3/4 CONTROL: '*' with a 160-char reason over a null gate is allowed"))

# 4. "*" OVER A GATE THAT DOES EMIT: it must be carried by key.
put(exitCode=1, failed=[TRAILERS], findings={TRAILERS: [K1]})
cases.append((2, run(PUSH), "4: '*' over a gate that emits keys refuses"))

# 5. "*" BELOW THE STRICTER BAR: an 80-character reason carries a key, not a whole gate.
put(exitCode=1, failed=[TRAILERS], findings={TRAILERS: None})
carry(keyed("*", reason=GOOD_REASON))
cases.append((2, run(PUSH), "5: '*' with a reason under 160 characters carries nothing"))
carry(keyed("*", reason=STAR_REASON))
cases.append((0, run(PUSH), "5 CONTROL: the same '*' with 160+ characters is allowed"))

# 5b. "*" WITHOUT AN OPERATOR RULING: 160+ characters with no ASKED:<minute> carries nothing (operator ruling 2026-11-29, #aa29e6ca).
carry(keyed("*", reason=STAR_REASON_UNASKED))
cases.append((2, run(PUSH), "5b: '*' with 160+ characters but no ASKED: ruling carries nothing"))
cases.append(
    (
        True,
        GM.parse_carried({"version": 2, "carried": [keyed("*", reason=STAR_REASON_UNASKED)]})
        == ({}, None),
        "5b PURE: parse_carried reads an unasked '*' as well-formed and carrying nothing",
    )
)
carry(keyed("*", reason=STAR_REASON_UNASKED.replace("yet,", "yet (ASKED:2026-11-2T15:26Z),")))
cases.append((2, run(PUSH), "5b: a malformed ASKED token (one-digit day) is no ruling"))
carry(keyed("*", reason=STAR_REASON))
cases.append((0, run(PUSH), "5b CONTROL: the same '*' with an ASKED: ruling carries"))
cases.append(
    (
        True,
        GM.parse_carried({"version": 2, "carried": [keyed("*", reason=STAR_REASON)]})
        == ({TRAILERS: "*"}, None),
        "5b PURE CONTROL: parse_carried reads an asked '*' as the whole gate",
    )
)

# 6. OLD RECEIPT: no `findings` field at all reads as null for every gate, so a keyed carry fails closed.
put(exitCode=1, failed=[TRAILERS])
carry(keyed(K1))
cases.append((2, run(PUSH), "6: a receipt with no findings field cannot verify a keyed carry"))
put(exitCode=1, failed=[TRAILERS], findings={TRAILERS: [K1]})
cases.append((0, run(PUSH), "6 CONTROL: the field present with the carried keys is allowed"))

# 7. SCHEMA: a v1 entry, an empty findings list, a missing version, and "*" beside keys all refuse rather than being skipped.
carry({"gate": TRAILERS, "reason": GOOD_REASON})
cases.append((2, run(PUSH), "7: a v1 entry (no findings) is a schema error"))
carry(keyed(K1))
cases.append((0, run(PUSH), "7 CONTROL: the same entry in v2 is allowed"))
carry({"gate": TRAILERS, "findings": [], "reason": GOOD_REASON})
cases.append((2, run(PUSH), "7: an empty findings list is a schema error"))
carry(keyed(K1), version=None)
cases.append((2, run(PUSH), "7: a file with no version 2 is a schema error"))
carry(keyed(K1), keyed("*", reason=STAR_REASON))
cases.append((2, run(PUSH), "7: '*' beside keyed entries for one gate is a schema error"))
# Several keyed entries for one gate union their keys.
put(exitCode=1, failed=[TRAILERS], findings=FULL)
carry(keyed(K1), keyed(K2))
cases.append((0, run(PUSH), "7 CONTROL: two keyed entries for one gate union their keys"))

uncarry()

# --- the PUSHED tree, not HEAD's ---------------------------------------------------------- `git push origin <src>:<dst>` sends <src>, so the receipt must have judged <src>'s tree. Measured on #591 (2026-10-03): an unpushed local commit on top of the green PR head refused the fast-forward fallback as "a different tree".
_rekey()
pushed_sha = git("rev-parse", "HEAD").stdout.strip()
put(exitCode=0)  # the receipt judges the commit about to be pushed
with open(os.path.join(d, "local-only.txt"), "w", encoding="utf-8") as fh:
    fh.write("a change the push does not carry\n")
git("add", "--", "local-only.txt")
git(
    "commit", "-q", "-m", "a local commit on top, never pushed"
)  # a different tree, unlike --allow-empty
cases.append(
    (
        0,
        run("git push origin %s:refs/heads/x" % pushed_sha),
        "an explicit <src>:<dst> push is judged by <src>'s tree, not HEAD's",
    )
)
cases.append(
    (
        2,
        run(PUSH),
        "CONTROL: a push of the branch (HEAD's tree) is still refused against that receipt",
    )
)
cases.append(
    (2, run("git push origin HEAD:refs/heads/x"), "CONTROL: HEAD:<dst> is judged by HEAD's tree")
)
_rekey()

# --- a push of exactly origin/main needs no receipt ------------------------------------------ The GitLab mirror push (pr-merge step 6b, operator ruling 2026-10-03) sends the commit GitHub's required CI already judged.
mirror_sha = git("rev-parse", "HEAD").stdout.strip()
git("update-ref", "refs/remotes/origin/main", mirror_sha)
drop()
cases.append(
    (
        0,
        run("git push gitlab %s:refs/heads/main" % mirror_sha),
        "a push of exactly origin/main's commit needs no receipt",
    )
)
other = git("rev-parse", "HEAD~1").stdout.strip()
cases.append(
    (
        2,
        run("git push gitlab %s:refs/heads/main" % other),
        "CONTROL: a push of any other commit still needs one",
    )
)
cases.append((2, run(PUSH), "CONTROL: a branch push with no receipt is still refused"))
git("update-ref", "-d", "refs/remotes/origin/main")
_rekey()

# --- a live branch behind origin/main is refused before the push ---------------------------------- PR #592's first CI run (run 37110619739) went red only on Quality / Branch: main had moved three commits after 1003-1 was cut, and the push clone's origin/main was stale, so nothing local saw it. The guard fetches origin/main itself and refuses an MMDD-N push that does not contain it.
# Fixtures are a bare "origin" and a second clone that advances it, all on local paths: no case here touches the network.
REPO = pathlib.Path(__file__).resolve().parents[3]
LIVE = "1003-1"


def g(where, *a):
    return subprocess.run(
        ["git", "-C", str(where), *a], capture_output=True, text=True, check=True
    ).stdout.strip()


def ci_recipe(head):
    """`rediacc_ci.quality.branch.recipe("main", head)`, the text CI prints, read in a child with `.ci` on PYTHONPATH (no sys.path hop in this file)."""
    proc = subprocess.run(
        [
            sys.executable,
            "-c",
            (
                "import json, sys; from rediacc_ci.quality.branch import recipe;"
                " print(json.dumps(recipe('main', sys.argv[1])))"
            ),
            head,
        ],
        capture_output=True,
        text=True,
        check=True,
        env=dict(os.environ, PYTHONPATH=str(REPO / ".ci")),
    )
    return "\n".join(json.loads(proc.stdout))


bw = pathlib.Path(tempfile.mkdtemp(dir=RUN_TMP))
origin = bw / "origin.git"
work = bw / "work"
mover = bw / "mover"
subprocess.run(
    ["git", "init", "-q", "--bare", "-b", "main", str(origin)], check=True, capture_output=True
)
subprocess.run(["git", "init", "-q", "-b", "main", str(work)], check=True, capture_output=True)
g(work, "config", "user.email", "p@example.invalid")
g(work, "config", "user.name", "p")
g(work, "remote", "add", "origin", str(origin))
(work / "base.txt").write_text("base\n", encoding="utf-8")
GM._write_fixture_lock(work)
g(work, "add", "-A")
g(work, "commit", "-qm", "base")
g(work, "push", "-q", "origin", "main")
g(work, "fetch", "-q", "origin")
g(work, "checkout", "-qb", LIVE)
(work / "live.txt").write_text("live\n", encoding="utf-8")
g(work, "add", "--", "live.txt")
g(work, "commit", "-qm", "live work")
# main moves on origin AFTER the branch was cut, through another clone, so work's own origin/main is STALE: only a fetch can see the three commits.
subprocess.run(["git", "clone", "-q", str(origin), str(mover)], check=True, capture_output=True)
g(mover, "config", "user.email", "p@example.invalid")
g(mover, "config", "user.name", "p")
for i in range(3):
    (mover / ("main-%d.txt" % i)).write_text("m\n", encoding="utf-8")
    g(mover, "add", "-A")
    g(mover, "commit", "-qm", "main moves %d" % i)
g(mover, "push", "-q", "origin", "main")


def plant_green(where):
    """A whole, green receipt for `where`'s HEAD^{tree}, so the receipt arm allows and the base check is the only thing left to judge."""
    cache = pathlib.Path(where) / ".ci" / "cache"
    cache.mkdir(parents=True, exist_ok=True)
    (cache / "prepush-receipt.json").write_text(
        json.dumps(
            GM._v2_body(
                {
                    "headTree": g(where, "rev-parse", "HEAD^{tree}"),
                    "whole": True,
                    "exitCode": 0,
                    "failed": [],
                    "droppedTouched": [],
                }
            )
        ),
        encoding="utf-8",
    )


def drive(where, cmd):
    proc = _guard_run(
        GUARD_ARGV,
        input=json.dumps({"tool_input": {"command": cmd}}),
        capture_output=True,
        text=True,
        cwd=str(where),
        env=dict(os.environ, CLAUDE_PROJECT_DIR=str(where)),
        check=False,
    )
    return proc.returncode, proc.stderr


plant_green(work)
stale = g(work, "rev-parse", "refs/remotes/origin/main")
rc, err = drive(work, "git push origin %s" % LIVE)
cases.append((2, rc, "BEHIND: a live branch three commits behind origin/main is refused"))
cases.append(
    (True, ci_recipe(LIVE) in err, "BEHIND: the refusal prints CI's REBASE LOCALLY recipe verbatim")
)
cases.append(
    (
        True,
        g(work, "rev-parse", "refs/remotes/origin/main") != stale,
        "BEHIND: the guard fetched origin/main itself rather than trusting the stale ref",
    )
)
rc, _err = drive(work, "git push --force-with-lease origin %s" % LIVE)
cases.append((2, rc, "BEHIND: a --force-with-lease republish of the live branch is judged too"))
rc, _err = drive(work, "git push -u origin HEAD")
cases.append((2, rc, "BEHIND: HEAD pushed from the live branch is judged as the live branch"))

# CONTROL: the same branch rebased onto origin/main is allowed.
g(work, "rebase", "-q", "origin/main")
plant_green(work)
rc, err = drive(work, "git push --force-with-lease origin %s" % LIVE)
cases.append((0, rc, "CONTROL: the live branch on top of origin/main is allowed"))
cases.append((False, "REBASE LOCALLY" in err, "CONTROL: and prints no recipe"))

# CONTROL: a branch that is not MMDD-N is not judged, however far behind.
g(work, "checkout", "-qb", "feature", g(work, "rev-list", "--max-parents=0", "HEAD"))
(work / "feature.txt").write_text("f\n", encoding="utf-8")
g(work, "add", "--", "feature.txt")
g(work, "commit", "-qm", "feature")
plant_green(work)
rc, err = drive(work, "git push origin feature")
cases.append((0, rc, "CONTROL: a non-MMDD-N branch push is not judged against origin/main"))

# CANNOT JUDGE: the live branch is behind again, but origin is unreachable, so the fetch fails. Warn, say so, and allow (fail open on a broken environment).
g(work, "checkout", "-q", LIVE)
g(work, "reset", "-q", "--hard", g(work, "rev-list", "--max-parents=0", "HEAD"))
(work / "live.txt").write_text("live again\n", encoding="utf-8")
g(work, "add", "--", "live.txt")
g(work, "commit", "-qm", "live work, cut before main moved")
plant_green(work)
g(work, "update-ref", "refs/remotes/origin/main", g(work, "rev-parse", "HEAD~1"))
g(work, "remote", "set-url", "origin", str(bw / "gone.git"))
rc, err = drive(work, "git push origin %s" % LIVE)
cases.append((0, rc, "CANNOT JUDGE: a failed fetch of origin/main allows"))
cases.append((True, "cannot judge" in err, "CANNOT JUDGE: and the warning says so explicitly"))

shutil.rmtree(bw, ignore_errors=True)

# --- a record-only commit ADVANCES the receipt (PLAN-prepush-full-cpu part 5, PF25/PF26) ------------- `worklist.py --review-commit` commits agent/reviews/<branch>/ after every reviewed commit; nine receipts died that way on 2026-10-05 with no code changed. A receipt for tree T now admits a HEAD whose diff from T is confined to .ci/policy/record-paths.json, PROVIDED the readers of
# the touched records were re-run at each step (`advances`). The guard recomputes every step's diff itself and never trusts the step's `paths`.
GUARD = pathlib.Path(__file__).resolve().parent / "block_unverified_push.py"
R_PLAN = "check:fixture-plan-implementation"
R_ARCH = "check:fixture-session-archival"
R_TREE = "check:fixture-tree-shape"
ADV_POLICY: dict[str, Any] = {
    "version": 1,
    "records": [
        {
            "glob": "agent/reviews/**",
            "except": [],
            "readers": [
                {"id": R_PLAN, "evidence": "fixture:1"},
                {"id": R_ARCH, "evidence": "fixture:2"},
            ],
        },
        {
            "glob": "agent/worklist/*.jsonl",
            "except": ["agent/worklist/epics.jsonl"],
            "readers": [{"id": R_TREE, "evidence": "fixture:3"}],
        },
    ],
}
REVIEW = "agent/reviews/0827-1/clean.jsonl"
WORKLIST = "agent/worklist/abcd1234.jsonl"
BOTH_REVIEW_READERS = {R_PLAN: 0, R_ARCH: 0}


def adv_world(name, carried_doc=None, policy=None):
    """A repo whose base commit carries the record policy (and optionally carried-reds.json); returns (root, base tree)."""
    root = pathlib.Path(tempfile.mkdtemp(dir=RUN_TMP)) / name
    root.mkdir()
    g(root, "init", "-q", "-b", "0827-1")
    g(root, "config", "user.email", "p@example.invalid")
    g(root, "config", "user.name", "p")
    (root / ".ci" / "policy").mkdir(parents=True)
    (root / ".ci" / "policy" / "record-paths.json").write_text(
        json.dumps(ADV_POLICY if policy is None else policy), encoding="utf-8"
    )
    (root / "code.txt").write_text("code\n", encoding="utf-8")
    GM._write_fixture_lock(root)
    if carried_doc is not None:
        (root / ".ci" / "config").mkdir(parents=True)
        (root / ".ci" / "config" / "carried-reds.json").write_text(
            json.dumps(carried_doc), encoding="utf-8"
        )
    g(root, "add", "-A")
    g(root, "commit", "-qm", "base")
    return root, g(root, "rev-parse", "HEAD^{tree}")


def adv_commit(root, *rels):
    """Commit a change to each repo-relative path and return the new HEAD^{tree}."""
    for rel in rels:
        target = root / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        with open(target, "a", encoding="utf-8") as fh:
            fh.write("one more line\n")
    g(root, "add", "-A")
    g(root, "commit", "-qm", "change %s" % ", ".join(rels))
    return g(root, "rev-parse", "HEAD^{tree}")


def adv_receipt(root, head_tree, advances, **over):
    body = {
        "headTree": head_tree,
        "whole": True,
        "exitCode": 0,
        "failed": [],
        "findings": {},
        "droppedTouched": [],
        "droppedVerified": {},
    }
    if advances is not None:
        body["advances"] = advances
    body.update(over)
    body = GM._v2_body(body)
    cache = root / ".ci" / "cache"
    cache.mkdir(parents=True, exist_ok=True)
    (cache / "prepush-receipt.json").write_text(json.dumps(body), encoding="utf-8")


def step(frm, to, gates, paths=(REVIEW,), findings=None):
    """One `advances` entry as the runner writes it (PF24); `findings` is the per-reader keys `runAdvance` records beside the exit codes (F11)."""
    body = {
        "from": frm,
        "to": to,
        "paths": list(paths),
        "gates": dict(gates),
        "finishedAt": "2026-10-05T00:00:00Z",
    }
    if findings is not None:
        body["findings"] = findings
    return body


def drive_broken(where, cmd):
    """The guard with its own declared DEFECT planted, in a child, exactly as test-block_second_branch.py drives its copy."""
    namespace: dict[str, Any] = {}
    body = []
    for line in GUARD.read_text(encoding="utf-8").split("\n"):
        if line.startswith("DEFECT = "):
            exec(line, namespace)
        else:
            body.append(line)
    # THE DECLARATION ITSELF CONTAINS THE TEXT IT PLANTS, so `old in src` alone stays true after the guarded line is deleted, and the plant then changes nothing but its own declaration. Measured 2026-10-05 with the line replaced by hand: the copy runner's assertion passed.
    old_text = namespace["DEFECT"][0]
    if old_text not in "\n".join(body):
        # A FAILING RESULT, not an abort: the summary then still names every case the missing line broke.
        print("  the guard's DEFECT %r no longer names a line of code" % old_text)
        return -1, ""
    runner = (
        "import sys; sys.path.insert(0, %r)\n"
        "from rediacc_hooks import hookio\n"
        "src = open(%r, encoding='utf-8').read()\n"
        "old, new = %r\n"
        "assert old in src, 'DEFECT no longer applies'\n"
        "ns = {'__name__': 'broken', '__file__': %r}\n"
        "exec(compile(src.replace(old, new), 'broken', 'exec'), ns)\n"
        "ev = hookio.Event(sys.stdin.read())\n"
        "rc = ns['run'](ev)\n"
        "sys.stderr.write(ev.result(rc)[2])\n"
        "sys.exit(rc)\n"
    ) % (str(GUARD.parents[2]), str(GUARD), namespace["DEFECT"], str(GUARD))
    proc = _guard_run(
        [sys.executable, "-c", runner],
        input=json.dumps({"tool_input": {"command": cmd}}),
        capture_output=True,
        text=True,
        cwd=str(where),
        env=dict(os.environ, CLAUDE_PROJECT_DIR=str(where)),
        check=False,
    )
    return proc.returncode, proc.stderr


ADV_PUSH = "git push origin 0827-1"
# Each world: (label, want, root). The confinement worlds are re-driven against the planted DEFECT below.
ADV_WORLDS = []

# 1. A record-only commit with both of its readers re-run green at HEAD is admitted.
w, t0 = adv_world("records-readers-green")
t1 = adv_commit(w, REVIEW)
adv_receipt(w, t0, [step(t0, t1, BOTH_REVIEW_READERS)])
ADV_WORLDS.append(("ADVANCE: a record-only commit with its readers re-run is admitted", 0, w))

# 2. The same commit with one reader NOT re-run is refused, and the refusal names the reader.
w, t0 = adv_world("records-reader-missing")
t1 = adv_commit(w, REVIEW)
adv_receipt(w, t0, [step(t0, t1, {R_PLAN: 0})])
ADV_WORLDS.append(("ADVANCE: a record-only commit with a reader NOT re-run is refused", 2, w))
cases.append(
    (True, R_ARCH in drive(w, ADV_PUSH)[1], "ADVANCE: the missing-reader refusal names the reader")
)

# 3. Records plus ONE code file, behind an advance whose `paths` claims records only and whose readers are green: the recomputed diff holds code.
w, t0 = adv_world("records-plus-code")
t1 = adv_commit(w, REVIEW, "code.txt")
adv_receipt(w, t0, [step(t0, t1, BOTH_REVIEW_READERS)])
ADV_WORLDS.append(("ADVANCE: records plus one code file is refused", 2, w))
cases.append(
    (
        True,
        "code.txt" in drive(w, ADV_PUSH)[1],
        "ADVANCE: the confinement refusal names the code path the step's `paths` hid",
    )
)

# 4. A code-only commit, behind the same forged advance.
w, t0 = adv_world("code-only")
t1 = adv_commit(w, "code.txt")
adv_receipt(w, t0, [step(t0, t1, BOTH_REVIEW_READERS)])
ADV_WORLDS.append(("ADVANCE: a code-only commit is refused", 2, w))

# 5. A record-only commit with NO advance at all keeps today's refusal, word for word (the frozen golden's text).
w, t0 = adv_world("records-no-advance")
t1 = adv_commit(w, REVIEW)
adv_receipt(w, t0, None)
ADV_WORLDS.append(("ADVANCE: a record-only commit with no advance is refused", 2, w))
cases.append(
    (
        True,
        "the gate run judged a different tree (%s), not this one (%s)." % (t0, t1)
        in drive(w, ADV_PUSH)[1],
        "ADVANCE: with no advance the refusal is today's text, unchanged",
    )
)

# 5b. R20261123.5 (agent/plans/PLAN-stop-hook-retro-20261123.md, D5): with no advance the refusal also names what voided the receipt and the run ci:quick will do. A review-record-only diff advances.
_err5 = drive(w, ADV_PUSH)[1]
cases.append(
    (
        True,
        "Every path changed since the receipt is a record" in _err5
        and "ci:quick will advance (record-only)." in _err5
        and "whole lane" not in _err5,
        "R20261123.5: a review-record-only diff says ci:quick will advance (record-only)",
    )
)
# A STATE.md-only diff under a record set that does not hold agent/*/STATE.md (before R20261123.4) names the path and says whole lane.
STATE_MD = "agent/ace763dd/STATE.md"
w, t0 = adv_world("state-md-no-advance")
t1 = adv_commit(w, STATE_MD)
adv_receipt(w, t0, None)
_err = drive(w, ADV_PUSH)[1]
cases.append(
    (
        True,
        "outside the record set (.ci/policy/record-paths.json): %s." % STATE_MD in _err
        and "ci:quick will run the whole lane." in _err
        and "record-only" not in _err,
        "R20261123.5: a STATE.md-only diff outside the record set names the path and says whole lane",
    )
)
# Its control: the record set is READ from the pushed tree's record-paths.json, never restated, so the same diff under a policy holding agent/*/STATE.md advances.
STATE_POLICY = dict(
    ADV_POLICY,
    records=ADV_POLICY["records"]
    + [
        {
            "glob": "agent/*/STATE.md",
            "except": [],
            "readers": [{"id": R_TREE, "evidence": "fixture:5"}],
        }
    ],
)
w, t0 = adv_world("state-md-record", policy=STATE_POLICY)
t1 = adv_commit(w, STATE_MD)
adv_receipt(w, t0, None)
_err = drive(w, ADV_PUSH)[1]
cases.append(
    (
        True,
        "ci:quick will advance (record-only)." in _err and STATE_MD not in _err,
        "R20261123.5 CONTROL: the same STATE.md diff under a record set holding agent/*/STATE.md says advance",
    )
)
# A red receipt whose failed gate reads a touched record runs the lane (the runner's red rule).
w, t0 = adv_world("red-reader-no-advance")
t1 = adv_commit(w, REVIEW)
adv_receipt(w, t0, None, exitCode=1, failed=[R_PLAN], findings={R_PLAN: None})
_err = drive(w, ADV_PUSH)[1]
cases.append(
    (
        True,
        "The receipt is red on %s, which read(s) the changed record path(s)." % R_PLAN in _err
        and "ci:quick will run the whole lane." in _err,
        "R20261123.5: a red receipt whose failed gate reads the changed record says whole lane",
    )
)
# A refusal WITH advances keeps its own text: no hint is appended (the golden for a receipt with advances stays byte for byte).
w, t0 = adv_world("hint-not-on-advances")
t1 = adv_commit(w, "code.txt")
adv_receipt(w, t0, [step(t0, t1, BOTH_REVIEW_READERS)])
_err = drive(w, ADV_PUSH)[1]
cases.append(
    (
        True,
        "the receipt's advances do not reach it" in _err and "ci:quick will" not in _err,
        "R20261123.5 CONTROL: a receipt with advances gets no run hint",
    )
)

# 6. Two chained advances (reviews, then a worklist file) are admitted.
w, t0 = adv_world("two-chained")
t1 = adv_commit(w, REVIEW)
t2 = adv_commit(w, WORKLIST)
adv_receipt(
    w, t0, [step(t0, t1, BOTH_REVIEW_READERS), step(t1, t2, {R_TREE: 0}, paths=(WORKLIST,))]
)
ADV_WORLDS.append(("ADVANCE: two chained advances are admitted", 0, w))

# 7. A step whose `from` no verified step reached does not chain.
w, t0 = adv_world("broken-chain")
t1 = adv_commit(w, REVIEW)
t2 = adv_commit(w, WORKLIST)
adv_receipt(
    w, t0, [step(t0, t1, BOTH_REVIEW_READERS), step("1" * 40, t2, {R_TREE: 0}, paths=(WORKLIST,))]
)
ADV_WORLDS.append(("ADVANCE: a step starting off the chain does not reach HEAD", 2, w))

# 8. An excluded record path (agent/worklist/epics.jsonl) is outside the set.
w, t0 = adv_world("excluded-record")
t1 = adv_commit(w, "agent/worklist/epics.jsonl")
adv_receipt(w, t0, [step(t0, t1, {R_TREE: 0}, paths=("agent/worklist/epics.jsonl",))])
ADV_WORLDS.append(("ADVANCE: an excluded path under a record glob is refused", 2, w))

# 9. A reader RED at the step that the receipt's `failed` does not list is refused.
w, t0 = adv_world("reader-red-unlisted")
t1 = adv_commit(w, REVIEW)
adv_receipt(w, t0, [step(t0, t1, {R_PLAN: 1, R_ARCH: 0})])
ADV_WORLDS.append(("ADVANCE: a reader red at the step and not in `failed` is refused", 2, w))

# 10. A reader RED at the step, listed in `failed` and NOT carried, is refused by the carry rule.
w, t0 = adv_world("reader-red-uncarried")
t1 = adv_commit(w, REVIEW)
adv_receipt(
    w,
    t0,
    [step(t0, t1, {R_PLAN: 1, R_ARCH: 0})],
    exitCode=1,
    failed=[R_PLAN],
    findings={R_PLAN: None},
)
ADV_WORLDS.append(("ADVANCE: a reader red at the step and not carried is refused", 2, w))

# 11. The same red, carried by name in carried-reds.json at HEAD, is admitted: the carry rule judges it.
w, t0 = adv_world(
    "reader-red-carried",
    carried_doc={"version": 2, "carried": [keyed("*", gate=R_PLAN, reason=STAR_REASON)]},
)
t1 = adv_commit(w, REVIEW)
adv_receipt(
    w,
    t0,
    [step(t0, t1, {R_PLAN: 1, R_ARCH: 0})],
    exitCode=1,
    failed=[R_PLAN],
    findings={R_PLAN: None},
)
ADV_WORLDS.append(("ADVANCE: a reader red at the step and carried is admitted", 0, w))

# 11b. The same red under a KEYED carry is refused: the advance recorded no finding keys, so a keyed carry cannot vouch for the step.
w, t0 = adv_world(
    "reader-red-keyed-carry",
    carried_doc={"version": 2, "carried": [keyed(K1, gate=R_PLAN)]},
)
t1 = adv_commit(w, REVIEW)
adv_receipt(
    w,
    t0,
    [step(t0, t1, {R_PLAN: 1, R_ARCH: 0})],
    exitCode=1,
    failed=[R_PLAN],
    findings={R_PLAN: [K1]},
)
ADV_WORLDS.append(("ADVANCE: a reader red at the step under a keyed carry is refused", 2, w))

# 11d. F11: the same red under a KEYED carry IS admitted when the step recorded findings that equal the receipt's and the carry names every key.
w, t0 = adv_world(
    "reader-red-keyed-carry-recorded",
    carried_doc={"version": 2, "carried": [keyed(K1, gate=R_PLAN)]},
)
t1 = adv_commit(w, REVIEW)
adv_receipt(
    w,
    t0,
    [step(t0, t1, {R_PLAN: 1, R_ARCH: 0}, findings={R_PLAN: [K1]})],
    exitCode=1,
    failed=[R_PLAN],
    findings={R_PLAN: [K1]},
)
ADV_WORLDS.append(
    ("ADVANCE: a red reader whose recorded findings match a keyed carry is admitted", 0, w)
)

# 11e. The step recorded a key the receipt (and the carry) never had: a NEW finding, refused.
w, t0 = adv_world(
    "reader-red-keyed-carry-extra-key",
    carried_doc={"version": 2, "carried": [keyed(K1, gate=R_PLAN)]},
)
t1 = adv_commit(w, REVIEW)
adv_receipt(
    w,
    t0,
    [step(t0, t1, {R_PLAN: 1, R_ARCH: 0}, findings={R_PLAN: [K1, K2]})],
    exitCode=1,
    failed=[R_PLAN],
    findings={R_PLAN: [K1]},
)
ADV_WORLDS.append(("ADVANCE: a red reader with an uncarried new key is refused", 2, w))

# 11f. The step recorded `null` (nothing parsable) for the red reader: refused under a keyed carry.
w, t0 = adv_world(
    "reader-red-keyed-carry-null",
    carried_doc={"version": 2, "carried": [keyed(K1, gate=R_PLAN)]},
)
t1 = adv_commit(w, REVIEW)
adv_receipt(
    w,
    t0,
    [step(t0, t1, {R_PLAN: 1, R_ARCH: 0}, findings={R_PLAN: None})],
    exitCode=1,
    failed=[R_PLAN],
    findings={R_PLAN: [K1]},
)
ADV_WORLDS.append(("ADVANCE: a red reader that recorded no parsable findings is refused", 2, w))

# 11c. A reader that could not run (exit 77) is admitted only when the receipt already lists it as blocked.
w, t0 = adv_world("reader-could-not-run-blocked")
t1 = adv_commit(w, REVIEW)
adv_receipt(w, t0, [step(t0, t1, {R_PLAN: 77, R_ARCH: 0})], blocked=[R_PLAN])
ADV_WORLDS.append(("ADVANCE: a reader that could not run and is blocked is admitted", 0, w))
w, t0 = adv_world("reader-could-not-run-unblocked")
t1 = adv_commit(w, REVIEW)
adv_receipt(w, t0, [step(t0, t1, {R_PLAN: 77, R_ARCH: 0})])
ADV_WORLDS.append(("ADVANCE: a reader that could not run and is not blocked is refused", 2, w))

# 12. A step whose `from` is not a tree hash is refused before git ever sees it (an option-shaped value would be an argument to `git diff`).
w, t0 = adv_world("from-not-a-hash")
t1 = adv_commit(w, REVIEW)
adv_receipt(w, t0, [step(t0, t1, BOTH_REVIEW_READERS), step("--output=x", t1, {})])
ADV_WORLDS.append(("ADVANCE: an option-shaped `from` is never passed to git", 0, w))
cases.append(
    (False, (w / "x").exists(), "ADVANCE: the option-shaped step wrote no file through git diff")
)

# 13. A record-only commit's advance makes a dropped gate's --only run at the receipt tree still count: a non-reader's verdict cannot change across a confined step.
w, t0 = adv_world("dropped-verified-at-receipt-tree")
t1 = adv_commit(w, REVIEW)
adv_receipt(
    w,
    t0,
    [step(t0, t1, BOTH_REVIEW_READERS)],
    droppedTouched=[DROP],
    droppedVerified=passed_at(t0),
)
ADV_WORLDS.append(("ADVANCE: a --only pass at the receipt tree carries along the chain", 0, w))

# --- G3 (agent/plans/PLAN-ciquick-green-then-batch.md): a commit that only SHRINKS carried-reds.json advances; an added or widened carry still voids. The carry file is a record with its own reader here, as in the real policy. Every refusal world below is built so that carried_verdict at HEAD would ADMIT it, which makes the step rule the only thing refusing; the plant at the end proves that by flipping them.
R_CARRY = "check:fixture-carry-reader"
CARRY_POLICY = dict(
    ADV_POLICY,
    records=ADV_POLICY["records"]
    + [
        {
            "glob": GM.CARRIED_REL,
            "except": [],
            "readers": [{"id": R_CARRY, "evidence": "fixture:4"}],
        }
    ],
)
CARRY_READER = {R_CARRY: 0}
OTHER_GATE = "check:fixture-other-carried"


def carry_doc(*entries):
    return {"version": 2, "carried": list(entries)}


def carry_commit(root, doc, *also):
    """Rewrite carried-reds.json to `doc` (plus one appended line per path in `also`), commit, return HEAD^{tree}."""
    (root / GM.CARRIED_REL).write_text(json.dumps(doc), encoding="utf-8")
    return adv_commit(root, *also) if also else _commit_all(root)


def _commit_all(root):
    g(root, "add", "-A")
    g(root, "commit", "-qm", "carry edit")
    return g(root, "rev-parse", "HEAD^{tree}")


def carry_world(name, base, receipt_findings, new_doc, also=(), readers=None):
    """A world whose base carries `base`, whose receipt (at the base tree) is red on exactly the gates in `receipt_findings` with those keys, and whose HEAD rewrites the carry to `new_doc` behind one advance with its readers green. Returns (root, base tree, head tree)."""
    root, t0 = adv_world(name, carried_doc=base, policy=CARRY_POLICY)
    t1 = carry_commit(root, new_doc, *also)
    gates = dict(CARRY_READER, **(readers or {}))
    adv_receipt(
        root,
        t0,
        [step(t0, t1, gates, paths=(GM.CARRIED_REL, *also))],
        exitCode=1,
        failed=sorted(receipt_findings),
        findings={k: None if v is None else list(v) for k, v in receipt_findings.items()},
    )
    return root, t0, t1


CARRY_WORLDS = []
# G3-1. ADMITTED: a stale key removed, K1 still red and still carried. At the base the push was refused (K2 carried, no longer emitted); after the shrink it is admitted through the advance.
w, t0, t1 = carry_world(
    "carry-remove-stale-key",
    carry_doc(keyed(K1, K2)),
    {TRAILERS: [K1]},
    carry_doc(keyed(K1)),
)
CARRY_WORLDS.append(("G3: a removal-only carry commit advances the receipt", 0, w))
# Its counterpart: the same receipt at the base tree, before the shrink, is admitted with a WARNING naming the unreported K2 (PLAN-ciquick-gate-contract R3: an unreported carried key warns, it no longer refuses).
w, t0 = adv_world("carry-remove-stale-key-base", carry_doc(keyed(K1, K2)), policy=CARRY_POLICY)
adv_receipt(w, t0, None, exitCode=1, failed=[TRAILERS], findings={TRAILERS: [K1]})
CARRY_WORLDS.append(
    ("G3/R3: the same receipt before the shrink is admitted (stale K2 warns)", 0, w)
)
cases.append(
    (
        True,
        "WARNING:" in drive(w, ADV_PUSH)[1] and K2 in drive(w, ADV_PUSH)[1],
        "G3/R3: before the shrink the unreported K2 is printed as a warning",
    )
)

# G3-2. ADMITTED: a whole entry removed for a gate that is not red in the receipt.
w, t0, t1 = carry_world(
    "carry-remove-whole-entry",
    carry_doc(keyed(K1), keyed(K2, gate=OTHER_GATE)),
    {TRAILERS: [K1]},
    carry_doc(keyed(K1)),
)
CARRY_WORLDS.append(("G3: removing a whole entry whose gate is not red advances", 0, w))

# G3-3. REFUSED: an ADDED entry. The receipt is red on OTHER_GATE with K2 and the base does not carry it; the commit adds exactly that carry, so carried_verdict at HEAD would pass. Laundering a red through a record path is what the rule stops.
w, t0, t1 = carry_world(
    "carry-add-entry",
    carry_doc(keyed(K1)),
    {TRAILERS: [K1], OTHER_GATE: [K2]},
    carry_doc(keyed(K1), keyed(K2, gate=OTHER_GATE)),
)
CARRY_WORLDS.append(("G3: an added carry entry is refused", 2, w))
added_out = drive(w, ADV_PUSH)[1]
cases.append(
    (
        True,
        "WIDENS" in added_out and "adds a carry for %s" % OTHER_GATE in added_out,
        "G3: the added-entry refusal says WIDENS and names the gate",
    )
)
# R20261123.5: the same added entry with NO advance names the widening and says whole lane.
w, t0 = adv_world(
    "carry-add-entry-no-advance", carried_doc=carry_doc(keyed(K1)), policy=CARRY_POLICY
)
t1 = carry_commit(w, carry_doc(keyed(K1), keyed(K2, gate=OTHER_GATE)))
adv_receipt(
    w,
    t0,
    None,
    exitCode=1,
    failed=[OTHER_GATE, TRAILERS],
    findings={TRAILERS: [K1], OTHER_GATE: [K2]},
)
_err = drive(w, ADV_PUSH)[1]
cases.append(
    (
        True,
        "carried-reds.json widened: adds a carry for %s." % OTHER_GATE in _err
        and "ci:quick will run the whole lane." in _err,
        "R20261123.5: an added carried entry with no advance names the widening",
    )
)
# Its control: a removal-only carry edit with no advance is a shrink, so it advances.
w, t0 = adv_world(
    "carry-remove-no-advance",
    carried_doc=carry_doc(keyed(K1), keyed(K2, gate=OTHER_GATE)),
    policy=CARRY_POLICY,
)
t1 = carry_commit(w, carry_doc(keyed(K1)))
adv_receipt(w, t0, None, exitCode=1, failed=[TRAILERS], findings={TRAILERS: [K1]})
_err = drive(w, ADV_PUSH)[1]
cases.append(
    (
        True,
        "ci:quick will advance (record-only)." in _err and "widened" not in _err,
        "R20261123.5 CONTROL: a removal-only carry edit with no advance says advance",
    )
)

# G3-4. REFUSED: a WIDENED entry, K2 added to the TRAILERS keys while the receipt emits K1 and K2.
w, t0, t1 = carry_world(
    "carry-widen-keys",
    carry_doc(keyed(K1)),
    {TRAILERS: [K1, K2]},
    carry_doc(keyed(K1, K2)),
)
CARRY_WORLDS.append(("G3: a widened carry entry (a key added) is refused", 2, w))
cases.append(
    (
        True,
        "adds key(s) to %s: %s" % (TRAILERS, K2) in drive(w, ADV_PUSH)[1],
        "G3: the widened-entry refusal names the added key",
    )
)

# G3-5. REFUSED: keys widened to "*", the whole gate.
w, t0, t1 = carry_world(
    "carry-widen-star",
    carry_doc(keyed(K1, gate=OTHER_GATE)),
    {OTHER_GATE: None},
    carry_doc(keyed("*", gate=OTHER_GATE, reason=STAR_REASON)),
)
CARRY_WORLDS.append(('G3: keys widened to "*" are refused', 2, w))

# G3-6. REFUSED: a reason lengthened past the bar. The entry existed but carried nothing, so making it carry is an addition.
w, t0, t1 = carry_world(
    "carry-reason-past-bar",
    carry_doc(keyed(K1), keyed(K2, gate=OTHER_GATE, reason="too short to carry")),
    {TRAILERS: [K1], OTHER_GATE: [K2]},
    carry_doc(keyed(K1), keyed(K2, gate=OTHER_GATE)),
)
CARRY_WORLDS.append(("G3: a reason lengthened past the bar is refused as an addition", 2, w))

# G3-7. REFUSED: a removal-only carry edit COMBINED with a record path whose readers are green too. Each half would advance alone.
w, t0, t1 = carry_world(
    "carry-remove-plus-review",
    carry_doc(keyed(K1, K2)),
    {TRAILERS: [K1]},
    carry_doc(keyed(K1)),
    also=(REVIEW,),
    readers=BOTH_REVIEW_READERS,
)
CARRY_WORLDS.append(("G3: a carry removal combined with another path is refused", 2, w))
cases.append(
    (
        True,
        "must touch that file alone" in drive(w, ADV_PUSH)[1] and REVIEW in drive(w, ADV_PUSH)[1],
        "G3: the combined refusal names the other path",
    )
)

# G3-7b. ADMITTED (worklist #9b7a2e2d): the same two halves as G3-7 in TWO commits, the carry shrink first and the review record after, behind ONE advance step over both. Each commit is judged on its own diff (`carry_range_problem`), so the step is a shrink of the carry file alone followed by a record-only commit; G3-7 above is the control that one commit touching both still refuses.
w, t0 = adv_world("carry-then-review", carried_doc=carry_doc(keyed(K1, K2)), policy=CARRY_POLICY)
carry_commit(w, carry_doc(keyed(K1)))
t2 = adv_commit(w, REVIEW)
adv_receipt(
    w,
    t0,
    [step(t0, t2, dict(CARRY_READER, **BOTH_REVIEW_READERS), paths=(GM.CARRIED_REL, REVIEW))],
    exitCode=1,
    failed=[TRAILERS],
    findings={TRAILERS: [K1]},
)
CARRY_WORLDS.append(("G3: a carry-shrink commit then a review commit advance as one step", 0, w))
# The hint (no advance recorded yet) is the same predicate: it must say the runner will advance, not run the lane.
w, t0 = adv_world(
    "carry-then-review-no-advance", carried_doc=carry_doc(keyed(K1, K2)), policy=CARRY_POLICY
)
carry_commit(w, carry_doc(keyed(K1)))
adv_commit(w, REVIEW)
adv_receipt(w, t0, None, exitCode=1, failed=[TRAILERS], findings={TRAILERS: [K1]})
_err = drive(w, ADV_PUSH)[1]
cases.append(
    (
        True,
        "ci:quick will advance (record-only)." in _err and "changed together" not in _err,
        "#9b7a2e2d: a carry-shrink commit then a review commit, with no advance, says advance",
    )
)
cases.extend(
    [
        (
            ["a", "b", "c"],
            GM.tree_chain_between(["c", "c", "b", "a", "z"], "a", "c"),
            "chain: oldest first, an empty commit collapses",
        ),
        (None, GM.tree_chain_between(["c", "b"], "a", "c"), "chain: no `from` below `to` is None"),
        (None, GM.tree_chain_between(["b", "a"], "a", "c"), "chain: no `to` is None"),
        # 004b0e11.1: S is the start tree, W widens the carry file, the second S reverts W, T is the head. The chain
        # starts at the OLDEST S so W is judged; the newest S gave [S, T] and the range passed as one shrink step.
        (
            ["S", "W", "S", "T"],
            GM.tree_chain_between(["T", "S", "W", "S"], "S", "T"),
            "chain: a revert to the start tree keeps the widening commit (004b0e11.1)",
        ),
        (
            ["S", "B", "T"],
            GM.tree_chain_between(["T", "B", "S", "Z"], "S", "T"),
            "chain: a start tree seen once gives the plain chain",
        ),
        (
            None,
            GM.tree_chain_between(["S", "T"], "S", "T"),
            "chain: a start tree only above `to` is None",
        ),
    ]
)

# G3-8. REFUSED: K2 removed while the receipt still emits it. carried_verdict would refuse too (a NEW finding); the message proves the step rule named it first.
w, t0, t1 = carry_world(
    "carry-remove-still-red",
    carry_doc(keyed(K1, K2)),
    {TRAILERS: [K1, K2]},
    carry_doc(keyed(K1)),
)
CARRY_WORLDS.append(("G3: removing an excuse whose finding is still red is refused", 2, w))
cases.append(
    (
        True,
        "still cover reds in the receipt: %s: %s" % (TRAILERS, K2) in drive(w, ADV_PUSH)[1],
        "G3: the still-red refusal comes from the step rule and names the key",
    )
)

# G3-9. REFUSED: a whole-gate carry removed while the gate is red with no keys.
w, t0, t1 = carry_world(
    "carry-remove-star-still-red",
    carry_doc(keyed(K1), keyed("*", gate=OTHER_GATE, reason=STAR_REASON)),
    {TRAILERS: [K1], OTHER_GATE: None},
    carry_doc(keyed(K1)),
)
CARRY_WORLDS.append(("G3: removing a whole-gate carry whose gate is still red is refused", 2, w))

# G3-10. REFUSED: the carry file CREATED by the step. An absent file is not an empty set to shrink from.
w, t0 = adv_world("carry-created", policy=CARRY_POLICY)
(w / ".ci" / "config").mkdir(parents=True)
t1 = carry_commit(w, carry_doc(keyed(K1)))
adv_receipt(
    w,
    t0,
    [step(t0, t1, CARRY_READER, paths=(GM.CARRIED_REL,))],
    exitCode=1,
    failed=[TRAILERS],
    findings={TRAILERS: [K1]},
)
CARRY_WORLDS.append(("G3: a step that creates the carry file is refused", 2, w))

# G3-11. REFUSED: a removal-only commit whose carry reader was NOT re-run. The shrink rule does not replace the record readers.
w, t0, t1 = carry_world(
    "carry-remove-reader-missing",
    carry_doc(keyed(K1, K2)),
    {TRAILERS: [K1]},
    carry_doc(keyed(K1)),
)
body = json.loads((w / ".ci" / "cache" / "prepush-receipt.json").read_text(encoding="utf-8"))
body["advances"][0]["gates"] = {}
(w / ".ci" / "cache" / "prepush-receipt.json").write_text(json.dumps(body), encoding="utf-8")
CARRY_WORLDS.append(("G3: a removal whose carry reader did not re-run is refused", 2, w))

# G3-12. REFUSED: the carry file at HEAD is not valid UTF-8. The guard must name it, not raise out of git's decode.
w, t0 = adv_world("carry-not-utf8", carry_doc(keyed(K1, K2)), policy=CARRY_POLICY)
(w / GM.CARRIED_REL).write_bytes(b'{"version": 2, "carried": [\xff\xfe]}')
t1 = _commit_all(w)
adv_receipt(
    w,
    t0,
    [step(t0, t1, CARRY_READER, paths=(GM.CARRIED_REL,))],
    exitCode=1,
    failed=[TRAILERS],
    findings={TRAILERS: [K1]},
)
CARRY_WORLDS.append(("G3: a carry file that is not valid UTF-8 is refused", 2, w))
utf8_run = drive(w, ADV_PUSH)
cases.append(
    (
        True,
        "not valid UTF-8" in utf8_run[1] and "Traceback" not in utf8_run[1],
        "G3: the non-UTF-8 refusal names the cause and does not traceback",
    )
)

ADV_WORLDS.extend(CARRY_WORLDS)


# G3 PLANT: carried_shrink_refusal alone is replaced by a function returning None (its one-file test, carried_widening and removed_still_red go with it). Every world in SHRINK_FLIPS must flip to admitted, so the step rule, not carried_verdict, is what refused them; the SHRINK_HOLDS worlds must keep their verdict (the still-red and reader-missing ones because carried_verdict and the record readers refuse them anyway: two locks on one door).
def drive_shrink_off(where, cmd):
    runner = (
        "import sys; sys.path.insert(0, %r)\n"
        "from rediacc_hooks import hookio\n"
        "src = open(%r, encoding='utf-8').read()\n"
        "ns = {'__name__': 'broken', '__file__': %r}\n"
        "exec(compile(src, 'broken', 'exec'), ns)\n"
        "ns['carried_shrink_refusal'] = lambda *a, **k: None\n"
        "ev = hookio.Event(sys.stdin.read())\n"
        "sys.exit(ns['run'](ev))\n"
    ) % (str(GUARD.parents[2]), str(GUARD), str(GUARD))
    proc = _guard_run(
        [sys.executable, "-c", runner],
        input=json.dumps({"tool_input": {"command": cmd}}),
        capture_output=True,
        text=True,
        cwd=str(where),
        env=dict(os.environ, CLAUDE_PROJECT_DIR=str(where)),
        check=False,
    )
    return proc.returncode


SHRINK_FLIPS = {
    "G3: an added carry entry is refused",
    "G3: a widened carry entry (a key added) is refused",
    'G3: keys widened to "*" are refused',
    "G3: a reason lengthened past the bar is refused as an addition",
    "G3: a carry removal combined with another path is refused",
}
SHRINK_HOLDS = {
    "G3: a removal-only carry commit advances the receipt",
    "G3: removing a whole entry whose gate is not red advances",
    "G3: removing an excuse whose finding is still red is refused",
    "G3: removing a whole-gate carry whose gate is still red is refused",
    "G3: a removal whose carry reader did not re-run is refused",
}
for label, want, root in CARRY_WORLDS:
    if label in SHRINK_FLIPS:
        cases.append((0, drive_shrink_off(root, ADV_PUSH), "G3 PLANT flips: " + label))
    elif label in SHRINK_HOLDS:
        cases.append((want, drive_shrink_off(root, ADV_PUSH), "G3 PLANT holds: " + label))
cases.append(
    (
        True,
        len([lab for lab, _, _ in CARRY_WORLDS if lab in SHRINK_FLIPS | SHRINK_HOLDS])
        == len(SHRINK_FLIPS | SHRINK_HOLDS),
        "G3 PLANT: every named world exists, so the plant cannot shrink to nothing",
    )
)

# G3 PURE: the two judgements over parse_carried maps, both directions.
_old = {TRAILERS: {K1, K2}, OTHER_GATE: "*"}
cases.append(
    (True, GM.carried_widening(_old, {TRAILERS: {K1}}) == [], "G3 PURE: a subset widens nothing")
)
cases.append(
    (True, GM.carried_widening(_old, dict(_old)) == [], "G3 PURE: an equal map widens nothing")
)
cases.append(
    (True, GM.carried_widening(_old, {TRAILERS: {K1, "new"}}) != [], "G3 PURE: an added key widens")
)
cases.append(
    (
        True,
        GM.carried_widening(_old, {OTHER_GATE: {K1}}) != [],
        'G3 PURE: "*" to keys is a rewrite, refused',
    )
)
_judged = {"failed": {TRAILERS}, "findings": {TRAILERS: [K1]}}
cases.append(
    (
        True,
        GM.removed_still_red({TRAILERS: {K1, K2}}, {TRAILERS: {K1}}, _judged) == [],
        "G3 PURE: a stale key removal is clean",
    )
)
cases.append(
    (
        True,
        GM.removed_still_red({TRAILERS: {K1, K2}}, {TRAILERS: {K2}}, _judged) != [],
        "G3 PURE: removing an emitted key is still red",
    )
)
cases.append(
    (
        True,
        GM.removed_still_red(
            {TRAILERS: {K1}}, {}, {"failed": {TRAILERS}, "findings": {TRAILERS: None}}
        )
        != [],
        "G3 PURE: unknown findings cannot show a removed key gone",
    )
)

for label, want, root in ADV_WORLDS:
    cases.append((want, drive(root, ADV_PUSH)[0], label))

# THE CONTROL: the guard's declared DEFECT replaces the confinement check with True. Both code worlds must flip to admitted (the suite's green depends on that line), and the reader worlds must NOT move (the plant is specific to confinement, not a guard that admits everything).
DEFECT_FLIPS = {
    "ADVANCE: records plus one code file is refused",
    "ADVANCE: a code-only commit is refused",
}
DEFECT_HOLDS = {
    "ADVANCE: a record-only commit with a reader NOT re-run is refused",
    "ADVANCE: a record-only commit with no advance is refused",
    "ADVANCE: a step starting off the chain does not reach HEAD",
}
for label, want, root in ADV_WORLDS:
    if label in DEFECT_FLIPS:
        cases.append((0, drive_broken(root, ADV_PUSH)[0], "DEFECT CONTROL flips: " + label))
    elif label in DEFECT_HOLDS:
        cases.append((want, drive_broken(root, ADV_PUSH)[0], "DEFECT CONTROL holds: " + label))
cases.append(
    (
        True,
        len([lab for lab, _, _ in ADV_WORLDS if lab in DEFECT_FLIPS | DEFECT_HOLDS]) == 5,
        "DEFECT CONTROL: every named world exists, so the control cannot shrink to nothing",
    )
)


# F11 DEFECT CONTROL: with `keyed_carry_vouches` forced True, the new-key world is admitted, so its refusal above is that function's equality check at work.
def drive_keyed_off(where, cmd):
    runner = (
        "import sys; sys.path.insert(0, %r)\n"
        "from rediacc_hooks import hookio\n"
        "src = open(%r, encoding='utf-8').read()\n"
        "ns = {'__name__': 'broken', '__file__': %r}\n"
        "exec(compile(src, 'broken', 'exec'), ns)\n"
        "ns['keyed_carry_vouches'] = lambda *a, **k: True\n"
        "ev = hookio.Event(sys.stdin.read())\n"
        "sys.exit(ns['run'](ev))\n"
    ) % (str(GUARD.parents[2]), str(GUARD), str(GUARD))
    proc = _guard_run(
        [sys.executable, "-c", runner],
        input=json.dumps({"tool_input": {"command": cmd}}),
        capture_output=True,
        text=True,
        cwd=str(where),
        env=dict(os.environ, CLAUDE_PROJECT_DIR=str(where)),
        check=False,
    )
    return proc.returncode


for label, _want, root in ADV_WORLDS:
    if label == "ADVANCE: a red reader with an uncarried new key is refused":
        cases.append((0, drive_keyed_off(root, ADV_PUSH), "F11 DEFECT CONTROL flips: " + label))
    elif label == "ADVANCE: a red reader whose recorded findings match a keyed carry is admitted":
        cases.append((0, drive_keyed_off(root, ADV_PUSH), "F11 DEFECT CONTROL holds: " + label))

# --- receipt v2: carried gates, recomputed at the pushed tree (PLAN-fast-loop F3) ---------------
V2_PUSH = "git push origin main"


def v2_world(name, variant, origin_verdict="ok"):
    root = pathlib.Path(tempfile.mkdtemp(dir=RUN_TMP)) / name
    GM._repo_v2_carried(root, variant, origin_verdict)
    return root


def drive_v2_off(where, cmd):
    """The guard with v2_verdict forced to accept, in a child: the planted DEFECT the v2 worlds must notice."""
    runner = (
        "import sys; sys.path.insert(0, %r)\n"
        "from rediacc_hooks import hookio\n"
        "src = open(%r, encoding='utf-8').read()\n"
        "ns = {'__name__': 'broken', '__file__': %r}\n"
        "exec(compile(src, 'broken', 'exec'), ns)\n"
        "ns['v2_verdict'] = lambda *a, **k: ''\n"
        "ev = hookio.Event(sys.stdin.read())\n"
        "sys.exit(ns['run'](ev))\n"
    ) % (str(GUARD.parents[2]), str(GUARD), str(GUARD))
    proc = _guard_run(
        [sys.executable, "-c", runner],
        input=json.dumps({"tool_input": {"command": cmd}}),
        capture_output=True,
        text=True,
        cwd=str(where),
        env=dict(os.environ, CLAUDE_PROJECT_DIR=str(where)),
        check=False,
    )
    return proc.returncode, proc.stderr


# --- a gate the run STOPPED before is not judged (PLAN-gate-scheduling-learned T1) ---------------
# The runner writes `blocked` both for a gate that exited 77 and for one the pool skipped (run.ts receiptGates). A `--fail-fast` run whose only red is carried still writes `whole: true`, and every gate it never launched read as judged. Reproduced 2026-10-08 against this guard before the fix: rc=0 with only the carried-red note, because the top-level `blocked` list holds only exit-77 gates.
FF_RED = "check:fixture-red"
FF_PRE = "build:fixture-pre"
FF_LOCK = [
    *GM.FIXTURE_LOCK,
    {"id": FF_RED, "run": "npm run check:fixture-red", "gate": True, "leaves": []},
    {"id": FF_PRE, "run": "npm run build:fixture-pre", "gate": False, "leaves": []},
    {"id": "check:fixture-dep", "run": "x", "gate": True, "needs": [FF_PRE], "leaves": []},
    {
        "id": "check:fixture-dep2",
        "run": "x",
        "gate": True,
        "needs": ["check:fixture-dep"],
        "leaves": [],
    },
    {"id": "check:fixture-tool", "run": "x", "gate": True, "leaves": []},
]


def failfast_world(name, verdicts, red, blocked=()):
    """A repo whose lock is FF_LOCK and whose receipt gives each FF gate `verdicts[id]`, with `red` failing and carried whole ("*")."""
    root = pathlib.Path(tempfile.mkdtemp(dir=RUN_TMP)) / name
    gates = {
        "check:fixture-ok": GM._gate_entry("ok"),
        "check:fixture-cionly": GM._gate_entry("ciOnly"),
    }
    for gid, v in verdicts.items():
        gates[gid] = GM._gate_entry(
            v, exitCode=None if v == "blocked" else (1 if v == "fail" else 0)
        )
    receipt = {
        "whole": True,
        "narrowedBy": [],
        "exitCode": 1,
        "failed": [red],
        "findings": {red: None},
        "blocked": list(blocked),
        "droppedTouched": [],
        "gates": gates,
    }
    GM._repo_with_receipt(
        root,
        receipt,
        carried={"version": 2, "carried": [keyed("*", gate=red, reason=STAR_REASON)]},
    )
    # _repo_with_receipt seeds FIXTURE_LOCK; this world needs `needs`, so the lock is replaced in a second commit and the receipt re-keyed to the tree that commit produced.
    GM._write_fixture_lock(root, FF_LOCK)
    env = GM._env()
    subprocess.run(["git", "add", "-A", "--", "scripts"], cwd=str(root), check=True, env=env)
    subprocess.run(["git", "commit", "-qm", "lock"], cwd=str(root), check=True, env=env)
    tree = subprocess.run(
        ["git", "rev-parse", "HEAD^{tree}"],
        cwd=str(root),
        check=True,
        capture_output=True,
        text=True,
        env=env,
    ).stdout.strip()
    rpath = root / ".ci" / "cache" / "prepush-receipt.json"
    body = json.loads(rpath.read_text(encoding="utf-8"))
    body["headTree"] = tree
    rpath.write_text(json.dumps(body), encoding="utf-8")
    return root


def drive_unjudged_off(where, cmd):
    """The guard with unjudged_blocked forced to find nothing, in a child: the hole as it was before T1."""
    runner = (
        "import sys; sys.path.insert(0, %r)\n"
        "from rediacc_hooks import hookio\n"
        "src = open(%r, encoding='utf-8').read()\n"
        "ns = {'__name__': 'broken', '__file__': %r}\n"
        "exec(compile(src, 'broken', 'exec'), ns)\n"
        "ns['unjudged_blocked'] = lambda *a, **k: []\n"
        "ev = hookio.Event(sys.stdin.read())\n"
        "sys.exit(ns['run'](ev))\n"
    ) % (str(GUARD.parents[2]), str(GUARD), str(GUARD))
    proc = _guard_run(
        [sys.executable, "-c", runner],
        input=json.dumps({"tool_input": {"command": cmd}}),
        capture_output=True,
        text=True,
        cwd=str(where),
        env=dict(os.environ, CLAUDE_PROJECT_DIR=str(where)),
        check=False,
    )
    return proc.returncode, proc.stderr


def test_failfast_skips_refused():
    ok_all = {
        FF_RED: "fail",
        FF_PRE: "ok",
        "check:fixture-dep": "ok",
        "check:fixture-dep2": "ok",
        "check:fixture-tool": "ok",
    }
    # CONTROL FIRST: the same receipt as a full run (every gate judged, the one red carried) is allowed, so the refusals below are about the skips and nothing else in the world.
    w = failfast_world("ff-full", ok_all, FF_RED)
    cases.append(
        (0, drive(w, V2_PUSH)[0], "FAIL-FAST CONTROL: the full run with a carried red is allowed")
    )

    # THE HOLE: --fail-fast stopped after the carried red, so every unstarted gate reads `blocked` with no prerequisite behind it.
    ff = dict(
        ok_all,
        **{
            FF_PRE: "blocked",
            "check:fixture-dep": "blocked",
            "check:fixture-dep2": "blocked",
            "check:fixture-tool": "blocked",
        },
    )
    w = failfast_world("ff-stopped", ff, FF_RED)
    rc, err = drive(w, V2_PUSH)
    cases.append((2, rc, "FAIL-FAST: a whole receipt with gates the run stopped before is refused"))
    cases.append(
        (
            True,
            "--fail-fast" in err and "check:fixture-tool" in err and FF_PRE in err,
            "FAIL-FAST: the refusal names the unjudged gates and --fail-fast",
        )
    )
    cases.append(
        (
            0,
            drive_unjudged_off(w, V2_PUSH)[0],
            "FAIL-FAST DEFECT CONTROL: without the check the hole is open",
        )
    )

    # ACCEPTED BEHAVIOUR KEPT: a carried prerequisite that failed skips its dependents, transitively, and that still pushes (plan section 5, part (b) not taken).
    carried_pre = dict(
        ok_all,
        **{
            FF_RED: "ok",
            FF_PRE: "fail",
            "check:fixture-dep": "blocked",
            "check:fixture-dep2": "blocked",
        },
    )
    w = failfast_world("ff-carried-pre", carried_pre, FF_PRE)
    cases.append(
        (
            0,
            drive(w, V2_PUSH)[0],
            "FAIL-FAST: dependents of a carried failing prerequisite still push",
        )
    )

    # ACCEPTED BEHAVIOUR KEPT: a gate that could not run (exit 77, in the top-level `blocked` list) warns and pushes.
    w = failfast_world(
        "ff-cannot-run",
        dict(ok_all, **{"check:fixture-tool": "blocked"}),
        FF_RED,
        blocked=["check:fixture-tool"],
    )
    rc, err = drive(w, V2_PUSH)
    cases.append((0, rc, "FAIL-FAST: a could-not-run gate still pushes"))
    cases.append((True, "could NOT RUN" in err, "FAIL-FAST: and still warns"))

    # TRANSITIVITY BOTH WAYS: a dependent whose prerequisite was itself stopped (not failed) is unjudged too, even though its own reason reads "needs".
    stopped_chain = dict(
        ok_all, **{"check:fixture-dep": "blocked", "check:fixture-dep2": "blocked"}
    )
    w = failfast_world("ff-stopped-chain", stopped_chain, FF_RED)
    cases.append(
        (
            2,
            drive(w, V2_PUSH)[0],
            "FAIL-FAST: a dependent of a stopped (not failed) gate is refused",
        )
    )

    # THE PURE HELPER, against the lock directly.
    by_id = {g["id"]: g for g in FF_LOCK}
    cases.append(
        (
            ["check:fixture-dep2"],
            GM.unjudged_blocked(
                {
                    "blocked": [],
                    "gates": {
                        "check:fixture-dep": {"verdict": "ok"},
                        "check:fixture-dep2": {"verdict": "blocked"},
                    },
                },
                by_id,
            ),
            "UNJUDGED: a blocked gate whose need PASSED was stopped, not skipped",
        )
    )
    cases.append(
        (
            [],
            GM.unjudged_blocked(
                {
                    "blocked": ["check:fixture-tool"],
                    "gates": {"check:fixture-tool": {"verdict": "blocked"}},
                },
                by_id,
            ),
            "UNJUDGED CONTROL: a could-not-run gate is explained",
        )
    )


def test_v2_carried_hash_match_allows():
    w = v2_world("v2-ok", "ok")
    cases.append(
        (0, drive(w, V2_PUSH)[0], "V2: a carried gate whose hashes still match is allowed")
    )


def test_v2_planted_input_change_refuses():
    w = v2_world("v2-stale", "stale-input")
    rc, err = drive(w, V2_PUSH)
    cases.append((2, rc, "V2: an input changed after the carry is refused"))
    cases.append(
        (
            True,
            "check:fx" in err and "filesHash" in err,
            "V2: and the refusal names the gate and filesHash",
        )
    )
    # THE DEFECT CONTROL: with v2_verdict forced to accept, the same world is admitted, so the refusal above is that function's work.
    cases.append(
        (
            0,
            drive_v2_off(w, V2_PUSH)[0],
            "V2 DEFECT CONTROL: v2_verdict forced to accept admits the stale input",
        )
    )
    ok = v2_world("v2-ok-control", "ok")
    cases.append(
        (
            0,
            drive_v2_off(ok, V2_PUSH)[0],
            "V2 DEFECT CONTROL holds: the matching world stays allowed",
        )
    )


def test_v2_carried_red_never_green():
    dropped = v2_world("v2-red-dropped", "red-dropped", "fail")
    rc, err = drive(dropped, V2_PUSH)
    cases.append((2, rc, "V2: a carried fail missing from `failed` is refused"))
    cases.append(
        (True, "failed" in err and "check:fx" in err, "V2: and the refusal names the mismatch")
    )
    flipped = v2_world("v2-red-flipped", "verdict-flipped", "fail")
    rc, err = drive(flipped, V2_PUSH)
    cases.append((2, rc, "V2: a carried verdict flipped to ok against its origin is refused"))
    cases.append((True, "verdict" in err or "failed" in err, "V2: and the refusal names a field"))
    honest = v2_world("v2-red-honest", "ok", "fail")
    cases.append(
        (2, drive(honest, V2_PUSH)[0], "V2: a carried red stays red (no carried-reds entry)")
    )
    gone = v2_world("v2-no-origin", "no-origin")
    rc, err = drive(gone, V2_PUSH)
    cases.append((2, rc, "V2: a carry with no archived origin receipt is refused"))
    cases.append(
        (
            0,
            drive_v2_off(dropped, V2_PUSH)[0],
            "V2 DEFECT CONTROL: the dropped red passes with v2_verdict off",
        )
    )


def test_v1_receipt_refused():
    w = pathlib.Path(tempfile.mkdtemp(dir=RUN_TMP)) / "v1"
    GM.FIXTURES["push-v1-receipt"](w)
    rc, err = drive(w, V2_PUSH)
    cases.append((2, rc, "V2: a receipt without schema 2 is refused"))
    cases.append(
        (
            True,
            "npm run ci:quick" in err and "schema" in err,
            "V2: and names the command that writes a v2 receipt",
        )
    )


def test_v2_whole_tree_carry():
    """A gate declaring no `paths` records `**` as its input (scripts/ci-runner/input-hash.ts): the guard needs no second rule, so it must admit that carry at an identical tree and refuse it after ANY tracked change. Two gates share the guard's memo, so one with a narrower input proves a stale whole-tree hash is not read through a neighbour's."""
    root = pathlib.Path(RUN_TMP) / "v2-whole-tree"
    root.mkdir()

    def wgit(*a):
        return subprocess.run(
            ["git", "-C", str(root), *a], capture_output=True, text=True, check=True, env=GM._env()
        ).stdout.strip()

    whole_lock = {"id": "check:whole", "run": "npm run check:whole", "gate": True, "leaves": []}
    narrow_lock = {
        "id": "check:narrow",
        "run": "npm run check:narrow",
        "gate": True,
        "leaves": [],
        "paths": ["src/**"],
    }
    lock = [*GM.FIXTURE_LOCK, whole_lock, narrow_lock]
    wgit("init", "--initial-branch=main", "-q")
    (root / "src").mkdir()
    (root / "src" / "a.txt").write_text("a\n", encoding="utf-8")
    (root / "docs.txt").write_text("n\n", encoding="utf-8")
    scripts = {"check:whole": "echo w", "check:narrow": "echo n"}
    (root / "package.json").write_text(json.dumps({"scripts": scripts}), encoding="utf-8")
    GM._write_fixture_lock(root, lock)
    wgit("add", "-A")
    wgit("commit", "-q", "-m", "A")
    tree = wgit("rev-parse", "HEAD^{tree}")
    entries = GM.v2_ls_tree(str(root), tree)

    def carried_entry(gate_lock, globs):
        inputs = {"globs": globs, "files": [], "scripts": [gate_lock["id"]]}
        lines = GM.v2_input_lines(entries, globs, [])
        return GM._gate_entry(
            "ok",
            inputHash="fixture-hash",
            defHash=GM.v2_def_hash(gate_lock, {gate_lock["id"]: scripts[gate_lock["id"]]}),
            filesHash=GM.v2_files_hash(lines),
            inputs=inputs,
            judgedTree=tree,
        )

    gates = {
        "check:fixture-ok": GM._gate_entry("ok"),
        "check:fixture-cionly": GM._gate_entry("ciOnly"),
        "check:narrow": carried_entry(narrow_lock, ["src/**"]),
        "check:whole": carried_entry(whole_lock, ["**"]),
    }
    origin = {"headTree": tree, "whole": True, "exitCode": 0, "failed": [], "gates": gates}
    archive = root / ".ci" / "cache" / "receipts"
    archive.mkdir(parents=True)
    (archive / ("%s.json" % tree)).write_text(json.dumps(origin), encoding="utf-8")
    from_origin = {"headTree": tree, "head": "x", "finishedAt": "now"}
    carried_gates = {
        gid: (
            dict(e, carriedFrom=from_origin)
            if gid.startswith(("check:whole", "check:narrow"))
            else e
        )
        for gid, e in gates.items()
    }
    receipt: dict[str, Any] = dict(
        origin, schema=GM.RECEIPT_SCHEMA, gates=carried_gates, droppedTouched=[]
    )
    cases.append(
        (True, GM.v2_verdict(str(root), tree, receipt) == "", "WHOLE TREE: identical tree carries")
    )
    (root / "docs.txt").write_text("a change no declared path names\n", encoding="utf-8")
    wgit("add", "-A")
    wgit("commit", "-q", "-m", "B")
    moved = wgit("rev-parse", "HEAD^{tree}")
    why = GM.v2_verdict(str(root), moved, receipt)
    cases.append(
        (
            True,
            "check:whole" in why and "filesHash" in why,
            "WHOLE TREE: any tracked change voids the carry and names the gate: %s" % why,
        )
    )
    alone: dict[str, Any] = dict(
        receipt, gates={k: v for k, v in carried_gates.items() if k != "check:whole"}
    )
    alone["gates"]["check:whole"] = GM._gate_entry("ok")
    cases.append(
        (
            True,
            GM.v2_verdict(str(root), moved, alone) == "",
            "WHOLE TREE CONTROL: the narrow gate alone still carries, so the refusal above is the whole-tree input's",
        )
    )


def test_v2_name_inputs():
    """PLAN-ciquick-cpu W2.4: a carried gate recording `lists`, `names` or `refs` is recomputed with those lines at the pushed tree. A new child of a listed directory, or a new names match, voids the carry; an edit to a listed child's content does not; a new HEAD voids a refs: [HEAD] carry and nothing else; a ref that resolves to nothing is refused by name."""
    root = pathlib.Path(RUN_TMP) / "v2-name-inputs"
    root.mkdir()

    def wgit(*a):
        return subprocess.run(
            ["git", "-C", str(root), *a], capture_output=True, text=True, check=True, env=GM._env()
        ).stdout.strip()

    def lk(gid, **kw):
        return {"id": gid, "run": "npm run " + gid, "gate": True, "leaves": [], **kw}

    gl = {
        "check:lists": lk("check:lists", paths=["docs.txt"], pathsOrigin="declared", lists=["src"]),
        "check:names": lk("check:names", names=["src/**"], pathsOrigin="traced"),
        "check:refs": lk("check:refs", paths=["docs.txt"], pathsOrigin="declared", refs=["HEAD"]),
        "check:noref": lk("check:noref", refs=["refs/heads/nope"]),
    }
    scripts = {gid: "echo " + gid for gid in gl}
    wgit("init", "--initial-branch=main", "-q")
    (root / "src").mkdir()
    (root / "src" / "a.txt").write_text("a\n", encoding="utf-8")
    (root / "docs.txt").write_text("n\n", encoding="utf-8")
    (root / "package.json").write_text(json.dumps({"scripts": scripts}), encoding="utf-8")
    GM._write_fixture_lock(root, [*GM.FIXTURE_LOCK, *gl.values()])
    wgit("add", "-A")
    wgit("commit", "-q", "-m", "A")
    tree = wgit("rev-parse", "HEAD^{tree}")
    entries = GM.v2_ls_tree(str(root), tree)
    head = wgit("rev-parse", "HEAD")

    def carried(gid, globs):
        g = gl[gid]
        named = {f: g[f] for f in ("lists", "names", "refs") if f in g}
        inputs = {"globs": globs, "files": [], "scripts": [gid], **named}
        extras, _ = GM.v2_extra_lines(
            entries,
            g.get("lists", []),
            g.get("names", []),
            g.get("refs", []),
            resolve=lambda r: head if r == "HEAD" else "f" * 40,
        )
        return GM._gate_entry(
            "ok",
            inputHash="fixture-hash",
            defHash=GM.v2_def_hash(g, {gid: scripts[gid]}),
            filesHash=GM.v2_files_hash(GM.v2_input_lines(entries, globs, []), extras),
            inputs=inputs,
            judgedTree=tree,
        )

    gates = {
        "check:fixture-ok": GM._gate_entry("ok"),
        "check:fixture-cionly": GM._gate_entry("ciOnly"),
        "check:lists": carried("check:lists", ["docs.txt"]),
        "check:names": carried("check:names", []),
        "check:refs": carried("check:refs", ["docs.txt"]),
        "check:noref": carried("check:noref", ["**"]),
    }
    origin = {"headTree": tree, "whole": True, "exitCode": 0, "failed": [], "gates": gates}
    archive = root / ".ci" / "cache" / "receipts"
    archive.mkdir(parents=True)
    (archive / ("%s.json" % tree)).write_text(json.dumps(origin), encoding="utf-8")
    src = {"headTree": tree, "head": "x", "finishedAt": "now"}

    def receipt(carry):
        g = {k: (dict(v, carriedFrom=src) if k in carry else v) for k, v in gates.items()}
        return dict(origin, schema=GM.RECEIPT_SCHEMA, gates=g, droppedTouched=[])

    three = ("check:lists", "check:names", "check:refs")
    cases.append(
        (
            "",
            GM.v2_verdict(str(root), tree, receipt(three)),
            "NAMES: lists, names and refs carry at the identical tree and HEAD",
        )
    )
    why = GM.v2_verdict(str(root), tree, receipt(("check:noref",)))
    cases.append(
        (
            True,
            "check:noref" in why and "refs/heads/nope" in why and "resolves to no commit" in why,
            "NAMES: a carried ref that resolves to nothing is refused by name: %s" % why,
        )
    )
    # An edit to the content of a listed child: new tree, new HEAD. lists and names still carry.
    (root / "src" / "a.txt").write_text("edited\n", encoding="utf-8")
    wgit("commit", "-q", "-am", "B")
    edited = wgit("rev-parse", "HEAD^{tree}")
    cases.append(
        (
            "",
            GM.v2_verdict(str(root), edited, receipt(("check:lists", "check:names"))),
            "NAMES: an edit to an unread listed child keeps the lists and names carries",
        )
    )
    why = GM.v2_verdict(str(root), edited, receipt(("check:refs",)))
    cases.append(
        (
            True,
            "check:refs" in why and "filesHash" in why,
            "NAMES: a new HEAD voids a refs: [HEAD] carry: %s" % why,
        )
    )
    # A new child of the listed directory.
    (root / "src" / "new.txt").write_text("n\n", encoding="utf-8")
    wgit("add", "-A")
    wgit("commit", "-q", "-m", "C")
    added = wgit("rev-parse", "HEAD^{tree}")
    for gid in ("check:lists", "check:names"):
        why = GM.v2_verdict(str(root), added, receipt((gid,)))
        cases.append(
            (
                True,
                gid in why and "filesHash" in why,
                "NAMES: a new file in the listed directory voids the %s carry: %s" % (gid, why),
            )
        )


def test_v2_helpers():
    cases.append((True, GM.v2_match_glob("src/**", "src/a/b.ts"), "GLOB: ** crosses /"))
    cases.append((False, GM.v2_match_glob("src/*", "src/a/b.ts"), "GLOB: * does not cross /"))
    cases.append((True, GM.v2_match_glob("src/*", "src/a.ts"), "GLOB: * matches within a segment"))
    cases.append((True, GM.v2_match_glob("a?", "a?"), "GLOB: ? is literal"))
    cases.append((False, GM.v2_match_glob("a?", "ab"), "GLOB: ? is not a wildcard"))
    cases.append((False, GM.v2_match_glob("**/*.ts", "x.ts"), "GLOB: **/ needs a slash"))
    cases.append(
        (
            True,
            GM.v2_match_glob("a.b", "a.b") and not GM.v2_match_glob("a.b", "axb"),
            "GLOB: . is literal",
        )
    )
    entries = [
        ("100644", "blob", "b" * 40, "src/z.ts"),
        ("160000", "commit", "c" * 40, "private/x"),
        ("100644", "blob", "a" * 40, "src/a.ts"),
        ("100644", "blob", "d" * 40, "other.txt"),
    ]
    lines = GM.v2_input_lines(entries, ["src/**", "private/x"], [])
    want = [
        "100644 %s\tsrc/a.ts" % ("a" * 40),
        "100644 %s\tsrc/z.ts" % ("b" * 40),
        "160000 %s\tprivate/x" % ("c" * 40),
    ]
    cases.append(
        (
            sorted(want, key=lambda x: x.split("\t")[1]),
            lines,
            "FILES: lines are `<mode> <oid>\\t<path>`, sorted by path, gitlink by name",
        )
    )
    manual = hashlib.sha256(("files\n" + "".join(x + "\n" for x in lines)).encode()).hexdigest()
    cases.append(
        (
            manual,
            GM.v2_files_hash(lines),
            "FILES: filesHash is sha256('files\\n' + lines each ending in newline)",
        )
    )
    cases.append(
        (
            GM.v2_files_hash(lines),
            GM.v2_files_hash(list(reversed(lines))),
            "FILES: the hash does not depend on input order",
        )
    )
    cases.append(
        (
            lines,
            GM.v2_input_lines(entries, ["src/**", "private/x/**"], []),
            "FILES: a `<gitlink>/**` glob reaches the gitlink entry, as input-hash.ts entryMatches does",
        )
    )
    cases.append(
        (
            manual,
            GM.v2_files_hash(lines, []),
            "FILES: no name-shaped extras is the pre-W2.4 preimage byte for byte",
        )
    )
    tree_entries = [
        ("100644", "blob", "a" * 40, "d/f"),
        ("100755", "blob", "a" * 40, "d/x"),
        ("100644", "blob", "a" * 40, "d/s/deep"),
        ("100644", "blob", "a" * 40, "d/s/deeper"),
        ("160000", "commit", "c" * 40, "d/sub"),
        ("100644", "blob", "a" * 40, "dd/f"),
    ]
    cases.append(
        (
            [
                "list\td\tf\t100644",
                "list\td\tx\t100755",
                "list\td\ts\ttree",
                "list\td\tsub\tcommit",
            ],
            GM.v2_list_lines(tree_entries, ["d"]),
            "LISTS: one line per immediate child with its kind; dd/ is not a child of d",
        )
    )
    cases.append(
        (
            ["list\t\td\ttree", "list\t\tdd\ttree"],
            GM.v2_list_lines(tree_entries, [""]),
            "LISTS: '' lists the root",
        )
    )
    extras, unresolved = GM.v2_extra_lines(
        tree_entries, ["d"], ["d/s/*"], ["HEAD"], resolve=lambda _r: "e" * 40
    )
    cases.append(
        (
            (True, None),
            (
                "name\t100644\td/s/deep" in extras and ("ref\tHEAD\t" + "e" * 40) in extras,
                unresolved,
            ),
            "EXTRA: names and refs lines are built, nothing unresolved",
        )
    )
    cases.append(
        (
            GM.v2_files_hash(lines, extras),
            GM.v2_files_hash(lines, list(reversed(extras)) + extras[:1]),
            "EXTRA: the hash does not depend on extras order or duplicates",
        )
    )
    cases.append(
        (
            True,
            GM.v2_files_hash(lines, extras) != GM.v2_files_hash(lines),
            "EXTRA: extras move the hash",
        )
    )
    cases.append(
        (
            "refs/heads/nope",
            GM.v2_extra_lines(tree_entries, refs=["refs/heads/nope"], resolve=lambda _r: None)[1],
            "EXTRA: an unresolved ref is reported, not folded into an empty line",
        )
    )
    cases.append(
        (
            '{"a":[1,"é"],"b":{"c":true,"d":null}}',
            GM.v2_canon({"b": {"d": None, "c": True}, "a": [1, "é"]}),
            "CANON: sorted keys, no spaces, UTF-8",
        )
    )
    cases.append(
        (
            hashlib.sha256(b"def\n{}\n{}").hexdigest(),
            GM.v2_def_hash({}, {}),
            "DEF: defHash = sha('def\\n' + canon(entry) + '\\n' + canon(scripts))",
        )
    )


# --- receipt_refusal: the guard's receipt verdict as a pure function (PLAN-local-release W1-A) ----
# The release entry asks one question of a receipt, with no event and no fail-open: does it authorise publishing this tree? These cases drive the function directly, and the parity sweep proves it agrees with what `run()` decides on every frozen fixture world.
def _world(name):
    root = pathlib.Path(tempfile.mkdtemp(dir=RUN_TMP)) / name
    GM.FIXTURES[name](root)
    return root


def _head_tree(root):
    return g(root, "rev-parse", "HEAD^{tree}")


def _refusal_at(root):
    tree = _head_tree(root)
    return GM.receipt_refusal(str(root), tree, GM.read_receipt(str(root), tree))


def _refusal_latest(root):
    """receipt_refusal over the receipt object `run()` reads: the latest file only, through the guard's own `_read_json`. The parity sweep uses this, because the per-tree reader differs from run() on purpose."""
    tree = _head_tree(root)
    latest = pathlib.Path(root) / GM.RECEIPT_REL
    receipt = GM._read_json(str(latest)) if latest.is_file() else None
    return GM.receipt_refusal(str(root), tree, receipt)


def test_receipt_refusal():
    # CONTROL FIRST: the push-green world is admitted, so every refusal below is about its own planted fault.
    green = _world("push-green")
    cases.append((None, _refusal_at(green), "RECEIPT API: push-green returns None"))

    missing = _world("push-no-receipt")
    cases.append(
        (None, GM.read_receipt(str(missing), _head_tree(missing)), "READER: no file reads as None")
    )
    cases.append((GM.NO_RECEIPT, _refusal_at(missing), "RECEIPT API: a missing receipt refuses"))

    stale = _world("push-wrong-tree")
    why = _refusal_at(stale) or ""
    cases.append(
        (True, "different tree" in why, "RECEIPT API: a receipt for another tree refuses as stale")
    )

    narrowed = _world("push-narrowed")
    why = _refusal_at(narrowed) or ""
    cases.append((True, "NARROWED" in why, "RECEIPT API: whole false refuses"))

    red = _world("push-red-unnamed")
    why = _refusal_at(red) or ""
    cases.append(
        (
            True,
            "check:format" in why and "check:ci-parity" in why,
            "RECEIPT API: a red receipt nothing carries refuses, naming the failures",
        )
    )

    dropped = _world("push-dropped-unverified")
    why = _refusal_at(dropped) or ""
    cases.append(
        (
            True,
            "check:ci-plan-record" in why,
            "RECEIPT API: a dropped touched gate with no passing --only run refuses",
        )
    )
    verified = _world("push-dropped-verified")
    cases.append(
        (None, _refusal_at(verified), "RECEIPT API CONTROL: the same gate verified is admitted")
    )

    # THE PER-TREE COPY WINS. A later whole run at another tree overwrote the latest file; the archive copy for this tree still speaks for it.
    pt = _world("push-green")
    tree = _head_tree(pt)
    latest = pt / ".ci" / "cache" / "prepush-receipt.json"
    good = latest.read_text(encoding="utf-8")
    archive = pt / ".ci" / "cache" / "receipts" / ("%s.json" % tree)
    archive.parent.mkdir(parents=True)
    archive.write_text(good, encoding="utf-8")
    body = json.loads(good)
    body["headTree"] = "0" * 40
    latest.write_text(json.dumps(body), encoding="utf-8")
    cases.append(
        (
            None,
            _refusal_at(pt),
            "READER: the per-tree copy is preferred over a latest for another tree",
        )
    )
    # THE INTENDED DIVERGENCE, pinned: in this same world run() reads only the latest file and refuses the push as a different tree, and receipt_refusal over that latest object agrees with run(). Only the reader differs; the verdict on one receipt object is shared.
    rc, err = drive(pt, V2_PUSH)
    cases.append((2, rc, "DIVERGENCE: run() refuses the tree whose per-tree copy admits"))
    cases.append((True, "different tree" in err, "DIVERGENCE: and run() names the different tree"))
    why = _refusal_latest(pt) or ""
    cases.append(
        (
            True,
            "different tree" in why,
            "DIVERGENCE: receipt_refusal over the latest object refuses exactly as run() does",
        )
    )
    # Its control: the same world without the archive copy is refused, so the None above is the reader's work.
    archive.unlink()
    why = _refusal_at(pt) or ""
    cases.append(
        (
            True,
            "different tree" in why,
            "READER CONTROL: without the per-tree copy the latest refuses",
        )
    )
    # A corrupt per-tree copy refuses; it never falls through to a latest file that might happen to pass.
    latest.write_text(good, encoding="utf-8")
    archive.write_text("{not json", encoding="utf-8")
    why = _refusal_at(pt) or ""
    cases.append(
        (True, "does not parse" in why, "READER: a corrupt per-tree copy refuses, no fallthrough")
    )
    # SAFE BY CONSTRUCTION (5429d717.1): a per-tree copy is admissible only for the exact tree it names and only from a whole run. The latest file here is the good, admissible receipt, so each refusal below also proves there is no fallthrough to it.
    misfiled = dict(json.loads(good), headTree="1" * 40)
    archive.write_text(json.dumps(misfiled), encoding="utf-8")
    why = _refusal_at(pt) or ""
    cases.append(
        (
            True,
            "not admissible" in why and "1" * 40 in why,
            "READER: a per-tree copy whose content names another tree is refused",
        )
    )
    archive.write_text(json.dumps(dict(json.loads(good), whole=False)), encoding="utf-8")
    why = _refusal_at(pt) or ""
    cases.append(
        (
            True,
            "not admissible" in why and "whole" in why,
            "READER: a per-tree copy from a narrowed run is refused",
        )
    )
    archive.write_text("[]", encoding="utf-8")
    why = _refusal_at(pt) or ""
    cases.append((True, "not admissible" in why, "READER: a non-object per-tree copy is refused"))
    # Their control: the admissible copy for this tree, same world, is admitted.
    archive.write_text(good, encoding="utf-8")
    cases.append((None, _refusal_at(pt), "READER CONTROL: the admissible per-tree copy admits"))

    # SAME-TREE DIVERGENCE (review 96b512e4.2): the per-tree copy is the whole green run at this tree, and the latest file is a narrowed run at the SAME tree, green and then red. The runner never writes that pair (read_receipt's docstring: a narrowed run does not replace a whole latest file), so it arises only by hand; this pins what each reader does then. read_receipt admits the whole copy; run() and receipt_refusal over the latest object refuse the narrowed run.
    for label, extra in (
        ("green", {"whole": False}),
        ("red", {"whole": False, "exitCode": 1, "failed": ["check:format"]}),
    ):
        latest.write_text(json.dumps(dict(json.loads(good), **extra)), encoding="utf-8")
        cases.append(
            (
                tree,
                json.loads(latest.read_text(encoding="utf-8")).get("headTree"),
                "SAME-TREE DIVERGENCE (%s): the latest file names this very tree" % label,
            )
        )
        cases.append(
            (
                None,
                _refusal_at(pt),
                "SAME-TREE DIVERGENCE (%s narrowed latest): the whole per-tree copy admits" % label,
            )
        )
        rc, err = drive(pt, V2_PUSH)
        cases.append((2, rc, "SAME-TREE DIVERGENCE (%s narrowed latest): run() refuses" % label))
        why = _refusal_latest(pt) or ""
        cases.append(
            (
                True,
                "NARROWED" in why and why in err,
                "SAME-TREE DIVERGENCE (%s narrowed latest): the latest object refuses as narrowed, with run()'s text"
                % label,
            )
        )
    # Its control: without the per-tree copy the narrowed latest refuses through read_receipt too, so the None above is the copy's work.
    archive.unlink()
    why = _refusal_at(pt) or ""
    cases.append(
        (True, "NARROWED" in why, "SAME-TREE CONTROL: without the copy the narrowed latest refuses")
    )
    archive.write_text(good, encoding="utf-8")
    latest.write_text(good, encoding="utf-8")

    # NO FAIL-OPEN: the function never consults the environment. An unparseable receipt object (the reader's marker, and a document that is not an object at all) and an empty dict all refuse.
    why = GM.receipt_refusal(str(green), _head_tree(green), {GM.UNPARSEABLE: "x.json: bad"}) or ""
    cases.append(
        (True, "does not parse" in why and "x.json" in why, "RECEIPT API: the marker refuses")
    )
    doc: object
    for doc in ([], "receipt", 2):
        why = GM.receipt_refusal(str(green), _head_tree(green), doc) or ""
        cases.append(
            (True, "schema" in why, "RECEIPT API: a non-object receipt %r refuses" % (doc,))
        )
    cases.append(
        (
            True,
            GM.receipt_refusal(str(green), _head_tree(green), {}) is not None,
            "RECEIPT API: {} refuses",
        )
    )

    # RULE 2 ON A GREEN RECEIPT (carried-reds.json `_comment`: an excuse cannot outlive its failure). run() refuses a green receipt with a carried entry on its green branch, and receipt_refusal refuses it with the same text.
    stale_green = pathlib.Path(tempfile.mkdtemp(dir=RUN_TMP)) / "green-stale-carry"
    GM._repo_with_receipt(
        stale_green,
        {"whole": True, "exitCode": 0, "droppedTouched": []},
        carried={"version": 2, "carried": [keyed("fmt:packages/a.ts", gate="check:format")]},
    )
    rc, err = drive(stale_green, V2_PUSH)
    why = _refusal_at(stale_green)
    cases.append((2, rc, "RULE 2: run() refuses a green receipt with a stale carried entry"))
    cases.append(
        (
            True,
            why is not None and why in err,
            "RULE 2: receipt_refusal refuses it too, with run()'s own text",
        )
    )

    # PARITY: on every frozen fixture world, receipt_refusal over the LATEST file (the receipt object run() reads) is None exactly when run() admits the push. run() adds only the behind-base fetch, which these worlds (no remote) never trip. The per-tree reader is excluded by design (DIVERGENCE above).
    admitted = []
    for name in sorted(GM.FIXTURES):
        w = _world(name)
        rc = drive(w, V2_PUSH)[0]
        why = _refusal_latest(w)
        cases.append(
            (
                rc == 0,
                why is None,
                "PARITY %s: receipt_refusal agrees with run() (rc=%d)" % (name, rc),
            )
        )
        if why is None:
            admitted.append(name)
    print(
        "  receipt_refusal admitted %d of %d fixture worlds: %s"
        % (len(admitted), len(GM.FIXTURES), ", ".join(admitted))
    )
    cases.append((True, len(GM.FIXTURES) > 10, "PARITY: the sweep saw the fixture set"))

    # READER SWEEP (5429d717.2): each world's latest receipt filed as the per-tree copy for its HEAD tree. Where that copy is admissible read_receipt's verdict must be the latest-file verdict, word for word; where it is not, read_receipt must refuse it as not admissible rather than read past it.
    # WHICH WORLD IS WHICH IS FROZEN HERE BY NAME (review 96b512e4.3), read off the FIXTURES table rather than recomputed with the reader's own predicate, so an error in that predicate shows as a world in the wrong group: push-narrowed is not whole, push-wrong-tree and push-advance-forged name another tree, push-no-receipt writes none. ALL THREE GROUPS ARE NAMED, the admissible one included (review 7f22f490.5): a world added to or dropped from FIXTURES fails the partition case below until this table names it, so the 14/3/1 split is pinned rather than derived from the fixture count.
    sweep_admissible = {
        "push-dropped-unverified",
        "push-dropped-verified",
        "push-green",
        "push-red-carried",
        "push-red-finding-carried",
        "push-red-finding-new",
        "push-red-stale",
        "push-red-unnamed",
        "push-v1-receipt",
        "push-v2-carried-ok",
        "push-v2-carried-red",
        "push-v2-carried-red-flipped",
        "push-v2-carried-red-honest",
        "push-v2-carried-stale-input",
    }
    sweep_inadmissible = {"push-narrowed", "push-wrong-tree", "push-advance-forged"}
    sweep_absent = {"push-no-receipt"}
    cases.append(
        (
            sorted(GM.FIXTURES),
            sorted(sweep_admissible | sweep_inadmissible | sweep_absent),
            "READER SWEEP: the three named groups are exactly the fixture set",
        )
    )
    cases.append(
        (
            (14, 3, 1),
            (len(sweep_admissible), len(sweep_inadmissible), len(sweep_absent)),
            "READER SWEEP: the named groups hold 14/3/1 and do not overlap",
        )
    )
    same = misfiled_n = absent = 0
    for name in sorted(GM.FIXTURES):
        w = _world(name)
        latest_w = w / GM.RECEIPT_REL
        if name in sweep_absent or not latest_w.is_file():
            absent += 1
            cases.append(
                (GM.NO_RECEIPT, _refusal_at(w), "READER SWEEP %s: no receipt reads as none" % name)
            )
            continue
        tree_w = _head_tree(w)
        doc = json.loads(latest_w.read_text(encoding="utf-8"))
        copy = w / GM.RECEIPT_ARCHIVE_REL / ("%s.json" % tree_w)
        copy.parent.mkdir(parents=True, exist_ok=True)
        copy.write_text(json.dumps(doc), encoding="utf-8")
        via = _refusal_at(w)
        if name in sweep_admissible:
            same += 1
            cases.append(
                (
                    _refusal_latest(w),
                    via,
                    "READER SWEEP %s: the per-tree copy gives the latest-file verdict" % name,
                )
            )
        else:
            misfiled_n += 1
            cases.append(
                (
                    True,
                    via is not None and "not admissible" in via,
                    "READER SWEEP %s: an inadmissible per-tree copy is refused" % name,
                )
            )
    print(
        "  reader sweep: %d admissible copies matched, %d inadmissible refused, %d without a receipt"
        % (same, misfiled_n, absent)
    )
    # The exact split (review 96b512e4.4), so a regression that moves a world between the groups fails here even if each world's own case were somehow skipped.
    want_same = len(sweep_admissible)
    cases.append(
        (
            (want_same, len(sweep_inadmissible), len(sweep_absent)),
            (same, misfiled_n, absent),
            "READER SWEEP: %d admissible, %d inadmissible, %d without a receipt"
            % (want_same, len(sweep_inadmissible), len(sweep_absent)),
        )
    )
    cases.append((True, want_same > 10, "READER SWEEP: most worlds produced an admissible copy"))


test_receipt_refusal()
test_failfast_skips_refused()
test_v2_carried_hash_match_allows()
test_v2_planted_input_change_refuses()
test_v2_carried_red_never_green()
test_v1_receipt_refused()
test_v2_whole_tree_carry()
test_v2_name_inputs()
test_v2_helpers()


# --- a gate carried from a SIGNED CI RECEIPT (PLAN-two-track-merge-dev R4) ---------------------
# The v2 "ok" world, re-pointed: the pushed receipt carries check:fx from `ci-<tree A>`, the CI prior scripts/ci-runner/ci-receipt.ts writes, and the local archived origin is removed so only the CI arm can admit it. Driven IN-PROCESS through GM so the stub verifier stands in for gh, and so check:ci-guard-mutations, which swaps GM for a planted copy, sees these cases go red.
CI_SIGNER = GM.CI_ATTESTATION_SPEC["signer_workflow"]


def ci_world(name, verdict="pass"):
    """(root, pushed tree, pushed receipt, raw bytes, raw rel path, attestation map). The map is the stub's view of GitHub: sha256 of the bytes -> (signer workflow, source digest)."""
    root = v2_world(name, "ok")
    cache = root / ".ci" / "cache"
    pushed = json.loads((cache / "prepush-receipt.json").read_text(encoding="utf-8"))
    entry = pushed["gates"][GM.V2_FX]
    tree_a = entry["carriedFrom"]["headTree"]
    sha_a = git_in(root, "rev-parse", "HEAD~1")
    (cache / "receipts" / (tree_a + ".json")).unlink()
    raw = {
        "schema": 1,
        "repo": GM.CI_ATTESTATION_SPEC["repo"],
        "run": {"id": "1", "attempt": "1"},
        "lane": "quality-content",
        "sha": sha_a,
        "tree": tree_a,
        "salt": "fixture-salt",
        "gates": {GM.V2_FX: {"inputHash": entry["inputHash"], "verdict": verdict}},
        "omitted": {},
    }
    data = (json.dumps(raw, indent=2) + "\n").encode("utf-8")
    rel = write_ci_raw(root, tree_a, data)
    entry["carriedFrom"] = {"headTree": "ci-" + tree_a, "head": sha_a, "finishedAt": ""}
    entry["findings"] = []
    (cache / "prepush-receipt.json").write_text(json.dumps(pushed), encoding="utf-8")
    attestations = {hashlib.sha256(data).hexdigest(): (CI_SIGNER, sha_a)}
    return root, pushed["headTree"], pushed, data, rel, attestations


def git_in(root, *a):
    return subprocess.run(
        ["git", *a], cwd=str(root), check=True, capture_output=True, text=True
    ).stdout.strip()


def write_ci_raw(root, tree, data):
    """Stores `data` content-addressed and (re)writes the prior `ci-<tree>.json` to point at it, as `ci-receipt fetch` does."""
    digest = hashlib.sha256(data).hexdigest()
    rel = ".ci/cache/ci-receipts/%s.json" % digest
    (root / rel).parent.mkdir(parents=True, exist_ok=True)
    (root / rel).write_bytes(data)
    prior = {
        "schema": 2,
        "whole": True,
        "origin": "ci",
        "headTree": "ci-" + tree,
        "tree": tree,
        "ciReceipts": [{"lane": "quality-content", "path": rel, "sha256": digest}],
        "gates": {},
    }
    (root / ".ci" / "cache" / "receipts" / ("ci-%s.json" % tree)).write_text(
        json.dumps(prior), encoding="utf-8"
    )
    return rel


def stub_verifier(attestations, calls):
    def verify(data, digest, spec):
        calls.append(digest)
        known = attestations.get(hashlib.sha256(data).hexdigest())
        if known is None:
            return "stub: no attestation covers these bytes"
        if known[0] != spec["signer_workflow"]:
            return "stub: signed by %s" % known[0]
        return "" if known[1] == digest else "stub: source digest differs"

    return verify


def judge(root, tree, receipt, attestations, module=None):
    """`v2_verdict` with the stub verifier in place, on `module` (the guard by default)."""
    mod = GM if module is None else module
    calls: list[Any] = []
    saved = mod.ATTESTATION_VERIFIER
    mod.ATTESTATION_VERIFIER = stub_verifier(attestations, calls)
    try:
        return mod.v2_verdict(str(root), tree, receipt), calls
    finally:
        mod.ATTESTATION_VERIFIER = saved


def planted(mutant):
    """A module object running the guard's source with one MUTANTS entry planted, for the suite's own red-once control."""
    src = GUARD.read_text(encoding="utf-8")
    old, new = GM.MUTANTS[mutant]
    mod = types.ModuleType("broken_" + mutant.replace("-", "_"))
    mod.__file__ = str(GUARD)
    exec(compile(src.replace(old, new), "broken", "exec"), mod.__dict__)
    return mod


def test_ci_receipt_origin():
    root, tree, receipt, data, _rel, att = ci_world("ci-ok")
    why, calls = judge(root, tree, receipt, att)
    cases.append(("", why, "CI ORIGIN: a carry from a verified CI receipt is admitted"))
    cases.append((1, len(calls), "CI ORIGIN: and the receipt was verified exactly once"))
    memo: dict[Any, Any] = {}
    stub_calls: list[Any] = []
    saved = GM.ATTESTATION_VERIFIER
    GM.ATTESTATION_VERIFIER = stub_verifier(att, stub_calls)
    try:
        first = GM.attested(data, receipt["gates"][GM.V2_FX]["carriedFrom"]["head"], memo)
        second = GM.attested(data, receipt["gates"][GM.V2_FX]["carriedFrom"]["head"], memo)
    finally:
        GM.ATTESTATION_VERIFIER = saved
    cases.append(
        (
            ("", "", 1),
            (first, second, len(stub_calls)),
            "CI ORIGIN: verification is memoized per sha256",
        )
    )

    # Byte-altered in place: the file no longer hashes to its own name.
    root2, tree2, receipt2, data2, rel2, att2 = ci_world("ci-altered-in-place")
    (root2 / rel2).write_bytes(data2.replace(b'"attempt": "1"', b'"attempt": "2"'))
    why, _ = judge(root2, tree2, receipt2, att2)
    cases.append(
        (
            True,
            "check:fx" in why and "field sha256" in why,
            "CI ORIGIN: a byte-altered receipt is refused, field sha256 (got %r)" % why,
        )
    )

    # Byte-altered and re-filed consistently under its new hash: only the attestation can tell.
    root3, tree3, receipt3, data3, _rel3, att3 = ci_world("ci-altered-refiled")
    tree_a = receipt3["gates"][GM.V2_FX]["carriedFrom"]["headTree"][3:]
    write_ci_raw(root3, tree_a, data3.replace(b'"attempt": "1"', b'"attempt": "2"'))
    why, _ = judge(root3, tree3, receipt3, att3)
    cases.append(
        (
            True,
            "field attestation" in why and "no attestation" in why,
            "CI ORIGIN: a re-filed altered receipt is refused, field attestation (got %r)" % why,
        )
    )

    # Signed by another workflow.
    root4, tree4, receipt4, data4, _rel4, att4 = ci_world("ci-other-signer")
    digest4 = hashlib.sha256(data4).hexdigest()
    att4[digest4] = (GM.GH_REPO + "/.github/workflows/other.yml", att4[digest4][1])
    why, _ = judge(root4, tree4, receipt4, att4)
    cases.append(
        (
            True,
            "field attestation" in why and "other.yml" in why,
            "CI ORIGIN: a receipt signed by another workflow is refused (got %r)" % why,
        )
    )

    # Attested, but the CI verdict is fail.
    root5, tree5, receipt5, _data5, _rel5, att5 = ci_world("ci-fail", verdict="fail")
    why, _ = judge(root5, tree5, receipt5, att5)
    cases.append(
        (
            True,
            "field verdict" in why,
            "CI ORIGIN: a CI origin whose verdict is fail is refused (got %r)" % why,
        )
    )

    # No prior at all, and a prior naming a gate no receipt holds.
    root6, tree6, receipt6, _d6, _r6, att6 = ci_world("ci-no-prior")
    (root6 / ".ci" / "cache" / "receipts" / ("ci-%s.json" % tree_of(receipt6))).unlink()
    why, _ = judge(root6, tree6, receipt6, att6)
    cases.append(
        (True, "field ciReceipts" in why, "CI ORIGIN: a missing CI prior is refused (got %r)" % why)
    )
    root7, tree7, receipt7, data7, _r7, att7 = ci_world("ci-other-gate")
    other = data7.replace(b'"check:fx"', b'"check:not-fx"')
    write_ci_raw(root7, tree_of(receipt7), other)
    att7[hashlib.sha256(other).hexdigest()] = att7[hashlib.sha256(data7).hexdigest()]
    why, _ = judge(root7, tree7, receipt7, att7)
    cases.append(
        (
            True,
            "field gates" in why,
            "CI ORIGIN: a carry no attested CI receipt holds is refused (got %r)" % why,
        )
    )

    # The real verifier with no gh on PATH: unknown is a refusal, not a pass.
    saved_path = os.environ.get("PATH", "")
    os.environ["PATH"] = str(root)
    try:
        real = GM.gh_attestation_verifier(
            data, receipt["gates"][GM.V2_FX]["carriedFrom"]["head"], GM.CI_ATTESTATION_SPEC
        )
    finally:
        os.environ["PATH"] = saved_path
    cases.append(
        (
            True,
            "gh is not installed" in real,
            "CI ORIGIN: the real verifier with no gh refuses with the install line (got %r)" % real,
        )
    )

    # A receipt for another tree, another repository, and a prior naming a path outside the content-addressed store: each refused by its own field. Each altered receipt is re-filed under its new hash and attested, so only the named check can refuse it.
    def refiled(name, edit):
        r, t, rcpt, d, _rl, at = ci_world(name)
        doc = json.loads(d.decode("utf-8"))
        edit(doc)
        altered = (json.dumps(doc, indent=2) + "\n").encode("utf-8")
        write_ci_raw(r, tree_of(rcpt), altered)
        at[hashlib.sha256(altered).hexdigest()] = at[hashlib.sha256(d).hexdigest()]
        return judge(r, t, rcpt, at)[0], (r, t, rcpt, at)

    why, _w = refiled("ci-other-tree", lambda doc: doc.update(tree="0" * 40))
    cases.append(
        (
            True,
            "field tree" in why,
            "CI ORIGIN: a receipt judging another tree is refused (got %r)" % why,
        )
    )
    why, _w = refiled("ci-other-repo", lambda doc: doc.update(repo="someone/else"))
    cases.append(
        (
            True,
            "field repo" in why,
            "CI ORIGIN: a receipt for another repository is refused (got %r)" % why,
        )
    )
    root8, tree8, receipt8, _d8, _r8, att8 = ci_world("ci-foreign-path")
    prior8 = root8 / ".ci" / "cache" / "receipts" / ("ci-%s.json" % tree_of(receipt8))
    doc8 = json.loads(prior8.read_text(encoding="utf-8"))
    doc8["ciReceipts"][0]["path"] = "../../../etc/passwd"
    prior8.write_text(json.dumps(doc8), encoding="utf-8")
    why, _ = judge(root8, tree8, receipt8, att8)
    cases.append(
        (
            True,
            "field ciReceipts.path" in why,
            "CI ORIGIN: a receipt path outside .ci/cache/ci-receipts is refused (got %r)" % why,
        )
    )

    # The real verifier's retry: a 5xx is retried and then admitted, a 4xx answers at once, a missing import is a refusal and not a raise.
    sha_head = receipt["gates"][GM.V2_FX]["carriedFrom"]["head"]

    def verifier_with(answers):
        runs: list[Any] = []

        def fake_run(argv, **_kw):
            runs.append(argv)
            code, err = answers[min(len(runs), len(answers)) - 1]
            return subprocess.CompletedProcess(argv, code, "", err)

        with (
            mock.patch.object(subprocess, "run", fake_run),
            mock.patch.object(time, "sleep", return_value=None),
        ):
            return GM.gh_attestation_verifier(data, sha_head, GM.CI_ATTESTATION_SPEC), len(runs)

    cases.append(
        (
            ("", 2),
            verifier_with([(1, "gh: Server Error (HTTP 502)"), (0, "")]),
            "CI ORIGIN: the real verifier retries a 5xx and admits the second answer",
        )
    )
    got, ran = verifier_with([(1, "gh: Not Found (HTTP 404)"), (0, "")])
    cases.append(
        (
            (True, 1),
            ("exited 1" in got, ran),
            "CI ORIGIN: the real verifier does not retry a 4xx (got %r)" % got,
        )
    )
    saved_retry = GM._gh_retry

    def no_import():
        raise ImportError("planted")

    GM._gh_retry = no_import
    try:
        got = GM.gh_attestation_verifier(data, sha_head, GM.CI_ATTESTATION_SPEC)
    except ImportError as exc:
        got = "RAISED %s" % exc
    finally:
        GM._gh_retry = saved_retry
    cases.append(
        (
            True,
            "could not be imported" in got,
            "CI ORIGIN: a missing gh_retry is a refusal, not a raise (got %r)" % got,
        )
    )

    # THE MUTANT, red once: with the verification arm off, the re-filed and the other-signer receipts are admitted.
    broken = planted("ci-verification-off")
    cases.append(
        (
            "",
            judge(root3, tree3, receipt3, att3, broken)[0],
            "CI MUTANT ci-verification-off: the re-filed altered receipt is admitted",
        )
    )
    cases.append(
        (
            "",
            judge(root4, tree4, receipt4, att4, broken)[0],
            "CI MUTANT ci-verification-off: the other signer is admitted",
        )
    )
    cases.append(
        (
            "",
            judge(root, tree, receipt, att, broken)[0],
            "CI MUTANT CONTROL: the verified world stays admitted",
        )
    )

    # The writer and the guard name one signer: ci-receipt.ts ATTESTATION_SPEC holds both strings.
    writer = (REPO / "scripts" / "ci-runner" / "ci-receipt.ts").read_text(encoding="utf-8")
    cases.append(
        (
            True,
            "repo: WK_GH_REPO," in writer
            and "signerWorkflow: `${WK_GH_REPO}%s`" % CI_SIGNER[len(GM.GH_REPO) :] in writer
            and CI_SIGNER.startswith(GM.GH_REPO + "/"),
            "CI ORIGIN: scripts/ci-runner/ci-receipt.ts ATTESTATION_SPEC names the guard's repo and signer",
        )
    )


def tree_of(receipt):
    return receipt["gates"][GM.V2_FX]["carriedFrom"]["headTree"][3:]


test_ci_receipt_origin()


def test_backup_refs():
    """BOX G5 OF PLAN-local-first-delivery: the shared backup-ref cases (`_backup_push.CASES`), each in a console-shaped checkout with no receipt, so every push the predicate does not admit is refused here."""
    bp = importlib.import_module("rediacc_hooks.guards._backup_push")
    worlds = {}
    for pinned in (True, False):
        root = tempfile.mkdtemp(dir=RUN_TMP)
        for argv in (
            ["init", "-q", "-b", "0827-1"],
            ["config", "user.email", "p@example.invalid"],
            ["config", "user.name", "p"],
            ["commit", "-q", "--allow-empty", "-m", "base"],
        ):
            subprocess.run(["git", "-C", root, *argv], capture_output=True, check=True)
        worlds[pinned] = bp.plant(root, pinned=pinned)
    for label, command, pinned, admitted in bp.CASES:
        root = worlds[pinned]
        rc = _guard_run(
            GUARD_ARGV,
            input=json.dumps({"tool_input": {"command": command}}),
            capture_output=True,
            text=True,
            cwd=root,
            env=dict(os.environ, CLAUDE_PROJECT_DIR=root),
            check=False,
        ).returncode
        cases.append((0 if admitted else 2, rc, label))


test_backup_refs()


# --- two trees of one repository: each push judged in its own tree (PLAN-two-track-merge-dev LT6) ----------
# The landing tree holds the PR branch beside the main checkout, which holds the development branch: two linked trees of one repository, one git common directory, each with its own .ci/cache. Before LT6 a push typed in the landing tree returned ALLOW because its toplevel was not CLAUDE_PROJECT_DIR. Every case here keeps CLAUDE_PROJECT_DIR on the main checkout and moves only the payload's cwd or a `-C`, the way the harness sends a command typed in the other tree.
MUTANT_RUNNER = (
    "import sys; sys.path.insert(0, %r)\n"
    "from rediacc_hooks import hookio\n"
    "src = open(%r, encoding='utf-8').read()\n"
    "old, new = %r\n"
    "import ast\n"
    "cut = [n for n in ast.parse(src).body if isinstance(n, ast.Assign)"
    " and any(isinstance(t, ast.Name) and t.id in ('DEFECT', 'MUTANTS') for t in n.targets)]\n"
    "outside = '\\n'.join(l for i, l in enumerate(src.split('\\n'), 1)"
    " if not any(n.lineno <= i <= (n.end_lineno or n.lineno) for n in cut))\n"
    "assert outside.count(old) == 1, 'the mutant must name exactly one line outside its declaration'\n"
    "ns = {'__name__': 'broken', '__file__': %r}\n"
    "exec(compile(src.replace(old, new), 'broken', 'exec'), ns)\n"
    "ev = hookio.Event(sys.stdin.read())\n"
    "rc = ns['run'](ev)\n"
    "sys.stderr.write(ev.result(rc)[2])\n"
    "sys.exit(rc)\n"
)


def drive_tree(project, tree, cmd, mutant=None):
    """`(rc, stderr)` of `cmd` typed in `tree` while the session's project is `project`; `mutant` names one of the guard's MUTANTS to plant in a copy."""
    if mutant is None:
        argv = GUARD_ARGV
    else:
        argv = [
            sys.executable,
            "-c",
            MUTANT_RUNNER % (str(GUARD.parents[2]), str(GUARD), GM.MUTANTS[mutant], str(GUARD)),
        ]
    proc = _guard_run(
        argv,
        input=json.dumps({"tool_input": {"command": cmd}, "cwd": str(tree)}),
        capture_output=True,
        text=True,
        cwd=str(project),
        env=dict(os.environ, CLAUDE_PROJECT_DIR=str(project)),
        check=False,
    )
    return proc.returncode, proc.stderr


def linked_tree(main, path, branch, start="HEAD"):
    """A linked tree of `main` at `path` on a new `branch`: one common git directory, its own HEAD and its own .ci/cache."""
    g(main, "worktree", "add", "-q", "-b", branch, str(path), start)
    return path


def two_tree_cases():
    """LT6: a push typed in the landing tree is refused without that tree's receipt and admitted with it."""
    tw = pathlib.Path(tempfile.mkdtemp(dir=RUN_TMP))
    dev = tw / "console"
    subprocess.run(["git", "init", "-q", "-b", "1120-2", str(dev)], check=True, capture_output=True)
    g(dev, "config", "user.email", "p@example.invalid")
    g(dev, "config", "user.name", "p")
    (dev / "base.txt").write_text("base\n", encoding="utf-8")
    GM._write_fixture_lock(dev)
    g(dev, "add", "-A")
    g(dev, "commit", "-qm", "base")
    landing = linked_tree(dev, tw / "console-landing", "1120-1")
    (landing / "pr.txt").write_text("pr\n", encoding="utf-8")
    g(landing, "add", "--", "pr.txt")
    g(landing, "commit", "-qm", "pr work")
    push = "git push origin 1120-1"
    via_c = "git -C %s push origin 1120-1" % landing
    # The main checkout holds a whole, green receipt for ITS tree; the landing tree holds none yet. No `origin` remote, so the base check stands aside and the receipt is the only thing judged.
    plant_green(dev)
    rc, err = drive_tree(dev, landing, push)
    cases.append(
        (2, rc, "TWO TREES: a push typed in the landing tree with no receipt of its own is refused")
    )
    cases.append(
        (
            True,
            "no local gate run has judged this tree" in err,
            "TWO TREES: and the refusal names the missing receipt",
        )
    )
    cases.append(
        (
            2,
            drive_tree(dev, dev, via_c)[0],
            "TWO TREES: `git -C <landing>` from the main checkout is judged in the landing tree",
        )
    )
    cases.extend(
        (
            0,
            drive_tree(dev, landing, push, mutant=name)[0],
            "TWO TREES MUTANT %s: the refusal flips to allowed" % name,
        )
        for name in ("sibling-tree-waved", "sibling-judged-as-project")
    )
    # The main checkout's receipt copied into the landing tree names the main checkout's tree, not the landing tree's HEAD, so it vouches for nothing there.
    (landing / ".ci" / "cache").mkdir(parents=True, exist_ok=True)
    shutil.copy(
        dev / ".ci" / "cache" / "prepush-receipt.json",
        landing / ".ci" / "cache" / "prepush-receipt.json",
    )
    cases.append(
        (
            2,
            drive_tree(dev, landing, push)[0],
            "TWO TREES: the other tree's receipt does not vouch for the landing tree's HEAD",
        )
    )
    plant_green(landing)
    cases.append(
        (
            0,
            drive_tree(dev, landing, push)[0],
            "TWO TREES: the landing tree's own receipt admits its push",
        )
    )
    cases.append(
        (
            0,
            drive_tree(dev, dev, via_c)[0],
            "TWO TREES: and admits the same push through `git -C <landing>`",
        )
    )
    # CONTROL: the main checkout is still judged by its own receipt, whatever the landing tree holds.
    (dev / ".ci" / "cache" / "prepush-receipt.json").unlink()
    cases.append(
        (
            2,
            drive_tree(dev, dev, "git push origin 1120-2")[0],
            "TWO TREES CONTROL: the main checkout without its receipt is refused",
        )
    )
    plant_green(dev)
    cases.append(
        (
            0,
            drive_tree(dev, dev, "git push origin 1120-2")[0],
            "TWO TREES CONTROL: and admitted with it",
        )
    )
    # CONTROL: a repository with another common git directory is still another repository's push, even beside the two trees.
    other = tw / "other"
    subprocess.run(
        ["git", "init", "-q", "-b", "1120-1", str(other)], check=True, capture_output=True
    )
    cases.append(
        (
            0,
            drive_tree(dev, other, push)[0],
            "TWO TREES CONTROL: an independent repository beside them stays its own",
        )
    )
    cases.append(
        (
            0,
            drive_tree(dev, dev, "git -C %s push origin 1120-1" % other)[0],
            "TWO TREES CONTROL: and so does `git -C` into it",
        )
    )
    shutil.rmtree(tw, ignore_errors=True)


two_tree_cases()

# --- behind-base for both trees (PLAN-two-track-merge-dev LT7, serving RB3) -------------------------------
# A bare origin, the main checkout on the development branch, the landing tree on the PR branch, and a mover clone that rebase-merges the PR branch into main the way GitHub's `--rebase` does: new shas, the same patches.
_WL_REBASE = importlib.util.spec_from_file_location(
    "wl_rebase", REPO / ".claude" / "hooks" / "stop" / "wl_rebase.py"
)
if _WL_REBASE is None or _WL_REBASE.loader is None:
    _abort("%s: .claude/hooks/stop/wl_rebase.py is missing" % __file__)
wl_rebase = importlib.util.module_from_spec(_WL_REBASE)
# Registered before it runs: its frozen dataclass looks its own module up in sys.modules.
sys.modules["wl_rebase"] = wl_rebase
_WL_REBASE.loader.exec_module(wl_rebase)


def both_tree_behind_cases():
    """LT7: the PR branch and the development branch are each judged against origin/main from their own tree; a rebase-merged parent reads absorbed."""
    bb = pathlib.Path(tempfile.mkdtemp(dir=RUN_TMP))
    origin_git = bb / "origin.git"
    dev = bb / "console"
    mover_tree = bb / "mover"
    subprocess.run(
        ["git", "init", "-q", "--bare", "-b", "main", str(origin_git)],
        check=True,
        capture_output=True,
    )
    subprocess.run(["git", "init", "-q", "-b", "main", str(dev)], check=True, capture_output=True)
    g(dev, "config", "user.email", "p@example.invalid")
    g(dev, "config", "user.name", "p")
    g(dev, "remote", "add", "origin", str(origin_git))
    (dev / "base.txt").write_text("base\n", encoding="utf-8")
    GM._write_fixture_lock(dev)
    g(dev, "add", "-A")
    g(dev, "commit", "-qm", "base")
    g(dev, "push", "-q", "origin", "main")
    g(dev, "fetch", "-q", "origin")
    cut = g(dev, "rev-parse", "HEAD")
    # The PR branch: two commits, pushed. The development branch is cut from its tip and adds one of its own; the PR branch then lives only in the landing tree.
    g(dev, "checkout", "-qb", "1120-1")
    for i in range(2):
        (dev / ("pr-%d.txt" % i)).write_text("pr %d\n" % i, encoding="utf-8")
        g(dev, "add", "-A")
        g(dev, "commit", "-qm", "pr %d" % i)
    g(dev, "push", "-q", "origin", "1120-1")
    g(dev, "checkout", "-qb", "1120-2")
    (dev / "dev.txt").write_text("dev\n", encoding="utf-8")
    g(dev, "add", "--", "dev.txt")
    g(dev, "commit", "-qm", "dev work")
    landing = bb / "console-landing"
    g(dev, "worktree", "add", "-q", str(landing), "1120-1")
    # main moves on origin before the merge, so the PR branch in the landing tree is behind.
    subprocess.run(
        ["git", "clone", "-q", str(origin_git), str(mover_tree)], check=True, capture_output=True
    )
    g(mover_tree, "config", "user.email", "q@example.invalid")
    g(mover_tree, "config", "user.name", "q")
    (mover_tree / "main-0.txt").write_text("m\n", encoding="utf-8")
    g(mover_tree, "add", "-A")
    g(mover_tree, "commit", "-qm", "main moves")
    g(mover_tree, "push", "-q", "origin", "main")
    plant_green(landing)
    rc, err = drive_tree(dev, landing, "git push --force-with-lease origin 1120-1")
    cases.append(
        (2, rc, "BOTH TREES: the PR branch in the landing tree, behind origin/main, is refused")
    )
    cases.append(
        (
            True,
            "1120-1" in err and "1 commit(s) behind" in err,
            "BOTH TREES: the refusal names the PR branch and counts it behind",
        )
    )
    # The PR branch is rebased and rebase-merged: main now carries copies of its two commits under new shas.
    g(mover_tree, "fetch", "-q", "origin", "1120-1")
    g(mover_tree, "checkout", "-q", "-b", "pr", "FETCH_HEAD")
    g(mover_tree, "rebase", "-q", "main")
    g(mover_tree, "checkout", "-q", "main")
    g(mover_tree, "merge", "-q", "--ff-only", "pr")
    g(mover_tree, "push", "-q", "origin", "main")
    plant_green(dev)
    push = "git push origin 1120-2"
    rc, err = drive_tree(dev, dev, push)
    cases.append(
        (
            2,
            rc,
            "BOTH TREES: the development branch after the PR's rebase-merge is refused (CI judges ancestry)",
        )
    )
    cases.append(
        (True, "absorbed" in err, "BOTH TREES: the rebase-merged parent's copies are read absorbed")
    )
    cases.append(
        (
            True,
            "1 commit(s) behind" in err and "2 more absorbed" in err,
            "BOTH TREES: the main commit before the merge reads behind, the two copies absorbed",
        )
    )
    cases.append(
        (
            True,
            ci_recipe("1120-2") in err,
            "BOTH TREES: the refusal prints CI's REBASE LOCALLY recipe verbatim",
        )
    )
    cases.append(
        (
            True,
            all(line in err for line in GM.REBASE_PROOF if line.strip()),
            "BOTH TREES: and RB4's post-rebase proof",
        )
    )
    # The proof's commands are the lease block's (RB2), word for word, so the two cannot drift apart unnoticed.
    commands = [line for line in GM.REBASE_PROOF if line.startswith("    ")]
    cases.append(
        (
            True,
            len(commands) == 2 and all(line + "\n" in wl_rebase.REBASE_RECIPE for line in commands),
            "BOTH TREES: each REBASE_PROOF command is a line of wl_rebase.REBASE_RECIPE",
        )
    )
    # The guard's split and RB1's lease reader agree on the same repository.
    head = g(dev, "rev-parse", "HEAD")
    rb1 = wl_rebase.behind_base(dev, head, cut, "main")
    cases.append(
        (
            True,
            (rb1.state, rb1.behind, rb1.absorbed) == ("behind", 1, 2)
            and GM.base_split(str(dev), head, "origin/main") == (1, 2),
            "BOTH TREES: base_split equals RB1's reader, behind 1 and absorbed 2",
        )
    )
    cases.append(
        (
            True,
            "absorbed" not in drive_tree(dev, dev, push, mutant="absorbed-read-behind")[1],
            "BOTH TREES MUTANT absorbed-read-behind: the absorbed reading is gone",
        )
    )
    # Absorbed only: the development branch rebased onto the main commit before the merge, so every base commit it lacks is a copy of one of its own.
    g(dev, "rebase", "-q", g(dev, "rev-parse", "origin/main~2"))
    plant_green(dev)
    head = g(dev, "rev-parse", "HEAD")
    rc, err = drive_tree(dev, dev, push)
    cases.append((2, rc, "BOTH TREES: an absorbed-only development branch is still refused"))
    cases.append(
        (
            True,
            "ABSORBED" in err
            and "every one of the 2 commit(s)" in err
            and "behind origin/main" not in err,
            "BOTH TREES: and reads ABSORBED with nothing behind",
        )
    )
    cases.append(
        (
            False,
            "ABSORBED" in drive_tree(dev, dev, push, mutant="absorbed-read-behind")[1],
            "BOTH TREES MUTANT absorbed-read-behind: the absorbed-only branch reads behind",
        )
    )
    rb1 = wl_rebase.behind_base(dev, head, cut, "main")
    cases.append(
        (
            True,
            (rb1.state, rb1.absorbed) == ("absorbed", 2)
            and GM.base_split(str(dev), head, "origin/main") == (0, 2),
            "BOTH TREES: RB1's reader reads it absorbed too",
        )
    )
    # CONTROL: at the base, the development branch is admitted.
    g(dev, "rebase", "-q", "origin/main")
    plant_green(dev)
    rc, err = drive_tree(dev, dev, push)
    cases.append(
        (0, rc, "BOTH TREES CONTROL: the development branch on top of origin/main is admitted")
    )
    cases.append((False, "REBASE LOCALLY" in err, "BOTH TREES CONTROL: and prints no recipe"))
    shutil.rmtree(bb, ignore_errors=True)


both_tree_behind_cases()


# --- lease branches against the lease's base (PLAN-two-track-merge-dev RB3) -------------------------------
# A bare origin, a main checkout on the live branch, and a lease below its `.claude/worktrees/` cut detached at the live tip with the record the lease verb writes (`cut_from` names the live branch). A mover clone moves the live branch on origin after the cut, so the lease is behind its base while it still contains main.
def lease_branch_cases():
    """RB3: a push typed in a lease tree is judged against RB1's base, the branch the lease was cut from while origin carries it, else main."""
    lb = pathlib.Path(os.path.realpath(tempfile.mkdtemp(dir=RUN_TMP)))
    origin_git = lb / "origin.git"
    main = lb / "console"
    mover_tree = lb / "mover"
    live = "1121-9"
    subprocess.run(
        ["git", "init", "-q", "--bare", "-b", "main", str(origin_git)],
        check=True,
        capture_output=True,
    )
    subprocess.run(["git", "init", "-q", "-b", "main", str(main)], check=True, capture_output=True)
    g(main, "config", "user.email", "p@example.invalid")
    g(main, "config", "user.name", "p")
    g(main, "remote", "add", "origin", str(origin_git))
    (main / "base.txt").write_text("base\n", encoding="utf-8")
    GM._write_fixture_lock(main)
    g(main, "add", "-A")
    g(main, "commit", "-qm", "base")
    g(main, "push", "-q", "origin", "main")
    g(main, "checkout", "-qb", live)
    (main / "live.txt").write_text("live\n", encoding="utf-8")
    g(main, "add", "--", "live.txt")
    g(main, "commit", "-qm", "live work")
    g(main, "push", "-q", "origin", live)
    tip = g(main, "rev-parse", "HEAD")
    lease = main / ".claude" / "worktrees" / "lease-rb3"
    g(main, "worktree", "add", "-q", "--detach", str(lease), tip)
    records = main / ".git" / GM.LEASE_RECORD_DIR
    records.mkdir(parents=True, exist_ok=True)
    record = {"id": "lease-rb3", "path": str(lease), "cut_from": live, "base": {".": tip}}
    (records / "lease-rb3.json").write_text(json.dumps(record), encoding="utf-8")
    g(lease, "config", "user.email", "w@example.invalid")
    g(lease, "config", "user.name", "w")
    (lease / "lease.txt").write_text("lease\n", encoding="utf-8")
    g(lease, "add", "--", "lease.txt")
    g(lease, "commit", "-qm", "lease work")
    got = GM.lease_of(str(lease))
    cases.append(
        (
            True,
            got is not None and got[0] == "lease-rb3" and (got[1] or {}).get("cut_from") == live,
            "LEASE: lease_of reads the lease tree's record",
        )
    )
    cases.append((None, GM.lease_of(str(main)), "LEASE CONTROL: the main checkout is no lease"))
    # The live branch moves on origin after the cut.
    subprocess.run(
        ["git", "clone", "-q", "-b", live, str(origin_git), str(mover_tree)],
        check=True,
        capture_output=True,
    )
    g(mover_tree, "config", "user.email", "q@example.invalid")
    g(mover_tree, "config", "user.name", "q")
    (mover_tree / "moved.txt").write_text("moved\n", encoding="utf-8")
    g(mover_tree, "add", "-A")
    g(mover_tree, "commit", "-qm", "live branch moves")
    g(mover_tree, "push", "-q", "origin", live)
    cases.append(
        (
            (live, ""),
            GM.lease_base(str(lease), record),
            "LEASE: the base is the branch the lease was cut from while origin carries it",
        )
    )
    plant_green(lease)
    to_live = "git push origin HEAD:%s" % live
    rc, err = drive_tree(main, lease, to_live)
    cases.append((2, rc, "LEASE: a lease behind the branch it was cut from is refused"))
    cases.append(
        (
            True,
            "lease lease-rb3" in err and "1 commit(s) behind origin/%s" % live in err,
            "LEASE: the refusal names the lease and counts it behind its own base",
        )
    )
    cases.append(
        (
            True,
            "/branch-rebase %s" % live in err
            and "rebase-proof <that snapshot> origin/%s" % live in err,
            "LEASE: the recipe and the proof name the lease's base, not main",
        )
    )
    cases.append(
        (
            True,
            "(branch: %s)" % live in err and "(branch: %s (lease" % live not in err,
            "LEASE: the recipe names the pushed branch, not the decorated label",
        )
    )
    cases.append(
        (
            True,
            "CI's Quality / Branch step refuses exactly this" not in err,
            "LEASE: the refusal does not claim CI judges the lease against its own base",
        )
    )
    cases.append(
        (
            0,
            drive_tree(main, lease, to_live, mutant="lease-branch-dropped")[0],
            "LEASE MUTANT lease-branch-dropped: judged against main alone, the trailing lease is admitted",
        )
    )
    # A branch of any name pushed from a lease is judged, not only MMDD-N.
    scratch = "git push origin HEAD:scratch-rb3"
    cases.append(
        (
            2,
            drive_tree(main, lease, scratch)[0],
            "LEASE: a non-MMDD-N branch pushed from a lease is judged too",
        )
    )
    cases.append(
        (
            0,
            drive_tree(main, lease, scratch, mutant="lease-branch-dropped")[0],
            "LEASE MUTANT lease-branch-dropped: the non-MMDD-N lease branch goes unjudged",
        )
    )
    # CONTROL: the same lease rebased onto its base is admitted.
    g(lease, "fetch", "-q", "origin", live)
    g(lease, "rebase", "-q", "FETCH_HEAD")
    plant_green(lease)
    rc, err = drive_tree(main, lease, to_live)
    cases.append((0, rc, "LEASE CONTROL: the lease at its base is admitted"))
    cases.append((False, "REBASE LOCALLY" in err, "LEASE CONTROL: and prints no recipe"))
    # Once the live branch is merged and deleted on origin, the base is main.
    g(mover_tree, "push", "-q", "origin", "--delete", live)
    cases.append(
        (
            (GM.BASE, ""),
            GM.lease_base(str(lease), record),
            "LEASE: once origin no longer carries the cut-from branch, the base is main",
        )
    )
    cases.append(
        (
            0,
            drive_tree(main, lease, to_live)[0],
            "LEASE CONTROL: after the merge, the lease containing main is admitted",
        )
    )
    g(mover_tree, "checkout", "-q", "-b", "m2", "origin/main")
    (mover_tree / "main-moved.txt").write_text("m\n", encoding="utf-8")
    g(mover_tree, "add", "-A")
    g(mover_tree, "commit", "-qm", "main moves")
    g(mover_tree, "push", "-q", "origin", "HEAD:main")
    rc, err = drive_tree(main, lease, to_live)
    cases.append((2, rc, "LEASE: after the merge, a lease behind main is refused"))
    cases.append((True, "behind origin/main" in err, "LEASE: and names origin/main as its base"))
    # A lease tree with no record is judged against main.
    (records / "lease-rb3.json").unlink()
    cases.append(
        (
            True,
            GM.lease_of(str(lease)) == ("lease-rb3", None)
            and GM.lease_base(str(lease), None) == (GM.BASE, ""),
            "LEASE: a lease without a record is judged against main",
        )
    )
    # CANNOT JUDGE: origin unreachable, so whether it still carries the cut-from branch is unknown; warn and allow.
    (records / "lease-rb3.json").write_text(json.dumps(record), encoding="utf-8")
    g(lease, "remote", "set-url", "origin", str(lb / "gone.git"))
    rc, err = drive_tree(main, lease, to_live)
    cases.append((0, rc, "LEASE: an unreachable origin cannot judge and allows"))
    cases.append((True, "cannot judge whether lease lease-rb3" in err, "LEASE: and says so"))
    shutil.rmtree(lb, ignore_errors=True)


lease_branch_cases()


# --- THE RECORD-ONLY ADVANCE PARITY (PLAN-ciquick-gate-contract R1) -------------------------------- plan_advance is driven against scripts/ci-runner/advance-parity.json, the corpus run.ts planAdvance is driven against in its --selftest, so this guard's "ci:quick will advance (record-only)" and the runner's own decision cannot part again: on 2026-11-28 the guard said advance and the runner ran the whole lane four times over three carried verdicts no record lists as a reader. Two plants show the comparison can fail.
def parity_cases():
    # `<carried-reds>` stands for the carry file path in the corpus, so the json inventory does not read the corpus as wiring of that file.
    corpus = json.loads(
        (GUARD.parents[3] / GM.ADVANCE_PARITY_REL)
        .read_text(encoding="utf-8")
        .replace("<carried-reds>", GM.CARRIED_REL)
    )["cases"]

    def verdict(case, plan=None):
        policy = case["policy"]
        records = None
        if policy is not None:
            parsed, error = GM.parse_record_policy(policy)
            records = error if error is not None else parsed
        entries = case.get("entries", {})
        carried = case.get("carried", {})

        def carried_at(tree):
            raw = carried.get(tree)
            return raw if raw is None or isinstance(raw, str) else json.dumps(raw)

        got = (plan or GM.plan_advance)(
            case["receipt"],
            case["headTree"],
            records,
            lambda a, b: case.get("diffs", {}).get("%s..%s" % (a, b), case["paths"]),
            known=set(case["known"]) if "known" in case else None,
            entries_at=lambda t: [tuple(e) for e in entries[t]] if t in entries else None,
            carried_at=carried_at,
            chain_at=lambda _a, _b: case.get("chain"),
        )
        if got["kind"] == "full":
            return {"kind": "full", "code": got["code"]}
        return {"kind": "advance", "readers": got["readers"], "refresh": got["refresh"]}

    codes = {c["expect"].get("code") for c in corpus if c["expect"]["kind"] == "full"}
    cases.append((13, len(codes - {None}), "PARITY: the corpus covers all 13 refusal codes"))
    cases.extend((c["expect"], verdict(c), "PARITY: %s" % c["name"]) for c in corpus)

    def old_rule(receipt, head_tree, records, diff, **kw):
        got = GM.plan_advance(receipt, head_tree, records, diff, **kw)
        if got["kind"] == "advance" and set(got["refresh"]) - set(got["readers"]):
            return {"kind": "full", "code": "unread-carried", "why": ""}
        return got

    incident = next(c for c in corpus if c["name"].startswith("THE 2026-11-28 INCIDENT"))
    cases.append(
        (
            True,
            verdict(incident, old_rule) != incident["expect"],
            "PARITY CONTROL: the pre-R1 lane rule (a carried non-reader runs the lane) fails the incident case",
        )
    )
    real = GM.carry_step_problem
    GM.carry_step_problem = lambda *_a, **_k: None
    try:
        red = {c["name"] for c in corpus if verdict(c) != c["expect"]}
    finally:
        GM.carry_step_problem = real
    cases.append(
        (
            True,
            {
                "a carry-file step touching another path runs the lane",
                "a carry-file removal of a key still red runs the lane",
            }
            <= red,
            "PARITY CONTROL: dropping carry_step_problem (the pre-R1 hint) turns carry-file cases red",
        )
    )


# --- a whole-gate ruling must be a real operator answer (review d9aed0b5.1) -------------------------------------------- STAR_ASKED_RE checks a shape, so a made-up `ASKED:<YYYY-MM-DDTHH:MM>Z` passed it. A `"*"` carry whose ruling minute origin does not carry yet is admitted only when that minute matches an AskUserQuestion answer in this session's transcript. A bare origin on local paths, so no case touches the network.
def star_ruling_cases():
    sw = pathlib.Path(tempfile.mkdtemp(dir=RUN_TMP))
    sorigin, swork, branch = sw / "origin.git", sw / "work", "1129-1"
    subprocess.run(
        ["git", "init", "-q", "--bare", "-b", "main", str(sorigin)], check=True, capture_output=True
    )
    subprocess.run(["git", "init", "-q", "-b", "main", str(swork)], check=True, capture_output=True)
    g(swork, "config", "user.email", "p@example.invalid")
    g(swork, "config", "user.name", "p")
    g(swork, "remote", "add", "origin", str(sorigin))
    (swork / "base.txt").write_text("base\n", encoding="utf-8")
    GM._write_fixture_lock(swork)
    g(swork, "add", "-A")
    g(swork, "commit", "-qm", "base")
    g(swork, "push", "-q", "origin", "main")
    g(swork, "fetch", "-q", "origin")
    g(swork, "checkout", "-qb", branch)
    carried_path = swork / ".ci" / "config" / "carried-reds.json"

    def star_carry(reason):
        carried_path.parent.mkdir(parents=True, exist_ok=True)
        carried_path.write_text(
            json.dumps({"version": 2, "carried": [keyed("*", reason=reason)]}), encoding="utf-8"
        )
        g(swork, "add", "--", str(carried_path))
        g(swork, "commit", "-q", "--allow-empty", "-m", "carry")
        receipt = swork / ".ci" / "cache" / "prepush-receipt.json"
        receipt.parent.mkdir(parents=True, exist_ok=True)
        receipt.write_text(
            json.dumps(
                GM._v2_body(
                    {
                        "headTree": g(swork, "rev-parse", "HEAD^{tree}"),
                        "whole": True,
                        "exitCode": 1,
                        "failed": [TRAILERS],
                        "findings": {TRAILERS: None},
                        "droppedTouched": [],
                    }
                )
            ),
            encoding="utf-8",
        )

    def push(transcript=None):
        doc: dict[str, Any] = {"tool_input": {"command": "git push origin %s" % branch}}
        if transcript:
            doc["transcript_path"] = transcript
        proc = _guard_run(
            GUARD_ARGV,
            input=json.dumps(doc),
            capture_output=True,
            text=True,
            cwd=str(swork),
            env=dict(os.environ, CLAUDE_PROJECT_DIR=str(swork)),
            check=False,
        )
        return proc.returncode, proc.stderr

    # STAR_REASON names ASKED:2026-11-27T15:26Z.
    answered = _edit_suite.transcript("2026-11-27T15:26:30Z", RUN_TMP)
    elsewhere = _edit_suite.transcript("2026-11-27T17:26:30Z", RUN_TMP)
    star_carry(STAR_REASON)
    rc, err = push()
    cases.append(
        (2, rc, "RULING: a new '*' carry with no transcript to prove its minute is refused")
    )
    cases.append(
        (
            True,
            "%s  ASKED:2026-11-27T15:26Z" % TRAILERS in err and "does not prove" in err,
            "RULING: the refusal names the gate and the unproven minute",
        )
    )
    rc, _err = push(elsewhere)
    cases.append((2, rc, "RULING: a transcript whose only answer is two hours off proves nothing"))
    rc, err = push(answered)
    cases.append(
        (
            0,
            rc,
            "RULING CONTROL: the same carry with the operator's answer at that minute is admitted",
        )
    )
    cases.append((True, "CARRIED reds" in err, "RULING CONTROL: and is noted as a carried push"))
    # Once origin carries the entry, a later push (another session, no such answer in its transcript) is not asked to re-prove it.
    g(swork, "push", "-q", "origin", branch)
    rc, _err = push()
    cases.append((0, rc, "RULING: a '*' carry origin's branch already holds needs no new proof"))
    star_carry(STAR_REASON.replace("It emits", "The gate emits"))
    rc, _err = push()
    cases.append((0, rc, "RULING: a reworded reason keeping origin's minute needs no new proof"))
    star_carry(STAR_REASON.replace("2026-11-27T15:26Z", "2026-11-28T09:00Z"))
    rc, _err = push(answered)
    cases.append((2, rc, "RULING: a new minute on an already-carried gate must be proven again"))

    # PURE: the decision, with the proof injected.
    head = {"version": 2, "carried": [keyed("*", reason=STAR_REASON)]}
    cases.append(
        (
            [(TRAILERS, ["2026-11-27T15:26"])],
            GM.unproven_star_rulings(head, [], lambda _r: False),
            "RULING PURE: a '*' carry new to origin with no proof is unproven",
        )
    )
    cases.append(
        (
            [],
            GM.unproven_star_rulings(head, [head], lambda _r: False),
            "RULING PURE: one origin carries is admitted",
        )
    )
    cases.append(
        (
            [],
            GM.unproven_star_rulings(head, [], lambda _r: True),
            "RULING PURE CONTROL: a proven minute is admitted",
        )
    )
    other_gate = {"version": 2, "carried": [keyed("*", gate="check:other", reason=STAR_REASON)]}
    cases.append(
        (
            [(TRAILERS, ["2026-11-27T15:26"])],
            GM.unproven_star_rulings(head, [other_gate], lambda _r: False),
            "RULING PURE: the same minute on ANOTHER gate admits nothing here",
        )
    )
    # Review 47a87f86.1: an origin-held minute must not carry a fabricated new minute in the same reason.
    mixed = {
        "version": 2,
        "carried": [keyed("*", reason=STAR_REASON + " Also ASKED:2026-11-28T09:00Z.")],
    }
    cases.append(
        (
            [(TRAILERS, ["2026-11-28T09:00"])],
            GM.unproven_star_rulings(mixed, [head], lambda _r: False),
            "RULING PURE: a fabricated new minute beside an origin-held one is unproven",
        )
    )
    cases.append(
        (
            [],
            GM.unproven_star_rulings(mixed, [head], lambda r: "2026-11-28T09:00" in r),
            "RULING PURE CONTROL: the new minute, proven on its own, is admitted",
        )
    )
    # Review ba5e3593.1: Python's \d matches every Unicode digit, the TypeScript twins' only ASCII.
    arabic = STAR_REASON.replace("2026-11-27T15:26Z", "\u0662\u0660\u0662\u0666-11-27T15:26Z")
    cases.append(
        (
            ({}, None),
            GM.parse_carried({"version": 2, "carried": [keyed("*", reason=arabic)]}),
            "RULING: a ruling written in non-ASCII digits is no ruling, as in the TypeScript twins",
        )
    )


star_ruling_cases()

parity_cases()


def verdict_controls():
    """Controls for the crash count, the crash summary line and the zero-cases abort (reviews c64fb608.1, 9a81fea9.1)."""

    n, out = _verdict([(0, 0, "ok")], ["guard child crashed rc=1 (boom) on x"])
    cases.append(
        (
            True,
            n == 1 and out == ["  FAIL [crash] guard child crashed rc=1 (boom) on x"],
            "VERDICT: a crashed child fails the run under a crash line",
        )
    )
    n, out = _verdict([(0, 0, "ok")], [])
    cases.append(
        (True, n == 0 and out == [], "VERDICT CONTROL: no crash and no mismatch is a clean run")
    )
    sink = io.StringIO()
    try:
        with contextlib.redirect_stdout(sink), contextlib.redirect_stderr(io.StringIO()):
            _verdict([], [])
        aborted = False
    except SystemExit as exc:
        aborted = exc.code == 1 and ABORTED in sink.getvalue()
    cases.append((True, aborted, "VERDICT: zero cases abort the run with the ABORTED line"))
    before = len(CRASHED)
    sink = io.StringIO()
    with contextlib.redirect_stdout(sink):
        _guard_run(
            [sys.executable, "-c", "raise ValueError('marker-exc')"], capture_output=True, text=True
        )
    mine = CRASHED[before:]
    del CRASHED[before:]
    cases.append(
        (
            True,
            len(mine) == 1
            and "ValueError: marker-exc" in mine[0]
            and "rc=1" in mine[0]
            and "CRASH " in sink.getvalue(),
            "CRASH: a guard child's summary names the exception line and is counted",
        )
    )
    _guard_run([sys.executable, "-c", "raise SystemExit(2)"], capture_output=True, text=True)
    cases.append((True, len(CRASHED) == before, "CRASH CONTROL: exit 2 is a block, never a crash"))
    # The tally and exit code of the final report: one mismatch or one crash is exit 1 with the FAILURES line; a clean run is exit 0.
    sink = io.StringIO()
    with contextlib.redirect_stdout(sink):
        rc_bad = _report([(0, 2, "planted")], [])
        rc_crash = _report([(0, 0, "ok")], ["guard child crashed rc=1 (boom) on x"])
        rc_ok = _report([(0, 0, "ok"), (True, True, "ok")], [])
    text = sink.getvalue()
    cases.append(
        (
            True,
            (rc_bad, rc_crash, rc_ok) == (1, 1, 0)
            and "FAILURES: 1  (1 case(s), 0 block / 1 allow / 0 message)" in text
            and "FAILURES: 0  (2 case(s), 0 block / 1 allow / 1 message)" in text
            and "FAIL [0] planted (got 2)" in text,
            "REPORT: a mismatch or a crash exits 1 with its tally line, a clean run exits 0",
        )
    )


verdict_controls()

shutil.rmtree(d, ignore_errors=True)

sys.exit(_report(cases, CRASHED))

"""Submodule pointer drift and the CI-status check: failing jobs, cancels, watchdog retries, armed watches, the ceiling.

Ported from `.claude/hooks/stop/worklist-cases/09-ci-status.sh`, one pytest function per numbered bash case.

EVERY ONE OF THE CI CASES IS A CONTROL FOR A REAL MISREAD, not a hypothetical. The fixtures below encode the exact shapes that fooled a human reading the same API by hand for a night: a cancelled run with zero failed jobs, a cancelled run hiding one real failure, a flake the watchdog was already retrying, and a background watch pointed at a superseded run. The network is never
touched; `gh` is a shim serving JSON from files.
"""

from __future__ import annotations

import datetime
import json
import os
import re
import subprocess
import sys
import time

import pytest
import wl_checks
import wl_ci
import wl_standdown
import worklist_messages as M

from rediacc_hooks.tests import wlfix
from rediacc_hooks.tests.ci_status_world import (
    CI_FRESH_PAYLOAD,
    CI_JOB_PAYLOAD,
    ci_job,
    ci_rollup,
    write_exec,
)

GH_SHIM = """#!/bin/bash
for a in "$@"; do
    case "$a" in
        *lastEditedAt*) cat "%(base)s/ci-fresh.json"; exit 0 ;;
        query=*) cat "%(base)s/ci-rollup.json"; exit 0 ;;
    esac
done
case "$*" in
    *actions/jobs/*) cat "%(base)s/ci-job.json"; exit 0 ;;
esac
echo '{}'
"""


def ci_setup(fix) -> None:
    """A repo with an origin/pub ref, one fresh brief, and a gh shim."""
    fix.setup()
    fix.brief_now()
    fix.git("init", "-q", "-b", "main")
    fix.git("config", "user.email", "t@t")
    fix.git("config", "user.name", "t")
    fix.git("remote", "add", "origin", wlfix.FAKE_ORIGIN)
    (fix.proj / "a.txt").write_text("a\n", encoding="utf-8")
    fix.git("add", "-A")
    fix.git("commit", "-qm", "base")
    head = fix.git("rev-parse", "HEAD").stdout.strip()
    fix.git("update-ref", "refs/remotes/origin/pub", head)
    (fix.base / "ci-fresh.json").write_text(json.dumps(CI_FRESH_PAYLOAD) + "\n", encoding="utf-8")
    (fix.base / "ci-job.json").write_text(json.dumps(CI_JOB_PAYLOAD) + "\n", encoding="utf-8")
    write_exec(fix.base / "binonly" / "gh", GH_SHIM % {"base": fix.base})


def ci_running(name: str) -> str:
    """A check run still in flight."""
    return (
        '{"__typename":"CheckRun","name":"%s","status":"IN_PROGRESS","conclusion":null,'
        '"databaseId":1,"detailsUrl":"",'
        '"checkSuite":{"workflowRun":{"databaseId":30514648812}}}' % name
    )


def ci_run(fix, message: str = "work done", bg: str = "[]", ref: str = "pub") -> wlfix.Result:
    """A Stop event with the CI check armed.

    JSON-ENCODED, not interpolated into a printf template. A message carrying a newline (one with its own `## Remaining` section, which any case whose fixture opens a real item needs) produced INVALID JSON, and the hook's answer to that is to report that the Stop event on stdin was not parseable and block, so the case measured the parse error rather than the behaviour under test.
    """
    payload = json.dumps(
        {
            "session_id": fix.sid,
            "cwd": str(fix.proj),
            "last_assistant_message": message,
            "session_crons": [],
            "background_tasks": wlfix.with_waker(json.loads(bg), fix.waker),
        }
    )
    env = dict(fix.env)
    env["PATH"] = "%s:%s" % (fix.base / "binonly", fix.env.get("PATH", ""))
    env["TMPDIR"] = str(fix.base / "tmp")
    env["CLAUDE_PROJECT_DIR"] = str(fix.proj)
    env["WORKLIST_TASKS_DIR"] = str(fix.base / "tasks")
    env["WORKLIST_PUBLISH_REF"] = ref
    env["WORKLIST_JUDGE"] = "off"
    env["GITHUB_ACTIONS"] = fix.gha
    return fix.python([], stdin=payload, env=env)


def cichk(fix, label: str, want: str, needle: str, **kwargs) -> wlfix.Result:
    """`cichk <label> <yes|no> <needle>`: the needle present or absent."""
    got = ci_run(fix, **kwargs)
    present = "yes" if needle in got.out else "no"
    assert present == want, "%s (wanted needle %s, got %s) needle=%r\n  out: %s\n  err: %s" % (
        label,
        want,
        present,
        needle,
        got.out[:400],
        got.err[:200],
    )
    return got


def probe_moves(fix, super_dir) -> str:
    """`worklist.submodule_pointer_moves`, rendered as `<path>|<where>` rows.

    Driven in a subprocess, as the bash did, so importing the whole hook cannot leave module state behind in the pytest process.
    """
    code = (
        "import sys; sys.path.insert(0, %r)\n"
        "import worklist as W\n"
        "for p, a, b, where in W.submodule_pointer_moves(%r):\n"
        "    print('%%s|%%s' %% (p, where))"
    ) % (str(wlfix.STOP_DIR), str(super_dir))
    proc = subprocess.run(
        [sys.executable, "-c", code],
        capture_output=True,
        text=True,
        env=dict(fix.env),
        check=False,
    )
    return proc.stdout.strip()


def test_119_a_submodule_pointer_moved_onto_a_feature_branch_is_caught(wl):
    """REGRESSION, from a real near-miss. A subagent committed inside a submodule on its own branch, which necessarily moves the superproject's gitlink, and the standing sweep-everything-with-git-add-A rule would have COMMITTED that move, silently adding the submodule's PR to this PR's merge chain. Quality / Submodule Branches only says so minutes later, in CI.

    A REAL git fixture with a REAL remote, because the decisive fact is which REMOTE branches contain the commit: a local-only branch proves nothing about what CI can fetch.

    TWO FIXTURE BUGS, both found by CI and neither by this suite (see the CONTROL note below). First: `git init --bare` inherits init.defaultBranch, which the author's ~/.gitconfig pins to `main` and a CI runner leaves at `master`. The bare remote's HEAD then named a branch that was never pushed, the submodule clone landed on an unborn branch, and `submodule add` aborted on a
    branch yet to be born. Every `-b main` below is therefore load-bearing: pin the branch, never inherit it. Second: the fixture swallowed stdout AND stderr, so that fatal was invisible and CI could only report an empty `got:`. It is captured now and printed on failure.

    VERIFIED, so this is not a guess: the same fixture was run under git 2.55.0 in a container. Without `-b main` it reproduces CI exactly (submodule add exits 128, ls-files -s finds no gitlink). With it, `git submodule status --cached` prints the leading `+` on 2.55.0 just as it does on the author's 2.43.0, so the DETECTOR was never version-sensitive and is left alone.
    """
    subw = wl.base / "subptr"
    subw.mkdir(parents=True, exist_ok=True)
    log: list[str] = []

    def sh(*args: str, cwd=None) -> None:
        proc = subprocess.run(
            list(args), cwd=str(cwd) if cwd else None, capture_output=True, text=True, check=False
        )
        log.append("%s -> %s %s" % (" ".join(args), proc.stdout.strip(), proc.stderr.strip()))

    sh("git", "init", "-q", "--bare", str(subw / "remote.git"), "-b", "main")
    sh("git", "init", "-q", str(subw / "sub"), "-b", "main")
    (subw / "sub" / "f").write_text("one\n", encoding="utf-8")
    sh("git", "add", "f", cwd=subw / "sub")
    sh(
        "git",
        "-c",
        "user.email=t@t",
        "-c",
        "user.name=t",
        "commit",
        "-qm",
        "one",
        cwd=subw / "sub",
    )
    sh("git", "remote", "add", "origin", str(subw / "remote.git"), cwd=subw / "sub")
    sh("git", "push", "-q", "origin", "main", cwd=subw / "sub")
    sh("git", "init", "-q", str(subw / "super"), "-b", "main")
    sh(
        "git",
        "-c",
        "protocol.file.allow=always",
        "submodule",
        "add",
        "-q",
        str(subw / "remote.git"),
        "sub",
        cwd=subw / "super",
    )
    sh("git", "add", "-A", cwd=subw / "super")
    sh(
        "git",
        "-c",
        "user.email=t@t",
        "-c",
        "user.name=t",
        "commit",
        "-qm",
        "super",
        cwd=subw / "super",
    )

    # CONTROL FIRST, and it must NOT be satisfiable by a broken fixture. The old version asserted only that probe_moves prints nothing, which a superproject with no submodule at all satisfies, so it passed green in CI on a fixture whose `submodule add` had died, while the detection half beside it failed with an empty string. A silent control has to prove the instrument exists
    # before it proves the instrument is quiet.
    gitlink = subprocess.run(
        ["git", "-C", str(subw / "super"), "ls-files", "-s", "sub"],
        capture_output=True,
        text=True,
        check=False,
    ).stdout
    assert gitlink.startswith("160000"), (
        "fixture never built a gitlink (ls-files -s sub: %r)\n  git log: %s"
        % (gitlink or "empty", " ".join(log)[:300])
    )
    assert not probe_moves(wl, subw / "super"), "control fired on a clean pointer"

    sh("git", "checkout", "-q", "-b", "feat", cwd=subw / "super" / "sub")
    (subw / "super" / "sub" / "f2").write_text("two\n", encoding="utf-8")
    sh("git", "add", "f2", cwd=subw / "super" / "sub")
    sh(
        "git",
        "-c",
        "user.email=t@t",
        "-c",
        "user.name=t",
        "commit",
        "-qm",
        "two",
        cwd=subw / "super" / "sub",
    )
    sh("git", "push", "-q", "origin", "feat", cwd=subw / "super" / "sub")
    sh("git", "fetch", "-q", "origin", cwd=subw / "super" / "sub")

    out = probe_moves(wl, subw / "super")
    for needle in ("sub|", "origin/feat", "NOT on origin/main"):
        assert needle in out, "expected %r in the reported move, got %r\n  git log: %s" % (
            needle,
            out,
            " ".join(log)[:300],
        )


def test_120_control_it_fires_a_real_per_job_failure_blocks_with_job_step_and_log(wl):
    """A real failure blocks and hands over the job, the failing step and the tracer verb that reads it (PLAN-ci-verdict: tool output stops printing raw `gh api` recipes)."""
    ci_setup(wl)
    ci_rollup(
        wl,
        "FAILURE",
        "[%s, %s]"
        % (ci_job("Quality / Static", "FAILURE"), ci_job("Quality / Security", "SUCCESS")),
    )
    got = ci_run(wl)
    for needle in (
        "CI IS RED ON PR #543",
        "Quality / Static",
        "failing step: Shell format",
        ".ci/scripts/ci/ci-trace.py --job 90784763855 --errors",
        "log-failed",
    ):
        assert needle in got.out, "red CI did not produce an actionable block, MISSING %r: %s" % (
            needle,
            got.out[:400],
        )
    assert '"decision": "block"' in got.out, got.out[:400]


def test_121_control_it_stays_silent_an_all_green_run_says_nothing(wl):
    """CONTROL: a green run produces no CI complaint at all."""
    ci_setup(wl)
    ci_rollup(
        wl,
        "SUCCESS",
        "[%s, %s]" % (ci_job("Quality / Static", "SUCCESS"), ci_job("E2E / ubuntu", "SUCCESS")),
    )
    cichk(wl, "a green run produces no CI complaint", "no", "CI IS RED")


def test_122_control_a_cancelled_run_with_zero_failed_jobs_is_not_red(wl):
    """CONTROL. Four runs in one night ended `cancelled` with no failed job, each superseded by the session's own next push. Reading the run-level rollup would have nagged four times about nothing."""
    ci_setup(wl)
    ci_rollup(
        wl,
        "FAILURE",
        "[%s, %s, %s]"
        % (
            ci_job("Quality / Static", "CANCELLED"),
            ci_job("E2E / ubuntu", "CANCELLED"),
            ci_job("Init", "SKIPPED"),
        ),
    )
    cichk(
        wl,
        "cancelled-with-no-failures is silent even when the rollup says FAILURE",
        "no",
        "CI IS RED",
    )


def test_123_a_cancelled_run_hiding_one_real_failure_still_fires(wl):
    """The other half: the watchdog force-cancels a run when a gate fails, so `cancelled` also means something genuinely failed. Only per-JOB conclusions separate run 30514648812 (cancelled, Quality / Static = failure) from 30513152662."""
    ci_setup(wl)
    ci_rollup(
        wl,
        "CANCELLED",
        "[%s, %s]" % (ci_job("Quality / Static", "FAILURE"), ci_job("E2E / ubuntu", "CANCELLED")),
    )
    cichk(wl, "one real failure inside a cancelled run is found", "yes", "Quality / Static")


def test_124_control_a_failing_e2e_leg_with_a_watchdog_retry_pending_does_not_block(wl):
    """WATCHDOG_RETRY_ALLOWLIST_PATTERNS in .github/workflows/ops-watchdog-monitor.yml. That night an opensuse E2E leg died on a Docker Hub CDN reset, was retried onto the same run, and the run finished green at 95 jobs."""
    ci_setup(wl)
    ci_rollup(
        wl,
        "PENDING",
        "[%s, %s]" % (ci_job("E2E / opensuse", "FAILURE"), ci_running("E2E / ubuntu")),
    )
    got = ci_run(wl)
    assert "CI IS RED" not in got.out, "a retryable leg on a live run blocked: %s" % got.out[:400]
    assert "retry allowlist" in got.out, (
        "a retryable leg on a live run must still be REPORTED: %s" % got.out[:400]
    )


def test_125_once_the_run_is_final_the_same_leg_is_hard(wl):
    """The pair for 124: the same allowlisted leg, still red on a finished run, becomes actionable."""
    ci_setup(wl)
    ci_rollup(wl, "FAILURE", "[%s]" % ci_job("E2E / opensuse", "FAILURE"))
    cichk(wl, "a retryable leg still red on a finished run becomes actionable", "yes", "CI IS RED")


def test_126_a_running_background_watch_naming_this_run_silences_the_check(wl):
    """An armed watch on the current run IS the wake-up, so the hook stays quiet."""
    ci_setup(wl)
    ci_rollup(wl, "FAILURE", "[%s]" % ci_job("Quality / Static", "FAILURE"))
    bg = json.dumps(
        [
            {
                "id": "w1",
                "status": "running",
                "description": "watch CI",
                "command": ".ci/scripts/ci/ci-trace.py --wait",
            }
        ]
    )
    cichk(wl, "an armed watch on the current run keeps the hook quiet", "no", "CI IS RED", bg=bg)


def test_127_a_completed_or_superseded_watch_does_not_count_as_armed(wl):
    """Both happened: a completed watch reported completed/cancelled for a run that had since been superseded, and another reported a FALSE failure because a watchdog rerun flipped a terminal run back to in_progress."""
    ci_setup(wl)
    ci_rollup(wl, "FAILURE", "[%s]" % ci_job("Quality / Static", "FAILURE"))
    bg = json.dumps(
        [
            {
                "id": "w1",
                "status": "completed",
                "description": "watch",
                "command": ".ci/scripts/ci/ci-trace.py --wait",
            },
            {
                "id": "w2",
                "status": "running",
                "description": "watch",
                "command": ".ci/scripts/ci/ci-trace.py --wait --ref other",
            },
        ]
    )
    cichk(
        wl,
        "a dead watch and a watch on another run leave the check armed",
        "yes",
        "CI IS RED",
        bg=bg,
    )


def test_128_the_block_has_a_hard_ceiling(wl):
    """The deadlock guard. A different check trapped this session for an entire night by demanding something it could not produce; this one cannot, by construction. And the downgrade is not silence: the failure is still reported."""
    ci_setup(wl)
    ci_rollup(wl, "FAILURE", "[%s]" % ci_job("Quality / Static", "FAILURE"))
    fired = sum(1 for _ in range(4) if "CI IS RED" in ci_run(wl).out)
    assert fired == 2, "expected 2 blocking stops for one failure set, got %d" % fired
    got = ci_run(wl)
    assert "still red" in got.out, (
        "a downgraded CI failure vanished instead of being reported: %s" % got.out[:300]
    )
    assert "CI IS RED" not in got.out, "the ceiling did not downgrade the block: %s" % got.out[:300]


def test_129_naming_the_failing_job_in_the_stop_message_clears_the_block(wl):
    """An acknowledgement that names the job is the fast exit, not a bypass."""
    ci_setup(wl)
    ci_rollup(wl, "FAILURE", "[%s]" % ci_job("Quality / Static", "FAILURE"))
    cichk(
        wl,
        "an acknowledgement that names the job is the fast exit",
        "no",
        "CI IS RED",
        message="Quality / Static is red on the shfmt step; a sub-agent is on it",
    )


def _fresh_rollup(fix, *names: str) -> None:
    """The head's failed jobs are `names`, read again at the next stop."""
    ci_rollup(
        fix,
        "FAILURE",
        "[%s]" % ",".join(ci_job(n, "FAILURE", 90784763800 + i) for i, n in enumerate(names)),
    )
    fix.stem(".cistate-deadbeef").unlink(missing_ok=True)


def test_129b_a_job_named_at_one_stop_does_not_block_at_the_next_on_the_same_head(wl):
    """The answer held for one stop only, so the same red came back at the next one (2026-12-24, 09:14Z and 09:26Z)."""
    ci_setup(wl)
    _fresh_rollup(wl, "Quality / Static")
    assert "CI IS RED" not in ci_run(wl, message="Quality / Static is red; a writer is on it").out
    got = ci_run(wl)
    assert "CI IS RED" not in got.out, got.out[:600]
    # CONTROL: the passing stop still reports the red.
    assert "still red" in got.out, got.out[:600]
    assert "Quality / Static" in got.out, got.out[:600]


def test_129c_control_a_new_failed_job_blocks_and_is_listed_first(wl):
    ci_setup(wl)
    _fresh_rollup(wl, "Quality / Static")
    ci_run(wl, message="Quality / Static is red; a writer is on it")
    _fresh_rollup(wl, "Quality / Static", "Quality / Security")
    got = ci_run(wl)
    assert "CI IS RED" in got.out, got.out[:600]
    assert got.out.index("Quality / Security  FAILURE") < got.out.index("Quality / Static  FAILURE")
    assert got.out.count("(named before on this head)") == 1, got.out[:1500]


def test_129d_control_a_new_head_clears_the_named_jobs(wl):
    ci_setup(wl)
    _fresh_rollup(wl, "Quality / Static")
    ci_run(wl, message="Quality / Static is red; a writer is on it")
    wl.git("commit", "-q", "--allow-empty", "-m", "next")
    wl.git("update-ref", "refs/remotes/origin/pub", "HEAD")
    _fresh_rollup(wl, "Quality / Static")
    assert "CI IS RED" in ci_run(wl).out


def test_129e_control_a_longer_job_name_does_not_answer_for_the_shorter_one(wl):
    """`Quality / Static Types` holds the name `Quality / Static`; only the job that was named is remembered."""
    ci_setup(wl)
    _fresh_rollup(wl, "Quality / Static", "Quality / Static Types")
    ci_run(wl, message="Quality / Static Types is red; a writer is on it")
    got = ci_run(wl)
    assert "CI IS RED" in got.out, got.out[:600]
    assert got.out.index("Quality / Static  FAILURE") < got.out.index("Quality / Static Types  ")


def test_130_an_unreadable_lookup_blocks_rather_than_passing_quietly(wl):
    """Blindness is its own verdict, per no-escape-hatch."""
    ci_setup(wl)
    write_exec(
        wl.base / "binonly" / "gh",
        '#!/bin/bash\necho "gh: could not resolve to a Repository" >&2\nexit 1\n',
    )
    wl.stem(".cistate-deadbeef").unlink(missing_ok=True)
    cichk(wl, "blindness is its own verdict", "yes", "PR CI-status lookup failed")


def test_130b_a_github_5xx_is_an_outage_advisory_not_a_hook_bug(wl):
    """2026-12-11: one gateway timeout blocked a stop as "THIS IS A HOOK BUG". A 5xx that survives the retry names the outage and does not block; the 4xx of test_130 still blocks."""
    ci_setup(wl)
    write_exec(
        wl.base / "binonly" / "gh",
        '#!/bin/bash\necho "gh: HTTP 504" >&2\nexit 1\n',
    )
    wl.stem(".cistate-deadbeef").unlink(missing_ok=True)
    got = ci_run(wl)
    assert "HOOK BUG" not in got.out, "a 504 still blocks as a hook bug: %s" % got.out[:400]
    assert "lookup failed" not in got.out, "a 504 still blocks: %s" % got.out[:400]
    assert "GitHub is unavailable (HTTP 504)" in got.out + got.err, (
        "the outage is not named anywhere: %s" % got.out[:400]
    )


def test_130c_gh_outage_names_only_a_retried_5xx():
    assert wl_checks.gh_outage("gh: HTTP 504") == "HTTP 504"
    assert wl_checks.gh_outage("gh: HTTP 401: Bad credentials") == ""
    assert wl_checks.gh_outage("could not resolve to a Repository") == ""
    assert wl_checks.gh_outage("graphql response had no pullRequests.nodes") == ""


def test_131_two_live_sessions_mean_silence(wl):
    """A second live session silences the check, because the red may be theirs."""
    ci_setup(wl)
    ci_rollup(wl, "FAILURE", "[%s]" % ci_job("Quality / Static", "FAILURE"))
    wl.brief_other("cafe1234")
    cichk(wl, "a second live session silences the check", "no", "CI IS RED")


def test_131b_an_unset_publish_ref_costs_no_network_call(wl):
    """The opt-out must cost NOTHING: a gh that dies if invoked proves the check never reaches the network when WORKLIST_PUBLISH_REF is unset.

    THE BASH ASSERTION HERE COULD NOT FAIL, for two independent reasons, and what is asserted below is what it meant to assert. First, its fixture was a bare `setup` with no git repo and no origin/pub ref, so the CI check had nothing to resolve and would have skipped the lookup whatever the ref said. Second, and fatal on its own, it grepped the HOOK's stderr for the shim's message:
    the hook captures the child's stderr and folds it into the block reason on STDOUT, so `GH-WAS-CALLED` does not appear where the bash looked for it. Both halves are repaired here: the fixture is the one that DOES reach `gh`, and the needle is looked for where the hook really puts it.
    """
    ci_setup(wl)
    write_exec(wl.base / "binonly" / "gh", '#!/bin/bash\necho "GH-WAS-CALLED" >&2\nexit 3\n')
    got = ci_run(wl, ref="")
    assert "GH-WAS-CALLED" not in got.out + got.err, (
        "the opt-out path still shelled out to gh: %s" % got.out[:400]
    )
    # CONTROL: the SAME fixture with the ref set DOES reach the shim, so the silence above is an opt-out working rather than a probe with no way to fire.
    wl.stem(".cistate-deadbeef").unlink(missing_ok=True)
    armed = ci_run(wl, ref="pub")
    assert "GH-WAS-CALLED" in armed.out, (
        "CONTROL: with the ref set the dying gh must be reached and reported: %s" % armed.out[:400]
    )


# ---- PLAN-ci-verdict box A: ci_trouble's "ok" is ci_gate's GREEN, and a cancel is attributed ----------
#
# Driven at the ci_trouble seam in a subprocess (as probe_moves is), because how the Stop hook RENDERS the new `cancelled` state belongs to wl_checks; what is asserted here is the verdict and the note text wl_ci hands over.

DIAG_FIX = wlfix.STOP_DIR.parents[2] / ".ci" / "rediacc_ci" / "tests" / "fixtures" / "ci_diagnose"

TROUBLE_PY = """
import json, pathlib, sys
sys.path.insert(0, sys.argv[1])
import wl_ci
state, detail = wl_ci.ci_trouble(pathlib.Path(sys.argv[2]), pathlib.Path(sys.argv[3]), sys.argv[4], [], "", ref="pub", owned=True)
print(state)
if state == "cancelled":
    print(wl_ci.ci_cancel_note(detail))
"""

ATTRIB_SHIM = """#!/bin/bash
q="$*"
F=%(fix)s
case "$q" in
    *lastEditedAt*) cat "%(base)s/ci-fresh.json" ;;
    *query=*) cat "%(base)s/ci-rollup.json" ;;
    *check-runs/110680194371/annotations*) cat "$F/annotations_110680194371.json" ;;
    *check-runs/*/annotations*) echo '[]' ;;
    *actions/runs/36956399799/jobs*) cat "$F/watchdog_jobs_36956399799.json" ;;
    *actions/runs/36953549081/attempts/1/jobs*) cat "$F/jobs_36953549081_attempt1.json" ;;
    *actions/runs/36953549081*) cat "$F/run_36953549081_attempt1.json" ;;
    *actions/runs\\?head_sha*) cat "$F/runs_head_a7f30558.json" ;;
    *) echo '{}' ;;
esac
"""


def trouble(fix, module_dir=None) -> list[str]:
    env = dict(fix.env)
    env["PATH"] = "%s:%s" % (fix.base / "binonly", fix.env.get("PATH", ""))
    proc = subprocess.run(
        [
            sys.executable,
            "-c",
            TROUBLE_PY,
            str(module_dir or wlfix.STOP_DIR),
            str(fix.proj),
            str(fix.wl),
            fix.sid,
        ],
        capture_output=True,
        text=True,
        env=env,
        check=False,
    )
    assert proc.returncode == 0, proc.stderr[-600:]
    return proc.stdout.splitlines()


def run_ctx(name: str, conclusion: str, ident: int = 1) -> str:
    return (
        '{"__typename":"CheckRun","name":"%s","status":"COMPLETED","conclusion":"%s",'
        '"databaseId":%d,"detailsUrl":"","checkSuite":{"workflowRun":{"databaseId":36953549081}}}'
        % (name, conclusion, ident)
    )


def test_132_nothing_failed_is_not_green_until_ci_complete_reports(wl):
    """THE 2026-10-02 FALSE GREEN at the Stop hook's seam: a head where nothing failed but CI Complete never reported is `pending`, not `ok`, so the pr-babysit finish line cannot tick its green box off it."""
    ci_setup(wl)
    ci_rollup(wl, "SUCCESS", "[%s]" % run_ctx("OBS Mirror (opensuse-16.0)", "SUCCESS"))
    assert trouble(wl) == ["pending"]
    # CONTROL: the same head once CI Complete succeeded is `ok`.
    ci_rollup(
        wl,
        "SUCCESS",
        "[%s, %s]"
        % (run_ctx("OBS Mirror (opensuse-16.0)", "SUCCESS"), run_ctx("CI Complete", "SUCCESS", 2)),
    )
    assert trouble(wl) == ["ok"]


def test_133_a_watchdog_budget_cancel_is_attributed_and_noted(wl):
    """Run 36953549081's own shape: 104 success, 33 skipped, 29 cancelled, nothing failed, and the cause on Watchdog Monitor run 36956399799. The note names the cause; it never says "newer push"."""
    ci_setup(wl)
    jobs = json.loads((DIAG_FIX / "jobs_36953549081_attempt1.json").read_text(encoding="utf-8"))[
        "jobs"
    ]
    ctxs = [run_ctx(j["name"], j["conclusion"].upper(), j["id"]) for j in jobs]
    ci_rollup(wl, "FAILURE", "[%s]" % ",".join(ctxs))
    write_exec(wl.base / "binonly" / "gh", ATTRIB_SHIM % {"fix": DIAG_FIX, "base": wl.base})
    out = trouble(wl)
    assert out[0] == "cancelled", out
    note = "\n".join(out[1:])
    for needle in (
        "watchdog-budget",
        "fedora-43, 1/8",
        "ran 20.1m (budget 20m)",
        "ci-trace.py --why",
    ):
        assert needle in note, (needle, note)
    assert "newer push" not in note
    # CACHED: a second stop on the same tip reads the cause from the cistate sidecar, so the attribution's gh reads are paid once.
    write_exec(wl.base / "binonly" / "gh", '#!/bin/bash\necho "GH-WAS-CALLED" >&2\nexit 3\n')
    assert trouble(wl)[0] == "cancelled"


def test_133b_control_an_unattributed_cancel_stays_silent(wl):
    """The pair for 133 and the reason test_122 stays green: with no evidence, the state is `cancelled` but the note is empty."""
    ci_setup(wl)
    ci_rollup(wl, "FAILURE", "[%s]" % run_ctx("E2E / ubuntu", "CANCELLED"))
    out = trouble(wl)
    assert out[0] == "cancelled", out
    assert not "".join(out[1:]).strip(), out


def test_130b_a_cached_string_info_is_not_a_lookup_failure(wl):
    """A cached no-PR read stores `info` as the plain string "origin/<ref>"; the cache-hit path read `.get("contexts")` off it, raised AttributeError, and reported a blind lookup on every stop (2026-10-31, branch 1023-1 before its PR existed)."""
    ci_setup(wl)
    ci_rollup(wl, "SUCCESS", "[%s]" % ci_job("Quality / Static", "SUCCESS"))
    tip = wl.git("rev-parse", "refs/remotes/origin/pub").stdout.strip()
    wl.stem(".cistate-deadbeef").write_text(
        json.dumps(
            {"sha": tip, "state": "no-pr", "info": "origin/pub", "at": time.time(), "final": False}
        )
        + "\n",
        encoding="utf-8",
    )
    cichk(wl, "a cached string info reads as the cached state", "no", "PR CI-status lookup failed")


# ---- The long-red ledger (agent/plans/PLAN-simple-two-tree-loop.md D4, box B6): wl_ci records each finished round and prints the verdict ----


def ledger_rows(fix) -> list[dict]:
    path = fix.proj / "agent" / "ledgers" / "landing-rounds.jsonl"
    if not path.exists():
        return []
    return [json.loads(x) for x in path.read_text(encoding="utf-8").splitlines() if x.strip()]


def seed_old_round(fix, hours_ago: float) -> None:
    """One earlier red round on PR #543, `hours_ago` old, so the PR opened that long ago."""
    stamp = (datetime.datetime.now(datetime.UTC) - datetime.timedelta(hours=hours_ago)).strftime(
        "%Y-%m-%dT%H:%M:%SZ"
    )
    path = fix.proj / "agent" / "ledgers" / "landing-rounds.jsonl"
    path.parent.mkdir(parents=True, exist_ok=True)
    old = {
        "pr": 543,
        "round": 1,
        "utc": stamp,
        "kind": "push",
        "run_id": 1,
        "heads": "0" * 40,
        "fix_target": [],
        "reds": [{"check": "Quality / Static", "category": "code-likely", "signature": ""}],
        "greens": [],
        "delta": {"newly_green": [], "newly_red": [], "regressed": [], "repeat": []},
        "open_hours": 0.0,
        "opened_at": stamp,
        "trigger": "stop",
        "ids": {},
    }
    path.write_text(json.dumps(old) + "\n", encoding="utf-8")


RED_PAIR = "[%s, %s]" % (
    ci_job("Quality / Static", "FAILURE"),
    ci_job("Quality / Security", "SUCCESS", 90784763856),
)


def test_long_red_a_final_red_writes_one_row_and_prints_the_wall_verdict(wl):
    """A red 80 h after the PR's first round: the stop appends round 2 and the CI block carries the wall verdict with its DEFAULT (applied, not asked). A second stop over the same finished run appends nothing."""
    ci_setup(wl)
    seed_old_round(wl, 80)
    ci_rollup(wl, "FAILURE", RED_PAIR)
    got = ci_run(wl)
    assert "CI IS RED ON PR #543" in got.out, got.out[:400]
    assert "long red: wall-default" in got.out, got.out[:1200]
    assert "DEFAULT yourself: keep fixing" in got.out, got.out[:1200]
    rows = ledger_rows(wl)
    assert [r["round"] for r in rows] == [1, 2], rows
    assert rows[1]["kind"] == "push"
    assert [r["check"] for r in rows[1]["reds"]] == ["Quality / Static"]
    assert rows[1]["greens"] == ["Quality / Security"]
    assert rows[1]["delta"]["repeat"] == ["Quality / Static"]
    assert rows[1]["open_hours"] >= 80
    wl.stem(".cistate-deadbeef").unlink(missing_ok=True)
    ci_run(wl)
    assert len(ledger_rows(wl)) == 2, ledger_rows(wl)


def test_long_red_control_a_young_pr_records_the_row_and_prints_no_verdict(wl):
    """CONTROL for the case above: the same red on a PR with no earlier round is round 1 with no long-red line, so the line above comes from the 72 h wall and not from any red."""
    ci_setup(wl)
    ci_rollup(wl, "FAILURE", RED_PAIR)
    got = ci_run(wl)
    assert "CI IS RED ON PR #543" in got.out, got.out[:400]
    assert "long red:" not in got.out, got.out[:1200]
    assert [r["round"] for r in ledger_rows(wl)] == [1]


def test_long_red_a_green_round_is_recorded_too(wl):
    """A green head is a round as well: churn reads which checks were green before a fix."""
    ci_setup(wl)
    ci_rollup(
        wl,
        "SUCCESS",
        "[%s, %s]" % (run_ctx("Quality / Static", "SUCCESS"), run_ctx("CI Complete", "SUCCESS", 2)),
    )
    assert trouble(wl) == ["ok"]
    rows = ledger_rows(wl)
    assert len(rows) == 1, rows
    assert rows[0]["reds"] == []
    assert rows[0]["greens"] == ["CI Complete", "Quality / Static"]


def _in_process_trouble(fix, monkeypatch) -> str:
    """ci_trouble in the pytest process, on the fixture's gh shim and private TMPDIR."""
    for key in ("TMPDIR", "WORKLIST_STORE_DIR", "WORKLIST_SESSION_ID"):
        monkeypatch.setenv(key, fix.env[key])
    monkeypatch.setenv("PATH", "%s:%s" % (fix.base / "binonly", os.environ.get("PATH", "")))
    state, _detail = wl_ci.ci_trouble(fix.proj, fix.wl, fix.sid, [], "", ref="pub", owned=True)
    return state


def test_long_red_a_runner_not_acquired_cancel_writes_an_outage_row(wl, monkeypatch):
    """A cancel with no runner is an outside outage: the stop records one red row with signature runner-not-acquired, so the long-red retry gaps apply."""
    ci_setup(wl)
    ci_rollup(wl, "FAILURE", "[%s]" % run_ctx("E2E / ubuntu", "CANCELLED"))
    cause = {"kind": "runner-not-acquired", "job": "E2E / ubuntu", "detail": "no runner"}
    monkeypatch.setattr(wl_ci, "ci_cancel_cause", lambda *_a: cause)
    assert _in_process_trouble(wl, monkeypatch) == "cancelled"
    rows = ledger_rows(wl)
    assert len(rows) == 1, rows
    assert rows[0]["reds"] == [
        {"check": "E2E / ubuntu", "category": "infra-likely", "signature": "runner-not-acquired"}
    ]


def test_long_red_control_an_unattributed_cancel_writes_no_row(wl, monkeypatch):
    """CONTROL: the same cancel with an unknown cause is not an outage and records nothing."""
    ci_setup(wl)
    ci_rollup(wl, "FAILURE", "[%s]" % run_ctx("E2E / ubuntu", "CANCELLED"))
    cause = {"kind": "unknown", "job": None, "detail": "cause unknown"}
    monkeypatch.setattr(wl_ci, "ci_cancel_cause", lambda *_a: cause)
    assert _in_process_trouble(wl, monkeypatch) == "cancelled"
    assert ledger_rows(wl) == []


def test_long_red_a_cached_stop_still_prints_the_verdict(wl):
    """The verdict is read on every stop over a finished red, cache or not (b74a99a2.3): the second stop keeps its `.cistate` sidecar and still prints the wall verdict."""
    ci_setup(wl)
    seed_old_round(wl, 80)
    ci_rollup(wl, "FAILURE", RED_PAIR)
    assert "long red: wall-default" in ci_run(wl).out
    assert wl.stem(".cistate-deadbeef").exists()
    again = ci_run(wl)
    assert "long red: wall-default" in again.out, again.out[:1200]
    assert len(ledger_rows(wl)) == 2


# ---- One green ci:quick per batch (agent/plans/PLAN-ciquick-green-then-batch.md, G4 and G5) ----

STOP_DIR = wlfix.STOP_DIR

FINISHED = "2026-11-07T04:49:45.449Z"
FINISHED_EPOCH = datetime.datetime(2026, 11, 7, 4, 49, 45, tzinfo=datetime.UTC).timestamp()


# ---- G5: the advisory --------------------------------------------------------------------------


def write_receipt(root, exit_code, head="a" * 40):
    path = root / ".ci" / "cache" / "prepush-receipt.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps({"exitCode": exit_code, "finishedAt": FINISHED, "head": head, "whole": True}),
        encoding="utf-8",
    )


def write_ledger(ledger, rows):
    ledger.mkdir(parents=True, exist_ok=True)
    (ledger / "outcomes-2026-11.jsonl").write_text(
        "".join(json.dumps(r) + "\n" for r in rows), encoding="utf-8"
    )


def narrow_rows(run_id, at, exit_code):
    return [
        {"t": "run", "id": run_id, "src": "quick", "at": at, "narrowed_by": ["--narrow"]},
        {"t": "end", "run": run_id, "wall_ms": 1000, "exit": exit_code, "cut": False},
    ]


def running(command):
    return [{"id": "b1", "status": "running", "command": command}]


FULL = running("npm run ci:quick")


@pytest.fixture
def world(tmp_path):
    root = tmp_path / "repo"
    root.mkdir()
    return root, tmp_path / "ledger"


def test_fires_for_a_red_receipt_and_a_running_full_ciquick(world):
    root, ledger = world
    write_receipt(root, 1)
    assert wl_ci.ciquick_on_red(root, FULL, ledger_dir=ledger) == "aaaaaaaa"
    text = M.N_CIQUICK_ON_RED % "aaaaaaaa"
    assert "npm run ci -- --narrow" in text, text


def test_fires_when_the_only_narrow_runs_failed_or_predate_the_receipt(world):
    root, ledger = world
    write_receipt(root, 1)
    write_ledger(
        ledger,
        narrow_rows("r-red", "2026-11-07T05:10:00.000Z", 1)
        + narrow_rows("r-old", "2026-11-07T04:00:00.000Z", 0),
    )
    assert wl_ci.ciquick_on_red(root, FULL, ledger_dir=ledger) == "aaaaaaaa"


def test_silent_when_a_green_narrow_run_came_after_the_red_receipt(world):
    root, ledger = world
    write_receipt(root, 1)
    write_ledger(ledger, narrow_rows("r-ok", "2026-11-07T05:10:00.000Z", 0))
    assert wl_ci.narrow_passed_since(ledger, FINISHED_EPOCH)
    assert wl_ci.ciquick_on_red(root, FULL, ledger_dir=ledger) is None


def test_a_green_narrow_run_in_an_older_segment_is_found(world):
    """The ledger rotates by month; a pass three segments back still counts (542a677c.1). The last-two read missed it."""
    root, ledger = world
    write_receipt(root, 1)
    ledger.mkdir(parents=True)
    passed = narrow_rows("r-ok", "2026-11-07T05:10:00.000Z", 0)
    (ledger / "outcomes-2026-08.jsonl").write_text(
        "".join(json.dumps(r) + "\n" for r in passed), encoding="utf-8"
    )
    for name in ("2026-09", "2026-10", "2026-11"):
        (ledger / ("outcomes-%s.jsonl" % name)).write_text(
            "".join(
                json.dumps(r) + "\n"
                for r in narrow_rows("r-" + name, "2026-11-07T05:11:00.000Z", 1)
            ),
            encoding="utf-8",
        )
    assert wl_ci.narrow_passed_since(ledger, FINISHED_EPOCH)
    assert wl_ci.ciquick_on_red(root, FULL, ledger_dir=ledger) is None


def test_a_segment_written_before_the_receipt_is_not_read(world):
    """CONTROL: a segment whose mtime precedes the receipt cannot hold a later run, so a pass recorded there does not silence the red."""
    root, ledger = world
    write_receipt(root, 1)
    ledger.mkdir(parents=True)
    old = ledger / "outcomes-2026-08.jsonl"
    old.write_text(
        "".join(json.dumps(r) + "\n" for r in narrow_rows("r-ok", "2026-11-07T05:10:00.000Z", 0)),
        encoding="utf-8",
    )
    os.utime(old, (FINISHED_EPOCH - 3600, FINISHED_EPOCH - 3600))
    assert not wl_ci.narrow_passed_since(ledger, FINISHED_EPOCH)


def test_silent_for_a_green_receipt(world):
    root, ledger = world
    write_receipt(root, 0)
    assert wl_ci.ciquick_on_red(root, FULL, ledger_dir=ledger) is None


def test_silent_with_no_receipt(world):
    root, ledger = world
    assert wl_ci.ciquick_on_red(root, FULL, ledger_dir=ledger) is None


@pytest.mark.parametrize(
    "command",
    [
        "npm run ci:quick -- --narrow",
        "npm run ci:quick -- --only check:x",
        "npm run ci -- --narrow",
        "grep 'npm run ci:quick' notes.txt",
        "sleep 60",
    ],
)
def test_silent_when_no_full_ciquick_is_running(world, command):
    root, ledger = world
    write_receipt(root, 1)
    assert wl_ci.ciquick_on_red(root, running(command), ledger_dir=ledger) is None


@pytest.mark.parametrize(
    "command",
    [
        "npm run ci:quick",
        "FOO=1 npm run ci:quick",
        "cd x && npm run ci:quick 2>&1 | tail -5",
        "npx tsx scripts/ci-runner/run.ts --quick",
    ],
)
def test_fires_for_each_spelling_of_a_full_ciquick(world, command):
    root, ledger = world
    write_receipt(root, 1)
    assert wl_ci.ciquick_on_red(root, running(command), ledger_dir=ledger) == "aaaaaaaa"


def test_the_advisory_rides_the_allow_queue_and_the_effort_table():
    source = (STOP_DIR / "wl_checks.py").read_text(encoding="utf-8")
    assert 'vadd("ciquick-on-red"' not in source
    assert re.search(r'"ciquick-on-red",\s*M\.N_CIQUICK_ON_RED %', source)
    table = json.loads((STOP_DIR.parent.parent / "config" / "effort.json").read_text("utf-8"))
    assert table["checks"]["ciquick-on-red"] == {"block": "on"}
    assert "ciquick-on-red" not in wl_standdown.CORE


def test_a_full_ciquick_started_through_a_script_is_seen(world):
    root, ledger = world
    write_receipt(root, 1)
    (root / "full.sh").write_text("#!/bin/bash\nnpm run ci:quick > out 2>&1\n", encoding="utf-8")
    assert wl_ci.ciquick_on_red(root, running("bash full.sh 31"), ledger_dir=ledger) == "aaaaaaaa"
    # CONTROL: a script that is not there proves nothing.
    assert wl_ci.ciquick_on_red(root, running("bash gone.sh 31"), ledger_dir=ledger) is None

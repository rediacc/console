"""The agent's hotfix push to `main` (operator ruling ASKED 2026-12-05, worklist #c5ade565 (b)): `git/hotfix_push.py`, shared by the git-level `pre-push` hook and the pre-bash guard `block_push_to_protected_branch`.

REAL GIT, REAL HOOK, REAL TRACER. Each world is a console-shaped repository on `main` with a real bare `origin`, a seed commit that carries an empty gate lock, one or more `[hotfix]` commits on local `main`, and a whole schema-2 ci:quick receipt for the pushed tree, judged by `block_unverified_push.receipt_refusal` itself. Only GitHub is faked: a `gh` stub on PATH answers the run object and its jobs, which both `hotfix_push.run_refusal` and `.ci/scripts/ci/ci-trace.py --run` read. The git-level cases are real `git push` runs through `core.hooksPath`; the guard cases drive the dispatcher with a Bash payload.

BOTH DIRECTIONS. The admitted push (refused before the ruling) lands and writes one ledger row; a plain commit in the range, a missing or `ASKED:` evidence, a run of another repository, a green run, a run on another branch, a missing receipt, a force or `+` push and a push with no git hooks installed are each refused, and the remote `main` does not move.

THE SILENT CONTROLS. The admitted world differs from each refused one by the single fact named, so every refusal is shown to come from that fact; a feature-branch push in the same world writes no ledger row, so the predicate does not fire off `main`.
"""

from __future__ import annotations

import importlib.util
import json
import os
import pathlib
import subprocess
import sys

import pytest

from rediacc_hooks.wellknown import GH_ORIGIN, GH_REPO

REPO_ROOT = pathlib.Path(__file__).resolve().parents[3]
HOOKS = REPO_ROOT / ".claude" / "rediacc_hooks" / "git"
DISPATCH = REPO_ROOT / ".claude" / "rediacc_hooks" / "dispatch.py"
LEDGER = "agent/ledgers/hotfix-pushes.jsonl"
RED_RUN = "4100000001"
GREEN_RUN = "4100000002"
BRANCH_RUN = "4100000003"
OLD_RUN = "4100000004"
IDENT = {
    "GIT_AUTHOR_NAME": "t",
    "GIT_AUTHOR_EMAIL": "t@example.invalid",
    "GIT_COMMITTER_NAME": "t",
    "GIT_COMMITTER_EMAIL": "t@example.invalid",
    "GIT_CONFIG_SYSTEM": "/dev/null",
}

GH_STUB = r"""#!/usr/bin/env python3
import json, os, sys
a = sys.argv[1:]
runs = json.loads(open(os.environ["FX_RUNS"]).read())
if a[:1] == ["api"] and len(a) > 1:
    path = a[1].split("?")[0]
    prefix = "repos/__GH_REPO__/actions/runs/"
    if path.startswith(prefix):
        rest = path[len(prefix):].split("/")
        flaky = os.environ.get("FX_FLAKY_FILE", "")
        if flaky and os.path.exists(flaky):
            os.unlink(flaky)
            sys.stderr.write("gh: Server Error (HTTP 502)\n")
            sys.exit(1)
        run = runs.get(rest[0])
        if run is None:
            sys.stderr.write("gh: Not Found (HTTP 404)\n")
            sys.exit(1)
        if len(rest) == 1:
            print(json.dumps(run))
            sys.exit(0)
        if rest[1:] == ["jobs"]:
            ok = run["conclusion"] == "success"
            job = {"id": 1, "name": "CI Complete", "status": "completed",
                   "conclusion": "success" if ok else "failure", "html_url": ""}
            print(json.dumps({"total_count": 1, "jobs": [job]}))
            sys.exit(0)
sys.stderr.write("gh stub: unexpected %r\n" % (a,))
sys.exit(1)
"""


def _git(cwd, *args, check=True):
    proc = subprocess.run(
        ["git", "-C", str(cwd), *args],
        capture_output=True,
        text=True,
        check=False,
        env={**os.environ, **IDENT},
    )
    if check and proc.returncode != 0:
        raise AssertionError("git %s failed: %s" % (args, proc.stderr))
    return proc


def _out(cwd, *args):
    return _git(cwd, *args).stdout.strip()


def _write(root, rel, text):
    path = pathlib.Path(root, rel)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def _run(rid, *, conclusion="failure", branch="main", head="", path=".github/workflows/ci.yml"):
    return {
        "id": int(rid),
        "name": "Console CI",
        "path": path,
        "head_branch": branch,
        "head_sha": head,
        "status": "completed",
        "conclusion": conclusion,
    }


class World:
    """A console-shaped clone on `main` with hotfix commits not yet pushed, plus the `gh` stub's answers."""

    def __init__(self, tmp, *, messages=None, receipt=True, hooks=True):
        self.tmp = tmp
        self.bare = tmp / "origin.git"
        self.root = tmp / "console"
        _git(tmp, "init", "-q", "--bare", "--initial-branch=main", str(self.bare))
        _git(tmp, "init", "-q", "--initial-branch=main", str(self.root))
        _git(self.root, "remote", "add", "origin", str(self.bare))
        _write(self.root, ".gitignore", ".ci/cache/\nagent/ledgers/\n")
        _write(self.root, "scripts/ci-runner/gates.lock.json", "[]\n")
        _git(self.root, "add", "-A")
        _git(self.root, "commit", "-q", "-m", "seed")
        _git(self.root, "push", "-q", "origin", "main")
        self.base = _out(self.root, "rev-parse", "HEAD")
        _git(self.root, "fetch", "-q", "origin")
        for n, msg in enumerate(messages or [hotfix_msg(RED_RUN)]):
            _write(self.root, "fix-%d.txt" % n, "fixed %d\n" % n)
            _git(self.root, "add", "--", "fix-%d.txt" % n)
            _git(self.root, "commit", "-q", "-m", msg)
        self.tip = _out(self.root, "rev-parse", "HEAD")
        if receipt:
            self.write_receipt(_out(self.root, "rev-parse", "HEAD^{tree}"))
        if hooks:
            _git(self.root, "config", "core.hooksPath", str(HOOKS))
        stub = tmp / "stub"
        stub.mkdir()
        (stub / "gh").write_text(GH_STUB.replace("__GH_REPO__", GH_REPO), encoding="utf-8")
        (stub / "gh").chmod(0o755)
        self.runs_file = tmp / "runs.json"
        self.set_runs(
            {
                RED_RUN: _run(RED_RUN, head=self.base),
                GREEN_RUN: _run(GREEN_RUN, conclusion="success", head=self.base),
                BRANCH_RUN: _run(BRANCH_RUN, branch="1121-1", head=self.base),
                OLD_RUN: _run(OLD_RUN, head="f" * 40),
            }
        )
        self.env = {
            **os.environ,
            **IDENT,
            "PATH": "%s:%s" % (stub, os.environ["PATH"]),
            "FX_RUNS": str(self.runs_file),
        }

    def set_runs(self, runs):
        self.runs_file.write_text(json.dumps(runs), encoding="utf-8")

    def write_receipt(self, tree):
        receipt = {
            "schema": 2,
            "headTree": tree,
            "whole": True,
            "gates": {},
            "failed": [],
            "exitCode": 0,
            "blocked": [],
            "droppedTouched": [],
            "droppedVerified": {},
            "advances": [],
            "finishedAt": "2026-12-05T07:00:00.000Z",
        }
        _write(self.root, ".ci/cache/receipts/%s.json" % tree, json.dumps(receipt))
        _write(self.root, ".ci/cache/prepush-receipt.json", json.dumps(receipt))

    def push(self, *args):
        """A real `git push` through the installed hooks: (rc, stderr)."""
        proc = subprocess.run(
            ["git", "-C", str(self.root), "push", *args],
            capture_output=True,
            text=True,
            check=False,
            env=self.env,
        )
        return proc.returncode, proc.stderr

    def remote_main(self):
        return _out(self.bare, "rev-parse", "main")

    def rows(self):
        path = self.root / LEDGER
        if not path.is_file():
            return []
        return [json.loads(line) for line in path.read_text().splitlines() if line]

    def guard(self, command):
        """The live guard through the dispatcher: (blocked, stderr)."""
        env = dict(self.env, CLAUDE_PROJECT_DIR=str(self.root))
        payload = {"tool_name": "Bash", "tool_input": {"command": command}, "cwd": str(self.root)}
        proc = subprocess.run(
            [sys.executable, str(DISPATCH), "block_push_to_protected_branch"],
            input=json.dumps(payload),
            capture_output=True,
            text=True,
            check=False,
            env=env,
            cwd=str(self.root),
        )
        return proc.returncode != 0, proc.stderr


def hotfix_msg(evidence, subject="fix(ci): restore the release step [hotfix]"):
    return "%s\n\nThe release step failed on main.\n\nHotfix-Evidence: %s\n" % (subject, evidence)


# ---------------------------------------------------------------- the git-level pre-push hook


def test_admitted_hotfix_push_lands_and_writes_one_row(tmp_path):
    w = World(tmp_path)
    rc, err = w.push("origin", "main")
    assert rc == 0, err
    assert w.remote_main() == w.tip
    rows = w.rows()
    assert len(rows) == 1, rows
    row = rows[0]
    assert row["sha"] == w.tip
    assert row["base"] == w.base
    assert row["evidence"] == [RED_RUN]
    assert row["receipt"].startswith(_out(w.root, "rev-parse", "HEAD^{tree}")[:12] + "@")
    assert row["by"] == "pre-push"
    assert row["at"].endswith("Z")


def test_url_evidence_of_the_console_repository_is_admitted(tmp_path):
    w = World(
        tmp_path,
        messages=[hotfix_msg("%s/%s/actions/runs/%s" % (GH_ORIGIN, GH_REPO, RED_RUN))],
    )
    rc, err = w.push("origin", "main")
    assert rc == 0, err
    assert [r["evidence"] for r in w.rows()] == [[RED_RUN]]


def test_a_retried_push_of_the_same_commit_adds_no_second_row(tmp_path):
    w = World(tmp_path)
    hp = _hotfix_module()
    facts = {
        "sha": w.tip,
        "base": w.base,
        "commits": [w.tip],
        "evidence": [RED_RUN],
        "receipt": "r",
    }
    assert hp.record(str(w.root), facts, "pre-push") == ""
    assert hp.record(str(w.root), facts, "pre-push") == ""
    assert len(w.rows()) == 1


@pytest.mark.parametrize(
    ("messages", "said"),
    [
        ([hotfix_msg(RED_RUN), "fix: an ordinary commit\n"], "not a well-formed [hotfix]"),
        (["fix(ci): no trailer [hotfix]\n"], "Hotfix-Evidence"),
        ([hotfix_msg("ASKED:2026-12-05T06:08Z")], "pushed by the operator"),
        ([hotfix_msg("https://github.com/someone/else/actions/runs/%s" % RED_RUN)], "not a run id"),
        ([hotfix_msg("%s; rm -rf /" % RED_RUN)], "not a well-formed [hotfix]"),
        ([hotfix_msg(GREEN_RUN)], "not a finished red run"),
        ([hotfix_msg(BRANCH_RUN)], "not on main"),
        ([hotfix_msg(OLD_RUN)], "not in the history"),
        ([hotfix_msg("4199999999")], "cannot be read"),
    ],
    ids=[
        "plain-commit-in-range",
        "missing-evidence",
        "asked-evidence",
        "foreign-repo-url",
        "evidence-with-shell-text",
        "green-run",
        "run-on-a-branch",
        "run-outside-main-history",
        "unknown-run",
    ],
)
def test_refused_hotfix_pushes_leave_main_and_the_ledger_alone(tmp_path, messages, said):
    w = World(tmp_path, messages=messages)
    rc, err = w.push("origin", "main")
    assert rc != 0
    assert "commit-policy:" in err, err
    assert said in err, err
    assert w.remote_main() == w.base
    assert w.rows() == []


def test_no_receipt_for_the_pushed_tree_is_refused(tmp_path):
    w = World(tmp_path, receipt=False)
    rc, err = w.push("origin", "main")
    assert rc != 0, err
    assert "ci:quick receipt" in err, err
    assert w.remote_main() == w.base
    assert w.rows() == []


def test_the_tracer_is_read_and_its_absence_refuses(tmp_path, monkeypatch):
    """The red run admits through the module, and the same call with the tracer gone is UNCHECKED: the verdict passes through ci-trace, not around it."""
    w = World(tmp_path)
    monkeypatch.setenv("PATH", w.env["PATH"])
    monkeypatch.setenv("FX_RUNS", w.env["FX_RUNS"])
    hp = _hotfix_module()
    assert hp.run_refusal(str(w.root), w.base, RED_RUN) == ""
    monkeypatch.setattr(hp, "CI_TRACE", tmp_path / "no-such-tracer.py")
    assert hp.run_refusal(str(w.root), w.base, RED_RUN).startswith("UNCHECKED: the CI tracer")


def test_a_non_fast_forward_is_refused(tmp_path):
    w = World(tmp_path)
    other = tmp_path / "other"
    _git(tmp_path, "clone", "-q", str(w.bare), str(other))
    _git(other, "commit", "-q", "--allow-empty", "-m", "moved elsewhere")
    _git(other, "push", "-q", "origin", "main")
    moved = w.remote_main()
    rc, err = w.push("--force", "origin", "main")
    assert rc != 0, err
    assert "commit-policy:" in err, err
    assert w.remote_main() == moved
    assert w.rows() == []


def test_a_feature_branch_push_writes_no_row(tmp_path):
    w = World(tmp_path)
    _git(w.root, "switch", "-q", "-c", "1205-1")
    rc, err = w.push("origin", "1205-1")
    assert rc == 0, err
    assert w.rows() == []


# ---------------------------------------------------------------- the pre-bash guard


def test_guard_admits_the_hotfix_push(tmp_path):
    w = World(tmp_path)
    blocked, err = w.guard("git push origin main")
    assert not blocked, err


@pytest.mark.parametrize(
    "command",
    [
        "git push --force origin main",
        "git push --force-with-lease origin main",
        "git push origin +main",
        "git push --no-verify origin main",
        "git push --follow-tags origin main",
        "git push origin HEAD:main",
        "git push --delete origin main",
        "git push origin main 1205-1",
    ],
)
def test_guard_refuses_every_other_shape(tmp_path, command):
    w = World(tmp_path)
    blocked, _err = w.guard(command)
    assert blocked, command


def test_guard_refuses_a_plain_commit_in_the_range(tmp_path):
    w = World(tmp_path, messages=[hotfix_msg(RED_RUN), "fix: an ordinary commit\n"])
    blocked, err = w.guard("git push origin main")
    assert blocked, err
    assert "not a well-formed [hotfix]" in err, err


def test_guard_refuses_a_green_run(tmp_path):
    w = World(tmp_path, messages=[hotfix_msg(GREEN_RUN)])
    blocked, err = w.guard("git push origin main")
    assert blocked, err
    assert "not a finished red run" in err, err


def test_guard_refuses_without_the_git_hooks_installed(tmp_path):
    w = World(tmp_path, hooks=False)
    blocked, err = w.guard("git push origin main")
    assert blocked, err
    assert "core.hooksPath" in err, err


def _fake_hooks(
    tmp_path, *, pre_push, hotfix="# hotfix_push\n", githooks="# hotfix_push pre_push\n"
):
    """A hooks directory carrying the three files `hooks_refusal` looks for, each with the text given."""
    where = tmp_path / "fake-hooks"
    where.mkdir()
    for name, text in (
        ("pre-push", pre_push),
        ("hotfix_push.py", hotfix),
        ("githooks.py", githooks),
    ):
        (where / name).write_text(text, encoding="utf-8")
        (where / name).chmod(0o755)
    return where


@pytest.mark.parametrize(
    "shape",
    [
        "empty files",
        "pre-push not the shim",
        "githooks without the predicate",
        "pre-push not executable",
    ],
)
def test_guard_refuses_hooks_that_exist_but_cannot_write_the_row(tmp_path, shape):
    """Two empty files named like the hooks are not the hooks: the push would write no ledger row, so the guard refuses it."""
    w = World(tmp_path)
    shim = (HOOKS / "pre-push").read_text(encoding="utf-8")
    real_githooks = (HOOKS / "githooks.py").read_text(encoding="utf-8")
    if shape == "empty files":
        fake = _fake_hooks(tmp_path, pre_push="", hotfix="", githooks="")
    elif shape == "pre-push not the shim":
        fake = _fake_hooks(tmp_path, pre_push="#!/bin/sh\nexit 0\n", githooks=real_githooks)
    elif shape == "githooks without the predicate":
        fake = _fake_hooks(tmp_path, pre_push=shim, githooks="# nothing\n")
    else:
        fake = _fake_hooks(tmp_path, pre_push=shim, githooks=real_githooks)
    if shape == "pre-push not executable":
        (fake / "pre-push").chmod(0o644)
    _git(w.root, "config", "core.hooksPath", str(fake))
    blocked, err = w.guard("git push origin main")
    assert blocked, err
    assert "carries no `pre-push` hook" in err, err


def test_guard_admits_hooks_that_carry_the_shim_and_the_predicate(tmp_path):
    """The silent control of the refusals above: a copy of the real hook files is admitted."""
    w = World(tmp_path)
    where = tmp_path / "copied-hooks"
    where.mkdir()
    for name in ("pre-push", "githooks.py", "hotfix_push.py"):
        (where / name).write_bytes((HOOKS / name).read_bytes())
        (where / name).chmod(0o755)
    _git(w.root, "config", "core.hooksPath", str(where))
    blocked, err = w.guard("git push origin main")
    assert not blocked, err


def _hotfix_module():
    spec = importlib.util.spec_from_file_location(
        "hotfix_push_under_test", HOOKS / "hotfix_push.py"
    )
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_the_refusal_names_the_ledger_the_predicate_writes():
    spec = importlib.util.spec_from_file_location("githooks_hotfix_parity", HOOKS / "githooks.py")
    assert spec is not None
    assert spec.loader is not None
    githooks = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(githooks)
    assert githooks.LEDGER_HOTFIX == _hotfix_module().LEDGER_REL == LEDGER


@pytest.mark.parametrize(
    ("said", "calls"),
    [("gh: Not Found (HTTP 404)", 1), ("gh: Server Error (HTTP 502)", 2)],
)
def test_a_4xx_run_read_is_made_once_and_a_5xx_is_retried(monkeypatch, said, calls):
    """Review debcd11a.1: only a transient answer is read again; a 4xx is refused at the first read (CONTROL: the 5xx makes both attempts)."""
    module = _hotfix_module()
    seen = []

    def fake_run(argv, **_kwargs):
        seen.append(argv)
        return subprocess.CompletedProcess(argv, 1, "", said + "\n")

    monkeypatch.setattr(module.subprocess, "run", fake_run)
    monkeypatch.setattr(module.time, "sleep", lambda _s: None)
    run, why = module._gh_run("123456")
    assert run is None
    assert said in why
    assert len(seen) == calls


@pytest.mark.parametrize(("backup", "rc", "rows"), [("a planted backup refusal", 1, 0), ("", 0, 1)])
def test_the_row_is_written_only_after_every_other_check(tmp_path, monkeypatch, backup, rc, rows):
    """A later refusal of the same push (here the backup check) leaves no row; with that check passing, the control writes exactly one."""
    w = World(tmp_path)
    monkeypatch.setenv("PATH", w.env["PATH"])
    monkeypatch.setenv("FX_RUNS", w.env["FX_RUNS"])
    monkeypatch.chdir(w.root)
    spec = importlib.util.spec_from_file_location("githooks_hotfix_order", HOOKS / "githooks.py")
    assert spec is not None
    assert spec.loader is not None
    githooks = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(githooks)
    monkeypatch.setattr(githooks, "backup_receipt_refusal", lambda *_a: backup)
    line = "refs/heads/main %s refs/heads/main %s\n" % (w.tip, w.base)
    assert githooks.pre_push(["origin", str(w.bare)], line) == rc
    assert len(w.rows()) == rows


def test_a_transient_502_on_the_run_read_is_retried(tmp_path, monkeypatch):
    """The first run read answers HTTP 502 and the second the red run: the push is admitted. Its control is the same world with no retry (`GH_READ_ATTEMPTS = 1`), which refuses on the 502."""
    w = World(tmp_path)
    flaky = tmp_path / "flaky-once"
    flaky.write_text("1", encoding="utf-8")
    monkeypatch.setenv("PATH", w.env["PATH"])
    monkeypatch.setenv("FX_RUNS", w.env["FX_RUNS"])
    monkeypatch.setenv("FX_FLAKY_FILE", str(flaky))
    hp = _hotfix_module()
    monkeypatch.setattr(hp, "GH_READ_PAUSE_S", 0)
    assert hp.run_refusal(str(w.root), w.base, RED_RUN) == ""
    assert not flaky.exists()
    flaky.write_text("1", encoding="utf-8")
    monkeypatch.setattr(hp, "GH_READ_ATTEMPTS", 1)
    assert "HTTP 502" in hp.run_refusal(str(w.root), w.base, RED_RUN)


# ---------------------------------------------------------------- ASKED evidence (operator ruling ASKED 2026-12-05, #de5b8b92)

ASKED_MINUTE = "2026-12-05T06:08Z"


def test_an_asked_hotfix_is_admitted_when_the_caller_proves_the_minute(tmp_path):
    w = World(tmp_path, messages=[hotfix_msg("ASKED:%s" % ASKED_MINUTE)])
    hp = _hotfix_module()
    proven = []

    def asked_ok(minute):
        proven.append(minute)
        return True

    why, facts = hp.hotfix_refusal(str(w.root), w.base, w.tip, asked_ok=asked_ok)
    assert why == "", why
    assert proven == [ASKED_MINUTE], "the minute handed over is the trailer's own"
    assert facts["evidence"] == ["ASKED:%s" % ASKED_MINUTE]
    assert facts["commits"] == [w.tip]


def test_an_asked_hotfix_whose_minute_is_not_proven_is_refused(tmp_path):
    w = World(tmp_path, messages=[hotfix_msg("ASKED:%s" % ASKED_MINUTE)])
    hp = _hotfix_module()
    why, facts = hp.hotfix_refusal(str(w.root), w.base, w.tip, asked_ok=lambda _minute: False)
    assert "no operator answer in this session's transcript proves" in why, why
    assert facts == {}


def test_an_asked_hotfix_with_no_proof_supplied_stays_the_operators(tmp_path):
    """The git-level hook has no transcript, so it passes no verifier: the control that the default did not loosen."""
    w = World(tmp_path, messages=[hotfix_msg("ASKED:%s" % ASKED_MINUTE)])
    hp = _hotfix_module()
    why, _facts = hp.hotfix_refusal(str(w.root), w.base, w.tip)
    assert "pushed by the operator" in why, why


def test_a_range_mixing_asked_and_run_evidence_still_reads_the_run(tmp_path, monkeypatch):
    w = World(
        tmp_path,
        messages=[hotfix_msg("ASKED:%s" % ASKED_MINUTE), hotfix_msg(GREEN_RUN)],
    )
    monkeypatch.setenv("PATH", w.env["PATH"])
    monkeypatch.setenv("FX_RUNS", w.env["FX_RUNS"])
    hp = _hotfix_module()
    why, _facts = hp.hotfix_refusal(str(w.root), w.base, w.tip, asked_ok=lambda _minute: True)
    assert "not a finished red run" in why, why


def _tracer(tmp_path, code, said=""):
    script = tmp_path / ("tracer-%d.py" % code)
    script.write_text(
        "import sys\nsys.stderr.write(%r)\nsys.exit(%d)\n" % (said, code), encoding="utf-8"
    )
    return script


@pytest.mark.parametrize(
    ("code", "needle"),
    [
        (0, "GREEN"),
        (2, "UNCHECKED: ci-trace gave no verdict"),
        (3, "UNCHECKED: ci-trace gave no verdict"),
        (1, ""),
    ],
)
def test_the_tracer_verdicts_each_reach_their_refusal(tmp_path, monkeypatch, code, needle):
    """ci-trace exit 1 (RED) admits; 0 (GREEN) refuses as no evidence; any other code is UNCHECKED, never admitted."""
    w = World(tmp_path)
    monkeypatch.setenv("PATH", w.env["PATH"])
    monkeypatch.setenv("FX_RUNS", w.env["FX_RUNS"])
    hp = _hotfix_module()
    monkeypatch.setattr(hp, "CI_TRACE", _tracer(tmp_path, code, "tracer said so"))
    why = hp.run_refusal(str(w.root), w.base, RED_RUN)
    if needle:
        assert needle in why, why
    else:
        assert why == ""


def test_a_ledger_that_cannot_be_written_refuses_the_row(tmp_path):
    """A ledger path blocked by a regular file makes record() return the reason, not "" ."""
    w = World(tmp_path)
    hp = _hotfix_module()
    (w.root / "agent").write_text("a file where the ledger directory belongs\n", encoding="utf-8")
    why = hp.record(str(w.root), {"sha": w.tip}, "test")
    assert "the ledger row cannot be written" in why, why
    assert hp.record(str(tmp_path / "other-repo"), {"sha": w.tip}, "test") == ""

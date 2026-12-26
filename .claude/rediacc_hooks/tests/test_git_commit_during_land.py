"""No commit moves the checkout under a land's running gates (worklist #5790580c, `githooks.land_gates_commit_refusal`).

WHY. On 2026-12-21 three commits in the main checkout landed while a land was between its first pick and its verdict (a direct land, a `land --batch`, a queue batch in `step gates`). Each moved HEAD under the gates, and the land read every lease of its batch UNJUDGED and withheld its ticks, after-picks and gc. The land lock was not held during the queue batch's gates, so the hook reads the land's own marker, `<git-common-dir>/rediacc-land-gates.json` (`worktree_land_run.GATES_MARKER`).

WHAT IS PROVED, with REAL git and the real hooks in `test_githook_generated_artifacts.Tiny`:
  a plain commit with a marker naming a live pid and this checkout is refused, HEAD stays, and the refusal names the batch, its log and how to wait (red before the check: the commit landed);
  a marker whose pid is gone refuses nothing and is named on stderr as stale;
  the land's own commit, made below the pid the marker names, lands;
  `COMMIT_POLICY_OK=1` lands;
  a marker naming another checkout refuses nothing, and a commit from a lease tree of the same store (driven in process from that tree) refuses nothing;
  an unreadable marker is named and refuses nothing.
"""

from __future__ import annotations

import importlib
import importlib.util
import json
import os
import pathlib
import subprocess
import sys

import pytest

GD = importlib.import_module("rediacc_hooks.tests.test_githook_gen_docs")
GAT = importlib.import_module("rediacc_hooks.tests.test_githook_generated_artifacts")

HOOKS = pathlib.Path(__file__).resolve().parents[1] / "git"
MARKER = "rediacc-land-gates.json"
REFUSAL = "is between its first pick and its verdict in this checkout"
NO_HOOKS = ("-c", "core.hooksPath=/dev/null")
LABEL = "batch:fixture-1,fixture-2"
LOG = "/tmp/fixture-queue/2894.log"
COMMIT_UNDER_LAND = (
    "import json, os, subprocess, sys\n"
    "marker, repo, live, msg = sys.argv[1:5]\n"
    "open(marker, 'w').write(json.dumps({'pid': os.getpid(), 'start': 0, 'live': live,"
    " 'label': 'batch:fixture-1', 'ids': ['fixture-1'], 'log': '', 'started_at': 'x'}))\n"
    "r = subprocess.run(['git', '-C', repo, 'commit', '-F', msg, '--', 'other/z.txt'],"
    " capture_output=True, text=True)\n"
    "sys.stderr.write(r.stderr)\n"
    "sys.exit(r.returncode)\n"
)


def _record(pid: int, live: pathlib.Path | str) -> str:
    return json.dumps(
        {
            "pid": pid,
            "start": 0,
            "live": os.path.realpath(str(live)),
            "label": LABEL,
            "ids": ["fixture-1", "fixture-2"],
            "log": LOG,
            "started_at": "2026-12-21T10:00:00Z",
        }
    )


class Land:
    """`Tiny` with a staged change to `other/z.txt`, and a sleeping process to stand in for a live land."""

    def __init__(self, base: pathlib.Path):
        self.t = GAT.Tiny(base)
        self.t.build()
        self.repo = self.t.repo
        self.marker = self.repo / ".git" / MARKER
        self.msg = self.t.base / "lead-msg"
        self.msg.write_text("test(fixture): a lead commit\n", encoding="utf-8")
        (self.repo / "other" / "z.txt").write_text("lead work\n", encoding="utf-8")
        GD._git(self.repo, "add", "--", "other/z.txt")
        self.sleeper = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(900)"])

    def head(self) -> str:
        return GD._git(self.repo, "rev-parse", "HEAD").stdout.strip()

    def plant(self, pid: int | None = None, live: pathlib.Path | str | None = None) -> None:
        self.marker.write_text(
            _record(self.sleeper.pid if pid is None else pid, live or self.repo), encoding="utf-8"
        )

    def commit(self, **env: str):
        before = self.head()
        proc = GD._git(
            self.repo,
            "commit",
            "-F",
            str(self.msg),
            "--",
            "other/z.txt",
            env=GD._env(**env),
            check=False,
        )
        return proc, self.head() != before

    def close(self) -> None:
        self.sleeper.kill()
        self.sleeper.wait()


@pytest.fixture
def land(tmp_path):
    fx = Land(tmp_path)
    yield fx
    fx.close()


def _dead_pid() -> int:
    gone = subprocess.Popen([sys.executable, "-c", "pass"])
    gone.wait()
    return gone.pid


def test_a_commit_under_a_live_lands_gates_is_refused(land):
    land.plant()
    proc, moved = land.commit()
    assert proc.returncode != 0, "a commit under a running land's gates was admitted"
    assert not moved
    assert REFUSAL in proc.stderr, proc.stderr
    assert "pid %d, %s" % (land.sleeper.pid, LABEL) in proc.stderr, proc.stderr
    assert "Its log: %s" % LOG in proc.stderr, proc.stderr
    assert "./run.sh worktree land --queue --status" in proc.stderr, proc.stderr


def test_a_stale_marker_is_named_and_passes(land):
    dead = _dead_pid()
    land.plant(pid=dead)
    proc, moved = land.commit()
    assert proc.returncode == 0, proc.stderr[-2500:]
    assert moved
    assert "stale land gates marker" in proc.stderr, proc.stderr
    assert "pid %d is gone" % dead in proc.stderr, proc.stderr


def test_a_reused_pid_reads_stale(land):
    """A live pid whose start ticks differ from the marker's is another process."""
    record = json.loads(_record(land.sleeper.pid, land.repo))
    record["start"] = 1
    land.marker.write_text(json.dumps(record), encoding="utf-8")
    proc, moved = land.commit()
    assert proc.returncode == 0, proc.stderr[-2500:]
    assert moved
    assert "stale land gates marker" in proc.stderr, proc.stderr


def test_the_lands_own_commit_passes(land):
    before = land.head()
    proc = subprocess.run(
        [
            sys.executable,
            "-c",
            COMMIT_UNDER_LAND,
            str(land.marker),
            str(land.repo),
            os.path.realpath(str(land.repo)),
            str(land.msg),
        ],
        env=GD._env(),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stderr[-2500:]
    assert land.head() != before
    assert REFUSAL not in proc.stderr


def test_commit_policy_ok_passes(land):
    land.plant()
    proc, moved = land.commit(COMMIT_POLICY_OK="1")
    assert proc.returncode == 0, proc.stderr[-2500:]
    assert moved


def test_a_marker_of_another_checkout_passes(land):
    land.plant(live=land.t.base)
    proc, moved = land.commit()
    assert proc.returncode == 0, proc.stderr[-2500:]
    assert moved
    assert REFUSAL not in proc.stderr


def test_no_marker_passes(land):
    proc, moved = land.commit()
    assert proc.returncode == 0, proc.stderr[-2500:]
    assert moved


def test_an_unreadable_marker_is_named_and_passes(land):
    land.marker.write_text("{not json", encoding="utf-8")
    proc, moved = land.commit()
    assert proc.returncode == 0, proc.stderr[-2500:]
    assert moved
    assert "could not be read" in proc.stderr, proc.stderr


def _githooks():
    spec = importlib.util.spec_from_file_location(
        "githooks_commit_during_land", HOOKS / "githooks.py"
    )
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_a_lease_commit_of_the_same_store_passes(land, monkeypatch, capfd):
    lease = land.repo / ".claude" / "worktrees" / "fixture-1"
    GD._git(land.repo, *NO_HOOKS, "worktree", "add", "-q", "--detach", str(lease))
    land.plant()
    hooks = _githooks()
    for name in ("GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "COMMIT_POLICY_OK"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.chdir(lease)
    assert hooks.land_gates_commit_refusal() == 0
    assert REFUSAL not in capfd.readouterr().err
    # The same reader from the main checkout refuses: the lease passes by its path, not by a reader that cannot fire.
    monkeypatch.chdir(land.repo)
    assert hooks.land_gates_commit_refusal() == 1
    assert REFUSAL in capfd.readouterr().err

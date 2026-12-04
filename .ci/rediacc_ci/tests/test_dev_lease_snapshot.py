"""`rediacc_ci.dev.lease_snapshot`: the file the spawn guard `block_writer_brief` reads (rail 6, operator rulings ASKED:2026-12-04T18:10Z).

A real repository with real leases: a finished one with an unlanded commit, an idle held one with an untracked file, a fresh one nothing has written to, and agent transcripts under a fixture config directory naming lease paths. Both directions of each status: the finished mark present or not, a transcript naming the path or a longer one that only starts with it, the agent's own finished mark set or not. The commit side of `Owns: tbd` is driven in process and as the `owns-check` command.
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

from rediacc_ci import paths
from rediacc_ci.dev import lease_snapshot as LS
from rediacc_ci.dev import worktree_lease

GIT_ENV = {
    "GIT_AUTHOR_NAME": "t",
    "GIT_AUTHOR_EMAIL": "t@example.invalid",
    "GIT_COMMITTER_NAME": "t",
    "GIT_COMMITTER_EMAIL": "t@example.invalid",
    "GIT_CONFIG_GLOBAL": "/dev/null",
    "GIT_CONFIG_SYSTEM": "/dev/null",
}
OWNER = "cafe0000"
SESSION = OWNER + "-1111-2222-3333-444444444444"
OLD = "2026-01-01T00:00:00Z"


def _git(cwd, *args):
    return subprocess.run(
        ["git", "-C", str(cwd), *args], capture_output=True, text=True, check=True
    ).stdout.strip()


def _commit(tree, name, message="chore: a fixture commit"):
    (tree / name).write_text(name + "\n", encoding="utf-8")
    _git(tree, "add", "--", name)
    _git(tree, "commit", "-q", "--no-gpg-sign", "-m", message)
    return _git(tree, "rev-parse", "HEAD")


class World:
    def __init__(self, root, config):
        self.root = root
        self.config = config
        self.store = root / ".git" / LS.RECORD_DIR

    def lease(self, lease_id, created_at=OLD):
        path = self.root / ".claude" / "worktrees" / lease_id
        path.parent.mkdir(parents=True, exist_ok=True)
        worktree_lease._add_tree(self.root, path, _git(self.root, "rev-parse", "HEAD"), lease_id)
        self.store.mkdir(exist_ok=True)
        record = {
            "id": lease_id,
            "path": str(path),
            "owner": OWNER,
            "agent": "",
            "base": {".": _git(self.root, "rev-parse", "HEAD")},
            "tree": "development",
            "created_at": created_at,
        }
        (self.store / (lease_id + ".json")).write_text(json.dumps(record), encoding="utf-8")
        return path

    def agent(self, aid, prompt, mentions, finished):
        """A subagent transcript whose first user record is `prompt` and whose tool output names `mentions`."""
        munged = re.sub(r"[^A-Za-z0-9]", "-", str(self.root))
        sub = self.config / "projects" / munged / SESSION / "subagents"
        sub.mkdir(parents=True, exist_ok=True)
        rows = [
            {"type": "user", "message": {"role": "user", "content": prompt}},
            {
                "type": "user",
                "message": {
                    "role": "user",
                    "content": [{"type": "tool_result", "content": "\n".join(mentions)}],
                },
            },
        ]
        (sub / ("agent-%s.jsonl" % aid)).write_text(
            "".join(json.dumps(r) + "\n" for r in rows), encoding="utf-8"
        )
        meta = {"agentType": "general-purpose", "description": aid}
        if finished:
            meta["finished"] = True
        (sub / ("agent-%s.meta.json" % aid)).write_text(json.dumps(meta), encoding="utf-8")


@pytest.fixture
def world(tmp_path, monkeypatch):
    for key, value in GIT_ENV.items():
        monkeypatch.setenv(key, value)
    root = (tmp_path / "proj").resolve()
    root.mkdir()
    config = tmp_path / "config"
    monkeypatch.setenv("CLAUDE_CONFIG_DIR", str(config))
    monkeypatch.setenv("CLAUDE_PROJECT_DIR", str(root))
    monkeypatch.setenv("TMPDIR", str(tmp_path / "tmp"))
    (tmp_path / "tmp").mkdir()
    _git(root, "init", "-q", "-b", "main")
    _commit(root, "base.txt", "chore: base")
    _git(root, "switch", "-q", "-c", "0101-1")
    _commit(root, "branch.txt", "chore: the live branch")
    return World(root, config)


def _now_stamp():
    return datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def test_the_snapshot_names_changed_and_dirty_paths_holds_and_statuses(world):
    done = world.lease("fx-done")
    _commit(done, "a_done.py")
    (world.store / "fx-done.finished").write_text('{"agent": "x"}', encoding="utf-8")
    held = world.lease("fx-held")
    (held / "new.txt").write_text("x\n", encoding="utf-8")
    (world.store / "fx-held.hold").write_text(
        json.dumps({"item": "abcd1234", "reason": "do not land -- redone elsewhere"}),
        encoding="utf-8",
    )
    world.lease("fx-fresh", created_at=_now_stamp())
    target = LS.write(world.root)
    assert target == world.root / LS.SNAPSHOT_REL
    doc = json.loads(target.read_text(encoding="utf-8"))
    rows = doc["leases"]
    assert rows["fx-done"]["changed"] == ["a_done.py"], rows["fx-done"]
    assert rows["fx-done"]["status"] == LS.FINISHED, rows["fx-done"]
    assert rows["fx-held"]["dirty"] == ["new.txt"], rows["fx-held"]
    assert rows["fx-held"]["changed"] == []
    assert rows["fx-held"]["hold"]["never"] is True
    assert rows["fx-held"]["status"] == LS.IDLE, "an old lease no transcript names is idle"
    assert rows["fx-fresh"]["status"] == LS.WRITING, "a lease cut moments ago may still be starting"
    assert rows["fx-fresh"]["hold"] is None
    assert abs(doc["written_at"] - time.time()) < 120


def test_a_hold_that_is_not_never_land_reads_never_false(world):
    world.lease("fx-wait")
    (world.store / "fx-wait.hold").write_text(
        json.dumps({"item": "abcd1234", "reason": "wait for the docs pass"}), encoding="utf-8"
    )
    assert LS.read_hold(world.root, "fx-wait")["never"] is False
    (world.store / "fx-wait.hold").write_text(
        json.dumps({"item": "abcd1234", "reason": "parked", "never": True}), encoding="utf-8"
    )
    assert LS.read_hold(world.root, "fx-wait")["never"] is True


def test_a_transcript_naming_the_lease_path_decides_writing_or_finished(world):
    path = world.lease("fx-4")
    longer = world.lease("fx-40")
    world.agent("aaa1", "work", [str(path)], finished=False)
    doc = LS.build(world.root)
    assert doc["leases"]["fx-4"]["status"] == LS.WRITING
    assert doc["leases"]["fx-4"]["writer"] == "aaa1"
    assert doc["leases"]["fx-40"]["status"] == LS.IDLE, (
        "a path that only starts with fx-4's is fx-40's"
    )
    world.agent("aaa1", "work", [str(path)], finished=True)
    world.agent("bbb2", "work", [str(longer)], finished=False)
    doc = LS.build(world.root)
    assert doc["leases"]["fx-4"]["status"] == LS.FINISHED, doc["leases"]["fx-4"]
    assert doc["leases"]["fx-40"]["status"] == LS.WRITING
    assert doc["leases"]["fx-40"]["writer"] == "bbb2"


def test_owns_check_refuses_a_tbd_writer_commit_without_owns_reported(world):
    path = world.lease("fx-tbd")
    world.agent(
        "ccc3", "Owns: tbd -- the release lane\nAccept: `pytest x`", [str(path)], finished=False
    )
    refusal = LS.owns_check(path, "fix: a thing\n\nPR-TASK: 29d3123a\n")
    assert "Owns-Reported:" in refusal
    assert "the release lane" in refusal
    assert "ccc3" in refusal
    assert LS.owns_check(path, "fix: a thing\n\nOwns-Reported: a.py, b.py\n") == ""


def test_owns_check_admits_a_writer_with_a_file_list(world):
    path = world.lease("fx-listed")
    world.agent("ddd4", "Owns: a.py\nAccept: `pytest x`", [str(path)], finished=False)
    assert LS.owns_check(path, "fix: a thing\n") == ""


def test_owns_check_admits_when_no_writer_names_the_lease(world):
    path = world.lease("fx-nobody")
    assert LS.owns_check(path, "fix: a thing\n") == ""


def test_a_path_that_only_starts_with_the_lease_path_is_another_lease(world):
    """With one needle, alternation order cannot help: the id boundary alone keeps `fx-7` out of a transcript that names `fx-70`."""
    path = world.lease("fx-7")
    world.agent("fff6", "Owns: tbd -- docs", [str(path) + "0/x.py"], finished=False)
    assert LS.owns_check(path, "docs: x\n") == ""
    assert LS.build(world.root)["leases"]["fx-7"]["status"] == LS.IDLE


def test_the_owns_check_command_exits_1_with_the_refusal_and_0_with_the_line(world):
    path = world.lease("fx-cli")
    world.agent("eee5", "Owns: tbd -- docs", [str(path)], finished=False)
    env = dict(os.environ, PYTHONPATH=str(paths.CI_DIR))
    argv = [sys.executable, "-m", "rediacc_ci.dev.lease_snapshot", "owns-check", str(path)]
    bad = subprocess.run(
        argv, input="docs: x\n", capture_output=True, text=True, env=env, check=False
    )
    assert bad.returncode == 1, bad.stderr
    assert "Owns-Reported:" in bad.stderr
    assert bad.stdout == ""
    good = subprocess.run(
        argv,
        input="docs: x\n\nOwns-Reported: d.md\n",
        capture_output=True,
        text=True,
        env=env,
        check=False,
    )
    assert good.returncode == 0, good.stderr
    usage = subprocess.run(argv[:4], capture_output=True, text=True, env=env, check=False)
    assert usage.returncode == 2
    assert "usage" in usage.stderr


def test_spawn_write_builds_the_snapshot_in_a_detached_process(world):
    world.lease("fx-bg")
    target = world.root / LS.SNAPSHOT_REL
    assert not target.exists()
    pid = LS.spawn_write(world.root)
    assert pid > 0
    deadline = time.monotonic() + 120
    while not target.exists() and time.monotonic() < deadline:
        time.sleep(0.2)
    doc = json.loads(target.read_text(encoding="utf-8"))
    assert "fx-bg" in doc["leases"]

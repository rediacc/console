"""`rediacc_ci.dev.lease_snapshot`: the file the spawn guard `block_writer_brief` reads (rail 6, operator rulings ASKED:2026-12-04T18:10Z).

A real repository with real leases: a finished one with an unlanded commit, an idle held one with an untracked file, a fresh one nothing has written to, and agent transcripts under a fixture config directory naming lease paths. Both directions of each status: the finished mark present or not, a transcript naming the path or a longer one that only starts with it, the agent's own finished mark set or not. The commit side of `Owns: tbd` is driven in process and as the `owns-check` command.
"""

from __future__ import annotations

import concurrent.futures
import datetime
import fcntl
import json
import os
import re
import subprocess
import sys
import threading
import time
from typing import Any, cast

import pytest

from rediacc_ci import paths
from rediacc_ci.dev import land_queue, worktree, worktree_lease
from rediacc_ci.dev import lease_snapshot as LS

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
        ["git", "-C", str(cwd), *args],
        capture_output=True,
        text=True,
        check=True,
        env={**os.environ, **GIT_ENV},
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


def _enqueue(world, lease_id, n=1):
    """One `enqueue` event in the land queue's log, as `./run.sh worktree land --queue <id>` appends it."""
    with open(world.root / ".git" / LS.LAND_QUEUE, "a", encoding="utf-8") as out:
        out.write(json.dumps({"event": "enqueue", "ids": [lease_id], "n": n, "me": OWNER}) + "\n")


def test_a_fresh_lease_queued_for_landing_reads_finished_and_an_unqueued_one_still_starting(world):
    """#bebdfc5b: lease d778be9d-1448 was cut 562 s before a spawn, its writer (briefed to cut its own lease, so no brief names the path) had committed and queued it as entry 1454, and the guard still refused the spawn as "still being written"."""
    world.lease("fx-queued", created_at=_now_stamp())
    world.lease("fx-starting", created_at=_now_stamp())
    _enqueue(world, "fx-queued")
    rows = LS.build(world.root)["leases"]
    assert rows["fx-queued"]["status"] == LS.FINISHED, rows["fx-queued"]
    assert "land queue" in rows["fx-queued"]["why"], rows["fx-queued"]
    assert rows["fx-starting"]["status"] == LS.WRITING, rows["fx-starting"]
    assert "may still be starting" in rows["fx-starting"]["why"], rows["fx-starting"]


def test_a_live_writer_outvotes_the_queue(world):
    """A lease queued once and then worked again (`Works-In-Lease`) is still being written while that agent runs."""
    path = world.lease("fx-again", created_at=_now_stamp())
    _enqueue(world, "fx-again")
    world.agent("a2a2", "Works-In-Lease: fx-again, tree %s" % path, [], finished=False)
    row = LS.build(world.root)["leases"]["fx-again"]
    assert row["status"] == LS.WRITING, row
    got = LS.recheck(world.root, {"fx-again": row})
    assert got["fx-again"][0] == LS.WRITING, got


def test_recheck_reads_a_queued_lease_finished(world):
    """The snapshot can predate the enqueue; the second look reads the queue now."""
    world.lease("fx-late", created_at=_now_stamp())
    row = LS.build(world.root)["leases"]["fx-late"]
    assert row["status"] == LS.WRITING, row
    assert LS.recheck(world.root, {"fx-late": row})["fx-late"][0] == LS.WRITING
    _enqueue(world, "fx-late")
    got = LS.recheck(world.root, {"fx-late": row})
    assert got["fx-late"][0] == LS.FINISHED, got
    assert LS.recheck(world.root, {"fx-late": {"status": LS.WRITING}})["fx-late"][0] == LS.FINISHED


def test_an_unreadable_queue_line_queues_nothing_and_the_rest_still_reads(world):
    world.lease("fx-q1", created_at=_now_stamp())
    (world.root / ".git" / LS.LAND_QUEUE).write_text("{not json\n", encoding="utf-8")
    _enqueue(world, "fx-q1", n=2)
    assert LS.build(world.root)["leases"]["fx-q1"]["status"] == LS.FINISHED


def test_the_queue_file_name_is_the_land_queues():
    assert LS.LAND_QUEUE == land_queue.QUEUE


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


def test_a_released_hold_reads_as_no_hold(world):
    world.lease("fx-done")
    (world.store / "fx-done.hold").write_text(
        json.dumps({"item": "abcd1234", "reason": "wait", "state": "released"}), encoding="utf-8"
    )
    assert LS.read_hold(world.root, "fx-done") is None
    (world.store / "fx-done.hold").write_text(
        json.dumps({"item": "abcd1234", "reason": "wait", "state": "held"}), encoding="utf-8"
    )
    assert LS.read_hold(world.root, "fx-done")["reason"] == "wait"


def test_a_brief_naming_the_lease_path_decides_writing_or_finished(world):
    path = world.lease("fx-4")
    longer = world.lease("fx-40")
    world.agent("aaa1", "work in %s" % path, [], finished=False)
    doc = LS.build(world.root)
    assert doc["leases"]["fx-4"]["status"] == LS.WRITING
    assert doc["leases"]["fx-4"]["writer"] == "aaa1"
    assert doc["leases"]["fx-40"]["status"] == LS.IDLE, (
        "a path that only starts with fx-4's is fx-40's"
    )
    world.agent("aaa1", "work in %s" % path, [], finished=True)
    world.agent("bbb2", "work in %s" % longer, [], finished=False)
    doc = LS.build(world.root)
    assert doc["leases"]["fx-4"]["status"] == LS.FINISHED, doc["leases"]["fx-4"]
    assert doc["leases"]["fx-40"]["status"] == LS.WRITING
    assert doc["leases"]["fx-40"]["writer"] == "bbb2"


def test_back_to_back_leases_each_map_to_the_agent_whose_brief_names_it(world):
    """#a4d61223: leases cut back to back, the first spawn for the first refused, then one writer each. The first writer's tool output lists the second lease's tree (a process listing); the second lease is still its own writer's, and reads finished once that writer finishes."""
    first = world.lease("fx-676")
    second = world.lease("fx-677")
    # The refused spawn for fx-676 never started, so it left no transcript: nothing to plant.
    world.agent(
        "a13e",
        "Work ONLY in the lease tree %s" % first,
        ["node %s/node_modules/.bin/tsx scripts/ci-runner/run.ts --narrow" % second],
        finished=False,
    )
    world.agent("a913", "Work ONLY in the lease tree %s" % second, [], finished=True)
    doc = LS.build(world.root)
    rows = doc["leases"]
    assert rows["fx-676"]["writer"] == "a13e", rows["fx-676"]
    assert rows["fx-676"]["status"] == LS.WRITING, rows["fx-676"]
    assert rows["fx-677"]["writer"] == "a913", rows["fx-677"]
    assert rows["fx-677"]["status"] == LS.FINISHED, rows["fx-677"]
    assert rows["fx-677"]["why"] == "agent a913 finished", rows["fx-677"]


def test_a_lease_named_only_in_tool_output_has_no_writer(world):
    path = world.lease("fx-out")
    world.agent("b0b0", "an unrelated brief", ["%s/x.py" % path], finished=False)
    row = LS.build(world.root)["leases"]["fx-out"]
    assert row["writer"] == "", row
    assert row["status"] == LS.IDLE, row
    assert LS.owns_check(path, "docs: x\n") == ""


def test_a_finished_writers_lease_reads_finished(world):
    path = world.lease("fx-fin")
    world.agent("c1c1", "Work ONLY in the lease tree %s" % path, [], finished=True)
    row = LS.build(world.root)["leases"]["fx-fin"]
    assert row["status"] == LS.FINISHED, row
    assert row["writer"] == "c1c1", row


def _writing_row(path):
    return {
        "owner": OWNER,
        "path": str(path),
        "status": LS.WRITING,
        "why": "agent old0 has no finished mark",
    }


def test_recheck_reads_a_writing_row_finished_once_its_agent_has_finished(world):
    """#56adf601: the snapshot read lease 1125 as writing minutes after its writer's meta held finished; the second look reads the meta now."""
    path = world.lease("fx-lag")
    world.agent("d1d1", "Work ONLY in the lease tree %s" % path, [], finished=False)
    row = LS.build(world.root)["leases"]["fx-lag"]
    assert row["status"] == LS.WRITING, row
    world.agent("d1d1", "Work ONLY in the lease tree %s" % path, [], finished=True)
    assert LS.recheck(world.root, {"fx-lag": row}) == {
        "fx-lag": (LS.FINISHED, "agent d1d1 finished")
    }


def test_recheck_keeps_writing_for_an_unfinished_agent_whose_transcript_moved(world):
    path = world.lease("fx-run")
    world.agent("e1e1", "Work ONLY in the lease tree %s" % path, [], finished=False)
    got = LS.recheck(world.root, {"fx-run": _writing_row(path)})
    assert got == {"fx-run": (LS.WRITING, "agent e1e1 has no finished mark")}, got


def test_recheck_keeps_writing_when_the_agent_meta_cannot_be_read(world):
    path = world.lease("fx-bad")
    world.agent("f1f1", "Work ONLY in the lease tree %s" % path, [], finished=True)
    meta = next(world.config.glob("projects/*/*/subagents/agent-f1f1.meta.json"))
    meta.write_text("{not json", encoding="utf-8")
    got = LS.recheck(world.root, {"fx-bad": _writing_row(path)})
    assert got["fx-bad"][0] == LS.WRITING, got


def test_recheck_keeps_the_rows_word_when_no_agent_names_the_lease(world):
    path = world.lease("fx-none")
    got = LS.recheck(world.root, {"fx-none": _writing_row(path)})
    assert got == {"fx-none": (LS.WRITING, "agent old0 has no finished mark")}, got


def test_recheck_reads_the_harness_finished_mark_and_a_row_with_no_path_from_its_record(world):
    world.lease("fx-mark")
    (world.store / "fx-mark.finished").write_text('{"agent": "x"}', encoding="utf-8")
    path = world.lease("fx-rec")
    world.agent("g1g1", "Work ONLY in the lease tree %s" % path, [], finished=True)
    got = LS.recheck(
        world.root,
        {"fx-mark": {"status": LS.WRITING}, "fx-rec": {"status": LS.WRITING, "owner": OWNER}},
    )
    assert got == {
        "fx-mark": (LS.FINISHED, "the harness's finished mark"),
        "fx-rec": (LS.FINISHED, "agent g1g1 finished"),
    }, got


def test_owns_check_refuses_a_tbd_writer_commit_without_owns_reported(world):
    path = world.lease("fx-tbd")
    world.agent(
        "ccc3",
        "Owns: tbd -- the release lane\nAccept: `pytest x`\nWork in %s" % path,
        [],
        finished=False,
    )
    refusal = LS.owns_check(path, "fix: a thing\n\nPR-TASK: 29d3123a\n")
    assert "Owns-Reported:" in refusal
    assert "the release lane" in refusal
    assert "ccc3" in refusal
    assert LS.owns_check(path, "fix: a thing\n\nOwns-Reported: a.py, b.py\n") == ""


def test_owns_check_admits_a_writer_with_a_file_list(world):
    path = world.lease("fx-listed")
    world.agent("ddd4", "Owns: a.py\nAccept: `pytest x`\nWork in %s" % path, [], finished=False)
    assert LS.owns_check(path, "fix: a thing\n") == ""


def test_owns_check_admits_when_no_writer_names_the_lease(world):
    path = world.lease("fx-nobody")
    assert LS.owns_check(path, "fix: a thing\n") == ""


def test_a_path_that_only_starts_with_the_lease_path_is_another_lease(world):
    """With one needle, alternation order cannot help: the id boundary alone keeps `fx-7` out of a transcript that names `fx-70`."""
    path = world.lease("fx-7")
    world.agent("fff6", "Owns: tbd -- docs\nWork in %s0/x.py" % path, [], finished=False)
    assert LS.owns_check(path, "docs: x\n") == ""
    assert LS.build(world.root)["leases"]["fx-7"]["status"] == LS.IDLE


def test_the_owns_check_command_exits_1_with_the_refusal_and_0_with_the_line(world):
    path = world.lease("fx-cli")
    world.agent("eee5", "Owns: tbd -- docs\nWork in %s" % path, [], finished=False)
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
    proc = LS.spawn_write(world.root)
    assert proc.wait(timeout=120) == 0
    doc = json.loads(target.read_text(encoding="utf-8"))
    assert "fx-bg" in doc["leases"]


def _lock_paths(world):
    target = world.root / LS.SNAPSHOT_REL
    return (
        target,
        target.with_name(target.name + LS.LOCK_SUFFIX),
        target.with_name(target.name + LS.PENDING_SUFFIX),
    )


def test_a_spawn_that_finds_a_build_running_builds_nothing_and_queues_a_rebuild(world):
    """Single flight (review e9fd247e.2): with the lock held, the call returns at once and leaves the pending mark."""
    world.lease("fx-sf")
    target, lock, pending = _lock_paths(world)
    target.parent.mkdir(parents=True, exist_ok=True)
    with open(lock, "a", encoding="utf-8") as handle:
        fcntl.flock(handle, fcntl.LOCK_EX)
        assert LS.write_coalesced(world.root) is None
    assert not target.exists()
    assert pending.exists()


def test_the_build_that_holds_the_lock_rebuilds_once_for_a_mark_left_meanwhile(world, monkeypatch):
    world.lease("fx-sf2")
    target, _lock, pending = _lock_paths(world)
    real = LS.write
    calls = []

    def write_and_get_marked(root, now=None):
        calls.append(1)
        if len(calls) == 1:
            pending.touch()  # a second spawn arrived while this build ran
        return real(root, now)

    monkeypatch.setattr(LS, "write", write_and_get_marked)
    assert LS.write_coalesced(world.root) == target
    assert len(calls) == 2
    assert not pending.exists()


def test_a_lone_spawn_builds_once_and_leaves_no_mark(world, monkeypatch):
    """Silent control: no other build, so one build, the path, and no pending mark."""
    world.lease("fx-sf3")
    target, _lock, pending = _lock_paths(world)
    real = LS.write
    calls: list[Any] = []
    monkeypatch.setattr(
        LS, "write", lambda r, now=None: cast("Any", calls).append(1) or real(r, now)
    )
    assert LS.write_coalesced(world.root) == target
    assert len(calls) == 1
    assert not pending.exists()
    assert "fx-sf3" in json.loads(target.read_text(encoding="utf-8"))["leases"]


@pytest.mark.parametrize("verb", ["lease", "commit", "land", "gc", "leases"])
def test_the_lease_changing_verbs_start_the_snapshot_build(verb, monkeypatch):
    """c67c77b6.3, e9fd247e.1: lease, commit and land each end with `spawn_write`; the control verbs that change no lease do not."""
    spawned: list[Any] = []
    monkeypatch.setattr(LS, "spawn_write", spawned.append)
    monkeypatch.setitem(worktree.COMMANDS, verb, lambda _args: 0)
    assert worktree.main([verb]) == 0
    assert bool(spawned) is (verb in ("lease", "commit", "land"))
    # A refused verb changed no lease, so it starts no build.
    spawned.clear()
    monkeypatch.setitem(worktree.COMMANDS, verb, lambda _args: 1)
    assert worktree.main([verb]) == 1
    assert not spawned


def test_a_failed_snapshot_spawn_never_fails_the_verb(monkeypatch):
    def boom(_root):
        raise OSError("no fork")

    monkeypatch.setattr(LS, "spawn_write", boom)
    monkeypatch.setitem(worktree.COMMANDS, "lease", lambda _args: 0)
    assert worktree.main(["lease"]) == 0


MIN_OVERLAPPING_READS = 5


def _add_loop_while(reader, tmp_path, rounds=100, min_reads=MIN_OVERLAPPING_READS):
    """Failures of `git add` in a scratch tree while `reader()` runs in a loop beside it. At least `min_reads` reads must overlap the writes."""

    repo = tmp_path / "scratch"
    repo.mkdir()
    _git(repo, "init", "-q")
    for n in range(300):
        (repo / f"f{n}.txt").write_text("x\n", encoding="utf-8")
    _git(repo, "add", "-A")
    _git(
        repo, "commit", "-q", "--no-gpg-sign", "-m", "chore: seed", "--author=t <t@example.invalid>"
    )
    stop = threading.Event()
    # Each read's monotonic finish time, so only the reads that finished before the write loop ended (and so also started before it) count as overlapping it; a read still running at `stop.set()` does not (review e059e407.1).
    reads = []

    def spin():
        while not stop.is_set():
            reader(repo)
            reads.append(time.monotonic())

    pool = concurrent.futures.ThreadPoolExecutor(max_workers=1)
    spinner = pool.submit(spin)
    failures = []
    writes_ended = None
    try:
        for n in range(rounds):
            # A fresh mtime makes the next status want an opportunistic index refresh.
            for k in range(0, 300, 3):
                os.utime(repo / f"f{k}.txt", None)
            (repo / "new.txt").write_text(f"{n}\n", encoding="utf-8")
            done = subprocess.run(
                ["git", "-C", str(repo), "add", "--", "new.txt"],
                capture_output=True,
                text=True,
                check=False,
            )
            if done.returncode != 0 and "index.lock" in done.stderr:
                failures.append(done.stderr)
        writes_ended = time.monotonic()
    finally:
        stop.set()
        spinner.result()  # re-raises whatever killed the reader, so a dead reader cannot pass vacuously
        pool.shutdown()
    overlapping = [r for r in reads if r <= writes_ended]
    assert len(overlapping) >= min_reads, f"only {len(overlapping)} reads overlapped the writes"
    return failures


def test_the_snapshot_status_read_never_collides_with_a_writers_git_add(tmp_path):
    failures = _add_loop_while(lambda repo: LS._dirty({".": repo}), tmp_path)
    assert failures == []


def test_control_a_plain_status_loop_still_collides_with_git_add(tmp_path):
    def plain(repo):
        subprocess.run(
            ["git", "-C", str(repo), "status", "--porcelain=v1"],
            check=False,
            capture_output=True,
            text=True,
        )

    assert _add_loop_while(plain, tmp_path)


def test_control_a_read_that_finishes_after_the_writes_is_not_an_overlapping_read(tmp_path):
    """Review e059e407.1: a read still running when the write loop ends finishes after `stop.set()`, and it overlapped no write that the count can vouch for. One write round beside one read that outlasts it must count zero overlapping reads, so `min_reads=1` fails."""

    def outlasting(_repo):
        time.sleep(2)

    with pytest.raises(AssertionError, match="only 0 reads overlapped"):
        _add_loop_while(outlasting, tmp_path, rounds=1, min_reads=1)


def test_the_detached_build_inherits_no_optional_locks(monkeypatch):
    seen = {}
    monkeypatch.setattr(
        LS,
        "subprocess",
        type(
            "S",
            (),
            {"Popen": staticmethod(lambda *_a, **k: seen.update(k) or object()), "DEVNULL": -3},
        ),
    )
    LS.spawn_write(paths.CI_DIR.parent)
    assert seen["env"]["GIT_OPTIONAL_LOCKS"] == "0"

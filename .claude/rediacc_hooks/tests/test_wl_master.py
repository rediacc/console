"""The Stop hook drives one master (operator ruling R61, ASKED:2026-12-07T07:45Z; `.claude/hooks/stop/wl_master.py`).

THE HARM. Session 5646b51c, scoped to one task in the main checkout while another session drove the PR plan, was blocked about 20 consecutive stops by `writers-now-due` and `plan-pr-open`, the driving session's duties (hint proposals 900d90e4 and c0d40797). The ruling: the Stop hook blocks only the main session, and every other session's stop exits with no block.

EVERY CASE HAS BOTH DIRECTIONS. A peer that must exit unblocked sits beside the master, on the same world, that must still be blocked; a role that must be claimed sits beside the one that must not move. The end-to-end pair drives the real hook, so a regression in `_peer_exit` turns the peer case red (watched red once with the `_peer_exit` call removed from worklist.py).
"""

from __future__ import annotations

import json
import os
import pathlib
import shutil
import subprocess
import time

import pytest

from rediacc_hooks.tests import wlfix

MS = wlfix.import_wl("wl_master")
C = wlfix.import_wl("wl_core")
S = wlfix.import_wl("wl_store")
W = wlfix.import_wl("wl_wake")
SR = wlfix.import_wl("wl_schedred")

PEER = "cafe1234"


def marker_of(wl) -> dict:
    return json.loads((wl.proj / ".git" / "rediacc-master.json").read_text(encoding="utf-8"))


# ---------------------------------------------------------------- end to end, the real hook


def test_a_peer_stop_exits_with_no_block_while_the_master_is_still_blocked(wl):
    """THE RULING, on one world: an open item blocks its owner's stop. The master's stop is blocked by its item exactly as before; the peer's stop, holding an open item of its own, exits with one advisory line and no block, and still writes its liveness record."""
    assert wl.cli("--master-set", wlfix.ME).rc == 0
    assert marker_of(wl)["how"] == "verb"
    wl.add_item("- [ ] (%s) the master's own open work" % wlfix.ME)
    wl.add_item("- [ ] (%s) the peer's own open work" % PEER)

    master = wl.run()
    assert master.decision == "block", master.out[:1500]
    assert "is a peer" not in master.out

    peer = wl.run_as(PEER)
    assert peer.rc == 0
    assert peer.decision == "allow", peer.out[:1500]
    lines = [ln for ln in peer.out.splitlines() if ln.strip()]
    assert len(lines) == 1, "a peer gets at most one advisory line: %r" % peer.out
    said = json.loads(lines[0])["systemMessage"]
    assert said.startswith("Stop hook: %s is a peer, no check ran" % PEER), said
    assert "development master %s" % wlfix.ME in said
    assert "worklist.py --master-set %s" % PEER in said
    assert "\n" not in said
    assert wl.stem(".lastevent-%s.json" % PEER).is_file(), (
        "the peer's liveness record was not written"
    )


def test_the_stop_of_a_side_session_says_nothing_even_where_it_would_be_the_master(wl):
    """Operator request 2026-12-27: side sessions run with hooks on, and the Stop hook is as at `effort: off` for them. Its environment says so, wherever it stands: a clone of its own has no marker, and there it would become the default master. CONTROL: the same stop without the variable is blocked."""
    wl.add_item("- [ ] (%s) open work" % wlfix.ME)
    side = wl.run({"REDIACC_SIDE_SESSION": "1"})
    assert side.rc == 0
    assert side.out.strip() == "", side.out[:1500]
    assert not (wl.proj / ".git" / "rediacc-master.json").exists(), (
        "a side session claimed the role"
    )
    assert wl.stem(".lastevent-%s.json" % wlfix.ME[:8]).is_file(), "no liveness record"
    assert wl.run().decision == "block"


def test_only_the_value_one_and_a_readable_stop_make_a_side_session(wl):
    """Another value, a payload that is no JSON and one with no session id run the full battery as without the variable (review 6acbb975)."""
    wl.add_item("- [ ] (%s) open work" % wlfix.ME)
    for value in ("0", "false", ""):
        assert wl.run({"REDIACC_SIDE_SESSION": value}).decision == "block", repr(value)
    for payload in ("no json", json.dumps({"cwd": str(wl.proj)})):
        plain = wl.python([], stdin=payload, env=dict(wl.env))
        side = wl.python([], stdin=payload, env={**wl.env, "REDIACC_SIDE_SESSION": "1"})
        assert plain.out.strip(), (payload, plain.err[:600])
        assert side.decision == plain.decision, (payload, side.out[:600], side.err[:600])
        assert side.out.strip(), (payload, side.err[:600])


def test_with_no_marker_the_first_development_tree_session_is_the_default_master(wl):
    """No marker: the development-tree session that stops first claims the role (how `default`) and runs the battery; a second session then reads the marker and is a peer. The control is the first stop itself: it must be blocked, not exited."""
    assert not (wl.proj / ".git" / "rediacc-master.json").exists()
    wl.add_item("- [ ] (%s) open work" % wlfix.ME)
    wl.add_item("- [ ] (%s) open work of the second session" % PEER)
    first = wl.run()
    assert first.decision == "block", first.out[:1500]
    rec = marker_of(wl)
    assert rec["session"].startswith(wlfix.ME), rec
    assert rec["how"] == "default", rec
    second = wl.run_as(PEER)
    assert second.decision == "allow", second.out[:1500]
    assert "is a peer" in second.out, second.out[:1500]


def test_master_set_moves_the_role_and_the_old_master_becomes_a_peer(wl):
    """`--master-set` takes the role from a live master; the displaced session's next stop is a peer's and names the new master and its own claim command."""
    assert wl.cli("--master-set", wlfix.ME).rc == 0
    got = wl.cli_as(PEER, "--master-set", PEER)
    assert got.rc == 0, got.out + got.err
    assert "was %s" % wlfix.ME in got.out, got.out + got.err
    rec = marker_of(wl)
    assert rec["session"].startswith(PEER), rec
    assert rec["prev"].startswith(wlfix.ME), rec
    wl.add_item("- [ ] (%s) open work" % wlfix.ME)
    old = wl.run()
    assert old.decision == "allow", old.out[:1500]
    assert "development master %s" % PEER in old.out, old.out[:1500]
    assert "--master-set %s" % wlfix.ME in old.out
    status = wl.cli("--master-status")
    assert status.rc == 0, status.out
    assert PEER in status.out, status.out
    assert "by verb" in status.out, status.out


# ---------------------------------------------------------------- decide(), in a real git repository


def _git(cwd, *args):
    done = subprocess.run(["git", *args], cwd=str(cwd), capture_output=True, text=True, check=False)
    assert done.returncode == 0, "git %s: %s" % (" ".join(args), done.stderr)
    return done.stdout.strip()


@pytest.fixture
def repo(tmp_path, monkeypatch):
    """A real repository with one commit, its store, temp dir and transcript directory pinned into the case."""
    main = tmp_path / "console"
    main.mkdir()
    _git(main, "init", "-q", "-b", "main")
    _git(main, "config", "user.email", "t@t")
    _git(main, "config", "user.name", "t")
    (main / "f").write_text("x\n", encoding="utf-8")
    _git(main, "add", "f")
    _git(main, "commit", "-qm", "base")
    projects = tmp_path / "projects"
    projects.mkdir()
    store = tmp_path / "store"
    store.mkdir()
    tmp = tmp_path / "tmp"
    tmp.mkdir()
    monkeypatch.setenv("WORKLIST_PROJECTS_DIR", str(projects))
    monkeypatch.setenv("WORKLIST_STORE_DIR", str(store))
    monkeypatch.setenv("TMPDIR", str(tmp))
    monkeypatch.setenv("CLAUDE_PROJECT_DIR", str(main))
    return main, projects


def transcript(projects, sid, age_hours=0.0, first=None):
    path = projects / ("%s.jsonl" % sid)
    rec = first or {"type": "user", "uuid": "u-%s" % sid, "parentUuid": None}
    path.write_text(json.dumps(rec) + "\n", encoding="utf-8")
    when = time.time() - age_hours * 3600
    os.utime(path, (when, when))
    return path


def test_a_live_master_keeps_the_role_and_a_stale_one_hands_it_on(repo):
    main, projects = repo
    MS.write_marker(main, "aaaaaaaa-0000", "verb")
    transcript(projects, "aaaaaaaa-0000", age_hours=0.5)
    v = MS.decide("bbbbbbbb-1111", str(main))
    assert v.role == MS.PEER, v
    assert "aaaaaaaa is the master" in v.why, v
    assert MS.read_marker(main)[0]["session"] == "aaaaaaaa-0000"
    # One planted fact changed: the master's newest transcript write is older than MASTER_STALE_HOURS.
    transcript(projects, "aaaaaaaa-0000", age_hours=MS.MASTER_STALE_HOURS + 0.5)
    v = MS.decide("bbbbbbbb-1111", str(main))
    assert v.role == MS.MASTER, v
    assert v.wrote == "stale", v
    rec = MS.read_marker(main)[0]
    assert rec["session"] == "bbbbbbbb-1111", rec
    assert rec["prev"] == "aaaaaaaa-0000", rec


def test_an_unmeasurable_master_age_is_never_stale(repo):
    """No transcript for the named master: the age cannot be measured, so the role does not move (a wrong takeover is the harm itself)."""
    main, _projects = repo
    MS.write_marker(main, "aaaaaaaa-0000", "verb")
    v = MS.decide("bbbbbbbb-1111", str(main))
    assert v.role == MS.PEER, v
    assert "unmeasured" in v.why, v


def test_a_compaction_successor_inherits_the_role_and_a_fresh_session_does_not(repo):
    """A recorded lineage edge plus a transcript that opens with a compact_boundary hands the role on (how `lineage`); the same edge with a transcript that does not open with one is refused, since only a compaction successor can be one."""
    main, projects = repo
    MS.write_marker(main, "aaaaaaaa-0000", "verb")
    transcript(projects, "aaaaaaaa-0000", age_hours=0.1)

    worklist = C.worklist_for(str(main))
    S.append_events(
        worklist,
        [
            {
                "ev": "lineage",
                "at": C.stamp_now(),
                "by": "cccccccc",
                "prev": "aaaaaaaa-0000",
                "next": "cccccccc-2222",
            }
        ],
    )
    plain = transcript(projects, "cccccccc-2222")
    v = MS.decide("cccccccc-2222", str(main), transcript=str(plain))
    assert v.role == MS.PEER, v
    boundary = {"type": "system", "subtype": "compact_boundary", "parentUuid": None, "uuid": "b1"}
    tx = transcript(projects, "cccccccc-2222", first=boundary)
    v = MS.decide("cccccccc-2222", str(main), transcript=str(tx))
    assert v.role == MS.MASTER, v
    assert v.wrote == "lineage", v
    assert MS.read_marker(main)[0]["session"] == "cccccccc-2222"


def test_a_defective_marker_is_named_and_replaced_only_by_the_development_tree(repo):
    main, _projects = repo
    where = main / ".git" / MS.MARKER_NAME
    where.write_text("{not json", encoding="utf-8")
    rec, problem = MS.read_marker(main)
    assert rec is None
    assert "not JSON" in problem
    v = MS.decide("bbbbbbbb-1111", str(main), write=False)
    assert v.role == MS.MASTER, v
    assert v.problem, v
    assert v.wrote == "", v
    assert where.read_text(encoding="utf-8") == "{not json", "a read-only decision wrote"
    v = MS.decide("bbbbbbbb-1111", str(main))
    assert v.role == MS.MASTER, v
    assert v.wrote == "defect", v
    assert MS.read_marker(main)[0]["how"] == "defect"


def test_the_exclusive_default_claim_has_one_winner(repo):
    main, _projects = repo
    assert MS.write_marker(main, "aaaaaaaa-0000", "default", exclusive=True) is True
    assert MS.write_marker(main, "bbbbbbbb-1111", "default", exclusive=True) is False
    assert MS.read_marker(main)[0]["session"] == "aaaaaaaa-0000"
    assert not list((main / ".git").glob(MS.MARKER_NAME + ".*.tmp")), "a temp file was left behind"


def test_the_exclusive_claim_still_has_one_winner_where_hard_links_are_refused(repo, monkeypatch):
    """review 0f4bb0a2.3: a filesystem that refuses os.link must not crash the default claim; O_EXCL keeps the single winner."""
    main, _projects = repo

    def refuse(*_a, **_kw):
        raise OSError(1, "Operation not permitted")

    monkeypatch.setattr(os, "link", refuse)
    assert MS.write_marker(main, "aaaaaaaa-0000", "default", exclusive=True) is True
    assert MS.write_marker(main, "bbbbbbbb-1111", "default", exclusive=True) is False
    assert MS.read_marker(main)[0]["session"] == "aaaaaaaa-0000"
    monkeypatch.undo()
    assert not list((main / ".git").glob(MS.MARKER_NAME + ".*.tmp")), "a temp file was left behind"


def test_a_lease_session_is_a_peer_and_the_landing_session_keeps_its_role(repo):
    """A session standing in a lease tree is a peer even with no marker (the default belongs to the development tree); the landing tree's session is LANDING whatever the marker says; the development tree, same world, is the master (the control)."""
    main, _projects = repo
    lease = main / ".claude" / "worktrees" / "x-1"
    lease.parent.mkdir(parents=True)
    _git(main, "worktree", "add", "-q", "--detach", str(lease))
    v = MS.decide("bbbbbbbb-1111", str(lease), write=False)
    assert v.kind == MS.LEASE, v
    assert v.role == MS.PEER, v
    landing = (main.parent / "console-landing").resolve()
    _git(main, "worktree", "add", "-q", "-b", "1207-1", str(landing))
    (main / ".git" / "rediacc-landing.json").write_text(
        json.dumps({"path": str(landing), "branch": "1207-1"}), encoding="utf-8"
    )
    MS.write_marker(main, "aaaaaaaa-0000", "verb")
    v = MS.decide("bbbbbbbb-1111", str(landing))
    assert v.kind == MS.LANDING_TREE, v
    assert v.role == MS.LANDING, v
    assert MS.read_marker(main)[0]["session"] == "aaaaaaaa-0000", (
        "the landing session moved the marker"
    )
    v = MS.decide("aaaaaaaa-0000", str(main))
    assert v.role == MS.MASTER, v


def test_the_peer_line_is_one_line_naming_the_master_and_the_fix(repo):
    main, _projects = repo
    MS.write_marker(main, "aaaaaaaa-0000", "verb")
    v = MS.decide("bbbbbbbb-1111", str(main))
    line = MS.peer_line(v, "bbbbbbbb")
    assert "\n" not in line, line
    assert "development master aaaaaaaa" in line, line
    assert "--master-set bbbbbbbb" in line, line
    assert "—" not in line


# ---------------------------------------------------------------- the leftovers keyed for peers


def test_the_wake_arm_owes_no_staffing_for_a_peer(repo, monkeypatch):
    """wl_wake.staffing_owed (the wake arm and the Yield guard read it) stands a peer down: staffing is the master's duty. Control: the master, same world, is not stood down by it."""
    main, projects = repo
    monkeypatch.delenv("WL_STAFFING_STATE", raising=False)
    (main / "agent" / "plans").mkdir(parents=True)
    (main / "agent" / "plans" / "QUEUE.md").write_text(
        "# Queue\n\n## Settings\n\n- effort: on\n", encoding="utf-8"
    )
    MS.write_marker(main, "aaaaaaaa-0000", "verb")
    transcript(projects, "aaaaaaaa-0000", age_hours=0.1)
    peer = W.staffing_owed("bbbbbbbb", root=main, session="bbbbbbbb-1111")
    assert peer["stood"].startswith("a peer session, not the development master"), peer
    assert peer["order"] == ""
    master = W.staffing_owed("aaaaaaaa", root=main, session="aaaaaaaa-0000")
    assert not master["stood"].startswith("a peer session"), master


def test_the_master_takes_a_scheduled_red_claim_another_session_holds(repo):
    """wl_schedred.claim: a claim held by another session with a fresh brief stays with it for a non-master (the control), and the recorded master takes it at once (operator ruling R61), since the holder's stop is never blocked again."""
    main, _projects = repo

    worklist = C.worklist_for(str(main))
    assert SR.claim(worklist, "nightly", 101, "dddddddd") == "dddddddd"
    assert SR.claim(worklist, "nightly", 101, "bbbbbbbb") == "dddddddd"
    MS.write_marker(main, "aaaaaaaa-0000", "verb")
    assert SR.claim(worklist, "nightly", 101, "bbbbbbbb") == "dddddddd", (
        "a non-master took the claim"
    )
    assert SR.claim(worklist, "nightly", 101, "aaaaaaaa") == "aaaaaaaa"


def test_a_marker_holding_a_full_uuid_session_id_is_valid(repo):
    """The Stop event carries a 36-character uuid, longer than wl_core.PREFIX_RE's 32-character `<me>` cap; a marker holding it must read as the session, never as a defect (the first cut validated with PREFIX_RE and rewrote the default claim as `defect` on every stop). Control: an id shorter than eight characters is a defect."""
    main, _projects = repo
    full = "deadbeef-1111-2222-3333-444444444444"
    MS.write_marker(main, full, "default")
    rec, problem = MS.read_marker(main)
    assert rec is not None, problem
    assert rec["session"] == full, problem
    assert problem == "", problem
    v = MS.decide(full, str(main))
    assert v.role == MS.MASTER, v
    assert v.wrote == "", v
    assert v.why == "the marker names this session", v
    MS.write_marker(main, "short", "default")
    rec, problem = MS.read_marker(main)
    assert rec is None
    assert "names no session id" in problem


# ---------------------------------------------------------------- review findings d80ff3f8.1 to .4


def test_a_store_read_failure_in_the_successor_proof_leaves_a_peer_a_peer(repo, monkeypatch):
    """A peer whose transcript opens with a compact_boundary reaches the store's lineage read; a raising read must read as "not proven" (a peer, no block), never propagate into the crash handler. Control: the same world with a working read, and no lineage edge, is a peer too, so the verdict does not depend on the failure."""
    main, projects = repo
    MS.write_marker(main, "aaaaaaaa-0000", "verb")
    transcript(projects, "aaaaaaaa-0000", age_hours=0.1)
    boundary = {"type": "system", "subtype": "compact_boundary", "parentUuid": None, "uuid": "b9"}
    tx = transcript(projects, "dddddddd-3333", first=boundary)
    control = MS.decide("dddddddd-3333", str(main), transcript=str(tx))
    assert control.role == MS.PEER, control

    def boom(_start, _session):
        raise OSError("store unreadable")

    monkeypatch.setattr(MS, "_store_aliases", boom)
    v = MS.decide("dddddddd-3333", str(main), transcript=str(tx))
    assert v.role == MS.PEER, v

    def defect(_start, _session):
        raise RuntimeError("a bug in the store reader")

    monkeypatch.setattr(MS, "_store_aliases", defect)
    with pytest.raises(RuntimeError):
        MS.decide("dddddddd-3333", str(main), transcript=str(tx))


def test_master_set_accepts_the_full_session_id_the_status_verb_prints(wl):
    """`--master-status` prints and the marker stores the 36-character id; `--master-set` must take it back (it validated with the 32-character PREFIX_RE and printed the usage line). Control: a 65-character argument is still refused with the usage line."""
    full = "deadbeef-1111-2222-3333-444444444444"
    got = wl.cli("--master-set", full)
    assert got.rc == 0, got.out + got.err
    assert marker_of(wl)["session"].startswith(wlfix.ME)
    too_long = wl.cli("--master-set", "a" * 65)
    assert too_long.rc != 0
    assert "usage: worklist.py --master-set" in too_long.out + too_long.err


def test_a_failed_marker_write_leaves_no_temp_file_behind(repo, monkeypatch):
    """write_text that dies after creating the temp file (a full disk) must not leave `rediacc-master.json.<pid>.tmp` in the git dir. Control: a successful write leaves none either."""
    main, _projects = repo
    gitdir = main / ".git"
    MS.write_marker(main, "aaaaaaaa-0000", "verb")
    assert not list(gitdir.glob("rediacc-master.json.*.tmp"))
    real = pathlib.Path.write_text

    def partial(self, text, *a, **kw):
        if self.name.endswith(".tmp"):
            real(self, text[:3], *a, **kw)
            raise OSError(28, "No space left on device")
        return real(self, text, *a, **kw)

    monkeypatch.setattr(pathlib.Path, "write_text", partial)
    with pytest.raises(OSError, match="No space left"):
        MS.write_marker(main, "bbbbbbbb-1111", "verb")
    monkeypatch.undo()
    assert not list(gitdir.glob("rediacc-master.json.*.tmp")), list(gitdir.iterdir())


def test_a_peer_whose_liveness_record_cannot_be_written_still_exits_with_the_note(wl):
    """The OSError arm of `_peer_exit`: with a directory squatting on the peer's `.lastevent` path the write fails, and the stop is still allowed with the one advisory line, which says the record was not written. Control: test_a_peer_stop_exits_with_no_block... covers the writable path, whose line carries no such note."""
    assert wl.cli("--master-set", wlfix.ME).rc == 0
    wl.stem(".lastevent-%s.json" % PEER).mkdir()
    peer = wl.run_as(PEER)
    assert peer.rc == 0
    assert peer.decision == "allow", peer.out[:1500]
    lines = [ln for ln in peer.out.splitlines() if ln.strip()]
    assert len(lines) == 1, peer.out
    said = json.loads(lines[0])["systemMessage"]
    assert "the liveness record" in said, said
    assert "was not written" in said, said
    assert "IsADirectoryError" in said, said


def test_an_agent_stop_of_a_peer_session_exits_unblocked_and_the_masters_still_blocks(wl):
    """A Stop event carrying `agent_id` is decided on the session that owns the agent (review 61ff0ae5.1): an agent of a peer session exits with the peer line and no block, and the same event shape under the master's session id is still blocked by the master's open item (the control)."""
    assert wl.cli("--master-set", wlfix.ME).rc == 0
    wl.add_item("- [ ] (%s) the master's own open work" % wlfix.ME)
    wl.add_item("- [ ] (%s) the peer's own open work" % PEER)

    def agent_event(sid):
        ev = json.loads(wl.event(sid))
        ev["agent_id"] = "a1b2c3d4e5f6"
        return json.dumps(ev)

    sid = wlfix.peer_id(PEER)
    peer = wl.python([], stdin=agent_event(sid), env=wl.stop_env({"WORKLIST_SESSION_ID": sid}))
    assert peer.decision == "allow", peer.out[:1500]
    assert "Stop hook: %s is a peer, no check ran" % PEER in peer.out, peer.out[:1500]
    master = wl.run(event=agent_event(wl.sid))
    assert master.decision == "block", master.out[:1500]
    assert "is a peer" not in master.out


def test_a_start_with_no_repository_is_undecidable_and_runs_the_battery(tmp_path):
    """No `.git` above the start: no marker can be read or written, so the role is unknown and the full battery runs, never an unchecked exit (review 61ff0ae5.2). The peer direction, a repository whose marker names another live session, is test_a_live_master_keeps_the_role_and_a_stale_one_hands_it_on."""
    bare = tmp_path / "plain"
    bare.mkdir()
    v = MS.decide("bbbbbbbb-1111", str(bare))
    assert v.kind == MS.NO_REPO
    assert v.role == MS.MASTER, v
    assert "the full battery runs" in v.why


def test_master_set_is_refused_from_a_lease_tree_and_taken_from_the_main_checkout(wl):
    """Review d7a54c03.2: the refusal text says the development master is claimed from the main checkout, but only the landing tree was refused, so a writer in a lease could write the marker. The control is the same claim from the main checkout, which succeeds."""
    wl.reg_repo()
    lease = wl.proj / ".claude" / "worktrees" / "x-1"
    lease.parent.mkdir(parents=True, exist_ok=True)
    _git(wl.proj, "worktree", "add", "-q", "--detach", str(lease))
    env = dict(wl.env)
    env["CLAUDE_PROJECT_DIR"] = str(lease)
    got = wl.cli("--master-set", wlfix.ME, env=env)
    assert got.rc != 0, got.out + got.err
    assert "lease" in (got.out + got.err)
    assert not (wl.proj / ".git" / "rediacc-master.json").exists()
    ok = wl.cli("--master-set", wlfix.ME)
    assert ok.rc == 0, ok.out + ok.err


def test_a_peer_stop_with_a_broken_sibling_module_still_blocks_loudly(wl, tmp_path):
    """Review 18aaa924.1: `_peer_exit` runs before the broken-sibling block, so a peer session with ANY broken sibling exited allowed and was never told. The header invariant (a broken sibling blocks loudly, naming the module) holds for a peer too. Control: the same peer on the intact hook still exits with the peer line."""
    assert wl.cli("--master-set", wlfix.ME).rc == 0
    sid = wlfix.peer_id(PEER)
    env = wl.stop_env({"WORKLIST_SESSION_ID": sid})
    ok = wl.python([], stdin=wl.event(sid), env=env)
    assert ok.decision == "allow", ok.out[:1500]
    assert "is a peer" in ok.out, ok.out[:1500]
    copy = tmp_path / "stop"
    shutil.copytree(wlfix.STOP_DIR, copy, ignore=shutil.ignore_patterns("__pycache__"))
    (copy / "wl_retro.py").write_text("def broken(:\n", encoding="utf-8")
    wl.hook = copy / "worklist.py"
    got = wl.python([], stdin=wl.event(sid), env=env)
    assert got.decision == "block", got.out[:1500]
    assert "wl_retro" in got.out, got.out[:1500]

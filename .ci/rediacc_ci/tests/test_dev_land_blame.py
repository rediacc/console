"""`land_blame` (operator ruling #c5ade565 (c)): the stamp a landed commit carries, the writer of a lease, and `./run.sh worktree blame`.

Every repository is built under a tmp directory; nothing here reads the real checkout's store or transcripts.
"""

from __future__ import annotations

import json
import os
import subprocess
import time

import pytest

from rediacc_ci.dev import land_blame as lb
from rediacc_ci.dev import worktree_land_run, worktree_lease


def sh(cwd, *args):
    done = subprocess.run(["git", *args], cwd=str(cwd), capture_output=True, text=True, check=False)
    assert done.returncode == 0, done.stderr
    return done.stdout.strip()


def init(path):
    path.mkdir(parents=True, exist_ok=True)
    sh(path, "init", "-q", "-b", "live")
    sh(path, "config", "user.email", "t@example.invalid")
    sh(path, "config", "user.name", "t")
    return path


def commit(cwd, files, message):
    for name, text in files.items():
        target = cwd / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text)
    sh(cwd, "add", "--", *files)
    sh(cwd, "commit", "-q", "-m", message, "--", *files)
    return sh(cwd, "rev-parse", "HEAD")


def stamped(subject, lease, writer):
    return "%s\n\nPR-TASK: 1\nLease: %s\nWriter-Agent: %s" % (subject, lease, writer)


@pytest.fixture
def repo(tmp_path):
    root = init(tmp_path / "main")
    commit(root, {"a/x.txt": "0\n", "b/y.txt": "0\n"}, "base")
    return root


def test_the_held_equal_names():
    assert lb.RECORD_DIR == worktree_lease.RECORD_DIR
    assert lb.GREEN_MARKER == worktree_land_run.GREEN_MARKER


# ---- the stamp ----


def test_the_stamp_appends_both_trailers_after_the_pick_line(repo):
    body = "feat: x\n\nbody\n---\nmore\n\nPR-TASK: 1\n(cherry picked from commit %s)\n" % ("a" * 40)
    text, why = lb.stamp_text(repo, body, "d778-1", "aw1")
    assert why == ""
    assert text.endswith(
        "(cherry picked from commit %s)\nLease: d778-1\nWriter-Agent: aw1\n" % ("a" * 40)
    )
    assert "---\nmore" in text, "a --- line of the body is no patch divider"
    assert lb.trailers_of(repo, text) == {"PR-TASK": "1", "Lease": "d778-1", "Writer-Agent": "aw1"}


def test_the_stamp_replaces_a_stale_pair_rather_than_adding_a_second(repo):
    text, _why = lb.stamp_text(repo, stamped("feat: x", "old", "aw0"), "new", "aw1")
    assert text.count("Lease:") == 1, text
    assert text.count("Writer-Agent:") == 1, text
    assert lb.trailers_of(repo, text)["Writer-Agent"] == "aw1"


# ---- the writer of a lease ----


def record(root, lease_id, **fields):
    folder = root / ".git" / lb.RECORD_DIR
    folder.mkdir(parents=True, exist_ok=True)
    (folder / ("%s.json" % lease_id)).write_text(json.dumps({"id": lease_id, **fields}))


def transcript(path, rows):
    path.write_text("".join(json.dumps(r) + "\n" for r in rows))
    return str(path)


def test_the_writer_is_the_record_agent_when_there_is_one(repo):
    record(repo, "l1", agent="aharness")
    lines: list[str] = []
    assert lb.writer_of(repo, "l1", lines.append) == "aharness"
    assert lines == []


def test_the_writer_is_the_sub_agent_that_named_the_tree_first(repo, tmp_path, monkeypatch):
    tree = str(tmp_path / "worktrees" / "d778-49")
    record(repo, "l1", path=tree, owner="d778be9d", created_at="2026-12-05T06:00:00Z")
    early = transcript(
        tmp_path / "early.jsonl",
        [{"timestamp": "2026-12-05T06:01:00Z", "message": "cut %s" % tree}],
    )
    late = transcript(
        tmp_path / "late.jsonl",
        [{"timestamp": "2026-12-05T06:05:00Z", "message": "review %s/x.py" % tree}],
    )
    longer = transcript(
        tmp_path / "longer.jsonl",
        [{"timestamp": "2026-12-05T06:00:30Z", "message": "cut %s1" % tree}],
    )
    metas = {"alate": {"jsonl": late}, "aearly": {"jsonl": early}, "alonger": {"jsonl": longer}}
    monkeypatch.setattr(lb, "subagent_metas", lambda _root, _owner: metas)
    lines: list[str] = []
    assert lb.writer_of(repo, "l1", lines.append) == "aearly"
    # A longer lease id the path prefixes is not this tree; the later agent is named in a note.
    assert len(lines) == 1, lines
    assert "also: alate" in lines[0], lines
    assert "alonger" not in lines[0], lines


def test_an_undated_first_mention_counts_at_the_next_stamp_not_at_epoch_zero(tmp_path):
    tree = str(tmp_path / "worktrees" / "d778-60")
    path = transcript(
        tmp_path / "undated.jsonl",
        [
            {"message": "cut %s" % tree},
            {"timestamp": "2026-12-05T06:07:00Z", "message": "later"},
        ],
    )
    got = lb.first_mention(path, tree)
    assert got == lb._epoch("2026-12-05T06:07:00Z"), got


def test_an_undated_mention_after_a_stamp_counts_at_that_stamp(tmp_path):
    tree = str(tmp_path / "worktrees" / "d778-61")
    path = transcript(
        tmp_path / "dated.jsonl",
        [
            {"timestamp": "2026-12-05T06:03:00Z", "message": "start"},
            {"message": "cut %s" % tree},
            {"timestamp": "2026-12-05T06:09:00Z", "message": "later"},
        ],
    )
    assert lb.first_mention(path, tree) == lb._epoch("2026-12-05T06:03:00Z")


def test_an_undated_transcript_with_no_stamp_at_all_falls_back_to_its_mtime(tmp_path):
    tree = str(tmp_path / "worktrees" / "d778-62")
    path = transcript(tmp_path / "bare.jsonl", [{"message": "cut %s" % tree}])
    got = lb.first_mention(path, tree)
    assert got == pytest.approx(os.stat(path).st_mtime)
    assert got > 0


def test_control_a_transcript_not_naming_the_tree_has_no_mention(tmp_path):
    tree = str(tmp_path / "worktrees" / "d778-63")
    path = transcript(tmp_path / "other.jsonl", [{"message": "cut %s1" % tree}])
    assert lb.first_mention(path, tree) is None


def test_control_a_transcript_older_than_the_lease_is_not_read(repo, tmp_path, monkeypatch):
    tree = str(tmp_path / "worktrees" / "d778-50")
    record(repo, "l1", path=tree, owner="d778be9d", created_at="2026-12-05T06:00:00Z")
    old = transcript(tmp_path / "old.jsonl", [{"timestamp": "x", "message": tree}])
    stamp = time.mktime(time.strptime("2026-12-04", "%Y-%m-%d"))
    os.utime(old, (stamp, stamp))
    monkeypatch.setattr(lb, "subagent_metas", lambda _root, _owner: {"aold": {"jsonl": old}})
    lines: list[str] = []
    assert lb.writer_of(repo, "l1", lines.append) == lb.LEAD
    assert lines, "the lead is named with a note"
    assert lines[0].startswith("note: no sub-agent transcript of session d778be9d"), lines


def test_unreadable_transcripts_and_a_missing_record_are_named(repo, monkeypatch):
    record(repo, "l1", path="/t", owner="d778be9d")

    def refuse(_root, _owner):
        raise lb.BlameError("the sub-agents of session d778be9d cannot be located")

    monkeypatch.setattr(lb, "subagent_metas", refuse)
    lines: list[str] = []
    assert lb.writer_of(repo, "l1", lines.append) == lb.LEAD
    assert lb.writer_of(repo, "nope", lines.append) == lb.LEAD
    assert "cannot be located" in lines[0], lines
    assert lines[1].startswith("note: no lease record at "), lines


# ---- the blame walk ----


def plant_marker(root, sha):
    (root / ".git" / lb.GREEN_MARKER).write_text(
        json.dumps({"sha": sha, "known": {}, "open_delta": {}})
    )


def test_blame_ranks_the_writers_of_the_commits_since_the_marker(repo):
    plant_marker(repo, sh(repo, "rev-parse", "HEAD"))
    commit(repo, {"a/x.txt": "1\n"}, stamped("feat: one", "l1", "aw1"))
    commit(repo, {"a/x.txt": "2\n"}, stamped("feat: two", "l2", "aw2"))
    commit(repo, {"a/x.txt": "3\n"}, stamped("feat: three", "l3", "aw2"))
    commit(repo, {"a/x.txt": "4\n"}, "chore: by hand\n\nPR-TASK: 1")
    commit(repo, {"b/y.txt": "1\n"}, stamped("feat: elsewhere", "l4", "aw9"))
    out: list[str] = []
    assert lb.run_blame(repo, ["--paths", "a/**"], out.append) == 0
    writers = [line for line in out if line.startswith("writer ")]
    assert writers == [
        "writer aw2 commits=2 leases=l2,l3",
        "writer aw1 commits=1 leases=l1",
        "writer unattributed commits=1 leases=none",
    ], out
    assert "  resume: SendMessage to=aw2" in out, out
    assert not any("aw9" in line for line in out), "a commit outside the paths is not blamed"


def test_control_nothing_since_the_marker_blames_nobody(repo):
    commit(repo, {"a/x.txt": "1\n"}, stamped("feat: one", "l1", "aw1"))
    plant_marker(repo, sh(repo, "rev-parse", "HEAD"))
    out: list[str] = []
    assert lb.run_blame(repo, ["--paths", "a/x.txt"], out.append) == 0
    assert out[0].startswith("blame: 0 commit(s)"), out
    assert not any(line.startswith("writer ") for line in out), out


def test_a_submodule_path_is_blamed_through_its_gitlink_moves(repo, tmp_path):
    sub_origin = init(tmp_path / "sub-origin")
    commit(sub_origin, {"src/k.go": "0\n"}, "base")
    sh(
        repo,
        "-c",
        "protocol.file.allow=always",
        "submodule",
        "add",
        "-q",
        str(sub_origin),
        "private/sub",
    )
    sh(repo, "commit", "-q", "-m", "chore: add sub")
    plant_marker(repo, sh(repo, "rev-parse", "HEAD"))
    sub = repo / "private" / "sub"
    sh(sub, "config", "user.email", "t@example.invalid")
    sh(sub, "config", "user.name", "t")
    commit(sub, {"src/k.go": "1\n"}, stamped("fix: k", "l7", "awsub"))
    commit(sub, {"README": "r\n"}, stamped("docs: r", "l7", "awdocs"))
    sh(repo, "add", "--", "private/sub")
    sh(repo, "commit", "-q", "-m", "chore(sub): land lease l7 commits", "--", "private/sub")
    out: list[str] = []
    assert lb.run_blame(repo, ["--paths", "private/sub/src/**"], out.append) == 0
    assert [line for line in out if line.startswith("writer ")] == [
        "writer awsub commits=1 leases=l7"
    ], out
    assert any(" private/sub lease=l7 fix: k" in line for line in out), out


def test_a_submodule_added_after_the_marker_blames_only_commits_made_since_it(
    repo, tmp_path, monkeypatch
):
    sub_origin = init(tmp_path / "sub-origin")
    monkeypatch.setenv("GIT_COMMITTER_DATE", "2020-01-01T00:00:00Z")
    commit(sub_origin, {"src/old.go": "0\n"}, stamped("feat: old", "l0", "awold"))
    monkeypatch.delenv("GIT_COMMITTER_DATE")
    plant_marker(repo, sh(repo, "rev-parse", "HEAD"))
    commit(sub_origin, {"src/new.go": "1\n"}, stamped("feat: new", "l8", "awnew"))
    sh(
        repo,
        "-c",
        "protocol.file.allow=always",
        "submodule",
        "add",
        "-q",
        str(sub_origin),
        "private/sub",
    )
    sh(repo, "commit", "-q", "-m", "chore: add sub")
    out: list[str] = []
    assert lb.run_blame(repo, ["--paths", "private/sub/src/**"], out.append) == 0
    assert [line for line in out if line.startswith("writer ")] == [
        "writer awnew commits=1 leases=l8"
    ], out
    assert not any("feat: old" in line for line in out), out


def test_a_gate_a_vm_leg_and_a_ci_job_resolve_to_their_paths(repo):
    (repo / "scripts" / "ci-runner").mkdir(parents=True)
    (repo / "scripts" / "ci-runner" / "gates.lock.json").write_text(
        json.dumps(
            [
                {"id": "check:a", "paths": ["a/**"], "leaves": [], "ci": {"job": "quality-a"}},
                {"id": "check:leaf", "leaves": ["b/y.txt", "syncpack"], "ci": {"job": "quality-a"}},
                {"id": "check:none", "leaves": ["syncpack"], "ci": {"job": "other"}},
            ]
        )
    )
    (repo / ".ci" / "config").mkdir(parents=True)
    (repo / ".ci" / "config" / "proof-tiers.json").write_text(
        json.dumps(
            {
                "surfaces": {"renet": {"globs": ["private/renet/{cmd,pkg}/**"]}},
                "tiers": {
                    "vm": {
                        "phases": {"renet": {"surfaces": ["renet"]}},
                        "areas": {
                            "license": {
                                "globs": ["private/renet/pkg/license/**"],
                                "legs": [{"id": "license-drill"}],
                                "ci_jobs": ["e2e_workers"],
                            }
                        },
                    }
                },
            }
        )
    )
    assert lb.resolve(repo, "--gate", ["check:a"]) == ["a/**"]
    assert lb.resolve(repo, "--gate", ["check:leaf"]) == ["b/y.txt"]
    assert lb.resolve(repo, "--ci-job", ["quality-a"]) == ["a/**", "b/y.txt"]
    assert lb.resolve(repo, "--ci-job", ["e2e_workers"]) == ["private/renet/pkg/license/**"]
    assert lb.resolve(repo, "--vm-leg", ["license-drill"]) == ["private/renet/pkg/license/**"]
    assert lb.resolve(repo, "--vm-leg", ["renet"]) == ["private/renet/{cmd,pkg}/**"]
    assert lb.expand_braces("private/renet/{cmd,pkg}/**") == [
        "private/renet/cmd/**",
        "private/renet/pkg/**",
    ]
    for kind, value, why in (
        ("--gate", "check:none", "declares no contract paths"),
        ("--gate", "check:gone", "no gate check:gone"),
        ("--vm-leg", "nope", "no vm leg, area, phase or surface nope"),
        ("--ci-job", "nope", "names CI job nope"),
    ):
        with pytest.raises(lb.BlameError, match=why):
            lb.resolve(repo, kind, [value])


@pytest.mark.parametrize(
    ("args", "why"),
    [
        ([], "name the red with one of"),
        (["--paths"], "--paths needs a value"),
        (["--gate", "a", "b"], "--gate takes one value, got 2"),
        (["--gate", "a", "--paths", "x"], "not two"),
        (["--since"], "--since needs a commit"),
        (["--bogus"], "unknown argument --bogus"),
    ],
)
def test_a_bad_command_line_is_refused_by_name(repo, args, why):
    out: list[str] = []
    assert lb.run_blame(repo, args, out.append) == 1
    assert len(out) == 1, out
    assert out[0].startswith("refused: "), out
    assert why in out[0], out


def test_no_marker_and_no_since_is_refused_with_the_way_out(repo):
    out: list[str] = []
    assert lb.run_blame(repo, ["--paths", "a/x.txt"], out.append) == 1
    assert "no green marker at" in out[0], out
    assert "--since <sha>" in out[0], out
    out.clear()
    base = sh(repo, "rev-parse", "HEAD")
    assert lb.run_blame(repo, ["--paths", "a/x.txt", "--since", base], out.append) == 0, out
    out.clear()
    assert lb.run_blame(repo, ["--paths", "a/x.txt", "--since", "f" * 40], out.append) == 1
    assert "is no commit of" in out[0], out

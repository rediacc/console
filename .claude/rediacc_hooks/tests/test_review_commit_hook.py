"""Per-commit review: the post-bash trigger, the detached runner, the file format, the verbs and the SessionStart surfacing (agent/plans/PLAN-per-commit-review.md section 12).

Every case builds a real git repository with an `origin/main`, makes real commits, and replaces only the MODEL: a stub `claude` on PATH that answers with a canned `structured_output`. The stub refuses (exit 3) unless it runs with `STOPHOOK_CHILD=1` and a cwd OUTSIDE the repository, which is the recursion guard the plan's H4 requires, so a reviewer that lost either writes `Verdict: failed`.

Controls run beside the cases they make meaningful: the stub really sleeps (so "the hook returned in under a second" is evidence of detachment, not of a fast stub), the stub really refuses without the child env, and a hand edit really breaks the Body-Sig.
"""

from __future__ import annotations

import json
import os
import pathlib
import re
import subprocess
import sys
import tempfile
import time
import types

import pytest
from rediacc_ci.dev import land_phase

from rediacc_hooks import lifecycle
from rediacc_hooks.tests import wlfix
from rediacc_hooks.wellknown import CLAUDE_HAIKU_MODEL

# The tests read the real process table of the machine they run on; the root is named once and overridable.
PROCFS = os.environ.get("REDIACC_REVIEW_LAND_TEST_PROCFS", "/proc")

R = wlfix.import_wl("wl_review")

HOOK = pathlib.Path(__file__).resolve().parents[2] / "hooks" / "post-bash" / "review_commit.py"
BRANCH = "0930-1"
SID = "deadbeef-1111-2222-3333-444444444444"

STUB = r"""#!/usr/bin/env python3
import json, os, sys, time
repo = os.path.realpath(os.environ["STUB_REPO"])
calls = os.environ.get("STUB_CALLS")
if calls:
    with open(calls, "a") as fh:
        fh.write("call\n")
if os.environ.get("STOPHOOK_CHILD") != "1" or os.environ.get("COMMIT_REVIEW_CHILD") != "1":
    sys.exit(3)
if os.path.realpath(os.getcwd()).startswith(repo):
    sys.exit(3)
prompt = sys.stdin.read()  # the real CLI reads the prompt from stdin
if "COMMIT MESSAGE" not in prompt or "DIFF" not in prompt:
    sys.exit(4)
time.sleep(float(os.environ.get("STUB_SLEEP", "0")))
with open(os.environ["STUB_OUT"]) as fh:
    out = json.load(fh)
print(json.dumps({"type": "result", "subtype": "success", "is_error": False, "total_cost_usd": float(os.environ.get("STUB_COST", "0.0")), "structured_output": out}))
"""


def _git(repo, *args, env=None, check=True):
    return subprocess.run(
        ["git", "-C", str(repo), *args], capture_output=True, text=True, env=env, check=check
    )


class World:
    def __init__(self, tmp_path: pathlib.Path):
        self.tmp = tmp_path
        self.repo = tmp_path / "repo"
        self.bin = tmp_path / "bin"
        self.tmpdir = tmp_path / "tmpdir"
        self.out = tmp_path / "stub-out.json"
        self.calls = tmp_path / "stub-calls"
        for d in (self.repo, self.bin, self.tmpdir):
            d.mkdir()
        stub = self.bin / "claude"
        stub.write_text(STUB, encoding="utf-8")
        stub.chmod(0o755)
        self.env = wlfix.scrubbed_environ()
        self.env.update(
            {
                "PATH": "%s%s%s" % (self.bin, os.pathsep, self.env.get("PATH", "")),
                "TMPDIR": str(self.tmpdir),
                "CLAUDE_PROJECT_DIR": str(self.repo),
                "STUB_REPO": str(self.repo),
                "STUB_OUT": str(self.out),
                "STUB_CALLS": str(self.calls),
                "STUB_SLEEP": "0",
                "GIT_AUTHOR_NAME": "Fixture",
                "GIT_AUTHOR_EMAIL": "fixture@example.invalid",
                "GIT_COMMITTER_NAME": "Fixture",
                "GIT_COMMITTER_EMAIL": "fixture@example.invalid",
                "GIT_CONFIG_GLOBAL": "/dev/null",
                "GIT_CONFIG_SYSTEM": "/dev/null",
            }
        )
        self.env.pop("COMMIT_REVIEW_CHILD", None)
        self.env.pop("STOPHOOK_CHILD", None)
        self.answer(
            [
                {
                    "severity": "high",
                    "file": "f.py",
                    "line": 2,
                    "claim": "returns None on the empty path",
                    "class": "other",
                },
                {
                    "severity": "medium",
                    "file": "f.py",
                    "line": 3,
                    "claim": "untested branch",
                    "class": "other",
                },
                {
                    "severity": "high",
                    "file": "not/in/commit.py",
                    "line": 1,
                    "claim": "dropped",
                    "class": "other",
                },
            ]
        )
        self.init_repo(self.repo)

    def answer(self, findings, bump="patch"):
        self.out.write_text(
            json.dumps(
                {
                    "verdict": "findings" if findings else "clean",
                    "findings": findings,
                    "labels": {"bump": bump, "kind": ["bug"], "why": "fixes a crash"},
                }
            ),
            encoding="utf-8",
        )

    def git(self, *args, repo=None, check=True):
        return _git(repo or self.repo, *args, env=self.env, check=check)

    def init_repo(self, repo):
        origin = self.tmp / ("origin-%s.git" % repo.name)
        subprocess.run(["git", "init", "-q", "--bare", str(origin)], check=True, env=self.env)
        self.git("init", "-q", "--initial-branch=main", repo=repo)
        # A repo-local identity, not only the GIT_AUTHOR_* env of self.git: R.commit_reviews runs `git commit` in-process with the test runner's own environment, and a CI runner has no global identity ("Author identity unknown", run 37037695303).
        self.git("config", "user.name", "Fixture", repo=repo)
        self.git("config", "user.email", "fixture@example.invalid", repo=repo)
        (repo / "seed.txt").write_text("seed\n", encoding="utf-8")
        self.git("add", "seed.txt", repo=repo)
        self.git("commit", "-q", "-m", "seed", repo=repo)
        self.git("remote", "add", "origin", str(origin), repo=repo)
        self.git("push", "-q", "origin", "main", repo=repo)
        self.git("checkout", "-q", "-b", BRANCH, repo=repo)

    def commit(self, name="f.py", body="a = 1\nb = 2\nc = 3\n", msg="fix(x): y", repo=None):
        repo = repo or self.repo
        path = repo / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(body, encoding="utf-8")
        self.git("add", "--", name, repo=repo)
        self.git("commit", "-q", "-m", msg, "--", name, repo=repo)
        return self.git("rev-parse", "HEAD", repo=repo).stdout.strip()

    def hook(self, command, cwd=None, extra_env=None):
        """Drive the member through lifecycle.run_pattern, the way the harness runs post-bash."""
        payload = json.dumps(
            {
                "session_id": SID,
                "cwd": str(cwd or self.repo),
                "tool_name": "Bash",
                "tool_input": {"command": command},
            }
        )
        member = {
            "command": "%s %s" % (sys.executable, HOOK),
            "timeout": 10,
        }
        env = dict(self.env, **(extra_env or {}))
        started = time.monotonic()
        rc, out, err = lifecycle.run_pattern("post-bash", payload, env=env, members=[member])
        return rc, out, err, time.monotonic() - started

    def review_file(self, sha):
        return R.review_path(self.repo, BRANCH, sha)

    def ledger(self):
        return R.ledger_path(self.repo, BRANCH)

    def ledger_shas(self):
        reviews, errors = R.read_ledger(self.ledger())
        assert errors == [], errors
        return [r.sha for r in reviews]

    def wait_for(self, path, seconds=20):
        deadline = time.monotonic() + seconds
        while time.monotonic() < deadline:
            if path.exists():
                return True
            time.sleep(0.2)
        return False

    def wait_for_line(self, sha, seconds=20):
        deadline = time.monotonic() + seconds
        while time.monotonic() < deadline:
            if self.ledger().exists() and sha in self.ledger_shas():
                return True
            time.sleep(0.2)
        return False

    def run_child(self, sha, extra_env=None):
        env = dict(self.env, **(extra_env or {}))
        return subprocess.run(
            [
                sys.executable,
                str(R.SELF),
                "--run",
                sha,
                "--branch",
                BRANCH,
                "--root",
                str(self.repo),
            ],
            capture_output=True,
            text=True,
            env=env,
            check=False,
            timeout=60,
        )


@pytest.fixture
def world(tmp_path, monkeypatch):
    w = World(tmp_path)
    monkeypatch.setenv("TMPDIR", str(w.tmpdir))
    # tempfile caches the first directory it resolves for the life of the process, so on a reused xdist worker
    # the hook's mkstemp landed in an earlier test's already-removed tmpdir; resetting the cache makes each test
    # resolve its own TMPDIR.
    monkeypatch.setattr(tempfile, "tempdir", None)
    monkeypatch.setenv("PATH", w.env["PATH"])
    return w


def _context(out):
    if not out.strip():
        return ""
    return json.loads(out)["hookSpecificOutput"]["additionalContext"]


# --------------------------------------------------------------------------- 1. a commit produces a review file


def test_a_commit_starts_a_detached_reviewer_and_its_file_lands(world):
    world.env["STUB_SLEEP"] = "3"
    sha = world.commit()
    rc, out, err, took = world.hook("git commit -m 'fix(x): y' -- f.py")
    assert rc == 0, err
    assert took < 1.5, "the hook waited %.1fs: the reviewer is holding its pipes (H3)" % took
    assert "per-commit review started for console %s" % sha[:8] in _context(out)
    path = world.review_file(sha)
    assert world.wait_for(path), "no review file within 20s; log: %s" % (
        world.tmpdir / "claude-worklist" / "reviews" / "logs" / ("%s.log" % sha)
    )
    review = R.parse(path.read_text(encoding="utf-8"))
    assert review.verdict == "findings"
    assert review.repo == "console"
    assert review.branch == BRANCH
    assert review.dropped == 1, "the finding naming a file outside the commit must be dropped"
    assert [(f.id, f.severity, f.file, f.line, f.resolution) for f in review.findings] == [
        ("%s.1" % sha[:8], "high", "f.py", 2, "open"),
        ("%s.2" % sha[:8], "medium", "f.py", 3, "open"),
    ]
    assert review.labels == {"bump": "patch", "kind": ["bug"], "why": "fixes a crash"}
    assert len(review.patch_id) == 40
    assert not world.ledger().exists(), "a findings verdict wrote a ledger line"


def test_a_clean_commit_starts_a_detached_reviewer_and_its_ledger_line_lands(world):
    """PLAN-clean-review-ledger T3: a clean full-coverage verdict is one line of clean.jsonl and no `.md` file."""
    world.answer([])
    world.env["STUB_SLEEP"] = "1"
    sha = world.commit()
    rc, _out, err, took = world.hook("git commit -m 'fix(x): y' -- f.py")
    assert rc == 0, err
    assert took < 1.5, "the hook waited %.1fs: the reviewer is holding its pipes (H3)" % took
    assert world.wait_for_line(sha), "no ledger line within 20s"
    assert world.ledger_shas() == [sha]
    assert not world.review_file(sha).exists(), "a clean verdict also wrote a review file"
    (review,) = R.read_ledger(world.ledger())[0]
    assert (review.verdict, review.repo, review.branch) == ("clean", "console", BRANCH)
    assert review.labels == {"bump": "patch", "kind": ["bug"], "why": "fixes a crash"}
    assert len(review.patch_id) == 40


def test_control_the_stub_really_sleeps_so_the_timing_case_can_fail(world):
    world.env["STUB_SLEEP"] = "3"
    sha = world.commit()
    started = time.monotonic()
    done = world.run_child(sha)
    assert done.returncode == 0, done.stdout + done.stderr
    assert time.monotonic() - started >= 3, (
        "a stub that does not sleep proves nothing about detachment"
    )


def test_control_the_stub_refuses_without_the_child_env(world):
    done = subprocess.run(
        [str(world.bin / "claude"), "-p", "COMMIT MESSAGE DIFF"],
        capture_output=True,
        text=True,
        env=dict(world.env),
        cwd=str(world.tmp),
        check=False,
    )
    assert done.returncode == 3


def test_a_failed_commit_starts_nothing(world):
    sha = world.commit()
    world.run_child(sha)
    assert world.review_file(sha).exists()
    world.calls.unlink()
    nothing = world.git("commit", "-m", "x", check=False)
    assert nothing.returncode != 0
    rc, out, _err, _took = world.hook("git commit -m x")
    assert rc == 0
    assert "started" not in _context(out)
    time.sleep(1)
    assert not world.calls.exists(), "a commit that made no sha reached the model"


def test_a_reviews_only_commit_is_not_reviewed(world):
    sha = world.commit()
    world.run_child(sha)
    rel = str(world.review_file(sha).relative_to(world.repo))
    world.git("add", "--", rel)
    world.git("commit", "-q", "-m", "chore(reviews): record", "--", rel)
    assert R.uncovered(world.repo, world.repo, BRANCH) == []


def test_a_gitlink_only_commit_is_skipped_without_a_model_call(world):
    seed = world.git("rev-parse", "HEAD").stdout.strip()
    world.git("update-index", "--add", "--cacheinfo", "160000,%s,sub" % seed)
    world.git("commit", "-q", "-m", "chore: bump sub")
    sha = world.git("rev-parse", "HEAD").stdout.strip()

    def no_model(*_a):
        raise AssertionError("a pointer bump reached the model")

    path = R.run_review(world.repo, "console", sha, BRANCH, reviewer=no_model, log=lambda _m: None)
    assert path == world.ledger()
    assert world.ledger_shas() == [sha]
    assert not world.review_file(sha).exists(), "a gitlink-only verdict also wrote a review file"
    assert R.read_ledger(path)[0][0].verdict == "skipped (gitlink-only)"


def test_a_clean_retry_replaces_the_failed_file_with_a_ledger_line(world):
    """T3: a retry that comes back clean appends the line and unlinks the failed `.md`; the attempt counter carries over."""
    sha = world.commit()

    def failing(*_a):
        return None, "model unreachable"

    def clean(*_a):
        return {"verdict": "clean", "findings": [], "labels": None}, ""

    path = R.run_review(world.repo, "console", sha, BRANCH, reviewer=failing, log=lambda _m: None)
    assert path == world.review_file(sha)
    assert R.parse(path.read_text()).verdict.startswith("failed")
    assert R.run_review(
        world.repo, "console", sha, BRANCH, reviewer=clean, log=lambda _m: None
    ) == (world.ledger())
    assert not world.review_file(sha).exists(), "the failed record survived a clean retry"
    (review,) = R.read_ledger(world.ledger())[0]
    assert (review.sha, review.verdict, review.attempt) == (sha, "clean", 2)


def test_a_clean_result_never_unlinks_a_findings_file(world):
    """T3: a findings `.md` is the stricter state, so a later clean verdict rewrites the file and writes no line."""
    sha = world.commit()
    world.run_child(sha)
    assert R.parse(world.review_file(sha).read_text()).verdict == "findings"

    def clean(*_a):
        return {"verdict": "clean", "findings": [], "labels": None}, ""

    path = R.run_review(world.repo, "console", sha, BRANCH, reviewer=clean, log=lambda _m: None)
    assert path == world.review_file(sha)
    assert R.parse(path.read_text()).verdict == "clean"
    assert not world.ledger().exists()


def test_the_same_sha_triggered_twice_starts_one_reviewer(world):
    world.env["STUB_SLEEP"] = "3"
    sha = world.commit()
    _rc, out1, _e, _t = world.hook("git commit -m x -- f.py")
    _rc, out2, _e, _t = world.hook("git commit -m x -- f.py")
    assert "started for console %s" % sha[:8] in _context(out1)
    assert "started for" not in _context(out2), "a second trigger for a live sha spawned again"
    # #52978244: a commit that starts no review says so in the same result, naming the repository HEAD.
    assert "none due for console, HEAD %s" % sha[:7] in _context(out2)
    assert world.wait_for(world.review_file(sha))
    assert world.calls.read_text().count("call") == 1


def test_two_commits_back_to_back_get_two_files_with_their_own_findings(world):
    a = world.commit("f.py")
    world.answer(
        [{"severity": "low", "file": "g.py", "line": 1, "claim": "naming", "class": "other"}]
    )
    b = world.commit("g.py", body="x = 1\n")

    def fake(sha_findings):
        def reviewer(_prompt, _cfg, _log):
            return sha_findings, ""

        return reviewer

    pa = R.run_review(
        world.repo,
        "console",
        a,
        BRANCH,
        reviewer=fake(
            {
                "verdict": "findings",
                "findings": [
                    {"severity": "high", "file": "f.py", "line": 1, "claim": "a", "class": "other"}
                ],
                "labels": {"bump": "none", "kind": [], "why": ""},
            }
        ),
        log=lambda _m: None,
    )
    pb = R.run_review(
        world.repo,
        "console",
        b,
        BRANCH,
        reviewer=fake(
            {
                "verdict": "findings",
                "findings": [
                    {"severity": "low", "file": "g.py", "line": 1, "claim": "b", "class": "other"}
                ],
                "labels": {"bump": "minor", "kind": ["feature"], "why": ""},
            }
        ),
        log=lambda _m: None,
    )
    ra, rb = R.parse(pa.read_text()), R.parse(pb.read_text())
    assert [f.file for f in ra.findings] == ["f.py"]
    assert [f.file for f in rb.findings] == ["g.py"]
    assert ra.findings[0].id.startswith(a[:8])
    assert rb.findings[0].id.startswith(b[:8])


def test_a_rebased_copy_with_the_same_patch_id_writes_nothing_and_counts_as_covered(world):
    sha = world.commit()
    world.run_child(sha)
    # Move main forward, then rebase the branch: same patch, new sha.
    world.git("checkout", "-q", "main")
    (world.repo / "other.txt").write_text("o\n", encoding="utf-8")
    world.git("add", "other.txt")
    world.git("commit", "-q", "-m", "other")
    world.git("push", "-q", "origin", "main")
    world.git("checkout", "-q", BRANCH)
    world.git("rebase", "-q", "main")
    new = world.git("rev-parse", "HEAD").stdout.strip()
    assert new != sha
    assert R.uncovered(world.repo, world.repo, BRANCH) == []
    assert R.run_review(world.repo, "console", new, BRANCH, log=lambda _m: None) is None


def test_a_record_carries_the_review_models_cost(world):
    """Operator 2026-10-03: every record names what its review cost. The stub reports total_cost_usd; the record's Cost line carries it with the call count and duration."""
    world.env["STUB_COST"] = "0.0696275"
    sha = world.commit()
    world.run_child(sha)
    text = world.review_file(sha).read_text()
    line = next(ln for ln in text.splitlines() if ln.startswith("Cost: "))
    assert re.match(r"^Cost: \$0\.0696 USD, 1 call\(s\), \d+\.\ds$", line), line
    assert R.parse(text).cost["usd"] == 0.0696


def test_a_skipped_commit_records_no_cost():
    review = R.Review(sha="a" * 40, subject="s", verdict="skipped (gitlink-only)", model="(none)")
    text = R.render(review)
    assert "\nCost: (none)\n" in text
    assert R.parse(text).cost is None


def test_a_record_written_before_the_cost_line_still_parses():
    """112 records on 0930-1 (now on main) predate the Cost header; they stay readable."""
    review = R.Review(sha="b" * 40, subject="s", cost={"usd": 0.01, "calls": 1, "seconds": 2.0})
    text = R.render(review)
    old = "\n".join(ln for ln in text.splitlines() if not ln.startswith("Cost: ")) + "\n"
    assert R.parse(old).cost is None
    assert R.parse(text).cost == {"usd": 0.01, "calls": 1, "seconds": 2.0}


def test_a_malformed_cost_line_is_refused():
    text = R.render(R.Review(sha="c" * 40, subject="s"))
    with pytest.raises(R.MalformedReviewError, match="Cost:"):
        R.parse(text.replace("Cost: (none)", "Cost: about a dime"))


def _submodule(world, name="sub"):
    """A nested repository REGISTERED in `.gitmodules`: the review hook triggers only for the project and its submodules (operator 2026-10-08)."""
    sub = world.repo / name
    sub.mkdir()
    world.init_repo(sub)
    with (world.repo / ".gitmodules").open("a", encoding="utf-8") as fh:
        fh.write('[submodule "%s"]\n\tpath = %s\n\turl = ./%s\n' % (name, name, name))
    return sub


def test_a_commit_in_a_nested_repo_records_its_repo(world):
    sub = _submodule(world)
    sha = world.commit("f.py", repo=sub)
    rc, out, err, _t = world.hook("git -C sub commit -m x -- f.py")
    assert rc == 0, err
    assert "started for sub %s" % sha[:8] in _context(out)
    path = world.review_file(sha)
    assert world.wait_for(path)
    assert R.parse(path.read_text()).repo == "sub"


def test_check_without_a_repo_judges_the_submodule_reviews_too(world):
    """`wl_review.py --check` passes no repo and must judge every repository a review names: scoped to the console it printed "clean" while a submodule commit's review was unsettled, which the push guard then refused (renet 3ca4821f, 2026-10-02)."""
    world.answer([])  # a clean review, so only coverage can make the branch unclean
    sub = _submodule(world)
    sha = world.commit("f.py", repo=sub)
    rc, _out, err, _t = world.hook("git -C sub commit -m x -- f.py")
    assert rc == 0, err
    assert world.wait_for_line(sha)
    rc, text = R.commit_reviews(world.repo, BRANCH)
    assert rc == 0, text
    world.commit("g.py", repo=sub)  # a second submodule commit, never reviewed
    reasons, lines = R.check_state(world.repo, BRANCH, label=None)
    assert reasons, "an unreviewed submodule commit read as clean: %r" % (lines,)
    assert any("sub" in line for line in lines), lines
    scoped, _l = R.check_state(world.repo, BRANCH, label="console")
    assert scoped == [], "CONTROL: scoped to the console the submodule is not walked: %r" % (
        scoped,
    )


def test_a_commit_behind_an_unresolvable_dash_c_still_starts_its_review(world):
    """#51e1c0cf: `git -C <dir>/$r commit` (a loop variable) is a path the lexer cannot expand; the commit's repository must still be reviewed, not skipped."""
    sub = _submodule(world)
    sha = world.commit("f.py", repo=sub)
    rc, out, err, _t = world.hook('for r in sub; do git -C "$r" commit -m x -- f.py; done')
    assert rc == 0, err
    assert "started for sub %s" % sha[:8] in _context(out)
    assert world.wait_for(world.review_file(sha))


def test_a_commit_behind_a_cd_that_returns_still_starts_its_review(world):
    """Pins that a commit behind `cd sub && git commit ... && cd ..` starts its submodule review. Written for #52978244 as a suspected cause; it passes on the current hook, and so does commit_repos on the exact command that missed, so this guards the behaviour and does not reproduce that miss."""
    sub = _submodule(world)
    sha = world.commit("f.py", repo=sub)
    rc, out, err, _t = world.hook("cd sub && git commit -m x -- f.py && cd ..")
    assert rc == 0, err
    assert "started for sub %s" % sha[:8] in _context(out)
    assert world.wait_for(world.review_file(sha))


def test_a_cd_into_a_non_submodule_still_starts_nothing(world):
    """CONTROL: a commit behind a cd into a repository that `.gitmodules` does not register (a plain nested repo, here `growth`, standing in for the real tree's private/growth) starts no review; membership is `.gitmodules`, not location."""
    _submodule(world, "registered")
    other = world.repo / "growth"
    other.mkdir()
    world.init_repo(other)
    sha = world.commit("f.py", repo=other)
    rc, out, err, _t = world.hook("cd growth && git commit -m x -- f.py && cd ..")
    assert rc == 0, err
    assert "growth" not in _context(out)
    assert not world.review_file(sha).exists()


def test_a_commit_in_a_nested_repo_that_is_not_a_submodule_starts_nothing(world):
    """2026-10-08: private/growth is a separate, gitignored repository inside the tree. Its commits were reviewed into this project's agent/reviews/, which filed the operator's private documents here; the operator ruled it excluded. Membership is `.gitmodules`, not location."""
    _submodule(world, "registered")
    other = world.repo / "growth"
    other.mkdir()
    world.init_repo(other)
    sha = world.commit("f.py", repo=other)
    rc, out, err, _t = world.hook("git -C growth commit -m x -- f.py")
    assert rc == 0, err
    assert "started for" not in _context(out)
    assert not world.review_file(sha).exists()
    rc, out, err, _t = world.hook('for r in growth; do git -C "$r" commit -m x -- f.py; done')
    assert rc == 0, err
    assert "growth" not in _context(out)


def test_a_commit_in_a_repository_outside_the_project_starts_nothing(world):
    """A scratch repository next to the project is not this branch's work; reviewing it would file a record about a commit no push of the project carries."""
    outside = world.tmp / "outside"
    outside.mkdir()
    world.init_repo(outside)
    world.commit("f.py", repo=outside)
    _rc, out, _e, _t = world.hook("git -C %s commit -m x -- f.py" % outside)
    assert "started" not in _context(out)
    time.sleep(0.5)
    assert not world.calls.exists()
    assert not (world.repo / "agent").exists()


def test_inside_a_reviewer_the_hook_does_nothing(world):
    world.commit()
    _rc, out, _e, _t = world.hook("git commit -m x -- f.py", extra_env={"COMMIT_REVIEW_CHILD": "1"})
    assert out.strip() == ""
    time.sleep(0.5)
    assert not world.calls.exists()


def test_a_reviewer_without_the_recursion_guard_records_a_failure(world):
    """Mutation control for H4: the real reviewer with `STOPHOOK_CHILD` no longer set makes the stub refuse, and the file says failed rather than nothing."""
    sha = world.commit()
    src = pathlib.Path(R.__file__).read_text(encoding="utf-8")
    planted = 'env["STOPHOOK_CHILD"] = "1"'
    assert planted in src, "the mutation no longer applies to wl_review"
    mutant = types.ModuleType("wl_review_mutant")
    mutant.__file__ = R.__file__
    sys.modules[mutant.__name__] = mutant  # dataclasses resolve annotations through sys.modules
    try:
        exec(compile(src.replace(planted, "pass"), R.__file__, "exec"), mutant.__dict__)
    finally:
        del sys.modules[mutant.__name__]
    path = R.run_review(
        world.repo, "console", sha, BRANCH, reviewer=mutant.claude_reviewer, log=lambda _m: None
    )
    review = R.parse(path.read_text())
    assert review.verdict.startswith("failed"), review.verdict
    assert review.attempt == 1


# --------------------------------------------------------------------------- 2. surfacing without the Stop hook


def test_the_next_bash_call_surfaces_a_finished_review_exactly_once(world):
    sha = world.commit()
    world.run_child(sha)
    _rc, out, _e, _t = world.hook("ls")
    text = _context(out)
    assert "review %s (console): findings, 2 open finding(s), 1 at or above high" % sha[:8] in text
    assert "[high] %s.1 f.py:2" % sha[:8] in text
    assert "--review-mark <me> %s.1 fixed" % sha[:8] in text
    _rc, out2, _e, _t = world.hook("ls")
    assert _context(out2) == "", "an unchanged review was surfaced twice"


def test_fresh_ledger_lines_share_one_surfaced_line_and_each_surfaces_once(world):
    """T8: every fresh clean entry is named on ONE line, and a later append surfaces only the new sha (seen is keyed per `clean.jsonl:<sha>`, not by the ledger's mtime)."""
    world.answer([])
    first = world.commit()
    world.run_child(first)
    _rc, out, _e, _t = world.hook("ls")
    text = _context(out)
    assert (
        "1 clean review(s) appended to agent/reviews/%s/clean.jsonl: %s"
        % (
            BRANCH,
            first[:8],
        )
        in text
    ), text
    assert "review %s" % first[:8] not in text, "a clean entry got a per-record line"
    _rc, out2, _e, _t = world.hook("ls")
    assert _context(out2) == "", "an unchanged ledger was surfaced twice"
    second = world.commit("g.py", body="x = 1\n")
    world.run_child(second)
    _rc, out3, _e, _t = world.hook("ls")
    text3 = _context(out3)
    assert "1 clean review(s) appended" in text3, text3
    assert second[:8] in text3, text3
    assert first[:8] not in text3, "the earlier ledger line was surfaced again"


RIDE_NOTE = "ride the next commit"


def _git_path(world, name):
    return world.repo / world.git("rev-parse", "--git-path", name).stdout.strip()


def _land_lock(world):
    return (
        world.repo / world.git("rev-parse", "--git-common-dir").stdout.strip() / "rediacc-land.lock"
    )


def _dead_pid():
    """A pid that ran and exited, so `kill -0` reports it gone."""
    proc = subprocess.Popen([sys.executable, "-c", "pass"])
    proc.wait()
    return proc.pid


def _fresh_review(world):
    sha = world.commit()
    world.run_child(sha)
    return sha


def _assert_held(world, sha):
    lines = R.surface_new(world.repo, BRANCH, SID)
    text = "\n".join(lines)
    assert "review %s (console): findings" % sha[:8] in text, text
    assert "[high] %s.1 f.py:2" % sha[:8] in text, text
    assert RIDE_NOTE not in text, "the commit note printed during a pick sequence: %s" % text


def _assert_noted(world, sha):
    lines = R.surface_new(world.repo, BRANCH, SID)
    text = "\n".join(lines)
    assert "review %s (console): findings" % sha[:8] in text, text
    assert RIDE_NOTE in text, text


def test_a_cherry_pick_head_holds_the_commit_note(world):
    """D5 (PLAN-landing-all.md RV1): a pick in progress commits the records itself, so the note is held while the findings still surface."""
    sha = _fresh_review(world)
    _git_path(world, "CHERRY_PICK_HEAD").write_text(sha + "\n", encoding="utf-8")
    assert R.pick_sequence_state(world.repo)[0]
    _assert_held(world, sha)


def test_a_sequencer_directory_holds_the_commit_note(world):
    sha = _fresh_review(world)
    seq = _git_path(world, "sequencer")
    seq.mkdir(parents=True)
    (seq / "todo").write_text("pick %s x\n" % sha, encoding="utf-8")
    assert R.pick_sequence_state(world.repo)[0]
    _assert_held(world, sha)


def _land_like(world):
    """A live process that is the landing tool to every reader (`python -m rediacc_ci worktree land <id> --all`, in the checkout): a throwaway `rediacc_ci` package whose `__main__` only sleeps, so nothing lands. A process that only carries the words in its argv holds nothing for `pick_sequence_state` (review 62bba439.1; `test_wl_review_land_marker.py`)."""
    pkg = world.tmp / "fake-land-tool" / "rediacc_ci"
    pkg.mkdir(parents=True, exist_ok=True)
    (pkg / "__init__.py").write_text("", encoding="utf-8")
    (pkg / "__main__.py").write_text("import time\ntime.sleep(60)\n", encoding="utf-8")
    argv = [sys.executable, "-m", "rediacc_ci", "worktree", "land", "w1", "--all"]
    proc = subprocess.Popen(
        argv, cwd=str(world.repo), env=dict(os.environ, PYTHONPATH=str(pkg.parent))
    )
    deadline = time.monotonic() + 10
    while time.monotonic() < deadline:
        try:
            if pathlib.Path(PROCFS, str(proc.pid), "cmdline").read_bytes().split(b"\0")[1] == b"-m":
                return proc
        except (OSError, IndexError):
            pass
        time.sleep(0.02)
    proc.kill()
    proc.wait()
    raise AssertionError("the land-tool fixture never exec'd")


def _no_land():
    """A live process whose command line is no landing tool."""
    return subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"])


def test_a_land_lock_naming_a_live_pid_holds_the_commit_note(world):
    sha = _fresh_review(world)
    holder = _land_like(world)
    try:
        _land_lock(world).write_text("%d\n" % holder.pid, encoding="utf-8")
        assert R.pick_sequence_state(world.repo)[0]
        _assert_held(world, sha)
    finally:
        holder.kill()
        holder.wait()


def test_e266e2b6_a_land_lock_naming_a_live_pid_that_is_no_land_prints_the_note(world):
    """Finding #e266e2b6: a pid that answers `kill -0` and is no `worktree land` (this test's own, a reused pid, a zombie) holds no lock, by the rule the land itself takes a stale lock over."""
    sha = _fresh_review(world)
    other = _no_land()
    try:
        _land_lock(world).write_text("%d\n" % other.pid, encoding="utf-8")
        assert not R.pick_sequence_state(world.repo)[0]
    finally:
        other.kill()
        other.wait()
    _assert_noted(world, sha)


def test_e266e2b6_the_stop_hook_reads_the_land_lock_by_the_same_rule(world):
    checks = wlfix.import_wl("wl_checks")
    other = _no_land()
    try:
        _land_lock(world).write_text("%d lease-x\n" % other.pid, encoding="utf-8")
        assert not checks.land_lock_held(world.repo), "a live pid that is no land holds nothing"
    finally:
        other.kill()
        other.wait()
    holder = _land_like(world)
    try:
        _land_lock(world).write_text("%d lease-x\n" % holder.pid, encoding="utf-8")
        assert checks.land_lock_held(world.repo), "the control: a running land holds the lock"
    finally:
        holder.kill()
        holder.wait()
    _land_lock(world).write_text("%d lease-x\n" % _dead_pid(), encoding="utf-8")
    assert not checks.land_lock_held(world.repo)


# Review 86a9c663.1, 801b5b40.3, 21857c29.2/.3: a lock that exists but names no usable pid never reaches `os.kill`. Both hooks read it as no landing and name it, since an unreadable record relaxes nothing (review 62bba439.1; the Stop hook through the same `land_lock_state`, #5de20999).
UNUSABLE_LOCKS = {
    "undecodable": b"\xff\xfe\x00\xff",
    "empty": b"",
    "no leading digits": b"lease-x\n",
    "zero": b"0 lease-x\n",
    "unicode digit": "\u00b2 lease-x\n".encode("utf-8"),
}


@pytest.mark.parametrize("name", sorted(UNUSABLE_LOCKS))
def test_a_lock_naming_no_usable_pid_reaches_no_kill(world, name, monkeypatch):
    checks = wlfix.import_wl("wl_checks")
    _land_lock(world).write_bytes(UNUSABLE_LOCKS[name])
    killed = []
    monkeypatch.setattr(os, "kill", lambda pid, _sig: killed.append(pid))
    monkeypatch.setattr(checks, "READ_FAILURES", {})
    assert not checks.land_lock_held(world.repo), "the Stop hook reads %s as no landing" % name
    assert "land-lock" in checks.READ_FAILURES, "the Stop hook names %s" % name
    live, problems = R.land_lock_state(_land_lock(world), world.repo)
    assert not live, "the review hook reads %s as no landing" % name
    assert len(problems) == 1, "the review hook names %s: %r" % (name, problems)
    assert killed == [], "a pid that is no pid never reaches kill(2): %r" % killed


def test_no_lock_file_is_held_by_neither_reader(world):
    checks = wlfix.import_wl("wl_checks")
    assert not _land_lock(world).exists()
    assert not checks.land_lock_held(world.repo)
    assert R.land_lock_state(_land_lock(world), world.repo) == (False, [])


def test_a_land_lock_naming_a_dead_pid_prints_the_note_as_today(world):
    sha = _fresh_review(world)
    _land_lock(world).write_text("%d\n" % _dead_pid(), encoding="utf-8")
    assert not R.pick_sequence_state(world.repo)[0]
    _assert_noted(world, sha)


def _check_marker(world, pid, start=0, label="w1"):
    path = _land_lock(world).with_name("rediacc-land.check.%d" % pid)
    path.write_text("%d %d %s\n" % (pid, start, label), encoding="utf-8")
    return path


def test_a_landing_in_its_check_phase_holds_the_commit_note(world):
    """The land lock is released while the check runs; the check marker keeps the note held, since the landing still commits the records itself."""
    sha = _fresh_review(world)
    assert not _land_lock(world).exists()
    holder = _land_like(world)
    try:
        marker = _check_marker(world, holder.pid, land_phase.start_ticks(holder.pid))
        assert R.pick_sequence_state(world.repo)[0]
        _assert_held(world, sha)
        # Control: with the marker gone the repository is quiet again.
        marker.unlink()
        assert not R.pick_sequence_state(world.repo)[0]
    finally:
        holder.kill()
        holder.wait()


def test_a_check_marker_naming_a_dead_pid_prints_the_note_as_today(world):
    sha = _fresh_review(world)
    _check_marker(world, _dead_pid())
    assert not R.pick_sequence_state(world.repo)[0]
    _assert_noted(world, sha)


def test_the_review_hook_reads_the_marker_the_landing_writes(world):
    """One file format, two readers: the marker `land_phase.enter_check` writes for a running landing tool is active to `pick_sequence_state`, a reused pid (another start time) is not (review a6f4520a.6), and an unparsable marker is no landing and is named (review 62bba439.1)."""
    holder = _land_like(world)
    try:
        marker = land_phase.enter_check(world.repo, "batch:w1,w2", pid=holder.pid)
        assert R.pick_sequence_state(world.repo)[0]
        pid, start, label = marker.read_text(encoding="utf-8").split(None, 2)
        # The reused-pid arm: the marker names another start time than the live pid's.
        marker.write_text("%s %d %s" % (pid, int(start) + 1, label), encoding="utf-8")
        assert not R.pick_sequence_state(world.repo)[0]
        marker.write_text("garbage\n", encoding="utf-8")
        active, problems = R.pick_sequence_state(world.repo)
        assert not active
        assert len(problems) == 1, problems
        land_phase.leave_check(marker)
        assert not R.pick_sequence_state(world.repo)[0]
    finally:
        holder.kill()
        holder.wait()


def test_a_quiet_repository_prints_the_note_as_today(world):
    """Control: with no pick, no sequencer and no lock the note is printed, so the held cases above can fail."""
    sha = _fresh_review(world)
    assert not R.pick_sequence_state(world.repo)[0]
    _assert_noted(world, sha)


def test_the_post_bash_hook_holds_the_note_during_a_pick(world):
    """The same hold through the real post-bash member, the channel the session reads."""
    sha = _fresh_review(world)
    _git_path(world, "CHERRY_PICK_HEAD").write_text(sha + "\n", encoding="utf-8")
    _rc, out, _e, _t = world.hook("ls")
    text = _context(out)
    assert "review %s (console): findings" % sha[:8] in text, text
    assert RIDE_NOTE not in text, text


def test_session_start_names_the_open_high_finding(world):
    sha = world.commit()
    world.run_child(sha)
    done = subprocess.run(
        [sys.executable, str(wlfix.HOOK), "--session-start"],
        input=json.dumps({"session_id": SID, "cwd": str(world.repo), "source": "startup"}),
        capture_output=True,
        text=True,
        env=world.env,
        check=False,
    )
    assert done.returncode == 0, done.stderr
    ctx = json.loads(done.stdout)["hookSpecificOutput"]["additionalContext"]
    assert "Per-commit reviews for %s" % BRANCH in ctx
    assert "OPEN [high] %s.1 f.py:2" % sha[:8] in ctx
    assert "UNRECORDED 1 finished review file(s)" in ctx


def test_session_start_says_nothing_on_a_clean_recorded_branch(world):
    world.answer([])
    sha = world.commit()
    world.run_child(sha)
    assert world.ledger_shas() == [sha]
    rel = str(world.ledger().relative_to(world.repo))
    world.git("add", "--", rel)
    world.git("commit", "-q", "-m", "chore(reviews): record", "--", rel)
    assert R.session_start_line(world.repo, BRANCH) == ""


# --------------------------------------------------------------------------- 3. the format and the verbs


def test_a_hand_edited_severity_or_claim_is_malformed(world):
    sha = world.commit()
    world.run_child(sha)
    text = world.review_file(sha).read_text()
    assert R.parse(text)
    with pytest.raises(R.MalformedReviewError, match="Body-Sig"):
        R.parse(text.replace("[high]", "[low]", 1))
    with pytest.raises(R.MalformedReviewError, match="Body-Sig"):
        R.parse(text.replace("returns None", "returns 0", 1))
    with pytest.raises(R.MalformedReviewError, match="Resolution"):
        R.parse(text.replace("Resolution: open", "Resolution: fixed", 1))


def test_mark_fixed_accepts_a_real_fix_and_refuses_the_rest(world):
    sha = world.commit()
    world.run_child(sha)
    fid = "%s.1" % sha[:8]
    unrelated = world.commit("other.py", body="z = 1\n")
    with pytest.raises(ValueError, match="does not touch"):
        R.mark(world.repo, BRANCH, fid, "fixed", [unrelated], "deadbeef")
    with pytest.raises(ValueError, match="reviewed commit itself"):
        R.mark(world.repo, BRANCH, fid, "fixed", [sha], "deadbeef")
    seed = world.git("rev-parse", "main").stdout.strip()
    with pytest.raises(ValueError, match="does not descend"):
        R.mark(world.repo, BRANCH, fid, "fixed", [seed], "deadbeef")
    fix = world.commit("f.py", body="a = 1\nb = 2\nc = 4\n")
    R.mark(world.repo, BRANCH, fid, "fixed", [fix], "deadbeef")
    review = R.parse(world.review_file(sha).read_text())
    assert review.findings[0].resolution.startswith("fixed %s | deadbeef " % fix)
    st = R.branch_state(world.repo, BRANCH, repos=())
    assert st["blocking"] == []


def test_mark_fixed_accepts_a_fix_on_a_rebased_copy_of_the_reviewed_commit(world):
    """2026-10-06: 1006-2 was rebased onto a new main, so the reviewed commit e2a16724 became a copy with a new sha and the same patch-id, and the fix on top of it was refused as "does not descend". The descent check now follows the patch-id to the copy."""
    sha = world.commit()
    world.run_child(sha)
    fid = "%s.1" % sha[:8]
    world.git("checkout", "-q", "main")
    world.commit("unrelated_on_main.py", body="m = 1\n", msg="chore(main): move main")
    world.git("checkout", "-q", BRANCH)
    world.git("rebase", "-q", "main")
    copy = world.git("rev-parse", "HEAD").stdout.strip()
    assert copy != sha, "the rebase must rewrite the reviewed commit"
    assert world.git("merge-base", "--is-ancestor", sha, copy, check=False).returncode != 0
    fix = world.commit("f.py", body="a = 1\nb = 2\nc = 4\n")
    R.mark(world.repo, BRANCH, fid, "fixed", [fix], "deadbeef")
    review = R.parse(world.review_file(sha).read_text())
    assert review.findings[0].resolution.startswith("fixed %s | deadbeef " % fix)


def test_mark_fixed_follows_a_moved_to_stub_to_the_moved_file(world):
    """2026-10-08: plans closed by `check_plan_folders.py --move` leave a `Moved-To:` stub at the old path, and a fix to the moved plan was refused as "does not touch" the stub path. The mark now follows the stub; a fix touching neither file is still refused."""
    sha = world.commit()
    world.run_child(sha)
    fid = "%s.1" % sha[:8]
    world.commit("done/f.py", body="a = 1\nb = 2\nc = 3\n", msg="docs: move")
    world.commit("f.py", body="Status: moved\nMoved-To: done/f.py\n", msg="docs: stub")
    unrelated = world.commit("other.py", body="z = 1\n")
    with pytest.raises(ValueError, match="does not touch"):
        R.mark(world.repo, BRANCH, fid, "fixed", [unrelated], "deadbeef")
    fix = world.commit("done/f.py", body="a = 1\nb = 2\nc = 4\n")
    R.mark(world.repo, BRANCH, fid, "fixed", [fix], "deadbeef")
    review = R.parse(world.review_file(sha).read_text())
    assert review.findings[0].resolution.startswith("fixed %s | deadbeef " % fix)


def test_mark_fixed_reads_the_stub_from_the_fix_commit_not_the_working_tree(world):
    """The stub is read from the fix commit's tree: deleting it in a later commit leaves the mark valid, and a fix touching neither file is still refused."""
    sha = world.commit()
    world.run_child(sha)
    fid = "%s.1" % sha[:8]
    world.commit("done/f.py", body="a = 1\nb = 2\nc = 3\n", msg="docs: move")
    world.commit("f.py", body="Status: moved\nMoved-To: done/f.py\n", msg="docs: stub")
    fix = world.commit("done/f.py", body="a = 1\nb = 2\nc = 4\n")
    unrelated = world.commit("other.py", body="z = 1\n")
    with pytest.raises(ValueError, match="does not touch"):
        R.mark(world.repo, BRANCH, fid, "fixed", [unrelated], "deadbeef")
    world.git("rm", "-q", "--", "f.py")
    world.git("commit", "-q", "-m", "docs: drop the stub", "--", "f.py")
    assert not (world.repo / "f.py").exists()
    R.mark(world.repo, BRANCH, fid, "fixed", [fix], "deadbeef")
    review = R.parse(world.review_file(sha).read_text())
    assert review.findings[0].resolution.startswith("fixed %s | deadbeef " % fix)


def test_mark_fixed_falls_back_to_the_flat_legacy_stub_when_the_fix_tree_has_none(world):
    """A retired flat `agent/PLAN-<slug>.md` stub is absent from the fix commit's tree; the mark still follows the slug to the moved plan, and a fix touching neither file is refused."""
    world.answer(
        [
            {
                "severity": "high",
                "file": "agent/PLAN-x.md",
                "line": 1,
                "claim": "stale",
                "class": "other",
            }
        ]
    )
    sha = world.commit("agent/PLAN-x.md", body="a = 1\nb = 2\nc = 3\n", msg="docs: plan")
    world.run_child(sha)
    fid = "%s.1" % sha[:8]
    world.git("rm", "-q", "--", "agent/PLAN-x.md")
    world.git("commit", "-q", "-m", "docs: retire the flat stub", "--", "agent/PLAN-x.md")
    world.commit("agent/plans/PLAN-x.md", body="a = 1\nb = 2\nc = 3\n", msg="docs: move")
    unrelated = world.commit("other.py", body="z = 1\n")
    with pytest.raises(ValueError, match="does not touch"):
        R.mark(world.repo, BRANCH, fid, "fixed", [unrelated], "deadbeef")
    fix = world.commit("agent/plans/PLAN-x.md", body="a = 1\nb = 2\nc = 4\n")
    R.mark(world.repo, BRANCH, fid, "fixed", [fix], "deadbeef")
    review = R.parse(world.review_file(sha).read_text())
    assert review.findings[0].resolution.startswith("fixed %s | deadbeef " % fix)


def _lease_fix(world, fid, body="a = 1\nb = 2\nc = 4\n"):
    """A fix commit naming `fid` in a `Fixes-Review:` trailer, made off the branch the way a lease makes it; the branch is checked out again."""
    world.git("checkout", "-q", "-b", "lease-side")
    fix = world.commit("f.py", body=body, msg="fix(x): z\n\nFixes-Review: %s\nPR-TASK: 1" % fid)
    world.git("checkout", "-q", BRANCH)
    return fix


def test_a_landing_pick_marks_the_planted_high_finding_its_trailer_names(world):
    """DT10: the lead runs the printed `git cherry-pick -x` itself, and the post-bash hook marks the finding the picked commit's `Fixes-Review:` trailer names, fixed by the LANDED sha. CONTROL: the next call, with HEAD unmoved, marks nothing again."""
    sha = world.commit()
    world.run_child(sha)
    fid = "%s.1" % sha[:8]
    assert R.parse(world.review_file(sha).read_text()).findings[0].severity == "high"
    fix = _lease_fix(world, fid)
    world.hook("git status")
    world.git("cherry-pick", "-x", fix)
    landed = world.git("rev-parse", "HEAD").stdout.strip()
    assert landed != fix
    _rc, out, _e, _t = world.hook("git cherry-pick -x %s" % fix)
    text = _context(out)
    assert "Fixes-Review %s marked fixed %s" % (fid, landed[:10]) in text, text
    review = R.parse(world.review_file(sha).read_text())
    assert review.findings[0].resolution.startswith("fixed %s | deadbeef " % landed)
    assert review.findings[1].resolution == "open", "a finding no trailer names was marked"
    _rc, again, _e, _t = world.hook("git cherry-pick -x %s" % fix)
    assert "Fixes-Review" not in _context(again)


def test_a_trailer_naming_an_already_closed_finding_leaves_it(world):
    sha = world.commit()
    world.run_child(sha)
    fid = "%s.1" % sha[:8]
    fix = _lease_fix(world, fid)
    first = world.commit("f.py", body="a = 1\nb = 2\nc = 5\n")
    R.mark(world.repo, BRANCH, fid, "fixed", [first], "deadbeef")
    world.hook("git status")
    world.git("cherry-pick", "-x", "--strategy-option=theirs", fix)
    _rc, out, _e, _t = world.hook("git cherry-pick -x %s" % fix)
    assert "Fixes-Review %s" % fid in _context(out)
    assert "already closed" in _context(out)
    review = R.parse(world.review_file(sha).read_text())
    assert review.findings[0].resolution.startswith("fixed %s | deadbeef " % first)


def test_a_trailer_the_mark_refuses_is_named_with_the_manual_command(world):
    """A trailer on a commit that does not touch the finding's file is refused by the mark's own checks, and said so."""
    sha = world.commit()
    world.run_child(sha)
    fid = "%s.1" % sha[:8]
    world.hook("git status")
    world.commit("other.py", body="z = 1\n", msg="fix(x): z\n\nFixes-Review: %s" % fid)
    _rc, out, _e, _t = world.hook("git commit -m z")
    text = _context(out)
    assert "Fixes-Review %s NOT marked" % fid in text, text
    assert "worklist.py --review-mark deadbeef %s" % fid in text, text
    assert R.parse(world.review_file(sha).read_text()).findings[0].resolution == "open"


def test_an_empty_fixes_review_line_does_not_capture_the_next_trailer(world):
    """f8f8c82a.2: `Fixes-Review:` with no id, followed by a one-word trailer line (`PR-TASK:`), names no finding; the pattern blank must not cross the newline and send `PR-TASK:` to --review-mark. CONTROL: the same commit with an id still marks it."""
    sha = world.commit()
    world.run_child(sha)
    fid = "%s.1" % sha[:8]
    world.hook("git status")
    world.commit("f.py", body="a = 1\nb = 2\nc = 4\n", msg="fix(x): z\n\nFixes-Review:\nPR-TASK:")
    _rc, out, _e, _t = world.hook("git commit -m z")
    text = _context(out)
    assert "PR-TASK" not in text, text
    assert "Fixes-Review" not in text, text
    world.commit(
        "f.py",
        body="a = 1\nb = 2\nc = 5\n",
        msg="fix(x): z\n\nFixes-Review: %s\nPlan-Box: none -- x" % fid,
    )
    _rc, out, _e, _t = world.hook("git commit -m z")
    assert "Fixes-Review %s marked fixed" % fid in _context(out), _context(out)


def test_a_range_over_the_scan_cap_is_named_not_silently_skipped(world):
    """f8f8c82a.1: more than FIXES_SCAN_MAX commits after one command is a pull or a reset, so no trailer is marked, and the skip is said with the ids and the manual command. CONTROL: a range inside the cap marks the same trailer."""
    sha = world.commit()
    world.run_child(sha)
    fid = "%s.1" % sha[:8]
    world.hook("git status")
    for i in range(51):
        world.git("commit", "-q", "--allow-empty", "-m", "filler %d" % i)
    world.commit("f.py", body="a = 1\nb = 2\nc = 4\n", msg="fix(x): z\n\nFixes-Review: %s" % fid)
    _rc, out, _e, _t = world.hook("git commit -m z")
    text = _context(out)
    assert "Fixes-Review %s not marked: the range holds more than 50 commits" % fid in text, text
    assert "worklist.py --review-mark deadbeef" in text, text
    assert R.parse(world.review_file(sha).read_text()).findings[0].resolution == "open"


def test_an_over_cap_notice_counts_the_ids_past_the_eighth(world):
    """e81cd4f8.1: the notice names the first eight ids and says how many more, so none vanishes."""
    sha = world.commit()
    world.run_child(sha)
    world.hook("git status")
    for i in range(51):
        world.git("commit", "-q", "--allow-empty", "-m", "filler %d" % i)
    ids = ["%s.%d" % (sha[:8], n) for n in range(1, 12)]
    world.commit(
        "f.py",
        body="a = 1\nb = 2\nc = 4\n",
        msg="fix(x): z\n\n" + "\n".join("Fixes-Review: %s" % i for i in ids),
    )
    _rc, out, _e, _t = world.hook("git commit -m z")
    text = _context(out)
    assert ids[7] in text, text
    assert ids[8] not in text, text
    assert "and 3 more" in text, text


def test_an_over_cap_range_in_a_lease_is_named_for_the_report(world):
    """e81cd4f8.2: inside a lease an over-cap range prints a notice too (no --review-mark from a lease)."""
    sha = world.commit()
    world.run_child(sha)
    fid = "%s.1" % sha[:8]
    lease = world.repo / ".claude" / "worktrees" / "l2"
    world.git("worktree", "add", "-q", "--detach", str(lease), "HEAD")
    env = {"CLAUDE_PROJECT_DIR": str(lease)}
    world.hook("git status", cwd=lease, extra_env=env)
    for i in range(51):
        world.git("commit", "-q", "--allow-empty", "-m", "filler %d" % i, repo=lease)
    (lease / "f.py").write_text("a = 1\nb = 2\nc = 4\n", encoding="utf-8")
    world.git("commit", "-q", "-m", "fix(x): z\n\nFixes-Review: %s" % fid, "--", "f.py", repo=lease)
    _rc, out, _e, _t = world.hook("git commit -m z -- f.py", cwd=lease, extra_env=env)
    text = _context(out)
    assert "Fixes-Review %s not read: the range holds more than 50 commits" % fid in text, text
    assert "--review-mark" in text, text
    assert "never" in text, text


def test_a_head_that_is_not_a_fast_forward_marks_nothing(world):
    """f8f8c82a.1: a reset followed by a new commit (a HEAD that does not descend from the recorded one) is not a landing, so its trailer is neither marked nor reported."""
    sha = world.commit()
    world.run_child(sha)
    fid = "%s.1" % sha[:8]
    tip = world.commit("g.py", body="x = 1\n", msg="feat(x): g")
    world.hook("git status")
    world.git("reset", "-q", "--hard", sha)
    assert world.git("merge-base", "--is-ancestor", tip, "HEAD", check=False).returncode != 0
    world.commit("f.py", body="a = 1\nb = 2\nc = 4\n", msg="fix(x): z\n\nFixes-Review: %s" % fid)
    _rc, out, _e, _t = world.hook("git commit -m z")
    assert "Fixes-Review" not in _context(out), _context(out)
    assert R.parse(world.review_file(sha).read_text()).findings[0].resolution == "open"


@pytest.mark.parametrize(
    "project_dir",
    [lambda repo, _lease: repo, lambda _repo, lease: lease],
    ids=["project-is-the-main-checkout", "project-is-the-lease"],
)
def test_a_lease_commit_names_its_trailer_for_the_report_and_marks_nothing(world, project_dir):
    """Inside a lease the commit is not the landed one: the trailer is named back to the writer (its report says fixed by that commit), and the record stays open until the landing pick. A writer's project directory is the main checkout (measured in a round-44 lease, where the note never fired), and the lease's HEAD is recorded from the call's cwd."""
    sha = world.commit()
    world.run_child(sha)
    fid = "%s.1" % sha[:8]
    lease = world.repo / ".claude" / "worktrees" / "l1"
    world.git("worktree", "add", "-q", "--detach", str(lease), "HEAD")
    env = {"CLAUDE_PROJECT_DIR": str(project_dir(world.repo, lease))}
    world.hook("git status", cwd=lease, extra_env=env)
    (lease / "f.py").write_text("a = 1\nb = 2\nc = 4\n", encoding="utf-8")
    world.git("commit", "-q", "-m", "fix(x): z\n\nFixes-Review: %s" % fid, "--", "f.py", repo=lease)
    leased = world.git("rev-parse", "HEAD", repo=lease).stdout.strip()
    _rc, out, _e, _t = world.hook("git commit -m z -- f.py", cwd=lease, extra_env=env)
    text = _context(out)
    want = "Fixes-Review %s in lease commit %s: name it fixed by %s in the report" % (
        fid,
        leased[:10],
        leased[:10],
    )
    assert want in text, text
    assert R.parse(world.review_file(sha).read_text()).findings[0].resolution == "open"


def test_mark_not_a_bug_needs_a_resolvable_citation(world):
    sha = world.commit()
    world.run_child(sha)
    fid = "%s.1" % sha[:8]
    with pytest.raises(ValueError, match="cite"):
        R.mark(
            world.repo,
            BRANCH,
            fid,
            "not-a-bug",
            ["it", "is", "fine", "honestly", "trust", "me"],
            "deadbeef",
        )
    R.mark(
        world.repo,
        BRANCH,
        fid,
        "not-a-bug",
        ["f.py:2", "returns", "a", "value", "on", "every", "path"],
        "deadbeef",
    )
    assert R.parse(world.review_file(sha).read_text()).findings[0].resolution_kind() == "not-a-bug"


def test_mark_deferred_is_refused_with_the_plan_and_fix_order(world):
    """PLAN-deferred-findings-block-merge D1/D5: `deferred` is no longer a resolution, even with an open item that names the finding; the refusal carries the triage command and the order."""
    sha = world.commit()
    world.run_child(sha)
    fid = "%s.1" % sha[:8]
    with pytest.raises(ValueError, match="deferred is retired") as err:
        R.mark(
            world.repo,
            BRANCH,
            fid,
            "deferred",
            ["#abcdef12"],
            "deadbeef",
            items={"abcdef12": (" ", "fix %s later" % fid, "")},
        )
    assert "worklist.py --triage <me> '%s " % fid in str(err.value)
    assert "PLAN+SUBAGENT" in str(err.value)
    assert "waived #<triage-item> ASKED:" in str(err.value)
    assert R.parse(world.review_file(sha).read_text()).findings[0].resolution == "open"


ASKED_MINUTE = "2026-10-08T10:00"


def _transcript(tmp_path, answered_at):
    """A lead transcript holding one AskUserQuestion and its tool_result at `answered_at` (ISO, Z)."""
    path = tmp_path / "lead.jsonl"
    rows = [
        {
            "timestamp": answered_at,
            "message": {
                "content": [{"type": "tool_use", "name": "AskUserQuestion", "id": "toolu_ask1"}]
            },
        },
        {
            "timestamp": answered_at,
            "message": {"content": [{"type": "tool_result", "tool_use_id": "toolu_ask1"}]},
        },
    ]
    path.write_text("".join(json.dumps(r) + "\n" for r in rows), encoding="utf-8")
    return path


def _asked_ok(transcript):
    checks = wlfix.import_wl("wl_checks")
    return lambda text: checks._asked_in_transcript(text, str(transcript))


def test_mark_waived_needs_the_item_its_operator_only_triage_and_a_matching_answer(world, tmp_path):
    """D3 (a)-(c), each refused on its own; the accepted call differs from each refusal in exactly the condition under test."""
    sha = world.commit()
    world.run_child(sha)
    fid = "%s.1" % sha[:8]
    good_items = {"abcdef12": (" ", "%s needs the operator" % fid, "operator-only")}
    args = ["#abcdef12", "ASKED:%sZ" % ASKED_MINUTE]

    def waive(items, asked_ok, a=args):
        return R.mark(
            world.repo, BRANCH, fid, "waived", a, "deadbeef", items=items, asked_ok=asked_ok
        )

    (tmp_path / "a").mkdir(exist_ok=True)
    (tmp_path / "b").mkdir(exist_ok=True)
    on_time = _asked_ok(_transcript(tmp_path / "a", "2026-10-08T10:00:40+00:00"))
    late = _asked_ok(_transcript(tmp_path / "b", "2026-10-08T10:06:01+00:00"))
    with pytest.raises(ValueError, match="does not exist"):
        waive({}, on_time)
    with pytest.raises(ValueError, match="does not name"):
        waive({"abcdef12": (" ", "other work", "operator-only")}, on_time)
    with pytest.raises(ValueError, match="not operator-only"):
        waive({"abcdef12": (" ", "%s needs the operator" % fid, "inline")}, on_time)
    with pytest.raises(ValueError, match="not operator-only"):
        waive({"abcdef12": (" ", "%s needs the operator" % fid, "")}, on_time)
    with pytest.raises(ValueError, match="AskUserQuestion"):
        waive(good_items, late)
    with pytest.raises(ValueError, match="AskUserQuestion"):
        waive(good_items, None)
    with pytest.raises(ValueError, match="ASKED:"):
        waive(good_items, on_time, ["#abcdef12", "2026-10-08T10:00Z"])
    assert R.parse(world.review_file(sha).read_text()).findings[0].resolution == "open"
    waive(good_items, on_time)
    finding = R.parse(world.review_file(sha).read_text()).findings[0]
    assert finding.resolution_kind() == "waived", finding.resolution
    assert finding.resolution.startswith("waived #abcdef12 ASKED:%sZ | deadbeef " % ASKED_MINUTE)
    st = R.branch_state(world.repo, BRANCH, repos=())
    assert st["deferred"] == [], st
    assert all(f.id != fid for _p, f in st["blocking"] + st["advisory"]), st


def test_the_verb_hands_the_items_and_the_asked_check_to_a_waiver(world, tmp_path):
    sha = world.commit()
    world.run_child(sha)
    fid = "%s.1" % sha[:8]
    (tmp_path / "a").mkdir(exist_ok=True)
    asked_ok = _asked_ok(_transcript(tmp_path / "a", "2026-10-08T10:00:10+00:00"))
    items = {"abcdef12": (" ", "%s needs the operator" % fid, "operator-only")}
    args = [fid, "waived", "#abcdef12", "ASKED:%sZ" % ASKED_MINUTE]
    rc, text = R.verb("--review-mark", "deadbeef", args, world.repo, lambda: items, branch=BRANCH)
    assert rc == 1, text
    assert "AskUserQuestion" in text, text
    rc, text = R.verb(
        "--review-mark",
        "deadbeef",
        args,
        world.repo,
        lambda: items,
        branch=BRANCH,
        asked_ok=asked_ok,
    )
    assert rc == 0, text
    rc, text = R.verb(
        "--review-mark", "deadbeef", [fid, "deferred", "#abcdef12"], world.repo, dict, branch=BRANCH
    )
    assert rc == 1, text
    assert "deferred is retired" in text, text


def test_review_commit_records_only_finished_files_with_the_trailer(world):
    sha = world.commit(msg="fix(x): y\n\nPR-TASK: a1b2c3d4")
    world.run_child(sha)
    rc, text = R.commit_reviews(world.repo, BRANCH)
    assert rc == 0, text
    head = world.git("log", "-1", "--format=%B").stdout
    assert head.startswith("chore(reviews): record reviews for %s" % sha[:8])
    assert "PR-TASK: a1b2c3d4" in head
    files = world.git("show", "--name-only", "--format=", "HEAD").stdout.split()
    assert files == [str(world.review_file(sha).relative_to(world.repo))]
    assert R.branch_state(world.repo, BRANCH, repos=())["uncommitted"] == []
    # T6: a failed record committed after its second failure, then a clean retry: one --review-commit records the ledger line AND the deletion (`git add -A`).
    world.answer([])
    second = world.commit("g.py", body="x = 1\n", msg="fix(x): z\n\nPR-TASK: a1b2c3d4")

    def failing(*_a):
        return None, "model unreachable"

    for _ in range(2):
        R.run_review(world.repo, "console", second, BRANCH, reviewer=failing, log=lambda _m: None)
    rc, text = R.commit_reviews(world.repo, BRANCH)
    assert rc == 0, text
    failed_rel = str(world.review_file(second).relative_to(world.repo))
    assert world.git("ls-files", "--", failed_rel).stdout.strip() == failed_rel
    world.run_child(second)
    assert not world.review_file(second).exists()
    st = R.branch_state(world.repo, BRANCH, repos=())
    assert sorted(p.name for p in R.recordable(st)) == sorted(
        [R.LEDGER_NAME, world.review_file(second).name]
    )
    rc, text = R.commit_reviews(world.repo, BRANCH)
    assert rc == 0, text
    head = world.git("log", "-1", "--format=%B").stdout
    assert head.startswith("chore(reviews): record reviews for %s" % second[:8]), head
    assert "PR-TASK: a1b2c3d4" in head
    status = world.git("show", "--name-status", "--format=", "HEAD").stdout.split("\n")
    assert sorted(ln for ln in status if ln) == sorted(
        ["A\t" + str(world.ledger().relative_to(world.repo)), "D\t" + failed_rel]
    ), status
    assert world.git("status", "--porcelain", "--", "agent").stdout == ""
    assert R.branch_state(world.repo, BRANCH, repos=())["uncommitted"] == []


def _failing_run(verb, *, returncode=1, stderr="boom", raises=None):
    """A `run` that behaves as subprocess.run except for the git verb `verb`: it fails with `returncode` or raises `raises`."""

    def run(argv, **kw):
        if verb in argv[3:5]:
            if raises is not None:
                raise raises
            return subprocess.CompletedProcess(argv, returncode, "", stderr)
        kw.pop("check", None)
        return subprocess.run(argv, check=False, **kw)

    return run


def _marks(world):
    return world.git("ls-files", "--", "agent").stdout.split()


def test_review_commit_refuses_with_the_git_error_when_the_listing_fails(world):
    sha = world.commit()
    world.run_child(sha)
    rc, text = R.commit_reviews(
        world.repo,
        BRANCH,
        run=_failing_run("ls-files", returncode=7, stderr="no index"),
        advance=None,
    )
    assert (rc, text) == (7, "no index")
    assert _marks(world) == []


def test_review_commit_stops_when_the_intent_to_add_fails(world):
    sha = world.commit()
    world.run_child(sha)
    rc, text = R.commit_reviews(
        world.repo, BRANCH, run=_failing_run("add", returncode=3, stderr="cannot add"), advance=None
    )
    assert (rc, text) == (3, "cannot add")
    assert _marks(world) == []


def test_review_commit_that_fails_drops_its_intent_marks_and_names_a_failed_drop(world):
    sha = world.commit()
    world.run_child(sha)
    rel = str(world.review_file(sha).relative_to(world.repo))
    rc, _text = R.commit_reviews(
        world.repo,
        BRANCH,
        run=_failing_run("commit", returncode=1, stderr="hook refused"),
        advance=None,
    )
    assert rc == 1
    assert _marks(world) == [], "a refused commit left the intent-to-add marks in the shared index"

    def both(argv, **kw):
        if "rm" in argv[3:5]:
            return subprocess.CompletedProcess(argv, 2, "", "rm broke")
        return _failing_run("commit", stderr="hook refused")(argv, **kw)

    rc, text = R.commit_reviews(world.repo, BRANCH, run=both, advance=None)
    assert rc == 1
    assert "hook refused" in text, text
    assert "could not be dropped: rm broke" in text, text
    assert rel in text, text
    R.commit_reviews(world.repo, BRANCH, advance=None)  # drain the left mark


def test_review_commit_that_raises_still_drops_its_intent_marks(world):
    sha = world.commit()
    world.run_child(sha)
    with pytest.raises(OSError, match="gone"):
        R.commit_reviews(
            world.repo, BRANCH, run=_failing_run("commit", raises=OSError("gone")), advance=None
        )
    assert _marks(world) == [], "an exception left the intent-to-add marks in the shared index"


def test_validate_marks_a_line_far_from_any_hunk_outside_diff():
    diff = "diff --git a/f.py b/f.py\n--- a/f.py\n+++ b/f.py\n@@ -1,2 +40,3 @@\n+x\n"
    verdict, findings, _labels, dropped = R.validate(
        {
            "findings": [
                {"severity": "high", "file": "f.py", "line": 41, "claim": "near", "class": "other"},
                {"severity": "high", "file": "f.py", "line": 400, "claim": "far", "class": "other"},
                {
                    "severity": "critical",
                    "file": "f.py",
                    "line": 1,
                    "claim": "bad severity",
                    "class": "other",
                },
            ]
        },
        ["f.py"],
        diff,
        "a" * 40,
    )
    assert verdict == "findings"
    assert [(f.claim, f.anchor) for f in findings] == [("near", "in-diff"), ("far", "outside-diff")]
    assert dropped == 1


def test_a_finding_about_writing_is_capped_at_low_and_code_is_not():
    """The commit policy's own `no_review_eligible` decides what is writing, so a session note or a generated ledger can never refuse a push."""
    policy = R._writing_test(pathlib.Path(__file__).resolve().parents[3])
    assert policy is not None, "the commit policy did not load from the console root"
    diff = (
        "diff --git a/agent/x/STATE.md b/agent/x/STATE.md\n+++ b/agent/x/STATE.md\n@@ -1 +1,2 @@\n+a\n"
        "diff --git a/src/a.py b/src/a.py\n+++ b/src/a.py\n@@ -1 +1,2 @@\n+b\n"
        "diff --git a/CLAUDE.md b/CLAUDE.md\n+++ b/CLAUDE.md\n@@ -1 +1,2 @@\n+c\n"
    )
    _v, findings, _l, _d = R.validate(
        {
            "findings": [
                {
                    "severity": "high",
                    "file": "agent/x/STATE.md",
                    "line": 1,
                    "claim": "stamp",
                    "class": "other",
                },
                {
                    "severity": "high",
                    "file": "src/a.py",
                    "line": 1,
                    "claim": "crash",
                    "class": "other",
                },
                {
                    "severity": "high",
                    "file": "CLAUDE.md",
                    "line": 1,
                    "claim": "policy",
                    "class": "other",
                },
            ]
        },
        ["agent/x/STATE.md", "src/a.py", "CLAUDE.md"],
        diff,
        "a" * 40,
        is_writing=policy,
    )
    assert [(f.file, f.severity) for f in findings] == [
        ("agent/x/STATE.md", "low"),
        ("src/a.py", "high"),
        ("CLAUDE.md", "high"),
    ]


# ---- T5 of PLAN-per-commit-review: `worklist.py --prune-reviews <me> [--write]` is a thin arm over the archival gate's own pruning, so the retention rule lives in one place.

FAKE_GATE = r"""#!/usr/bin/env python3
import json, os, sys
print("FAKE-GATE " + json.dumps(sys.argv[1:]) + " cwd=" + os.path.realpath(os.getcwd()))
sys.exit(int(os.environ.get("FAKE_GATE_RC", "3")))
"""


def _fake_root(tmp_path):
    root = tmp_path / "fakeroot"
    gate = root / ".ci" / "scripts" / "quality" / "check_agent_session_archival.py"
    gate.parent.mkdir(parents=True)
    gate.write_text(FAKE_GATE, encoding="utf-8")
    return root


@pytest.mark.parametrize(
    ("args", "argv"),
    [([], ["--prune-reviews"]), (["--write"], ["--prune-reviews", "--write"])],
)
def test_prune_reviews_reaches_the_archival_gate_and_returns_its_rc_and_output(
    tmp_path, args, argv
):
    root = _fake_root(tmp_path)
    rc, text = R.verb("--prune-reviews", "deadbeef", args, root, dict, branch=BRANCH)
    assert rc == 3, text
    assert "FAKE-GATE " + json.dumps(argv) in text
    assert "cwd=" + os.path.realpath(root) in text


def test_control_prune_reviews_passes_a_clean_gate_through_as_rc_0(tmp_path, monkeypatch):
    root = _fake_root(tmp_path)
    monkeypatch.setenv("FAKE_GATE_RC", "0")
    rc, text = R.verb("--prune-reviews", "deadbeef", [], root, dict, branch=BRANCH)
    assert (rc, "FAKE-GATE" in text) == (0, True), text


def test_prune_reviews_refuses_an_unknown_argument_without_running_the_gate(tmp_path):
    root = _fake_root(tmp_path)
    rc, text = R.verb("--prune-reviews", "deadbeef", ["--force"], root, dict, branch=BRANCH)
    assert rc == 2, text
    assert "FAKE-GATE" not in text, text
    assert "--prune-reviews" in text, text


def test_worklist_dispatches_prune_reviews_to_the_review_arm(tmp_path):
    """The dispatcher tuple names the verb: a bad prefix is refused by the review arm's own check, not by the unknown-verb refusal."""
    script = pathlib.Path(__file__).resolve().parents[2] / "hooks" / "stop" / "worklist.py"
    res = subprocess.run(
        [sys.executable, str(script), "--prune-reviews", "NOT-A-PREFIX!"],
        capture_output=True,
        text=True,
        stdin=subprocess.DEVNULL,
        cwd=tmp_path,
        timeout=60,
        check=False,
    )
    assert res.returncode == 2
    assert "bad prefix" in res.stderr, res.stderr
    assert "unknown verb" not in res.stderr, res.stderr


# --------------------------------------------------------------------------- 4. the clean ledger (agent/plans/PLAN-clean-review-ledger.md)


def _eligible(verdict="clean", sha="a" * 40, **kw):
    fields = {
        "sha": sha,
        "subject": "fix(x): y — été",
        "branch": BRANCH,
        "parent": "b" * 40,
        "patch_id": ("c" * 39) + sha[0],
        "reviewed_at": "2026-10-04T08:00:00Z",
        "model": "m" if verdict == "clean" else "(none)",
        "diff_bytes": 4210,
        "diff_files": 3,
        "verdict": verdict,
        "labels": {"bump": "minor", "kind": ["feature", "ci"], "why": "adds a verb"}
        if verdict == "clean"
        else None,
        "cost": {"usd": 0.0123, "calls": 1, "seconds": 12.3} if verdict == "clean" else None,
    }
    fields.update(kw)
    return R.Review(**fields)


@pytest.mark.parametrize("verdict", R.LEDGER_VERDICTS)
def test_the_ledger_codec_round_trips_every_eligible_verdict(verdict):
    """T2: the line `ledger_line` writes parses back, through the strict reader, to the same review the `.md` file would."""
    review = _eligible(verdict)
    line = R.ledger_line(review)
    assert line.endswith("\n")
    assert line.count("\n") == 1
    doc = json.loads(line)
    assert list(doc) == sorted(doc), "keys are not sorted"
    assert '", "' not in line, "separators carry spaces"
    assert '": ' not in line, "separators carry spaces"
    back, errors = R.parse_ledger(line)
    assert errors == []
    via_md = R.parse(R.render(review))
    assert back == [via_md], "the ledger and the .md read back differently"


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("truncated", True),
        ("unreviewed", ["big.json"]),
        ("dropped", 1),
        (
            "findings",
            [
                R.Finding(
                    id="aaaaaaaa.1", severity="low", file="f", line=1, anchor="in-diff", claim="c"
                )
            ],
        ),
        ("verdict", "failed (model call timed out after 240s)"),
        ("verdict", "findings"),
    ],
)
def test_each_d1_exclusion_is_refused(field, value):
    review = _eligible(**{field: value})
    assert not R.ledger_eligible(review)
    with pytest.raises(ValueError, match="not ledger-eligible"):
        R.ledger_line(review)


def test_control_the_eligible_review_is_accepted():
    """CONTROL: the base review of the exclusion cases is eligible, so each refusal above is the changed field's doing."""
    assert R.ledger_eligible(_eligible())


@pytest.mark.parametrize(
    ("mutate", "words"),
    [
        (lambda d: d.update(extra=1), "unknown key"),
        (lambda d: d.pop("patch_id"), "missing key"),
        (lambda d: d.update(truncated=False), "only a `<sha40>.md`"),
        (lambda d: d.update(findings=[]), "only a `<sha40>.md`"),
        (lambda d: d.update(verdict="findings"), "verdict"),
        (lambda d: d.update(sha="abc"), "sha is not 40 hex"),
        (lambda d: d.update(labels={"bump": "huge", "kind": [], "why": ""}), "labels"),
        (lambda d: d.update(attempt=0), "attempt"),
    ],
)
def test_a_bad_ledger_line_is_malformed_with_its_line_number(mutate, words):
    good = R.ledger_line(_eligible(sha="1" * 40))
    doc = json.loads(R.ledger_line(_eligible(sha="2" * 40)))
    mutate(doc)
    text = good + json.dumps(doc, sort_keys=True) + "\n"
    reviews, errors = R.parse_ledger(text)
    assert [r.sha for r in reviews] == ["1" * 40]
    assert len(errors) == 1, errors
    assert errors[0].line == 2, errors
    assert words in str(errors[0]), errors[0]


def test_garbage_and_a_blank_line_are_malformed_and_a_duplicate_sha_is_not():
    good = R.ledger_line(_eligible(sha="1" * 40))
    reviews, errors = R.parse_ledger(good + "{not json\n" + "\n" + good)
    assert [r.sha for r in reviews] == ["1" * 40]
    assert [(e.line, "not JSON" in str(e) or "empty line" in str(e)) for e in errors] == [
        (2, True),
        (3, True),
    ]


def test_append_clean_writes_once_per_sha(tmp_path):
    review = _eligible()
    assert R.append_clean(tmp_path, BRANCH, review) is True
    assert R.append_clean(tmp_path, BRANCH, review) is False
    path = R.ledger_path(tmp_path, BRANCH)
    assert path.read_text(encoding="utf-8") == R.ledger_line(review)


APPENDER = r"""
import os, pathlib, sys, time
sys.path.insert(0, sys.argv[1])
if sys.argv[5] != "-":
    import types
    src = pathlib.Path(sys.argv[1], "wl_review.py").read_text(encoding="utf-8")
    for old, new in __import__("json").loads(pathlib.Path(sys.argv[5]).read_text()):
        assert old in src, old
        src = src.replace(old, new)
    R = types.ModuleType("wl_review")
    R.__file__ = str(pathlib.Path(sys.argv[1], "wl_review.py"))
    met = []

    def _tear_rendezvous(wait):
        # The FIRST split write only: drop this writer's marker, then wait for the peer's, so both first halves are on disk before either second half.
        if met:
            return
        met.append(1)
        here = pathlib.Path(sys.argv[4]).parent
        (here / ("half-" + sys.argv[3])).write_text("x")
        deadline = time.monotonic() + wait
        while len(list(here.glob("half-*"))) < 2 and time.monotonic() < deadline:
            time.sleep(0.001)

    R._tear_rendezvous = _tear_rendezvous
    sys.modules["wl_review"] = R
    exec(compile(src, R.__file__, "exec"), R.__dict__)
else:
    import wl_review as R
root, tag, go = sys.argv[2], sys.argv[3], pathlib.Path(sys.argv[4])
while not go.exists():
    time.sleep(0.001)
for n in range(50):
    review = R.Review(sha="%s%039x" % (tag, n), subject="s" * 400, branch="0930-1", verdict="clean", model="m", reviewed_at="2026-10-04T08:00:00Z")
    R.append_clean(root, "0930-1", review)
R.append_clean(root, "0930-1", R.Review(sha="%s%039x" % (tag, 0), subject="dup", branch="0930-1", verdict="clean", model="m"))
"""


# The T4 control: the lock gone and the single write split in two, with a RENDEZVOUS between the halves of each writer's first append (APPENDER's `_tear_rendezvous`): each drops a marker after its first half and waits for the peer's (60 s, a ceiling only a wedged peer reaches). So the interleaving A1 B1 A2 B2 is driven, not hoped for: a
# 0.5 ms sleep between the halves left it to the scheduler, and the control tore nothing in 2 of 5 full-module runs. The rendezvous cannot fake the tear either: with the lock still held the peer blocks on flock before its first half, the wait times out, and the halves land whole, so the control goes red (proved by TEAR_KEEPING_THE_LOCK below).
def _split(wait):
    return [
        "            os.write(fd, data)\n",
        "            os.write(fd, data[: len(data) // 2])\n            _tear_rendezvous(%d)\n            os.write(fd, data[len(data) // 2 :])\n"
        % wait,
    ]


TEAR = [
    ["fcntl.flock(fd, fcntl.LOCK_EX)", "pass"],
    ["fcntl.flock(fd, fcntl.LOCK_UN)", "pass"],
    _split(60),
]
# 2 s, not 60: under the lock the first writer's wait is SPENT (its peer is parked on flock), so the case costs the timeout once.
TEAR_KEEPING_THE_LOCK = [_split(2)]


def _race(tmp_path, mutation):
    stop_dir = str(pathlib.Path(R.__file__).parent)
    go = tmp_path / "go"
    script = tmp_path / "appender.py"
    script.write_text(APPENDER, encoding="utf-8")
    plan = "-"
    if mutation:
        plan = str(tmp_path / "mutation.json")
        pathlib.Path(plan).write_text(json.dumps(mutation), encoding="utf-8")
    procs = [
        subprocess.Popen(
            [sys.executable, str(script), stop_dir, str(tmp_path), tag, str(go), plan],
            stderr=subprocess.PIPE,
            text=True,
        )
        for tag in ("a", "b")
    ]
    time.sleep(0.5)
    go.write_text("go", encoding="utf-8")
    for proc in procs:
        _out, err = proc.communicate(timeout=120)
        assert proc.returncode == 0, err
    return R.ledger_path(tmp_path, BRANCH).read_text(encoding="utf-8")


def test_two_processes_appending_fifty_lines_each_tear_nothing(tmp_path):
    """T4: two writers, one ledger: 100 parseable lines, no torn line, and the re-append of an existing sha writes nothing."""
    text = _race(tmp_path, None)
    reviews, errors = R.parse_ledger(text)
    assert errors == [], errors[:3]
    assert len(reviews) == 100
    assert text.count("\n") == 100, "a duplicate sha was written"


def test_control_a_split_write_without_the_lock_tears_a_line(tmp_path):
    """CONTROL for T4: with the lock removed and the write split, the same race produces a line that does not parse, so the case above can fail."""
    text = _race(tmp_path, TEAR)
    _reviews, errors = R.parse_ledger(text)
    assert errors, (
        "the unlocked split write tore nothing in 100 appends: the race case proves nothing"
    )


def test_control_the_split_write_under_the_lock_tears_nothing(tmp_path):
    """The control's control: the same split write and rendezvous WITH the lock kept tears nothing, so the tear above is the missing lock's doing and not the rendezvous forcing it."""
    text = _race(tmp_path, TEAR_KEEPING_THE_LOCK)
    reviews, errors = R.parse_ledger(text)
    assert errors == [], errors[:3]
    assert len(reviews) == 100


# ---- T13: `wl_review.py --ledger-migrate [--write]`


def _fixture_tree(root):
    """One directory holding every record kind D1 sorts: clean, gitlink, truncated-clean, dropped-clean, findings, failed."""
    d = R.branch_dir(root, BRANCH)
    d.mkdir(parents=True)
    kinds = {
        "1" * 40: _eligible(sha="1" * 40),
        "2" * 40: _eligible("skipped (gitlink-only)", sha="2" * 40, diff_bytes=0, diff_files=0),
        "3" * 40: _eligible(sha="3" * 40, truncated=True, unreviewed=["big.json"]),
        "4" * 40: _eligible(sha="4" * 40, dropped=1),
        "5" * 40: _eligible(
            sha="5" * 40,
            verdict="findings",
            findings=[
                R.Finding(
                    id="55555555.1", severity="high", file="f", line=1, anchor="in-diff", claim="c"
                )
            ],
        ),
        "6" * 40: _eligible(sha="6" * 40, verdict="failed (queue timeout)", labels=None),
        "7" * 40: _eligible(
            sha="7" * 40, cost=None, labels={"bump": "none", "kind": [], "why": ""}
        ),
    }
    for sha, review in kinds.items():
        (d / ("%s.md" % sha)).write_text(R.render(review), encoding="utf-8")
    return d


def _tree_bytes(root):
    top = root / R.REVIEWS_REL
    return {str(p.relative_to(top)): p.read_bytes() for p in sorted(top.rglob("*")) if p.is_file()}


def test_ledger_migrate_dry_run_changes_nothing(tmp_path):
    _fixture_tree(tmp_path)
    before = _tree_bytes(tmp_path)
    out: list[str] = []
    assert R.ledger_migrate(tmp_path, write=False, log=out.append) == 0
    assert _tree_bytes(tmp_path) == before
    assert any("3 line(s) to append, 3 file(s) to delete, 4 .md kept" in line for line in out), out


def test_ledger_migrate_write_converts_exactly_the_eligible_records_and_reruns_as_a_no_op(tmp_path):
    d = _fixture_tree(tmp_path)
    before = R.migration_snapshot(tmp_path)
    assert R.ledger_migrate(tmp_path, write=True, log=lambda _m: None) == 0
    assert sorted(p.stem[0] for p in d.glob("*.md")) == ["3", "4", "5", "6"]
    assert sorted(r.sha[0] for r in R.read_ledger(d / R.LEDGER_NAME)[0]) == ["1", "2", "7"]
    assert R.migration_snapshot(tmp_path) == before
    after_first = _tree_bytes(tmp_path)
    out: list[str] = []
    assert R.ledger_migrate(tmp_path, write=True, log=out.append) == 0
    assert _tree_bytes(tmp_path) == after_first, "a second run changed the tree"
    assert any("total: 0 line(s)" in line for line in out), out


def test_ledger_migrate_restores_every_file_on_a_snapshot_mismatch(tmp_path):
    _fixture_tree(tmp_path)
    before = _tree_bytes(tmp_path)
    calls = []

    def lying_snapshot(root):
        calls.append(root)
        return {"call": len(calls)}

    out: list[str] = []
    assert R.ledger_migrate(tmp_path, write=True, snapshot=lying_snapshot, log=out.append) == 1
    assert len(calls) == 2
    assert _tree_bytes(tmp_path) == before, "a refused migration left the tree changed"
    assert any("every file was restored" in line for line in out), out


def test_ledger_migrate_refuses_a_codec_that_drops_the_labels_why(tmp_path):
    """The round-trip comparison is what refuses a lossy codec, before anything is written."""
    _fixture_tree(tmp_path)
    before = _tree_bytes(tmp_path)

    def lossy(review):
        doc = json.loads(R.ledger_line(review))
        if doc["labels"]:
            doc["labels"]["why"] = "-"
        return json.dumps(doc, sort_keys=True, separators=(",", ":")) + "\n"

    out: list[str] = []
    assert R.ledger_migrate(tmp_path, write=True, codec=lossy, log=out.append) == 1
    assert any("round-trip mismatch on labels" in line for line in out), out
    assert _tree_bytes(tmp_path) == before


def test_reviewer_model_is_the_well_known_id_and_config_cannot_override_it(tmp_path):
    """ONE SOURCE (6d0246d67): the reviewer's model is WK_CLAUDE_HAIKU_MODEL, the value the Stop-hook judge reads; a `model` key left in commit-review.json is ignored, so the id cannot drift into a second place again."""
    assert R.load_config()["model"] == CLAUDE_HAIKU_MODEL
    cfg = tmp_path / ".ci" / "config"
    cfg.mkdir(parents=True)
    # CONTROL: a stale key that a merge would honour, if the config could still set the model.
    (cfg / "commit-review.json").write_text(
        json.dumps({"model": "stale-model", "budget_usd": 0.5}), encoding="utf-8"
    )
    loaded = R.load_config(tmp_path)
    assert loaded["budget_usd"] == 0.5, (
        "the fixture config was not read, so the control proves nothing"
    )
    assert loaded["model"] == CLAUDE_HAIKU_MODEL
    wl_judge = wlfix.import_wl("wl_judge")
    assert wl_judge.JUDGE_MODEL == CLAUDE_HAIKU_MODEL


def _finding(path):
    return {
        "severity": "low",
        "file": path,
        "line": 1,
        "claim": "a claim long enough to be a real finding here",
        "class": "other",
    }


def test_drop_foreign_reviews_removes_only_records_of_a_repository_outside_the_project(world):
    """The verb behind `worklist.py --drop-foreign-reviews` (operator 2026-10-08): records a reviewer filed for an unregistered nested repository go, records of the project and of a registered submodule stay."""
    sub = _submodule(world, "registered")
    other = world.repo / "growth"
    other.mkdir()
    world.init_repo(other)

    def review(repo_dir, label, findings, name):
        world.answer(findings)
        sha = world.commit(name, repo=repo_dir)
        cmd = [
            sys.executable,
            str(R.SELF),
            "--run",
            sha,
            "--branch",
            BRANCH,
            "--root",
            str(world.repo),
        ]
        if label != "console":
            cmd += ["--repo", label]
        done = subprocess.run(
            cmd, capture_output=True, text=True, env=world.env, check=False, timeout=60
        )
        assert done.returncode == 0, done.stderr
        return sha

    keep_md = review(world.repo, "console", [_finding("a.py")], "a.py")
    keep_sub = review(sub, "registered", [], "b.py")
    drop_md = review(other, "growth", [_finding("c.py")], "c.py")
    drop_line = review(other, "growth", [], "d.py")
    assert world.review_file(drop_md).exists()
    assert drop_line in world.ledger_shas()

    rc, text = R.drop_foreign_reviews(world.repo, BRANCH, write=False)
    assert rc == 0, text
    assert "2 review record(s)" in text, text
    assert world.review_file(drop_md).exists(), "a listing deletes nothing"

    rc, text = R.drop_foreign_reviews(world.repo, BRANCH, write=True)
    assert rc == 0, text
    assert not world.review_file(drop_md).exists()
    assert drop_line not in world.ledger_shas()
    assert world.review_file(keep_md).exists()
    assert keep_sub in world.ledger_shas()
    assert R.drop_foreign_reviews(world.repo, BRANCH, write=False)[1].startswith(
        "no review records"
    )


def test_drop_foreign_reviews_refuses_when_gitmodules_cannot_be_read(world):
    """Review 166c8fe1.1: an unreadable `.gitmodules` once fell back to the console alone, so every submodule record read as foreign and --write would delete them. It now refuses and touches nothing."""
    sub = _submodule(world, "registered")
    world.answer([])
    sha = world.commit("e.py", repo=sub)
    cmd = [
        sys.executable,
        str(R.SELF),
        "--run",
        sha,
        "--branch",
        BRANCH,
        "--root",
        str(world.repo),
        "--repo",
        "registered",
    ]
    done = subprocess.run(
        cmd, capture_output=True, text=True, env=world.env, check=False, timeout=60
    )
    assert done.returncode == 0, done.stderr
    (world.repo / ".gitmodules").write_text("[submodule\n\tbroken = = =\n", encoding="utf-8")
    rc, text = R.drop_foreign_reviews(world.repo, BRANCH, write=True)
    assert rc == 1, text
    assert "refused" in text
    assert sha in world.ledger_shas(), "the submodule record survives"


def test_the_worklist_arm_supplies_the_triage_verdict_and_the_transcript_check(
    tmp_path, monkeypatch
):
    """worklist._review_cli hands wl_review.verb the fold as (state, text, triage verdict) and an `asked_ok` reading the lead transcript, so wl_review never imports wl_checks (PLAN-deferred-findings-block-merge L2)."""
    wl = wlfix.import_wl("worklist").CLI
    transcript = _transcript(tmp_path, "2026-10-08T10:00:30+00:00")
    fold = types.SimpleNamespace(
        items=[
            {"id": "abcdef12", "state": " ", "text": "x", "triage": {"v": "operator-only"}},
            {"id": "c0ffee00", "state": ">", "text": "y"},
        ]
    )
    seen = {}

    def fake_verb(*args, asked_ok=None):
        seen["items"] = args[4]()
        seen["asked"] = (asked_ok("ASKED:%sZ" % ASKED_MINUTE), asked_ok("ASKED:2026-10-08T11:00Z"))
        return 0, "ok"

    monkeypatch.setattr(wl, "_identity_or_die", lambda *_a: None)
    monkeypatch.setattr(wl, "_lead_transcript", lambda *_a: str(transcript))
    monkeypatch.setattr(wl.C, "project_start", lambda *_a, **_k: str(tmp_path))
    monkeypatch.setattr(wl.C, "project_root", lambda *_a, **_k: str(tmp_path))
    monkeypatch.setattr(wl.C, "worklist_for", lambda *_a, **_k: tmp_path / "wl.jsonl")
    monkeypatch.setattr(wl.S, "load", lambda *_a, **_k: fold)
    monkeypatch.setattr(R, "verb", fake_verb)
    with pytest.raises(SystemExit) as code:
        wl._review_cli(["--review-mark", "deadbeef", "x.1", "waived", "#abcdef12", "ASKED:x"])
    assert code.value.code == 0
    assert seen["items"] == {
        "abcdef12": (" ", "x", "operator-only"),
        "c0ffee00": (">", "y", ""),
    }
    assert seen["asked"] == (True, False)


def test_a_gitmodules_listing_no_submodule_has_the_console_alone(world):
    """Finding f3056b34.1: a well-formed `.gitmodules` with no submodule (git config rc 1, no output) is a legal tree, not an unreadable one: the console is the only member and a foreign record is still found."""
    other = world.repo / "growth"
    other.mkdir()
    world.init_repo(other)
    world.answer([_finding("c.py")])
    sha = world.commit("c.py", repo=other)
    done = subprocess.run(
        [
            sys.executable,
            str(R.SELF),
            "--run",
            sha,
            "--branch",
            BRANCH,
            "--root",
            str(world.repo),
            "--repo",
            "growth",
        ],
        capture_output=True,
        text=True,
        env=world.env,
        check=False,
        timeout=60,
    )
    assert done.returncode == 0, done.stderr
    (world.repo / ".gitmodules").write_text("", encoding="utf-8")
    assert R.registered_labels(world.repo) == {"console"}
    rc, text = R.drop_foreign_reviews(world.repo, BRANCH, write=False)
    assert rc == 0, text
    assert "growth" in text, text


def test_drop_foreign_reviews_reports_a_partial_delete_and_rewrites_the_ledger_first(
    world, monkeypatch
):
    """Finding 166c8fe1.3: each record was unlinked before the ledger rewrite, so an unlink that raised partway left a ledger naming records already gone, unreported. The ledger now goes first and a failed unlink is named with rc 1."""
    other = world.repo / "growth"
    other.mkdir()
    world.init_repo(other)
    shas = []
    for name in ("c.py", "d.py"):
        world.answer([_finding(name)])
        sha = world.commit(name, repo=other)
        subprocess.run(
            [
                sys.executable,
                str(R.SELF),
                "--run",
                sha,
                "--branch",
                BRANCH,
                "--root",
                str(world.repo),
                "--repo",
                "growth",
            ],
            capture_output=True,
            text=True,
            env=world.env,
            check=True,
            timeout=60,
        )
        shas.append(sha)
    real_unlink = pathlib.Path.unlink

    def flaky(self, *a, **k):
        if self.name == "%s.md" % shas[1]:
            raise PermissionError("planted")
        return real_unlink(self, *a, **k)

    monkeypatch.setattr(pathlib.Path, "unlink", flaky)
    rc, text = R.drop_foreign_reviews(world.repo, BRANCH, write=True)
    assert rc == 1, text
    assert "PARTIAL" in text, text
    assert "%s.md" % shas[1] in text, text
    assert not world.review_file(shas[0]).exists()
    assert world.review_file(shas[1]).exists()


def test_mark_fixed_admits_a_test_file_for_a_missing_test_finding(world):
    """2026-10-23: a "no test for this bump" finding anchored at one file was refused ("does not touch") for the fix that necessarily adds a test elsewhere. A test path among the fix's files, or an explicit `--test <path>` the fix touches, now closes it; an unrelated sha is still refused."""
    world.answer(
        [
            {
                "severity": "high",
                "file": "f.py",
                "line": 2,
                "claim": "no test covers this bump",
                "class": "other",
            }
        ]
    )
    sha = world.commit()
    world.run_child(sha)
    fid = "%s.1" % sha[:8]
    unrelated = world.commit("other.py", body="z = 1\n")
    with pytest.raises(ValueError, match="does not touch"):
        R.mark(world.repo, BRANCH, fid, "fixed", [unrelated], "deadbeef")
    test_fix = world.commit("tests/test_f.py", body="def test_f():\n    assert True\n")
    # --test names a path the fix did not touch: refused, and an unrelated sha with a named test too.
    with pytest.raises(ValueError, match="does not touch the named test"):
        R.mark(
            world.repo, BRANCH, fid, "fixed", [unrelated, "--test", "tests/test_f.py"], "deadbeef"
        )
    with pytest.raises(ValueError, match="not a test path"):
        R.mark(world.repo, BRANCH, fid, "fixed", [unrelated, "--test", "other.py"], "deadbeef")
    R.mark(world.repo, BRANCH, fid, "fixed", [test_fix], "deadbeef")
    review = R.parse(world.review_file(sha).read_text())
    assert review.findings[0].resolution.startswith("fixed %s | deadbeef " % test_fix)


def test_mark_fixed_test_flag_admits_a_test_for_any_claim(world):
    sha = world.commit()
    world.run_child(sha)
    fid = "%s.1" % sha[:8]
    test_fix = world.commit("tests/test_f.py", body="def test_f():\n    assert True\n")
    # The default claim ("returns None") is not about tests: the bare sha is refused, `--test` admits it.
    with pytest.raises(ValueError, match="does not touch"):
        R.mark(world.repo, BRANCH, fid, "fixed", [test_fix], "deadbeef")
    R.mark(world.repo, BRANCH, fid, "fixed", [test_fix, "--test", "tests/test_f.py"], "deadbeef")
    review = R.parse(world.review_file(sha).read_text())
    assert review.findings[0].resolution.startswith("fixed %s | deadbeef " % test_fix)


def test_a_standalone_selftest_is_a_test_path():
    assert R.is_test_path("scripts/lib/entry-point-selftest.ts")
    assert R.is_test_path("scripts/lib/pins/drivers/toolchain-selftest.ts")
    assert R.related_test("scripts/lib/entry-point-selftest.ts", "scripts/lib/entry-point.ts")
    assert not R.is_test_path("scripts/lib/selftest-runner.ts")
    assert not R.is_test_path("scripts/lib/entry-point.ts")


def test_related_test_matches_the_stem_as_a_whole_token():
    assert R.related_test("tests/test_wl_roster.py", "hooks/wl_roster.py")
    assert R.related_test("tests/test_wl_roster_plans.py", "hooks/wl_roster.py")
    assert R.related_test("tests/test_io.py", "pkg/io.py")
    assert not R.related_test("tests/test_radio.py", "pkg/io.py")


def test_mark_fixed_refuses_an_unrelated_test_file(world):
    """79cf9eed.1/.2: a test of some OTHER module closes nothing, neither through `--test` nor through a claim that mentions a test; a claim that a test is missing is admitted only by a test whose name carries the anchored file's stem."""
    world.answer(
        [
            {
                "severity": "high",
                "file": "f.py",
                "line": 2,
                "claim": "no test covers this bump",
                "class": "other",
            }
        ]
    )
    sha = world.commit()
    world.run_child(sha)
    fid = "%s.1" % sha[:8]
    other = world.commit("tests/test_other.py", body="def test_o():\n    assert True\n")
    with pytest.raises(ValueError, match="does not touch"):
        R.mark(world.repo, BRANCH, fid, "fixed", [other], "deadbeef")
    with pytest.raises(ValueError, match="does not touch"):
        R.mark(
            world.repo, BRANCH, fid, "fixed", [other, "--test", "tests/test_other.py"], "deadbeef"
        )


def test_related_test_reads_a_gate_stem_without_its_check_prefix():
    gate = ".ci/scripts/quality/check_plan_folders.py"
    assert R.related_test(".ci/rediacc_ci/tests/gates/test_gate_plan_folders.py", gate)
    assert R.related_test("tests/test_plan_folders.py", gate)
    assert R.related_test("tests/test_check_plan_folders.py", gate)
    assert not R.related_test("tests/test_gate_plan_other.py", gate)


def test_mark_fixed_admits_a_gate_test_without_the_check_prefix(world):
    """A fix touching `test_gate_<stem>.py` closes a finding anchored at `check_<stem>.py`, with `--test path` and with `--test path::name`; a commit touching an unrelated test is still refused."""
    world.answer(
        [
            {
                "severity": "high",
                "file": "check_plan_folders.py",
                "line": 2,
                "claim": "the sweep abort is unhandled",
                "class": "other",
            }
        ]
    )
    sha = world.commit("check_plan_folders.py")
    world.run_child(sha)
    fid = "%s.1" % sha[:8]
    other = world.commit("tests/test_gate_other.py", body="def test_o():\n    assert True\n")
    with pytest.raises(ValueError, match="does not touch"):
        R.mark(
            world.repo,
            BRANCH,
            fid,
            "fixed",
            [other, "--test", "tests/test_gate_other.py"],
            "deadbeef",
        )
    fix = world.commit("tests/test_gate_plan_folders.py", body="def test_p():\n    assert True\n")
    R.mark(
        world.repo,
        BRANCH,
        fid,
        "fixed",
        [fix, "--test", "tests/test_gate_plan_folders.py :: test_p"],
        "deadbeef",
    )
    review = R.parse(world.review_file(sha).read_text())
    assert review.findings[0].resolution.startswith("fixed %s | deadbeef " % fix)


def test_mark_fixed_admits_the_unspaced_path_name_test_form(world):
    """bc8c2dab.3: `--test path::name` with no padding names the same file as the spaced form. CONTROL: an unrelated test file in the same unspaced form is still refused."""
    world.answer(
        [
            {
                "severity": "high",
                "file": "check_plan_folders.py",
                "line": 2,
                "claim": "the sweep abort is unhandled",
                "class": "other",
            }
        ]
    )
    sha = world.commit("check_plan_folders.py")
    world.run_child(sha)
    fid = "%s.1" % sha[:8]
    other = world.commit("tests/test_gate_other.py", body="def test_o():\n    assert True\n")
    with pytest.raises(ValueError, match="does not touch"):
        R.mark(
            world.repo,
            BRANCH,
            fid,
            "fixed",
            [other, "--test", "tests/test_gate_other.py::test_o"],
            "deadbeef",
        )
    fix = world.commit("tests/test_gate_plan_folders.py", body="def test_p():\n    assert True\n")
    R.mark(
        world.repo,
        BRANCH,
        fid,
        "fixed",
        [fix, "--test", "tests/test_gate_plan_folders.py::test_p"],
        "deadbeef",
    )
    review = R.parse(world.review_file(sha).read_text())
    assert review.findings[0].resolution.startswith("fixed %s | deadbeef " % fix)


def test_related_test_applies_the_four_character_minimum_to_a_gate_stem():
    """bc8c2dab.2: the documented rule. CONTROL: a longer gate stem is closed."""
    assert not R.related_test("tests/test_gate_io.py", ".ci/scripts/quality/check_io.py")
    assert R.related_test("tests/test_gate_iolib.py", ".ci/scripts/quality/check_iolib.py")


def test_a_claim_that_merely_mentions_a_test_is_not_a_missing_test_claim():
    assert R.TEST_CLAIM_RE.search("no test covers this bump")
    assert R.TEST_CLAIM_RE.search("the new path is untested")
    assert R.TEST_CLAIM_RE.search("lacks coverage for the empty list")
    assert not R.TEST_CLAIM_RE.search(
        "the guard returns the wrong value when the test fixture is stale"
    )
    assert not R.TEST_CLAIM_RE.search("calls load() twice, which the existing test hides")

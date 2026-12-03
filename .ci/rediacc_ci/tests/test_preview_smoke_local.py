"""preview_smoke_local (agent/plans/PLAN-preprod-simulation.md M1): the receipt exists only after every step exits 0 on the PR's own head, and the merge guard's reader admits it."""

from __future__ import annotations

import importlib.util
import json
import pathlib
import subprocess
import sys
from dataclasses import dataclass

import pytest

from rediacc_ci import paths
from rediacc_ci.ops import preview_smoke_local as psl

REPO = pathlib.Path(__file__).resolve().parents[3]
_ENV = {
    "GIT_AUTHOR_NAME": "F",
    "GIT_AUTHOR_EMAIL": "f@example.invalid",
    "GIT_COMMITTER_NAME": "F",
    "GIT_COMMITTER_EMAIL": "f@example.invalid",
    "GIT_CONFIG_GLOBAL": "/dev/null",
    "GIT_CONFIG_SYSTEM": "/dev/null",
}


def _reader():
    """`wl_previewsmoke`, the merge guard's reader, loaded by file with the Stop hook directory on the path for its imports."""
    stop = paths.on_sys_path(REPO / ".claude" / "hooks" / "stop")
    try:
        spec = importlib.util.spec_from_file_location(
            "wl_previewsmoke_under_test", REPO / ".claude" / "hooks" / "stop" / "wl_previewsmoke.py"
        )
        assert spec is not None
        assert spec.loader is not None
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
    finally:
        sys.path.remove(stop)
    return module


@dataclass
class Done:
    returncode: int = 0
    stdout: str = ""
    stderr: str = ""


@pytest.fixture
def checkout(tmp_path):
    def git(*args):
        proc = subprocess.run(
            ["git", "-C", str(tmp_path), *args],
            capture_output=True,
            text=True,
            check=True,
            env=_ENV,
        )
        return proc.stdout.strip()

    git("init", "-q")
    (tmp_path / "a.txt").write_text("a\n", encoding="utf-8")
    git("add", "--", "a.txt")
    git("commit", "-q", "-m", "seed")
    return tmp_path, git("rev-parse", "HEAD")


def fake(head, *, fail=None, state="OPEN", local=None):
    """A runner: gh answers the PR, the name step answers `pv-a-b-c`, git is real, every other step exits 0 unless named in `fail`."""
    calls = []

    def run(argv, env=None, cwd=None, capture=False):
        del env, cwd, capture
        calls.append(list(argv))
        if argv[0] == "gh":
            return Done(
                stdout=json.dumps({"number": 42, "headRefOid": head, "state": state}),
            )
        if argv[0] == "git":
            if argv[3:5] == ["rev-parse", "HEAD"] and local:
                return Done(stdout=local)
            proc = subprocess.run(argv, capture_output=True, text=True, check=False, env=_ENV)
            return Done(proc.returncode, proc.stdout, proc.stderr)
        if "preview_name" in " ".join(argv):
            return Done(stdout="pv-a-b-c\n")
        if fail and fail in " ".join(argv):
            return Done(1)
        if "seed_smoke" in " ".join(argv):
            return Done(stdout="::add-mask::t\nSMOKE_TEST_TOKEN=tok123\nSeed complete.\n")
        return Done()

    return run, calls


def receipt(root, head):
    return pathlib.Path(root) / psl.RECEIPT_DIR / ("%s.json" % head)


def test_every_step_green_writes_the_receipt_the_guard_reads(checkout):
    root, head = checkout
    run, calls = fake(head)
    assert psl.main([], run=run, root=root) == 0
    doc = json.loads(receipt(root, head).read_text(encoding="utf-8"))
    assert doc["head_sha"] == head
    assert doc["tree"]
    wl_previewsmoke = _reader()
    assert wl_previewsmoke.receipt_ok(root, head)
    assert not wl_previewsmoke.receipt_ok(root, "0" * 40)
    labels = [" ".join(c) for c in calls]
    order = [
        "deploy_www",
        "preview_keys",
        "seed_smoke",
        "wait_for_preview_worker",
        "smoke-test-preview",
    ]
    positions = [next(i for i, c in enumerate(labels) if k in c) for k in order]
    assert positions == sorted(positions)


@pytest.mark.parametrize(
    "failing",
    ["deploy_www", "preview_keys", "seed_smoke", "wait_for_preview_worker", "smoke-test-preview"],
)
def test_a_failed_step_writes_no_receipt_and_stops_there(checkout, failing):
    root, head = checkout
    run, calls = fake(head, fail=failing)
    assert psl.main([], run=run, root=root) == 1
    assert not receipt(root, head).exists()
    ran = [" ".join(c) for c in calls]
    order = [
        "deploy_www",
        "preview_keys",
        "seed_smoke",
        "wait_for_preview_worker",
        "smoke-test-preview",
    ]
    later = order[order.index(failing) + 1 :]
    assert not [c for c in ran if any(k in c for k in later)]


def test_the_smoke_step_carries_the_seeded_token(checkout):
    root, head = checkout
    seen: dict[str, str] = {}

    base, _ = fake(head)

    def run(argv, env=None, cwd=None, capture=False):
        if "smoke-test-preview" in " ".join(argv):
            seen.update(env or {})
        return base(argv, env=env, cwd=cwd, capture=capture)

    assert psl.main([], run=run, root=root) == 0
    assert seen["SMOKE_TEST_TOKEN"] == "tok123"
    assert seen["PREVIEW_URL"] == "https://pv-a-b-c.rediacc.workers.dev"


def test_a_checkout_not_on_the_pr_head_is_refused(checkout):
    root, head = checkout
    run, _ = fake("f" * 40)
    assert psl.main([], run=run, root=root) == 2
    assert not receipt(root, head).exists()
    assert not receipt(root, "f" * 40).exists()


@pytest.mark.parametrize("dirt", ["modified", "untracked"])
def test_a_checkout_with_uncommitted_changes_is_refused(checkout, capsys, dirt):
    """The HEAD sha matching is not enough: the smoke would run the edits under the clean head's receipt (1f784bda.2)."""
    root, head = checkout
    if dirt == "modified":
        (root / "a.txt").write_text("edited\n", encoding="utf-8")
    else:
        (root / "new.txt").write_text("new\n", encoding="utf-8")
    run, calls = fake(head)
    assert psl.main([], run=run, root=root) == 2
    assert not receipt(root, head).exists()
    assert "uncommitted changes" in capsys.readouterr().err
    assert not [c for c in calls if "deploy_www" in " ".join(c)]


def test_a_repeat_run_and_ignored_files_do_not_count_as_dirt(checkout):
    """10a22bd9.1: the receipt directory and other ignored paths are not uncommitted changes, so a second run passes."""
    root, head = checkout
    (root / ".gitignore").write_text(".ci/cache/\nscratch.log\n", encoding="utf-8")
    subprocess.run(["git", "-C", str(root), "add", "--", ".gitignore"], check=True, env=_ENV)
    subprocess.run(["git", "-C", str(root), "commit", "-q", "-m", "ignore"], check=True, env=_ENV)
    head = subprocess.run(
        ["git", "-C", str(root), "rev-parse", "HEAD"],
        capture_output=True,
        text=True,
        check=True,
        env=_ENV,
    ).stdout.strip()
    (root / "scratch.log").write_text("noise\n", encoding="utf-8")
    for _ in range(2):
        run, _calls = fake(head)
        assert psl.main([], run=run, root=root) == 0
    assert receipt(root, head).exists()


def test_a_closed_pr_is_refused(checkout):
    root, head = checkout
    run, _ = fake(head, state="MERGED")
    assert psl.main([], run=run, root=root) == 2
    assert not receipt(root, head).exists()


def test_pr_head_retries_a_transient_gh_failure_and_not_a_4xx(monkeypatch):
    naps: list[float] = []
    monkeypatch.setattr(psl.gh_retry.time, "sleep", naps.append)
    answers = [
        Done(1, "", "HTTP 502: Bad Gateway"),
        Done(0, json.dumps({"number": 7, "headRefOid": "a" * 40, "state": "OPEN"}), ""),
    ]

    def flaky(argv, env=None, cwd=None, capture=False):
        del argv, env, cwd, capture
        return answers.pop(0)

    assert psl.pr_head("7", flaky) == (7, "a" * 40)
    assert not answers
    assert len(naps) == 1

    calls: list[int] = []

    def gone(argv, env=None, cwd=None, capture=False):
        del argv, env, cwd, capture
        calls.append(1)
        return Done(1, "", "HTTP 404: Not Found")

    with pytest.raises(RuntimeError):
        psl.pr_head("7", gone)
    assert len(calls) == 1

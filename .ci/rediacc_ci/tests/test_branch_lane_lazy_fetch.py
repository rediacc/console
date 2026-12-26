"""quality-branch clones without blobs, where git asks the remote for any object it lacks. A question about a commit that is not on the branch must be answered from the clone: one fetch per sha held two of that lane's gates past its limit (run 51546866952, 2026-12-24)."""

import importlib.util
import subprocess
import sys

import pytest

from rediacc_ci import paths
from rediacc_ci.quality import review_resolutions

ABSENT = "f" * 40


def _git(root, *args):
    return subprocess.run(
        ["git", "-C", str(root), "-c", "user.name=t", "-c", "user.email=t@t", *args],
        capture_output=True,
        text=True,
        check=True,
    ).stdout.strip()


def _live_proof(monkeypatch):
    path = paths.repo_root() / ".ci/scripts/quality/check_plan_live_proof.py"
    paths.on_sys_path(path.parent)
    spec = importlib.util.spec_from_file_location("live_proof_lazy", path)
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    monkeypatch.setitem(sys.modules, spec.name, module)
    spec.loader.exec_module(module)
    return module


@pytest.fixture
def partial(tmp_path, monkeypatch):
    """(clone, fetches): a blob:none clone of one commit, and a reader of the fetches git has started since."""
    origin = tmp_path / "origin"
    origin.mkdir()
    _git(origin, "init", "-q", "-b", "main")
    (origin / "a.txt").write_text("a\n", encoding="utf-8")
    _git(origin, "add", "-A")
    _git(origin, "commit", "-q", "-m", "one")
    _git(origin, "config", "uploadpack.allowFilter", "true")
    clone = tmp_path / "clone"
    subprocess.run(
        ["git", "clone", "-q", "--filter=blob:none", origin.as_uri(), str(clone)], check=True
    )
    trace = tmp_path / "trace"
    monkeypatch.setenv("GIT_TRACE2_EVENT", str(trace))

    def fetches():
        text = trace.read_text(encoding="utf-8") if trace.exists() else ""
        return sum('"event":"start"' in line and '"fetch"' in line for line in text.splitlines())

    return clone, fetches


def test_control_git_fetches_an_absent_commit_by_default(partial):
    clone, fetches = partial
    subprocess.run(["git", "-C", str(clone), "log", "-1", ABSENT], capture_output=True, check=False)
    assert fetches() > 0


def test_the_review_gate_reads_an_absent_subject_without_a_fetch(partial):
    clone, fetches = partial
    history = review_resolutions.branch_history(clone, "origin/main")
    assert history is not None
    assert history.subject_of is not None
    assert history.subject_of(ABSENT) is None
    assert history.subject_of(_git(clone, "rev-parse", "HEAD")) == "one"
    assert fetches() == 0


def test_the_live_proof_gate_asks_ancestry_without_a_fetch(partial, monkeypatch):
    clone, fetches = partial
    assert (
        _live_proof(monkeypatch)._git(clone, "merge-base", "--is-ancestor", ABSENT, "HEAD") is None
    )
    assert fetches() == 0

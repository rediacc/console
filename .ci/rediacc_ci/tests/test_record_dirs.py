"""rediacc_ci.record_dirs and its TS twin scripts/lib/record-dirs.ts: the record directories an untracked sweep over source skips.

The fixtures are real repositories in a tmpdir with ambient git configuration off, as in test_gitx.py. Each pruning test carries its control: the same listing without the exclusion still sees the planted file, so a green here means the exclusion did the work.
"""

import json
import pathlib
import re
import subprocess

import pytest

from rediacc_ci import gitx, paths, record_dirs

ISOLATED = {
    "GIT_CONFIG_GLOBAL": "/dev/null",
    "GIT_CONFIG_SYSTEM": "/dev/null",
    "GIT_AUTHOR_NAME": "fixture",
    "GIT_AUTHOR_EMAIL": "fixture@example.invalid",
    "GIT_COMMITTER_NAME": "fixture",
    "GIT_COMMITTER_EMAIL": "fixture@example.invalid",
}


def _git(root: pathlib.Path, *args: str) -> str:
    return subprocess.run(
        ["git", *args], cwd=root, check=True, capture_output=True, text=True
    ).stdout


@pytest.fixture
def repo(tmp_path, monkeypatch):
    """A repository with one tracked script at the root, one tracked file under agent/ and one nested `agent` directory."""
    for key, value in ISOLATED.items():
        monkeypatch.setenv(key, value)
    root = tmp_path / "fixture"
    (root / "agent" / "s1").mkdir(parents=True)
    (root / "pkg" / "agent").mkdir(parents=True)
    (root / "run.sh").write_text("true\n")
    (root / "agent" / "tracked.sh").write_text("true\n")
    _git(root, "init", "-q", "-b", "main", ".")
    _git(root, "add", "run.sh", "agent/tracked.sh")
    _git(root, "commit", "-q", "-m", "first")
    (root / "agent" / "s1" / "scratch.sh").write_text("true\n")
    (root / "pkg" / "agent" / "nested.sh").write_text("true\n")
    return root


def test_untracked_exclude_prunes_agent_and_keeps_tracked_and_nested(repo):
    listed = gitx.ls_files(
        "*.sh", root=repo, untracked=True, untracked_excludes=record_dirs.UNTRACKED_EXCLUDES
    )
    assert "agent/s1/scratch.sh" not in listed
    assert "agent/tracked.sh" in listed, "--exclude touches the untracked half only"
    assert "pkg/agent/nested.sh" in listed, "the pattern is anchored to the root"
    # CONTROL: without the exclusion the untracked file under agent/ is listed.
    assert "agent/s1/scratch.sh" in gitx.ls_files("*.sh", root=repo, untracked=True)


def test_exclude_args_is_the_same_exclusion_for_a_raw_argv(repo):
    raw = _git(
        repo, "ls-files", "--others", "--exclude-standard", *record_dirs.exclude_args(), "*.sh"
    ).split()
    assert raw == ["pkg/agent/nested.sh"]
    # CONTROL
    assert (
        "agent/s1/scratch.sh"
        in _git(repo, "ls-files", "--others", "--exclude-standard", "*.sh").split()
    )


def test_under_filters_tracked_files_too(repo):
    listed = [p for p in _git(repo, "ls-files", "--", "*.sh").split() if not record_dirs.under(p)]
    assert listed == ["run.sh"]
    # CONTROL
    assert "agent/tracked.sh" in _git(repo, "ls-files", "--", "*.sh").split()


def test_under():
    assert record_dirs.under("agent/plans/x.md")
    assert not record_dirs.under("pkg/agent/x.sh")
    assert not record_dirs.under("agentx/y")


def test_record_files_come_from_the_policy_and_skip_the_record_directories(tmp_path):
    policy = tmp_path / ".ci" / "policy" / "record-paths.json"
    policy.parent.mkdir(parents=True)
    policy.write_text(
        json.dumps(
            {
                "records": [
                    {"glob": "agent/INDEX.md"},
                    {"glob": "agent/x/*.md"},
                    {"glob": "cfg/one.json"},
                ]
            }
        )
    )
    assert record_dirs.record_files(tmp_path) == frozenset({"cfg/one.json"})
    assert record_dirs.record_file_paths(tmp_path) == frozenset(
        {str(tmp_path / "cfg" / "one.json")}
    )
    # A missing policy narrows nothing rather than failing.
    assert record_dirs.record_files(tmp_path / "absent") == frozenset()


def test_record_files_on_the_real_tree_name_only_single_files():
    real = record_dirs.record_files(paths.repo_root())
    assert real, "the real record set holds single-file records outside agent/"
    assert all("*" not in g and not record_dirs.under(g) for g in real)


def test_the_ts_twin_holds_the_same_directories():
    text = (paths.repo_root() / "scripts" / "lib" / "record-dirs.ts").read_text(encoding="utf-8")
    m = re.search(r"export const TOP_LEVEL: readonly string\[\] = \[([^\]]*)\];", text)
    assert m is not None, "record-dirs.ts no longer declares TOP_LEVEL in the shape this test reads"
    ts = tuple(re.findall(r"'([^']*)'", m.group(1)))
    assert ts == record_dirs.TOP_LEVEL
    assert "`/${name}/`" in text, "the TS exclude pattern is spelled as the Python one"
    assert "TOP_LEVEL.includes(rel.split('/', 1)[0])" in text, (
        "underRecordDir judges the first segment, as under() does"
    )

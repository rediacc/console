"""`_git_snapshot` reads the committed hook even where `.gitattributes` says `* export-ignore` (worklist #84ffdddb).

The repository's `.gitattributes` sets `* export-ignore` so GitHub's auto-generated source archives hold only LICENSE. `git archive` honours that, so it exits 0 with a tarball that holds no hook file, and the committed-hook fallback answered None for every crash. The reader now takes the tree through a scratch index and `checkout-index`, which ignores the attribute.
"""

from __future__ import annotations

import os
import subprocess

import wl_lkg as LKG


def _git(root, *args):
    env = dict(os.environ, GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_SYSTEM=os.devnull)
    subprocess.run(
        ["git", "-C", str(root), "-c", "user.name=t", "-c", "user.email=t@t", *args],
        check=True,
        capture_output=True,
        env=env,
    )


def _repo_with_export_ignore(tmp_path):
    repo = tmp_path / "repo"
    stop = repo / ".claude" / "hooks" / "stop"
    pkg = repo / ".claude" / "rediacc_hooks"
    stop.mkdir(parents=True)
    pkg.mkdir(parents=True)
    (stop / "worklist.py").write_text("print('committed')\n", encoding="utf-8")
    (pkg / "mod.py").write_text("X = 1\n", encoding="utf-8")
    (repo / ".gitattributes").write_text(
        "* export-ignore\nLICENSE -export-ignore\n", encoding="utf-8"
    )
    (repo / "LICENSE").write_text("l\n", encoding="utf-8")
    _git(repo, "init", "-q")
    _git(repo, "add", "-A")
    _git(repo, "commit", "-q", "-m", "c")
    return repo


def test_the_committed_hook_is_extracted_under_export_ignore(monkeypatch, tmp_path):
    repo = _repo_with_export_ignore(tmp_path)
    monkeypatch.setattr(LKG, "lkg_root", lambda: tmp_path / "lkg")
    got = LKG._git_snapshot(repo / ".claude" / "hooks" / "stop")
    assert got is not None, "an export-ignore repository yielded no committed hook"
    assert (got / "worklist.py").read_text(encoding="utf-8") == "print('committed')\n"
    assert (got.parents[2] / ".claude" / "rediacc_hooks" / "mod.py").is_file()


def test_the_checkout_index_and_files_are_untouched(monkeypatch, tmp_path):
    """CONTROL: the extraction uses a scratch index, so the repository's own index is the same afterwards."""
    repo = _repo_with_export_ignore(tmp_path)
    before = (repo / ".git" / "index").read_bytes()
    monkeypatch.setattr(LKG, "lkg_root", lambda: tmp_path / "lkg")
    LKG._git_snapshot(repo / ".claude" / "hooks" / "stop")
    assert (repo / ".git" / "index").read_bytes() == before

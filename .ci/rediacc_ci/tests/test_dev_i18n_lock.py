"""`i18n_lock.lock`: one surface's manifest is committed in its own repository, the gitlink in the console, under the land lock, and both read clean afterwards (fake git, no repositories)."""

from __future__ import annotations

import pathlib
import types

from rediacc_ci.dev import i18n_lock as il


class FakeGit:
    """Records every call; `dirty` holds the (cwd, path) pairs `status --porcelain` reports until a commit covering them runs."""

    def __init__(self, root, dirty):
        self.root = pathlib.Path(root)
        self.dirty = set(dirty)
        self.calls = []
        self.fail_commit = False

    def __call__(self, cwd, *args):
        cwd = pathlib.Path(cwd)
        self.calls.append((cwd, args))
        out = ""
        rc = 0
        if args[0] == "status":
            out = "\n".join(
                " M " + p for (c, p) in sorted(self.dirty) if c == cwd and p == args[-1]
            )
        elif args[0] == "log":
            out = "29d3123a\n"
        elif args[0] == "commit":
            if self.fail_commit:
                rc = 1
            else:
                self.dirty = {
                    (c, p)
                    for (c, p) in self.dirty
                    if not (c == cwd and p in args[args.index("--") + 1 :])
                }
        return types.SimpleNamespace(returncode=rc, stdout=out, stderr="boom" if rc else "")


def _taker(log):
    def take(_root, _label, _wait):
        log.append("take")
        return types.SimpleNamespace(unlink=lambda **_kw: log.append("release")), ""

    return take


def _generate(log, rc=0):
    def gen(_root, surface):
        log.append("generate " + surface)
        return types.SimpleNamespace(returncode=rc, stdout="", stderr="no source")

    return gen


def test_an_account_surface_commits_the_manifest_then_the_gitlink_and_ends_clean(tmp_path):
    root = tmp_path / "console"
    inner = "web/src/i18n/locales/.translation-hashes.json"
    git = FakeGit(root, {(root / "private/account", inner)})
    order = []
    rc, message = il.lock(
        "account-web", root, git=git, generate=_generate(order), take=_taker(order)
    )
    assert rc == 0, message
    commits = [(c, a) for c, a in git.calls if a[0] == "commit"]
    assert [c for c, _ in commits] == [root / "private/account", root]
    assert commits[0][1][-1] == inner
    assert commits[1][1][-1] == "private/account"
    assert order == ["take", "generate account-web", "release"]
    assert git.dirty == set()
    # the trailers ride the message, with the task read from HEAD
    assert not any(a[0] == "push" for _, a in git.calls)


def test_a_console_surface_commits_once_and_a_current_manifest_commits_nothing(tmp_path):
    root = tmp_path / "console"
    rel = il.SURFACES["www"][1]
    git = FakeGit(root, {(root, rel)})
    rc, _ = il.lock("www", root, git=git, generate=_generate([]), take=_taker([]))
    assert rc == 0
    assert len([1 for _, a in git.calls if a[0] == "commit"]) == 1
    clean = FakeGit(root, set())
    rc, message = il.lock("www", root, git=clean, generate=_generate([]), take=_taker([]))
    assert rc == 0
    assert "already current" in message
    assert not [1 for _, a in clean.calls if a[0] == "commit"]


def test_a_failed_generator_or_commit_is_red_and_still_releases_the_lock(tmp_path):
    root = tmp_path / "console"
    order = []
    git = FakeGit(root, {(root, il.SURFACES["cli"][1])})
    rc, message = il.lock("cli", root, git=git, generate=_generate(order, rc=1), take=_taker(order))
    assert rc == 1
    assert "generator failed" in message
    assert order[-1] == "release"
    git.fail_commit = True
    rc, message = il.lock("cli", root, git=git, generate=_generate([]), take=_taker([]))
    assert rc == 1
    assert "git commit failed" in message


def test_an_unknown_surface_is_a_usage_error_and_a_held_lock_is_refused(tmp_path):
    assert il.lock("nope", tmp_path)[0] == 2
    rc, message = il.lock(
        "www",
        tmp_path,
        git=FakeGit(tmp_path, set()),
        generate=_generate([]),
        take=lambda *_a: (None, "held"),
    )
    assert (rc, message) == (1, "held")

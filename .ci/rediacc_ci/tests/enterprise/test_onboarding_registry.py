"""A live onboarding run never writes the tracked cloud registry of the tree it runs from (#334e33f9).

On 2026-12-10 an acme reapply from the proof tree renewed three `created_at` stamps in that tree's `.ci/config/cloud-inventory.json`, and the proof cycle's freeze step refused the dirty tree. The registry a run writes is the main checkout's, found through the git common dir. The trees here are real git repositories under tmp_path; no Cloudflare call is made.
"""

from __future__ import annotations

import subprocess

import pytest

from rediacc_ci.enterprise import onboarding
from rediacc_ci.tests import test_enterprise_add as base

REL = onboarding.cf_inventory.INVENTORY_REL


def _git(*argv: str) -> None:
    subprocess.run(["git", *argv], check=True, capture_output=True, text=True)


@pytest.fixture
def trees(tmp_path):
    """`(main checkout, linked worktree)`, the second the shape of the proof tree and of a lease."""
    main = tmp_path / "main"
    main.mkdir()
    _git("-C", str(main), "init", "-q")
    _git(
        "-C",
        str(main),
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@t",
        "commit",
        "-q",
        "--allow-empty",
        "-m",
        "root",
    )
    linked = tmp_path / "linked"
    _git("-C", str(main), "worktree", "add", "-q", "--detach", str(linked))
    return main, linked


def test_a_linked_tree_writes_the_main_checkout_registry(trees):
    main, linked = trees
    assert onboarding.inventory_registry(linked) == main / REL
    assert onboarding.inventory_registry(main) == main / REL


def test_a_tree_outside_git_keeps_its_own_registry(tmp_path):
    assert onboarding.inventory_registry(tmp_path) == tmp_path / REL


def test_every_claim_of_a_run_from_a_linked_tree_names_the_main_registry(monkeypatch, trees):
    """Control: before the fix the d1, buckets and deploy claims passed no path, so the registry defaulted to the running tree's own file; each recorded path must be the main checkout's."""
    main, linked = trees
    seen: list[tuple[str, object]] = []

    def spy(kind, name, claim, **kw):
        del name, claim
        seen.append((kind, kw.get("path")))
        if kind == "container":
            raise onboarding.cf_inventory.InventoryError("planted stop")

    monkeypatch.setattr(onboarding.cf_inventory, "claim_for", spy)
    monkeypatch.setattr(
        onboarding.control_db,
        "ensure_database",
        lambda *_a, **_k: ("11111111-2222-4333-8444-555555555555", True),
    )
    base._tree(linked)
    ctx = base._ctx(
        base.World(bench=True), {"d1": "11111111-2222-4333-8444-555555555555"}, bench=True
    )
    actions = onboarding.live_actions(
        runner=lambda *_a, **_k: base.Proc(0),
        out_root=linked,
        root=linked,
        ensure_dns=lambda _c: "ok",
        cf_rows=lambda _path: [],
    )
    actions["d1"](ctx)
    actions["buckets"](ctx)
    with pytest.raises(onboarding.OnboardingError, match="container cannot be registered"):
        actions["deploy"](ctx)
    assert {k for k, _p in seen} == {"d1", "bucket", "queue", "script", "container"}
    assert {p for _k, p in seen} == {main / REL}


def test_a_git_that_will_not_run_raises_instead_of_falling_back(monkeypatch, trees):
    _main, linked = trees

    def boom(*_a, **_k):
        raise OSError("no git")

    monkeypatch.setattr(onboarding.subprocess, "run", boom)
    with pytest.raises(onboarding.OnboardingError, match="git did not run"):
        onboarding.inventory_registry(linked)
    monkeypatch.setattr(
        onboarding.subprocess,
        "run",
        lambda *_a, **_k: (_ for _ in ()).throw(subprocess.TimeoutExpired("git", 30)),
    )
    with pytest.raises(onboarding.OnboardingError, match="TimeoutExpired"):
        onboarding.inventory_registry(linked)


def test_a_git_refusal_raises_instead_of_falling_back(monkeypatch, trees):
    _main, linked = trees
    monkeypatch.setattr(
        onboarding.subprocess,
        "run",
        lambda *_a, **_k: subprocess.CompletedProcess(
            [], 128, "", "fatal: detected dubious ownership"
        ),
    )
    with pytest.raises(onboarding.OnboardingError, match="dubious ownership"):
        onboarding.inventory_registry(linked)


def test_a_common_dir_that_is_not_dot_git_raises(monkeypatch, trees):
    _main, linked = trees
    monkeypatch.setattr(
        onboarding.subprocess,
        "run",
        lambda *_a, **_k: subprocess.CompletedProcess([], 0, "/x/.git/modules/sub\n", ""),
    )
    with pytest.raises(onboarding.OnboardingError, match=r"not a `\.git`"):
        onboarding.inventory_registry(linked)


def test_the_git_call_runs_in_the_c_locale_so_the_not_a_repo_text_is_english(monkeypatch, tmp_path):
    """The fallback matches git's English stderr; the call pins LC_ALL=C so a localized git cannot flip a plain non-git ROOT into a raise."""
    seen: dict = {}

    def fake(*_a, **kw):
        seen.update(kw)
        return subprocess.CompletedProcess([], 128, "", "fatal: not a git repository")

    monkeypatch.setattr(onboarding.subprocess, "run", fake)
    assert onboarding.inventory_registry(tmp_path) == tmp_path / REL
    assert (seen.get("env") or {}).get("LC_ALL") == "C"

"""`rediacc_ci.quality.npmrc` against the shell pipeline it replaces.

WHY A DIFFERENTIAL AND NOT A TABLE OF EXPECTED STRINGS. The interesting half of this gate is a four-stage shell pipeline -- `grep -E | tail -n1 | sed -E | tr -d` -- whose behaviour on the awkward inputs (a trailing comment, inner whitespace, a key that appears twice, an empty value) is decided by POSIX character classes and by sed's substitution order rather than by anything a
reader could infer. A table of expected strings would be a table of what the PORT does, asserted against itself. Running the real pipeline under bash and comparing is the only form of this test that can fail for the right reason.

The bash fragments below are lifted from `.ci/scripts/quality/check-npmrc.sh` lines 44-69 with the variables substituted, and nothing else changed. They are NOT the whole gate: the whole gate is what the committed shadow ledger the ledger (deleted in commit:936280cd35) compares over five distinct trees. This file covers the seams that ledger cannot isolate.
"""

import pathlib
import shutil

import pytest

from rediacc_ci import gitx, paths
from rediacc_ci.quality import npmrc
from rediacc_ci.tests import differential as diff

# Every awkward shape the value pipeline has to survive. The comment on each line is the property it is there for; a case with no property is a case that will be deleted the first time someone tidies this file.
VALUE_CASES = [
    ("ignore-scripts=true\n", "ignore-scripts"),  # the ordinary one
    ("ignore-scripts = true \n", "ignore-scripts"),  # spaces around the =
    ("  ignore-scripts=true\n", "ignore-scripts"),  # leading indent
    ("ignore-scripts=true # hardening\n", "ignore-scripts"),  # trailing comment
    ("ignore-scripts=true#hardening\n", "ignore-scripts"),  # comment with no space
    ("ignore-scripts=\n", "ignore-scripts"),  # present but EMPTY
    ("ignore-scripts=#x\n", "ignore-scripts"),  # reduces to empty
    ("ignore-scripts=true false\n", "ignore-scripts"),  # inner whitespace is DELETED
    ("ignore-scripts=false\nignore-scripts=true\n", "ignore-scripts"),  # last one wins
    ("Ignore-Scripts=true\n", "ignore-scripts"),  # case SENSITIVE: no match
    ("registry=x\n", "ignore-scripts"),  # no matching line at all
    ("allow-git=none\n", "allow-git"),  # a key containing a hyphen
]


@pytest.mark.parametrize(("content", "key"), VALUE_CASES)
def test_value_pipeline_matches_bash(tmp_path: pathlib.Path, content: str, key: str) -> None:
    target = tmp_path / ".npmrc"
    target.write_text(content, encoding="utf-8")
    script = (
        'grep -E "^[[:space:]]*%s[[:space:]]*=" .npmrc | '
        "tail -n1 | "
        'sed -E "s/^[[:space:]]*%s[[:space:]]*=[[:space:]]*//; s/[[:space:]]*#.*//" | '
        "tr -d '[:space:]' || true"
    ) % (key, key)
    code, out, err = diff.bash_streams(script, cwd=str(tmp_path))
    assert code == 0, err
    # `$( )` strips trailing newlines; the shell fragment above is what the twin puts inside one, so the comparison is against the stripped form.
    assert npmrc.setting_value(content, key) == out.rstrip("\n")


FORBIDDEN_CASES = [
    "force=true\n",
    "legacy-peer-deps=true\n",
    "  force = 1\n",
    "Legacy-Peer-Deps=true\n",  # -i
    "FORCE=true\n",
    "force-cache=true\n",  # must NOT match: a longer key
    "#force=true\n",  # must NOT match: commented
    "myforce=true\n",  # must NOT match: not at line start
    "force\n",  # must NOT match: no `=`
    "ignore-scripts=true\nforce=true\nallow-git=none\n",  # line numbering
]


@pytest.mark.parametrize("content", FORBIDDEN_CASES)
def test_forbidden_scan_matches_bash(tmp_path: pathlib.Path, content: str) -> None:
    """`grep -niE`, numbers and all. BOTH directions live in this table."""
    target = tmp_path / ".npmrc"
    target.write_text(content, encoding="utf-8")
    script = 'grep -niE "^[[:space:]]*(legacy-peer-deps|force)[[:space:]]*=" .npmrc || true'
    code, out, _err = diff.bash_streams(script, cwd=str(tmp_path))
    assert code == 0
    expected = "".join("%d:%s\n" % pair for pair in npmrc.forbidden_matches(content))
    assert expected == out


def test_the_forbidden_table_exercises_both_directions() -> None:
    """ANTI-VACUITY on the table above.

    A parametrized suite where every case matches would pass a scan that flags everything, and a suite where none matches would pass a scan that flags nothing. Both directions must be present, and that is asserted rather than eyeballed because a case is one edit away from being deleted.
    """
    hits = [c for c in FORBIDDEN_CASES if npmrc.forbidden_matches(c)]
    misses = [c for c in FORBIDDEN_CASES if not npmrc.forbidden_matches(c)]
    assert hits, "no case fires: the scan could be dead"
    assert misses, "every case fires: the scan could be flagging everything"


def test_required_keys_are_pinned() -> None:
    """The corpus, pinned. A silently shrinking REQUIRED is a silently weaker gate.

    The twin declared three; `minimum-release-age` left `.npmrc` for `.ci/config/release-age.json`, so it is pinned below as RELOCATED plus the config value instead.
    """
    assert dict(npmrc.REQUIRED) == {
        "ignore-scripts": "true",
        "allow-git": "none",
    }
    assert [key for key, _why in npmrc.RELOCATED_KEYS] == ["minimum-release-age"]
    assert npmrc.RELEASE_AGE_CONFIG == ".ci/config/release-age.json"
    assert (npmrc.RELEASE_AGE_KEY, npmrc.RELEASE_AGE_MINUTES) == (
        "minimum_release_age_minutes",
        1440,
    )


@pytest.fixture(autouse=True)
def _work_tree(tmp_path: pathlib.Path) -> None:
    """Every fixture root is a git work tree, since `main` lists the tree with `git ls-files` and refuses one it cannot list."""
    assert gitx.git(["init", "-q"], root=tmp_path).ok


def _seed_release_age(
    root: pathlib.Path, body: str = '{"minimum_release_age_minutes": 1440}\n'
) -> None:
    target = root / npmrc.RELEASE_AGE_CONFIG
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(body, encoding="utf-8")


def test_main_refuses_an_absent_npmrc(tmp_path: pathlib.Path, monkeypatch) -> None:
    """The subject missing is a FAILURE, not an abstention."""
    monkeypatch.setenv(paths.ROOT_ENV, str(tmp_path))
    assert npmrc.main([]) == 1


def test_main_passes_a_hardened_npmrc(tmp_path: pathlib.Path, monkeypatch) -> None:
    """Its mirror: the gate must be capable of returning 0, or the line above proves only that it refuses everything."""
    _hardened_root(tmp_path)
    monkeypatch.setenv(paths.ROOT_ENV, str(tmp_path))
    assert npmrc.main([]) == 0


def test_main_refuses_the_relocated_key_back_in_npmrc(tmp_path: pathlib.Path, monkeypatch) -> None:
    """The planted defect the relocation exists for: the key's return to `.npmrc` brings npm 11's warning back and must red."""
    (tmp_path / ".npmrc").write_text(
        "ignore-scripts=true\nallow-git=none\nminimum-release-age=1440\n", encoding="utf-8"
    )
    _seed_release_age(tmp_path)
    _seed_listed_exceptions(tmp_path)
    monkeypatch.setenv(paths.ROOT_ENV, str(tmp_path))
    assert npmrc.main([]) == 1


@pytest.mark.parametrize(
    "body",
    [
        None,
        "{}\n",
        '{"minimum_release_age_minutes": 60}\n',
        '{"minimum_release_age_minutes": true}\n',
        "[1440]\n",
    ],
)
def test_main_refuses_a_missing_or_weakened_window(
    tmp_path: pathlib.Path, monkeypatch, body: str | None
) -> None:
    """The other half: the window removed from, or weakened in, its new home must red."""
    (tmp_path / ".npmrc").write_text("ignore-scripts=true\nallow-git=none\n", encoding="utf-8")
    if body is not None:
        _seed_release_age(tmp_path, body)
    _seed_listed_exceptions(tmp_path)
    monkeypatch.setenv(paths.ROOT_ENV, str(tmp_path))
    assert npmrc.main([]) == 1


def _seed_submodule_project(root: pathlib.Path, rel: str, npmrc_body: str | None) -> None:
    """A fixture submodule `private/sub` (declared in `.gitmodules`) holding one npm project at `rel`."""
    (root / ".gitmodules").write_text(
        '[submodule "sub"]\n\tpath = private/sub\n\turl = x\n', encoding="utf-8"
    )
    project = root / "private" / "sub" / rel
    project.mkdir(parents=True, exist_ok=True)
    (project / "package-lock.json").write_text("{}\n", encoding="utf-8")
    (project / "package.json").write_text("{}\n", encoding="utf-8")
    if npmrc_body is not None:
        (project / ".npmrc").write_text(npmrc_body, encoding="utf-8")


def _hardened_root(root: pathlib.Path, skip: str = "") -> None:
    """A clean root `.npmrc` and release-age config, plus every SCRIPT_EXCEPTIONS directory but `skip` as the real tree carries it."""
    (root / ".npmrc").write_text("ignore-scripts=true\nallow-git=none\n", encoding="utf-8")
    _seed_release_age(root)
    _seed_listed_exceptions(root, skip=skip)


@pytest.mark.parametrize("rel", ["", "web", "e2e", "deep/nested"])
def test_main_refuses_a_submodule_project_without_npmrc(
    tmp_path: pathlib.Path, monkeypatch, rel: str
) -> None:
    """RED FIRST: the defect this check exists for. `private/account` carried three lockfiles and no `.npmrc`, so every install there ran lifecycle scripts while the gate stayed green on the root file alone."""
    _hardened_root(tmp_path)
    _seed_submodule_project(tmp_path, rel, None)
    monkeypatch.setenv(paths.ROOT_ENV, str(tmp_path))
    assert npmrc.main([]) == 1


@pytest.mark.parametrize(
    "body", ["allow-git=none\n", "ignore-scripts=false\nallow-git=none\n", "registry=x\n"]
)
def test_main_refuses_a_weak_submodule_project_npmrc(
    tmp_path: pathlib.Path, monkeypatch, body: str
) -> None:
    _hardened_root(tmp_path)
    _seed_submodule_project(tmp_path, "web", body)
    monkeypatch.setenv(paths.ROOT_ENV, str(tmp_path))
    assert npmrc.main([]) == 1


def test_main_passes_a_hardened_submodule_project(tmp_path: pathlib.Path, monkeypatch) -> None:
    """Its mirror, so the refusals above are not just 'a submodule is present'."""
    _hardened_root(tmp_path)
    _seed_submodule_project(tmp_path, "web", "ignore-scripts=true\nallow-git=none\n")
    monkeypatch.setenv(paths.ROOT_ENV, str(tmp_path))
    assert npmrc.main([]) == 0


def test_private_projects_are_derived_from_lockfiles(tmp_path: pathlib.Path) -> None:
    """The list comes from `.gitmodules` plus a lockfile walk, never from a literal: a manifest without a lockfile and a directory outside any submodule are not projects."""
    _seed_submodule_project(tmp_path, "web", None)
    _seed_submodule_project(tmp_path, "", None)
    (tmp_path / "private" / "sub" / "docs").mkdir()
    (tmp_path / "private" / "sub" / "docs" / "package.json").write_text("{}\n", encoding="utf-8")
    (tmp_path / "private" / "loose").mkdir()
    (tmp_path / "private" / "loose" / "package-lock.json").write_text("{}\n", encoding="utf-8")
    (tmp_path / "private" / "loose" / "package.json").write_text("{}\n", encoding="utf-8")
    assert npmrc.private_project_dirs(tmp_path) == ["private/sub", "private/sub/web"]


def test_the_real_private_projects_are_found_when_checked_out() -> None:
    """ANTI-VACUITY against the real tree: with the account submodule checked out, its three projects must be derived, so a walk that silently found none cannot pass."""
    root = paths.repo_root()
    if not (root / "private" / "account" / "package-lock.json").is_file():
        pytest.skip("private/account is not checked out")
    found = npmrc.private_project_dirs(root)
    assert "private/account" in found
    assert "private/account/web" in found


def test_the_real_ai_lab_project_is_found_and_judged_when_checked_out() -> None:
    """The ai-lab submodule's own npm project is in the derived list, and its `.npmrc` goes through the same findings as account's, so a weakened file there turns the gate red."""
    root = paths.repo_root()
    # ai-lab is kept off every job outside `workflow_submodule_deps.RESTRICTED`, so the claim is an equivalence: the project is derived exactly when the submodule is checked out.
    checked_out = (root / "private" / "ai-lab" / ".git").exists()
    found = npmrc.private_project_dirs(root)
    assert ("private/ai-lab" in found) == checked_out, found
    assert [
        f for d in found if d == "private/ai-lab" for f in npmrc.project_findings(root, d)
    ] == []


def _seed_tree_file(root: pathlib.Path, rel: str, body: str) -> None:
    target = root / rel
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(body, encoding="utf-8")


def _seed_listed_exceptions(root: pathlib.Path, skip: str = "") -> None:
    """Every SCRIPT_EXCEPTIONS directory as a standalone project with its reasoned override, as in the real tree."""
    for directory, _reason, phrase in npmrc.SCRIPT_EXCEPTIONS:
        if directory == skip:
            continue
        _seed_tree_file(root, directory + "/package.json", "{}\n")
        _seed_tree_file(root, directory + "/package-lock.json", "{}\n")
        _seed_tree_file(root, directory + "/.npmrc", "# %s\nignore-scripts=false\n" % phrase)


def test_main_passes_the_listed_exceptions(tmp_path: pathlib.Path, monkeypatch) -> None:
    """CONTROL: each listed directory with its reason comment passes, so the refusals below are about the planted change."""
    _hardened_root(tmp_path)
    monkeypatch.setenv(paths.ROOT_ENV, str(tmp_path))
    assert npmrc.main([]) == 0


@pytest.mark.parametrize(
    ("rel", "body"),
    [
        ("workers/new/.npmrc", "ignore-scripts=false\n"),  # an override in an unlisted directory
        ("workers/new/.npmrc", "loglevel=warn\n"),  # unset ignore-scripts: npm defaults it to false
        ("tools/x/.npmrc", "ignore-scripts=true\nallow-git=all\n"),  # allow-git loosened
        ("tools/x/.npmrc", "ignore-scripts=true\nlegacy-peer-deps=true\n"),  # a forbidden key
    ],
)
def test_main_refuses_a_weak_nested_npmrc(
    tmp_path: pathlib.Path, monkeypatch, rel: str, body: str
) -> None:
    """RED FIRST: the gap review 80099530.1 found. The gate read the root `.npmrc` only, so a nested override was invisible."""
    _hardened_root(tmp_path)
    _seed_tree_file(tmp_path, rel, body)
    monkeypatch.setenv(paths.ROOT_ENV, str(tmp_path))
    assert npmrc.main([]) == 1


def test_main_refuses_a_listed_directory_without_its_reason(
    tmp_path: pathlib.Path, monkeypatch
) -> None:
    _hardened_root(tmp_path)
    listed = npmrc.SCRIPT_EXCEPTIONS[0][0]
    _seed_tree_file(tmp_path, listed + "/.npmrc", "ignore-scripts=false\n")
    monkeypatch.setenv(paths.ROOT_ENV, str(tmp_path))
    assert npmrc.main([]) == 1


def test_main_refuses_a_standalone_project_without_npmrc(
    tmp_path: pathlib.Path, monkeypatch
) -> None:
    """Four Workers held a lockfile and no `.npmrc` until 2026-11-25, running lifecycle scripts by npm's default with nothing stating why."""
    _hardened_root(tmp_path)
    _seed_tree_file(tmp_path, "workers/new/package.json", "{}\n")
    _seed_tree_file(tmp_path, "workers/new/package-lock.json", "{}\n")
    monkeypatch.setenv(paths.ROOT_ENV, str(tmp_path))
    assert npmrc.main([]) == 1


def test_main_refuses_a_stale_exception(tmp_path: pathlib.Path, monkeypatch) -> None:
    """An entry whose directory is gone fails, so the exception list can only shrink with the tree."""
    _hardened_root(tmp_path, skip=npmrc.SCRIPT_EXCEPTIONS[0][0])
    monkeypatch.setenv(paths.ROOT_ENV, str(tmp_path))
    assert npmrc.main([]) == 1


def test_main_refuses_a_tree_git_cannot_list(tmp_path: pathlib.Path, monkeypatch) -> None:
    """VACUITY: an unlistable tree is UNCHECKED, never clean."""
    shutil.rmtree(tmp_path / ".git")
    _hardened_root(tmp_path)
    monkeypatch.setenv(paths.ROOT_ENV, str(tmp_path))
    assert npmrc.main([]) == 1


def test_the_real_tree_scan_sees_every_worker() -> None:
    """ANTI-VACUITY against the real tree: every tracked Worker `.npmrc` is listed, so a scan that found none cannot pass."""
    root = paths.repo_root()
    listed = npmrc.tree_paths(root)
    assert listed is not None
    findings, nested, standalone = npmrc.tree_findings(root, listed)
    assert findings == []
    assert nested >= len(npmrc.SCRIPT_EXCEPTIONS)
    assert standalone >= len(npmrc.SCRIPT_EXCEPTIONS)


def test_selftest_is_green() -> None:
    """The gate's own plants, driven from pytest as well as from the flag."""
    assert npmrc.selftest() == 0


def test_the_real_tree_is_hardened() -> None:
    """The gate against the actual repository. A port that cannot run here is not a port, and this is the only case that touches the real `.npmrc`."""
    assert npmrc.main([]) == 0

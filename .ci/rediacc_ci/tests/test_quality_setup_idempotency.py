"""`rediacc_ci.quality.setup_idempotency` against the awk and shell it replaces.

WHAT THIS FILE COVERS. The function-body extractor (an awk one-liner whose exact stop condition matters), the two settle oracles that decide whether a tree delta belongs to `setup --check` or to a neighbouring gate, and the four assertions that read a file rather than running one. The whole gate, including the E and C subprocesses, is covered by
the ledger (deleted in commit:936280cd35) over five distinct trees.
"""

import pathlib
import subprocess
import threading
import time

import pytest

from rediacc_ci.quality import setup_idempotency as mod
from rediacc_ci.tests import differential as diff

# The awk extractor's edges. The comment on each names the property.
BODY_CASES = [
    ("before\nfoo() {\n  body\n}\nafter\n", "foo"),  # the ordinary one
    ("foo() {\n  if x; then\n  }\n  more\n}\n", "foo"),  # an INDENTED brace does not stop it
    ("foobar() {\n x\n}\n", "foo"),  # a longer name is not this name
    ("foo() {\n x\n}\nfoo() {\n y\n}\n", "foo"),  # the FIRST definition wins
    ("nothing here\n", "foo"),  # absent
    ("", "foo"),  # empty
    ("foo()  {\n x\n}\n", "foo"),  # two spaces before the brace: NOT matched
]


@pytest.mark.parametrize(("source", "name"), BODY_CASES)
def test_function_body_matches_awk(tmp_path: pathlib.Path, source: str, name: str) -> None:
    target = tmp_path / "lib.sh"
    target.write_text(source, encoding="utf-8")
    script = (
        'awk -v f=%s \'$0 ~ "^"f"\\\\(\\\\) \\\\{" {inside=1} inside {print} '
        "inside && /^}/ {exit}' lib.sh" % name
    )
    code, out, err = diff.bash_streams(script, cwd=str(tmp_path))
    assert code == 0, err
    # `$(...)` strips trailing newlines, which is what the twin captures.
    assert mod.function_body(source, name) == out.rstrip("\n")


def test_the_settle_oracle_ignores_a_neighbour_and_catches_a_real_change() -> None:
    """Two false accusations produced this shape; both are asserted here.

    2026-08-31: another gate's pid-suffixed fixture landed between the two snapshots. 2026-09-03: a TRACKED file the filter had no pattern for was open across them. The answer is a settle poll SCOPED to the delta paths.
    """
    before = "?? a.txt"
    after = "?? a.txt\n?? scratch.tmp"
    paths_watched = mod.delta_paths(before, after)
    assert paths_watched == "scratch.tmp"
    settled = "?? a.txt\n?? unrelated-neighbour.tmp"
    assert mod.scoped_to(settled, paths_watched) == mod.scoped_to(before, paths_watched)
    persisted = "?? a.txt\n?? scratch.tmp"
    assert mod.scoped_to(persisted, paths_watched) != mod.scoped_to(before, paths_watched)


def test_delta_paths_watches_both_directions() -> None:
    """A file that appeared and one that vanished are both ours to watch."""
    assert mod.delta_paths("?? a.txt\n?? gone.tmp", "?? a.txt") == "gone.tmp"


def test_the_fixture_noise_filter_is_narrow() -> None:
    """It must catch another gate's throwaway and nothing else."""
    assert mod.FIXTURE_NOISE_RE.search("?? .ci/scripts/.gate-paths-exist-noise-fixture.2530850.ts")
    assert not mod.FIXTURE_NOISE_RE.search(" M .ci/scripts/version/resolve-version.sh")


def test_check_g_judges_the_code_not_the_prose(tmp_path: pathlib.Path) -> None:
    """ORDER is the invariant, and comments are stripped before it is judged.

    The first version matched "private/renet/go.mod" inside the comment that EXPLAINS the ordering and concluded the correct code was broken.
    """
    report = mod.Report(colour={"RED": "", "GREEN": "", "NC": ""})
    ordered = tmp_path / "ordered.sh"
    ordered.write_text(
        "setup() {\n  bash init-submodules.sh\n  if ! ensure_docker_installed; then :; fi\n}\n",
        encoding="utf-8",
    )
    assert mod.check_g(report, ordered) is True

    late = tmp_path / "late.sh"
    late.write_text(
        "setup() {\n  if ! ensure_docker_installed; then :; fi\n  bash init-submodules.sh\n}\n",
        encoding="utf-8",
    )
    assert mod.check_g(report, late) is False

    commented = tmp_path / "commented.sh"
    commented.write_text(
        "setup() {\n  # reads private/renet/go.mod later on\n"
        "  bash init-submodules.sh\n  if ! ensure_docker_installed; then :; fi\n}\n",
        encoding="utf-8",
    )
    assert mod.check_g(report, commented) is True


def test_check_f_guards_the_class_not_the_instance(tmp_path: pathlib.Path) -> None:
    """The 2026-08-24 defect: a Path redirect with no Method 307s the API."""
    report = mod.Report(colour={"RED": "", "GREEN": "", "NC": ""})
    planted = tmp_path / "planted.sh"
    planted.write_text(
        'x --label "traefik.http.routers.${slug}-dbui.rule=Host(`x`) && Path(`/`)"\n'
        'y --label "traefik.http.middlewares.${slug}-dbui.redirectregex.regex=.*"\n',
        encoding="utf-8",
    )
    assert mod.check_f(report, planted) is False

    scoped = tmp_path / "scoped.sh"
    scoped.write_text(
        'x --label "traefik.http.routers.${slug}-dbui.rule=Host(`x`) && Path(`/`) '
        '&& Method(`GET`)"\n'
        'y --label "traefik.http.middlewares.${slug}-dbui.redirectregex.regex=.*"\n',
        encoding="utf-8",
    )
    assert mod.check_f(report, scoped) is True


# Check B judges only the paths `setup` can write (PLAN-ciquick-gate-contract R4, worklist #101927ca). ci:quick 44 (2026-11-28) reddened B over packages/shared/src/mcp/tools.generated.json, rewritten by a concurrent gate and held past the settle window. The subject is a scratch git repository whose `run.sh` stands in for `setup --check`.
ROWS = "node docker deps image devbox port block"


def _git(root: pathlib.Path, *args: str) -> None:
    subprocess.run(["git", *args], cwd=str(root), check=True, stdout=subprocess.DEVNULL)


def _repo(tmp_path: pathlib.Path, run_sh_extra: str = "") -> pathlib.Path:
    root = tmp_path / "repo"
    (root / "packages/shared/src/mcp").mkdir(parents=True)
    (root / "private/account").mkdir(parents=True)
    (root / "packages/shared/src/mcp/tools.generated.json").write_text("{}\n")
    (root / "private/account/seed.txt").write_text("x\n")
    run_sh = root / "run.sh"
    run_sh.write_text("#!/bin/sh\n%secho '%s'\n" % (run_sh_extra, ROWS))
    run_sh.chmod(0o755)
    _git(root, "init", "-q")
    _git(root, "-c", "user.name=t", "-c", "user.email=t@t", "add", "-A")
    _git(root, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init")
    return root


def _run_b(root: pathlib.Path, monkeypatch: pytest.MonkeyPatch) -> bool:
    monkeypatch.setattr(mod, "SETTLE_SECONDS", 2)
    return mod.check_b(mod.Report(colour={"RED": "", "GREEN": "", "NC": ""}), root)


def test_unrelated_concurrent_writer_does_not_red_b(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """CONTROL 1: a neighbour edits an unrelated tracked file during B and keeps it past the settle window."""
    root = _repo(tmp_path, "sleep 1\n")
    target = root / "packages/shared/src/mcp/tools.generated.json"

    def neighbour() -> None:
        time.sleep(0.3)
        target.write_text('{"changed": true}\n')

    thread = threading.Thread(target=neighbour)
    thread.start()
    try:
        assert _run_b(root, monkeypatch) is True
    finally:
        thread.join()
    assert target.read_text() == '{"changed": true}\n'  # the change really landed and persisted


def test_setup_check_writing_its_own_path_reds_b(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """CONTROL 2: `setup --check` itself modifies a path setup can write."""
    root = _repo(tmp_path, "echo changed > private/account/seed.txt\n")
    assert _run_b(root, monkeypatch) is False


def test_setup_check_creating_a_lockfile_reds_b(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = _repo(tmp_path, "echo '{}' > packages/package-lock.json\n")
    assert _run_b(root, monkeypatch) is False


def test_setup_scope_is_narrow() -> None:
    snap = " M packages/shared/src/mcp/tools.generated.json\n M private/account/a\n?? x/package-lock.json"
    assert mod.setup_scope(snap).split("\n") == [
        " M private/account/a",
        "?? x/package-lock.json",
    ]


def test_setup_scope_keeps_a_quoted_path_with_a_space_and_a_rename_target() -> None:
    """Review b8c2ac09.1: git quotes a path holding a space (`?? "private/account/my key.env"`), so the last whitespace token is `key.env"`; the porcelain path, not that token, is matched. A rename is judged on its target."""
    snap = '?? "private/account/my key.env"\nR  docs/a.md -> private/account/b.md\n M "docs/a b.md"'
    assert mod.setup_scope(snap).split("\n") == [
        '?? "private/account/my key.env"',
        "R  docs/a.md -> private/account/b.md",
    ]


def test_setup_check_writing_a_spaced_in_scope_path_reds_b(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = _repo(tmp_path, "echo x > 'private/account/my key.env'\n")
    assert _run_b(root, monkeypatch) is False


def test_setup_check_writing_outside_the_setup_paths_is_deliberately_not_judged(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Review b8c2ac09.2: B is judged on the paths `setup` can write only (SETUP_WRITABLE_RE), so a write elsewhere, even by the command under test, passes B: no setup writer reaches such a path, and a concurrent gate's write there is what R4 stopped counting. Control: the in-scope write above reds B."""
    root = _repo(tmp_path, "echo changed > packages/shared/src/mcp/tools.generated.json\n")
    assert _run_b(root, monkeypatch) is True
    assert (root / "packages/shared/src/mcp/tools.generated.json").read_text() == "changed\n"

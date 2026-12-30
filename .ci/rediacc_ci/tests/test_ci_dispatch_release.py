"""`rediacc_ci.ci.dispatch_release` against the frozen output of its retired bash twin (`tests/goldens/twins/ci.dispatch-release.jsonl`).

BOTH SIDES ARE DRIVEN THROUGH ONE RECORDING FAKE `gh` on a scratch PATH. The twin never runs `gh` in a way a test could safely let reach GitHub -- the decide path is a real API read and the dispatch path STARTS A RELEASE -- so the fake is not a convenience, it is the only way this differential can exist. It logs its own argv as `call: gh ...` on stderr and answers from three
environment variables:

    FAKE_GH_STDOUT       the `gh api` body, on stdout
    FAKE_GH_STDERR       a `gh api` diagnostic, on stderr
    FAKE_GH_RC           the `gh api` exit status
    FAKE_GH_RUN_STDERR   a `gh workflow run` diagnostic
    FAKE_GH_RUN_RC       the `gh workflow run` exit status
    FAKE_GH_ECHO         `stderr` (default), `dispatch`, or `none`

THE TWO SUBCOMMANDS ANSWER SEPARATELY, and that is not tidiness. A fake that echoed one body for both would feed the PR table back through `gh workflow run`, and a fake that logged its call line for both would feed the LOG LINE into the PR table -- which is Defect A, and which turns every decide
case into a measurement of the fake. `FAKE_GH_ECHO=dispatch` logs only the
uncaptured `gh workflow run` call, which is the mode the ledger uses; `none` logs nothing; `stderr` logs both, and exactly one case wants that, to prove the pollution is real rather than assumed.

The `call:` line is also what makes a shadow gate ledger possible for this pair. the shadow gate (commit:bf054adcd4) classifies `→ ` and `✓ ` as CHATTER before any `--finding-re` is consulted, and this script reports almost entirely through `log_info`, so no message-text regex could ever produce a finding. The ledger is recorded with `--finding-re '^(call: |decision: |DRY-RUN: )'`.

The K=5 ledger is the ledger (deleted in commit:936280cd35)
(the shadow gate (commit:bf054adcd4)).
"""

from __future__ import annotations

import json
import os
import shlex
import stat
import sys
from typing import TYPE_CHECKING

import pytest

from rediacc_ci.ci import dispatch_release as port
from rediacc_ci.core import ghx
from rediacc_ci.tests import differential as diff
from rediacc_ci.well_known import GH_REPO

if TYPE_CHECKING:
    import pathlib

TWIN = ".ci/scripts/ci/dispatch-release.sh"
MODULE = "rediacc_ci.ci.dispatch_release"

FAKE_GH = """#!/bin/bash
mode="${FAKE_GH_ECHO:-stderr}"
if [[ "$mode" == "stderr" ]] || { [[ "$mode" == "dispatch" ]] && [[ "$1" != "api" ]]; }; then
  printf 'call: gh' >&2
  for a in "$@"; do printf ' %s' "$a" >&2; done
  printf '\\n' >&2
fi
if [[ "$1" == "api" ]]; then
  [[ -n "${FAKE_GH_STDERR:-}" ]] && printf '%s\\n' "$FAKE_GH_STDERR" >&2
  [[ -n "${FAKE_GH_STDOUT:-}" ]] && printf '%s\\n' "$FAKE_GH_STDOUT"
  exit "${FAKE_GH_RC:-0}"
fi
[[ -n "${FAKE_GH_RUN_STDERR:-}" ]] && printf '%s\\n' "$FAKE_GH_RUN_STDERR" >&2
exit "${FAKE_GH_RUN_RC:-0}"
"""

BASE = {
    "GITHUB_REPOSITORY": GH_REPO,
    "GITHUB_SHA": "abcdef1234567890abcdef1234567890abcdef12",
    "FAKE_GH_ECHO": "none",
}


@pytest.fixture(scope="module")
def bindir(tmp_path_factory) -> pathlib.Path:
    """The recording fake, once per module."""
    root = tmp_path_factory.mktemp("dispatch-release-bin")
    script = root / "gh"
    script.write_text(FAKE_GH, encoding="utf-8")
    script.chmod(script.stat().st_mode | stat.S_IEXEC | stat.S_IXGRP | stat.S_IXOTH)
    return root


def run_both(
    bindir: pathlib.Path,
    *args: str,
    env_extra: dict[str, str] | None = None,
    tty: str | None = None,
) -> tuple[tuple[int, str, str], tuple[int, str, str]]:
    quoted = " ".join(shlex.quote(a) for a in args)
    extra = dict(BASE)
    extra.update(env_extra or {})
    path = "%s:%s" % (bindir, os.environ.get("PATH", "/usr/bin:/bin"))
    old_env = diff.env_for(**extra, PATH=path)
    new_env = diff.env_for(**extra, PATH=path, PYTHONPATH=".ci", PYTHONDONTWRITEBYTECODE="1")
    old = diff.twin_streams(
        TWIN,
        "bash %s %s" % (TWIN, quoted),
        env=old_env,
        tty=tty,
        timeout=30,
        work=(str(bindir),),
    )
    new = diff.bash_streams("python3 -m %s %s" % (MODULE, quoted), env=new_env, tty=tty, timeout=30)
    return old, new


def assert_identical(
    bindir: pathlib.Path,
    *args: str,
    expect_exit: int,
    env_extra: dict[str, str] | None = None,
) -> tuple[int, str, str]:
    old, new = run_both(bindir, *args, env_extra=env_extra)
    assert old[0] == expect_exit, "twin exit changed: %r" % (old,)
    assert new[0] == old[0], "exit: %r vs %r" % (new, old)
    assert new[1] == old[1], "stdout"
    assert new[2] == old[2], "stderr"
    return old


# --------------------------------------------------------------------------- The decide path ---------------------------------------------------------------------------


def test_no_merged_pr_dispatches(bindir: pathlib.Path) -> None:
    """An empty table is a direct push, and a direct push releases."""
    old = assert_identical(bindir, "--decide-only", expect_exit=0, env_extra={"FAKE_GH_STDOUT": ""})
    assert old[1] == "decision: release\n"
    assert old[2] == (
        "✓ no merged PR contains abcdef1 (direct push, or the API knows of none); dispatching\n"
    )


def test_whitespace_only_rows_count_as_empty(bindir: pathlib.Path) -> None:
    """`${rows//[[:space:]]/}`, not `-z`: a table of blanks is still no table."""
    old = assert_identical(
        bindir, "--decide-only", expect_exit=0, env_extra={"FAKE_GH_STDOUT": "   \t  "}
    )
    assert "no merged PR contains abcdef1" in old[2]


def test_a_single_bump_none_pr_skips_the_whole_release(bindir: pathlib.Path) -> None:
    old = assert_identical(
        bindir,
        "--decide-only",
        expect_exit=0,
        env_extra={"FAKE_GH_STDOUT": "570 bump-none,documentation"},
    )
    assert old[1] == (
        "::notice title=Release skipped::#570 is labelled bump-none, so abcdef1 earns no "
        "release: no tag, no GitHub release, no R2 upload, no edge deploy. Its commits "
        "ship with the next release-worthy merge.\n"
        "decision: skip\n"
    )
    assert old[2] == "✓ release SKIPPED: #570 carries 'bump-none'\n"


def test_one_labelled_and_one_not_still_releases(bindir: pathlib.Path) -> None:
    """The asymmetry the twin's header argues for: the skip needs EVERY PR."""
    old = assert_identical(
        bindir,
        "--decide-only",
        expect_exit=0,
        env_extra={"FAKE_GH_STDOUT": "570 bump-none\n571 feature"},
    )
    assert old[1].endswith("decision: release\n")
    assert "#570 is labelled bump-none, but #571 also contains abcdef1" in old[1]


def test_the_keep_prs_trailing_space_is_defect_b(bindir: pathlib.Path) -> None:
    """`${keep_prs:-no PR}` is not `${keep_prs% }`, so the space prints."""
    old = assert_identical(
        bindir, "--decide-only", expect_exit=0, env_extra={"FAKE_GH_STDOUT": "571 feature"}
    )
    assert "✓ dispatching cd-release-edge for abcdef1 (#571 )\n" in old[2]
    old = assert_identical(
        bindir,
        "--decide-only",
        expect_exit=0,
        env_extra={"FAKE_GH_STDOUT": "571 feature\n572 chore"},
    )
    assert "✓ dispatching cd-release-edge for abcdef1 (#571 #572 )\n" in old[2]


def test_two_labelled_prs_and_nothing_else_skip(bindir: pathlib.Path) -> None:
    old = assert_identical(
        bindir,
        "--decide-only",
        expect_exit=0,
        env_extra={"FAKE_GH_STDOUT": "570 bump-none\n571 x,bump-none,y"},
    )
    assert old[2] == "✓ release SKIPPED: #570 #571 carries 'bump-none'\n"


def test_the_label_match_is_whole_field_not_substring(bindir: pathlib.Path) -> None:
    """`grep -qx`: `bump-none-really` and `no-bump-none` are not the label."""
    for labels in ("bump-none-really", "no-bump-none", "bump none", ""):
        old = assert_identical(
            bindir,
            "--decide-only",
            expect_exit=0,
            env_extra={"FAKE_GH_STDOUT": "570 %s" % labels},
        )
        assert old[1] == "decision: release\n", labels


def test_a_lookup_failure_fails_open(bindir: pathlib.Path) -> None:
    old = assert_identical(
        bindir,
        "--decide-only",
        expect_exit=0,
        env_extra={"FAKE_GH_RC": "1", "FAKE_GH_STDERR": "HTTP 403: Forbidden"},
    )
    assert old[1] == (
        "::notice title=Release::PR lookup failed for abcdef1; releasing rather than "
        "risking a silently withheld release.\n"
        "decision: release\n"
    )
    assert old[2] == (
        "⚠ could not resolve the PR for abcdef1 (HTTP 403: Forbidden); "
        "dispatching the release anyway\n"
    )


WARNING_LINE = "Warning: your gh version is out of date"


def test_delta_defect_a_a_succeeding_lookups_stderr_is_not_a_pr_row(
    bindir: pathlib.Path,
) -> None:
    """INTENTIONAL DELTA (Rule T), Defect A. The twin's `2>&1` read one benign stderr line on a SUCCEEDING lookup as a PR row, and that phantom row (no `bump-none`) flipped skip into release. The recording of the twin is kept as the control; the port reads rows from stdout only and still skips.

    The clean call is asserted identical first, so the delta below is the stderr line and nothing else.
    """
    control = assert_identical(
        bindir,
        "--decide-only",
        expect_exit=0,
        env_extra={"FAKE_GH_STDOUT": "570 bump-none"},
    )
    assert control[1].endswith("decision: skip\n")

    old, new = run_both(
        bindir,
        "--decide-only",
        env_extra={"FAKE_GH_STDOUT": "570 bump-none", "FAKE_GH_STDERR": WARNING_LINE},
    )
    # The control: the twin still ships the bump-none PR, naming a PR called `#Warning:`.
    assert old[0] == 0
    assert old[1].endswith("decision: release\n"), old
    assert "#Warning: also contains abcdef1" in old[1]
    # The port: the verdict and every stdout byte of the clean call, plus gh's line kept as a diagnostic.
    assert new[0] == 0
    assert new[1] == control[1], new
    assert "#Warning" not in new[1] + new[2]
    assert WARNING_LINE in new[2], "gh's stderr was dropped instead of kept as a diagnostic"


def test_delta_the_fakes_own_call_line_is_no_longer_a_row(bindir: pathlib.Path) -> None:
    """INTENTIONAL DELTA (Rule T), Defect A through the recording fake. With FAKE_GH_ECHO=stderr the fake's own `call:` line lands on stderr; the twin parses it as a PR (the control, and the proof that `FAKE_GH_ECHO=none` is load-bearing for every twin-identical case), the port does not."""
    old, new = run_both(
        bindir,
        "--decide-only",
        env_extra={"FAKE_GH_ECHO": "stderr", "FAKE_GH_STDOUT": "570 bump-none"},
    )
    assert "#call: " in old[2]
    assert old[1].endswith("decision: release\n")
    assert new[0] == 0
    assert new[1].endswith("decision: skip\n"), new
    assert "#call: " not in new[1] + new[2]


# --------------------------------------------------------------------------- The three modes ---------------------------------------------------------------------------


def test_dispatch_only_never_looks_anything_up(bindir: pathlib.Path) -> None:
    """No `gh api` call at all: the only recorded call is the workflow run."""
    old = assert_identical(
        bindir,
        "--dispatch-only",
        expect_exit=0,
        env_extra={"FAKE_GH_ECHO": "stderr", "GITHUB_RUN_ID": "42"},
    )
    assert old[1] == "decision: release\n"
    assert old[2] == (
        "call: gh workflow run cd-release-edge.yml --ref main -f release_mode=patch -f ci_run_id=42\n"
    )
    assert "gh api" not in old[2]


def test_full_mode_dispatches_after_deciding_to_release(bindir: pathlib.Path) -> None:
    old = assert_identical(
        bindir,
        expect_exit=0,
        env_extra={
            "FAKE_GH_ECHO": "dispatch",
            "FAKE_GH_STDOUT": "571 feature",
            "GITHUB_RUN_ID": "7",
        },
    )
    assert "call: gh workflow run cd-release-edge.yml" in old[2]
    assert old[1] == "decision: release\n"


def test_full_mode_does_not_dispatch_on_skip(bindir: pathlib.Path) -> None:
    old = assert_identical(
        bindir,
        expect_exit=0,
        env_extra={"FAKE_GH_ECHO": "dispatch", "FAKE_GH_STDOUT": "570 bump-none"},
    )
    assert "workflow run" not in old[2]
    assert old[1].endswith("decision: skip\n")


def test_the_dry_run_seam_prints_the_command_instead_of_running_it(
    bindir: pathlib.Path,
) -> None:
    old = assert_identical(
        bindir,
        expect_exit=0,
        env_extra={
            "FAKE_GH_ECHO": "dispatch",
            "FAKE_GH_STDOUT": "571 feature",
            "GITHUB_RUN_ID": "999",
            "DISPATCH_RELEASE_DRY_RUN": "1",
        },
    )
    assert old[1] == (
        "decision: release\n"
        "DRY-RUN: gh workflow run cd-release-edge.yml --ref main -f release_mode=patch -f ci_run_id=999\n"
    )
    assert "workflow run" not in old[2]


def test_the_dry_run_seam_is_non_emptiness_not_truth(bindir: pathlib.Path) -> None:
    """`[[ -n "${DISPATCH_RELEASE_DRY_RUN:-}" ]]`, so `false` still dry-runs."""
    old = assert_identical(
        bindir,
        "--dispatch-only",
        expect_exit=0,
        env_extra={"FAKE_GH_ECHO": "stderr", "DISPATCH_RELEASE_DRY_RUN": "false"},
    )
    assert old[1].startswith("decision: release\nDRY-RUN: ")


def test_an_absent_run_id_dispatches_with_an_empty_ci_run_id(bindir: pathlib.Path) -> None:
    """`${GITHUB_RUN_ID:-}` -- the twin does not require it."""
    old = assert_identical(
        bindir,
        "--dispatch-only",
        expect_exit=0,
        env_extra={"FAKE_GH_ECHO": "stderr", "DISPATCH_RELEASE_DRY_RUN": "1"},
    )
    assert old[1].endswith("-f ci_run_id=\n")


def test_decide_only_writes_skip_release_to_github_output(
    bindir: pathlib.Path, tmp_path: pathlib.Path
) -> None:
    """And writes NOTHING there on any other outcome, including fail-open."""
    old_out = tmp_path / "old.txt"
    new_out = tmp_path / "new.txt"
    path = "%s:%s" % (bindir, os.environ.get("PATH", "/usr/bin:/bin"))

    def drive(github_output: pathlib.Path, cmd: str, stdout: str, *, twin: bool) -> None:
        env = diff.env_for(
            **BASE,
            FAKE_GH_STDOUT=stdout,
            PATH=path,
            GITHUB_OUTPUT=str(github_output),
            PYTHONPATH=".ci",
            PYTHONDONTWRITEBYTECODE="1",
        )
        if not twin:
            diff.bash_streams(cmd, env=env, timeout=30)
            return
        diff.twin_run(
            TWIN,
            ["decide-only output", stdout],
            lambda: diff.bash_streams(cmd, env=env, timeout=30),
            files=(str(github_output),),
            work=(str(bindir), str(tmp_path)),
        )

    drive(old_out, "bash %s --decide-only" % TWIN, "570 bump-none", twin=True)
    drive(new_out, "python3 -m %s --decide-only" % MODULE, "570 bump-none", twin=False)
    assert old_out.read_text(encoding="utf-8") == "skip_release=true\n"
    assert new_out.read_text(encoding="utf-8") == old_out.read_text(encoding="utf-8")

    old_out.write_text("", encoding="utf-8")
    new_out.write_text("", encoding="utf-8")
    drive(old_out, "bash %s --decide-only" % TWIN, "571 feature", twin=True)
    drive(new_out, "python3 -m %s --decide-only" % MODULE, "571 feature", twin=False)
    assert old_out.read_text(encoding="utf-8") == ""
    assert new_out.read_text(encoding="utf-8") == ""


def test_a_fail_open_path_writes_nothing_to_github_output(
    bindir: pathlib.Path, tmp_path: pathlib.Path
) -> None:
    """The three fail-open paths all end in a release, so none may mark a skip."""
    path = "%s:%s" % (bindir, os.environ.get("PATH", "/usr/bin:/bin"))
    for label, cmd in (
        ("old", "bash %s --decide-only" % TWIN),
        ("new", "python3 -m %s --decide-only" % MODULE),
    ):
        target = tmp_path / ("failopen-%s.txt" % label)
        env = diff.env_for(
            **BASE,
            FAKE_GH_RC="1",
            FAKE_GH_STDERR="boom",
            PATH=path,
            GITHUB_OUTPUT=str(target),
            PYTHONPATH=".ci",
            PYTHONDONTWRITEBYTECODE="1",
        )
        if label == "old":
            exit_code, _out, _err, _ = diff.twin_run(
                TWIN,
                ["fail-open output"],
                lambda env=env, cmd=cmd: diff.bash_streams(cmd, env=env, timeout=30),
                files=(str(target),),
                work=(str(bindir), str(tmp_path)),
            )
        else:
            exit_code, _out, _err = diff.bash_streams(cmd, env=env, timeout=30)
        assert exit_code == 0
        assert not target.exists() or target.read_text(encoding="utf-8") == ""


def test_decide_only_without_github_output_still_prints_the_decision(
    bindir: pathlib.Path,
) -> None:
    """`[[ -n "${GITHUB_OUTPUT:-}" ]]`, so the stdout line is the assertable one."""
    old = assert_identical(
        bindir,
        "--decide-only",
        expect_exit=0,
        env_extra={"FAKE_GH_STDOUT": "570 bump-none"},
    )
    assert old[1].endswith("decision: skip\n")


# --------------------------------------------------------------------------- The `release` label: edge AND stable ---------------------------------------------------------------------------


def decide_with_output(
    bindir: pathlib.Path, tmp_path: pathlib.Path, env_extra: dict[str, str]
) -> tuple[tuple[int, str, str], str, str]:
    """--decide-only on both sides with a real $GITHUB_OUTPUT each.

    Returns the twin's streams (after asserting the port's are identical) and
    both output files' text.
    """
    path = "%s:%s" % (bindir, os.environ.get("PATH", "/usr/bin:/bin"))
    results = []
    for label, cmd in (
        ("old", "bash %s --decide-only" % TWIN),
        ("new", "python3 -m %s --decide-only" % MODULE),
    ):
        target = tmp_path / ("stable-%s.txt" % label)
        target.write_text("", encoding="utf-8")
        env = diff.env_for(
            **{**BASE, **env_extra},
            PATH=path,
            GITHUB_OUTPUT=str(target),
            PYTHONPATH=".ci",
            PYTHONDONTWRITEBYTECODE="1",
        )
        if label == "old":
            rc, out, err, _ = diff.twin_run(
                TWIN,
                ["decide with output", repr(sorted(env_extra.items()))],
                lambda env=env, cmd=cmd: diff.bash_streams(cmd, env=env, timeout=30),
                files=(str(target),),
                work=(str(bindir), str(tmp_path)),
            )
            streams = (rc, out, err)
        else:
            streams = diff.bash_streams(cmd, env=env, timeout=30)
        results.append((streams, target.read_text(encoding="utf-8")))
    (old, old_file), (new, new_file) = results
    assert new == old, "streams: %r vs %r" % (new, old)
    assert new_file == old_file
    return old, old_file, new_file


def test_the_release_label_publishes_to_stable(
    bindir: pathlib.Path, tmp_path: pathlib.Path
) -> None:
    old, old_file, _new_file = decide_with_output(
        bindir, tmp_path, {"FAKE_GH_STDOUT": "591 feature,release"}
    )
    assert old[0] == 0
    assert old_file == "publish_stable=true\n"
    assert old[1] == (
        "::notice title=Release to stable::#591 is labelled release, so abcdef1 publishes "
        "to edge AND stable, skipping the 7-day soak.\n"
        "decision: release\n"
        "publish_stable: true (#591)\n"
    )
    assert "#591 carries 'release': publishing to edge AND stable" in old[2]


def test_bump_none_beats_release_on_the_same_pr(
    bindir: pathlib.Path, tmp_path: pathlib.Path
) -> None:
    """A skipped release publishes nowhere, stable included."""
    old, old_file, _ = decide_with_output(
        bindir, tmp_path, {"FAKE_GH_STDOUT": "591 bump-none,release"}
    )
    assert old_file == "skip_release=true\n"
    assert old[1].endswith("decision: skip\n")
    assert "publish_stable" not in old[1]
    assert "stable" not in old[2]


def test_a_release_label_on_a_bump_none_pr_does_not_promote_its_sibling(
    bindir: pathlib.Path, tmp_path: pathlib.Path
) -> None:
    """Only a KEPT PR's label counts: #591 is skipped, #592 releases to edge."""
    old, old_file, _ = decide_with_output(
        bindir, tmp_path, {"FAKE_GH_STDOUT": "591 bump-none,release\n592 feature"}
    )
    assert old_file == ""
    assert old[1].endswith("decision: release\n")


@pytest.mark.parametrize(
    "labels", ["feature", "prerelease", "release-notes", "no-release", "", "release notes"]
)
def test_no_exact_release_label_stays_on_edge(
    bindir: pathlib.Path, tmp_path: pathlib.Path, labels: str
) -> None:
    old, old_file, _ = decide_with_output(bindir, tmp_path, {"FAKE_GH_STDOUT": "591 %s" % labels})
    assert old_file == ""
    assert old[1] == "decision: release\n"


def test_a_lookup_failure_releases_to_edge_but_never_to_stable(
    bindir: pathlib.Path, tmp_path: pathlib.Path
) -> None:
    """Fail open for the release, fail CLOSED for stable."""
    old, old_file, _ = decide_with_output(
        bindir, tmp_path, {"FAKE_GH_RC": "1", "FAKE_GH_STDOUT": "591 release"}
    )
    assert old_file == ""
    assert old[1].endswith("decision: release\n")
    assert "publish_stable" not in old[1]


def test_dispatch_only_with_publish_stable_true_passes_the_input(bindir: pathlib.Path) -> None:
    old = assert_identical(
        bindir,
        "--dispatch-only",
        expect_exit=0,
        env_extra={
            "FAKE_GH_ECHO": "stderr",
            "GITHUB_RUN_ID": "42",
            "PUBLISH_STABLE": "true",
            "DISPATCH_RELEASE_DRY_RUN": "1",
        },
    )
    assert old[1] == (
        "decision: release\n"
        "::notice title=Release to stable::abcdef1 publishes to edge AND stable "
        "(publish_stable=true), skipping the 7-day soak.\n"
        "DRY-RUN: gh workflow run cd-release-edge.yml --ref main -f release_mode=patch "
        "-f ci_run_id=42 -f publish_stable=true\n"
    )
    old = assert_identical(
        bindir,
        "--dispatch-only",
        expect_exit=0,
        env_extra={"FAKE_GH_ECHO": "stderr", "GITHUB_RUN_ID": "42", "PUBLISH_STABLE": "true"},
    )
    assert old[2] == (
        "call: gh workflow run cd-release-edge.yml --ref main -f release_mode=patch -f ci_run_id=42 "
        "-f publish_stable=true\n"
    )


@pytest.mark.parametrize("value", ["false", "", "TRUE", "1", "true "])
def test_dispatch_only_without_exactly_true_stays_on_edge(bindir: pathlib.Path, value: str) -> None:
    old = assert_identical(
        bindir,
        "--dispatch-only",
        expect_exit=0,
        env_extra={
            "FAKE_GH_ECHO": "stderr",
            "GITHUB_RUN_ID": "42",
            "PUBLISH_STABLE": value,
            "DISPATCH_RELEASE_DRY_RUN": "1",
        },
    )
    assert old[1] == (
        "decision: release\n"
        "DRY-RUN: gh workflow run cd-release-edge.yml --ref main -f release_mode=patch -f ci_run_id=42\n"
    )


def test_full_mode_passes_stable_from_its_own_decision(bindir: pathlib.Path) -> None:
    old = assert_identical(
        bindir,
        expect_exit=0,
        env_extra={
            "FAKE_GH_STDOUT": "591 release",
            "GITHUB_RUN_ID": "7",
            "DISPATCH_RELEASE_DRY_RUN": "1",
        },
    )
    assert old[1].endswith("-f ci_run_id=7 -f publish_stable=true\n")


def test_the_stable_label_is_the_twins_and_matches_exactly() -> None:
    assert port.STABLE_LABEL == "release"
    assert port.has_stable_label("feature,release") is True
    assert port.has_stable_label("release") is True
    for labels in ("prerelease", "release-notes", "releases", "", "bump-none"):
        assert port.has_stable_label(labels) is False, labels


# --------------------------------------------------------------------------- Refusals ---------------------------------------------------------------------------


def test_an_unknown_argument_exits_2(bindir: pathlib.Path) -> None:
    old = assert_identical(bindir, "--bogus", expect_exit=2)
    assert old[1] == ""
    assert old[2] == (
        "✗ unknown argument '--bogus' (expected --decide-only, --dispatch-only, or no argument)\n"
    )


def test_an_empty_first_argument_is_full_mode_not_an_error(bindir: pathlib.Path) -> None:
    """`case "${1:-}" in '')` -- an empty string is the no-flag arm."""
    old = assert_identical(
        bindir,
        "",
        expect_exit=0,
        env_extra={"FAKE_GH_STDOUT": "570 bump-none"},
    )
    assert old[1].endswith("decision: skip\n")


def test_extra_arguments_after_a_known_mode_are_ignored(bindir: pathlib.Path) -> None:
    """Only `$1` is inspected, so a typo'd SECOND flag is accepted in silence."""
    assert_identical(
        bindir,
        "--decide-only",
        "--bogus",
        expect_exit=0,
        env_extra={"FAKE_GH_STDOUT": "571 feature"},
    )


@pytest.mark.parametrize("missing", ["GITHUB_REPOSITORY", "GITHUB_SHA"])
def test_a_missing_required_variable_exits_1(bindir: pathlib.Path, missing: str) -> None:
    old = assert_identical(bindir, "--decide-only", expect_exit=1, env_extra={missing: ""})
    assert old[1] == ""
    assert old[2] == "✗ Required environment variable '%s' is not set\n" % missing


def test_both_missing_names_the_repository_first(bindir: pathlib.Path) -> None:
    """REQUIRED_VARS order is load-bearing; the twin never reaches the second."""
    assert port.REQUIRED_VARS == ("GITHUB_REPOSITORY", "GITHUB_SHA")
    old = assert_identical(
        bindir,
        "--decide-only",
        expect_exit=1,
        env_extra={"GITHUB_REPOSITORY": "", "GITHUB_SHA": ""},
    )
    assert old[2] == "✗ Required environment variable 'GITHUB_REPOSITORY' is not set\n"


def test_the_required_variables_are_checked_in_dispatch_only_mode_too(
    bindir: pathlib.Path,
) -> None:
    assert_identical(bindir, "--dispatch-only", expect_exit=1, env_extra={"GITHUB_SHA": ""})


def test_a_short_sha_is_not_padded(bindir: pathlib.Path) -> None:
    """`${GITHUB_SHA:0:7}` is a substring, so a 4-character sha stays 4."""
    old = assert_identical(
        bindir,
        "--decide-only",
        expect_exit=0,
        env_extra={"GITHUB_SHA": "abcd", "FAKE_GH_STDOUT": ""},
    )
    assert "no merged PR contains abcd (" in old[2]


def test_a_failing_dispatch_propagates_ghs_exit_status(bindir: pathlib.Path) -> None:
    """`set -e` on the last command of the case arm."""
    old, new = run_both(
        bindir,
        "--dispatch-only",
        env_extra={
            "FAKE_GH_ECHO": "dispatch",
            "FAKE_GH_RUN_RC": "3",
            "FAKE_GH_RUN_STDERR": "denied",
        },
    )
    assert old[0] == 3
    assert new[0] == old[0]
    assert new[1] == old[1]
    assert new[2] == old[2]


# --------------------------------------------------------------------------- Colour, and the pinned constants ---------------------------------------------------------------------------


def test_colour_on_a_terminal_is_byte_identical(bindir: pathlib.Path) -> None:
    old, new = run_both(
        bindir,
        "--decide-only",
        env_extra={"GITHUB_REPOSITORY": ""},
        tty="stderr",
    )
    assert old[0] == new[0] == 1
    assert diff.escape_bytes(old[2]) > 0, "the twin printed no colour on a tty"
    assert new[2] == old[2]


def test_the_warn_glyph_is_byte_identical_on_a_terminal(bindir: pathlib.Path) -> None:
    old, new = run_both(
        bindir,
        "--decide-only",
        env_extra={"FAKE_GH_RC": "1", "FAKE_GH_STDERR": "boom"},
        tty="stderr",
    )
    assert old[0] == new[0] == 0
    assert diff.escape_bytes(old[2]) > 0
    assert new[2] == old[2]


def test_no_color_suppresses_colour_on_both_sides(bindir: pathlib.Path) -> None:
    old, new = run_both(
        bindir,
        "--decide-only",
        env_extra={"GITHUB_REPOSITORY": "", "NO_COLOR": "1"},
        tty="stderr",
    )
    assert diff.escape_bytes(old[2]) == 0
    assert new[2] == old[2]


def test_the_jq_filter_is_the_twins_filter_verbatim() -> None:
    """A reworded filter would silently change WHICH PRs the decision sees."""
    assert port.PULLS_JQ == (
        '.[] | select(.merged_at != null) | "\\(.number) \\((.labels // []) | '
        'map(.name) | join(","))"'
    )


def test_the_skip_label_and_the_modes_are_the_twins() -> None:
    assert port.SKIP_LABEL == "bump-none"
    assert set(port.MODES) == {"", "--decide-only", "--dispatch-only"}


def test_the_endpoint_is_commits_sha_pulls_not_a_search() -> None:
    """`commits/{sha}/pulls` follows rebased commits; a search query does not."""
    assert port.pulls_url("o/r", "deadbeef") == "repos/o/r/commits/deadbeef/pulls"


def test_the_helpers_are_exercised_directly() -> None:
    """Both directions, so the parser cannot be trivially always-true."""
    assert port.parse_row("570 a,b") == ("570", "a,b")
    assert port.parse_row("570") == ("570", "")
    assert port.parse_row("570  a") == ("570", " a")
    assert port.has_skip_label("x,bump-none,y") is True
    assert port.has_skip_label("bump-none") is True
    assert port.has_skip_label("bump-none-really") is False
    assert port.has_skip_label("") is False
    assert port.short_sha("abcdefghij") == "abcdefg"
    assert port.short_sha("ab") == "ab"


def test_the_module_runs_as_python_m(bindir: pathlib.Path) -> None:
    """The invocation the ledger records, proven to exist.

    A module reachable only through an import in this file would pass every
    case above and still be unrunnable from the command line, which is how the
    ledger's `new` side would be measuring nothing.
    """
    env = diff.env_for(
        **BASE,
        PATH="%s:%s" % (bindir, os.environ.get("PATH", "/usr/bin:/bin")),
        PYTHONPATH=".ci",
        PYTHONDONTWRITEBYTECODE="1",
    )
    code, out, err = diff.bash_streams(
        "%s -m %s --decide-only" % (sys.executable, MODULE), env=env, timeout=30
    )
    assert code == 0
    assert out == "decision: release\n"
    assert "Traceback" not in err


# --- gh_retry seam (PLAN-gh-retry G3): in-process, ghx.gh faked, backoff not slept. ---

_502 = "gh: Server Error (HTTP 502)"


def _fake_lookup(monkeypatch: pytest.MonkeyPatch, answers: list[ghx.GhResult]) -> list[list[str]]:
    calls: list[list[str]] = []

    def fake(args: list[str], **_kw: object) -> ghx.GhResult:
        calls.append(args)
        return answers.pop(0) if len(answers) > 1 else answers[0]

    monkeypatch.setattr(ghx, "gh", fake)
    monkeypatch.setattr("time.sleep", lambda _s: None)
    monkeypatch.setenv("GITHUB_REPOSITORY", GH_REPO)
    monkeypatch.setenv("GITHUB_SHA", "abcdef1234567890")
    monkeypatch.delenv("GITHUB_OUTPUT", raising=False)
    return calls


def test_a_502_then_success_on_the_pr_lookup_reads_the_labels(
    monkeypatch: pytest.MonkeyPatch, capfd: pytest.CaptureFixture[str]
) -> None:
    calls = _fake_lookup(
        monkeypatch,
        [ghx.GhResult(["gh"], 1, "", _502), ghx.GhResult(["gh"], 0, "570 bump-none\n", "")],
    )
    assert port.main(["--decide-only"]) == 0
    assert "decision: skip" in capfd.readouterr().out
    assert len(calls) == 2


def test_a_persistent_502_on_the_pr_lookup_refuses_instead_of_releasing(
    monkeypatch: pytest.MonkeyPatch, capfd: pytest.CaptureFixture[str]
) -> None:
    _fake_lookup(monkeypatch, [ghx.GhResult(["gh"], 1, "", _502)])
    assert port.main(["--decide-only"]) == 1
    captured = capfd.readouterr()
    assert "decision:" not in captured.out
    assert "HTTP 502" in captured.err
    assert "refusing" in captured.err


def test_a_404_on_the_pr_lookup_keeps_the_fail_open_release(
    monkeypatch: pytest.MonkeyPatch, capfd: pytest.CaptureFixture[str]
) -> None:
    calls = _fake_lookup(monkeypatch, [ghx.GhResult(["gh"], 1, "", "gh: Not Found (HTTP 404)")])
    assert port.main(["--decide-only"]) == 0
    assert "decision: release" in capfd.readouterr().out
    assert len(calls) == 1


def test_a_stderr_warning_on_a_successful_lookup_is_not_a_pr_row(
    monkeypatch: pytest.MonkeyPatch, capfd: pytest.CaptureFixture[str]
) -> None:
    """Defect A, in process: exit 0, the rows on stdout, a warning on stderr. Only stdout is the PR table, so a bump-none PR still skips; the warning survives as a single diagnostic line that cannot be mistaken for a `decision:` line by initialize's merged read."""
    _fake_lookup(
        monkeypatch,
        [ghx.GhResult(["gh"], 0, "570 bump-none\n", "%s\ndecision: release\n" % WARNING_LINE)],
    )
    assert port.main(["--decide-only"]) == 0
    captured = capfd.readouterr()
    assert captured.out.endswith("decision: skip\n"), captured
    assert "#Warning" not in captured.out + captured.err
    assert WARNING_LINE in captured.err
    merged = (captured.out + captured.err).split("\n")
    assert [line for line in merged if line.startswith("decision:")] == ["decision: skip"]


def test_a_failed_lookup_still_reports_ghs_stderr(
    monkeypatch: pytest.MonkeyPatch, capfd: pytest.CaptureFixture[str]
) -> None:
    """The other direction: on a NON-zero exit stderr is the reason, and it stays in the fail-open warning."""
    _fake_lookup(monkeypatch, [ghx.GhResult(["gh"], 1, "", "gh: Forbidden (HTTP 403)")])
    assert port.main(["--decide-only"]) == 0
    captured = capfd.readouterr()
    assert "decision: release" in captured.out
    assert "HTTP 403" in captured.err


def test_a_failed_lookups_multiline_stderr_cannot_pose_as_a_decision(
    monkeypatch: pytest.MonkeyPatch, capfd: pytest.CaptureFixture[str]
) -> None:
    """initialize merges the decider's stderr into the text it scans for `decision:`; a failing gh whose stderr holds such a line must reach the warning folded onto one line, so the only decision line is the decider's own."""
    _fake_lookup(
        monkeypatch,
        [ghx.GhResult(["gh"], 1, "", "gh: Forbidden (HTTP 403)\ndecision: skip\nmore")],
    )
    assert port.main(["--decide-only"]) == 0
    captured = capfd.readouterr()
    merged = captured.out + captured.err
    lines = [ln for ln in merged.splitlines() if ln.startswith("decision:")]
    assert lines == ["decision: release"], lines
    assert "(HTTP 403) | decision: skip | more" in captured.err


# --------------------------------------------------------------------------- A direct push that says it earns no release ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("messages", "rows", "want"),
    [
        (["fix(ci): a limit [no release] [hotfix]\n\nbody"], "", "skip"),
        (["ci: one [No Release]", "docs: two [no release]"], "", "skip"),
        # CONTROLS: a commit without the word, the word in the body alone, the other word, no event, and a merged PR, where its label decides.
        (["ci: one [no release]", "fix: two"], "", "release"),
        (["fix: one\n\nabout [no release]"], "", "release"),
        (["docs: one [no-review]"], "", "release"),
        (None, "", "release"),
        ([], "", "release"),
        (["ci: one [no release]"] * 19, "", "skip"),
        (["ci: one [no release]"] * 20, "", "release"),
        (["ci: one [no release]"], "571 bug", "release"),
    ],
)
def test_a_direct_push_earns_no_release_only_when_every_commit_says_so(
    bindir: pathlib.Path,
    tmp_path: pathlib.Path,
    messages: list[str] | None,
    rows: str,
    want: str,
) -> None:
    event = tmp_path / "event.json"
    if messages is not None:
        event.write_text(json.dumps({"commits": [{"message": m} for m in messages]}), "utf-8")
    env = diff.env_for(
        **{**BASE, "FAKE_GH_STDOUT": rows, "GITHUB_EVENT_PATH": str(event)},
        PATH="%s:%s" % (bindir, os.environ.get("PATH", "/usr/bin:/bin")),
        PYTHONPATH=".ci",
        PYTHONDONTWRITEBYTECODE="1",
    )
    status, out, _err = diff.bash_streams(
        "python3 -m %s --decide-only" % MODULE, env=env, tty=None, timeout=30
    )
    assert status == 0
    assert "decision: %s\n" % want in out
    assert ("::notice title=Release skipped" in out) is (want == "skip")

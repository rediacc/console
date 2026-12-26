"""A command whose program name is built by a command substitution is still a run (#2f71a5d3).

`_Walker.simple` dropped the outer command whenever its name word's source held a space, so `$(echo git) push --force` yielded only the inner `echo git` and every guard walking `every_run` saw no git at all. The outer run is now kept, its name marking each substitution `$(...)`: a `$` name is the unknown program the guards already judge conservatively, and the marker holds no `/` a basename read could land in.
"""

import pytest

from rediacc_hooks import shellscan


def _runs(cmd):
    return [(r.name, r.argv) for r in shellscan.every_run(cmd)]


@pytest.mark.parametrize(
    ("cmd", "name"),
    [
        ("$(echo git) push --force", "$(...)"),
        ("$D/$(echo git) push --force", "$D/$(...)"),
        ("`echo git` push --force", "$(...)"),
        ('"$(echo git)" push --force', "$(...)"),
        ("$(echo /usr/bin/git) push --force", "$(...)"),
        ("${G:-$(echo git)} push --force", "${...}"),
        ("$(git rev-parse --show-toplevel)/run.sh x", "$(...)/run.sh"),
    ],
)
def test_the_outer_run_is_kept_after_the_inner_one(cmd, name):
    runs = _runs(cmd)
    assert runs[-1][0] == name, runs
    assert len(runs) == 2, runs


def test_the_marker_leaves_no_basename_inside_the_substitution():
    run = shellscan.every_run("$(echo /usr/bin/git) push")[-1]
    assert run.name.rsplit("/", 1)[-1] == "$(...)"


def test_a_quoted_literal_name_with_a_space_is_the_program():
    assert _runs('"/tmp/a b/git" push --force') == [("/tmp/a b/git", ["push", "--force"])]


@pytest.mark.parametrize(
    ("cmd", "expected"),
    [
        ("echo $(date)", [("date", []), ("echo", ["$(date)"])]),
        ("x=$(git rev-parse HEAD)", [("git", ["rev-parse", "HEAD"])]),
        ("G=$(echo git); $G status", [("echo", ["git"]), ("$G", ["status"])]),
    ],
)
def test_the_harmless_shapes_are_unchanged(cmd, expected):
    assert _runs(cmd) == expected

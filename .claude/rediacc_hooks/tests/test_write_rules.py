"""`_write_rules.may_land` judges a write target behind a variable, and its expansion cap fails closed (review finding a1f4f45f.1).

`_expansions` stopped after `_EXPANSIONS_MAX` combinations with a silent break, so a `for` loop whose list put the protected word past the 64th place was never tested against it: `for f in a1 ... a64 manifest.ts; do git show :scripts/ci-runner/$f > scripts/ci-runner/$f; done` was admitted. Past the cap the widest variables are read as any text, which `_may_name` refuses when a protected path's first directory is spelled at a component boundary of the target.

THE CONTROL is the module as it stood before the fix: the silent break returns the first 64 texts only, and `test_a_protected_word_past_the_cap_still_lands` fails on it.
"""

from __future__ import annotations

import re

from rediacc_hooks import shellscan
from rediacc_hooks.guards import _write_rules

PROTECTED = ("scripts/ci-runner/manifest.ts", "scripts/ci-runner/gates.lock.json")
TARGET = re.compile(r"(\A|/)scripts/ci-runner/(manifest\.ts|gates\.lock\.json)\Z")


def lands(path):
    return bool(TARGET.search(path))


def loop(words, target):
    return "for f in %s; do git show :scripts/ci-runner/$f > %s; done" % (" ".join(words), target)


def run_of(cmd):
    """The run of `cmd` that holds the `for` variable."""
    for run in shellscan.every_run(cmd):
        if (getattr(run, "loop_vars", None) or {}).get("f"):
            return run
    raise AssertionError("no run of %r walks f" % cmd)


FILLER = ["a%d" % i for i in range(1, 65)]


def test_a_protected_word_past_the_cap_still_lands():
    cmd = loop([*FILLER, "manifest.ts"], "scripts/ci-runner/$f")
    assert len(run_of(cmd).loop_vars["f"]) == 65
    assert _write_rules.may_land("scripts/ci-runner/$f", run_of(cmd), PROTECTED, lands)


def test_past_the_cap_a_known_directory_stays_known():
    """Only the widest variable turns to any text; a short one beside it keeps its words, so a protected directory it names is still read."""
    cmd = "for d in scripts; do for f in %s; do echo x > $d/ci-runner/$f; done; done" % " ".join(
        [*FILLER, "gates.lock.json"]
    )
    run = run_of(cmd)
    assert _write_rules.may_land("$d/ci-runner/$f", run, PROTECTED, lands)


def test_past_the_cap_a_target_naming_no_protected_directory_is_admitted():
    cmd = loop([*FILLER, "manifest.ts"], "/tmp/$f")
    assert not _write_rules.may_land("/tmp/$f", run_of(cmd), PROTECTED, lands)


def test_control_a_short_loop_over_unprotected_names_is_admitted():
    cmd = loop(["a.txt", "b.txt"], "scripts/ci-runner/$f")
    assert not _write_rules.may_land("scripts/ci-runner/$f", run_of(cmd), PROTECTED, lands)


def test_control_a_short_loop_reaching_the_manifest_is_refused():
    cmd = loop(["a.txt", "manifest.ts"], "scripts/ci-runner/$f")
    assert _write_rules.may_land("scripts/ci-runner/$f", run_of(cmd), PROTECTED, lands)


def test_expansions_never_exceed_the_cap():
    cmd = loop([*FILLER, "manifest.ts"], "scripts/ci-runner/$f")
    texts = _write_rules._expansions("scripts/ci-runner/$f", run_of(cmd), True)
    assert 0 < len(texts) <= _write_rules._EXPANSIONS_MAX

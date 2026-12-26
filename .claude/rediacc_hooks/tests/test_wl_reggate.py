"""`wl_reggate._run_line_names` matches whole path tokens of a manifest `run:` line, never a substring of a longer path."""

from __future__ import annotations

import wl_reggate as RG

ROOT_GATE = "scripts/gates/check-a.ts"


def test_a_submodule_path_does_not_stand_for_the_root_gate():
    assert not RG._run_line_names("tsx private/account/scripts/gates/check-a.ts", ROOT_GATE)


def test_the_exact_path_token_matches():
    assert RG._run_line_names("tsx scripts/gates/check-a.ts", ROOT_GATE)
    assert RG._run_line_names("tsx ./scripts/gates/check-a.ts --fast", ROOT_GATE)
    assert RG._run_line_names("cd x && tsx 'scripts/gates/check-a.ts'", ROOT_GATE)


def test_the_module_spelling_still_matches():
    assert RG._run_line_names("python -m rediacc_ci.quality.mod", ".ci/rediacc_ci/quality/mod.py")


def test_a_path_inside_a_quoted_command_or_an_option_value_matches():
    assert RG._run_line_names('sh -c "tsx scripts/gates/check-a.ts"', ROOT_GATE)
    assert RG._run_line_names("tsx --file=scripts/gates/check-a.ts", ROOT_GATE)
    assert not RG._run_line_names('sh -c "tsx private/account/scripts/gates/check-a.ts"', ROOT_GATE)

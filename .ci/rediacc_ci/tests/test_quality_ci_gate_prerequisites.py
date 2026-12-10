"""`rediacc_ci.quality.ci_gate_prerequisites` predicate builder: the predicate it returns is a one-argument callable, the shape `Resource.needs` declares."""

import re

import yaml

from rediacc_ci.quality import ci_gate_prerequisites as CGP


def test_the_builder_declares_the_one_argument_predicate_resource_needs_takes():
    """`Callable[..., bool]` dropped the arity check mypy applies to the returned predicate (per-commit review 6f8d9da5.1)."""
    ret = str(CGP._needs_via_run_pattern.__annotations__["return"])
    assert ret.replace("collections.abc.", "") == "Callable[[str], bool]"
    assert str(CGP.Resource.__annotations__["needs"]).replace("collections.abc.", "") == ret


def test_the_predicate_matches_command_text_with_one_argument():
    needs = CGP._needs_via_run_pattern(re.compile(r"^\s*widget\b", re.MULTILINE))
    assert needs("widget --go") is True
    assert needs("echo widget") is False


_RUFF_JOB = "jobs:\n  a:\n    steps:\n{install}      - name: Lint\n        run: ruff check .\n"
_RUFF_INSTALL = '      - name: Install ruff\n        run: python3 -m pip install --user "ruff==${RUFF_VERSION}"\n'


def test_ruff_without_an_install_step_is_a_finding():
    found = CGP.scan_workflow(yaml.safe_load(_RUFF_JOB.format(install="")), "fixture")
    assert len(found) == 1
    assert "needs ruff" in found[0]


def test_ruff_after_its_install_step_is_clean():
    assert (
        CGP.scan_workflow(yaml.safe_load(_RUFF_JOB.format(install=_RUFF_INSTALL)), "fixture") == []
    )


def test_ruff_install_after_the_gate_still_fires_and_prose_is_not_a_need():
    late = "jobs:\n  a:\n    steps:\n      - run: ruff check .\n" + _RUFF_INSTALL
    assert CGP.scan_workflow(yaml.safe_load(late), "fixture")
    prose = "jobs:\n  a:\n    steps:\n      - run: echo ruff is great\n"
    assert CGP.scan_workflow(yaml.safe_load(prose), "fixture") == []

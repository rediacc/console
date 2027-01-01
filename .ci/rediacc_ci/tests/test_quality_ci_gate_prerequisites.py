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
    found = CGP.scan_workflow(yaml.safe_load(late), "fixture")
    assert len(found) == 1
    assert "needs ruff" in found[0]
    prose = "jobs:\n  a:\n    steps:\n      - run: echo ruff is great\n"
    assert CGP.scan_workflow(yaml.safe_load(prose), "fixture") == []


def _ruff_found(install_run: str) -> list:
    wf = {"jobs": {"a": {"steps": [{"run": install_run}, {"run": "ruff check ."}]}}}
    return CGP.scan_workflow(wf, "fixture")


def test_ruff_after_a_shell_separator_is_not_provided():
    for run in ("pip install requests && ruff check .", "pip install requests; ruff check ."):
        assert any("step 'ruff check .'" in f for f in _ruff_found(run))


def test_ruff_prefixed_package_does_not_provide_ruff():
    assert len(_ruff_found("pip install ruff-lsp")) == 1
    assert _ruff_found("pip install -q ruff==0.1 && true") == []


def test_bare_ruff_command_is_a_need():
    wf = {"jobs": {"a": {"steps": [{"run": "ruff"}]}}}
    found = CGP.scan_workflow(wf, "fixture")
    assert len(found) == 1
    assert "needs ruff" in found[0]


def test_a_quoted_ampersand_before_the_package_still_provides_ruff():
    assert _ruff_found('pip install --index-url "https://x?a=1&b=2" ruff') == []
    assert _ruff_found("pip install --index-url 'https://x?a=1&b=2' ruff") == []
    assert any("step 'ruff check .'" in f for f in _ruff_found('pip install "a&b" requests'))


def _node_found(run: str) -> list:
    return CGP.scan_workflow({"jobs": {"a": {"steps": [{"run": run}]}}}, "fixture")


def test_node_on_a_runner_temp_file_needs_no_tree():
    for run in (
        'node "$RUNNER_TEMP/review.js"',
        "node ${RUNNER_TEMP}/a/b.js --x",
        'node "$RUNNER_TEMP/..hidden/a..b.js"',
    ):
        assert _node_found(run) == [], run


def test_node_climbing_out_of_runner_temp_needs_the_tree():
    """Review eb13815d.1: a `..` segment can climb back into the checkout, where the file may need node_modules."""
    for run in (
        'node "$RUNNER_TEMP/../work/repo/scripts/x.js"',
        "node ${RUNNER_TEMP}/a/../../x.js",
        'node "$RUNNER_TEMP/a/.."',
        "node $RUNNER_TEMP/..; true",
    ):
        assert any("needs node" in f for f in _node_found(run)), run

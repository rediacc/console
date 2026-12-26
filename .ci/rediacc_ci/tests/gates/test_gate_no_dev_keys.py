"""The no-dev-keys gate (PLAN-first-release-checks K6, G1): each rule goes red on its planted fixture in a temp tree.

The retired `_DEV` spellings are assembled at run time, since this file is in the tree the gate reads.
"""

from __future__ import annotations

import json
import os
import pathlib
import subprocess
import sys

import pytest

from rediacc_ci.quality import no_dev_keys

REPO = pathlib.Path(__file__).resolve().parents[4]
DEV = "_DEV"
JWT = "ACCOUNT_JWT_SECRET"
JWT_DEV = JWT + DEV
KEYLESS = "RENET_" + "KEYLESS"


def _clean_tree() -> dict[str, str]:
    """The smallest tree every rule accepts."""
    return {
        ".ci/config/bws-secret-map.json": json.dumps({"secrets": {JWT: {"id": "x"}}}),
        ".ci/config/bws-unrequested.json": json.dumps({"exemptions": {"OTHER_KEY": {}}}),
        ".ci/config/env-manifest.json": json.dumps(
            {"shards": {"secret": [JWT], "machine-local": ["RDC" + DEV], "tombstone": [KEYLESS]}}
        ),
        ".ci/config/secret-supply.json": json.dumps(
            {"consumers": {"account-dev": {"required": [JWT], "optional": ["A_EU > A"]}}}
        ),
        ".ci/rediacc_ci/core/bws_env.py": 'CACHE_STORE_NAMES = {"UPSTREAM_PUBLIC_KEY": ("UPSTREAM_PUBLIC_KEY",)}\n',
        "rdc.sh": "#!/bin/bash\n",
    }


def _tree(root: pathlib.Path, files: dict[str, str]) -> pathlib.Path:
    for rel, text in files.items():
        path = root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
    subprocess.run(["git", "init", "-q"], cwd=root, check=True)
    subprocess.run(["git", "add", "-f", "."], cwd=root, check=True)
    return root


def _rules(root: pathlib.Path) -> set[str]:
    return {f.rule for f in no_dev_keys.findings(root)}


def test_the_clean_fixture_has_no_finding(tmp_path) -> None:
    assert no_dev_keys.findings(_tree(tmp_path, _clean_tree())) == []


@pytest.mark.parametrize(
    ("rel", "text"),
    [
        (".ci/config/bws-secret-map.json", json.dumps({"secrets": {JWT_DEV: {}}})),
        (".ci/config/bws-unrequested.json", json.dumps({"exemptions": {JWT_DEV: {}}})),
        (".ci/config/env-manifest.json", json.dumps({"shards": {"secret": [JWT_DEV]}})),
        (
            ".ci/config/secret-supply.json",
            json.dumps({"consumers": {"p": {"required": ["%s > %s" % (JWT_DEV, JWT)]}}}),
        ),
    ],
    ids=["map", "unrequested", "manifest", "supply-store-side"],
)
def test_a_dev_store_name_is_refused(tmp_path, rel, text) -> None:
    assert "a" in _rules(_tree(tmp_path, {**_clean_tree(), rel: text}))


@pytest.mark.parametrize(
    "rel",
    [
        ".ci/rediacc_ci/x.py",
        "scripts/x.ts",
        ".github/workflows/x.yml",
        "private/renet/build.sh",
        "private/account/src/x.ts",
        "docs/x.md",
    ],
)
def test_a_dev_key_name_in_a_tracked_file_is_refused(tmp_path, rel) -> None:
    found = no_dev_keys.findings(_tree(tmp_path, {**_clean_tree(), rel: "use %s here\n" % JWT_DEV}))
    assert [(f.rule, f.path) for f in found] == [("b", rel)]


@pytest.mark.parametrize(
    "rel", [".ci/shadow/x.py", ".ci/cache/x.py", "private/account/tests/x.ts", "packages/x.ts"]
)
def test_the_name_rule_reads_only_its_own_paths(tmp_path, rel) -> None:
    assert _rules(_tree(tmp_path, {**_clean_tree(), rel: JWT_DEV})) == set()


def test_a_parked_spelling_alone_does_not_trip_the_name_rule(tmp_path) -> None:
    files = {**_clean_tree(), "scripts/x.py": "__ACCOUNT_X" + DEV + "\n"}
    assert no_dev_keys.findings(_tree(tmp_path, files)) == []


def test_a_parked_name_bound_by_a_profile_is_refused(tmp_path) -> None:
    supply = json.dumps({"consumers": {"p": {"required": ["__X > X"]}}})
    files = {**_clean_tree(), ".ci/config/secret-supply.json": supply}
    assert _rules(_tree(tmp_path, files)) == {"c"}


def test_the_keyless_switch_is_refused_outside_workflows_and_tests(tmp_path) -> None:
    files = {**_clean_tree(), "rdc.sh": KEYLESS + "=1\n"}
    assert [(f.rule, f.path) for f in no_dev_keys.findings(_tree(tmp_path, files))] == [
        ("d", "rdc.sh")
    ]


@pytest.mark.parametrize(
    "rel",
    [".github/workflows/x.yml", ".ci/rediacc_ci/tests/test_x.py", "packages/a/__tests__/x.ts"],
)
def test_the_keyless_switch_may_be_named_by_a_workflow_or_a_test(tmp_path, rel) -> None:
    assert _rules(_tree(tmp_path, {**_clean_tree(), rel: KEYLESS})) == set()


def test_a_cache_store_alias_is_refused(tmp_path) -> None:
    source = 'CACHE_STORE_NAMES = {"A_KEY": ("A_KEY", "A_KEY%s")}\n' % DEV
    files = {**_clean_tree(), ".ci/rediacc_ci/core/bws_env.py": source}
    assert "e" in _rules(_tree(tmp_path, files))


@pytest.mark.parametrize(
    "rel",
    [
        ".ci/config/bws-secret-map.json",
        ".ci/config/secret-supply.json",
        ".ci/rediacc_ci/core/bws_env.py",
    ],
)
def test_a_missing_input_fails_closed(tmp_path, rel) -> None:
    files = _clean_tree()
    del files[rel]
    with pytest.raises(no_dev_keys.GateError):
        no_dev_keys.findings(_tree(tmp_path, files))


@pytest.mark.parametrize(
    ("rel", "text"),
    [
        (".ci/config/bws-unrequested.json", json.dumps({"renamed": {}})),
        (".ci/config/env-manifest.json", json.dumps({"shards": {"renamed": [JWT]}})),
    ],
    ids=["unrequested", "manifest"],
)
def test_a_renamed_list_fails_closed(tmp_path, rel, text) -> None:
    with pytest.raises(no_dev_keys.GateError):
        no_dev_keys.findings(_tree(tmp_path, {**_clean_tree(), rel: text}))


def test_a_submodule_with_files_and_no_repository_fails_closed(tmp_path) -> None:
    root = _tree(tmp_path, _clean_tree())
    (root / "private/renet").mkdir(parents=True)
    (root / "private/renet/main.go").write_text("package main\n", encoding="utf-8")
    with pytest.raises(no_dev_keys.GateError):
        no_dev_keys.findings(root)


@pytest.mark.parametrize(
    ("rel", "rules"), [("agent/d778be9d/run.sh", {"d"}), ("agent/worklist/x.jsonl", set())]
)
def test_the_keyless_switch_may_stand_in_a_record_and_not_in_a_script(tmp_path, rel, rules) -> None:
    assert _rules(_tree(tmp_path, {**_clean_tree(), rel: KEYLESS + "=1\n"})) == rules


def test_the_documented_module_command_judges_the_tree_as_the_wrapper_does() -> None:
    """A module without an entry point exits 0 on any tree, which reads as a pass."""
    wrapper = REPO / ".ci" / "scripts" / "quality" / "check_no_dev_keys.py"
    module, by_path = (
        subprocess.run(
            [sys.executable, *args],
            cwd=REPO,
            env={**os.environ, "PYTHONPATH": ".ci"},
            capture_output=True,
            text=True,
            check=False,
        )
        for args in (["-m", "rediacc_ci.quality.no_dev_keys"], [str(wrapper)])
    )
    assert "check_no_dev_keys:" in module.stdout + module.stderr
    assert (module.returncode, module.stdout, module.stderr) == (
        by_path.returncode,
        by_path.stdout,
        by_path.stderr,
    )


def test_the_real_tree_names_a_dev_key_in_its_config_records_only() -> None:
    """The store-map rows go when the six entries are parked (box L1); until then the gate is not registered, and no code, script or doc may name one of them again."""
    found = no_dev_keys.findings(REPO)
    assert {f.rule for f in found} <= {"a", "b"}
    # scripts/data/doc-registry.md is rendered from the environment registry, so it follows that file's rows.
    records = (".ci/config/", "scripts/data/doc-registry.md")
    assert [f.path for f in found if not f.path.startswith(records)] == []

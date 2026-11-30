"""Every printed `./rdc.sh` remedy for an ops VM step names its config (`rediacc_ci.core.ops_fleet`).

An unflagged `./rdc.sh` reads the production default config. On 2026-11-30 vm:check printed `bring it up: VM_DSK=48 ./rdc.sh ops up --basic`, a runner ran exactly that, and the production config's member policy refused it POLICY_UNJUDGED behind an authenticator code. The scan reads the string literals of the CI package and scripts (docstrings and comments aside), every string of the CI config files, the e2e suites' `how:` remedies, the CLI's ops commands and the agent docs that tell a runner what to type.
"""

from __future__ import annotations

import ast
import json
import pathlib
import re
from typing import TYPE_CHECKING

import pytest

from rediacc_ci.core import ops_fleet
from rediacc_ci.drills import vm_check

if TYPE_CHECKING:
    from collections.abc import Iterator

CI_ROOT = pathlib.Path(__file__).resolve().parents[2]
REPO_ROOT = CI_ROOT.parent
# `./rdc.sh` directly followed by `ops`: the production default config judges it.
BARE_OPS = re.compile(r"\./rdc\.sh\s+ops\b")

PY_ROOTS = (CI_ROOT / "rediacc_ci", REPO_ROOT / "scripts")
JSON_ROOT = CI_ROOT / "config"
TEXT_GLOBS = (
    ("packages/e2e-tests/tests", "*.ts"),
    ("packages/cli/src/commands/ops", "*.ts"),
    ("docs/agent-reference", "*.md"),
    (".claude/agents", "*.md"),
    (".claude/skills", "**/*.md"),
    (".claude/commands", "*.md"),
)
TEXT_FILES = ("docs/agent-session-playbook.md",)


def _docstring_ids(tree: ast.AST) -> set[int]:
    ids: set[int] = set()
    for node in ast.walk(tree):
        if isinstance(node, (ast.Module, ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)):
            body = node.body
            if body and isinstance(body[0], ast.Expr) and isinstance(body[0].value, ast.Constant):
                ids.add(id(body[0].value))
    return ids


def _python_literals(path: pathlib.Path) -> Iterator[tuple[int, str]]:
    tree = ast.parse(path.read_text(encoding="utf-8"), str(path))
    docs = _docstring_ids(tree)
    for node in ast.walk(tree):
        if isinstance(node, ast.Constant) and isinstance(node.value, str) and id(node) not in docs:
            yield node.lineno, node.value


def _json_strings(value: object) -> Iterator[str]:
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for k, v in value.items():
            yield str(k)
            yield from _json_strings(v)
    elif isinstance(value, list):
        for item in value:
            yield from _json_strings(item)


def bare_ops_remedies(root: pathlib.Path) -> list[str]:
    """`<path>:<line>: <text>` for every bare `./rdc.sh ops` the scanned surfaces would print."""
    found: list[str] = []
    for base in (root / ".ci" / "rediacc_ci", root / "scripts"):
        for path in sorted(base.rglob("*.py")) if base.is_dir() else []:
            if "tests" in path.relative_to(root).parts:
                continue
            for line, text in _python_literals(path):
                if BARE_OPS.search(text):
                    found.append("%s:%d: %s" % (path.relative_to(root), line, text.strip()[:120]))
    json_root = root / ".ci" / "config"
    for path in sorted(json_root.glob("*.json")) if json_root.is_dir() else []:
        strings = _json_strings(json.loads(path.read_text(encoding="utf-8")))
        found.extend(
            "%s: %s" % (path.relative_to(root), text[:120])
            for text in strings
            if BARE_OPS.search(text)
        )
    texts = [p for d, g in TEXT_GLOBS for p in sorted((root / d).glob(g))]
    texts += [root / f for f in TEXT_FILES if (root / f).is_file()]
    for path in texts:
        for n, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            if BARE_OPS.search(line):
                found.append("%s:%d: %s" % (path.relative_to(root), n, line.strip()[:120]))
    return found


def test_no_printed_ops_remedy_is_a_bare_production_invocation() -> None:
    assert bare_ops_remedies(REPO_ROOT) == []


def test_control_the_scan_finds_a_planted_bare_remedy(tmp_path: pathlib.Path) -> None:
    drill = tmp_path / ".ci" / "rediacc_ci" / "drills"
    drill.mkdir(parents=True)
    (drill / "x.py").write_text(
        '"""A docstring may describe ./rdc.sh ops up."""\n'
        "# a comment may too: ./rdc.sh ops down\n"
        'HINT = "Provision it first:  ./rdc.sh ops up --basic"\n'
        'OK = "Provision it first:  ./rdc.sh --config dev ops up --basic"\n'
    )
    cfg = tmp_path / ".ci" / "config"
    cfg.mkdir(parents=True)
    (cfg / "f.json").write_text(json.dumps({"fleets": {"w": {"up": "VM_DSK=48 ./rdc.sh ops up"}}}))
    doc = tmp_path / ".claude" / "agents"
    doc.mkdir(parents=True)
    (doc / "a.md").write_text("Teardown is `./rdc.sh ops down`.\nOr `./rdc.sh --dev ops down`.\n")
    found = bare_ops_remedies(tmp_path)
    assert len(found) == 3, found
    assert found[0].startswith(".ci/rediacc_ci/drills/x.py:3:")
    assert found[1].startswith(".ci/config/f.json:")
    assert found[2].startswith(".claude/agents/a.md:1:")


def test_rdc_ops_names_the_dev_config() -> None:
    assert ops_fleet.rdc_ops("up", "--basic") == "./rdc.sh --config dev ops up --basic"
    assert ops_fleet.ops_argv("down") == ["--config", "dev", "ops", "down"]
    assert not BARE_OPS.search(ops_fleet.rdc_ops("status"))


@pytest.mark.parametrize(
    ("recipe", "plan"),
    [
        (
            "VM_DSK=48 ./rdc.sh --config dev ops up --basic",
            ({"VM_DSK": "48"}, ["--config", "dev", "ops", "up", "--basic"]),
        ),
        ("./rdc.sh --config dev ops up", ({}, ["--config", "dev", "ops", "up"])),
        ("./rdc.sh ops up", None),
        ("VM_DSK=48 ./rdc.sh ops up --basic", None),
        ("./rdc.sh --config dev ops down", None),
        ("./rdc.sh --config ops up", None),
        ("./rdc.sh --config dev ops up --bogus", None),
    ],
)
def test_recipe_plan_reads_the_config_flag(recipe: str, plan: object) -> None:
    assert vm_check.recipe_plan(recipe) == plan


def test_every_mapped_fleet_recipe_names_a_config() -> None:
    fleets = json.loads((JSON_ROOT / "proof-tiers.json").read_text())["tiers"]["vm"]["fleets"]
    for name, fleet in fleets.items():
        for recipe in (fleet["up"], *fleet.get("also_up", [])):
            plan = vm_check.recipe_plan(recipe)
            assert plan is not None, (name, recipe)
            assert plan[1][:2] == ["--config", ops_fleet.OPS_CONFIG], (name, recipe)

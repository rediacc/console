"""`check:ci-test-file-orphans`, the tsx control-file route: registration data names a control, only a runner reaches it.

THE DEFECT THIS PINS, found 2026-12-10. The gate's mention route counted any non-comment line under `scripts/` as a reference, and the gate manifest (`scripts/ci-runner/manifest.ts`) with its generated projection (`gates.lock.json`) list every control file in some gate's traced `paths`. So every control was "reached" whatever happened to its runner: commenting out the one import that ran `check-account-page-docs.control.ts` left the gate at rc 0 on the real tree. The fix mirrors DATA_SOURCE in `scripts/gates/check-selftest-reachability.ts`.

Each case builds a small git repository (the mention route lists files through `git ls-files`) and points the module's REPO at it, so the real `check_script_tests` judges it with an empty registration token set: the only way in is a mention.
"""

from __future__ import annotations

import subprocess
from typing import TYPE_CHECKING

import pytest

from rediacc_ci.quality import test_file_orphans as orphans

if TYPE_CHECKING:
    import pathlib

CONTROL = "probe-subject.control.ts"
CONTROL_REL = "scripts/__tests__/" + CONTROL

# Registration data, in the shapes the real tree carries: a traced `paths` list in the manifest literal, its JSON projection, and another generated inventory.
DATA_ONLY = {
    "scripts/ci-runner/manifest.ts": (
        "export const GATES = [\n  {\n    id: 'check:other',\n    run: 'tsx scripts/gates/other.ts',\n"
        "    paths: [\n      '%s',\n    ],\n  },\n];\n" % CONTROL_REL
    ),
    "scripts/ci-runner/gates.lock.json": '[{"id": "check:other", "paths": ["%s"]}]\n' % CONTROL_REL,
    "scripts/data/inventory.json": '{"files": ["%s"]}\n' % CONTROL_REL,
}

# One real runner per case: each alone must reach the control.
RUNNERS = {
    "package.json script": (
        "package.json",
        '{\n  "scripts": {\n    "check:probe": "tsx %s"\n  }\n}\n' % CONTROL_REL,
    ),
    "SELFTESTS row": (
        "scripts/gates/check-standalone-selftests.ts",
        "const SELFTESTS = {\n  '%s': { args: [] },\n};\n" % CONTROL_REL,
    ),
    "gate import": (
        "scripts/gates/check-probe-subject.ts",
        "if (foldedControl(() => import('../__tests__/%s'))) return;\n" % CONTROL,
    ),
}


def _repo(root: pathlib.Path, files: dict[str, str]) -> pathlib.Path:
    for rel, text in {CONTROL_REL: "console.log('PASS: probe');\n", **files}.items():
        p = root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")
    subprocess.run(["git", "init", "-q", str(root)], check=True)
    subprocess.run(["git", "-C", str(root), "add", "-A"], check=True)
    return root


def _judge(monkeypatch, capsys, root: pathlib.Path):
    monkeypatch.setattr(orphans, "REPO", root)
    rc, reached = orphans.check_script_tests(set())
    return rc, reached, capsys.readouterr().out


def test_control_named_only_by_registration_data_is_an_orphan(gate, tmp_path, monkeypatch, capsys):
    root = _repo(tmp_path / "data-only", DATA_ONLY)
    rc, reached, out = _judge(monkeypatch, capsys, root)
    (gate.ok if rc == 1 else gate.no)("registration data alone gives rc 1 (got rc %d)" % rc)
    (gate.ok if reached == 0 else gate.no)("nothing counted as reached (got %d)" % reached)
    (gate.ok if CONTROL_REL in out else gate.no)("the orphan line names %s" % CONTROL_REL)
    (gate.ok if "registration data such as the gate manifest does not count" in out else gate.no)(
        "the orphan line says registration data does not count"
    )
    gate.tally_finish("registration data is not a runner")


@pytest.mark.parametrize("kind", sorted(RUNNERS))
def test_control_with_a_real_runner_stays_silent(gate, tmp_path, monkeypatch, capsys, kind):
    rel, text = RUNNERS[kind]
    root = _repo(tmp_path / "runner", {**DATA_ONLY, rel: text})
    rc, reached, out = _judge(monkeypatch, capsys, root)
    (gate.ok if rc == 0 else gate.no)(
        "a %s reaches the control: rc 0 (got rc %d)\n%s" % (kind, rc, out)
    )
    (gate.ok if reached == 1 else gate.no)("1 control reached (got %d)" % reached)
    (gate.ok if "all 1 control file(s)" in out else gate.no)(
        "the success line counts the one control"
    )
    gate.tally_finish("a %s is a runner" % kind)


def test_data_source_classification(gate):
    cases = {
        "scripts/ci-runner/manifest.ts": True,
        "scripts/ci-runner/gates.lock.json": True,
        "scripts/data/inventory.json": True,
        "package.json": False,
        "packages/www/package.json": False,
        "scripts/gates/check-standalone-selftests.ts": False,
        "scripts/ci-runner/path-trace.ts": False,
        "scripts/gen/not-package.json.ts": False,
    }
    for rel, want in cases.items():
        got = orphans.is_data_source(rel)
        (gate.ok if got is want else gate.no)(
            "is_data_source(%s) is %s (got %s)" % (rel, want, got)
        )
    gate.tally_finish("is_data_source")


def test_comment_and_untracked_mentions_do_not_reach(gate, tmp_path, monkeypatch, capsys):
    root = _repo(
        tmp_path / "weak",
        {"scripts/gates/check-probe-subject.ts": "// runs ../__tests__/%s some day\n" % CONTROL},
    )
    # Written after `git add`, so only the worktree holds it: a scratch copy must not count.
    (root / "scripts" / "gates" / "scratch.ts").write_text("import '../__tests__/%s';\n" % CONTROL)
    rc, reached, out = _judge(monkeypatch, capsys, root)
    (gate.ok if rc == 1 else gate.no)("a comment and an untracked file give rc 1 (got rc %d)" % rc)
    (gate.ok if reached == 0 else gate.no)("nothing counted as reached (got %d)" % reached)
    (
        gate.ok
        if "mentioned only in comments, by: scripts/gates/check-probe-subject.ts" in out
        else gate.no
    )("the comment-only mention is named")
    (gate.ok if "scratch.ts" not in out else gate.no)("the untracked file is not read at all")
    gate.tally_finish("weak mentions")

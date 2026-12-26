"""Discovery breadth of `.ci/rediacc_ci/quality/test_file_orphans.py`: the tsx control scan covers EVERY `scripts/**/__tests__` folder, not only `scripts/__tests__`.

The gap this pins: `scripts/gates/__tests__` and `scripts/ci-runner/__tests__` were never read, and five `*.test.ts` files there ran nowhere. Both directions: an unwired file in a nested `__tests__` folder is an orphan, a wired one is reached, and a `node_modules` copy is not a subject.
"""

from __future__ import annotations

import os
import subprocess

from rediacc_ci.quality import test_file_orphans as ORPHANS


def _tree(tmp_path, monkeypatch, files):
    for rel, text in files.items():
        p = tmp_path / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")
    subprocess.run(["git", "init", "-q"], cwd=tmp_path, check=True)
    subprocess.run(["git", "add", "-A"], cwd=tmp_path, check=True)
    monkeypatch.setattr(ORPHANS, "REPO", tmp_path)


def test_nested_tests_folder_orphan_is_reported(tmp_path, monkeypatch, capsys):
    _tree(
        tmp_path,
        monkeypatch,
        {
            "scripts/__tests__/a.control.ts": "// c\n",
            "scripts/gates/__tests__/x.test.ts": "// c\n",
            "scripts/ci-runner/__tests__/y.test.ts": "// c\n",
            "package.json": '{"scripts":{"t":"tsx scripts/__tests__/a.control.ts"}}\n',
        },
    )
    assert ORPHANS.check_script_tests({"x"})[0] == 1
    out = capsys.readouterr().out
    assert "scripts/gates/__tests__/x.test.ts" in out
    assert "scripts/ci-runner/__tests__/y.test.ts" in out
    assert "scripts/__tests__/a.control.ts\n" not in out


def test_nested_tests_folder_wired_is_reached(tmp_path, monkeypatch, capsys):
    _tree(
        tmp_path,
        monkeypatch,
        {
            "scripts/gates/__tests__/x.test.ts": "// c\n",
            "scripts/ci-runner/__tests__/y.test.ts": "// c\n",
            "scripts/gates/check-x.ts": "import './__tests__/x.test.ts'\n",
            "package.json": '{"scripts":{"t":"tsx scripts/ci-runner/__tests__/y.test.ts"}}\n',
        },
    )
    assert ORPHANS.check_script_tests({"x"})[0] == 0
    assert "all 2 control file(s)" in capsys.readouterr().out


def test_node_modules_tests_folder_is_not_a_subject(tmp_path, monkeypatch):
    _tree(
        tmp_path,
        monkeypatch,
        {
            "scripts/__tests__/a.control.ts": "// c\n",
            "scripts/node_modules/pkg/__tests__/z.test.ts": "// c\n",
        },
    )
    assert ORPHANS.script_test_dirs() == ["scripts/__tests__"]


def test_real_tree_discovers_the_nested_folders():
    dirs = ORPHANS.script_test_dirs()
    assert "scripts/gates/__tests__" in dirs
    assert "scripts/ci-runner/__tests__" in dirs


def test_esm_js_specifier_import_reaches_the_ts_control(tmp_path, monkeypatch):
    _tree(
        tmp_path,
        monkeypatch,
        {
            "scripts/gates/__tests__/x.test.ts": "// c\n",
            "scripts/gates/check-x.ts": "const m = await import('./__tests__/x.test.js');\n",
        },
    )
    assert ORPHANS.check_script_tests({"x"})[0] == 0


def test_js_specifier_without_an_import_or_for_another_file_does_not_reach(
    tmp_path, monkeypatch, capsys
):
    _tree(
        tmp_path,
        monkeypatch,
        {
            "scripts/gates/__tests__/x.test.ts": "// c\n",
            "scripts/gates/__tests__/ax.test.ts": "// c\n",
            "scripts/gates/check-x.ts": "const m = await import('./__tests__/ax.test.js');\nconst s = 'x.test.js';\n",
        },
    )
    assert ORPHANS.check_script_tests({"x"})[0] == 1
    assert "scripts/gates/__tests__/x.test.ts\n" in capsys.readouterr().out


def test_what_a_hook_run_leaves_behind_is_neither_found_nor_walked(monkeypatch, tmp_path):
    hooks = tmp_path / ".claude" / "hooks"
    state = hooks / "context" / "state"
    state.mkdir(parents=True)
    (state / "test-left-behind.py").write_text("")
    (hooks / "context" / "test-real.py").write_text("")
    (hooks / "context" / "test-dangling.py").symlink_to(tmp_path / "gone.py")
    monkeypatch.setattr(ORPHANS, "REPO", tmp_path)
    monkeypatch.setattr(ORPHANS, "SEARCH_DIRS", (".claude/hooks",))
    walked: list[str] = []
    real = os.walk

    def recorded(top):
        for step in real(top):
            walked.append(str(step[0]))
            yield step

    monkeypatch.setattr(ORPHANS.os, "walk", recorded)
    assert [p.name for p in ORPHANS.discover()] == ["test-real.py"]
    assert str(hooks) in walked
    assert str(state) not in walked

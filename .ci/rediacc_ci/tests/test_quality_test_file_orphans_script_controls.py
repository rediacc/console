"""The tsx-control half of `.ci/rediacc_ci/quality/test_file_orphans.py`: a `scripts/__tests__/*.control.ts` or `*.test.ts` that nothing runs is reported (finding #2e7e7e2c).

Both directions: a control named by a non-comment line in a `scripts/` source, by package.json or by a manifest token is reached; one mentioned nowhere, or only in a comment, is an orphan. One case plants an unwired control in the REAL tree and runs `check_script_tests` on it with the real manifest lock and the real `git grep`; the gate's entry script is not run here.
"""

from __future__ import annotations

import pathlib
import subprocess

import pytest

from rediacc_ci.quality import test_file_orphans as ORPHANS

REPO = pathlib.Path(__file__).resolve().parents[3]


@pytest.mark.parametrize(
    ("name", "expected"),
    [
        ("x.control.ts", True),
        ("x.spawn-buffer.control.ts", True),
        ("x.test.ts", True),
        ("x.control.test.ts", True),
        ("x.ts", False),
        ("control.ts", False),
        ("x.control.js", False),
    ],
)
def test_script_name_pattern_both_directions(name, expected):
    assert bool(ORPHANS.SCRIPT_NAME_RE.match(name)) is expected


def _tree(tmp_path, monkeypatch, files):
    for rel, text in files.items():
        p = tmp_path / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")
    subprocess.run(["git", "init", "-q"], cwd=tmp_path, check=True)
    subprocess.run(["git", "add", "-A"], cwd=tmp_path, check=True)
    monkeypatch.setattr(ORPHANS, "REPO", tmp_path)


def test_wired_by_selftests_table_is_reached(tmp_path, monkeypatch, capsys):
    _tree(
        tmp_path,
        monkeypatch,
        {
            "scripts/__tests__/a.control.ts": "// control\n",
            "scripts/gates/check-standalone-selftests.ts": "  'scripts/__tests__/a.control.ts': { args: [] },\n",
        },
    )
    assert ORPHANS.check_script_tests({"x"})[0] == 0
    assert "all 1 control file(s)" in capsys.readouterr().out


def test_wired_by_package_json_or_manifest_token_is_reached(tmp_path, monkeypatch):
    _tree(
        tmp_path,
        monkeypatch,
        {
            "scripts/__tests__/b.control.ts": "// control\n",
            "scripts/__tests__/c.test.ts": "// control\n",
            "package.json": '{"scripts":{"t":"tsx scripts/__tests__/b.control.ts"}}\n',
        },
    )
    assert ORPHANS.check_script_tests({"scripts/__tests__/c.test.ts"})[0] == 0


def test_unmentioned_and_comment_only_are_orphans(tmp_path, monkeypatch, capsys):
    _tree(
        tmp_path,
        monkeypatch,
        {
            "scripts/__tests__/d.control.ts": "// control\n",
            "scripts/__tests__/e.control.ts": "// control\n",
            "scripts/gates/g.ts": "// runs scripts/__tests__/e.control.ts someday\n",
        },
    )
    assert ORPHANS.check_script_tests({"x"})[0] == 1
    out = capsys.readouterr().out
    assert "scripts/__tests__/d.control.ts" in out
    assert "scripts/__tests__/e.control.ts" in out


def test_zero_discovered_is_a_failure(tmp_path, monkeypatch, capsys):
    _tree(tmp_path, monkeypatch, {"scripts/gates/g.ts": "x\n"})
    assert ORPHANS.check_script_tests({"x"})[0] == 1
    assert "ZERO control files" in capsys.readouterr().out


def test_real_tree_manifest_and_grep_flag_a_planted_control(tmp_path, monkeypatch, capsys):
    """The real lock and the real `git grep` over the real tree, on a plant in a private directory (a plant in scripts/__tests__ would race the sibling test that runs the whole gate under xdist)."""
    rel_dir = ".ci/cache/orphan-plant-%d" % id(tmp_path)
    plant_dir = REPO / rel_dir
    plant_dir.mkdir(parents=True)
    try:
        (plant_dir / "zz-orphan-plant.control.ts").write_text("// planted\n", encoding="utf-8")
        monkeypatch.setattr(ORPHANS, "SCRIPT_TEST_DIRS", (rel_dir,))
        toks = ORPHANS.manifest_tokens()
        assert toks
        assert ORPHANS.check_script_tests(toks)[0] == 1
        assert "zz-orphan-plant.control.ts" in capsys.readouterr().out
        (plant_dir / "zz-orphan-plant.control.ts").unlink()
        (plant_dir / "zz-orphan-plant.control.ts").write_text("// planted\n", encoding="utf-8")
        monkeypatch.setattr(ORPHANS, "SCRIPT_TEST_DIRS", ("scripts/__tests__",))
        # the same real tree, no plant: every control but the one lease 309 wires is reached
        out = ORPHANS.check_script_tests(toks)
        assert "zz-orphan-plant" not in capsys.readouterr().out
        assert out[1] >= 20
    finally:
        for f in plant_dir.glob("*"):
            f.unlink()
        plant_dir.rmdir()


def test_a_longer_name_that_contains_the_basename_does_not_reach_it(tmp_path, monkeypatch, capsys):
    """`buffer.control.ts` is a substring of `git-listing-maxbuffer.control.ts`; mentioning the longer file does not wire the shorter one."""
    _tree(
        tmp_path,
        monkeypatch,
        {
            "scripts/__tests__/buffer.control.ts": "// control\n",
            "scripts/__tests__/git-listing-maxbuffer.control.ts": "// control\n",
            "scripts/gates/g.ts": "run('scripts/__tests__/git-listing-maxbuffer.control.ts')\n",
        },
    )
    assert ORPHANS.check_script_tests({"x"})[0] == 1
    out = capsys.readouterr().out
    assert "scripts/__tests__/buffer.control.ts" in out


@pytest.mark.parametrize(
    "line",
    [
        "run('scripts/__tests__/buffer.control.ts')",
        "tsx scripts/__tests__/buffer.control.ts --flag",
        '"buffer.control.ts"',
        "buffer.control.ts",
    ],
)
def test_an_exact_mention_still_reaches_it(tmp_path, monkeypatch, line):
    _tree(
        tmp_path,
        monkeypatch,
        {"scripts/__tests__/buffer.control.ts": "// control\n", "scripts/gates/g.ts": line + "\n"},
    )
    assert ORPHANS.check_script_tests({"x"})[0] == 0


def test_a_reference_suffix_widening_is_pinned_both_ways(tmp_path, monkeypatch):
    """`.mjs` and `.mts` callers count as references to a test file; a `.txt` mention does not."""
    _tree(
        tmp_path,
        monkeypatch,
        {
            ".ci/scripts/run.mjs": "import 'test_alpha.py'\n",
            ".ci/scripts/run.mts": "import 'test_beta.py'\n",
            ".ci/scripts/notes.txt": "test_gamma.py\n",
        },
    )
    assert ORPHANS.referencing_files("test_alpha.py") == [".ci/scripts/run.mjs"]
    assert ORPHANS.referencing_files("test_beta.py") == [".ci/scripts/run.mts"]
    assert ORPHANS.referencing_files("test_gamma.py") == []


def test_script_test_dirs_never_descends_into_node_modules(tmp_path, monkeypatch):
    """The walk prunes node_modules instead of listing it and discarding the matches (d74c767c.2)."""
    _tree(
        tmp_path,
        monkeypatch,
        {
            "scripts/a/__tests__/x.control.ts": "// c\n",
            "scripts/node_modules/pkg/__tests__/y.test.ts": "// c\n",
            "scripts/node_modules/pkg/deep/z.ts": "// c\n",
        },
    )
    visited = []
    real_walk = ORPHANS.os.walk

    def spy(top, *a, **k):
        for cur, subdirs, files in real_walk(top, *a, **k):
            visited.append(cur)
            yield cur, subdirs, files

    monkeypatch.setattr(ORPHANS.os, "walk", spy)
    dirs = ORPHANS.script_test_dirs()
    assert "scripts/a/__tests__" in dirs
    assert not any("node_modules" in d for d in dirs)
    assert visited
    assert not any("node_modules" in v for v in visited)


def test_failed_js_listing_is_unchecked_not_empty(monkeypatch):
    """A git failure on the `.js` specifier lookup reports None (UNCHECKED), not an empty reference list (b26b94c2.1)."""

    def fake(name, _ref_dirs=None):
        return [] if name.endswith(".ts") else None

    monkeypatch.setattr(ORPHANS, "referencing_files", fake)
    assert ORPHANS.mention_reach(pathlib.Path("x/a.control.ts"), "x/a.control.ts") is None

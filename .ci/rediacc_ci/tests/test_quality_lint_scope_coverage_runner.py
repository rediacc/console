"""lint_scope_coverage.biome_count runs the local biome binary directly, resolved against an absolute root.

Two regressions pinned here: a RELATIVE root made the spawn fail, because `subprocess.run(cwd=root)` resolves a relative executable path after the chdir (review a14f2217.1); and the probe going back through `npx`, whose `sh -c` single string is refused over 128 KiB (a14f2217.2).
"""

from __future__ import annotations

import json
import os
import stat
from typing import TYPE_CHECKING

from rediacc_ci.quality import lint_scope_coverage as lsc

if TYPE_CHECKING:
    import pathlib

    import pytest


def _fake_biome(root: pathlib.Path) -> None:
    binary = root / "node_modules" / ".bin" / "biome"
    binary.parent.mkdir(parents=True)
    binary.write_text('#!/bin/sh\necho "Checked $(($# - 2)) files in 1ms."\n', encoding="utf-8")
    binary.chmod(binary.stat().st_mode | stat.S_IXUSR)


def test_a_relative_root_still_finds_and_runs_the_local_binary(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _fake_biome(tmp_path / "proj")
    monkeypatch.chdir(tmp_path)
    assert lsc.biome_count("proj", ["a.ts", "b.ts"]) == 2


def test_a_whole_tree_argument_list_over_128_kib_runs(tmp_path: pathlib.Path) -> None:
    _fake_biome(tmp_path)
    args = ["packages/some/long/path/%05d.ts" % n for n in range(4000)]
    assert sum(len(a) + 1 for a in args) > 128 * 1024
    assert lsc.biome_count(str(tmp_path), args) == 4000
    assert os.path.isfile(tmp_path / "node_modules" / ".bin" / "biome")


def test_an_exempt_file_is_also_outside_biome_includes() -> None:
    """A file exempted from the coverage gate because biome would flag it must be negated in biome.json too (review 66875fa4.1): the exemption alone silences only the gate."""
    root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
    with open(os.path.join(root, "biome.json")) as fh:
        includes = json.load(fh)["files"]["includes"]
    negated = {i[1:] for i in includes if i.startswith("!")}
    for suffix in lsc.BIOME_EXEMPT_SUFFIX:
        # A suffix naming one repo-relative file (no leading "." or "/") must be negated by that path; the extension and directory-tail forms match by pattern.
        if not suffix.startswith((".", "/")):
            assert suffix in negated, f"{suffix} is exempt but biome.json does not negate it"

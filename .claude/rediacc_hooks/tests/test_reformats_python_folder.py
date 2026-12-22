"""Review bcfcf141.1: only the toolchain's own bin directory holds wrappers `ruff format` cannot rewrite."""

import pathlib
import sys
import types

import pytest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import shellscan

BASH = '#!/usr/bin/env bash\nexec python3 -m pytest "$@"\n'
RUN = types.SimpleNamespace(argv=["format", "pytest"], xargv=())


@pytest.mark.parametrize(
    ("folder", "kept"),
    [
        (".ci/cache/toolchain/uv-tools/bin", True),
        ("x.ci/cache/toolchain/uv-tools/bin", False),
        ("elsewhere/bin", False),
    ],
)
def test_only_the_toolchain_folder_vouches_for_a_wrapper(tmp_path, folder, kept):
    target = tmp_path / folder / "pytest"
    target.parent.mkdir(parents=True)
    target.write_text(BASH, encoding="utf-8")
    assert shellscan.reformats_python(RUN, str(target), BASH.encode()) is kept

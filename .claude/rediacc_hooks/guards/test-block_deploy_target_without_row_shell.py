#!/usr/bin/env python3
"""Control harness for block_deploy_target_without_row_shell, the shell half of block_deploy_target_without_row (agent/plans/PLAN-cloud-inventory.md DI6).

The world and the rows are `test-block_deploy_target_without_row.py`'s `SHELL`, imported so the two halves are judged against one scratch checkout; this file runs the shell rows alone, both directions with a floor of four each way, then plants the guard's DEFECT, which must turn at least one case.

    test-block_deploy_target_without_row_shell.py
"""

import importlib.util
import pathlib
import sys

import _hookpath

from rediacc_hooks.guards import _edit_suite

_SPEC = importlib.util.spec_from_file_location(
    "deploy_target_edit_suite",
    pathlib.Path(__file__).with_name("test-block_deploy_target_without_row.py"),
)
if _SPEC is None or _SPEC.loader is None:
    raise ImportError("test-block_deploy_target_without_row.py cannot be loaded beside this suite")
EDIT_SUITE = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(EDIT_SUITE)
_ = _hookpath


def main():
    style = _edit_suite.Style(says="BLOCKED", width=60, rc=True)
    return _edit_suite.finish(
        _edit_suite.judge("block_deploy_target_without_row_shell", EDIT_SUITE.SHELL, style)
    )


if __name__ == "__main__":
    sys.exit(main())

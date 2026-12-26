#!/usr/bin/env python3
"""Run `rediacc_ci.quality.bao_map` by path, so the generated-artifacts registry names a tracked file for its commit-time check and its generator rather than an `env PYTHONPATH=.ci` prefix the scratch checkout of a commit cannot run.

The gate itself is `check:ci-bao-map`, which runs the module directly; this file is the path form of the same command, and `--write` regenerates the map and the policies.
"""

import sys

import _cipath
import _gate_args
from rediacc_ci.quality import bao_map

if __name__ == "__main__":
    _gate_args.parse("check_bao_map.py", sys.argv[1:], switches=("--selftest", "--write"))
    raise SystemExit(bao_map.main(sys.argv[1:]))

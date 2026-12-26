#!/usr/bin/env python3
"""Run `rediacc_ci.quality.no_dev_keys` by path (PLAN-first-release-checks K6)."""

import sys

import _cipath
import _gate_args
from rediacc_ci.quality import no_dev_keys

if __name__ == "__main__":
    _gate_args.parse("check_no_dev_keys.py", sys.argv[1:])
    raise SystemExit(no_dev_keys.main())

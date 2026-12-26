"""Render the fake company acme's account config through onboarding's generator, for boot-matrix-enterprise.test.ts.

Prints one JSON object: `config` (the [vars] and the binding names, the shape check:ci-config-parity reads) and `secrets` (the names a company Worker's secret push carries). Run from the repo root with PYTHONPATH=.ci.
"""

from __future__ import annotations

import importlib
import importlib.util
import json
import pathlib
import sys
import tomllib

REPO = pathlib.Path(__file__).resolve().parents[4]
COMPANY = "acme"
REGION = "eu"
D1_ID = "00000000-0000-4000-8000-000000000000"
COMPANY_ID = "c0123456789abcdef"


def main() -> int:
    spec = importlib.util.spec_from_file_location(
        "_rediacc_paths", REPO / ".ci" / "rediacc_ci" / "paths.py"
    )
    if spec is None or spec.loader is None:
        raise ImportError("cannot load the bootstrap module")
    paths = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(paths)
    paths.on_sys_path(REPO / ".ci" / "scripts" / "quality")
    parity = importlib.import_module("check_config_parity")
    configs = importlib.import_module("rediacc_ci.enterprise.configs")
    secrets = importlib.import_module("rediacc_ci.enterprise.secrets")
    out = configs.generate(COMPANY, REGION, D1_ID, company_id=COMPANY_ID, root=REPO)
    doc = {
        "config": parity.shape(tomllib.loads(out.account)),
        "secrets": [*secrets.PAYLOAD_KEYS, secrets.EXECUTOR_PUBLIC],
    }
    sys.stdout.write(json.dumps(doc) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""Decide whether this push or pull request changed what the phone apps are built from.

The answer feeds `mobile_changed`, which runs ci-mobile.yml from ci.yml. A push to main is asked as well, unlike in renet_changed: that run publishes the builds which the download page lists. The range and its fail-open rule are renet_changed's.

packages/mobile/src/__tests__/build-triggers.test.ts holds that every file outside packages/mobile which the app imports stands in PATHS.
"""

from __future__ import annotations

import sys

from rediacc_ci.ci import renet_changed

PATHS = (
    "packages/mobile",
    "packages/shared/src/config/well-known.generated.ts",
    "packages/shared/src/i18n/types.ts",
    ".github/workflows/ci-mobile.yml",
    ".ci/rediacc_ci/setup/mobile_toolchain.py",
    ".ci/rediacc_ci/testrun/ios_sim_smoke.py",
    ".ci/rediacc_ci/deploy/upload_mobile_to_r2.py",
)


def decide(event: str, before_sha: str, base_sha: str) -> bool:
    return renet_changed.range_decides(
        event, before_sha, base_sha, lambda base: renet_changed.moved(base, *PATHS)
    )


def main() -> int:
    event, before, base, _ref, _default = renet_changed.event_from_env()
    return renet_changed.answer("a source of the phone apps", decide(event, before, base))


if __name__ == "__main__":
    sys.exit(main())

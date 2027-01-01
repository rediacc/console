"""Port of `.ci/scripts/release/check-stable-manifest.sh`.

Reads the live stable CLI manifest and decides whether it already matches `EDGE_VERSION`. A missing stable manifest is not an error (the very first promotion has nothing to compare against), so `STABLE_VERSION` stays empty
and `same=false`.

SHELLS OUT TO THE REAL `curl`, same reasoning as the `check_edge_manifest` sibling: the twin's URL is a hardcoded literal with no override hook, so parity is proved by putting a fake `curl` first on PATH for both sides, never the real `releases.rediacc.com`.

REWORDED, NOT BYTE-IDENTICAL, on the missing-env-var paths only; see the `check_edge_manifest` sibling's module docstring for why.

AN UNSIGNED STABLE MANIFEST IS NEVER CURRENT (box UM2 of agent/plans/PLAN-fu-signed-updates.md). `same=true` needs a stable manifest that names `EDGE_VERSION` AND verifies against the pinned release-manifest key (`rediacc_ci.release.sign_manifest.verify_data`). One that names the version but is unsigned, carries a signature that does not verify, or differs from its signed payload gets `same=false` and a stderr line naming why, so the promotion runs and replaces it with the signed edge manifest. The refusal does not stop the run: stable only ever becomes signed through a promotion that runs this check first, so an exit 1 here would hold the first signed promotion back for good. The twin answered `same=true` for any matching version, so the differential tests pin this divergence. `manifest_version` still reads the version of any manifest, signed or not, for the callers that only need the number.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys

from rediacc_ci.release import sign_manifest
from rediacc_ci.well_known import RELEASES_ORIGIN

SELF = "rediacc_ci.release.check_stable_manifest"
MANIFEST_URL = RELEASES_ORIGIN + "/cli/stable/manifest.json"


def _require(name: str) -> str:
    value = os.environ.get(name)
    if not value:
        print(f"{SELF}: {name} must be set", file=sys.stderr)
        raise SystemExit(1)
    return value


def manifest_version(text: str) -> str:
    """The `version` a stable manifest's text names: "" for empty text (no manifest yet), "null" for a manifest without one. Raises `json.JSONDecodeError` on text that is not JSON. `check_soak_period.in_walk` reads both non-versions as "stable is unknown"."""
    if not text.strip():
        return ""
    value = json.loads(text).get("version")
    return "null" if value is None else value


def main(argv: list[str]) -> int:
    del argv
    output_path = _require("GITHUB_OUTPUT")
    edge_version = _require("EDGE_VERSION")

    proc = subprocess.run(
        ["curl", "-sf", MANIFEST_URL],
        capture_output=True,
        text=True,
        check=False,
    )
    manifest_text = proc.stdout if proc.returncode == 0 else ""

    try:
        stable_version = manifest_version(manifest_text)
    except json.JSONDecodeError:
        return 1  # silent abort, same reasoning as check_edge_manifest.py

    refusal = ""
    if stable_version == edge_version:
        try:
            sign_manifest.verify_text(manifest_text)
        except sign_manifest.ManifestError as exc:
            refusal = str(exc)

    with open(output_path, "a", encoding="utf-8") as fh:
        fh.write(f"version={stable_version}\n")
        if stable_version == edge_version and not refusal:
            print(f"Edge and stable are the same version ({stable_version}), skipping")
            fh.write("same=true\n")
        else:
            if refusal:
                print(
                    f"{SELF}: stable names {stable_version}, but its manifest is refused ({refusal}); "
                    "the promotion replaces it",
                    file=sys.stderr,
                )
            fh.write("same=false\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

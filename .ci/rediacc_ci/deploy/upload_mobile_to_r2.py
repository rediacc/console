"""Publish the unsigned mobile test builds to R2 (PLAN-ai-security-fixes-mobile, Design J7, box MO8).

    PYTHONPATH=.ci python3 -m rediacc_ci.deploy.upload_mobile_to_r2 [--dry-run] <file>...

Each file is one of the three published names in `ARTIFACTS` (the debug APK, the unsigned AAB and the zipped iOS simulator `.app`). For each one a `<file>.sha256` is written beside it in the `sha256sum` format (`<hex>  <name>`), and both go to `mobile/edge/` in the releases bucket with the mutable cache policy, the same prefix shape as `cli/<channel>/`. The www downloads page reads the `.sha256` files at build time (packages/www/src/utils/mobile-builds.ts), so no manifest is shared between the Android and the iOS workflow and neither can overwrite the other's entry.

The builds are unsigned and carry no version: `mobile/edge/` always holds the build of the last main commit that changed packages/mobile, which is what the two `ci-mobile-*.yml` workflows run on. A name outside `ARTIFACTS` is refused before anything is uploaded, so a renamed build output fails the publish rather than landing beside a stale file the page still links.
"""

from __future__ import annotations

import hashlib
import os
import sys

from rediacc_ci import log
from rediacc_ci.core import awscli
from rediacc_ci.deploy.upload_to_r2 import CACHE_CONTROL_MUTABLE, cp_argv, releases_bucket

PREFIX = "mobile/edge"

# The published names; packages/www/src/utils/mobile-builds.ts lists the same three.
ARTIFACTS = (
    "rediacc-android-debug.apk",
    "rediacc-android-unsigned.aab",
    "rediacc-ios-simulator.zip",
)


class PublishError(Exception):
    """A refusal the caller prints."""


def sha256_of(path: str) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def checksum_line(path: str) -> str:
    """The `sha256sum` line for `path`: hex, two spaces, the base name, newline."""
    return "%s  %s\n" % (sha256_of(path), os.path.basename(path))


def check_files(files: list[str]) -> None:
    if not files:
        raise PublishError("no files given; expected one or more of %s" % ", ".join(ARTIFACTS))
    for path in files:
        name = os.path.basename(path)
        if name not in ARTIFACTS:
            raise PublishError(
                "%s is not a published mobile build name (%s)" % (name, ", ".join(ARTIFACTS))
            )
        if not os.path.isfile(path) or os.path.getsize(path) == 0:
            raise PublishError("%s is missing or empty" % path)


def plan(files: list[str], bucket: str, endpoint: str) -> list[list[str]]:
    """Write each `.sha256` and return the upload argvs: every build first, then its checksum, so a reader never sees a checksum for a file that is not there yet."""
    check_files(files)
    calls = []
    for path in files:
        sums = path + ".sha256"
        with open(sums, "w", encoding="utf-8") as handle:
            handle.write(checksum_line(path))
        for src in (path, sums):
            dest = "s3://%s/%s/%s" % (bucket, PREFIX, os.path.basename(src))
            calls.append(cp_argv(src, dest, endpoint, CACHE_CONTROL_MUTABLE))
    return calls


def main(argv: list[str]) -> int:
    printer = log.Logger()
    dry_run = "--dry-run" in argv
    files = [a for a in argv if a != "--dry-run"]
    endpoint = os.environ.get("CLOUDFLARE_R2_ENDPOINT", "")
    if not dry_run and endpoint == "":
        printer.emit("error", "CLOUDFLARE_R2_ENDPOINT is not set")
        return 1
    try:
        calls = plan(files, releases_bucket(), endpoint)
    except (PublishError, OSError) as exc:
        printer.emit("error", "mobile publish: %s" % exc)
        return 1
    for call in calls:
        printer.emit(
            "info", "%s %s -> %s" % ("would upload" if dry_run else "upload", call[3], call[4])
        )
        if dry_run:
            continue
        status = awscli.run(call).returncode
        if status != 0:
            printer.emit("error", "aws s3 cp %s failed (rc=%d)" % (call[3], status))
            return status
    for path in files:
        with open(path + ".sha256", encoding="utf-8") as handle:
            printer.emit("info", handle.read().strip())
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

"""Publish an edge release, or promote edge to stable, from the local machine (box W2-B of agent/plans/PLAN-local-release.md; the stable path is box S7 of agent/plans/PLAN-retire-nightlies-and-mentions.md).

    npm run release:local -- --channel edge [--dry-run] [--workers-only [--regions eu,us] [--branch-release]]
    RELEASE_ASKED=ASKED:<YYYY-MM-DDTHH:MM>Z npm run release:local -- --channel stable [--dry-run]

npm consumes a `--dry-run` placed before `--`, so the flag goes after it: `npm run release:local -- --channel edge --dry-run`.

EDGE ONLY. Public eu/us/asia run on ONE shared Worker set (`account-<r>`, `proxy-<r>` and `signer-<r>` per region at `<r>.rediacc.cloud`, plus `www`; ENVIRONMENT=edge, regions.json; PLAN-product-domain-rename ruling 5), so an edge run is what deploys public production. cd-release-edge.yml keeps releasing edge on merge, so this entry is a second edge path, and the two share the release lock: the R2 sentinel `cli/v<V>/.released` and the tag and R2 manifest check of `check_existing_release`.

STABLE IS A PROMOTION, AND IT ALWAYS ASKS. Stable is the CLI channel the Enterprise company Workers ride through rings (PLAN-enterprise-isolation ruling 12). The operator's answer to Q1 of PLAN-retire-nightlies-and-mentions (2026-11-16, "also allow release:local for stable") lifted the 2026-10-27 refusal, so `--channel stable` is a second promotion path beside the cd-release-stable.yml dispatch. It refuses before reading anything, the dry run included, unless its environment carries `RELEASE_ASKED=ASKED:<YYYY-MM-DDTHH:MM>Z`; block_unasked_release proves that minute against the operator's answer before the run starts. It cuts, builds, seals and tags nothing and takes none of `--workers-only`, `--regions`, `--branch-release` or `--commit`: `STABLE_STEPS` reads the live edge version (`cli/edge/manifest.json`), runs `local_gates --channel stable` (the stable soak gate: tagged, sealed, an edge record with smoke_rc 0, SOAK_DAYS old), refuses when a merged PR labelled `rollback` landed since the edge tag, then does what the promote job of cd-release-stable.yml does in the same order: `promote_r2_to_stable`, the Docker `:<V>` to `:stable` retags of renet and rdc, `verify_stable_endpoints`, and `mark_production` last, since it claims the version is live. Its dry run reads the edge record through the public releases origin, so the soak is judged with no secret.

`--workers-only` deploys those shared edge Workers (www, and per region the signer, account and proxy) from the release clone of HEAD, at the version `cli/edge/manifest.json` names; it cuts, builds, seals, tags and publishes no CLI.

`--branch-release` (operator ruling ASKED:2026-11-13T05:02Z), valid only with `--channel edge --workers-only`, deploys those Workers from a pushed branch head rather than from origin/main: the origin-main gate admits a HEAD that is the tip of a branch on origin and descends from a freshly fetched origin/main (`local_gates.branch_release_refusals`), and every other gate runs unchanged. The run refuses before anything else, the dry run included, unless its environment carries `RELEASE_ASKED=ASKED:<YYYY-MM-DDTHH:MM>Z`; block_unasked_release proves that minute against the operator's answer before a real run starts. The Worker never claims a version it does not match: what it reports (www's `APP_VERSION`, and the smoke's `VERSION`) is `<live version>+<branch>.<sha8>`, semver build metadata. The deploy records, the proxy and the executor artifacts keep the live version itself, since that is the release whose executor artifacts are staged and the X.Y.Z `deploy_record` accepts. The release record carries `branch_release`, `branch`, `head_sha`, `asked` and `app_version`.

THE LAUNCH FORM. The npm script runs exactly the shape `release_run.entry_refusal` admits (.claude/rediacc_hooks/git/release_run.py, THE ENTRY INVOCATION): `PYTHONPATH="$PWD/.ci" PYTHONPYCACHEPREFIX=/dev/null /usr/bin/python3 -P -s -m rediacc_ci.release.local`. A real run refuses before anything else when this process is not that entry, because the release-run record it writes later would be refused anyway.

ONE DECLARATIVE TABLE. `STEPS` lists every step once: an id, a section, the bws profiles it runs under (none for most), an argv, and whether it can fail. `plan()` expands the per-region rows over the regions and keeps the `workers` rows only under `--workers-only` (plan decision 3). The sections, in order: version, gates, builds (in the release clone, each timed), assist (the local-release-assist dispatch), stage, seal (the sentinel, then the tag at once), publish, deploy (the Worker deploys, each account deploy behind `order.account_refusal` and each with a deploy record), smoke, release (tag-and-release), record.

THE LOCK HOLDS THROUGH THE RUN. The gates judge it once; a concurrent CD edge release can still seal or tag the same version while this run builds. So `lock-check` (the gates' own `local_gates.lock_refusals`, live) runs again before the first stage write and immediately before the seal, and a version taken mid-run stops the run before anything is published.

`can_fail` IS READ AFTER THE SEAL. Every step before the seal may fail and nothing sealed is left behind. After the seal, a failure that leaves `cli/v<V>/.released` with no tag `v<V>` is the CD run 37749637824 case, so the seal and the tag rows carry `can_fail=False`: the tag immediately follows the seal, and every step that can fail after the seal comes after the tag. A `can_fail=False` row is retried with backoff (`RETRY_BACKOFF`) before the run stops, which narrows the window and does not close it: a tag that still fails leaves the version sealed and untagged, and `sealed_untagged` then prints SEALED WITHOUT A TAG with the one recovery command. `test_release_local.py` and the local-release phase of `rediacc_ci.security.ci_workflow_invariants` (`npm run check:ci-workflow-invariants`) pin those invariants.

THE TAG IS THREE ROWS, ONE UNIT. The git-level pre-push hook admits the tag push only by the exact object id the release-run record lists, and an annotated tag's object id does not exist until the tag is made. So `tag-create` makes the local tag in the clone (`rediacc_ci.release.tag --create-only`, whose only stdout line is the oid), `tag-record` re-writes the release-run record (same run id and path, so REDIACC_RELEASE_RUN is unchanged) with `(clone, origin, refs/tags/v<V>, oid)`, and `tag-push` pushes `refs/tags/v<V>` only while it is still that oid (`--push-oid`). The record is first written with no push at all.

THE ASSIST (ops-local-release-assist.yml, THE R2 CONTRACT in its header). As soon as the keyed renet set exists, `assist-stage-in` empties `staging/local-release/v<V>/` in WK_RELEASES_BUCKET (a stale `.complete` of an earlier attempt must never be read as this run's) and uploads `private-bin/` with `checksums.sha256`, every embedded renet checked against it first; then `assist-dispatch` starts the workflow while the other builds run. `assist-fetch` waits for `cli/.complete`, takes its run id only when the marker names this sha exactly and `gh run view` shows that id is this workflow on this sha, stops early when a dispatch of this sha created since the dispatch completed red, fetches the four SEAs into dist/cli (so SHA256SUMS covers them) and checks each against its `.sha256`. `assist-clean` removes the prefix at the end of stage, and `assist-clean-on-stop` (an `on_failure` row armed by `assist-stage-in`) removes it when the run stops anywhere after the stage-in, after `assist-cancel-on-stop` (armed by `assist-dispatch`) has cancelled this attempt's assist if it is still in flight. A marker whose run was created before this attempt's dispatch is an earlier attempt's, and `assist-fetch` waits past it.

PROVENANCE (plan decision 6). Sigstore needs the GitHub OIDC identity, so `provenance` writes `dist/cli/SHA256SUMS` over every Release asset (`create_github_release.release_assets`: `dist/cli/**` and `dist/packages/**`) and its armoured detached signature `dist/cli/SHA256SUMS.asc`, made with the release GPG key of the `release-local` profile in a throwaway GNUPGHOME. Both ride the GitHub Release, whose asset set is `dist/cli/**`.

NO SECRET IN THIS PROCESS. A credentialed step runs as a child `PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env exec --profile <p> -- ...`, so values live only in that child's environment. A step that needs a store name under another spelling (`binds`, the `STORE > LOCAL` grammar of secret-supply.json) or the operator's GitHub token (`gh_env`, read from `gh auth token`) runs its command through the `_bind` verb of this module INSIDE that child. `_bind` reads no store: STORE must be declared by one of the step's profiles, which bound it, and `_bind` only copies it to LOCAL, so `check:ci-secret-supply` knows every vault entry a release reads. That is how the www Worker gets the unsuffixed `AWS_SES_ACCESS_KEY_ID` / `AWS_SES_SECRET_ACCESS_KEY` it reads while the store holds only the regional pairs: the EU pair is bound under the unsuffixed names for that one child, as cd-deploy-worker.yml does. Every push (the tag, the tap, the Release) uses the session's GitHub token through gh: the clone's credential helper is `gh auth git-credential`, and `GITHUB_PAT` / `GH_TOKEN` come from `gh auth token`. No App token.

`--dry-run` resolves the version and runs the gates read-only, then prints every step with its profiles and the key NAMES they bind. It reads no secret value and writes nothing: the gates' fetch becomes `git ls-remote`, the release lock reads the public sentinel URL and `git ls-remote --tags`, the release clone is not made (named as not judged), and no record is written. It exits 1 naming each refusal, else 0.

A REAL RUN, after the gates admit: the release clone's `origin` is pointed at the real remote (it was cloned from this checkout) with gh as its credential helper, the release-run record is written through `release_run.write_release_run` and exported as REDIACC_RELEASE_RUN to every child, then the steps run in order, each timed. On a failure the run stops; the `on_failure` rows of an armed region (the deploy rollback) and the `always` rows (the deploy records, the release record) still run. The release record (every step's id, rc and wall seconds, for L1's timing comparison) is written to R2 once at `release-records/v<V>/edge/run-<id>.json`, and on a full release also at `release-records/v<V>/edge.json` (`edge_record_key`), the key `local_gates` (the stable soak) and `rings_run` (bench and the fast tier) read. `record_document` is that record's one schema; a CD edge release writes the same document through `cd_edge_record`.
"""

from __future__ import annotations

import argparse
import dataclasses
import datetime
import hashlib
import importlib.util
import json
import os
import pathlib
import re
import shlex
import shutil
import subprocess
import sys
import tempfile
import time
import uuid
from collections.abc import Callable, Sequence
from typing import Any

from rediacc_ci import paths
from rediacc_ci import proc as child_proc
from rediacc_ci.core import awscli, bws_env, gh_retry
from rediacc_ci.deploy import deploy_record
from rediacc_ci.release import cache_prune, create_github_release, local_gates, order

SELF = "rediacc_ci.release.local"
CHANNEL = "edge"
STABLE = "stable"
CHANNELS = (CHANNEL, STABLE)
# Every stable run asks, the dry run included (PLAN-retire-nightlies-and-mentions S7: "keeping RELEASE_ASKED required for every stable run").
STABLE_ASK_REFUSAL = (
    "--channel stable promotes the CLI channel Enterprise company Workers ride through rings, so "
    "every stable run, the dry run included, needs RELEASE_ASKED=ASKED:<YYYY-MM-DDTHH:MM>Z naming "
    "the operator's answer"
)
STABLE_USAGE = (
    "--workers-only, --regions, --branch-release and --commit apply to --channel edge only"
)
# The Docker images cd-release-stable.yml retags `:<V>` -> `:stable`.
STABLE_IMAGES = ("renet", "rdc")
ROLLBACK_LABEL = "rollback"
SECTIONS = (
    "version",
    "gates",
    "builds",
    "assist",
    "stage",
    "seal",
    "publish",
    "deploy",
    "smoke",
    "release",
    "record",
)
STABLE_SECTIONS = ("version", "gates", "promote", "verify")
RETRIES_NO_FAIL = 3
# Seconds slept before the 2nd and 3rd attempt of a `can_fail=False` row: a transient remote or R2 error gets time to clear.
RETRY_BACKOFF = (5.0, 20.0)
RECORD_PREFIX = "release-records/v%s/edge"
ASK_ENV = "RELEASE_ASKED"
BRANCH_RELEASE_USAGE = "--branch-release applies to --channel edge --workers-only only"
ASSIST_WORKFLOW = "ops-local-release-assist.yml"
ASSIST_NAME = "Local Release Assist"
# ops-local-release-assist.yml THE R2 CONTRACT: one prefix in WK_RELEASES_BUCKET, private-bin/ in, cli/ out, cli/.complete last.
ASSIST_PREFIX = "staging/local-release/v%s"
ASSIST_SEAS = ("rdc-mac-arm64", "rdc-mac-x64", "rdc-win-x64.exe", "rdc-win-arm64.exe")
# The file list of ci-build-renet.yml's `renet-binaries-<sha>` artifact, which the assist's SEA builds read.
ASSIST_BIN_GLOBS = (
    "renet-linux-*",
    "renet-darwin-*",
    "renet-windows-*",
    "criu-linux-*",
    "rsync-linux-*",
    "zot-linux-*",
    "k3s-linux-*",
    "csiprovisioner-linux-*",
    "csisnapshotter-linux-*",
    "snapshotcontroller-linux-*",
    "renet-go-licenses.csv",
    "checksums.sha256",
)
# The renet binaries the four SEAs embed; each must be in checksums.sha256 and match it before anything is staged.
ASSIST_RENET = tuple(
    "renet-%s-%s%s" % (goos, arch, ".exe" if goos == "windows" else "")
    for goos in ("linux", "darwin", "windows")
    for arch in ("amd64", "arm64")
)
CLONE_REL = ".ci/cache/release"
WELL_KNOWN_REL = ".ci/config/well-known.env"
REGIONS_REL = "regions.json"
SUMS_NAME = "SHA256SUMS"
# The tools a run needs before its first step (plan risk R4). nfpm is fetched by its own stage step.
PREREQS = {
    "full": ("git", "docker", "gh", "npm", "node", "gpg", "aws"),
    "workers": ("git", "gh", "npm", "aws"),
    "stable": ("git", "gh", "docker", "aws", "curl", "jq"),
}
GH_CREDENTIAL = 'git config credential.helper "" && git config --add credential.helper "!gh auth git-credential"'

PY = ("python3", "-m")


@dataclasses.dataclass(frozen=True)
class Step:
    """One row of the release table. `argv` and `env` values are templates over the run context (`{version}`, `{sha}`, `{region}`, ...)."""

    id: str
    section: str
    argv: tuple[str, ...]
    profiles: tuple[str, ...] = ()
    can_fail: bool = True
    env: tuple[tuple[str, str], ...] = ()
    binds: tuple[str, ...] = ()
    gh_env: tuple[str, ...] = ()
    cwd: str = "clone"
    per_region: bool = False
    workers: bool = False
    kind: str = "run"
    capture: str = ""
    rc_as: str = ""
    always: bool = False
    on_failure: bool = False
    arm: str = ""
    readonly: bool = False
    # Under --dry-run a red row is a note and not a refusal: only the real run needs it green.
    release_only: bool = False

    def for_region(self, region: str) -> Step:
        def sub(text: str) -> str:
            return text.replace("{region}", region)

        return dataclasses.replace(
            self,
            id="%s-%s" % (self.id, region),
            argv=tuple(sub(a) for a in self.argv),
            env=tuple((k, sub(v)) for k, v in self.env),
            arm=sub(self.arm),
            per_region=False,
        )


# The store names the www Worker secrets read under another spelling (cd-deploy-worker.yml `Set Worker secrets`).
WWW_BINDS = (
    "AWS_SES_ACCESS_KEY_ID_EU > AWS_SES_ACCESS_KEY_ID",
    "AWS_SES_SECRET_ACCESS_KEY_EU > AWS_SES_SECRET_ACCESS_KEY",
    "AWS_SES_REGION_EU > AWS_SES_REGION",
)
TURNSTILE = ("TURNSTILE_SITE_KEY > VITE_TURNSTILE_SITE_KEY",)
# The www pages build reads the same widget's site key under Astro's public spelling; seven www forms render no widget without it (production 2026-11-12).
WWW_TURNSTILE = ("TURNSTILE_SITE_KEY > PUBLIC_TURNSTILE_SITE_KEY",)
LOCK_CHECK = (*PY, SELF, "_lock-check", "--version", "{version}")


def _retag(image_flag: str, image: str, src: str, dst: str, *extra: str) -> tuple[str, ...]:
    return (
        "python3",
        ".ci/scripts/docker/retag_image.py",
        image_flag,
        image,
        "--from",
        src,
        "--to",
        dst,
        *extra,
    )


def _table() -> tuple[Step, ...]:
    server = "{registry}/server"
    sea_env = (("CLI_VERSION", "{version}"), ("RELEASE_BUILD", "true"))
    w: dict[str, Any] = {"workers": True}
    return (
        # ---- 1. version (read-only: it runs under --dry-run too)
        Step(
            "bump-type",
            "version",
            (*PY, "rediacc_ci.version.detect_bump_type"),
            env=(("GITHUB_REPOSITORY", "{repo}"),),
            cwd="root",
            capture="bump",
            readonly=True,
        ),
        Step(
            "version",
            "version",
            (*PY, "rediacc_ci.version.resolve_version", "--bump-type", "{bump}"),
            cwd="root",
            capture="version",
            readonly=True,
        ),
        Step(
            "channel-version",
            "version",
            (),
            cwd="root",
            kind="channel-version",
            capture="version",
            readonly=True,
            **w,
        ),
        # ---- 2. gates (W2-A), then the clone's remote and credential, and the release-run record
        Step(
            "gates",
            "gates",
            (*PY, "rediacc_ci.release.local_gates", "--channel", "edge", "--version", "{version}"),
            profiles=("r2-artifacts",),
            cwd="root",
            kind="gates",
            readonly=True,
            **w,
        ),
        # Judged here and again by each deploy: found only there, the version would already be tagged and published.
        Step(
            "legal-notice",
            "gates",
            (*PY, "rediacc_ci.release.legal_notice"),
            cwd="root",
            readonly=True,
            release_only=True,
            **w,
        ),
        Step("clone-origin", "gates", ("git", "remote", "set-url", "origin", "{origin_url}"), **w),
        Step("clone-credential", "gates", ("sh", "-c", GH_CREDENTIAL), **w),
        Step("release-run", "gates", (), cwd="root", kind="release-run", **w),
        # ---- 3. builds, in the release clone
        Step("deps", "builds", ("npm", "ci"), **w),
        Step("natives", "builds", ("npm", "run", "install:natives"), **w),
        # PLAN-terms-acceptance Design 1: the committed entity projection must equal the vault before anything is built from it, on --workers-only too. It prints field names only and exits 1 on drift or an unreachable vault.
        Step(
            "legal-entity-verify",
            "builds",
            (*PY, "rediacc_ci.legal.entity", "verify"),
            profiles=("legal-entity",),
            **w,
        ),
        Step("packages", "builds", ("npm", "run", "build:packages"), **w),
        Step(
            "account-deps",
            "builds",
            ("sh", "-c", "npm install && npm run install:natives"),
            cwd="clone:private/account",
            **w,
        ),
        Step(
            "inject-env",
            "builds",
            (*PY, "rediacc_ci.version.inject_env", "--version", "{version}", "--strict", "--print"),
        ),
        Step("version-bump", "builds", (*PY, "rediacc_ci.version.bump", "--version", "{version}")),
        Step(
            "renet",
            "builds",
            (
                *PY,
                "rediacc_ci.build.build_renet",
                "--version",
                "{version}",
                "--output",
                "./private/bin",
            ),
            profiles=("release-local",),
        ),
        Step(
            "renet-key-gate",
            "builds",
            # `sh -c` is only there to expand the renet glob. The gate needs no cache: retired keys are pinned in it by fingerprint (RETIRED_FINGERPRINTS).
            (
                "sh",
                "-c",
                "exec env PYTHONPATH=.ci python3 -m rediacc_ci.release.renet_key_gate private/bin/renet-*",
            ),
            profiles=("release-local",),
        ),
        # The Mac and Windows builds of the assist and the musl and arm64 containers have no Go or no renet source, so the Go section of their licence notice is written here once; without it a release build refuses the notice. It follows the key gate, whose `private/bin/renet-*` would read the report as a binary.
        Step(
            "renet-go-licenses",
            "builds",
            (
                *PY,
                "rediacc_ci.infra.build_renet",
                "go-licenses",
                "./private/bin/renet-go-licenses.csv",
            ),
        ),
        # The assist starts as soon as the keyed renet set exists (ops-local-release-assist.yml THE R2 CONTRACT): stage it, then dispatch.
        Step(
            "assist-stage-in",
            "builds",
            (*PY, SELF, "_assist", "stage-in", "--version", "{version}"),
            profiles=("r2-artifacts",),
        ),
        Step(
            "assist-dispatched-at", "builds", (), cwd="root", kind="stamp", capture="dispatched_at"
        ),
        Step(
            "assist-dispatch",
            "builds",
            (
                "gh",
                "workflow",
                "run",
                ASSIST_WORKFLOW,
                "--ref",
                "main",
                "-f",
                "version={version}",
                "-f",
                "sha={sha}",
            ),
        ),
        Step("cli-bundle", "builds", (*PY, "rediacc_ci.build.build_cli")),
        Step(
            "cli-npm",
            "builds",
            (*PY, "rediacc_ci.build.pack_cli_npm"),
            env=(("VERSION", "{version}"),),
        ),
        Step("www-json", "builds", (*PY, "rediacc_ci.build.build_www")),
        # Both musl builds run before the normal Linux ones: each writes `dist/cli/rdc-linux-<arch>` and renames it, which removes a binary of that name built earlier.
        Step(
            "sea-musl-x64",
            "builds",
            (*PY, "rediacc_ci.build.build_cli_musl", "--arch", "x64", "--output", "dist/cli"),
            env=sea_env,
        ),
        Step(
            "sea-musl-arm64",
            "builds",
            (*PY, "rediacc_ci.build.build_cli_musl", "--arch", "arm64", "--output", "dist/cli"),
            env=sea_env,
        ),
        Step(
            "sea-linux-x64",
            "builds",
            (
                *PY,
                "rediacc_ci.build.build_cli_executables",
                "--platform",
                "linux",
                "--arch",
                "x64",
                "--output",
                "dist/cli",
            ),
            env=sea_env,
        ),
        Step(
            "sea-linux-arm64",
            "builds",
            (
                "docker",
                "run",
                "--rm",
                "--platform",
                "linux/arm64",
                "--user",
                "{uid}:{gid}",
                "-e",
                "HOME=/tmp",
                "-v",
                "{clone}:/w",
                "-w",
                "/w",
                "-e",
                "CLI_VERSION={version}",
                "-e",
                "RELEASE_BUILD=true",
                "-e",
                "PYTHONPATH=.ci",
                "node:24",
                "python3",
                "-m",
                "rediacc_ci.build.build_cli_executables",
                "--platform",
                "linux",
                "--arch",
                "arm64",
                "--output",
                "dist/cli",
            ),
        ),
        Step(
            "renet-binaries",
            "builds",
            ("sh", "-c", "mkdir -p binaries && cp private/bin/renet-linux-* binaries/"),
        ),
        Step(
            "docker-renet-amd64",
            "builds",
            (
                "docker",
                "buildx",
                "build",
                "--file",
                "private/renet/Dockerfile.native",
                "--platform",
                "linux/amd64",
                "--build-arg",
                "TARGETARCH=amd64",
                "--tag",
                "{registry}/renet:{build_tag}-amd64",
                "--push",
                ".",
            ),
        ),
        Step(
            "docker-renet-arm64",
            "builds",
            (
                "docker",
                "buildx",
                "build",
                "--file",
                "private/renet/Dockerfile.native",
                "--platform",
                "linux/arm64",
                "--build-arg",
                "TARGETARCH=arm64",
                "--tag",
                "{registry}/renet:{build_tag}-arm64",
                "--push",
                ".",
            ),
        ),
        Step(
            "docker-renet-manifest",
            "builds",
            (
                "python3",
                ".ci/scripts/docker/create_manifest.py",
                "--image",
                "renet",
                "--tag",
                "{build_tag}",
            ),
        ),
        Step(
            "docker-rdc-amd64",
            "builds",
            (
                "sh",
                "-c",
                'mkdir -p bin && cp dist/cli/rdc-linux-musl-x64 bin/rdc && exec docker buildx build --file packages/cli/Dockerfile.native --platform linux/amd64 --tag "$IMAGE" --push .',
            ),
            env=(("IMAGE", "{registry}/rdc:{build_tag}-amd64"),),
        ),
        Step(
            "docker-rdc-arm64",
            "builds",
            (
                "sh",
                "-c",
                'mkdir -p bin && cp dist/cli/rdc-linux-musl-arm64 bin/rdc && exec docker buildx build --file packages/cli/Dockerfile.native --platform linux/arm64 --tag "$IMAGE" --push .',
            ),
            env=(("IMAGE", "{registry}/rdc:{build_tag}-arm64"),),
        ),
        Step(
            "docker-rdc-manifest",
            "builds",
            (
                "python3",
                ".ci/scripts/docker/create_manifest.py",
                "--image",
                "rdc",
                "--tag",
                "{build_tag}",
            ),
        ),
        Step(
            "docker-server-amd64",
            "builds",
            (*PY, "rediacc_ci.build.buildx_push_web"),
            profiles=("release-local",),
            env=(
                ("PLATFORM", "linux/amd64"),
                ("VARIANT", "onprem"),
                ("IMAGE_PATH", server),
                ("WEB_TAG", "{build_tag}"),
                ("ACCOUNT_ENTRY", "on-premise"),
            ),
        ),
        Step(
            "docker-server-arm64",
            "builds",
            (*PY, "rediacc_ci.build.buildx_push_web"),
            profiles=("release-local",),
            env=(
                ("PLATFORM", "linux/arm64"),
                ("VARIANT", "onprem"),
                ("IMAGE_PATH", server),
                ("WEB_TAG", "{build_tag}"),
                ("ACCOUNT_ENTRY", "on-premise"),
            ),
        ),
        Step(
            "docker-server-manifest",
            "builds",
            (
                "python3",
                ".ci/scripts/docker/create_manifest.py",
                "--image-path",
                server,
                "--tag",
                "{build_tag}",
            ),
        ),
        # ---- 4. the mac and win SEAs and install legs, on CI (plan: Gaps that stay on CI): wait for the marker, fetch the four SEAs into dist/cli
        Step(
            "assist-fetch",
            "assist",
            (
                *PY,
                SELF,
                "_assist",
                "fetch",
                "--version",
                "{version}",
                "--sha",
                "{sha}",
                "--since",
                "{dispatched_at}",
            ),
            profiles=("r2-artifacts",),
            capture="assist_run",
        ),
        # ---- 5. stage (memo A, C1-C9), opened by the live lock check: a CD edge release of v<V> since the gates stops here
        Step("lock-check-stage", "stage", LOCK_CHECK, profiles=("r2-artifacts",)),
        Step("ensure-nfpm", "stage", (*PY, "rediacc_ci.build.ensure_nfpm"), capture="nfpm_dir"),
        Step(
            "linux-packages",
            "stage",
            (*PY, "rediacc_ci.build.build_linux_packages"),
            profiles=("release-local",),
            env=(("NEXT_VERSION", "{version}"), ("PATH", "{nfpm_dir}:{path}")),
        ),
        Step(
            "cli-manifest",
            "stage",
            (
                *PY,
                "rediacc_ci.build.generate_cli_manifest",
                "--version",
                "{version}",
                "--channel",
                "edge",
                "--input",
                "dist/cli/",
                "--output",
                "dist/cli/manifest.json",
            ),
        ),
        # The release-manifest ML-DSA-65 signature (agent/plans/PLAN-fu-signed-updates.md UM2), before any copy of the manifest is made: the seed is an OpenBao admin entry, read by the step's own child through `bao_env get --as admin`.
        Step(
            "sign-manifest",
            "stage",
            (
                *PY,
                "rediacc_ci.release.sign_manifest",
                "sign",
                "--manifest",
                "dist/cli/manifest.json",
                "--from-store",
            ),
        ),
        Step("pages", "stage", (*PY, "rediacc_ci.build.build_pages", "--output", "dist/pages")),
        Step(
            "pages-manifest",
            "stage",
            ("sh", "-c", "mkdir -p dist/pages/cli && cp dist/cli/manifest.json dist/pages/cli/"),
        ),
        Step(
            "pkg-repo",
            "stage",
            (
                *PY,
                "rediacc_ci.build.build_pkg_repo",
                "--version",
                "{version}",
                "--local-pkgs",
                "dist/packages",
                "--output",
                "dist/repos",
                "--channel",
                "edge",
            ),
            profiles=("release-local",),
            gh_env=("GH_TOKEN",),
        ),
        Step(
            "provenance",
            "stage",
            (*PY, SELF, "_provenance", "--root", "."),
            profiles=("release-local",),
        ),
        Step("retag-renet", "stage", _retag("--image", "renet", "{build_tag}", "edge")),
        Step("retag-rdc", "stage", _retag("--image", "rdc", "{build_tag}", "edge")),
        Step("retag-server", "stage", _retag("--image-path", server, "{build_tag}", "edge")),
        Step(
            "validate-stage",
            "stage",
            (*PY, "rediacc_ci.release.validate_stage_artifacts"),
            env=(
                ("MODE", ""),
                ("EVENT_NAME", "push"),
                ("NEXT_VERSION", "{version}"),
                ("CHANNEL", "edge"),
            ),
        ),
        Step(
            "upload-cli-r2",
            "stage",
            (*PY, "rediacc_ci.deploy.upload_to_r2", "--version", "{version}", "--channel", "edge"),
            profiles=("r2-artifacts",),
            env=(("SNAPSHOT_VERSION", "{version}"),),
        ),
        # PLAN-release-credits-compliance M2: the exact-version source of every third-party binary renet embeds, mirrored write-once beside the release that conveys the binaries (cd-stage.yml runs the same module).
        Step(
            "mirror-third-party-src",
            "stage",
            (*PY, "rediacc_ci.deploy.mirror_third_party_src"),
            profiles=("r2-artifacts",),
        ),
        Step(
            "upload-repos-r2",
            "stage",
            (*PY, "rediacc_ci.deploy.upload_repos_to_r2"),
            profiles=("release-local", "deploy-workers"),
            env=(("CHANNEL", "edge"), ("SNAPSHOT_VERSION", "{version}")),
        ),
        Step(
            "assert-r2-sentinel",
            "stage",
            (*PY, "rediacc_ci.release.assert_r2_sentinel", "edge", "{version}"),
            profiles=("r2-artifacts",),
        ),
        Step(
            "assist-clean",
            "stage",
            (*PY, SELF, "_assist", "clean", "--version", "{version}"),
            profiles=("r2-artifacts",),
        ),
        # A stop after the dispatch first cancels this attempt's assist run while it is still in flight and waits for it to finish, so the clean below is not raced by its upload (review 0e993d36.2). It runs before the clean because on-stop rows run in table order.
        Step(
            "assist-cancel-on-stop",
            "stage",
            (
                *PY,
                SELF,
                "_assist",
                "cancel",
                "--version",
                "{version}",
                "--sha",
                "{sha}",
                "--since",
                "{dispatched_at}",
            ),
            on_failure=True,
            arm="assist-dispatch",
        ),
        # A stop anywhere after the keyed renet set was staged (a failed fetch, stage or seal) still empties the prefix; the rm is idempotent, so a stop after assist-clean repeats it harmlessly.
        Step(
            "assist-clean-on-stop",
            "stage",
            (*PY, SELF, "_assist", "clean", "--version", "{version}"),
            profiles=("r2-artifacts",),
            on_failure=True,
            arm="assist-stage-in",
        ),
        Step("lock-check-seal", "stage", LOCK_CHECK, profiles=("r2-artifacts",)),
        # ---- 6. seal, then the tag at once (risk R2)
        Step(
            "seal",
            "seal",
            (
                *PY,
                "rediacc_ci.deploy.write_release_sentinel",
                "--version",
                "{version}",
                "--channel",
                "edge",
                "--commit-sha",
                "{sha}",
            ),
            profiles=("r2-artifacts",),
            can_fail=False,
        ),
        # The tag in three rows that run as one unit: create it locally (its object id is the only stdout line), add that oid to the release-run record, push exactly that oid. The pre-push hook admits the push by that oid only.
        Step(
            "tag-create",
            "seal",
            (
                "sh",
                "-c",
                'exec env PYTHONPATH=.ci python3 -m rediacc_ci.release.tag --version "$VERSION" --sha "$SHA" --remote origin --create-only --bot-name "$GIT_BOT_NAME" --bot-email "$GIT_BOT_EMAIL"',
            ),
            profiles=("release-local",),
            env=(("VERSION", "{version}"), ("SHA", "{sha}")),
            capture="tag_oid",
            can_fail=False,
        ),
        Step("tag-record", "seal", (), cwd="root", kind="tag-record", can_fail=False),
        Step(
            "tag-push",
            "seal",
            (
                *PY,
                "rediacc_ci.release.tag",
                "--version",
                "{version}",
                "--push-oid",
                "{tag_oid}",
                "--remote",
                "origin",
            ),
            can_fail=False,
        ),
        # ---- 7. publish
        Step(
            "cd-preflight",
            "publish",
            (
                *PY,
                "rediacc_ci.release.cd_preflight",
                "--phase",
                "cd",
                "--release-version",
                "{version}",
                "--release-sha",
                "{sha}",
                "--checks",
                "a,c,d",
            ),
            profiles=("r2-artifacts",),
        ),
        # The notes are computed once and uploaded to the immutable cli/v<V>/ prefix before any deploy reads them (PLAN-release-notes D8); github-release renders its body from the same file.
        Step(
            "release-notes",
            "publish",
            (
                *PY,
                "rediacc_ci.release.create_github_release",
                "--write-notes-json",
                "dist/release-notes.json",
                "--upload-notes",
            ),
            env=(
                ("VERSION", "{version}"),
                ("GITHUB_REPOSITORY", "{repo}"),
                ("GITHUB_SHA", "{sha}"),
            ),
            profiles=("r2-artifacts",),
            gh_env=("GH_TOKEN",),
        ),
        Step(
            "promote-renet",
            "publish",
            _retag("--image", "renet", "edge", "{version}", "--push-latest", "--skip-if-exists"),
        ),
        Step(
            "promote-rdc",
            "publish",
            _retag("--image", "rdc", "edge", "{version}", "--push-latest", "--skip-if-exists"),
        ),
        Step(
            "promote-server",
            "publish",
            _retag(
                "--image-path", server, "edge", "{version}", "--push-latest", "--skip-if-exists"
            ),
        ),
        Step(
            "cleanup-channel-tags",
            "publish",
            (*PY, "rediacc_ci.release.cleanup_channel_docker_tags"),
            env=(("CHANNEL", "edge"),),
            gh_env=("GH_TOKEN",),
        ),
        Step(
            "executor-stage",
            "publish",
            (
                *PY,
                "rediacc_ci.deploy.executor_artifacts",
                "stage",
                "--version",
                "{version}",
                "--git-sha",
                "{sha}",
                "--bundle-dir",
                "packages/cli/dist",
                "--renet",
                "private/bin/renet-linux-amd64",
                "--node-modules",
                "node_modules",
            ),
            profiles=("deploy-proxy",),
        ),
        # ---- 8. the edge Worker deploys (cd-deploy-worker.yml, cd-deploy-account.yml)
        Step(
            "www-pages",
            "deploy",
            ("npm", "run", "build", "-w", "@rediacc/www"),
            # `{build_meta}` is empty on a release and `+<branch>.<sha8>` on a branch release, so the footer never claims a version the Worker does not match.
            env=(
                ("APP_VERSION", "{version}{build_meta}"),
                ("NODE_OPTIONS", "--max-old-space-size=4096"),
                ("PUBLIC_VIDEO_CDN_BASE_URL", "{media_origin}"),
            ),
            profiles=("deploy-workers",),
            binds=WWW_TURNSTILE,
            gh_env=("GITHUB_TOKEN",),
            **w,
        ),
        Step(
            "www-assets",
            "deploy",
            (
                "sh",
                "-c",
                "rm -rf workers/www/dist && mkdir -p workers/www/dist && cp -r packages/www/dist/* packages/www/dist/.well-known workers/www/dist/",
            ),
            **w,
        ),
        Step(
            "www-portal",
            "deploy",
            (
                "sh",
                "-c",
                "npm install && npx vite build --outDir ../../../workers/www/dist/account",
            ),
            profiles=("deploy-workers",),
            binds=TURNSTILE,
            env=(("VITE_CI_MODE", "false"),),
            cwd="clone:private/account/web",
            **w,
        ),
        Step("www-worker-deps", "deploy", ("npm", "install"), cwd="clone:workers/www", **w),
        Step(
            "www-deploy",
            "deploy",
            (*PY, "rediacc_ci.deploy.deploy_www"),
            profiles=("deploy-workers",),
            env=(
                ("DEPLOY_RECORD_OUT", "{out}/www-record.json"),
                ("DEPLOY_RECORD_VERSION", "{version}"),
            ),
            **w,
        ),
        Step(
            "www-secrets",
            "deploy",
            (*PY, "rediacc_ci.deploy.set_www_worker_secrets"),
            profiles=("release-local", "deploy-workers"),
            binds=WWW_BINDS,
            env=(("WORKER_NAME", "www"),),
            **w,
        ),
        Step(
            "account-portal",
            "deploy",
            (
                "sh",
                "-c",
                "npm install && npx vite build --outDir ../../../workers/account/dist/account",
            ),
            profiles=("deploy-workers",),
            binds=TURNSTILE,
            env=(("VITE_CI_MODE", "false"),),
            cwd="clone:private/account/web",
            **w,
        ),
        Step("account-worker-deps", "deploy", ("npm", "install"), cwd="clone:workers/account", **w),
        Step("signer-worker-deps", "deploy", ("npm", "install"), cwd="clone:workers/signer", **w),
        Step("proxy-worker-deps", "deploy", ("npm", "install"), cwd="clone:workers/proxy", **w),
        Step(
            "order",
            "deploy",
            (
                *PY,
                "rediacc_ci.release.order",
                "--channel",
                "edge",
                "--account-pointer",
                "{account_pointer}",
            ),
            profiles=("r2-artifacts",),
            per_region=True,
            **w,
        ),
        Step(
            "record-before",
            "deploy",
            (
                *PY,
                "rediacc_ci.deploy.deploy_record",
                "before",
                "--target",
                "stable",
                "--region",
                "{region}",
                "--version",
                "{version}",
                "--out",
                "{out}/{region}/before.json",
            ),
            profiles=("deploy-proxy",),
            per_region=True,
            **w,
        ),
        # THE PREVIEW STAGE (PLAN-preprod-simulation D-order, W1): the exact build, deployed under the region's production [vars] to an ephemeral preview with a D1 copy and its own signer, smoked, and torn down in the stage's own `finally`. A red stops the run before this region's production rows, and `plan()` runs the regions one after another, so no later region's row runs either.
        Step(
            "release-preview",
            "deploy",
            (
                *PY,
                "rediacc_ci.deploy.release_preview",
                "stage",
                "--region",
                "{region}",
                "--sha",
                "{sha}",
                "--record",
                "{out}/{region}/preview.json",
            ),
            # The preview Worker's secret document refuses an empty ACCOUNT_X25519_PRIVATE_KEY, which only `release-preview` binds (the ring release met it on bench, 2026-12-15).
            profiles=("deploy-workers", "release-preview"),
            per_region=True,
            **w,
        ),
        # THE SIGNER BEFORE THE ACCOUNT WORKER (finding fc8ad2fd). Every account config binds LICENSE_SIGNER to `signer-<region>`, and Cloudflare refuses the account deploy with error 10143 while that Worker is missing. The same two steps `deploy_bench._ensure_signers` runs on bench: the control database the signer binds (`control_db ensure`, which creates and migrates only what is missing), then the signer itself under the deploy-signer profile, the one profile that binds the signing key. Both are idempotent: a present database is left alone, and a present signer is redeployed from the same template with the same key.
        Step(
            "control-db",
            "deploy",
            (*PY, "rediacc_ci.enterprise.control_db", "ensure", "--region", "{region}"),
            profiles=("deploy-signer",),
            per_region=True,
            **w,
        ),
        Step(
            "signer-deploy",
            "deploy",
            (
                *PY,
                "rediacc_ci.deploy.deploy_signer",
                "--target",
                "{region}",
                "--record",
                "{out}/{region}/signer.json",
            ),
            profiles=("deploy-signer",),
            per_region=True,
            **w,
        ),
        Step(
            "account-deploy",
            "deploy",
            (*PY, "rediacc_ci.deploy.deploy_account", "--region", "{region}"),
            profiles=("deploy-workers",),
            per_region=True,
            **w,
        ),
        Step(
            "account-secrets",
            "deploy",
            (
                *PY,
                "rediacc_ci.deploy.account_secrets_local",
                "--region",
                "{region}",
            ),
            per_region=True,
            **w,
        ),
        # THE REAL-EDGE SMOKE (PLAN-account-api-health S2, PLAN-preprod-simulation W1): right after this region's account deploy and secrets. A red mails the operator, prints the rollback commands of the `record-before` record and exits 1, which stops the run before the next region; nothing rolls the account Worker or D1 back.
        Step(
            "edge-region-smoke",
            "deploy",
            (
                *PY,
                "rediacc_ci.deploy.edge_region_smoke",
                "--region",
                "{region}",
                "--record",
                "{out}/{region}/before.json",
            ),
            # The `ops-health` profile carries the mail pair and recipients the red path sends through (emergency_mail).
            profiles=("ops-health",),
            per_region=True,
            **w,
        ),
        Step(
            "proxy-deploy",
            "deploy",
            (
                *PY,
                "rediacc_ci.deploy.deploy_proxy",
                "--target",
                "stable",
                "--region",
                "{region}",
                "--version",
                "{version}",
                "--record",
                "{out}/{region}/proxy.json",
            ),
            profiles=("deploy-proxy",),
            per_region=True,
            **w,
        ),
        Step(
            "proxy-smoke",
            "deploy",
            (
                *PY,
                "rediacc_ci.deploy.deploy_proxy",
                "--target",
                "stable",
                "--region",
                "{region}",
                "--smoke-only",
                "--record",
                "{out}/{region}/proxy.json",
            ),
            profiles=("deploy-proxy",),
            per_region=True,
            **w,
        ),
        Step(
            "executor-enable",
            "deploy",
            (
                *PY,
                "rediacc_ci.deploy.console_executor",
                "--enable",
                "--target",
                "stable",
                "--region",
                "{region}",
            ),
            profiles=("deploy-proxy",),
            per_region=True,
            **w,
        ),
        Step(
            "rollback",
            "deploy",
            (
                *PY,
                "rediacc_ci.deploy.deploy_record",
                "rollback",
                "--before",
                "{out}/{region}/before.json",
            ),
            profiles=("deploy-proxy",),
            per_region=True,
            on_failure=True,
            arm="record-before-{region}",
            **w,
        ),
        # The preview's teardown again, whatever happened (the stage tears down in its own `finally`; a run killed between create and that `finally` is what this row is for). `teardown` reads each object back as gone, so a stage that already cleaned up makes this a green no-op.
        Step(
            "release-preview-teardown",
            "deploy",
            (
                *PY,
                "rediacc_ci.deploy.release_preview",
                "teardown",
                "--region",
                "{region}",
                "--sha",
                "{sha}",
                "--record",
                "{out}/{region}/preview-teardown.json",
            ),
            profiles=("deploy-workers",),
            per_region=True,
            always=True,
            arm="release-preview-{region}",
            **w,
        ),
        # ---- 9. smoke, then the deploy records with its rc
        Step(
            "verify-endpoints",
            "smoke",
            (*PY, "rediacc_ci.deploy.verify_edge_endpoints"),
            env=(("VERSION", "{version}{build_meta}"), ("WORKERS_ONLY", "{workers_only}")),
            rc_as="smoke_rc",
            **w,
        ),
        Step(
            "install-quick",
            "smoke",
            (
                *PY,
                "rediacc_ci.testrun.install_methods",
                "--method",
                "quick",
                "--version",
                "{version}",
            ),
        ),
        Step(
            "record-www",
            "smoke",
            (
                *PY,
                "rediacc_ci.deploy.deploy_record",
                "www-after",
                "--record",
                "{out}/www-record.json",
                "--smoke-rc",
                "{smoke_rc}",
                "--sink",
                "r2",
                "--channel",
                "edge",
            ),
            profiles=("deploy-proxy",),
            always=True,
            arm="www-deploy",
            **w,
        ),
        Step(
            "record-after",
            "smoke",
            (
                *PY,
                "rediacc_ci.deploy.deploy_record",
                "after",
                "--before",
                "{out}/{region}/before.json",
                "--proxy-record",
                "{out}/{region}/proxy.json",
                "--manifest",
                "workers/proxy/stage/manifest.json",
                "--enable-outcome",
                "{outcome:executor-enable-{region}}",
                "--rollback-outcome",
                "{outcome:rollback-{region}}",
                "--account-smoke-rc",
                "{smoke_rc}",
                "--out",
                "{out}/{region}/deploy-record-edge-{region}.json",
                "--sink",
                "r2",
                "--channel",
                "edge",
            ),
            profiles=("deploy-proxy",),
            per_region=True,
            always=True,
            arm="record-before-{region}",
            **w,
        ),
        # ---- 10. tag-and-release (cd-release-edge.yml tag-and-release); the version tag itself is the seal's twin above
        Step(
            "tag-submodules",
            "release",
            (*PY, "rediacc_ci.release.tag_submodules"),
            env=(("VERSION", "{version}"),),
            gh_env=("GITHUB_PAT",),
        ),
        Step(
            "homebrew",
            "release",
            (
                *PY,
                "rediacc_ci.release.update_homebrew_tap",
                "--version",
                "{version}",
                "--local-checksums",
                "dist/cli",
                "--push",
            ),
            profiles=("release-local",),
            gh_env=("GITHUB_PAT",),
        ),
        Step(
            "contract-floor",
            "release",
            (*PY, "rediacc_ci.release.advance_contract_floor"),
            profiles=("release-local",),
            # This checkout, not the release clone: the floor file it writes rides the session's next PR, and the clone is rebuilt on every run.
            cwd="root",
        ),
        Step(
            "github-release",
            "release",
            (*PY, "rediacc_ci.release.create_github_release"),
            env=(
                ("VERSION", "{version}"),
                ("GITHUB_REPOSITORY", "{repo}"),
                ("GITHUB_SHA", "{sha}"),
                ("RELEASE_NOTES_JSON", "dist/release-notes.json"),
            ),
            gh_env=("GH_TOKEN",),
        ),
        # ---- 11. the release record
        Step(
            "release-record",
            "record",
            (),
            profiles=("deploy-proxy",),
            cwd="root",
            kind="release-record",
            always=True,
            **w,
        ),
    )


STEPS: tuple[Step, ...] = _table()


def _stable_table() -> tuple[Step, ...]:
    """The stable promotion, in the order of cd-release-stable.yml's promote and verify jobs. Every row runs in this checkout (`cwd="root"`): a promotion builds nothing, so no release clone is read."""
    return (
        Step(
            "edge-version",
            "version",
            (),
            cwd="root",
            kind="channel-version",
            capture="version",
            readonly=True,
        ),
        Step(
            "gates",
            "gates",
            (*PY, "rediacc_ci.release.local_gates", "--channel", STABLE, "--version", "{version}"),
            profiles=("r2-artifacts",),
            cwd="root",
            kind="gates",
            readonly=True,
        ),
        Step("rollback-labels", "gates", (), cwd="root", kind="rollback-labels", readonly=True),
        Step(
            "promote-r2",
            "promote",
            (*PY, "rediacc_ci.deploy.promote_r2_to_stable"),
            profiles=("release-local", "deploy-workers"),
            binds=(
                "CLOUDFLARE_R2_ACCESS_KEY_ID > AWS_ACCESS_KEY_ID",
                "CLOUDFLARE_R2_SECRET_ACCESS_KEY > AWS_SECRET_ACCESS_KEY",
            ),
            env=(("EDGE_VERSION", "{version}"), ("AWS_DEFAULT_REGION", "auto")),
            cwd="root",
        ),
        *(
            Step(
                "promote-%s" % image,
                "promote",
                _retag("--image", image, "{version}", STABLE),
                cwd="root",
            )
            for image in STABLE_IMAGES
        ),
        Step(
            "verify-stable",
            "verify",
            (*PY, "rediacc_ci.deploy.verify_stable_endpoints"),
            cwd="root",
        ),
        # After the verification, never before: the production markers claim the version is live and serving (cd-release-stable.yml).
        Step(
            "mark-production",
            "verify",
            (*PY, "rediacc_ci.release.mark_production", "{version}"),
            env=(("GITHUB_REPOSITORY", "{repo}"),),
            gh_env=("GH_TOKEN",),
            cwd="root",
        ),
    )


STABLE_STEPS: tuple[Step, ...] = _stable_table()


def plan(
    regions: Sequence[str],
    *,
    workers_only: bool = False,
    branch_release: bool = False,
    pinned: bool = False,
    steps: Sequence[Step] = STEPS,
) -> list[Step]:
    """The rows one run executes, in table order, per-region rows expanded over `regions`.

    A release takes every row except the workers-only version row; `--workers-only` takes the `workers` rows only, so it reads the live edge version instead of cutting one, and builds, seals, tags and publishes nothing. `branch_release` hands `--branch-release` to the gates row, and `pinned` hands it `--commit {sha}`.
    """
    out: list[Step] = []
    # A run of consecutive per-region rows is emitted REGION-MAJOR (PLAN-preprod-simulation D-order): every row of the first region, then every row of the next. The failure stops the run at the first red row, so a red in one region leaves every later region's rows unrun.
    block: list[Step] = []

    def flush() -> None:
        for region in regions:
            out.extend(row.for_region(region) for row in block)
        block.clear()

    for row in steps:
        if workers_only and not row.workers:
            continue
        if not workers_only and row.kind == "channel-version":
            continue
        step = row
        if branch_release and row.kind == "gates":
            step = dataclasses.replace(row, argv=(*row.argv, "--branch-release"))
        if pinned and row.kind == "gates":
            step = dataclasses.replace(step, argv=(*step.argv, "--commit", "{sha}"))
        if step.per_region:
            block.append(step)
            continue
        flush()
        out.append(step)
    flush()
    return out


# --------------------------------------------------------------------------- context


def read_regions(root: pathlib.Path) -> dict[str, dict[str, Any]]:
    doc = json.loads((root / REGIONS_REL).read_text(encoding="utf-8"))
    return {r["id"]: r for r in doc["regions"]}


def well_known(root: pathlib.Path) -> dict[str, str]:
    out: dict[str, str] = {}
    for line in (root / WELL_KNOWN_REL).read_text(encoding="utf-8").splitlines():
        key, sep, value = line.partition("=")
        if sep and key.startswith("WK_"):
            out[key] = value.strip()
    return out


def _git(root: pathlib.Path, *args: str, timeout: int = 120) -> tuple[int, str]:
    try:
        proc = subprocess.run(
            ["git", "-C", str(root), *args],
            capture_output=True,
            text=True,
            check=False,
            timeout=timeout,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        return 1, str(exc)
    return proc.returncode, proc.stdout.strip()


class Context(dict):
    """The template values of a run. A missing key renders as `<key?>` so a dry run can print a row whose value is not known yet."""

    def __missing__(self, key: str) -> str:
        return "<%s?>" % key


_OUTCOME = re.compile(r"\{outcome:([^{}]+)\}")


def render(template: str, ctx: Context) -> str:
    def outcome(m: re.Match[str]) -> str:
        return str(ctx.get("outcomes", {}).get(m.group(1), "skipped"))

    text = _OUTCOME.sub(outcome, template)
    return re.sub(r"\{([a-z_]+)\}", lambda m: str(ctx[m.group(1)]), text)


def base_context(
    root: pathlib.Path, regions: Sequence[str], workers_only: bool, commit: str | None = None
) -> Context:
    """The template values of a run. `commit` (`--commit <sha>`, D1.8 of PLAN-push-decoupling) pins head, tree and account pointer to that commit in place of HEAD; the gates refuse a commit that is not an ancestor of the branch tip."""
    wk = well_known(root)
    at = "%s^{commit}" % commit if commit else "HEAD"
    _rc, head = _git(root, "rev-parse", at)
    _rc, tree = _git(root, "rev-parse", "%s^{tree}" % head)
    _rc, origin = _git(root, "remote", "get-url", "origin")
    # The account commit the commit's tree points at: the clone is that commit, so its private/account is this gitlink.
    _rc, account = _git(root, "rev-parse", "%s:private/account" % head)
    m = re.search(r"github\.com[:/]([^/]+/[^/]+?)(?:\.git)?$", origin)
    return Context(
        channel=CHANNEL,
        sha=head,
        tree=tree,
        build_tag="local-%s" % head[:12],
        registry=wk.get("WK_IMAGE_REGISTRY", ""),
        media_origin=wk.get("WK_MEDIA_ORIGIN", ""),
        releases_origin=wk.get("WK_RELEASES_ORIGIN", ""),
        origin_url=origin,
        account_pointer=account,
        repo=m.group(1) if m else "",
        clone=str(root / CLONE_REL / tree),
        uid=str(os.getuid()),
        gid=str(os.getgid()),
        workers_only="true" if workers_only else "",
        branch_release="",
        build_meta="",
        smoke_rc="-1",
        path=os.environ.get("PATH", ""),
        outcomes={},
        regions=list(regions),
    )


_META_UNSAFE = re.compile(r"[^0-9A-Za-z-]+")


def branch_context(
    root: pathlib.Path, head: str, asked: str, heads: local_gates.Heads = local_gates.live_heads
) -> dict[str, str]:
    """The context a branch release adds: the origin branch whose tip is HEAD (a read-only `git ls-remote`), the RELEASE_ASKED minute, and `build_meta`, `+<branch>.<sha8>` with each run of characters semver build metadata refuses folded to `-`. An unpushed HEAD names the branch `unpushed`; a failed read of origin's branches names it `unread` and carries the reason in `branch_read`. The origin-main gate refuses both."""
    remote, why = heads(root)
    if remote is None:
        branch, read = "unread", why or "the read of origin's branches failed"
    else:
        branch, read = local_gates.pushed_branch(remote, head) or "unpushed", ""
    return {
        "branch_release": "true",
        "branch": branch,
        "branch_read": read,
        "asked": asked,
        "build_meta": "+%s.%s" % (_META_UNSAFE.sub("-", branch).strip("-") or "branch", head[:8]),
    }


# --------------------------------------------------------------------------- children


def child_argv(step: Step, ctx: Context) -> list[str]:
    """The full argv of a row: its command, wrapped in `_bind` when it binds aliases or the GitHub token, wrapped in `bws_env exec` when it runs under profiles."""
    cmd = [render(a, ctx) for a in step.argv]
    if step.binds or step.gh_env:
        bind = ["python3", "-m", SELF, "_bind"]
        for spec in step.binds:
            bind += ["--spec", spec]
        for name in step.gh_env:
            bind += ["--gh-token", name]
        cmd = [*bind, "--", *cmd]
    if step.profiles:
        wrap = ["python3", "-m", "rediacc_ci.core.bws_env", "exec"]
        for p in step.profiles:
            wrap += ["--profile", p]
        cmd = [*wrap, "--", *cmd]
    return cmd


def _on_root(step: Step) -> bool:
    """`cwd` names this console tree (`root`, or `root:<sub>`), else the release clone (`clone`, `clone:<sub>`)."""
    return step.cwd.partition(":")[0] == "root"


def child_cwd(step: Step, ctx: Context, root: pathlib.Path) -> pathlib.Path:
    base = root if _on_root(step) else pathlib.Path(ctx["clone"])
    _kind, _sep, sub = step.cwd.partition(":")
    return base / sub if sub else base


def child_env(step: Step, ctx: Context, root: pathlib.Path) -> dict[str, str]:
    """The environment of a row's child. Non-secret values only: the profiles bind the rest inside the child."""
    tree_root = root if _on_root(step) else pathlib.Path(ctx["clone"])
    env = {k: v for k, v in os.environ.items() if k != "PYTHONPYCACHEPREFIX"}
    env["PYTHONPATH"] = str(tree_root / ".ci")
    env["BWS_ENV_ROOT"] = str(root)
    # The clone's toolchain cache is empty: the aws resolver borrows this checkout's (core.awscli rung 3).
    env[awscli.TOOLCHAIN_ROOT_ENV] = str(root)
    # An operator's own DEPLOY_RECORD_BRANCH must not move a normal release's records under branch-<label>/.
    env.pop(deploy_record.BRANCH_KEY_ENV, None)
    if ctx.get("branch_release"):
        env[deploy_record.BRANCH_KEY_ENV] = ctx["build_meta"].lstrip("+")
    out = ctx.get("out")
    if out:
        env["GITHUB_OUTPUT"] = str(pathlib.Path(out) / ("github-output-%s" % step.id))
        env["GITHUB_STEP_SUMMARY"] = str(pathlib.Path(out) / ("summary-%s.md" % step.id))
    if ctx.get("repo"):
        env.setdefault("GITHUB_REPOSITORY", ctx["repo"])
    if ctx.get("release_run"):
        env["REDIACC_RELEASE_RUN"] = ctx["release_run"]
    for key, value in step.env:
        env[key] = render(value, ctx)
    return env


def profile_keys(profiles: Sequence[str]) -> list[str]:
    """The LOCAL names the profiles bind, read from secret-supply.json. No value is read."""
    if not profiles:
        return []
    required, optional = bws_env.profile_specs(bws_env.profiles(), list(profiles))
    return [local for _store, local in required] + ["%s?" % local for _store, local in optional]


# --------------------------------------------------------------------------- the gates


@dataclasses.dataclass
class GateResult:
    refusals: list[str]
    notes: list[str]
    # How many gates the dry run could not judge; counted where the note is written, never read back out of the note text.
    unjudged: int = 0


def _ls_remote_main(root: pathlib.Path) -> tuple[str | None, str]:
    """origin/main read with `git ls-remote`, which writes no ref (the dry-run replacement of `local_gates.live_fetch`)."""
    rc, out = _git(root, "ls-remote", "--exit-code", "origin", "refs/heads/main")
    if rc != 0 or not out:
        return None, "git ls-remote origin refs/heads/main exited %d" % rc
    return out.split()[0], ""


def public_sentinel(releases_origin: str) -> Callable[[str], bool | None]:
    """`cli/v<V>/.released` read over the public releases origin, with no credential (the dry-run sentinel probe)."""

    def probe(version: str) -> bool | None:
        url = "%s/cli/v%s/.released" % (releases_origin, version)
        try:
            proc = subprocess.run(
                ["curl", "-sf", "-o", "/dev/null", url],
                capture_output=True,
                check=False,
                timeout=60,
            )
        except (OSError, subprocess.TimeoutExpired):
            return None
        if proc.returncode == 0:
            return True
        return False if proc.returncode == 22 else None

    return probe


def readonly_existing(root: pathlib.Path, version: str) -> tuple[bool, str]:
    """The tag half of `check_existing_release`, read with `git ls-remote --tags` (no local tag is fetched)."""
    rc, _out = _git(root, "ls-remote", "--exit-code", "--tags", "origin", "refs/tags/v%s" % version)
    if rc == 2:
        return True, ""
    if rc == 0:
        return False, "the tag v%s exists on origin" % version
    return False, "git ls-remote --tags origin exited %d, so whether v%s exists is unknown" % (
        rc,
        version,
    )


def dry_gates(root: pathlib.Path, version: str | None, ctx: Context) -> GateResult:
    """`local_gates.check` with every writing or credentialed reader replaced by a read-only one."""
    notes = [
        "local-gates: clone: not judged under --dry-run (it writes the release clone %s)"
        % paths_rel(root, pathlib.Path(ctx["clone"]))
    ]
    ancestry_unjudged: list[str] = []

    pinned = str(ctx.get("pinned_commit") or "")

    def ancestor(r: pathlib.Path, base: str, head: str) -> bool | None:
        if pinned and base == pinned and head != pinned:
            # The pin's own check asks (pin, HEAD tip) and keeps git's "cannot tell", so check() refuses it as the real run does. The origin-main check asks (origin/main, pin), so a pin that equals origin/main still reaches the unjudged note below. When HEAD is the pin, both checks ask the same (pin, pin) and cannot be told apart: the stand-in answers it, with its unjudged note, since a commit is its own ancestor and git fails there only when the object is absent.
            return local_gates.live_ancestor(r, base, head)
        # The real run fetches origin's objects first; a dry run writes nothing, so a base commit this checkout lacks cannot be judged.
        verdict = local_gates.live_ancestor(r, base, head)
        if verdict is None:
            ancestry_unjudged.append(base[:12])
        return True if verdict is None else verdict

    refusals = local_gates.check(
        root,
        "edge",
        commit=ctx.get("pinned_commit") or None,
        fetch=_ls_remote_main,
        ancestor=ancestor,
        sentinel=public_sentinel(ctx["releases_origin"]),
        existing=readonly_existing,
        version=version,
        clone=lambda _r, _t, _h: None,
        branch_release=bool(ctx.get("branch_release")),
    )
    notes.extend(
        "local-gates: origin-main: whether origin/main %s is an ancestor of HEAD is not judged under --dry-run (the object is not fetched)"
        % base
        for base in ancestry_unjudged
    )
    return GateResult([r.line() for r in refusals], notes, 1 + len(ancestry_unjudged))


def public_record(releases_origin: str) -> Callable[[str], tuple[dict[str, Any] | None, str]]:
    """The edge record read through the public releases origin, which writes nothing and needs no credential (the dry-run replacement of `local_gates.live_record`): (record, "") or (None, "absent") or (None, why it could not be read)."""

    def read(key: str) -> tuple[dict[str, Any] | None, str]:
        url = "%s/%s" % (releases_origin.rstrip("/"), key)
        try:
            proc = subprocess.run(
                ["curl", "-s", "-w", "\n%{http_code}", url],
                capture_output=True,
                text=True,
                check=False,
                timeout=60,
            )
        except (OSError, subprocess.TimeoutExpired) as exc:
            return None, "could not be read: %s" % exc
        body, _sep, status = proc.stdout.rpartition("\n")
        if proc.returncode != 0:
            return None, "could not be read: curl exited %d" % proc.returncode
        if status == "404":
            return None, "absent"
        if status != "200":
            return None, "could not be read: HTTP %s from %s" % (status, url)
        try:
            doc = json.loads(body)
        except ValueError as exc:
            return None, "could not be read: not JSON (%s)" % exc
        return (doc, "") if isinstance(doc, dict) else (None, "could not be read: not an object")

    return read


def dry_stable_gates(root: pathlib.Path, version: str | None, ctx: Context) -> GateResult:
    """`local_gates.check` on the stable channel with every writing or credentialed reader replaced by a read-only one: origin/main by `git ls-remote`, the sentinel and the edge record through the public releases origin, and no release clone."""
    notes = [
        "local-gates: clone: not judged under --dry-run (it writes the release clone %s)"
        % paths_rel(root, pathlib.Path(ctx["clone"]))
    ]
    ancestry_unjudged: list[str] = []

    def ancestor(r: pathlib.Path, base: str, head: str) -> bool | None:
        verdict = local_gates.live_ancestor(r, base, head)
        if verdict is None:
            ancestry_unjudged.append(base[:12])
        return True if verdict is None else verdict

    refusals = local_gates.check(
        root,
        STABLE,
        fetch=_ls_remote_main,
        ancestor=ancestor,
        sentinel=public_sentinel(ctx["releases_origin"]),
        record=public_record(ctx["releases_origin"]),
        version=version,
        clone=lambda _r, _t, _h: None,
    )
    notes.extend(
        "local-gates: origin-main: whether origin/main %s is an ancestor of HEAD is not judged under --dry-run (the object is not fetched)"
        % base
        for base in ancestry_unjudged
    )
    return GateResult([r.line() for r in refusals], notes, 1 + len(ancestry_unjudged))


def paths_rel(root: pathlib.Path, path: pathlib.Path) -> str:
    try:
        return str(path.relative_to(root))
    except ValueError:
        return str(path)


def filter_workers(lines: list[str], workers_only: bool) -> list[str]:
    """A workers-only run cuts no version, so the release lock (`v<V>` taken) is its premise, not a refusal."""
    if not workers_only:
        return lines
    return [line for line in lines if not line.startswith("local-gates: lock:")]


# --------------------------------------------------------------------------- prerequisites


def prereq_refusals(workers_only: bool, channel: str = CHANNEL) -> list[str]:
    found: list[str] = []
    kind = STABLE if channel == STABLE else "workers" if workers_only else "full"
    for tool in PREREQS[kind]:
        if tool == "aws":
            try:
                ok = awscli.resolve() is not None
            except awscli.AwsCliMissingError:
                ok = False
            if not ok:
                found.append(
                    "prereq: aws: no aws CLI resolves; `%s` installs the pin" % awscli.INSTALL_HINT
                )
        elif shutil.which(tool) is None:
            found.append("prereq: %s: not on PATH" % tool)
    return found


# --------------------------------------------------------------------------- the dry run


def describe(steps: Sequence[Step], ctx: Context) -> list[str]:
    """One block per row: section, id, profiles, the key names bound, the can-fail flag, then the command."""
    lines = []
    for step in steps:
        binds = [spec.split(">", 1)[1].strip() for spec in step.binds] + list(step.gh_env)
        head = "  [%s] %s  profile=%s  can_fail=%s" % (
            step.section,
            step.id,
            ",".join(step.profiles) or "-",
            "yes" if step.can_fail else "no",
        )
        flags = [f for f, on in (("always", step.always), ("on-failure", step.on_failure)) if on]
        if flags:
            head += "  (%s)" % ", ".join(flags)
        lines.append(head)
        if binds:
            lines.append("      binds: %s" % " ".join(binds))
        if step.kind != "run":
            lines.append("      (%s, run by the entry)" % step.kind)
            if step.argv:
                # Every non-run row that carries an argv runs it as a child (the gates row among them): print it, so a dry run shows each command, the flags (`--branch-release`) the gates judge with included.
                lines.append(
                    "      %s$ %s"
                    % (_cwd_label(step), " ".join(shlex.quote(a) for a in child_argv(step, ctx)))
                )
        else:
            lines.append(
                "      %s$ %s"
                % (_cwd_label(step), " ".join(shlex.quote(a) for a in child_argv(step, ctx)))
            )
    return lines


def _cwd_label(step: Step) -> str:
    base = "<console>" if _on_root(step) else "<clone>"
    _k, _s, sub = step.cwd.partition(":")
    return "%s/%s" % (base, sub) if sub else base


# --------------------------------------------------------------------------- the executor


@dataclasses.dataclass
class StepResult:
    id: str
    section: str
    rc: int
    seconds: float
    started_at: str
    attempts: int = 1

    @property
    def outcome(self) -> str:
        return "success" if self.rc == 0 else "failure"


Runner = Callable[[list[str], pathlib.Path, dict[str, str], bool], "tuple[int, str]"]


def default_runner(
    argv: list[str], cwd: pathlib.Path, env: dict[str, str], capture: bool
) -> tuple[int, str]:
    """Run a child with its stderr inherited; stdout too unless the row captures it."""
    try:
        proc = subprocess.run(
            argv,
            cwd=str(cwd),
            env=env,
            check=False,
            stdout=subprocess.PIPE if capture else None,
            text=True,
        )
    except OSError as exc:
        print("%s: cannot run %s: %s" % (SELF, argv[0], exc.strerror), file=sys.stderr)
        return 127, ""
    return proc.returncode, (proc.stdout or "").strip() if capture else ""


def _now() -> str:
    return datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


@dataclasses.dataclass
class Run:
    root: pathlib.Path
    ctx: Context
    runner: Runner = default_runner
    internal: dict[str, Callable[[Step, Run], int]] = dataclasses.field(default_factory=dict)
    results: list[StepResult] = dataclasses.field(default_factory=list)
    failed: str = ""
    backoff: tuple[float, ...] = RETRY_BACKOFF

    def run_step(self, step: Step) -> int:
        started, t0 = _now(), time.monotonic()
        attempts = 1 if step.can_fail else RETRIES_NO_FAIL
        rc, tries = 1, 0
        while tries < attempts:
            if tries:
                time.sleep(self.backoff[min(tries, len(self.backoff)) - 1] if self.backoff else 0)
            tries += 1
            if step.kind != "run":
                handler = self.internal.get(step.kind)
                rc = handler(step, self) if handler else 2
            else:
                out = self.ctx.get("out")
                if out:
                    pathlib.Path(out).mkdir(parents=True, exist_ok=True)
                rc, captured = self.runner(
                    child_argv(step, self.ctx),
                    child_cwd(step, self.ctx, self.root),
                    child_env(step, self.ctx, self.root),
                    bool(step.capture),
                )
                if rc == 0 and step.capture:
                    self.ctx[step.capture] = captured.splitlines()[-1].strip() if captured else ""
            if rc == 0:
                break
        result = StepResult(
            step.id, step.section, rc, round(time.monotonic() - t0, 3), started, tries
        )
        self.results.append(result)
        self.ctx["outcomes"][step.id] = result.outcome
        if step.rc_as:
            self.ctx[step.rc_as] = str(rc)
        print(
            "%s: [%s] %s rc=%d %.1fs" % (SELF, step.section, step.id, rc, result.seconds),
            file=sys.stderr,
        )
        return rc

    def execute(self, steps: Sequence[Step]) -> int:
        ran: set[str] = set()
        for step in steps:
            if self.failed:
                break
            if step.on_failure or step.always:
                continue
            ran.add(step.id)
            if self.run_step(step) != 0:
                self.failed = step.id
        for step in steps:
            armed = step.arm in ran and self.ctx["outcomes"].get(step.arm) == "success"
            if step.on_failure and self.failed and armed:
                self.run_step(step)
        for step in steps:
            if step.always and (not step.arm or step.arm in ran):
                self.run_step(step)
        return 1 if self.failed or any(r.rc for r in self.results) else 0


# --------------------------------------------------------------------------- internal rows


def _release_run_module(root: pathlib.Path) -> Any:
    """`.claude/rediacc_hooks/git/release_run.py`, loaded by file as `githooks.py` loads it."""
    path = root / ".claude" / "rediacc_hooks" / "git" / "release_run.py"
    spec = importlib.util.spec_from_file_location("release_run", path)
    if spec is None or spec.loader is None:
        raise ImportError("cannot load %s" % path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def tag_push(run: Run) -> dict[str, str]:
    """The version tag's push from the release clone, the one push the git-level pre-push hook judges by its exact oid: the tag OBJECT `tag-create` made, never the commit."""
    return {
        "toplevel": run.ctx["clone"],
        "remote": "origin",
        "remote_ref": "refs/tags/v%s" % run.ctx["version"],
        "oid": run.ctx["tag_oid"],
    }


def _write_record(run: Run, pushes: list[dict[str, str]]) -> int:
    module = _release_run_module(run.root)
    try:
        path = module.write_release_run(
            run.root,
            run.ctx["run_id"],
            tree=run.ctx["tree"],
            version=run.ctx["version"],
            channel=CHANNEL,
            pushes=pushes,
        )
    except module.RecordError as exc:
        print("%s: release-run: %s" % (SELF, exc), file=sys.stderr)
        return 1
    run.ctx["release_run"] = str(path)
    run.ctx["pushes"] = list(pushes)
    return 0


def internal_release_run(step: Step, run: Run) -> int:
    """Write the release-run record with no push yet: the tag's object id does not exist until `tag-create`, and `tag-record` re-writes the record with it."""
    del step
    return _write_record(run, [])


_OID = re.compile(r"^[0-9a-f]{40}([0-9a-f]{24})?$")


def internal_tag_record(step: Step, run: Run) -> int:
    """Re-write the release-run record (same run id, same path, so REDIACC_RELEASE_RUN is unchanged) with the version tag's push at the oid `tag-create` printed."""
    oid = str(run.ctx.get("tag_oid", ""))
    if not _OID.match(oid):
        print(
            "%s: %s: tag-create printed %r, not an object id; the push cannot be recorded"
            % (SELF, step.id, oid),
            file=sys.stderr,
        )
        return 1
    push = tag_push(run)
    pushes = [p for p in run.ctx.get("pushes", []) if p.get("remote_ref") != push["remote_ref"]]
    return _write_record(run, [*pushes, push])


def internal_stamp(step: Step, run: Run) -> int:
    """The current UTC instant into `step.capture` (the assist's dispatch time, so `_assist fetch` judges only runs created after it)."""
    run.ctx[step.capture] = _now()
    return 0


def internal_channel_version(step: Step, run: Run) -> int:
    """The live edge version, from `cli/edge/manifest.json` (a workers-only run deploys what edge already serves)."""
    version = order.live_manifest_version(CHANNEL)
    if not version or version == "null":
        print(
            "%s: %s: cli/edge/manifest.json names no version (%r)" % (SELF, step.id, version),
            file=sys.stderr,
        )
        return 1
    run.ctx[step.capture] = version
    return 0


def _tag_date(root: pathlib.Path, version: str) -> str:
    """The date the tag `v<version>` was made (an annotated tag's tagger date, else its commit's date) as `YYYY-MM-DD`, or "" when the tag is not in this checkout."""
    rc, out = _git(root, "for-each-ref", "--format=%(creatordate:short)", "refs/tags/v%s" % version)
    return out.splitlines()[0].strip() if rc == 0 and out.strip() else ""


def rollback_refusal(count: str, since: str) -> str:
    """ "" when the rollback-label search found nothing, else why the promotion stops. A count that is not a number is a search that did not answer, and refuses."""
    if not count.strip().isdigit():
        return "the rollback-label search answered %r, not a count; the promotion stops" % count
    if int(count) > 0:
        return (
            "%s merged PR(s) labelled %s since %s; the promotion stops (cd-release-stable.yml "
            "blocks on the same search)" % (count.strip(), ROLLBACK_LABEL, since)
        )
    return ""


def internal_rollback_labels(step: Step, run: Run) -> int:
    """cd-release-stable.yml's "Check for rollback labels": a merged PR labelled `rollback` since the edge version's tag stops the promotion. Read-only (`gh pr list` through gh_retry), so the dry run runs it too; a tag this checkout lacks or a search that fails refuses."""
    version = str(run.ctx.get("version") or "")
    since = _tag_date(run.root, version) if version else ""
    if not since:
        print(
            "%s: %s: the tag v%s is not in this checkout, so the rollback-label search has no date"
            % (SELF, step.id, version or "<version?>"),
            file=sys.stderr,
        )
        return 1
    argv = [
        *PY,
        "rediacc_ci.core.gh_retry",
        "rollback-label search",
        "--",
        "pr",
        "list",
        "--repo",
        run.ctx.get("repo") or "",
        "--state",
        "merged",
        "--search",
        "merged:>=%s label:%s" % (since, ROLLBACK_LABEL),
        "--json",
        "number",
        "--jq",
        "length",
    ]
    rc, out = run.runner(argv, run.root, child_env(step, run.ctx, run.root), True)
    why = rollback_refusal(out, since) if rc == 0 else "the rollback-label search exited %d" % rc
    if why:
        print("%s: %s: %s" % (SELF, step.id, why), file=sys.stderr)
        return 1
    print("%s: %s: no merged PR labelled %s since %s" % (SELF, step.id, ROLLBACK_LABEL, since))
    return 0


def internal_gates(step: Step, run: Run) -> int:
    """The gates as a child under the r2-artifacts profile, so the lock's sentinel read has its credential and this process none."""
    env = child_env(step, run.ctx, run.root)
    try:
        proc = subprocess.run(
            child_argv(step, run.ctx),
            cwd=str(run.root),
            env=env,
            capture_output=True,
            text=True,
            check=False,
        )
    except OSError as exc:
        print("%s: gates: %s" % (SELF, exc), file=sys.stderr)
        return 1
    sys.stderr.write(proc.stderr)
    lines = [ln for ln in proc.stdout.splitlines() if ln.strip()]
    for line in lines:
        print(line)
    verdict = gates_verdict(proc.returncode, lines, bool(run.ctx.get("workers_only")))
    # The waiver rides the record only when the verdict admits: a refused run records none.
    run.ctx["red_waiver"] = local_gates.waiver_from_lines(lines) if verdict == 0 else None
    return verdict


def gates_verdict(rc: int, lines: list[str], workers_only: bool) -> int:
    """0 only when the gates child admitted: rc 0 with no refusal line, or (workers-only) rc 1 whose every refusal is the release lock, which a workers-only run takes as its premise. Any other nonzero exit refuses, a crash or a bws refusal with no `local-gates:` line included: unjudged is never admitted (review finding 7c25d047.1)."""
    raw = [ln for ln in lines if ln.startswith("local-gates:") and "admitted" not in ln]
    kept = filter_workers(raw, workers_only)
    if rc == 0 and not raw:
        return 0
    if rc == 1 and workers_only and raw and not kept:
        return 0
    if not raw:
        print(
            "%s: gates: the gates child exited %d and printed no refusal line; a gate that did not judge refuses"
            % (SELF, rc),
            file=sys.stderr,
        )
    return 1


def edge_record_key(version: str) -> str:
    """The one record per edge version that `local_gates` (the stable soak) and `rings_run` (bench and the fast tier) read."""
    return RECORD_PREFIX % version + ".json"


def workers_record_key(version: str) -> str:
    """The record a successful workers-only release leaves per version, at a key `rings_run` can read without listing `edge/run-<id>.json`. It is not `edge.json`: that key means the version was released in full, which the stable soak (`local_gates`) relies on."""
    return RECORD_PREFIX % version + "-workers.json"


def record_document(
    *,
    kind: str,
    version: str,
    sha: str,
    tree: str,
    run_id: str,
    regions: Sequence[str],
    smoke_rc: int,
    failed_step: str | None,
    steps: Sequence[StepResult],
    workers_only: bool = False,
    branch_release: bool = False,
    branch: str | None = None,
    asked: str | None = None,
    build_meta: str = "",
    assist_run: str | None = None,
    red_waiver: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """The edge release record, schema 1: one shape for every writer (`release-local` here, `release-cd` from `cd_edge_record`)."""
    return {
        "schema": 1,
        "kind": kind,
        "version": version,
        "channel": CHANNEL,
        "sha": sha,
        "tree": tree,
        "run_id": run_id,
        "workers_only": workers_only,
        "branch_release": branch_release,
        "branch": branch,
        "head_sha": sha,
        "asked": asked,
        "red_waiver": red_waiver,
        "app_version": "%s%s" % (version, build_meta),
        "regions": list(regions),
        "assist_run": assist_run,
        "recorded_at": _now(),
        "smoke_rc": smoke_rc,
        "failed_step": failed_step,
        "total_seconds": round(sum(r.seconds for r in steps), 3),
        "steps": [dataclasses.asdict(r) for r in steps],
    }


def release_record(run: Run) -> dict[str, Any]:
    ctx = run.ctx
    branch_release = bool(ctx.get("branch_release"))
    return record_document(
        kind="release-local",
        version=ctx["version"],
        sha=ctx["sha"],
        tree=ctx["tree"],
        run_id=ctx["run_id"],
        regions=ctx["regions"],
        smoke_rc=int(ctx["smoke_rc"]),
        failed_step=run.failed or None,
        steps=run.results,
        workers_only=bool(ctx.get("workers_only")),
        branch_release=branch_release,
        branch=ctx.get("branch") if branch_release else None,
        asked=ctx.get("asked") if branch_release else None,
        build_meta=ctx.get("build_meta", ""),
        assist_run=ctx.get("assist_run"),
        red_waiver=ctx.get("red_waiver"),
    )


def internal_release_record(step: Step, run: Run) -> int:
    """Write the release record to R2 through a `_write-record` child under the profile, once per key."""
    record = release_record(run)
    out = pathlib.Path(run.ctx["out"])
    # tree-write: safe ctx["out"] is <root>/.ci/cache/release/out-<run id> (CLONE_REL, set in main); only a release:local run reaches this step
    out.mkdir(parents=True, exist_ok=True)
    body = out / "release-record.json"
    # tree-write: safe ctx["out"] is <root>/.ci/cache/release/out-<run id> (CLONE_REL, set in main); only a release:local run reaches this step
    body.write_text(json.dumps(record, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    prefix = RECORD_PREFIX % record["version"]
    keys = ["%s/run-%s.json" % (prefix, run.ctx["run_id"])]
    keep = ""
    if not run.failed and not record["workers_only"]:
        keys.append(edge_record_key(record["version"]))
    elif not run.failed:
        # The first successful workers-only release of a version is its record; a later one keeps it (the put is write-once).
        keep = workers_record_key(record["version"])
        keys.append(keep)
    rc = 0
    for key in keys:
        extra = ("--keep",) if key == keep else ()
        writer = dataclasses.replace(
            step,
            argv=(*PY, SELF, "_write-record", "--key", key, "--file", str(body), *extra),
            kind="run",
        )
        rc |= subprocess.run(
            child_argv(writer, run.ctx),
            cwd=str(run.root),
            env=child_env(step, run.ctx, run.root),
            check=False,
        ).returncode
    return rc


INTERNAL = {
    "release-run": internal_release_run,
    "channel-version": internal_channel_version,
    "gates": internal_gates,
    "tag-record": internal_tag_record,
    "stamp": internal_stamp,
    "release-record": internal_release_record,
    "rollback-labels": internal_rollback_labels,
}


# --------------------------------------------------------------------------- child verbs


def bind_main(argv: list[str]) -> int:
    """`_bind --spec 'STORE > LOCAL' ... --gh-token NAME ... -- CMD`: run inside a `bws_env exec` child, copy each STORE value the enclosing profile bound to LOCAL (and NAME from `gh auth token`), exec CMD. Prints names only.

    THROUGH THE PROFILE, NEVER AROUND IT. No store is read here: STORE must be a name one of the carried profiles (`REDIACC_BWS_PROFILES`) declares in .ci/config/secret-supply.json, so `check:ci-secret-supply` knows every vault entry this entry fetches, and the value is the one `bws_env exec` already bound.
    """
    if "--" not in argv:
        print("%s _bind: want --spec/--gh-token ... -- CMD" % SELF, file=sys.stderr)
        return 2
    cut = argv.index("--")
    opts, cmd = argv[:cut], argv[cut + 1 :]
    specs = [opts[i + 1] for i, a in enumerate(opts) if a == "--spec" and i + 1 < len(opts)]
    tokens = [opts[i + 1] for i, a in enumerate(opts) if a == "--gh-token" and i + 1 < len(opts)]
    if not cmd:
        print("%s _bind: no command after --" % SELF, file=sys.stderr)
        return 2
    env = dict(os.environ)
    why = bind_refusals(specs, env)
    if why:
        for line in why:
            print("%s _bind: %s" % (SELF, line), file=sys.stderr)
        return 1
    for store, local_name in bws_env.parse_specs(specs):
        env[local_name] = env[store]
    for name in tokens:
        if env.get(name):
            continue
        proc = subprocess.run(["gh", "auth", "token"], capture_output=True, text=True, check=False)
        token = proc.stdout.strip()
        if proc.returncode != 0 or not token:
            print("%s _bind: `gh auth token` gave no token for %s" % (SELF, name), file=sys.stderr)
            return 1
        env[name] = token
    sys.stdout.flush()
    sys.stderr.flush()
    try:
        child_proc.exec_replace(cmd, env=env)
    except OSError as exc:
        print("%s _bind: cannot run %s: %s" % (SELF, cmd[0], exc.strerror), file=sys.stderr)
        return 127
    return 0  # pragma: no cover


def bind_refusals(specs: Sequence[str], env: dict[str, str]) -> list[str]:
    """Why the specs cannot be bound from `env`: a STORE no carried profile declares, or one the profile left empty. Names only.

    No spec, nothing to refuse: a row that only takes the GitHub token (`gh_env` with no profile: cleanup-channel-tags, tag-submodules, github-release) reads no store, so it needs no carried profile.
    """
    if not specs:
        return []
    carried = [p for p in env.get(bws_env.PROFILES_ENV, "").split(",") if p]
    if not carried:
        return [
            "no profile is carried (%s is empty); run under bws_env exec" % bws_env.PROFILES_ENV
        ]
    try:
        required, optional = bws_env.profile_specs(bws_env.profiles(env), carried)
    except bws_env.RefusalError as refusal:
        return list(refusal.lines)
    declared = {local_name for _store, local_name in required + optional}
    out = []
    for store, local_name in bws_env.parse_specs(list(specs)):
        if store not in declared:
            out.append(
                "%s (for %s) is not declared by profile(s) %s in .ci/config/secret-supply.json"
                % (store, local_name, ",".join(carried))
            )
        elif not env.get(store):
            out.append(
                "%s (for %s) is empty after profile(s) %s" % (store, local_name, ",".join(carried))
            )
    return out


def write_record_main(argv: list[str]) -> int:
    """`_write-record --key K --file F`: put F at K once (deploy_record.write_record_once), inside a profile child."""
    parser = argparse.ArgumentParser(prog="%s _write-record" % SELF)
    parser.add_argument("--key", required=True)
    parser.add_argument("--file", required=True)
    parser.add_argument(
        "--keep", action="store_true", help="an existing record at the key is kept, not an error"
    )
    args = parser.parse_args(argv)
    record = json.loads(pathlib.Path(args.file).read_text(encoding="utf-8"))
    try:
        deploy_record.write_record_once(record, args.key)
    except deploy_record.RecordError as exc:
        if args.keep and "already exists" in str(exc):
            return 0
        print("%s _write-record: %s" % (SELF, exc), file=sys.stderr)
        return 1
    return 0


def lock_check_main(argv: list[str]) -> int:
    """`_lock-check --version V`: the gates' release lock, judged live now (`local_gates.lock_refusals`), inside an r2-artifacts child."""
    parser = argparse.ArgumentParser(prog="%s _lock-check" % SELF)
    parser.add_argument("--version", required=True)
    args = parser.parse_args(argv)
    refusals = local_gates.lock_refusals(
        paths.repo_root(), args.version, order.live_sentinel_exists, local_gates.live_existing
    )
    for refusal in refusals:
        print(refusal.line())
    if refusals:
        print("%s: v%s was taken during this run; nothing more is published" % (SELF, args.version))
        return 1
    return 0


def sha256_manifest(root: pathlib.Path) -> str:
    """`<sha256>  <path>` for every Release asset (`create_github_release.release_assets`), the manifest and its signature excluded."""
    lines = []
    for rel in create_github_release.release_assets(str(root)):
        if pathlib.PurePosixPath(rel).name.startswith(SUMS_NAME):
            continue
        digest = hashlib.sha256()
        with open(root / rel, "rb") as handle:
            for chunk in iter(lambda: handle.read(1 << 20), b""):
                digest.update(chunk)
        lines.append("%s  %s\n" % (digest.hexdigest(), rel))
    return "".join(lines)


def provenance_main(argv: list[str]) -> int:
    """`_provenance --root DIR`: write `dist/cli/SHA256SUMS` and its armoured detached signature with the release GPG key, in a throwaway GNUPGHOME. Inside a release-local child; no value is printed."""
    parser = argparse.ArgumentParser(prog="%s _provenance" % SELF)
    parser.add_argument("--root", required=True)
    args = parser.parse_args(argv)
    root = pathlib.Path(args.root).resolve()
    manifest = sha256_manifest(root)
    if not manifest:
        print(
            "%s _provenance: no Release asset under dist/cli or dist/packages" % SELF,
            file=sys.stderr,
        )
        return 1
    key = os.environ.get("RELEASE_GPG_PRIVATE_KEY", "")
    if not key:
        print("%s _provenance: RELEASE_GPG_PRIVATE_KEY is not bound" % SELF, file=sys.stderr)
        return 1
    sums = root / "dist" / "cli" / SUMS_NAME
    # tree-write: safe --root is the release clone under .ci/cache/release (the provenance step runs `_provenance --root .` in it); no gate invokes _provenance
    sums.parent.mkdir(parents=True, exist_ok=True)
    # tree-write: safe --root is the release clone under .ci/cache/release (the provenance step runs `_provenance --root .` in it); no gate invokes _provenance
    sums.write_text(manifest, encoding="utf-8")
    with tempfile.TemporaryDirectory(prefix="gnupg-") as home:
        env = dict(os.environ, GNUPGHOME=home)
        base = ["gpg", "--batch", "--yes", "--pinentry-mode", "loopback"]
        imported = subprocess.run(
            [*base, "--import"],
            input=(key + "\n").encode(),
            env=env,
            capture_output=True,
            check=False,
        )
        if imported.returncode != 0:
            print(
                "%s _provenance: gpg --import exited %d" % (SELF, imported.returncode),
                file=sys.stderr,
            )
            return 1
        signed = subprocess.run(
            [
                *base,
                "--passphrase-fd",
                "0",
                "--armor",
                "--detach-sign",
                "--output",
                str(sums) + ".asc",
                str(sums),
            ],
            input=os.environ.get("RELEASE_GPG_PASSPHRASE", "").encode(),
            env=env,
            capture_output=True,
            check=False,
        )
        if signed.returncode != 0:
            print(
                "%s _provenance: gpg --detach-sign exited %d" % (SELF, signed.returncode),
                file=sys.stderr,
            )
            return 1
        verified = subprocess.run(
            [*base, "--verify", str(sums) + ".asc", str(sums)],
            env=env,
            capture_output=True,
            check=False,
        )
        if verified.returncode != 0:
            print(
                "%s _provenance: the signature does not verify (gpg exited %d)"
                % (SELF, verified.returncode),
                file=sys.stderr,
            )
            return 1
    print(
        "%s _provenance: %d asset(s) in %s, signed"
        % (SELF, manifest.count("\n"), paths_rel(root, sums))
    )
    return 0


class AssistError(Exception):
    """The assist exchange cannot go on; the message says why."""


def _assist_r2(root: pathlib.Path) -> tuple[str, str, dict[str, str]]:
    """(bucket, endpoint, aws env) from well-known.env and the r2-artifacts trio this child carries."""
    bucket = well_known(root).get("WK_RELEASES_BUCKET", "")
    access = os.environ.get("CLOUDFLARE_R2_ACCESS_KEY_ID", "")
    secret = os.environ.get("CLOUDFLARE_R2_SECRET_ACCESS_KEY", "")
    endpoint = os.environ.get("CLOUDFLARE_R2_ENDPOINT", "")
    if not bucket:
        raise AssistError("%s names no WK_RELEASES_BUCKET" % WELL_KNOWN_REL)
    if not (access and secret and endpoint):
        raise AssistError("the R2 trio is not bound; run under bws_env exec --profile r2-artifacts")
    try:
        awscli.require()
    except awscli.AwsCliMissingError as exc:
        raise AssistError(str(exc)) from exc
    env = dict(
        os.environ,
        AWS_ACCESS_KEY_ID=access,
        AWS_SECRET_ACCESS_KEY=secret,
        AWS_DEFAULT_REGION="auto",
    )
    return bucket, endpoint, env


def _aws(args: list[str], endpoint: str, env: dict[str, str]) -> subprocess.CompletedProcess[str]:
    return awscli.run(
        [awscli.AWS, *args, "--endpoint-url", endpoint], env=env, capture_output=True, text=True
    )


def _digest(path: pathlib.Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def checksum_refusals(folder: pathlib.Path, sums: pathlib.Path, need: Sequence[str]) -> list[str]:
    """Why `sums` (`<sha256>  <name>` lines) does not prove the files of `need` in `folder`: a name unlisted, a file missing, a digest that differs."""
    if not sums.is_file() or not sums.stat().st_size:
        return ["%s is missing or empty" % sums]
    listed: dict[str, str] = {}
    for line in sums.read_text(encoding="utf-8").splitlines():
        parts = line.split()
        if len(parts) == 2:
            listed[parts[1].lstrip("*")] = parts[0].lower()
    out = []
    for name in need:
        path = folder / name
        if name not in listed:
            out.append("%s is not listed in %s" % (name, sums.name))
        elif not path.is_file() or not path.stat().st_size:
            out.append("%s is missing or empty" % path)
        elif _digest(path) != listed[name]:
            out.append("%s does not match its digest in %s" % (path, sums.name))
    return out


def assist_stage_in(version: str, clone: pathlib.Path) -> str:
    """Empty the version's staging prefix (a stale `.complete` of an earlier attempt must never be read as this run's), then upload the keyed renet set with its checksums to private-bin/."""
    bucket, endpoint, env = _assist_r2(clone)
    folder = clone / "private" / "bin"
    why = checksum_refusals(folder, folder / "checksums.sha256", ASSIST_RENET)
    if why:
        raise AssistError("the renet set is not provably whole: " + "; ".join(why))
    files = sorted({p for g in ASSIST_BIN_GLOBS for p in folder.glob(g) if p.is_file()})
    prefix = "s3://%s/%s" % (bucket, ASSIST_PREFIX % version)
    gone = _aws(["s3", "rm", "--recursive", "--only-show-errors", prefix + "/"], endpoint, env)
    if gone.returncode != 0:
        raise AssistError("aws s3 rm %s/ exited %d" % (prefix, gone.returncode))
    for path in files:
        put = _aws(
            [
                "s3",
                "cp",
                "--only-show-errors",
                str(path),
                "%s/private-bin/%s" % (prefix, path.name),
            ],
            endpoint,
            env,
        )
        if put.returncode != 0:
            raise AssistError("aws s3 cp %s exited %d" % (path.name, put.returncode))
    return "%d file(s) staged at %s/private-bin/" % (len(files), prefix)


def _gh_json(args: list[str]) -> Any:
    try:
        result = gh_retry.gh(args, timeout=60)
    except (OSError, subprocess.TimeoutExpired):
        return None
    if result.returncode != 0:
        return None
    try:
        return json.loads(result.stdout_raw or "null")
    except ValueError:
        return None


def assist_failed_run(sha: str, since: str) -> str:
    """The id of a local-release-assist dispatch on `sha`, created at or after `since`, that completed without success; "" when there is none or gh cannot say (the marker and the timeout still decide)."""
    rows = _gh_json(
        [
            "run",
            "list",
            "--workflow",
            ASSIST_WORKFLOW,
            "--event",
            "workflow_dispatch",
            "--limit",
            "20",
            "--json",
            "databaseId,headSha,status,conclusion,createdAt",
        ]
    )
    for row in rows if isinstance(rows, list) else []:
        if (
            row.get("headSha") == sha
            and str(row.get("createdAt", "")) >= since
            and row.get("status") == "completed"
            and row.get("conclusion") != "success"
        ):
            return str(row.get("databaseId", ""))
    return ""


def parse_marker(text: str, sha: str) -> str:
    """The run id of a `cli/.complete` marker (`<sha> <run id>`) written for `sha`; AssistError otherwise. Exact fields, never a substring (review finding 7c25d047.2)."""
    parts = text.split()
    if len(parts) != 2 or not parts[1].isdigit():
        raise AssistError("cli/.complete reads %r, not `<sha> <run id>`" % text.strip())
    if parts[0] != sha:
        raise AssistError("cli/.complete names sha %s, this release is %s" % (parts[0], sha))
    return parts[1]


def _marker_run(run_id: str, sha: str) -> dict[str, Any]:
    """`gh run view` of the marker's run, proven to be this workflow on `sha` and to carry its creation instant; AssistError otherwise."""
    view = _gh_json(["run", "view", run_id, "--json", "workflowName,headSha,createdAt"])
    if not isinstance(view, dict):
        raise AssistError("gh run view %s gave no answer, so the marker's run is unproven" % run_id)
    if view.get("workflowName") != ASSIST_NAME or view.get("headSha") != sha:
        raise AssistError(
            "the marker names run %s, which is %r on %s, not %s on %s"
            % (run_id, view.get("workflowName"), view.get("headSha"), ASSIST_NAME, sha)
        )
    if not view.get("createdAt"):
        raise AssistError(
            "gh run view %s names no createdAt, so whether the marker is this dispatch's is unproven"
            % run_id
        )
    return view


def assist_fetch(
    version: str,
    sha: str,
    since: str,
    clone: pathlib.Path,
    *,
    timeout: float = 3600.0,
    poll: float = 20.0,
) -> str:
    """Wait for `cli/.complete`, prove it names this sha and a run of this workflow on this sha, fetch the four SEAs into dist/cli and check each against its `.sha256`. Returns the run id."""
    bucket, endpoint, env = _assist_r2(clone)
    prefix = "s3://%s/%s/cli" % (bucket, ASSIST_PREFIX % version)
    deadline = time.monotonic() + timeout
    unknown = 0
    stale = ""
    while True:
        got = _aws(["s3", "cp", "--only-show-errors", prefix + "/.complete", "-"], endpoint, env)
        if got.returncode == 0:
            run_id = parse_marker(got.stdout, sha)
            view = _marker_run(run_id, sha)
            if str(view["createdAt"]) >= since:
                break
            unknown = 0
            # An earlier attempt's assist of the same sha, still in flight when that attempt stopped and queued ahead of this dispatch by the workflow's concurrency group, wrote this marker after the stage-in emptied the prefix. It is not this run's; this run overwrites it (review 0e993d36.2).
            if stale != run_id:
                stale = run_id
                print(
                    "%s: cli/.complete names run %s, created %s before this dispatch at %s: an earlier attempt's, waiting for this run's"
                    % (SELF, run_id, view["createdAt"], since),
                    file=sys.stderr,
                )
        elif re.search(r"Not Found|NoSuchKey|\b404\b|does not exist", got.stderr or ""):
            unknown = 0
        else:
            unknown += 1
            if unknown >= 3:
                raise AssistError(
                    "reading %s/.complete failed 3 times running (aws exited %d); whether the assist finished is unknown"
                    % (prefix, got.returncode)
                )
        failed = assist_failed_run(sha, since)
        if failed:
            raise AssistError(
                "%s run %s on %s failed; no SEA to stage" % (ASSIST_WORKFLOW, failed, sha)
            )
        if time.monotonic() >= deadline:
            raise AssistError("no %s/.complete after %ds" % (prefix, int(timeout)))
        time.sleep(poll)
    dist = clone / "dist" / "cli"
    # tree-write: safe --root is the release clone under .ci/cache/release (the assist step runs `_assist fetch` in it); no gate invokes _assist
    dist.mkdir(parents=True, exist_ok=True)
    got = _aws(
        [
            "s3",
            "cp",
            "--recursive",
            "--only-show-errors",
            "--exclude",
            ".complete",
            prefix + "/",
            str(dist) + "/",
        ],
        endpoint,
        env,
    )
    if got.returncode != 0:
        raise AssistError("aws s3 cp --recursive %s/ exited %d" % (prefix, got.returncode))
    why = [
        line
        for name in ASSIST_SEAS
        for line in checksum_refusals(dist, dist / ("%s.sha256" % name), (name,))
    ]
    if why:
        raise AssistError("the fetched SEAs are not provably whole: " + "; ".join(why))
    return run_id


def _assist_runs(sha: str, since: str) -> list[dict[str, Any]] | None:
    """This attempt's local-release-assist dispatches on `sha` (created at or after `since`), or None when gh cannot say."""
    rows = _gh_json(
        [
            "run",
            "list",
            "--workflow",
            ASSIST_WORKFLOW,
            "--event",
            "workflow_dispatch",
            "--limit",
            "20",
            "--json",
            "databaseId,headSha,status,createdAt",
        ]
    )
    if not isinstance(rows, list):
        return None
    return [
        r
        for r in rows
        if isinstance(r, dict) and r.get("headSha") == sha and str(r.get("createdAt", "")) >= since
    ]


def assist_cancel(
    sha: str, since: str, *, grace: float = 30.0, wait: float = 180.0, poll: float = 5.0
) -> str:
    """Cancel this attempt's assist run while it is in flight and wait until it has finished, so the on-stop clean is not raced by its upload (review 0e993d36.2). A dispatch can take a few seconds to be listed, so an empty list is re-read for `grace` seconds. AssistError when gh cannot say, a cancel is refused, or the run is still going after `wait`: the clean still runs, and the next stage-in empties the prefix again; `assist_fetch` never reads an earlier attempt's marker as its own."""
    deadline = time.monotonic() + grace
    while True:
        runs = _assist_runs(sha, since)
        if runs is None:
            raise AssistError("gh run list gave no answer; an in-flight assist may still write")
        if runs or time.monotonic() >= deadline:
            break
        time.sleep(poll)
    live = [str(r.get("databaseId", "")) for r in runs if r.get("status") != "completed"]
    if not live:
        return "no assist run of %s since %s is in flight (%d finished)" % (sha, since, len(runs))
    for run_id in live:
        try:
            proc = subprocess.run(
                ["gh", "run", "cancel", run_id],
                capture_output=True,
                text=True,
                check=False,
                timeout=60,
            )
        except (OSError, subprocess.TimeoutExpired) as exc:
            raise AssistError("gh run cancel %s failed: %s" % (run_id, exc)) from exc
        if proc.returncode != 0:
            raise AssistError(
                "gh run cancel %s exited %d: %s"
                % (run_id, proc.returncode, (proc.stderr or "").strip()[-300:])
            )
    deadline = time.monotonic() + wait
    while True:
        runs = _assist_runs(sha, since)
        if runs is None:
            raise AssistError(
                "gh run list failed while waiting for the cancelled assist run(s) %s"
                % ", ".join(live)
            )
        going = [str(r.get("databaseId", "")) for r in runs if r.get("status") != "completed"]
        if not going:
            return "cancelled assist run(s) %s" % ", ".join(live)
        if time.monotonic() >= deadline:
            raise AssistError(
                "assist run(s) %s still in flight %ds after the cancel"
                % (", ".join(going), int(wait))
            )
        time.sleep(poll)


def assist_clean(version: str, clone: pathlib.Path) -> str:
    bucket, endpoint, env = _assist_r2(clone)
    prefix = "s3://%s/%s/" % (bucket, ASSIST_PREFIX % version)
    gone = _aws(["s3", "rm", "--recursive", "--only-show-errors", prefix], endpoint, env)
    if gone.returncode != 0:
        raise AssistError("aws s3 rm %s exited %d" % (prefix, gone.returncode))
    return "removed %s" % prefix


def assist_main(argv: list[str]) -> int:
    """`_assist stage-in|fetch|cancel|clean --version V [--sha S --since ISO]`: the local half of ops-local-release-assist.yml's R2 contract, run in the release clone (`stage-in`, `fetch` and `clean` inside an r2-artifacts child). `fetch` prints the assist run id as its last stdout line; `cancel` stops this attempt's in-flight assist on a stop."""
    parser = argparse.ArgumentParser(prog="%s _assist" % SELF)
    parser.add_argument("verb", choices=("stage-in", "fetch", "cancel", "clean"))
    parser.add_argument("--version", required=True)
    parser.add_argument("--sha", default="")
    parser.add_argument("--since", default="")
    parser.add_argument("--timeout", type=float, default=3600.0)
    parser.add_argument(
        "--root", default=".", help="the release clone (default: the working directory)"
    )
    args = parser.parse_args(argv)
    clone = pathlib.Path(args.root)
    try:
        if args.verb == "stage-in":
            print(assist_stage_in(args.version, clone), file=sys.stderr)
        elif args.verb == "clean":
            print(assist_clean(args.version, clone), file=sys.stderr)
        else:
            if not re.fullmatch(r"[0-9a-f]{40}", args.sha) or not args.since:
                parser.error("%s needs --sha <40 hex> and --since <ISO instant>" % args.verb)
            if args.verb == "cancel":
                print(assist_cancel(args.sha, args.since), file=sys.stderr)
                return 0
            print(assist_fetch(args.version, args.sha, args.since, clone, timeout=args.timeout))
    except AssistError as exc:
        print("%s _assist %s: %s" % (SELF, args.verb, exc), file=sys.stderr)
        return 1
    return 0


def launch_probe_main(argv: list[str]) -> int:
    """`_launch-probe`: does THIS process carry the launch form `release_run.entry_refusal` admits? Interpreter and invocation only; the package check needs a committed tree."""
    del argv
    root = paths.repo_root()
    module = _release_run_module(root)
    pid = os.getpid()
    cmdline, environ, exe = module.proc_cmdline(pid), module.proc_environ(pid), module.proc_exe(pid)
    if cmdline is None or environ is None or exe is None:
        print("unreadable")
        return 1
    why = module.interpreter_refusal(
        cmdline[0] if cmdline else "", exe
    ) or module.invocation_refusal(root, cmdline, environ)
    print(why or "ok")
    return 1 if why else 0


# --------------------------------------------------------------------------- the entry


def parse(argv: list[str]) -> argparse.Namespace:
    # No abbreviations: block_unasked_release judges `--branch-release` and `--dry-run` as exact words, so `--branch` must not reach the run as the flag.
    parser = argparse.ArgumentParser(
        prog="npm run release:local --",
        description=(__doc__ or "").splitlines()[0],
        allow_abbrev=False,
    )
    parser.add_argument("--channel", required=True, choices=CHANNELS)
    parser.add_argument(
        "--dry-run", action="store_true", help="print every step, read no secret, write nothing"
    )
    parser.add_argument(
        "--workers-only",
        action="store_true",
        help="deploy only the shared edge Workers that serve public eu/us/asia (www, and per region signer, account, proxy) from HEAD at the live edge version; no CLI is cut (plan decision 3)",
    )
    parser.add_argument(
        "--branch-release",
        action="store_true",
        help="with --channel edge --workers-only: deploy the pushed branch head (descended from origin/main) instead of origin/main; needs RELEASE_ASKED=ASKED:<YYYY-MM-DDTHH:MM>Z",
    )
    parser.add_argument(
        "--commit",
        default="",
        help="release this ancestor of the branch tip instead of HEAD: the context and every gate judge it, and the release clone is built from it",
    )
    parser.add_argument(
        "--regions",
        default="",
        help="comma-separated region ids (default: every region in regions.json)",
    )
    args = parser.parse_args(argv)
    if args.regions and not args.workers_only:
        parser.error("--regions applies to --workers-only")
    if args.branch_release and (args.channel != CHANNEL or not args.workers_only):
        parser.error(BRANCH_RELEASE_USAGE)
    if args.channel == STABLE and (args.workers_only or args.commit):
        parser.error(STABLE_USAGE)
    return args


def resolve_regions(root: pathlib.Path, raw: str) -> list[str]:
    known = list(read_regions(root))
    if not raw:
        return known
    picked = [r.strip() for r in raw.split(",") if r.strip()]
    unknown = [r for r in picked if r not in known]
    if unknown:
        raise SystemExit(
            "%s: unknown region(s) %s; regions.json has %s"
            % (SELF, ", ".join(unknown), ", ".join(known))
        )
    return picked


def main(
    argv: list[str],
    *,
    root: pathlib.Path | None = None,
    runner: Runner = default_runner,
    gates: Callable[..., GateResult] | None = None,
    internal: dict[str, Callable[[Step, Run], int]] | None = None,
    heads: local_gates.Heads = local_gates.live_heads,
) -> int:
    args = parse(argv)
    asked = os.environ.get(ASK_ENV, "")
    if args.channel == STABLE:
        # Before anything is read, the dry run included.
        if not local_gates.ASKED_RE.fullmatch(asked):
            print("%s: refused: %s (got %r)" % (SELF, STABLE_ASK_REFUSAL, asked), file=sys.stderr)
            return 2
        return stable_main(args, asked, root=root, runner=runner, gates=gates, internal=internal)
    if args.branch_release and not local_gates.ASKED_RE.fullmatch(asked):
        print(
            "%s: refused: --branch-release needs %s=ASKED:<YYYY-MM-DDTHH:MM>Z naming the operator's answer (got %r)"
            % (SELF, ASK_ENV, asked),
            file=sys.stderr,
        )
        return 2
    root = root or paths.repo_root()
    regions = resolve_regions(root, args.regions)
    ctx = base_context(root, regions, args.workers_only, args.commit)
    if args.commit:
        ctx["pinned_commit"] = ctx["sha"]
    if args.branch_release:
        ctx.update(branch_context(root, ctx["sha"], asked, heads))
    # The webhook check reads each region's production domain, as cd-release-edge.yml's per-region loop does.
    domains = {r: d.get("domain") or "" for r, d in read_regions(root).items()}
    steps = [
        _with_domain(s, domains)
        for s in plan(
            regions,
            workers_only=args.workers_only,
            branch_release=args.branch_release,
            pinned=bool(args.commit),
        )
    ]

    if args.dry_run:
        return dry_run(root, args, steps, ctx, runner, gates or dry_gates)

    module = _release_run_module(root)
    why = module.entry_refusal(root, os.getpid())
    if why:
        print(
            "%s: refused: this process is not the release entry: %s" % (SELF, why), file=sys.stderr
        )
        print("%s: launch it as `npm run release:local -- --channel edge`" % SELF, file=sys.stderr)
        return 2
    refused = prereq_refusals(args.workers_only)
    if refused:
        for line in refused:
            print("%s: %s" % (SELF, line))
        return 1
    ctx["run_id"] = "%s-%s" % (time.strftime("%Y%m%dT%H%M%SZ", time.gmtime()), uuid.uuid4().hex[:8])
    ctx["out"] = str(root / CLONE_REL / ("out-%s" % ctx["run_id"]))
    run = Run(root, ctx, runner=runner, internal={**INTERNAL, **(internal or {})})
    store = root / CLONE_REL
    try:
        with cache_prune.run_lock(store):
            rc = run.execute(steps)
    except cache_prune.PruneRefusedError as err:
        print("%s: refused: %s" % (SELF, err), file=sys.stderr)
        return 2
    if rc == 0 and not run.failed:
        _prune_after(store)
    if run.failed:
        print(
            "%s: stopped at %s; the release record names every step's rc and wall time"
            % (SELF, run.failed),
            file=sys.stderr,
        )
    for line in sealed_untagged(run):
        print("%s: %s" % (SELF, line), file=sys.stderr)
    return rc


def stable_main(
    args: argparse.Namespace,
    asked: str,
    *,
    root: pathlib.Path | None,
    runner: Runner,
    gates: Callable[..., GateResult] | None,
    internal: dict[str, Callable[[Step, Run], int]] | None,
) -> int:
    """A stable promotion, past the ask: `STABLE_STEPS` in order, or their dry run. A real run takes the same launch check, prerequisites and store lock as an edge run; it writes no release-run record, since it pushes no git ref (mark_production moves `production` through the GitHub API)."""
    root = root or paths.repo_root()
    ctx = base_context(root, [], False)
    ctx["channel"] = STABLE
    ctx["asked"] = asked
    steps = list(STABLE_STEPS)
    if args.dry_run:
        return dry_run(root, args, steps, ctx, runner, gates or dry_stable_gates)
    module = _release_run_module(root)
    why = module.entry_refusal(root, os.getpid())
    if why:
        print(
            "%s: refused: this process is not the release entry: %s" % (SELF, why), file=sys.stderr
        )
        print(
            "%s: launch it as `%s=%s npm run release:local -- --channel stable`"
            % (SELF, ASK_ENV, asked),
            file=sys.stderr,
        )
        return 2
    refused = prereq_refusals(False, STABLE)
    if refused:
        for line in refused:
            print("%s: %s" % (SELF, line))
        return 1
    ctx["run_id"] = "%s-%s" % (time.strftime("%Y%m%dT%H%M%SZ", time.gmtime()), uuid.uuid4().hex[:8])
    ctx["out"] = str(root / CLONE_REL / ("out-%s" % ctx["run_id"]))
    run = Run(root, ctx, runner=runner, internal={**INTERNAL, **(internal or {})})
    try:
        with cache_prune.run_lock(root / CLONE_REL):
            rc = run.execute(steps)
    except cache_prune.PruneRefusedError as err:
        print("%s: refused: %s" % (SELF, err), file=sys.stderr)
        return 2
    if run.failed:
        print("%s: stopped at %s" % (SELF, run.failed), file=sys.stderr)
    return rc


def _prune_after(store: pathlib.Path) -> None:
    """After a successful run: drop the older clones, records and out directories. A path it cannot delete is named with its `sudo rm` line and never fails the release."""
    try:
        _deleted, stuck = cache_prune.prune(store)
    except (cache_prune.PruneRefusedError, OSError) as err:
        print("%s: cache prune skipped: %s" % (SELF, err), file=sys.stderr)
        return
    for path in stuck:
        print(
            "%s: cache prune could not delete %s; run: %s"
            % (SELF, path, cache_prune.sudo_line(path)),
            file=sys.stderr,
        )


def sealed_untagged(run: Run) -> list[str]:
    """The recovery lines when the seal succeeded and the tag push did not (review finding 7c25d047.3).

    `can_fail=False` buys retries with backoff, not certainty: a tag that still fails leaves `cli/v<V>/.released` with no `v<V>`, the bijection break Check Release State reddens main on. No row in the table can recover it, since the push needs the same remote that just failed, so the run says so loudly and names the one command that does, run from the operator's terminal (agent Bash is refused a v* tag push by block_unasked_release).
    """
    outcomes = run.ctx.get("outcomes", {})
    if outcomes.get("seal") != "success" or outcomes.get("tag-push") == "success":
        return []
    version, sha = run.ctx.get("version", "<V>"), run.ctx.get("sha", "<sha>")
    return [
        "SEALED WITHOUT A TAG: cli/v%s/.released exists and v%s was not pushed; Check Release State reddens main until it is."
        % (version, version),
        "  recover from the operator's terminal, in %s:" % run.ctx.get("clone", "<clone>"),
        "  PYTHONPATH=.ci python3 -m rediacc_ci.release.tag --version %s --sha %s --remote origin"
        % (version, sha),
    ]


def _with_domain(step: Step, domains: dict[str, str]) -> Step:
    if "{domain}" not in " ".join(step.argv):
        return step
    region = next((r for r in domains if step.id.endswith("-" + r)), "")
    return dataclasses.replace(
        step, argv=tuple(a.replace("{domain}", domains.get(region, "")) for a in step.argv)
    )


def dry_run(
    root: pathlib.Path,
    args: argparse.Namespace,
    steps: list[Step],
    ctx: Context,
    runner: Runner,
    gates: Callable[..., GateResult],
) -> int:
    print(
        "release:local --channel %s%s (dry run): no secret value is read and nothing is written"
        % (args.channel, _flags(args))
    )
    run = Run(
        root,
        ctx,
        runner=runner,
        internal={
            "channel-version": internal_channel_version,
            "rollback-labels": internal_rollback_labels,
        },
    )
    for step in steps:
        if step.section == "version" and step.readonly and run.run_step(step) != 0:
            break
    version = ctx.get("version")
    print(
        "version: %s%s"
        % (version or "unresolved", " (bump %s)" % ctx["bump"] if "bump" in ctx else "")
    )
    if ctx.get("branch_release") and ctx.get("branch_read"):
        print("branch release: origin's branches could not be read: %s" % ctx["branch_read"])
    if ctx.get("branch_release"):
        print(
            "branch release: %s at %s; the Workers report %s%s (%s=%s)"
            % (
                ctx["branch"],
                ctx["sha"][:12],
                version or "<version?>",
                ctx["build_meta"],
                ASK_ENV,
                ctx["asked"],
            )
        )
    refusals = list(
        prereq_refusals(False, STABLE)
        if args.channel == STABLE
        else prereq_refusals(args.workers_only)
    )
    result = gates(root, version, ctx)
    refusals += filter_workers(result.refusals, args.workers_only)
    notes, unjudged = list(result.notes), result.unjudged
    # The read-only gate rows past the version (the stable rollback-label search, the legal notice period) run too, once the version is known.
    for step in steps:
        gate_row = step.section == "gates" and step.readonly and step.kind != "gates"
        if not gate_row or not version or run.run_step(step) == 0:
            continue
        if step.release_only:
            notes.append("%s: the real run is refused until this passes (see above)" % step.id)
            unjudged += 1
        else:
            refusals.append("%s: refused (see above)" % step.id)
    print("gates:")
    for line in [*refusals, *notes] or ["local-gates: admitted"]:
        print("  %s" % line)
    print("profiles (key names only):")
    for p in sorted({p for s in steps for p in s.profiles}):
        print("  %s: %s" % (p, " ".join(profile_keys([p]))))
    print("steps (%d):" % len(steps))
    for line in describe(steps, ctx):
        print(line)
    if refusals:
        print("refused: %d refusal(s): %s" % (len(refusals), ", ".join(_codes(refusals))))
        return 1
    print(
        "admitted: every %sgate passes%s; the run above is what `%snpm run release:local -- --channel %s%s` executes"
        % (
            "judged " if unjudged else "",
            " (%d not judged under --dry-run, see the notes)" % unjudged if unjudged else "",
            "%s=%s " % (ASK_ENV, ctx["asked"]) if args.channel == STABLE else "",
            args.channel,
            _flags(args),
        )
    )
    return 0


def _flags(args: argparse.Namespace) -> str:
    """The run's flags after `--channel <c>`, as typed, `--dry-run` left out."""
    flags = ""
    if args.workers_only:
        flags += " --workers-only"
        if args.regions:
            flags += " --regions %s" % args.regions
    if args.branch_release:
        flags += " --branch-release"
    if args.commit:
        flags += " --commit %s" % args.commit
    return flags


def _codes(lines: list[str]) -> list[str]:
    """The refusal codes, in order, once each: `ci-quick` from `local-gates: ci-quick: ...`, `prereq:aws` from `prereq: aws: ...`."""
    out: list[str] = []
    for line in lines:
        parts = [p.strip() for p in line.split(":")]
        code = parts[1] if parts[0] == "local-gates" and len(parts) > 1 else ":".join(parts[:2])
        if code not in out:
            out.append(code)
    return out


VERBS = {
    "_bind": bind_main,
    "_write-record": write_record_main,
    "_lock-check": lock_check_main,
    "_provenance": provenance_main,
    "_assist": assist_main,
    "_launch-probe": launch_probe_main,
}


def entry(argv: list[str]) -> int:
    if argv and argv[0] in VERBS:
        return VERBS[argv[0]](argv[1:])
    return main(argv)


if __name__ == "__main__":
    raise SystemExit(entry(sys.argv[1:]))

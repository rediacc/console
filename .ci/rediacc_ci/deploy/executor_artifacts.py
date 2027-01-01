"""Durable, versioned executor artifacts: what the proxy container image is built from (PLAN-proxy-cd-six-targets, Design item 8, box A1).

    PYTHONPATH=.ci python3 -m rediacc_ci.deploy.executor_artifacts stage --version V --bundle-dir D --renet P (--natives-tar T | --node-modules N)
    PYTHONPATH=.ci python3 -m rediacc_ci.deploy.executor_artifacts fetch --version V --dest workers/proxy/stage/
    PYTHONPATH=.ci python3 -m rediacc_ci.deploy.executor_artifacts stage-local [--dest workers/proxy/stage/] [--image-smoke-only]
    PYTHONPATH=.ci python3 -m rediacc_ci.deploy.executor_artifacts retain --current V --previous V [--apply]

THE LAYOUT. `executor/v<V>/` in the releases R2 bucket (`RELEASES_BUCKET`) holds five objects: `cli-bundle.cjs` and `package.json` (the `cli-bundle-<sha>` CI artifact, ci-build-docker.yml), `renet-linux-amd64` (the `renet-binaries-<sha>` artifact), `node-natives-linux-x64.tar` (ssh2 and cpu-features at the lockfile versions) and `manifest.json` (each file's sha256 and size, the version and the git sha). The proxy Dockerfile copies the fetched directory, runs `sha256sum -c` against the manifest and builds nothing from source.

WRITE-ONCE. The manifest is the commit marker and is written LAST, so a run that dies part-way leaves no manifest and the version is simply not staged. A stage whose version already has a manifest compares sha256s: all equal skips (a CD retry is a no-op), any unequal refuses and writes nothing, so a version names one set of bytes for ever.

FETCH VERIFIES. Every file is hashed after download and compared with the manifest's sha256 and size. A mismatch refuses, removes the bad file and leaves the destination without a manifest, so a half-verified directory never looks complete.

U3 (the licence key in the renet artifact). `ci-build-renet.yml` builds renet with `ACCOUNT_ED25519_PUBLIC_KEY` from the bws secret of that name, and `build_renet.py` bakes it through `-ldflags`; `cd-deploy-account.yml` and `cd-deploy-worker.yml` read the same single secret name, so the CI artifact is meant to carry the production licence public key. Whether edge and stable verify with it is settled by the live deploy run, not by this module. The artifact lives one day (`retention-days: 1`), so `stage` runs in the same CD pipeline that built it. `stage` takes the renet path as an argument, so a renet built in CD with the key bound through bws drops in with no change here.

THE RENET GATE. `fetch` and `stage-local` hand a renet to an image, so both run `release.renet_key_gate`'s verdict on it (`check_renet`) and refuse a wrongly keyed one, with the expected key from `ACCOUNT_ED25519_PUBLIC_KEY`. Staleness is what the deploy names: `fetch` and `stage` refuse a baked version other than the named one; `stage-local` refuses a `vcs.revision` other than the renet this tree builds, the checkout's HEAD or, with no checkout, the gitlink. `stage` checks the version, and the key too when `ACCOUNT_ED25519_PUBLIC_KEY` is bound (its CD job binds none), and `fetch` checks both before any image is built. The build info is read from the binary's bytes, so no step needs a Go toolchain. `stage-local --image-smoke-only` skips the gate for a stage that never leaves its job, the CI image smoke, whose job holds no key and no submodule; a deploy never passes it. A gate at staging cannot end the exposure of a long-lived image: that is why an executor never uploads renet at all (`packages/cli/src/services/renet/renet-execution.ts`, `inExecutor`).

RETENTION. `select_prune` keeps the newest `KEEP_RELEASES` versions plus the current and previous production versions, whatever their age, and refuses when the current version is unknown (unknown is never prunable).

ENVIRONMENT. `CLOUDFLARE_R2_ENDPOINT` plus the `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` the aws CLI reads, as `promote_r2_to_stable` does. Every call goes through `awscli.run`. `ACCOUNT_ED25519_PUBLIC_KEY` is the renet gate's expected key.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
from typing import TYPE_CHECKING, cast

from rediacc_ci import paths
from rediacc_ci.core import awscli
from rediacc_ci.dev import git_bounded
from rediacc_ci.release import renet_key_gate
from rediacc_ci.release.list_edge_releases import semver
from rediacc_ci.release.retention_contract import KEEP_RELEASES
from rediacc_ci.well_known import RELEASES_BUCKET, RENET_REPO

if TYPE_CHECKING:
    from collections.abc import Sequence

SELF = "executor_artifacts"
BUCKET = RELEASES_BUCKET
PREFIX = "executor/"

BUNDLE = "cli-bundle.cjs"
PACKAGE_JSON = "package.json"
RENET = "renet-linux-amd64"
NATIVES = "node-natives-linux-x64.tar"
MANIFEST = "manifest.json"
FILES = (BUNDLE, PACKAGE_JSON, RENET, NATIVES)

# The native modules the container needs next to the bundle, at the lockfile's versions.
NATIVE_MODULES = ("ssh2", "cpu-features")

LOCAL_VERSION = "0.0.0-local"
DEFAULT_DEST = "workers/proxy/stage"

_VERSION_RE = re.compile(r"^[0-9]+\.[0-9]+\.[0-9]+(-branch\.[0-9a-f]{7,40})?$")

# Where a Go binary's build info starts for renet's own module (an embedded Go asset carries its own), and the sentinel Go writes after it (cmd/go/internal/modload `infoEnd`).
_RENET_MODINFO_START = ("path\tgithub.com/%s/cmd/renet\n" % RENET_REPO).encode()
_GO_MODINFO_END = bytes.fromhex("f932433186182072008242104116d8f2")
# A bound on the build-info text, so a file with no end sentinel is not read to its end.
_MODINFO_MAX_BYTES = 256 * 1024
_VCS_REVISION = re.compile(r"^build\tvcs\.revision=([0-9a-f]+)$", re.MULTILINE)
_VCS_MODIFIED = re.compile(r"^build\tvcs\.modified=true$", re.MULTILINE)


class ArtifactError(Exception):
    """A refusal. The message is printed by `main` and the exit status is 1."""


def key_for(version: str, name: str) -> str:
    return "%sv%s/%s" % (PREFIX, version, name)


def check_version(version: str, *, local: bool = False) -> str:
    if local and version == LOCAL_VERSION:
        return version
    if not _VERSION_RE.match(version):
        raise ArtifactError(
            "%s: version %r is not a plain release version (X.Y.Z)" % (SELF, version)
        )
    return version


def sha256_file(path: pathlib.Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def endpoint() -> str:
    found = os.environ.get("CLOUDFLARE_R2_ENDPOINT", "")
    if not found:
        raise ArtifactError("%s: CLOUDFLARE_R2_ENDPOINT must be set" % SELF)
    return found


# ---- manifest ---------------------------------------------------------------


def build_manifest(
    version: str, git_sha: str, sources: dict[str, pathlib.Path]
) -> dict[str, object]:
    """The manifest of `sources` (name -> local file). Every name in `FILES` must be present."""
    missing = [name for name in FILES if name not in sources]
    if missing:
        raise ArtifactError("%s: missing source file(s): %s" % (SELF, ", ".join(missing)))
    files = {}
    for name in FILES:
        path = sources[name]
        if not path.is_file():
            raise ArtifactError("%s: %s is not a file: %s" % (SELF, name, path))
        files[name] = {"sha256": sha256_file(path), "size": path.stat().st_size}
    return {"version": version, "git_sha": git_sha, "files": files}


def manifest_bytes(manifest: dict[str, object]) -> bytes:
    return (json.dumps(manifest, indent=2, sort_keys=True) + "\n").encode()


def parse_manifest(text: str, version: str) -> dict[str, dict[str, object]]:
    """The `files` table of a manifest, validated for shape and for naming `version`."""
    try:
        doc = json.loads(text)
        files = doc["files"]
        named = doc["version"]
        doc["git_sha"]
    except (ValueError, KeyError, TypeError) as exc:
        raise ArtifactError(
            "%s: manifest.json of v%s is malformed (%s)" % (SELF, version, exc)
        ) from exc
    if named != version:
        raise ArtifactError(
            "%s: manifest.json names version %r, expected %r" % (SELF, named, version)
        )
    for name in FILES:
        entry = files.get(name) if isinstance(files, dict) else None
        if (
            not isinstance(entry, dict)
            or not isinstance(entry.get("sha256"), str)
            or not isinstance(entry.get("size"), int)
        ):
            raise ArtifactError(
                "%s: manifest.json of v%s has no valid entry for %s" % (SELF, version, name)
            )
    return files


# ---- aws --------------------------------------------------------------------


def _aws(
    args: list[str], *, capture: bool = True, outfile: str = ""
) -> subprocess.CompletedProcess[bytes]:
    """One `aws s3api` call. `outfile` is get-object's positional output path, kept last."""
    argv = [awscli.AWS, "s3api", *args, "--bucket", BUCKET, "--endpoint-url", endpoint()]
    if outfile:
        argv.append(outfile)
    return awscli.run(
        argv,
        stdout=subprocess.PIPE if capture else subprocess.DEVNULL,
        stderr=subprocess.PIPE,
        env=_aws_env(),
    )


def _aws_env() -> dict[str, str]:
    """The process environment with the aws CLI's key names filled from the `r2-artifacts` names (`CLOUDFLARE_R2_*`) where unset, so a step bound to that profile alone reaches the bucket."""
    out = dict(os.environ)
    for aws_name, r2_name in (
        ("AWS_ACCESS_KEY_ID", "CLOUDFLARE_R2_ACCESS_KEY_ID"),
        ("AWS_SECRET_ACCESS_KEY", "CLOUDFLARE_R2_SECRET_ACCESS_KEY"),
    ):
        if not out.get(aws_name) and out.get(r2_name):
            out[aws_name] = out[r2_name]
    return out


def _absent(stderr: str) -> bool:
    return "NoSuchKey" in stderr or "Not Found" in stderr or "(404)" in stderr


def get_object(key: str, dest: pathlib.Path) -> bool:
    """Download `key` to `dest`. False when the key does not exist; any other failure refuses."""
    proc = _aws(["get-object", "--key", key], capture=False, outfile=str(dest))
    if proc.returncode == 0:
        return True
    err = proc.stderr.decode("utf-8", errors="replace")
    if _absent(err):
        return False
    raise ArtifactError(
        "%s: aws get-object %s failed (rc %d): %s" % (SELF, key, proc.returncode, err.strip())
    )


def put_object(key: str, source: pathlib.Path, content_type: str) -> None:
    proc = _aws(
        [
            "put-object",
            "--key",
            key,
            "--body",
            str(source),
            "--content-type",
            content_type,
            "--cache-control",
            "public, max-age=31536000, immutable",
        ],
        capture=False,
    )
    if proc.returncode != 0:
        raise ArtifactError(
            "%s: aws put-object %s failed (rc %d): %s"
            % (SELF, key, proc.returncode, proc.stderr.decode("utf-8", errors="replace").strip())
        )


def list_versions(*, complete_only: bool = False) -> list[str]:
    """Every version with any object under `executor/v<V>/`, so a half-deleted version is listed and a later retain retries it; `complete_only` keeps just the versions whose manifest exists (the staged ones)."""
    proc = _aws(["list-objects-v2", "--prefix", PREFIX, "--output", "json"])
    if proc.returncode != 0:
        raise ArtifactError(
            "%s: aws list-objects-v2 failed (rc %d): %s"
            % (SELF, proc.returncode, proc.stderr.decode("utf-8", errors="replace").strip())
        )
    text = proc.stdout.decode()
    contents = json.loads(text).get("Contents") or [] if text.strip() else []
    found = set()
    for entry in contents:
        match = re.match(r"^executor/v([0-9]+\.[0-9]+\.[0-9]+)/([^/]+)$", entry["Key"])
        if match and (not complete_only or match.group(2) == MANIFEST):
            found.add(match.group(1))
    return sorted(found, key=lambda v: semver(v) or (0, 0, 0))


def delete_version(version: str) -> None:
    """Delete one version's objects, manifest FIRST so a half-deleted version never reads as staged."""
    proc = _aws(["delete-object", "--key", key_for(version, MANIFEST)], capture=False)
    if proc.returncode != 0:
        # A non-zero rc does not prove the delete failed (a dropped response can follow a delete that landed), so the version is treated as possibly staged; a retry is idempotent.
        raise ArtifactError(
            "%s: aws delete-object %s failed (rc %d)"
            % (SELF, key_for(version, MANIFEST), proc.returncode)
        )
    failed: list[str] = []
    for name in FILES:
        proc = _aws(["delete-object", "--key", key_for(version, name)], capture=False)
        if proc.returncode != 0:
            failed.append("%s (rc %d)" % (key_for(version, name), proc.returncode))
    if failed:
        # Every file is attempted, so one failure strands only itself; `list_versions` lists any version with a remaining object, so a later `retain` retries the rest.
        raise ArtifactError("%s: aws delete-object failed for %s" % (SELF, ", ".join(failed)))


# ---- the renet gate ---------------------------------------------------------


def renet_build_text(binary: pathlib.Path) -> str:
    """The build info of a renet binary, in the shape `go version -m` prints it, read from its bytes so no step needs a Go toolchain. Refuses bytes that are not a renet build."""
    data = binary.read_bytes()
    start = data.find(_RENET_MODINFO_START)
    if start < 0:
        raise ArtifactError(
            "%s: %s is not a renet build (no build info for its module)" % (SELF, binary)
        )
    window = data[start : start + _MODINFO_MAX_BYTES]
    end = window.find(_GO_MODINFO_END)
    return (window if end < 0 else window[:end]).decode("latin-1")


def tree_renet_revision(root: pathlib.Path) -> str:
    """The renet commit this tree builds: the checkout's HEAD, or the gitlink when private/renet is not checked out. An empty directory must not reach the console's own HEAD, hence the `.git` test."""
    submodule = root / "private" / "renet"
    argv = (
        ["git", "-C", str(submodule), "rev-parse", "HEAD"]
        if (submodule / ".git").exists()
        else ["git", "-C", str(root), "rev-parse", "HEAD:private/renet"]
    )
    proc = subprocess.run(argv, capture_output=True, text=True, check=False)
    found = proc.stdout.strip()
    if proc.returncode != 0 or not found:
        raise ArtifactError(
            "%s: cannot name the renet revision of %s, so a stale renet could not be told apart: %s"
            % (SELF, root, proc.stderr.strip())
        )
    return found


def _refuse_a_wrong_key(binary: pathlib.Path, info: renet_key_gate.BuildInfo) -> None:
    """`release.renet_key_gate`'s verdict. Its messages carry fingerprints, never a key."""
    try:
        want = renet_key_gate.expected_fingerprint(os.environ.get("ACCOUNT_ED25519_PUBLIC_KEY", ""))
    except renet_key_gate.KeyGateError as exc:
        raise ArtifactError("%s: %s" % (SELF, exc)) from exc
    reasons, _have = renet_key_gate.refusals(info, want)
    if reasons:
        raise ArtifactError("%s: refused %s: %s" % (SELF, binary, "; ".join(reasons)))


def check_renet(
    binary: pathlib.Path,
    *,
    version: str | None = None,
    tree: pathlib.Path | None = None,
    key: bool = True,
) -> None:
    """Refuse a renet that is wrongly keyed (`key`), stamped with a version other than `version`, or built from a revision other than the one `tree` builds."""
    text = renet_build_text(binary)
    info = renet_key_gate.parse_build_info(text)
    if key:
        _refuse_a_wrong_key(binary, info)
    if version is not None and info.version != version:
        raise ArtifactError(
            "%s: refused %s as stale: it is stamped v%s and this deploy names v%s"
            % (SELF, binary, info.version or "(none)", version)
        )
    if tree is None:
        return
    match = _VCS_REVISION.search(text)
    if match is None:
        raise ArtifactError(
            "%s: refused %s: it carries no vcs.revision, so nothing shows it was built from this tree"
            % (SELF, binary)
        )
    want = tree_renet_revision(tree)
    if match.group(1) != want:
        raise ArtifactError(
            "%s: refused %s as stale: built from renet %s, and this tree builds %s. Rebuild it with rediacc_ci.build.build_renet"
            % (SELF, binary, match.group(1)[:12], want[:12])
        )
    if _VCS_MODIFIED.search(text):
        print(
            "%s: %s was built from a modified renet tree at %s (vcs.modified=true)"
            % (SELF, binary, want[:12]),
            file=sys.stderr,
        )


# ---- stage / fetch ----------------------------------------------------------


def stage(version: str, git_sha: str, sources: dict[str, pathlib.Path]) -> str:
    """Write `executor/v<version>/` once. Returns `staged` or `skipped`; refuses when the version exists with other bytes, or when the incoming renet is stamped with another version, or (with `ACCOUNT_ED25519_PUBLIC_KEY` bound) wrongly keyed: the objects are write-once, so a bad renet must not be written. The renet check runs before the existing-manifest comparison, so a retry of an already staged version whose incoming renet is wrongly keyed is refused rather than returning `skipped`."""
    check_version(version)
    manifest = build_manifest(version, git_sha, sources)
    check_renet(
        sources[RENET],
        version=version,
        key=bool(os.environ.get("ACCOUNT_ED25519_PUBLIC_KEY", "").strip()),
    )
    with tempfile.TemporaryDirectory(prefix="executor-stage-") as tmp:
        existing = pathlib.Path(tmp) / MANIFEST
        if get_object(key_for(version, MANIFEST), existing):
            files = parse_manifest(existing.read_text(), version)
            new_files = cast("dict[str, dict[str, object]]", manifest["files"])
            unequal = [name for name in FILES if files[name]["sha256"] != new_files[name]["sha256"]]
            if unequal:
                raise ArtifactError(
                    "%s: v%s is already staged with different bytes (%s); a staged version is write-once, so cut a new version"
                    % (SELF, version, ", ".join(unequal))
                )
            return "skipped"
        for name in FILES:
            put_object(key_for(version, name), sources[name], "application/octet-stream")
        out = pathlib.Path(tmp) / "manifest.out.json"
        out.write_bytes(manifest_bytes(manifest))
        put_object(key_for(version, MANIFEST), out, "application/json")
    return "staged"


def fetch(version: str, dest: pathlib.Path) -> dict[str, dict[str, object]]:
    """Download and verify `executor/v<version>/` into `dest`. Refuses on any sha256 or size mismatch, and on a renet the gate refuses (`check_renet`), removing it and writing no manifest."""
    check_version(version)
    dest.mkdir(parents=True, exist_ok=True)
    manifest_path = dest / MANIFEST
    manifest_path.unlink(missing_ok=True)
    with tempfile.TemporaryDirectory(prefix="executor-fetch-") as tmp:
        staged_manifest = pathlib.Path(tmp) / MANIFEST
        if not get_object(key_for(version, MANIFEST), staged_manifest):
            raise ArtifactError(
                "%s: v%s is not staged (no %s)" % (SELF, version, key_for(version, MANIFEST))
            )
        files = parse_manifest(staged_manifest.read_text(), version)
        for name in FILES:
            target = dest / name
            if not get_object(key_for(version, name), target):
                raise ArtifactError(
                    "%s: v%s lists %s but the object is missing" % (SELF, version, name)
                )
            verify_file(target, files[name], version)
        try:
            check_renet(dest / RENET, version=version)
        except ArtifactError:
            (dest / RENET).unlink(missing_ok=True)
            raise
        shutil.copyfile(staged_manifest, manifest_path)
    return files


def verify_file(path: pathlib.Path, entry: dict[str, object], version: str) -> None:
    got = sha256_file(path)
    if got != entry["sha256"] or path.stat().st_size != entry["size"]:
        path.unlink(missing_ok=True)
        raise ArtifactError(
            "%s: %s of v%s does not match its manifest (sha256 %s, expected %s)"
            % (SELF, path.name, version, got, entry["sha256"])
        )


# ---- natives, local ---------------------------------------------------------


def locked_version(lockfile: pathlib.Path, package: str) -> str:
    doc = json.loads(lockfile.read_text())
    entry = doc.get("packages", {}).get("node_modules/%s" % package)
    if not entry or "version" not in entry:
        raise ArtifactError("%s: %s is not in %s" % (SELF, package, lockfile))
    return str(entry["version"])


def build_natives_tar(
    node_modules: pathlib.Path, lockfile: pathlib.Path, out: pathlib.Path
) -> pathlib.Path:
    """A tar of `node_modules/{ssh2,cpu-features}` (entries named `node_modules/<pkg>/...`), refused unless each installed version equals the lockfile's.

    Entries are sorted with zeroed owner and mtime, so equal trees give equal bytes.
    """
    with tarfile.open(out, "w") as tar:
        for package in NATIVE_MODULES:
            root = node_modules / package
            manifest = root / "package.json"
            if not manifest.is_file():
                raise ArtifactError(
                    "%s: %s is not installed under %s (run npm ci and npm run install:natives)"
                    % (SELF, package, node_modules)
                )
            installed = json.loads(manifest.read_text()).get("version")
            wanted = locked_version(lockfile, package)
            if installed != wanted:
                raise ArtifactError(
                    "%s: %s is installed at %s but the lockfile pins %s"
                    % (SELF, package, installed, wanted)
                )
            members = sorted(p for p in root.rglob("*") if not p.is_dir() or p.is_symlink())
            for path in members:
                info = tar.gettarinfo(
                    str(path),
                    arcname="node_modules/%s/%s" % (package, path.relative_to(root).as_posix()),
                )
                info.uid = info.gid = 0
                info.uname = info.gname = ""
                info.mtime = 0
                if info.isfile():
                    with path.open("rb") as handle:
                        tar.addfile(info, handle)
                else:
                    tar.addfile(info)
    return out


def verify_natives_tar(tar_path: pathlib.Path, lockfile: pathlib.Path) -> None:
    """Refuse a supplied natives tar unless each package's `package.json` inside it carries the lockfile's version."""
    with tarfile.open(tar_path) as tar:
        for package in NATIVE_MODULES:
            member = "node_modules/%s/package.json" % package
            try:
                handle = tar.extractfile(member)
            except KeyError:
                handle = None
            if handle is None:
                raise ArtifactError("%s: %s has no %s" % (SELF, tar_path, member))
            packed = json.loads(handle.read().decode()).get("version")
            wanted = locked_version(lockfile, package)
            if packed != wanted:
                raise ArtifactError(
                    "%s: %s holds %s at %s but the lockfile pins %s"
                    % (SELF, tar_path, package, packed, wanted)
                )


def git_head() -> str:
    proc = git_bounded.run(
        ["git", "rev-parse", "HEAD"],
        timeout=git_bounded.GIT_TIMEOUT_S,
        capture_output=True,
        text=True,
        cwd=paths.repo_root(),
    )
    return proc.stdout.strip() if proc.returncode == 0 else "unknown"


def stage_local(
    dest: pathlib.Path, root: pathlib.Path, git_sha: str, *, image_smoke_only: bool = False
) -> dict[str, object]:
    """Bench and local runs: the same directory `fetch` produces, from a tree build (no R2). A renet the gate refuses stages nothing; `image_smoke_only` skips the gate for a stage that never leaves its job."""
    cli = root / "packages" / "cli"
    sources = {
        BUNDLE: cli / "dist" / "cli-bundle.cjs",
        PACKAGE_JSON: cli / "package.json",
        RENET: root / "private" / "bin" / RENET,
    }
    absent = [str(p) for p in sources.values() if not p.is_file()]
    if absent:
        raise ArtifactError("%s: tree build output missing: %s" % (SELF, ", ".join(absent)))
    if not image_smoke_only:
        check_renet(sources[RENET], tree=root)
    dest.mkdir(parents=True, exist_ok=True)
    (dest / MANIFEST).unlink(missing_ok=True)
    for name, source in sources.items():
        # copy2 keeps the exec bit renet needs to run from the stage dir
        shutil.copy2(source, dest / name)
    build_natives_tar(root / "node_modules", root / "package-lock.json", dest / NATIVES)
    manifest = build_manifest(LOCAL_VERSION, git_sha, {name: dest / name for name in FILES})
    (dest / MANIFEST).write_bytes(manifest_bytes(manifest))
    return manifest


# ---- retention --------------------------------------------------------------


def select_prune(
    versions: Sequence[str],
    current: str,
    previous: str,
    keep: int = KEEP_RELEASES,
    complete: Sequence[str] | None = None,
) -> list[str]:
    """The staged versions that may be deleted: everything outside the newest `keep`, except the current and previous production versions.

    `complete` names the versions that carry a manifest; the `keep` slots are counted among those only, so a partial version (a stage that died before its manifest) never pushes a complete one out. Only the single newest listed version is protected as a possible stage still uploading, and only when it is a partial newer than every complete one (with no complete version at all, that is the newest version overall); every other partial is a dead stage and is prunable. No timestamps exist here, so that one partial stays protected until a newer version is staged or it is completed. Omitted, every listed version counts.

    Refuses an empty `current` (unknown is never prunable) and a version that is not X.Y.Z.
    """
    if not current:
        raise ArtifactError(
            "%s: the current production version is unknown, so nothing is prunable" % SELF
        )
    ordered = []
    for version in versions:
        triple = semver(version)
        if triple is None:
            raise ArtifactError("%s: %r is not a plain release version" % (SELF, version))
        ordered.append((triple, version))
    ordered.sort(reverse=True)
    slots = ordered if complete is None else [(t, v) for t, v in ordered if v in set(complete)]
    protected = {version for _, version in slots[: max(keep, 0)]}
    if complete is not None:
        newest = slots[0][0] if slots else None
        if ordered and (newest is None or ordered[0][0] > newest):
            protected.add(ordered[0][1])
    protected.update(v for v in (current, previous) if v)
    return sorted(
        (v for _, v in ordered if v not in protected), key=lambda v: semver(v) or (0, 0, 0)
    )


# ---- CLI --------------------------------------------------------------------


def _sources_from_args(args: argparse.Namespace, scratch: pathlib.Path) -> dict[str, pathlib.Path]:
    bundle = pathlib.Path(args.bundle_dir)
    sources = {
        BUNDLE: bundle / BUNDLE,
        PACKAGE_JSON: bundle / PACKAGE_JSON,
        RENET: pathlib.Path(args.renet),
    }
    if args.natives_tar:
        verify_natives_tar(pathlib.Path(args.natives_tar), paths.repo_root() / "package-lock.json")
        sources[NATIVES] = pathlib.Path(args.natives_tar)
    elif args.node_modules:
        root = paths.repo_root()
        sources[NATIVES] = build_natives_tar(
            pathlib.Path(args.node_modules), root / "package-lock.json", scratch / NATIVES
        )
    else:
        raise ArtifactError("%s: stage needs --natives-tar or --node-modules" % SELF)
    return sources


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog=SELF, description=__doc__.split("\n", 1)[0])
    sub = parser.add_subparsers(dest="verb", required=True)
    st = sub.add_parser("stage", help="write executor/v<V>/ once")
    st.add_argument("--version", required=True)
    st.add_argument(
        "--bundle-dir",
        required=True,
        help="directory holding cli-bundle.cjs and package.json (the cli-bundle artifact)",
    )
    st.add_argument(
        "--renet", required=True, help="the renet-linux-amd64 binary (the renet-binaries artifact)"
    )
    st.add_argument("--natives-tar")
    st.add_argument("--node-modules")
    st.add_argument("--git-sha", default="")
    fe = sub.add_parser("fetch", help="download and verify executor/v<V>/")
    fe.add_argument("--version", required=True)
    fe.add_argument("--dest", default=DEFAULT_DEST)
    sl = sub.add_parser(
        "stage-local", help="the same directory from a tree build, for bench and local runs"
    )
    sl.add_argument("--dest", default=DEFAULT_DEST)
    sl.add_argument("--git-sha", default="")
    sl.add_argument(
        "--image-smoke-only",
        action="store_true",
        help="skip the renet gate, for the CI image smoke only: the stage never leaves its job, which holds no key and no submodule",
    )
    rt = sub.add_parser(
        "retain", help="list (and with --apply delete) the versions retention releases"
    )
    rt.add_argument("--current", required=True)
    rt.add_argument("--previous", default="")
    rt.add_argument("--keep", type=int, default=KEEP_RELEASES)
    rt.add_argument("--apply", action="store_true")
    return parser


def main(argv: list[str] | None = None) -> int:
    args = _parser().parse_args(argv)
    try:
        if args.verb == "stage":
            with tempfile.TemporaryDirectory(prefix="executor-natives-") as scratch:
                sources = _sources_from_args(args, pathlib.Path(scratch))
                outcome = stage(args.version, args.git_sha or git_head(), sources)
            print("%s: v%s %s" % (SELF, args.version, outcome))
        elif args.verb == "fetch":
            files = fetch(args.version, pathlib.Path(args.dest))
            print(
                "%s: v%s verified into %s (%d files)" % (SELF, args.version, args.dest, len(files))
            )
        elif args.verb == "stage-local":
            manifest = stage_local(
                pathlib.Path(args.dest),
                paths.repo_root(),
                args.git_sha or git_head(),
                image_smoke_only=args.image_smoke_only,
            )
            print("%s: local build staged into %s (%s)" % (SELF, args.dest, manifest["version"]))
        else:
            doomed = select_prune(
                list_versions(),
                args.current,
                args.previous,
                args.keep,
                complete=list_versions(complete_only=True),
            )
            for version in doomed:
                print("%s: %s v%s" % (SELF, "deleting" if args.apply else "would delete", version))
                if args.apply:
                    delete_version(version)
            if not doomed:
                print("%s: nothing to prune" % SELF)
    except ArtifactError as exc:
        print(exc, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

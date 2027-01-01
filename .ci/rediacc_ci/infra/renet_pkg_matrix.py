#!/usr/bin/env python3
"""The `Renet pkg matrix` job: renet's Ceph and GPU package flows, run for real in one container per non-apt distro.

PLAN-renet-ceph-gpu-non-apt.md, box P6 (section 2d item 1). Rocky 10 and CentOS Stream 10 kernels carry no btrfs, so they can never run the E2E Ceph suites; this container run is the only CI proof those two get, and it is the cheap first line for Fedora 43, Oracle Linux 10 and openSUSE Leap 16.0.

Subcommands, one per workflow step, so each `run:` stays one line:

  scope   (job `Renet pkg scope`) decide whether this event runs the matrix and the non-apt E2E Ceph Workers
          legs. Every non-PR event (the nightly schedule, the rehearsal dispatch) runs them. A pull request
          runs them when it touches a WATCHED path: one of CONSOLE_PATHS, or one of RENET_PATHS inside the
          private/renet submodule (read by diffing the submodule between the pointer the PR's base carries
          and the one its head carries), or when it carries the `full-ci` label. Writes `hit=true|false`.
  run     (job `Renet pkg matrix (<distro>)`, step `Run the package matrix`) start the distro's container
          with the given renet mounted, and execute, in order, every check in the module's CHECKS list. All
          checks run even after one fails, so a red leg reports every broken rule at once, and the leg exits 1
          when any failed.
  upstream (same job, step `OBS upstream serves the pin`, zypper legs) the UPSTREAM check below, on its own.
          It asks a host outside the repository and goes red when OBS publishes a rebuild, with no change to
          the commit. Inside `run` that drift shared one step verdict with the install checks, so the nightly
          soak waiver (rediacc_ci.release.nightly_tested_edge, OBS_UPSTREAM_STEP) could not tell an OBS
          rebuild from a broken install; split out on 2026-10-21 (PLAN-plan-per-pr-loop R1 B).

WHAT `run` PROVES, per distro:

  * `renet ceph install --profile admin`, `--profile client` and `--profile fork-dest` exit 0;
  * MIRROR SERVES THE PIN (plan section 2a, D2): the pinned ceph-common and cephadm resolve from the repository
    renet configured (Fedora `fedora`, OBS `rediacc-ceph-squid`). On EL10 no repository has it: renet gives dnf the
    address of each package in the archive of the CentOS build system, so there the check reads that the installed
    pinned build came in by address. With `--obs-mirror` (the Leap
    leg in CI) that repository is the captured OBS mirror, so this proves the artifact lists the pin;
  * SIGNATURES CHECKED (EL10): dnf checks a package given by address only when told to, and the install looks the
    same without it. So the install command is read back from dnf's history and must carry both options
    (SIGNATURE_OPTIONS). A command that cannot be read is a FAIL;
  * OBS MIRROR (`--obs-mirror`, zypper legs; PLAN-renet-obs-mirror.md section 4 item 4): before the container
    starts, the `obs-mirror-v1-opensuse-16.0-<pin>` tag for the host.opensuse-16.0 pin is pulled and verified
    (obs_mirror's `fetch`), bind-mounted read-only at /srv/obs-mirror, and /etc/rediacc/ceph-zypper-mirror is
    written as `dir:/srv/obs-mirror`, the same file a customer would write. OBS keeps only its latest build, so
    the mirror is what keeps the pinned build installable. A fetch miss is a FAIL naming the pin and the fix
    (dispatch ci-obs-mirror while OBS still serves it), and no other check runs: against OBS they would prove
    nothing about the mirror;
  * `rpm -q ceph-common cephadm` equals the host.<target> pin in private/renet/.ceph-image-pin, and
    `rbd --version` reports its host-version;
  * the sqlite CLI answers `sqlite3 --version`, and podman is neither installed nor on PATH (cephadm prefers
    podman over docker, plan section 1);
  * THE LOCK: an upgrade dry run (`dnf upgrade --assumeno`, `zypper -n up --dry-run`) lists no Ceph package.
    zypper prints a notice naming every LOCKED package before the transaction, so only its "going to be
    upgraded" and "going to be downgraded" sections are read, never a grep over the whole output (P2's
    finding). On dnf the same dry run is repeated with the lock lifted as a CONTROL: dnf must then try to move
    a Ceph package, or the lock check could not have failed. EL10 has no repository with a newer build any more, so
    both dry runs get the SIG mirror for their own length (NEWER_CEPH). The attempt shows as a transaction row, or as the
    error "cannot install the best update candidate for package ceph-common...": on CentOS Stream 10 every
    newer Ceph build links a library EPEL replaced, so there the unlocked upgrade stops on that error. A
    control without either is a warning, since it only means the repository has no newer build yet. A host
    without ceph-common fails the check, since nothing is held there;
  * `renet setup --gpu-resolve-only` for AMD and for Nvidia (box P5): the GPU repository setup for real,
    then a resolve-only install.

WHAT `upstream` PROVES:

  * UPSTREAM (zypper legs, SCHEDULED RUNS ONLY; PLAN-renet-obs-mirror.md section 5): the ceph-common/cephadm
    EVR the OBS origin's gpg-verified `primary` lists (obs_mirror's `upstream` logic, imported) equals the
    host.opensuse-16.0 pin. OBS keeps only its latest build, so a mismatch means the pinned build is gone and
    customer Leap installs fail until the one-line pin bump ships. The check runs from the runner, not the
    container, and only when `--event schedule`: an OBS rebuild must never redden an unrelated pull request.
    Without `--obs-mirror` every other event prints `[SKIP] ... skipped: nightly-only` instead of passing
    silently. Under `--obs-mirror` the leg installs the pin from the captured tree whatever OBS serves, so
    upstream is read on every event: a moved or unreadable upstream is still a FAIL on the nightly (plan Q5)
    and a `::warning::` on a passing check on every other event.
"""

from __future__ import annotations

import argparse
import dataclasses
import os
import pathlib
import re
import subprocess
import sys
import uuid
from typing import TYPE_CHECKING

from rediacc_ci import log, proc
from rediacc_ci.core import pins
from rediacc_ci.dev import git_bounded
from rediacc_ci.infra import obs_mirror
from rediacc_ci.infra.vm_bake_image import BakeImageError

if TYPE_CHECKING:
    from collections.abc import Callable, Sequence

ROOT = pathlib.Path(__file__).resolve().parents[3]
PIN_FILE = ROOT / "private" / "renet" / ".ceph-image-pin"

# The repository id renet writes for the OBS source (pkg/infra/cephpkg RepoName).
CEPH_REPO_ID = "rediacc-ceph-squid"
# What dnf names as the repository of a package that was installed by its address (EL10).
BY_ADDRESS = "@commandline"
# Without the first one dnf installs an unsigned package given by address (tried on 2026-12-29 in the three EL10 images); the second is dnf's switch for every check.
SIGNATURE_OPTIONS = ("--setopt=localpkg_gpgcheck=1", "--setopt=gpgcheck=1")
# The CentOS Storage SIG mirror, which carries only builds newer than the EL10 pin: something for the lock to hold against. A mirror that is away leaves the control vacuous, which is a warning, and not a red leg.
NEWER_CEPH = [
    "--repofrompath=ceph-newer,https://mirror.stream.centos.org/SIGs/10-stream/storage/$basearch/ceph-squid/",
    "--setopt=ceph-newer.skip_if_unavailable=1",
]


@dataclasses.dataclass(frozen=True)
class Distro:
    """One matrix leg: the container image, the .ceph-image-pin target and the package manager."""

    image: str
    target: str
    manager: str  # "dnf" or "zypper"
    repo: str  # the repository id the pinned build must resolve from, or BY_ADDRESS


DISTROS: dict[str, Distro] = {
    "fedora-43": Distro("fedora:43", "fedora-43", "dnf", "fedora"),
    "oracle-10": Distro("oraclelinux:10", "el10", "dnf", BY_ADDRESS),
    "rocky-10": Distro("rockylinux/rockylinux:10", "el10", "dnf", BY_ADDRESS),
    "centos-stream-10": Distro("quay.io/centos/centos:stream10", "el10", "dnf", BY_ADDRESS),
    "opensuse-16.0": Distro("opensuse/leap:16.0", "opensuse-16.0", "zypper", CEPH_REPO_ID),
}

# Watched paths for a pull request. A directory entry ends in "/" and matches every path under it.
CONSOLE_PATHS = (
    ".ci/rediacc_ci/infra/renet_pkg_matrix.py",
    ".ci/rediacc_ci/tests/test_infra_renet_pkg_matrix.py",
    "scripts/gates/check-ceph-image-pin.ts",
    ".ci/rediacc_ci/infra/obs_mirror.py",
)
RENET_PATHS = (
    ".ceph-image-pin",
    "pkg/infra/cephpkg/",
    "pkg/infra/pkgset/",
    "pkg/infra/aptretry/",
    "pkg/infra/ceph/",
    "cmd/renet/ceph_install.go",
    "cmd/renet/ceph_host_runner.go",
    "cmd/renet/kube_fork_dest_prep.go",
    "cmd/renet/pkg_install_retry.go",
    "cmd/renet/gpu_drivers.go",
    "cmd/renet/gpu_keys/",
    "cmd/renet/setup_command.go",
)
RENET_SUBMODULE = "private/renet"
FULL_CI_LABEL = "full-ci"

# Every package name that must not move past the pin (pkg/infra/cephpkg cephNames, the same alternation).
CEPH_NAME = re.compile(
    r"^(ceph|cephadm|librados|librbd|librgw|libcephfs|libcephsqlite|libradosstriper|python3-(ceph|rados|rbd|rgw|cephfs))"
)
# One dnf transaction row: ` name arch version repo size`, or dnf5's `   replacing name arch ...`.
DNF_ROW = re.compile(
    r"^\s+(?:replacing\s+)?(?P<name>\S+)\s+(?:x86_64|aarch64|noarch|i686)\s+\S+\s+\S+"
)
# dnf4's line for an update it wanted but could not install; the name ends before `-[epoch:]version-release.arch`.
DNF_BLOCKED = re.compile(
    r"cannot install the best update candidate for package (\S+?)-(?:\d+:)?\d[^-\s]*-[^-\s]+$",
    re.MULTILINE,
)
# Markers that the dnf dry run resolved at all: without one, "no Ceph row" proves nothing.
DNF_RESOLVED = (
    "Nothing to do",
    "Transaction Summary",
    "Operation aborted",
    "Dependencies resolved",
)
ZYPPER_HEADING = re.compile(
    r"^The following (?:\d+ )?(?P<kind>.*?) (?:is|are) going to be (?P<verb>\w+)"
)
ZYPPER_RESOLVED = ("Nothing to do", "Reading installed packages")
# A line that states why a renet command failed: cobra's "Error: ...", or a logrus error or warning.
ERROR_LINE = re.compile(r"^Error: |level=(?:error|fatal|warning)")

# `renet setup --gpu-resolve-only` (box P5), one run per vendor.
GPU_RUNS = {
    "amd": [
        "renet",
        "setup",
        "--gpu-resolve-only",
        "--install-amd-driver=true",
        "--install-nvidia-driver=false",
    ],
    "nvidia": [
        "renet",
        "setup",
        "--gpu-resolve-only",
        "--install-amd-driver=false",
        "--install-nvidia-driver=true",
    ],
}


@dataclasses.dataclass(frozen=True)
class Result:
    rc: int
    stdout: str
    stderr: str


@dataclasses.dataclass(frozen=True)
class Verdict:
    name: str
    ok: bool
    detail: str
    warning: str = ""
    skipped: bool = False


# ---------------------------------------------------------------------------
# The pin file
# ---------------------------------------------------------------------------


@dataclasses.dataclass(frozen=True)
class Pins:
    host_version: str
    hosts: dict[str, str]
    # host-version.<target> overrides (each backed by a host-version-reason.<target> line, which the TS gate enforces).
    overrides: dict[str, str] = dataclasses.field(default_factory=dict)

    def version_for(self, target: str) -> str:
        return self.overrides.get(target, self.host_version)


def read_pins(text: str) -> Pins:
    """host-version and every host.<target>=<version> line of .ceph-image-pin."""
    host_version = ""
    hosts: dict[str, str] = {}
    overrides: dict[str, str] = {}
    reasoned: set[str] = set()
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        if key == "host-version":
            host_version = value.strip()
        elif key.startswith("host-version-reason."):
            if value.strip():
                reasoned.add(key.removeprefix("host-version-reason."))
        elif key.startswith("host-version."):
            overrides[key.removeprefix("host-version.")] = value.strip()
        elif key.startswith("host."):
            hosts[key.removeprefix("host.")] = value.strip()
    if not host_version:
        raise ValueError("no host-version line in the pin file")
    # An override without a host-version-reason line is ignored, as hostVersionFor in scripts/lib/pins/drivers/shared.ts does.
    return Pins(host_version, hosts, {t: v for t, v in overrides.items() if t in reasoned})


def split_evr(evr: str) -> tuple[str, str]:
    """`[epoch:]version-release` as (epoch, version-release); a missing epoch is ''."""
    epoch, sep, rest = evr.partition(":")
    return (epoch, rest) if sep else ("", evr)


def evr_matches(pin: str, installed: str) -> bool:
    """Whether an installed `epoch:version-release` is the pin.

    The pin states an epoch only where one is load-bearing (el10's `2:`); Fedora's pin omits the epoch its
    package carries (`2:19.2.3-8.fc43`, measured), and dnf resolves the NVR either way. So version-release must
    match exactly, and the epoch only when the pin names one.
    """
    pin_epoch, pin_vr = split_evr(pin)
    got_epoch, got_vr = split_evr(installed)
    if pin_vr != got_vr:
        return False
    return not pin_epoch or pin_epoch == got_epoch


# ---------------------------------------------------------------------------
# Parsers (pure, so the tests drive them with captured output)
# ---------------------------------------------------------------------------


def dnf_ceph_rows(stdout: str) -> list[str]:
    """Ceph package names on the transaction rows of a dnf dry run."""
    names: list[str] = []
    for line in stdout.splitlines():
        m = DNF_ROW.match(line)
        if m and CEPH_NAME.match(m["name"]) and m["name"] not in names:
            names.append(m["name"])
    return names


def dnf_blocked_ceph(text: str) -> list[str]:
    """Ceph packages a failed dnf upgrade names as an update it wanted and could not install."""
    names = DNF_BLOCKED.findall(text)
    return list(dict.fromkeys(n for n in names if CEPH_NAME.match(n)))


def zypper_changed(stdout: str) -> list[str]:
    """Package names in the "going to be upgraded" and "going to be downgraded" sections of a zypper dry run.

    Only package sections count: the notice listing LOCKED items, the NEW and REMOVED sections and the
    pattern and product sections are skipped. A section's names run until the first blank line.
    """
    names: list[str] = []
    collecting = False
    for line in stdout.splitlines():
        heading = ZYPPER_HEADING.match(line)
        if heading:
            collecting = "package" in heading["kind"] and heading["verb"] in (
                "upgraded",
                "downgraded",
            )
            continue
        if not line.strip() or not line.startswith(" "):
            collecting = False
            continue
        if collecting:
            names.extend(n for n in line.split() if n not in names)
    return names


def resolved(manager: str, stdout: str) -> bool:
    markers = DNF_RESOLVED if manager == "dnf" else ZYPPER_RESOLVED
    return any(m in stdout for m in markers)


def rpm_versions(stdout: str) -> dict[str, str]:
    """`name epoch:version-release` lines (rpm -q --qf) as a map; an absent epoch prints as `(none)`."""
    out: dict[str, str] = {}
    for line in stdout.splitlines():
        parts = line.split()
        if len(parts) == 2:
            evr = parts[1].removeprefix("(none):")
            out[parts[0]] = evr
    return out


def zypper_editions(stdout: str) -> dict[str, list[str]]:
    """Name -> versions from `zypper se -s` table rows (`S | Name | Type | Version | Arch | Repository`)."""
    out: dict[str, list[str]] = {}
    for line in stdout.splitlines():
        cells = [c.strip() for c in line.split("|")]
        if len(cells) >= 6 and cells[2] == "package":
            out.setdefault(cells[1], []).append(cells[3])
    return out


def dnf_available(stdout: str) -> dict[str, list[str]]:
    """Name -> `epoch:version-release` list from `dnf repoquery --qf '%{name} %{epoch}:%{version}-%{release}'`."""
    out: dict[str, list[str]] = {}
    for line in stdout.splitlines():
        parts = line.split()
        if len(parts) == 2:
            out.setdefault(parts[0], []).append(parts[1])
    return out


# ---------------------------------------------------------------------------
# The checks
# ---------------------------------------------------------------------------


def _tail(res: Result, lines: int = 15) -> str:
    text = (res.stdout + ("\n" + res.stderr if res.stderr else "")).strip().splitlines()
    return "\n".join(text[-lines:])


def check_command(
    name: str, argv: Sequence[str], run: Callable[[Sequence[str]], Result]
) -> Verdict:
    res = run(argv)
    if res.rc == 0:
        return Verdict(name, True, "rc=0")
    # cobra prints the usage text after the error, so a plain tail shows only flags; lead with renet's own error lines.
    errors = [
        line for line in (res.stdout + "\n" + res.stderr).splitlines() if ERROR_LINE.search(line)
    ]
    why = f" ({errors[-1].strip()})" if errors else ""
    detail = "\n".join([*errors[-5:], _tail(res)])
    return Verdict(name, False, f"`{' '.join(argv)}` exited {res.rc}{why}\n{detail}")


def check_drift(
    distro_name: str, d: Distro, pin: str, run: Callable[[Sequence[str]], Result]
) -> Verdict:
    """The pinned build resolves from the repository renet configured: the OBS mirror under --obs-mirror, else OBS. On EL10 it is installed, and came in by address."""
    name = "mirror serves the pin"
    if d.repo == BY_ADDRESS:
        res = run(
            [
                "dnf",
                "-q",
                "repoquery",
                "--installed",
                "--qf",
                "%{name} %{epoch}:%{version}-%{release} %{from_repo}\n",
                "ceph-common",
                "cephadm",
            ]
        )
        found = dnf_available(
            "\n".join(
                line.removesuffix(BY_ADDRESS)
                for line in res.stdout.splitlines()
                if line.endswith(" " + BY_ADDRESS)
            )
        )
    elif d.manager == "dnf":
        specs = [f"ceph-common-{pin}", f"cephadm-{pin}"]
        res = run(
            [
                "dnf",
                "-q",
                "repoquery",
                "--available",
                f"--repo={d.repo}",
                "--qf",
                "%{name} %{epoch}:%{version}-%{release}\n",
                *specs,
            ]
        )
        found = dnf_available(res.stdout)
    else:
        res = run(
            ["zypper", "-n", "se", "-s", "--match-exact", "-r", d.repo, "ceph-common", "cephadm"]
        )
        found = zypper_editions(res.stdout)
    missing = [
        pkg
        for pkg in ("ceph-common", "cephadm")
        if not any(evr_matches(pin, v) for v in found.get(pkg, []))
    ]
    if not missing:
        return Verdict(name, True, f"{pin} from {d.repo}")
    return Verdict(
        name,
        False,
        f"DRIFT on {distro_name}: {', '.join(missing)} {pin} no longer resolves from repository "
        f"{d.repo} (found {found or 'nothing'}; rc={res.rc})\n{_tail(res)}",
    )


# The only event on which check_upstream can fail (plan section 5, Q5: red on the nightly only).
UPSTREAM_EVENT = "schedule"
# The places a Leap pin bump touches, all in the renet submodule: the os:opensuse-16.0-ceph entry of
# .ci/config/pins.json, whose site count check:ci-pin-registry holds to the tree.
PIN_ENTRY = "os:opensuse-16.0-ceph"
PIN_SITES = pins.site_labels(PIN_ENTRY)


def obs_upstream_evr() -> str:
    """The ceph-common EVR the OBS origin serves, cephadm required at the same EVR (obs_mirror's `upstream`).

    repomd.xml is gpgv-verified against renet's embedded OBS key after its fingerprint is asserted, and
    `primary` is checksummed against repomd before it is read. Any failure raises.
    """
    fingerprint = obs_mirror.obs_fingerprint(obs_mirror.CEPHPKG_GO.read_text(encoding="utf-8"))
    md = obs_mirror.fetch_metadata(obs_mirror.OBS_ORIGIN, obs_mirror.KEY_FILE, fingerprint)
    evr = obs_mirror.newest_evr(md.packages, "ceph-common")
    obs_mirror.pinned_packages(md.packages, evr)
    return evr


def check_upstream(
    pin: str, event: str, upstream: Callable[[], str], *, mirrored: bool = False
) -> Verdict:
    """OBS origin `primary` still serves the pinned build (zypper legs, scheduled runs only).

    On the nightly (`schedule`) a moved or unreadable upstream is a FAIL, with or without the mirror: OBS keeps only its latest build, so customers installing from OBS are broken until the pin moves, and an unreadable upstream proves nothing about the pin (plan Q5).

    Off schedule without the mirror it is an explicit skip, never a silent pass, so an OBS rebuild never reddens an unrelated pull request. Off schedule with the mirror (`mirrored`) the leg installs the pin from the captured tree whatever OBS serves, so upstream is still read and the same findings are a warning on a passing verdict.
    """
    name = "upstream: OBS still serves the pin"
    nightly = event == UPSTREAM_EVENT
    if not nightly and not mirrored:
        return Verdict(
            name,
            True,
            f"skipped: nightly-only (event {event or '(none)'}; runs only on {UPSTREAM_EVENT})",
            skipped=True,
        )
    try:
        obs_evr = upstream()
    except (obs_mirror.MirrorError, OSError, ValueError, SyntaxError) as exc:
        finding = (
            f"could not read the OBS origin {obs_mirror.OBS_ORIGIN}, so the pin {pin} is unverified: "
            f"{type(exc).__name__}: {exc}"
        )
        return _upstream_finding(name, finding, nightly)
    if evr_matches(pin, obs_evr):
        return Verdict(name, True, f"OBS serves {obs_evr}, equal to the pin")
    finding = (
        f"OBS REBUILT: {obs_mirror.OBS_ORIGIN} now serves ceph-common/cephadm {obs_evr}, the pin is {pin}. "
        "OBS keeps only its latest build, so `renet ceph install` on Leap fails (zypper 104) until the pin "
        f"moves. The fix is a one-line pin bump to {obs_evr} in private/renet (only to a captured EVR), at "
        + "; ".join(PIN_SITES)
        + ". It is one command, refused while the obs-mirror tag for the new EVR is absent:\n"
        + pins.bump_remedy(PIN_ENTRY)
    )
    return _upstream_finding(name, finding, nightly)


def _upstream_finding(name: str, finding: str, nightly: bool) -> Verdict:
    """A FAIL on the nightly; off schedule (reached only under the mirror) a warning on a passing verdict."""
    if nightly:
        return Verdict(name, False, finding)
    return Verdict(
        name,
        True,
        "the leg installs the pin from the OBS mirror; OBS upstream differs (see the warning)",
        warning=finding,
    )


def check_versions(
    d: Distro, pin: str, host_version: str, run: Callable[[Sequence[str]], Result]
) -> list[Verdict]:
    res = run(
        ["rpm", "-q", "--qf", "%{NAME} %{EPOCH}:%{VERSION}-%{RELEASE}\n", "ceph-common", "cephadm"]
    )
    got = rpm_versions(res.stdout)
    bad = {
        pkg: got.get(pkg, "not installed")
        for pkg in ("ceph-common", "cephadm")
        if not evr_matches(pin, got.get(pkg, ""))
    }
    out = [
        Verdict(
            "rpm -q equals the pin",
            not bad,
            f"pin {pin} ({d.target})" if not bad else f"pin {pin} ({d.target}), installed {bad}",
        )
    ]
    rbd = run(["rbd", "--version"])
    want = f"ceph version {host_version} "
    out.append(
        Verdict(
            "rbd --version", rbd.rc == 0 and want in rbd.stdout, rbd.stdout.strip() or _tail(rbd)
        )
    )
    return out


def check_no_podman(run: Callable[[Sequence[str]], Result]) -> Verdict:
    pkg = run(["rpm", "-q", "podman"])
    path = run(["sh", "-c", "command -v podman"])
    if pkg.rc != 0 and path.rc != 0:
        return Verdict("no podman", True, "not installed, not on PATH")
    return Verdict(
        "no podman",
        False,
        f"rpm -q podman: {pkg.stdout.strip()}; on PATH: {path.stdout.strip() or '-'}",
    )


def check_signatures(run: Callable[[Sequence[str]], Result]) -> Verdict:
    """Every dnf command that put ceph-common on the machine had the signature check on, by dnf's own history."""
    name = "ceph install checked the signatures"
    res = run(["dnf", "history", "info", "ceph-common"])
    commands = [
        line.partition(":")[2].split()
        for line in res.stdout.splitlines()
        if line.startswith("Command Line")
    ]
    if res.rc != 0 or not commands or not all("install" in c for c in commands):
        return Verdict(
            name, False, f"the install command cannot be read from dnf's history\n{_tail(res)}"
        )
    for c in commands:
        missing = [o for o in SIGNATURE_OPTIONS if o not in c]
        # dnf takes --nog as --nogpgcheck, and any value but a yes turns a check off (0, off and False tried on 2026-12-29 in the Rocky image).
        off = [a for a in c if a.startswith("--nog") or re.search(r"gpgcheck=(?!1$)", a)]
        if missing or off:
            return Verdict(
                name, False, f"missing: {missing}, turned off by: {off}\n{' '.join(c)[:2000]}"
            )
    return Verdict(name, True, f"{len(commands)} install command(s) with both options")


def upgrade_dry_run(d: Distro, unlocked: bool) -> list[str]:
    if d.manager == "zypper":
        return ["zypper", "-n", "up", "--dry-run"]
    argv = ["dnf", "upgrade", "--assumeno", *(NEWER_CEPH if d.repo == BY_ADDRESS else [])]
    if unlocked:
        # Lift both lock kinds: dnf4 versionlock (EL10) and the dnf5 `updates` exclude (Fedora).
        argv += (
            ["--setopt=disable_excludes=*"]
            if d.target == "fedora-43"
            else ["--disableplugin=versionlock"]
        )
    return argv


def check_lock(d: Distro, run: Callable[[Sequence[str]], Result]) -> Verdict:
    name = "lock: upgrade moves no Ceph package"
    if run(["rpm", "-q", "ceph-common"]).rc != 0:
        return Verdict(name, False, "ceph-common is not installed, so there is no lock to judge")
    res = run(upgrade_dry_run(d, unlocked=False))
    if not resolved(d.manager, res.stdout):
        return Verdict(
            name, False, f"the upgrade dry run did not resolve (rc={res.rc})\n{_tail(res)}"
        )
    moved = (
        dnf_ceph_rows(res.stdout)
        if d.manager == "dnf"
        else [n for n in zypper_changed(res.stdout) if CEPH_NAME.match(n)]
    )
    if moved:
        return Verdict(name, False, f"the dry run would move {', '.join(moved)}\n{_tail(res, 40)}")
    if d.manager != "dnf":
        return Verdict(
            name,
            True,
            "no Ceph package in the upgrade sections",
            warning="no control on zypper: the OBS repository offers only the pinned build",
        )
    control = run(upgrade_dry_run(d, unlocked=True))
    offered = dnf_ceph_rows(control.stdout)
    if offered:
        return Verdict(name, True, f"locked; unlocked, the dry run offers {', '.join(offered[:3])}")
    stopped = dnf_blocked_ceph(control.stdout + "\n" + control.stderr)
    if stopped:
        return Verdict(
            name,
            True,
            f"locked; unlocked, dnf tries to move {', '.join(stopped[:3])} and stops on a dependency",
        )
    return Verdict(
        name,
        True,
        "NOT SHOWN: no newer Ceph build was on offer",
        warning="the lock was NOT shown in this run (CONTROL VACUOUS): no newer Ceph build was on offer, so nothing would have moved without the lock either",
    )


def run_checks(
    distro_name: str,
    d: Distro,
    pins: Pins,
    run: Callable[[Sequence[str]], Result],
) -> list[Verdict]:
    pin = pins.hosts.get(d.target)
    if not pin:
        return [Verdict("pin", False, f"no host.{d.target} line in {PIN_FILE}")]
    out = [
        check_command(
            "ceph install --profile admin", ["renet", "ceph", "install", "--profile", "admin"], run
        )
    ]
    out.append(check_drift(distro_name, d, pin, run))
    out.extend(
        check_command(
            f"ceph install --profile {profile}",
            ["renet", "ceph", "install", "--profile", profile],
            run,
        )
        for profile in ("client", "fork-dest")
    )
    out.extend(check_versions(d, pin, pins.version_for(d.target), run))
    out.append(check_command("sqlite3 --version", ["sqlite3", "--version"], run))
    out.append(check_no_podman(run))
    out.append(check_lock(d, run))
    out.extend(
        check_command(f"gpu resolve-only ({vendor})", argv, run)
        for vendor, argv in GPU_RUNS.items()
    )
    # Last, so that no step above can touch ceph-common after it was read.
    if d.repo == BY_ADDRESS:
        out.append(check_signatures(run))
    return out


def report(distro_name: str, verdicts: Sequence[Verdict]) -> int:
    failed = [v for v in verdicts if not v.ok]
    for v in verdicts:
        mark = "SKIP" if v.skipped else "PASS" if v.ok else "FAIL"
        print(
            f"[{mark}] {distro_name}: {v.name}: {v.detail.splitlines()[0] if v.detail else ''}",
            flush=True,
        )
        if v.warning:
            print(f"::warning::{distro_name}: {v.name}: {v.warning}", flush=True)
    for v in failed:
        first, _, rest = v.detail.partition("\n")
        print(f"::error::{distro_name}: {v.name}: {first}", flush=True)
        if rest:
            print(rest, flush=True)
    skipped = sum(v.skipped for v in verdicts)
    print(
        f"{distro_name}: {len(verdicts) - len(failed) - skipped}/{len(verdicts)} checks passed"
        + (f", {skipped} skipped" if skipped else ""),
        flush=True,
    )
    return 1 if failed else 0


# ---------------------------------------------------------------------------
# The container
# ---------------------------------------------------------------------------


# The fix for a missing mirror, named in the FAIL (plan section 5, "mirror present").
MIRROR_FIX = "dispatch ci-obs-mirror while OBS still serves it"
MIRROR_WORKFLOW = ".github/workflows/ci-obs-mirror.yml"


def fetch_obs_mirror(pin: str, dest: pathlib.Path) -> None:
    """Pull the obs-mirror tag for pin into dest and verify it, as `obs_mirror fetch` does. Every failure raises."""
    obs_mirror._ensure_oras()
    fingerprint = obs_mirror.obs_fingerprint(obs_mirror.CEPHPKG_GO.read_text(encoding="utf-8"))
    obs_mirror.fetch(pin, dest, fingerprint)


def prepare_mirror(
    pin: str, dest: pathlib.Path, fetch: Callable[[str, pathlib.Path], None]
) -> Verdict:
    """The `mirror present` check: the tag for the pin pulls and verifies into dest."""
    name = "obs mirror present"
    try:
        ref = obs_mirror.image_ref(pin)
        fetch(pin, dest)
    except (obs_mirror.MirrorError, BakeImageError, OSError, ValueError) as exc:
        return Verdict(
            name,
            False,
            f"no usable OBS mirror for the pin host.opensuse-16.0={pin}; {MIRROR_FIX} "
            f"({MIRROR_WORKFLOW}, evr={pin}), or move the pin to a captured build. obs_mirror: {exc}",
        )
    return Verdict(name, True, f"{ref} at {dest}")


def configure_mirror(run: Callable[[Sequence[str]], Result]) -> Verdict:
    """Write /etc/rediacc/ceph-zypper-mirror = dir:/srv/obs-mirror in the container and read it back."""
    name = "obs mirror configured"
    conf = obs_mirror.MIRROR_CONFIG
    write = run(
        [
            "sh",
            "-c",
            f"mkdir -p {pathlib.PurePosixPath(conf).parent} && printf '%s\\n' '{obs_mirror.MIRROR_URL}' > {conf}",
        ]
    )
    back = run(["cat", conf])
    if write.rc == 0 and back.stdout.strip() == obs_mirror.MIRROR_URL:
        return Verdict(name, True, f"{conf} = {obs_mirror.MIRROR_URL}")
    return Verdict(
        name,
        False,
        f"could not write {conf} (rc={write.rc}; reads back {back.stdout.strip()!r})\n{_tail(write)}",
    )


def container_argv(
    container: str, image: str, renet: pathlib.Path, mirror: pathlib.Path | None
) -> list[str]:
    """`docker run` for one leg: renet mounted, and the mirror tree read-only at /srv/obs-mirror when given."""
    mounts = ["-v", f"{renet}:/usr/local/bin/renet:ro"]
    if mirror is not None:
        mounts += ["-v", f"{mirror}:{obs_mirror.MIRROR_MOUNT}:ro"]
    return ["docker", "run", "-d", "--name", container, *mounts, image, "sleep", "infinity"]


def _docker(argv: Sequence[str]) -> int:
    return subprocess.run(list(argv), check=False).returncode


def _docker_rm(container: str) -> None:
    subprocess.run(["docker", "rm", "-f", container], capture_output=True, check=False)


def docker_exec(container: str) -> Callable[[Sequence[str]], Result]:
    def run(argv: Sequence[str]) -> Result:
        log.step(" ".join(argv))
        p = subprocess.run(
            ["docker", "exec", container, *argv], capture_output=True, text=True, check=False
        )
        return Result(p.returncode, p.stdout, p.stderr)

    return run


def cmd_run(
    args: argparse.Namespace,
    *,
    fetch: Callable[[str, pathlib.Path], None] = fetch_obs_mirror,
    start: Callable[[Sequence[str]], int] = _docker,
    exec_factory: Callable[[str], Callable[[Sequence[str]], Result]] = docker_exec,
    stop: Callable[[str], None] = _docker_rm,
) -> int:
    d = DISTROS[args.distro]
    renet = pathlib.Path(args.renet).resolve()
    if not renet.is_file():
        log.error(f"renet binary not found: {renet}")
        return 2
    if args.obs_mirror and d.manager != "zypper":
        log.error(f"--obs-mirror is for the zypper legs only, not {args.distro}")
        return 2
    pins = read_pins(pathlib.Path(args.pin_file).read_text(encoding="utf-8"))
    mirror: pathlib.Path | None = None
    pre: list[Verdict] = []
    if args.obs_mirror:
        pin = pins.hosts.get(d.target, "")
        name = f"obs-mirror-{pin}"
        mirror = (
            pathlib.Path(args.mirror_dir) / name
            if args.mirror_dir
            else obs_mirror._default_dir(name)
        ).resolve()
        pre.append(prepare_mirror(pin, mirror, fetch))
        if not pre[-1].ok:
            return report(args.distro, pre)
    container = f"renet-pkg-matrix-{args.distro}-{uuid.uuid4().hex[:8]}"
    rc = start(container_argv(container, d.image, renet, mirror))
    if rc != 0:
        log.error(f"could not start {d.image} (rc={rc})")
        return 1
    try:
        run = exec_factory(container)
        if mirror is not None:
            pre.append(configure_mirror(run))
            if not pre[-1].ok:
                return report(args.distro, pre)
        verdicts = run_checks(args.distro, d, pins, run)
        return report(args.distro, [*pre, *verdicts])
    finally:
        stop(container)


def cmd_upstream(args: argparse.Namespace, upstream: Callable[[], str] = obs_upstream_evr) -> int:
    """The `upstream` subcommand: check_upstream for one zypper leg, reported as its own verdict and exit code."""
    d = DISTROS[args.distro]
    if d.manager != "zypper":
        log.error(f"upstream is the OBS check of the zypper legs only, not {args.distro}")
        return 2
    pin = read_pins(pathlib.Path(args.pin_file).read_text(encoding="utf-8")).hosts.get(d.target)
    if not pin:
        return report(
            args.distro, [Verdict("pin", False, f"no host.{d.target} line in {args.pin_file}")]
        )
    return report(
        args.distro, [check_upstream(pin, args.event, upstream, mirrored=args.obs_mirror)]
    )


# ---------------------------------------------------------------------------
# scope
# ---------------------------------------------------------------------------


def watched(path: str, patterns: Sequence[str]) -> bool:
    return any(path.startswith(p) if p.endswith("/") else path == p for p in patterns)


def scope_decision(
    event: str, labels: str, console_changed: Sequence[str], renet_changed: Sequence[str] | None
) -> tuple[bool, str]:
    """(hit, reason). `renet_changed` is None when the submodule pointer did not move."""
    if event != "pull_request":
        return True, f"event {event or '(none)'} runs the matrix"
    if FULL_CI_LABEL in labels.split(","):
        return True, f"label {FULL_CI_LABEL}"
    hits = [p for p in console_changed if watched(p, CONSOLE_PATHS)]
    hits += [f"{RENET_SUBMODULE}/{p}" for p in renet_changed or [] if watched(p, RENET_PATHS)]
    if hits:
        return True, "watched paths changed: " + ", ".join(hits[:10])
    return False, "no watched path changed"


def _git(args: Sequence[str], cwd: pathlib.Path) -> str:
    return subprocess.run(
        ["git", *args],
        cwd=cwd,
        capture_output=True,
        text=True,
        check=True,
        timeout=git_bounded.GIT_TIMEOUT_S,
    ).stdout


def fetch_error(sha: str, sub: pathlib.Path) -> str:
    """Why `sha` could not be fetched into the submodule after three tries, or "" when it is there. One dropped connection reds no job."""
    argv = ["git", "fetch", "--quiet", "--depth=1", "origin", sha]
    got = proc.retry_command(argv, cwd=sub, timeout=git_bounded.GIT_TIMEOUT_S)
    return "" if got.ok else f"{got.describe()}: {' '.join(got.stderr.split())[-300:]}"


def cmd_scope(args: argparse.Namespace) -> int:
    renet_changed: list[str] | None = None
    unread = ""
    console_changed: list[str] = []
    if args.event == "pull_request":
        # On pull_request the checkout is the merge commit, whose first parent is the base branch tip.
        console_changed = _git(["diff", "--name-only", "HEAD^1", "HEAD"], ROOT).split()
        if RENET_SUBMODULE in console_changed:
            old = _git(["rev-parse", f"HEAD^1:{RENET_SUBMODULE}"], ROOT).strip()
            new = _git(["rev-parse", f"HEAD:{RENET_SUBMODULE}"], ROOT).strip()
            sub = ROOT / RENET_SUBMODULE
            unread = fetch_error(old, sub)
            if not unread:
                renet_changed = _git(["diff", "--name-only", old, new], sub).split()
    hit, reason = scope_decision(args.event, args.labels, console_changed, renet_changed)
    if unread and not hit:
        # What changed in the engine is unknown, so the matrix runs.
        hit, reason = True, f"the engine commit of the base could not be read: {unread}"
    print(f"renet pkg scope: hit={str(hit).lower()} ({reason})", flush=True)
    out = os.environ.get("GITHUB_OUTPUT", "")
    if out:
        with open(out, "a", encoding="utf-8") as fh:
            fh.write(f"hit={str(hit).lower()}\n")
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="renet_pkg_matrix", description=__doc__.splitlines()[0] if __doc__ else ""
    )
    sub = parser.add_subparsers(dest="cmd", required=True)
    p_run = sub.add_parser("run", help="run every check in one distro's container")
    p_run.add_argument("--distro", required=True, choices=sorted(DISTROS))
    p_run.add_argument("--renet", required=True, help="path of the renet binary to mount")
    p_run.add_argument("--pin-file", default=str(PIN_FILE))
    p_run.add_argument(
        "--obs-mirror",
        action="store_true",
        help="zypper legs: pull the obs-mirror tag for the pin, mount it at /srv/obs-mirror and point renet at it",
    )
    p_run.add_argument(
        "--mirror-dir",
        default="",
        help="where --obs-mirror unpacks the tree (default $RUNNER_TEMP, else the system temp dir)",
    )
    zypper = sorted(name for name, d in DISTROS.items() if d.manager == "zypper")
    p_up = sub.add_parser(
        "upstream", help="the OBS upstream check of one zypper leg, as its own step"
    )
    p_up.add_argument("--distro", required=True, choices=zypper)
    p_up.add_argument("--pin-file", default=str(PIN_FILE))
    p_up.add_argument(
        "--event",
        default="",
        help="github.event_name; a moved or unreadable upstream fails only on `schedule`",
    )
    p_up.add_argument(
        "--obs-mirror",
        action="store_true",
        help="the leg installs from the OBS mirror, so upstream is read on every event and a move off schedule is a warning",
    )
    p_scope = sub.add_parser("scope", help="decide whether this event runs the matrix")
    p_scope.add_argument("--event", required=True)
    p_scope.add_argument("--labels", default="", help="comma-separated PR labels")
    args = parser.parse_args(argv)
    if args.cmd == "run":
        return cmd_run(args)
    if args.cmd == "upstream":
        return cmd_upstream(args)
    return cmd_scope(args)


if __name__ == "__main__":
    sys.exit(main())

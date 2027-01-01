#!/usr/bin/env bash
# THE PYTHON BOOTSTRAP: locate or install uv, then let uv provide pytest and ruff.
#
# WHY THIS FILE IS THE FIRST THING IN THE PYTHON WORKSTREAM. Nothing written in
# Python can be PROVEN on a machine until that machine has a package manager,
# and this one does not. Measured here on 2026-09-06, on the host these gates
# actually run on:
#
#   python3  3.14.4      present
#   ruff     0.16.1      present, on PATH
#   pytest   -           ABSENT
#   uv       -           ABSENT
#   uvx      -           ABSENT
#   pip      -           ABSENT   ("No module named pip" from python3 -m pip)
#   pipx     -           ABSENT
#
# That is not an unusual host; it is a distro Python with no ensurepip. The
# advice block in .ci/rediacc_ci/quality/python_lint.py already records the
# same measurement and the same conclusion, and it cost a ~10-minute CI round to
# learn: an instruction that begins "pip install" is a DEAD END here, so the
# repo has to carry its own way in. This is it.
#
# WHAT IT DOES, AND DELIBERATELY NOTHING MORE. It gets uv, checksum-verified
# against a pin, into a repo-local directory; then it gets pytest via uv,
# because uv is the only thing on this host that can install a Python package
# at all; then it gets pytest-xdist INTO THAT SAME pytest environment, because
# the test gate runs the suite in parallel and a plugin that is absent is a
# suite that silently runs on one core. It does not create a venv, does not
# touch the system Python, does not write outside .ci/cache/ (gitignored), and
# does not run any test.
#
# FOUR TOOLS, THREE RUNGS, FOUR ROWS -- never two tools and an assumption.
# The install arm is IDEMPOTENT BY RESOLUTION rather than by a stamp file, so
# each thing is asked for separately: on a machine that already has pytest,
# resolve_pytest succeeds and install_pytest is never reached, and anything
# folded into that function would then be installed nowhere at all while the
# report still read `ok`.
#
# RUFF IS THE FOURTH ROW. The lint gate (`check:ci-python-lint`) exits 77, "could
# not run", when no ruff at the pin is reachable, and the pin moves with
# RUFF_VERSION in .devcontainer/toolchain.env without any host following it. It
# is installed as its own uv tool into the same $TOOL_DIR, version read from the
# same pins file the toolchain gates read. CI does not use this arm: the quality
# lanes pip-install `ruff==${RUFF_VERSION}` from the same pin (ci-quality.yml,
# "Install ruff"), so one value moves both. mypy needs no row: its gate resolves
# `uvx mypy@<pin>` through the uv this file installs. shfmt, shellcheck and
# actionlint acquire themselves through .ci/scripts/lib/toolchain.sh.
#
# THE RESOLVER IS A SIBLING, NOT A NEW IDEA. Rungs and their order are lifted
# from resolve_ruff in .ci/rediacc_ci/quality/python_lint.py:
#   1. an explicitly provided binary (UV_BIN / PYTEST_BIN)
#   2. a PATH binary AT THE PIN -- at the pin, never merely present, which is
#      the rule .ci/scripts/lib/toolchain.sh exists to enforce and which was
#      once got wrong for ruff specifically
#   3. this repo's own cached install
# A developer's own uv at the pin therefore wins, and CI does not re-download.
#
# NO VERSION LITERAL LIVES IN THIS FILE. check-toolchain-pins.sh assertion A1
# greps every .ci/**/*.sh for a literal copy of any toolchain.env value and
# fails on the second one. Everything below reads UV_VERSION, PYTEST_VERSION and
# UV_SHA256_<OS>_<ARCH> out of the pins file.
#
# THE SESSION PYTEST IS A WRAPPER, NOT uv's SYMLINK (agent/plans/PLAN-prepush-full-cpu.md
# PF21). `$TOOL_BIN_DIR/pytest`, the path every session and writer agent is told
# to run, is rewritten after every install into a small script that draws its
# cores from the machine-wide lease in .ci/rediacc_ci/core_lease.py: `-n N` asks
# for up to N tokens, `-n auto` for all of them, a serial run for one, and `-n`
# is rewritten to the grant. Without it a session's `-n auto` beside a running
# pre-push takes every core a second time. With CI_CORE_LEASE_HELD set (the
# ci-runner, or a check_pytest.py that already leased) it execs the real binary
# untouched, so nothing leases the same cores twice. uv owns the symlink and
# recreates it on every `uv tool install`, so the wrapper is written LAST, and
# removed first when uv is about to write the bin directory.
#
#   .ci/bootstrap.sh            install what is missing (idempotent)
#   .ci/bootstrap.sh --check    report what is missing, change NOTHING
#   .ci/bootstrap.sh doctor     print the resolved versions
#   .ci/bootstrap.sh install aws   install the pinned aws CLI (optional, not in the bare install)
#   .ci/bootstrap.sh which aws [--pin]   the aws binary a call would exec (--pin: the cache rung alone)
#
# NOT readlink -f ANYWHERE: it is a GNU coreutils extension and macOS does not
# have it. `CDPATH='' cd -- ... && pwd -P` is the portable spelling, and CDPATH
# is cleared because a set CDPATH makes `cd` PRINT the directory it landed in,
# which would then be captured into the variable along with the real answer.
#
# CDPATH='' AND NOT `CDPATH= `. The two are identical to the shell, but the bare
# form trips SC1007 ("remove space after = if trying to assign a value") because
# an empty assignment followed by a space is far more often a typo than an
# intentional one-command environment prefix. Written with explicit quotes it
# reads as deliberate to a human AND to shellcheck, which beats carrying a
# disable directive for a warning that is right about the general case.

set -uo pipefail

CI_DIR="$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd -P)"
ROOT="$(CDPATH='' cd -- "$CI_DIR/.." && pwd -P)"

# shellcheck source=scripts/lib/toolchain.sh
. "$ROOT/.ci/scripts/lib/toolchain.sh"
toolchain_load || exit 1

RED=''
GREEN=''
YELLOW=''
NC=''
if [ -t 1 ] && [ -z "${NO_COLOR:-}" ] && [ "${CI:-}" != "true" ]; then
    RED=$'\033[0;31m'
    GREEN=$'\033[0;32m'
    YELLOW=$'\033[0;33m'
    NC=$'\033[0m'
fi

# Everything this script installs lives under ONE toolchain directory, and that
# directory is named by the checkout that PHYSICALLY OWNS it.
#
# .ci/cache/ is gitignored and per-checkout, so two checkouts never fight over one
# binary and `git status` stays clean. A lease tree is the exception: its
# .ci/cache/toolchain is a symlink to the main checkout's, so `uv-tools/bin` and
# `aws-cli/<v>/bin` are ONE directory every tree reads. `uv tool install` and AWS's
# installer write absolute links, and a console script's shebang, from the directory
# they are TOLD to write to, without resolving it. Told the lease's spelling, a run
# inside a lease wrote `bin/ruff -> <lease>/.ci/cache/toolchain/uv-tools/ruff/bin/ruff`
# and a `#!<lease>/.../pytest/bin/python` shebang into the shared tools, and both died
# when the lease was collected (2026-12-19: every ruff floor failed with "cannot
# execute" and ten leases were deferred as lint failures). So every install path here
# is spelled from the owner, never from a lease's $ROOT: a bootstrap in a lease
# installs into the owner's directory under the owner's own paths, and links
# written there outlive any lease.
#
# The same owner roots the wrapper's paths (REAL_PYTEST below): the wrapper written
# here is the SAME file every tree runs, and a bootstrap inside a lease once wrote the
# lease's own path into it, so pytest broke everywhere once that lease was collected
# (2026-11-11, `pytest wrapper: .../worktrees/agent-.../pytest is missing`).
# When the owner cannot be derived (no `readlink -f`, or a shared cache outside
# any checkout's .ci/cache), the paths fall back to $ROOT (c473373f.1).
TOOL_OWNER_ROOT="$ROOT"
if [ -d "$ROOT/.ci/cache/toolchain" ]; then
    # The owner is the checkout three levels above the physical toolchain directory, and only when
    # that guess holds (it names a .ci/cache/toolchain of its own). A `readlink` without `-f` (BSD
    # before 12.3) prints nothing, and a shared cache outside any checkout's .ci/cache breaks the
    # climb: both leave $ROOT as the owner instead of climbing to `/` or to a directory that
    # does not hold the toolchain.
    tool_real="$(readlink -f "$ROOT/.ci/cache/toolchain" 2>/dev/null || true)"
    if [ -n "$tool_real" ]; then
        owner_guess="$(CDPATH='' cd -- "$tool_real/../../.." 2>/dev/null && pwd -P || true)"
        if [ -n "$owner_guess" ] && [ -d "$owner_guess/.ci/cache/toolchain" ]; then
            TOOL_OWNER_ROOT="$owner_guess"
        fi
    fi
fi
UV_DIR="$TOOL_OWNER_ROOT/.ci/cache/toolchain/uv-${UV_VERSION}"
TOOL_DIR="$TOOL_OWNER_ROOT/.ci/cache/toolchain/uv-tools"
TOOL_BIN_DIR="$TOOL_DIR/bin"
# The pinned aws CLI, one directory per version, so a bump never runs a half-replaced
# install: `bin/aws` is what the resolvers' cache rung asks for.
AWS_DIR="$TOOL_OWNER_ROOT/.ci/cache/toolchain/aws-cli/${AWSCLI_VERSION}"
AWS_CACHE_BIN="$AWS_DIR/bin/aws"
# The pinned agg (asciinema gif generator, the tutorial renderer's cast rasteriser): one
# directory per version, a single static binary in it.
AGG_DIR="$TOOL_OWNER_ROOT/.ci/cache/toolchain/agg/${AGG_VERSION}"
AGG_CACHE_BIN="$AGG_DIR/agg"
# The pinned cosign (sigstore): the signed-checksum pins (scripts/pins/signed-release.ts) need
# it. One directory per version, a single static binary in it.
COSIGN_DIR="$TOOL_OWNER_ROOT/.ci/cache/toolchain/cosign/${COSIGN_VERSION}"
COSIGN_CACHE_BIN="$COSIGN_DIR/cosign"

# The wrapper's inputs: uv's real pytest and the interpreter of the same tool
# environment (the pinned Python, so core_lease.py runs on what pytest runs on),
# and the lease module itself. Absolute, because a session runs the wrapper from
# any directory. The marker line is how a wrapper is told from uv's symlink: only
# a file carrying it is ever removed or overwritten here.
REAL_PYTEST="$TOOL_DIR/pytest/bin/pytest"
REAL_PYTHON="$TOOL_DIR/pytest/bin/python"
LEASE_PY="$TOOL_OWNER_ROOT/.ci/rediacc_ci/core_lease.py"
WRAPPER_MARK="# rediacc core-lease pytest wrapper"
# The go shim's engine and marker (write_go_shim, below).
GO_LEASE_PY="$TOOL_OWNER_ROOT/.ci/rediacc_ci/go_lease.py"
GO_SHIM_MARK="# rediacc core-lease go shim"

# The platform, derived. Same two-axis mapping .ci/scripts/lib/toolchain.sh uses
# for shfmt and shellcheck, and for the same reason: hardcoding `linux` there
# silently installed a Linux binary on macOS, which passed its checksum and then
# failed at exec time. uv names its assets by target triple, so the OS half of
# the key is also the OS half of the URL.
uv_target() { # -> "<arch>-<os-triple> <SHA_VAR_SUFFIX>"
    local os arch triple sfx
    case "$(uname -s)" in
        Linux) os=unknown-linux-gnu sfx=LINUX ;;
        Darwin) os=apple-darwin sfx=DARWIN ;;
        *)
            echo "bootstrap: unsupported OS '$(uname -s)' -- uv publishes no pinned build this repo records for it" >&2
            return 1
            ;;
    esac
    case "$(uname -m)" in
        x86_64 | amd64) arch=x86_64 sfx="${sfx}_X86_64" ;;
        aarch64 | arm64) arch=aarch64 sfx="${sfx}_AARCH64" ;;
        *)
            echo "bootstrap: unsupported architecture '$(uname -m)' -- add its checksum to .devcontainer/toolchain.env rather than downloading unverified" >&2
            return 1
            ;;
    esac
    triple="${arch}-${os}"
    # WITH the newline. `read` returns non-zero at EOF even when it assigned
    # every variable, so a trailing-newline-less printf here made the caller's
    # `|| return 1` fire on a completely successful resolution -- and, because
    # every diagnostic in this file is on stderr behind an error branch that was
    # never reached, the whole script exited 1 having printed nothing at all.
    printf '%s %s\n' "$triple" "$sfx"
}

# Portable sha256. macOS has shasum, not sha256sum; verifying with the bare GNU
# name there does not report "cannot verify", it reports a checksum MISMATCH
# that never happened. Third copy of this shim in the repo, and the siblings are
# named so the next reader knows it is a pattern: _toolchain_sha256sum in
# .ci/scripts/lib/toolchain.sh and _sha256_file in .ci/rediacc_ci/setup/host.py (the
# Python port of the deleted .ci/lib/local-common.sh _sha256sum).
sha256_of() {
    if command -v sha256sum >/dev/null 2>&1; then
        sha256sum "$1" | cut -d' ' -f1
    elif command -v shasum >/dev/null 2>&1; then
        shasum -a 256 "$1" | cut -d' ' -f1
    else
        echo "bootstrap: no sha256 tool on PATH (need sha256sum or shasum) -- cannot verify the download" >&2
        return 1
    fi
}

# Rungs 1-3, in the order documented in the header. Echoes the binary, or fails.
resolve_uv() {
    if [ -n "${UV_BIN:-}" ]; then
        printf '%s' "$UV_BIN"
        return 0
    fi
    local at_pin
    if at_pin="$(toolchain_check uv 2>/dev/null)"; then
        printf '%s' "$at_pin"
        return 0
    fi
    if [ -x "$UV_DIR/uv" ] && [ "$(toolchain_probe_version uv "$UV_DIR/uv" 2>/dev/null)" = "$UV_VERSION" ]; then
        printf '%s' "$UV_DIR/uv"
        return 0
    fi
    return 1
}

# Why the pytest at $1, of version $2, is not the pinned tool. At the pinned version it is the
# PyYAML installed with it that is off its pin, and naming two equal versions explained nothing.
pytest_absent_reason() {
    if [ "$2" = "$PYTEST_VERSION" ]; then
        printf 'pytest %s found at %s, but its PyYAML is not at the pin %s; run .ci/bootstrap.sh' "$2" "$1" "${PYYAML_VERSION:-(none)}"
    else
        printf 'pytest %s found at %s, pin is %s' "${2:-of unknown version}" "$1" "$PYTEST_VERSION"
    fi
}

resolve_pytest() {
    if [ -n "${PYTEST_BIN:-}" ]; then
        printf '%s' "$PYTEST_BIN"
        return 0
    fi
    local at_pin
    if at_pin="$(toolchain_check pytest 2>/dev/null)"; then
        printf '%s' "$at_pin"
        return 0
    fi
    # The cached tool is reused only when pytest AND the PyYAML installed with it sit
    # at their pins (pytest-xdist has its own pin rung): a PyYAML bump left the old
    # tool env behind, and a pytest-only probe kept running it (2026-11-22). An empty
    # pin never matches, so a tool env that cannot import yaml is not reused.
    if [ -x "$TOOL_BIN_DIR/pytest" ] && [ -n "${PYYAML_VERSION:-}" ] &&
        [ "$(toolchain_probe_version pytest "$TOOL_BIN_DIR/pytest" 2>/dev/null)" = "$PYTEST_VERSION" ] &&
        [ "$("$TOOL_DIR/pytest/bin/python" -c 'import yaml; print(yaml.__version__)' 2>/dev/null)" = "$PYYAML_VERSION" ]; then
        printf '%s' "$TOOL_BIN_DIR/pytest"
        return 0
    fi
    return 1
}

# Rungs 1-3 for ruff, same order as resolve_ruff in python_lint.py plus this
# file's own cached install: RUFF_BIN AT THE PIN, a PATH ruff AT THE PIN, then
# $TOOL_BIN_DIR/ruff at the pin. Echoes the binary, or fails.
resolve_ruff() {
    # An explicit binary is taken only AT THE PIN, like every other rung: the
    # install arm reports this answer as "ruff <pin> already at <path>" and the
    # doctor row prints it beside the pin, so a different ruff here would be
    # reported as the pinned one.
    if [ -n "${RUFF_BIN:-}" ] &&
        [ "$(toolchain_probe_version ruff "$RUFF_BIN" 2>/dev/null)" = "$RUFF_VERSION" ]; then
        printf '%s' "$RUFF_BIN"
        return 0
    fi
    local at_pin
    if at_pin="$(toolchain_check ruff 2>/dev/null)"; then
        printf '%s' "$at_pin"
        return 0
    fi
    if [ -x "$TOOL_BIN_DIR/ruff" ] &&
        [ "$(toolchain_probe_version ruff "$TOOL_BIN_DIR/ruff" 2>/dev/null)" = "$RUFF_VERSION" ]; then
        printf '%s' "$TOOL_BIN_DIR/ruff"
        return 0
    fi
    return 1
}

# The pytest-xdist version REGISTERED IN THE PYTEST THAT WILL ACTUALLY RUN, or
# nothing. `pytest -VV` lists its registered plugins as `<name>-<version> at
# <path>`, so this asks the resolved binary rather than looking for a file: rung
# 2 of resolve_pytest can return a pytest from PATH whose environment is not
# $TOOL_DIR at all, and a plugin present in the cache but absent from THAT
# interpreter is not installed for any purpose here.
#
# EXACTLY `-VV`, AND NEVER `--version -VV`, WHICH SILENTLY PRINTS THE SHORT FORM.
# Measured against pytest 9.1.1 on 2026-09-07, and it cost one wrong red here:
# `_pytest/config/__init__.py:210-216` short-circuits the whole run when
# `args.count("--version") + args.count("-V") == 1`, counting TOKENS. `-VV` is
# one token that is neither of those, so `pytest --version -VV` scores 1, takes
# the fast path, prints `pytest 9.1.1` and exits 0 having ignored the verbosity
# it was asked for. `pytest --version -V` (score 2) prints the plugin list;
# `pytest --version -VV` does not. A probe on that spelling reports EVERY plugin
# as absent, which reads as a failed install rather than a mis-parsed flag.
#
# NO VERSION LITERAL, per the header: the sed captures whatever digits are
# registered and the caller compares them against $PYTEST_XDIST_VERSION.
xdist_version_of() {
    "$1" -VV 2>/dev/null |
        sed -n 's/.*pytest-xdist-\([0-9][0-9.]*\).*/\1/p' | head -1
}

# A SEPARATE RUNG, NOT A CHANGE TO resolve_pytest, and that is the whole point.
# The install arm below is idempotent BY RESOLUTION: on every machine that
# already has pytest at the pin, resolve_pytest succeeds and install_pytest is
# never called, so folding xdist into that path would silently install it
# nowhere. Asked separately, it is installed separately.
#
# There is no PYTEST_XDIST_BIN rung: xdist has no binary. PYTEST_BIN still
# decides WHICH pytest is asked, which is the only override that means anything.
resolve_xdist() {
    local pytest_bin
    pytest_bin="$(resolve_pytest)" || return 1
    [ "$(xdist_version_of "$pytest_bin")" = "$PYTEST_XDIST_VERSION" ] || return 1
    printf '%s' "$pytest_bin"
    return 0
}

# THE aws RUNGS, mirrored by .ci/rediacc_ci/core/awscli.py resolve(), and NOT the
# at-the-pin rule the other tools follow: AWS_BIN (set but not executable is a
# refusal), then a PATH aws TAKEN AS FOUND with no version probe (about 36 test files
# put a recording fake `aws` on PATH, and a probe would add a call to every ledger),
# then this repo's cache at the pin. The doctor row shows a PATH aws beside the pin.
resolve_aws() {
    if [ -n "${AWS_BIN:-}" ]; then
        [ -f "$AWS_BIN" ] && [ -x "$AWS_BIN" ] || {
            echo "bootstrap: AWS_BIN=$AWS_BIN is not an executable file" >&2
            return 1
        }
        printf '%s' "$AWS_BIN"
        return 0
    fi
    local on_path
    if on_path="$(command -v aws 2>/dev/null)" && [ -n "$on_path" ]; then
        printf '%s' "$on_path"
        return 0
    fi
    resolve_aws_pinned
}

# The cache rung alone: the install this script makes, at the pin. `install aws` asks
# this rather than resolve_aws, because a runner's own aws on PATH is not the pin.
resolve_aws_pinned() {
    if [ -x "$AWS_CACHE_BIN" ] &&
        [ "$(toolchain_probe_version aws "$AWS_CACHE_BIN" 2>/dev/null)" = "$AWSCLI_VERSION" ]; then
        printf '%s' "$AWS_CACHE_BIN"
        return 0
    fi
    return 1
}

# Unpack a zip with its file modes, because the installer and the binaries it carries
# must stay executable. unzip when present; otherwise Python's zipfile, which does not
# restore modes by itself, so they are applied from each entry's external attributes.
unzip_with_modes() {
    if command -v unzip >/dev/null 2>&1; then
        unzip -q "$1" -d "$2"
        return $?
    fi
    python3 -I -c '
import os, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as archive:
    for entry in archive.infolist():
        target = archive.extract(entry, sys.argv[2])
        mode = (entry.external_attr >> 16) & 0o777
        if mode:
            os.chmod(target, mode)
' "$1" "$2"
}

# AWS's VERSIONED installer for this platform, verified against its sha256 in
# toolchain.env BEFORE it is unpacked, installed under $AWS_DIR with no root and no
# system path touched. Linux runs the bundled `aws/install` with both directories
# pointed into the cache; macOS expands the .pkg with pkgutil and links its payload.
install_aws() {
    local os_sfx arch_sfx sha_var want url asset tmp got
    case "$(uname -s)" in
        Linux)
            case "$(uname -m)" in
                x86_64 | amd64) arch_sfx=x86_64 ;;
                aarch64 | arm64) arch_sfx=aarch64 ;;
                *)
                    echo "bootstrap: unsupported architecture '$(uname -m)' for the aws CLI" >&2
                    return 1
                    ;;
            esac
            os_sfx="LINUX_$(printf '%s' "$arch_sfx" | tr '[:lower:]' '[:upper:]')"
            asset="awscli-exe-linux-${arch_sfx}-${AWSCLI_VERSION}.zip"
            ;;
        Darwin)
            os_sfx=DARWIN
            asset="AWSCLIV2-${AWSCLI_VERSION}.pkg"
            ;;
        *)
            echo "bootstrap: unsupported OS '$(uname -s)' -- AWS publishes no pinned aws CLI this repo records for it" >&2
            return 1
            ;;
    esac
    sha_var="AWSCLI_SHA256_${os_sfx}"
    want="${!sha_var:-}"
    [ -n "$want" ] || {
        echo "bootstrap: no checksum for this platform -- define ${sha_var} in .devcontainer/toolchain.env rather than downloading unverified" >&2
        return 1
    }
    url="https://awscli.amazonaws.com/${asset}"
    tmp="$(mktemp -d)" || return 1
    trap 'rm -rf -- "$tmp"; trap - RETURN' RETURN
    echo "bootstrap: downloading the aws CLI ${AWSCLI_VERSION} ($asset)" >&2
    curl -fsSL --max-time 600 --retry 3 --retry-delay 5 -o "$tmp/$asset" "$url" || {
        echo "${RED}bootstrap${NC}: could not download the aws CLI from $url" >&2
        return 1
    }
    got="$(sha256_of "$tmp/$asset")" || return 1
    [ "$got" = "$want" ] || {
        echo "${RED}bootstrap${NC}: aws CLI checksum MISMATCH -- refusing to install" >&2
        echo "  expected $want" >&2
        echo "  actual   $got" >&2
        return 1
    }
    # A half-finished earlier install is removed first: the Linux installer writes
    # absolute symlinks into its install directory, so the install cannot be staged
    # elsewhere and renamed into place.
    rm -rf -- "$AWS_DIR" || return 1
    mkdir -p "$AWS_DIR/bin" || return 1
    if [ "$os_sfx" = DARWIN ]; then
        pkgutil --expand-full "$tmp/$asset" "$tmp/pkg" >/dev/null || {
            echo "${RED}bootstrap${NC}: pkgutil could not expand $asset" >&2
            return 1
        }
        [ -x "$tmp/pkg/aws-cli.pkg/Payload/aws-cli/aws" ] || {
            echo "${RED}bootstrap${NC}: $asset expanded without aws-cli.pkg/Payload/aws-cli/aws" >&2
            return 1
        }
        mv "$tmp/pkg/aws-cli.pkg/Payload/aws-cli" "$AWS_DIR/lib" &&
            ln -s ../lib/aws "$AWS_DIR/bin/aws" || return 1
    else
        unzip_with_modes "$tmp/$asset" "$tmp/x" || {
            echo "${RED}bootstrap${NC}: could not unpack $asset" >&2
            return 1
        }
        "$tmp/x/aws/install" --install-dir "$AWS_DIR/lib" --bin-dir "$AWS_DIR/bin" >/dev/null || {
            echo "${RED}bootstrap${NC}: the aws CLI installer failed" >&2
            return 1
        }
    fi
    # Verified by asking the binary, not by trusting the installer's exit code.
    got="$(toolchain_probe_version aws "$AWS_CACHE_BIN" 2>/dev/null)"
    [ "$got" = "$AWSCLI_VERSION" ] || {
        echo "${RED}bootstrap${NC}: the installer finished but $AWS_CACHE_BIN reports '${got:-none}'" >&2
        return 1
    }
    printf '%s' "$AWS_CACHE_BIN"
}

# THE agg RUNGS, mirrored by packages/www/scripts/lib/agg-preflight.ts and by the
# render's own default in lib/ffmpeg-video.ts (AGG_BIN, else ~/.local/bin/agg): AGG_BIN
# (set but not executable is a refusal), then this repo's cache at the pin, then
# ~/.local/bin/agg ONLY when it reports the pin -- the path a hand install used before
# this existed.
resolve_agg() {
    if [ -n "${AGG_BIN:-}" ]; then
        [ -f "$AGG_BIN" ] && [ -x "$AGG_BIN" ] || {
            echo "bootstrap: AGG_BIN=$AGG_BIN is not an executable file" >&2
            return 1
        }
        printf '%s' "$AGG_BIN"
        return 0
    fi
    resolve_agg_pinned && return 0
    local home_bin="${HOME:-/nonexistent}/.local/bin/agg"
    if [ -x "$home_bin" ] &&
        [ "$(toolchain_probe_version agg "$home_bin" 2>/dev/null)" = "$AGG_VERSION" ]; then
        printf '%s' "$home_bin"
        return 0
    fi
    return 1
}

# The cache rung alone, at the pin. `install agg` asks this, so a stray agg elsewhere never
# makes the install a no-op.
resolve_agg_pinned() {
    if [ -x "$AGG_CACHE_BIN" ] &&
        [ "$(toolchain_probe_version agg "$AGG_CACHE_BIN" 2>/dev/null)" = "$AGG_VERSION" ]; then
        printf '%s' "$AGG_CACHE_BIN"
        return 0
    fi
    return 1
}

# The upstream release binary for this platform, verified against its sha256 in
# toolchain.env BEFORE it is made executable, staged beside its final path and renamed
# into place so a killed download never leaves a half-written agg that resolves.
install_agg() {
    local os_sfx triple sha_var want url tmp got
    case "$(uname -s):$(uname -m)" in
        Linux:x86_64 | Linux:amd64)
            os_sfx=LINUX_X86_64
            triple=x86_64-unknown-linux-gnu
            ;;
        Linux:aarch64 | Linux:arm64)
            os_sfx=LINUX_AARCH64
            triple=aarch64-unknown-linux-gnu
            ;;
        Darwin:x86_64)
            os_sfx=DARWIN_X86_64
            triple=x86_64-apple-darwin
            ;;
        Darwin:arm64 | Darwin:aarch64)
            os_sfx=DARWIN_AARCH64
            triple=aarch64-apple-darwin
            ;;
        *)
            echo "bootstrap: no pinned agg build for $(uname -s) $(uname -m)" >&2
            return 1
            ;;
    esac
    sha_var="AGG_SHA256_${os_sfx}"
    want="${!sha_var:-}"
    [ -n "$want" ] || {
        echo "bootstrap: no checksum for this platform -- define ${sha_var} in .devcontainer/toolchain.env rather than downloading unverified" >&2
        return 1
    }
    url="https://github.com/asciinema/agg/releases/download/v${AGG_VERSION}/agg-${triple}"
    # Staged in a directory INSIDE $AGG_DIR, the same filesystem as the final path, so the closing `mv` is a rename(2) and atomic.
    mkdir -p "$AGG_DIR" || return 1
    tmp="$(mktemp -d "$AGG_DIR/.stage.XXXXXX")" || return 1
    trap 'rm -rf -- "$tmp"; trap - RETURN' RETURN
    echo "bootstrap: downloading agg ${AGG_VERSION} (agg-${triple})" >&2
    curl -fsSL --max-time 600 --retry 3 --retry-delay 5 -o "$tmp/agg" "$url" || {
        echo "${RED}bootstrap${NC}: could not download agg from $url" >&2
        return 1
    }
    got="$(sha256_of "$tmp/agg")" || return 1
    [ "$got" = "$want" ] || {
        echo "${RED}bootstrap${NC}: agg checksum MISMATCH -- refusing to install" >&2
        echo "  expected $want" >&2
        echo "  actual   $got" >&2
        return 1
    }
    chmod +x "$tmp/agg" || return 1
    mv -f "$tmp/agg" "$AGG_CACHE_BIN" || return 1
    got="$(toolchain_probe_version agg "$AGG_CACHE_BIN" 2>/dev/null)"
    [ "$got" = "$AGG_VERSION" ] || {
        echo "${RED}bootstrap${NC}: $AGG_CACHE_BIN reports '${got:-none}', not ${AGG_VERSION}" >&2
        return 1
    }
    printf '%s' "$AGG_CACHE_BIN"
}

# The cache rung at the pin: the only place a bootstrap install writes cosign.
resolve_cosign_pinned() {
    if [ -x "$COSIGN_CACHE_BIN" ] &&
        [ "$(toolchain_probe_version cosign "$COSIGN_CACHE_BIN" 2>/dev/null)" = "$COSIGN_VERSION" ]; then
        printf '%s' "$COSIGN_CACHE_BIN"
        return 0
    fi
    return 1
}

# The sigstore release binary for this platform, verified against its sha256 in toolchain.env
# BEFORE it is made executable, staged beside its final path and renamed into place.
install_cosign() {
    local arch sha_var want url tmp got
    case "$(uname -s):$(uname -m)" in
        Linux:x86_64 | Linux:amd64) arch=amd64 ;;
        Linux:aarch64 | Linux:arm64) arch=arm64 ;;
        *)
            echo "bootstrap: no pinned cosign build for $(uname -s) $(uname -m)" >&2
            return 1
            ;;
    esac
    sha_var="COSIGN_SHA256_LINUX_$(printf '%s' "$arch" | tr '[:lower:]' '[:upper:]')"
    want="${!sha_var:-}"
    [ -n "$want" ] || {
        echo "bootstrap: no checksum for this platform -- define ${sha_var} in .devcontainer/toolchain.env rather than downloading unverified" >&2
        return 1
    }
    url="https://github.com/sigstore/cosign/releases/download/v${COSIGN_VERSION}/cosign-linux-${arch}"
    mkdir -p "$COSIGN_DIR" || return 1
    tmp="$(mktemp -d "$COSIGN_DIR/.stage.XXXXXX")" || return 1
    trap 'rm -rf -- "$tmp"; trap - RETURN' RETURN
    echo "bootstrap: downloading cosign ${COSIGN_VERSION} (cosign-linux-${arch})" >&2
    curl -fsSL --max-time 600 --retry 3 --retry-delay 5 -o "$tmp/cosign" "$url" || {
        echo "${RED}bootstrap${NC}: could not download cosign from $url" >&2
        return 1
    }
    got="$(sha256_of "$tmp/cosign")" || return 1
    [ "$got" = "$want" ] || {
        echo "${RED}bootstrap${NC}: cosign checksum MISMATCH -- refusing to install" >&2
        echo "  expected $want" >&2
        echo "  actual   $got" >&2
        return 1
    }
    chmod +x "$tmp/cosign" || return 1
    mv -f "$tmp/cosign" "$COSIGN_CACHE_BIN" || return 1
    got="$(toolchain_probe_version cosign "$COSIGN_CACHE_BIN" 2>/dev/null)"
    [ "$got" = "$COSIGN_VERSION" ] || {
        echo "${RED}bootstrap${NC}: $COSIGN_CACHE_BIN reports '${got:-none}', not ${COSIGN_VERSION}" >&2
        return 1
    }
    printf '%s' "$COSIGN_CACHE_BIN"
}

install_uv() {
    local triple sfx sha_var want url tmp got
    read -r triple sfx < <(uv_target) || return 1
    [ -n "${triple:-}" ] || return 1
    sha_var="UV_SHA256_${sfx}"
    want="${!sha_var:-}"
    # A pin with no checksum is not a pin. Refusing here is the whole point:
    # the alternative is an unverified binary that later signs releases.
    [ -n "$want" ] || {
        echo "bootstrap: no checksum for this platform -- define ${sha_var} in .devcontainer/toolchain.env rather than downloading unverified" >&2
        return 1
    }
    url="https://github.com/astral-sh/uv/releases/download/${UV_VERSION}/uv-${triple}.tar.gz"
    tmp="$(mktemp -d)" || return 1
    # Expanded when the function returns, while its own local tmp is still in scope; the trap
    # then clears itself so no later function return can act on another value of tmp.
    trap 'rm -rf -- "$tmp"; trap - RETURN' RETURN
    # STDERR. This function's STDOUT is the resolved binary path, captured by
    # the caller; a progress line on stdout would be concatenated into it.
    echo "bootstrap: downloading uv ${UV_VERSION} for ${triple}" >&2
    curl -fsSL --max-time 300 --retry 3 --retry-delay 5 -o "$tmp/uv.tar.gz" "$url" || {
        echo "${RED}bootstrap${NC}: could not download uv from $url" >&2
        return 1
    }
    got="$(sha256_of "$tmp/uv.tar.gz")" || return 1
    # Verify BEFORE extracting: an unverified archive is arbitrary content, and
    # extraction is where that starts to matter. Same order as
    # _toolchain_acquire_shellcheck, and stated again because the opposite order
    # reads as harmless.
    [ "$got" = "$want" ] || {
        echo "${RED}bootstrap${NC}: uv checksum MISMATCH -- refusing to install" >&2
        echo "  expected $want" >&2
        echo "  actual   $got" >&2
        return 1
    }
    mkdir -p "$UV_DIR" || return 1
    # The tarball is a single uv-<triple>/ directory holding uv and uvx.
    tar -xzf "$tmp/uv.tar.gz" -C "$UV_DIR" --strip-components=1 || {
        echo "${RED}bootstrap${NC}: could not extract the uv archive" >&2
        return 1
    }
    [ -x "$UV_DIR/uv" ] || {
        echo "${RED}bootstrap${NC}: the archive extracted but $UV_DIR/uv is not there" >&2
        return 1
    }
    printf '%s' "$UV_DIR/uv"
}

install_pytest() {
    local uv="$1"
    # STDERR, for the same reason as install_uv: stdout is the binary path.
    echo "bootstrap: installing pytest ${PYTEST_VERSION} via uv" >&2
    # UV_TOOL_DIR/UV_TOOL_BIN_DIR keep this out of ~/.local: a bootstrap that
    # edits the developer's home directory is one that cannot be undone by
    # deleting the checkout.
    unwrap_pytest || return 1
    UV_TOOL_DIR="$TOOL_DIR" UV_TOOL_BIN_DIR="$TOOL_BIN_DIR" \
        "$uv" tool install --quiet --with "PyYAML==${PYYAML_VERSION}" "pytest==${PYTEST_VERSION}" || {
            echo "${RED}bootstrap${NC}: uv tool install pytest failed" >&2
            return 1
        }
    [ -x "$TOOL_BIN_DIR/pytest" ] || {
        echo "${RED}bootstrap${NC}: uv reported success but $TOOL_BIN_DIR/pytest is not there" >&2
        return 1
    }
    printf '%s' "$TOOL_BIN_DIR/pytest"
}

install_xdist() {
    local uv="$1" got
    echo "bootstrap: installing pytest-xdist ${PYTEST_XDIST_VERSION} into the pytest environment via uv" >&2
    # `uv tool install --with` REINSTALLS the pytest tool with the plugin in its
    # environment. That is why the pytest pin is repeated on this line and not
    # dropped: `--with` alone does not name the tool, and naming pytest without
    # its version would resolve the newest one and silently unpin the runner
    # this whole file exists to pin.
    unwrap_pytest || return 1
    UV_TOOL_DIR="$TOOL_DIR" UV_TOOL_BIN_DIR="$TOOL_BIN_DIR" \
        "$uv" tool install --quiet --force \
        --with "pytest-xdist==${PYTEST_XDIST_VERSION}" --with "PyYAML==${PYYAML_VERSION}" "pytest==${PYTEST_VERSION}" || {
            echo "${RED}bootstrap${NC}: uv tool install pytest-xdist failed" >&2
            return 1
        }
    # VERIFIED BY ASKING PYTEST, not by trusting uv's exit code. A plugin that
    # installed into the wrong environment, or that pytest refuses to load,
    # leaves `-n` failing at gate time with a message about an unknown option --
    # which reads as a broken gate rather than a missing plugin.
    got="$(xdist_version_of "$(resolve_pytest)")"
    [ "$got" = "$PYTEST_XDIST_VERSION" ] || {
        echo "${RED}bootstrap${NC}: uv reported success but pytest registers pytest-xdist '${got:-none}'" >&2
        return 1
    }
    # PyYAML rides the same environment: the workflow-parsing gates and the port tests run their
    # subprocesses with this interpreter, and a rebuilt environment without it reds them all as
    # "PyYAML is not importable" (2026-10-31, after the pytest 9.2.0 refresh).
    [ "$("$TOOL_DIR/pytest/bin/python" -c 'import yaml; print(yaml.__version__)' 2>/dev/null)" = "$PYYAML_VERSION" ] || {
        echo "${RED}bootstrap${NC}: uv reported success but the pytest environment does not import PyYAML ${PYYAML_VERSION}" >&2
        return 1
    }
    # The port tests run their subprocesses with the REAL path of this interpreter (the base
    # CPython uv chose, not the venv), so the base needs PyYAML too.
    local base
    base="$(readlink -f "$TOOL_DIR/pytest/bin/python")"
    # Importable is enough there: a system interpreter (CI's /usr/bin/python3.12) often ships its own PyYAML and is not writable, so the pin is enforced in the venv above and only a base with no yaml at all gets one installed.
    "$base" -c 'import yaml' 2>/dev/null || "$uv" pip install --quiet --python "$base" --break-system-packages "PyYAML==${PYYAML_VERSION}" || {
        echo "${RED}bootstrap${NC}: could not install PyYAML into the base interpreter $base" >&2
        return 1
    }
    printf '%s' "$TOOL_BIN_DIR/pytest"
}

install_ruff() {
    local uv="$1" got
    echo "bootstrap: installing ruff ${RUFF_VERSION} via uv" >&2
    # A separate uv tool from pytest, so neither install can reinstall or unpin the other.
    UV_TOOL_DIR="$TOOL_DIR" UV_TOOL_BIN_DIR="$TOOL_BIN_DIR" \
        "$uv" tool install --quiet --force "ruff==${RUFF_VERSION}" || {
            echo "${RED}bootstrap${NC}: uv tool install ruff failed" >&2
            return 1
        }
    # Verified by asking the binary, not by trusting uv's exit code.
    got="$(toolchain_probe_version ruff "$TOOL_BIN_DIR/ruff" 2>/dev/null)"
    [ "$got" = "$RUFF_VERSION" ] || {
        echo "${RED}bootstrap${NC}: uv reported success but $TOOL_BIN_DIR/ruff reports '${got:-none}'" >&2
        return 1
    }
    printf '%s' "$TOOL_BIN_DIR/ruff"
}

# True when $1 is a wrapper this script wrote: a regular file (never uv's
# symlink) carrying the marker line.
is_lease_wrapper() {
    [ -f "$1" ] && [ ! -L "$1" ] && grep -qF "$WRAPPER_MARK" "$1"
}

# Take the wrappers out of uv's way before `uv tool install` writes the bin
# directory: without --force uv refuses an existing `pytest` it did not create.
# Only a marked wrapper is removed; anything else there is left for uv to judge.
unwrap_pytest() {
    local name
    for name in pytest py.test; do
        if is_lease_wrapper "$TOOL_BIN_DIR/$name"; then
            rm -f "$TOOL_BIN_DIR/$name" || return 1
        fi
    done
}

# The wrapper's text, on stdout. %q-quoted paths, so a checkout path with a
# space or a quote stays one word.
pytest_wrapper_text() {
    local real python lease
    printf -v real '%q' "$REAL_PYTEST"
    printf -v python '%q' "$REAL_PYTHON"
    printf -v lease '%q' "$LEASE_PY"
    cat <<EOF
#!/usr/bin/env bash
$WRAPPER_MARK, written by .ci/bootstrap.sh; do not edit.
# Every session-launched pytest draws its cores from the machine-wide lease
# (.ci/rediacc_ci/core_lease.py, verb \`pytest\`), so a run started beside a
# pre-push cannot take every core a second time. CI_CORE_LEASE_HELD means the
# cores are already leased (the ci-runner or check_pytest.py), so it passes through.
real=$real
if [ ! -x "\$real" ]; then
    echo "pytest wrapper: \$real is missing; run 'bash .ci/bootstrap.sh' to reinstall it" >&2
    exit 127
fi
if [ -n "\${CI_CORE_LEASE_HELD:-}" ]; then
    exec "\$real" "\$@"
fi
# The lease module comes from the checkout the run is launched in (the cwd's git
# toplevel), not from the one this wrapper was installed for: a scratch clone
# shares .ci/cache/toolchain by symlink, and its own core_lease.py is the one
# its tests describe. The installed path is the fallback outside any checkout.
lease=$lease
top=\$(git rev-parse --show-toplevel 2>/dev/null) && [ -f "\$top/.ci/rediacc_ci/core_lease.py" ] && lease="\$top/.ci/rediacc_ci/core_lease.py"
exec $python "\$lease" pytest --real "\$real" -- "\$@"
EOF
}

# Write the wrapper over uv's symlinks, atomically (a temp file renamed over the
# link), and only when the text differs, so a rerun changes nothing. Refuses when
# uv's real pytest is not there: a wrapper around nothing would turn every
# session run into the wrapper's own 127.
write_pytest_wrapper() {
    local name target tmp
    [ -x "$REAL_PYTEST" ] && [ -x "$REAL_PYTHON" ] || {
        echo "${RED}bootstrap${NC}: $REAL_PYTEST or $REAL_PYTHON is missing, so there is nothing to wrap" >&2
        return 1
    }
    [ -f "$LEASE_PY" ] || {
        echo "${RED}bootstrap${NC}: $LEASE_PY is missing, so the wrapper would have no lease to draw from" >&2
        return 1
    }
    for name in pytest py.test; do
        target="$TOOL_BIN_DIR/$name"
        if is_lease_wrapper "$target" && [ "$(cat "$target")" = "$(pytest_wrapper_text)" ]; then
            continue
        fi
        tmp="$TOOL_BIN_DIR/.$name.wrapper.$$"
        pytest_wrapper_text >"$tmp" && chmod 755 "$tmp" && mv -f "$tmp" "$target" || {
            rm -f "$tmp"
            echo "${RED}bootstrap${NC}: could not write the pytest wrapper at $target" >&2
            return 1
        }
    done
}

# THE GO SHIM. Go sizes `-p` and GOMAXPROCS to every core and reads no config a
# checkout could set, so one `go test ./...` took about 16 cores outside the
# core lease (2026-12-03). `~/.local/bin/go`, first on the session PATH and the
# symlink `./run.sh setup` makes, becomes a marked script: `go build|test|vet|
# install` run .ci/rediacc_ci/go_lease.py, which caps both at the lease grant,
# and every other verb execs the real go. The real go's path is kept on a
# comment line, so a rerun finds it after the symlink is gone.

# True when $1 is a shim this script wrote: a regular file carrying the marker.
is_go_shim() {
    [ -f "$1" ] && [ ! -L "$1" ] && grep -qF "$GO_SHIM_MARK" "$1"
}

# The shim's text for the real go $1, on stdout. %q-quoted paths, as the pytest
# wrapper's; the engine comes from the invoking checkout, the installed one is
# the fallback, and a missing engine still runs go.
go_shim_text() {
    local real python lease
    printf -v real '%q' "$1"
    printf -v python '%q' "$REAL_PYTHON"
    printf -v lease '%q' "$GO_LEASE_PY"
    cat <<EOF
#!/usr/bin/env bash
$GO_SHIM_MARK, written by .ci/bootstrap.sh; do not edit.
# real go: $1
# go build|test|vet|install take -p and GOMAXPROCS from the machine-wide core
# lease (.ci/rediacc_ci/go_lease.py); every other verb runs the real go untouched.
real=$real
if [ ! -x "\$real" ]; then
    echo "go shim: \$real is missing; run 'bash .ci/bootstrap.sh install' to rewrite the shim" >&2
    exit 127
fi
case "\${1:-}" in
    build | test | vet | install | -C | -C=*) ;;
    *) exec "\$real" "\$@" ;;
esac
lease=$lease
top=\$(git rev-parse --show-toplevel 2>/dev/null) && [ -f "\$top/.ci/rediacc_ci/go_lease.py" ] && lease="\$top/.ci/rediacc_ci/go_lease.py"
[ -f "\$lease" ] || exec "\$real" "\$@"
python=$python
[ -x "\$python" ] || python=python3
exec "\$python" "\$lease" --real "\$real" -- "\$@"
EOF
}

# Write the shim over ~/.local/bin/go, atomically and only when the text
# differs. Only over a symlink (the setup's own) or an earlier shim: any other
# file there is not this script's to replace. Nothing in CI, and nothing when
# there is no go to wrap.
write_go_shim() {
    local bindir target real tmp
    [ "${CI:-}" = "true" ] && return 0
    bindir="${HOME:-/nonexistent}/.local/bin"
    target="$bindir/go"
    if [ -L "$target" ]; then
        real="$(readlink "$target" 2>/dev/null || true)"
        case "$real" in
            /*) ;;
            ?*) real="$bindir/$real" ;;
        esac
    elif is_go_shim "$target"; then
        real="$(sed -n 's/^# real go: //p' "$target" | head -1)"
    else
        [ -e "$target" ] && echo "${YELLOW}skip${NC} $target is not a symlink this setup made; the go shim is not written"
        return 0
    fi
    if [ -z "$real" ] || [ ! -x "$real" ]; then
        echo "${YELLOW}skip${NC} $target names no executable go (${real:-nothing}); the go shim is not written"
        return 0
    fi
    if is_go_shim "$target" && [ "$(cat "$target")" = "$(go_shim_text "$real")" ]; then
        echo "${GREEN}ok${NC}   $target already leases its cores through go_lease.py"
        return 0
    fi
    tmp="$bindir/.go.shim.$$"
    if ! { go_shim_text "$real" >"$tmp" && chmod 755 "$tmp" && mv -f "$tmp" "$target"; }; then
        rm -f "$tmp"
        echo "${RED}bootstrap${NC}: could not write the go shim at $target" >&2
        return 1
    fi
    echo "${GREEN}ok${NC}   $target leases its cores through go_lease.py (real go: $real)"
}

# One row per tool. `want` is always printed next to `have`, because "pytest:
# ok" tells the reader nothing about WHICH pytest answered.
report_row() {
    printf '  %-8s %-9s %s\n' "$1" "$2" "$3"
}

report() {
    local uv pytest xdist ruff rc=0
    printf 'root: %s\n' "$ROOT"
    printf 'lane: %s\n\n' "$(toolchain_lane)"
    report_row tool pinned resolved
    if uv="$(resolve_uv)"; then
        report_row uv "$UV_VERSION" "$uv"
    else
        report_row uv "$UV_VERSION" "${YELLOW}ABSENT${NC}"
        rc=1
    fi
    if pytest="$(resolve_pytest)"; then
        report_row pytest "$PYTEST_VERSION" "$pytest"
    else
        # A pytest at another version is reported as that, so "ABSENT" never hides a stale install.
        local other="" candidate other_version
        for candidate in "${PYTEST_BIN:-}" "$(command -v pytest 2>/dev/null || true)" "$TOOL_BIN_DIR/pytest"; do
            if [ -n "$candidate" ] && [ -x "$candidate" ]; then
                other="$candidate"
                break
            fi
        done
        if [ -n "$other" ]; then
            other_version="$(toolchain_probe_version pytest "$other" 2>/dev/null || true)"
            report_row pytest "$PYTEST_VERSION" "${YELLOW}ABSENT${NC} ($(pytest_absent_reason "$other" "$other_version"))"
        else
            report_row pytest "$PYTEST_VERSION" "${YELLOW}ABSENT${NC}"
        fi
        rc=1
    fi
    # ITS OWN ROW, because "pytest: ok" says nothing about whether the suite can
    # be run in parallel. The resolved column shows the pytest the plugin is
    # registered in, since that is the thing the answer is about.
    if xdist="$(resolve_xdist)"; then
        report_row xdist "$PYTEST_XDIST_VERSION" "in $xdist"
    else
        report_row xdist "$PYTEST_XDIST_VERSION" "${YELLOW}ABSENT${NC}"
        rc=1
    fi
    # ITS OWN ROW: the lint gate exits 77 without a ruff at the pin.
    if ruff="$(resolve_ruff)"; then
        report_row ruff "$RUFF_VERSION" "$ruff"
    else
        report_row ruff "$RUFF_VERSION" "${YELLOW}ABSENT${NC}"
        rc=1
    fi
    # ITS OWN ROW TOO: a repo-local pytest that is still uv's bare symlink runs
    # outside the core lease. Judged only when that install exists; a missing
    # install is the pytest row's finding, not this one's.
    if [ -x "$REAL_PYTEST" ]; then
        if is_lease_wrapper "$TOOL_BIN_DIR/pytest"; then
            report_row lease "-" "$TOOL_BIN_DIR/pytest wraps core_lease.py"
        else
            report_row lease "-" "${YELLOW}ABSENT${NC} ($TOOL_BIN_DIR/pytest is not the lease wrapper)"
            rc=1
        fi
    fi
    # OPTIONAL: only the R2 tools need aws, so an absent one is yellow and never the
    # report's rc. The resolved binary is printed with the version it reports, so a
    # PATH aws off the pin shows as drift beside the pinned column.
    local aws aws_have
    if aws="$(resolve_aws 2>/dev/null)"; then
        aws_have="$(toolchain_probe_version aws "$aws" 2>/dev/null || true)"
        if [ "$aws_have" = "$AWSCLI_VERSION" ]; then
            report_row aws "$AWSCLI_VERSION" "$aws"
        else
            report_row aws "$AWSCLI_VERSION" "$aws ${YELLOW}(reports ${aws_have:-no version}; run '.ci/bootstrap.sh install aws' for the pin)${NC}"
        fi
    else
        report_row aws "$AWSCLI_VERSION" "${YELLOW}ABSENT${NC} (optional; '.ci/bootstrap.sh install aws')"
    fi
    # OPTIONAL like aws: only the tutorial renderer needs agg.
    local agg
    if agg="$(resolve_agg 2>/dev/null)"; then
        report_row agg "$AGG_VERSION" "$agg"
    else
        report_row agg "$AGG_VERSION" "${YELLOW}ABSENT${NC} (optional; '.ci/bootstrap.sh install agg')"
    fi
    report_row python3 "-" "$(command -v python3 || echo "${YELLOW}ABSENT${NC}")"
    return "$rc"
}

case "${1:-install}" in
    --check)
        # REPORTS, INSTALLS NOTHING. Non-zero when something is missing, so a
        # caller can branch on it; the rows say which.
        if report; then
            echo
            echo "${GREEN}ok${NC}   the Python toolchain is complete"
            exit 0
        fi
        echo
        echo "${YELLOW}missing${NC}: run '.ci/bootstrap.sh' to install what is ABSENT above"
        exit 1
        ;;
    doctor)
        report
        exit $?
        ;;
    which)
        # The binary a caller would exec. `which aws` follows every rung; `which aws
        # --pin` answers the cache rung alone, which is what CI exports as AWS_BIN.
        case "${2:-}:${3:-}" in
            aws:) resolve_aws || exit 1 ;;
            aws:--pin) resolve_aws_pinned || exit 1 ;;
            agg:) resolve_agg || exit 1 ;;
            agg:--pin) resolve_agg_pinned || exit 1 ;;
            *)
                echo "usage: bootstrap.sh which aws|agg [--pin]" >&2
                exit 2
                ;;
        esac
        echo
        exit 0
        ;;
    install)
        # `install aws` installs the pinned aws CLI and nothing else: it is optional on a
        # developer host and tens of megabytes, so the bare install never fetches it.
        # IDEMPOTENT BY THE CACHE RUNG, not by resolve_aws: a runner's own aws on PATH
        # answers resolve_aws, and it is not the pin.
        if [ "${2:-}" = aws ]; then
            if aws_bin="$(resolve_aws_pinned)"; then
                echo "${GREEN}ok${NC}   aws ${AWSCLI_VERSION} already at $aws_bin"
            else
                aws_bin="$(install_aws)" || exit 1
                echo "${GREEN}ok${NC}   aws ${AWSCLI_VERSION} installed at $aws_bin"
            fi
            exit 0
        elif [ "${2:-}" = agg ]; then
            if agg_bin="$(resolve_agg_pinned)"; then
                echo "${GREEN}ok${NC}   agg ${AGG_VERSION} already at $agg_bin"
            else
                agg_bin="$(install_agg)" || exit 1
                echo "${GREEN}ok${NC}   agg ${AGG_VERSION} installed at $agg_bin"
            fi
            exit 0
        elif [ "${2:-}" = cosign ]; then
            if cosign_bin="$(resolve_cosign_pinned)"; then
                echo "${GREEN}ok${NC}   cosign ${COSIGN_VERSION} already at $cosign_bin"
            else
                cosign_bin="$(install_cosign)" || exit 1
                echo "${GREEN}ok${NC}   cosign ${COSIGN_VERSION} installed at $cosign_bin"
            fi
            exit 0
        elif [ -n "${2:-}" ]; then
            echo "usage: bootstrap.sh install [aws|agg|cosign]" >&2
            exit 2
        fi
        # No `| ""` arm: ${1:-install} substitutes the default for an EMPTY
        # first argument as well as an unset one, so an empty-string arm here
        # would be unreachable -- the shape check-dead-case-arms.sh exists for.
        # IDEMPOTENT BY RESOLUTION, not by a marker file. A stamp can disagree
        # with the disk; asking the binary its version cannot.
        if uv_bin="$(resolve_uv)"; then
            echo "${GREEN}ok${NC}   uv ${UV_VERSION} already at $uv_bin"
        else
            uv_bin="$(install_uv)" || exit 1
            echo "${GREEN}ok${NC}   uv ${UV_VERSION} installed at $uv_bin"
        fi
        if pytest_bin="$(resolve_pytest)"; then
            echo "${GREEN}ok${NC}   pytest ${PYTEST_VERSION} already at $pytest_bin"
        else
            pytest_bin="$(install_pytest "$uv_bin")" || exit 1
            echo "${GREEN}ok${NC}   pytest ${PYTEST_VERSION} installed at $pytest_bin"
        fi
        if xdist_in="$(resolve_xdist)"; then
            echo "${GREEN}ok${NC}   pytest-xdist ${PYTEST_XDIST_VERSION} already in $xdist_in"
        else
            xdist_in="$(install_xdist "$uv_bin")" || exit 1
            echo "${GREEN}ok${NC}   pytest-xdist ${PYTEST_XDIST_VERSION} installed into $xdist_in"
        fi
        if ruff_bin="$(resolve_ruff)"; then
            echo "${GREEN}ok${NC}   ruff ${RUFF_VERSION} already at $ruff_bin"
        else
            ruff_bin="$(install_ruff "$uv_bin")" || exit 1
            echo "${GREEN}ok${NC}   ruff ${RUFF_VERSION} installed at $ruff_bin"
        fi
        # LAST, because every uv install above rewrites the bin directory. Only
        # for the repo-local install: a PYTEST_BIN or PATH pytest is not ours to
        # wrap, and the session entry point is this directory's.
        if [ -x "$REAL_PYTEST" ]; then
            write_pytest_wrapper || exit 1
            echo "${GREEN}ok${NC}   $TOOL_BIN_DIR/pytest leases its cores through core_lease.py"
        fi
        write_go_shim || exit 1
        exit 0
        ;;
    *)
        echo "usage: bootstrap.sh [install [aws|agg]|which aws|agg [--pin]|--check|doctor]" >&2
        exit 2
        ;;
esac

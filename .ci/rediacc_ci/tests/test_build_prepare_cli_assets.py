"""Differential: `rediacc_ci.build.prepare_cli_assets` against its twin `.ci/scripts/build/prepare-cli-assets.sh`.

THE ARTIFACTS ARE THE SUBJECT, NOT THE LOG. This script's whole output is three files -- `dist/assets/renet-metadata.json`, `dist/assets/THIRD_PARTY_LICENSES` and `packages/cli/sea-config.generated.json`, plus the copied binaries -- and its stderr says almost nothing about them. Every case therefore compares the FULL byte content of everything the run wrote under `packages/cli/`,
not just the three streams. A port that logged the right sentences and emitted different
JSON would pass on stdout, stderr and exit code alone;
`test_a_planted_defect_is_caught_only_by_the_artifacts` plants exactly that.

`date` IS FAKED, AND IT HAS TO BE. `:171` stamps `generatedAt` with `date -u +%Y-%m-%dT%H:%M:%SZ`. That is the only non-deterministic byte in the metadata, and two sides run seconds apart, so without a frozen `date` the two files differ for a reason that has nothing to do with the port. The port shells out to the same `date` for that reason; a `datetime.now()` implementation could
not be pinned on both sides at once.

`npx` IS FAKED because `:190` runs a real `tsx` program that walks the whole dependency tree and reaches the network. `jq`, `sha256sum`, `cp` and `stat` are REAL: they are deterministic, and the point of the comparison is the bytes they produce.

A PATH THAT REPLACES, NEVER PREPENDS.
`test_the_scratch_path_cannot_reach_a_real_npx` asserts the seal before anything is driven.

FAKES RECORD TO `$FAKE_CALL_LOG`, NEVER TO STDOUT, and never to the stdout of anything whose stdout is an artifact. A prior wave's fake `jq` logged to stdout and corrupted the very JSON the twin was writing.

`$0` IS MASKED TO `<SELF>`; nothing else is. Streams are compared separately.

K=5 LEDGER: the ledger (deleted in commit:936280cd35).
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import typing

from rediacc_ci import paths
from rediacc_ci.build import prepare_cli_assets as port
from rediacc_ci.tests import differential as diff

if typing.TYPE_CHECKING:
    import pathlib

ROOT = paths.repo_root()

TWIN_REL = ".ci/scripts/build/prepare-cli-assets.sh"
PORT_REL = ".ci/rediacc_ci/build/prepare_cli_assets.py"
WELL_KNOWN_REL = ".ci/config/well-known.env"

VENDORED = (
    ".ci/rediacc_ci/__init__.py",
    ".ci/rediacc_ci/log.py",
    ".ci/rediacc_ci/paths.py",
    ".ci/rediacc_ci/well_known.py",
    ".ci/config/well-known.env",
    ".ci/config/well-known.generated.sh",
    ".ci/rediacc_ci/core/__init__.py",
    ".ci/rediacc_ci/core/common.py",
    ".ci/rediacc_ci/build/__init__.py",
)

BASH = shutil.which("bash") or "/bin/bash"

# Real, deterministic, and genuinely used by the twin. Anything not listed is ABSENT from the scratch PATH, including `npx`, `shasum` and `node`.
PATH_MINIMUM = ("dirname", "uname", "jq", "cp", "mkdir", "stat", "sha256sum", "cut", "wc")

# `:171`, frozen. Recorded to the call log on STDERR-adjacent storage only; its STDOUT is the timestamp itself and must stay clean.
FROZEN_STAMP = "2026-01-02T03:04:05Z"
FAKE_DATE = """#!/bin/bash
{
    printf 'FAKEBIN date'
    for a in "$@"; do printf '\\t%s' "$a"; done
    printf '\\n'
} >>"$FAKE_CALL_LOG"
printf '%s\\n' '__STAMP__'
"""

# `:190-192`. Records its argv and, unless told otherwise, writes nothing -- which is DEFECT 4's input.
FAKE_NPX = """#!/bin/bash
{
    printf 'FAKEBIN npx'
    for a in "$@"; do printf '\\t%s' "$a"; done
    printf '\\n'
} >>"$FAKE_CALL_LOG"
if [[ -n "${FAKE_NPX_WRITES:-}" ]]; then
    out=""
    prev=""
    for a in "$@"; do
        if [[ "$prev" == "--output" ]]; then out="$a"; fi
        prev="$a"
    done
    [[ -n "$out" ]] && printf '%b' "${FAKE_NPX_CONTENT:-LICENSE TEXT\\n}" >"$out"
fi
exit "${FAKE_NPX_RC:-0}"
"""

SELF_RE = re.compile(r"\S*(?:%s|%s)" % (re.escape(TWIN_REL), re.escape(PORT_REL)))

RENET_BINARIES = (
    "renet-linux-amd64",
    "renet-linux-arm64",
    "renet-darwin-amd64",
    "renet-darwin-arm64",
    "renet-windows-amd64.exe",
    "renet-windows-arm64.exe",
)


def fixture(
    tmp_path: pathlib.Path,
    *,
    port_source: str | None = None,
    binaries: tuple[str, ...] = RENET_BINARIES,
    package_json: str = '{"name": "@rediacc/cli", "version": "9.9.9"}\n',
) -> pathlib.Path:
    root = tmp_path / "repo"
    for rel in (TWIN_REL, PORT_REL, WELL_KNOWN_REL, *VENDORED):
        (root / rel).parent.mkdir(parents=True, exist_ok=True)
    twin_files = (TWIN_REL,) if diff.regolden_mode(TWIN_REL) == "bash" else ()
    for rel in (*twin_files, WELL_KNOWN_REL, *VENDORED):
        shutil.copy2(ROOT / rel, root / rel)
    if port_source is None:
        shutil.copy2(ROOT / PORT_REL, root / PORT_REL)
    else:
        (root / PORT_REL).write_text(port_source, encoding="utf-8")

    bin_dir = root / "private" / "bin"
    bin_dir.mkdir(parents=True, exist_ok=True)
    for name in binaries:
        target = bin_dir / name
        target.write_text("%s payload\n" % name, encoding="utf-8")
        target.chmod(0o755)

    cli = root / "packages" / "cli"
    (cli / "src" / "data").mkdir(parents=True, exist_ok=True)
    (cli / "package.json").write_text(package_json, encoding="utf-8")
    (cli / "src" / "data" / "third-party-credits.json").write_text(
        '{"components": []}\n', encoding="utf-8"
    )
    (root / "scripts" / "gen").mkdir(parents=True, exist_ok=True)
    (root / "scripts" / "gen" / "generate-third-party-licenses.ts").write_text(
        "// placeholder\n", encoding="utf-8"
    )
    return root


def scratch_bin(root: pathlib.Path, *, drop_hash_tools: bool = False) -> str:
    """The ONLY directory on PATH for either side."""
    stub = root / "fixture-bin"
    stub.mkdir(parents=True, exist_ok=True)
    for name in PATH_MINIMUM:
        link = stub / name
        if drop_hash_tools and name == "sha256sum":
            if link.exists() or link.is_symlink():
                link.unlink()
            continue
        real = shutil.which(name)
        assert real is not None, "%s is missing from this machine" % name
        if not link.exists():
            link.symlink_to(real)
    (stub / "date").write_text(FAKE_DATE.replace("__STAMP__", FROZEN_STAMP), encoding="utf-8")
    (stub / "date").chmod(0o755)
    (stub / "npx").write_text(FAKE_NPX, encoding="utf-8")
    (stub / "npx").chmod(0o755)
    return str(stub)


def _run(
    root: pathlib.Path,
    side: str,
    *,
    args: tuple[str, ...] = (),
    drop_hash_tools: bool = False,
    env_overrides: dict[str, str | None] | None = None,
):
    call_log = root / ("%s-calls.log" % side)
    call_log.write_text("", encoding="utf-8")
    env = {
        # REPLACED, never prepended.
        "PATH": scratch_bin(root, drop_hash_tools=drop_hash_tools),
        "HOME": os.environ.get("HOME", "/tmp"),
        "LC_ALL": "C.UTF-8",
        "LANG": "C.UTF-8",
        "NO_COLOR": "1",
        "PYTHONPATH": str(root / ".ci"),
        "PYTHONDONTWRITEBYTECODE": "1",
        "FAKE_CALL_LOG": str(call_log),
        "FAKE_NPX_WRITES": "1",
    }
    for key, value in (env_overrides or {}).items():
        if value is None:
            env.pop(key, None)
        else:
            env[key] = value
    argv = [BASH, str(root / TWIN_REL)] if side == "old" else [sys.executable, str(root / PORT_REL)]
    proc = subprocess.run(
        [*argv, *args],
        cwd=str(root),
        capture_output=True,
        text=True,
        env=env,
        check=False,
        timeout=120,
        input="",
    )
    return proc, call_log.read_text(encoding="utf-8")


def _artifacts(root: pathlib.Path) -> dict[str, str]:
    """Everything the run wrote under `packages/cli/`, by relative path."""
    out: dict[str, str] = {}
    cli = root / "packages" / "cli"
    for path in sorted(cli.rglob("*")):
        if not path.is_file():
            continue
        rel = str(path.relative_to(root))
        if rel.endswith(("src/data/third-party-credits.json", "package.json")):
            continue
        out[rel] = path.read_text(encoding="utf-8", errors="replace")
    return out


def _reset(root: pathlib.Path) -> None:
    shutil.rmtree(root / "packages" / "cli" / "dist", ignore_errors=True)
    generated = root / "packages" / "cli" / "sea-config.generated.json"
    if generated.exists():
        generated.unlink()


def _old_side(root: pathlib.Path, **kw):
    """The twin's whole answer: process, call log and produced files. It comes from the golden (PLAN-retire-bash-oracles B3); this is how it was recorded."""
    _reset(root)
    proc, calls = _run(root, "old", **kw)
    return proc, calls, _artifacts(root)


def run_both(root: pathlib.Path, **kw):
    old, old_calls, old_files = diff.twin_result(
        TWIN_REL,
        [repr(sorted(kw.items()))],
        lambda: _old_side(root, **kw),
        work=(str(root), str(root.parent)),
    )
    _reset(root)
    new, new_calls = _run(root, "new", **kw)
    new_files = _artifacts(root)
    return (old, old_calls, old_files), (new, new_calls, new_files)


def _mask(text: str) -> str:
    return SELF_RE.sub("<SELF>", text)


def _agree(old_t, new_t, label: str) -> None:
    old, old_calls, old_files = old_t
    new, new_calls, new_files = new_t
    assert new.returncode == old.returncode, (
        "%s: exit diverged: %r vs %r\nold stderr: %r\nnew stderr: %r"
        % (label, old.returncode, new.returncode, old.stderr, new.stderr)
    )
    assert _mask(new.stdout) == _mask(old.stdout), "%s: stdout diverged:\n%r\n%r" % (
        label,
        old.stdout,
        new.stdout,
    )
    assert _mask(new.stderr) == _mask(old.stderr), "%s: stderr diverged:\n%r\n%r" % (
        label,
        old.stderr,
        new.stderr,
    )
    assert new_calls == old_calls, "%s: call log diverged:\n%s---\n%s" % (
        label,
        old_calls,
        new_calls,
    )
    assert new_files == old_files, "%s: artifacts diverged:\n%s" % (
        label,
        "\n".join(
            "%s:\n  old=%r\n  new=%r" % (k, old_files.get(k), new_files.get(k))
            for k in sorted(set(old_files) | set(new_files))
            if old_files.get(k) != new_files.get(k)
        ),
    )


# --------------------------------------------------------------------------- The control on the control ---------------------------------------------------------------------------


def test_the_scratch_path_cannot_reach_a_real_npx(tmp_path) -> None:
    root = fixture(tmp_path)
    sealed = scratch_bin(root)
    assert shutil.which("npx", path=sealed) == str(root / "fixture-bin" / "npx")
    assert shutil.which("date", path=sealed) == str(root / "fixture-bin" / "date")
    assert shutil.which("node", path=sealed) is None, "a real node is reachable"
    assert shutil.which("tsx", path=sealed) is None
    assert shutil.which("shasum", path=sealed) is None


def test_the_frozen_date_really_is_what_lands_in_the_metadata(tmp_path) -> None:
    """If the fake `date` were bypassed on either side, every metadata comparison below would be comparing timestamps rather than the port. Pinned once here so a silent bypass fails LOUDLY instead of turning the suite vacuous."""
    root = fixture(tmp_path)
    old_t, _ = run_both(root, args=("--platform", "linux", "--arch", "x64"))
    meta = json.loads(old_t[2]["packages/cli/dist/assets/renet-metadata.json"])
    assert meta["generatedAt"] == FROZEN_STAMP


# --------------------------------------------------------------------------- Argument parsing ---------------------------------------------------------------------------


def test_no_arguments_refuses_with_the_usage(tmp_path) -> None:
    root = fixture(tmp_path)
    old_t, new_t = run_both(root)
    assert old_t[0].returncode == 1
    assert old_t[0].stderr.startswith("\u2717 Usage: ")
    assert old_t[0].stderr.endswith(" --platform <linux|mac|win> --arch <x64|arm64>\n")
    assert old_t[2] == {}, "nothing should have been written"
    _agree(old_t, new_t, "no-args")


def test_one_flag_without_the_other_refuses(tmp_path) -> None:
    root = fixture(tmp_path)
    for args in (("--platform", "linux"), ("--arch", "x64")):
        old_t, new_t = run_both(root, args=args)
        assert old_t[0].returncode == 1
        assert "Usage: " in old_t[0].stderr
        _agree(old_t, new_t, "half-%s" % args[0])


def test_help_prints_usage_on_stdout_and_exits_zero(tmp_path) -> None:
    root = fixture(tmp_path)
    for flag in ("-h", "--help"):
        old_t, new_t = run_both(root, args=(flag,))
        assert old_t[0].returncode == 0
        assert old_t[0].stderr == ""
        assert old_t[0].stdout.endswith(" --platform <linux|mac|win> --arch <x64|arm64>\n")
        _agree(old_t, new_t, flag)


def test_an_unknown_option_refuses_and_names_it(tmp_path) -> None:
    root = fixture(tmp_path)
    old_t, new_t = run_both(root, args=("--nope",))
    assert old_t[0].returncode == 1
    assert old_t[0].stderr == "\u2717 Unknown option: --nope\n"
    _agree(old_t, new_t, "unknown-option")


def test_a_flag_with_no_value_dies_the_way_set_u_does(tmp_path) -> None:
    root = fixture(tmp_path)
    for flag, line in (("--platform", 32), ("--arch", 36)):
        old_t, new_t = run_both(root, args=(flag,))
        assert old_t[0].returncode == 1
        assert old_t[0].stderr == "%s: line %d: $2: unbound variable\n" % (
            str(root / TWIN_REL),
            line,
        )
        _agree(old_t, new_t, flag)


# --------------------------------------------------------------------------- The three real platforms ---------------------------------------------------------------------------


def test_linux_embeds_both_linux_binaries_and_nothing_else(tmp_path) -> None:
    root = fixture(tmp_path)
    old_t, new_t = run_both(root, args=("--platform", "linux", "--arch", "x64"))
    old = old_t[0]
    assert old.returncode == 0, old.stderr
    assert old.stdout == ""
    assert set(old_t[2]) == {
        "packages/cli/dist/assets/renet-linux-amd64",
        "packages/cli/dist/assets/renet-linux-arm64",
        "packages/cli/dist/assets/renet-metadata.json",
        "packages/cli/dist/assets/third-party-credits.json",
        "packages/cli/dist/assets/THIRD_PARTY_LICENSES",
        "packages/cli/sea-config.generated.json",
    }
    meta = json.loads(old_t[2]["packages/cli/dist/assets/renet-metadata.json"])
    assert sorted(meta["binaries"]) == ["amd64", "arm64"], "linux-* keys lose their prefix"
    assert meta["version"] == "9.9.9"
    _agree(old_t, new_t, "linux-x64")


def test_mac_adds_its_own_darwin_binary(tmp_path) -> None:
    root = fixture(tmp_path)
    old_t, new_t = run_both(root, args=("--platform", "mac", "--arch", "arm64"))
    assert old_t[0].returncode == 0, old_t[0].stderr
    meta = json.loads(old_t[2]["packages/cli/dist/assets/renet-metadata.json"])
    assert sorted(meta["binaries"]) == ["amd64", "arm64", "darwin-arm64"]
    assert "packages/cli/dist/assets/renet-darwin-arm64" in old_t[2]
    _agree(old_t, new_t, "mac-arm64")


def test_win_copies_the_exe_but_drops_the_extension_from_the_asset_key(tmp_path) -> None:
    """`:118-126`: the source path carries `.exe` and the SEA asset key never does, so the copy renames. Both the destination name and the metadata key are asserted, because getting only one right is the plausible mistake."""
    root = fixture(tmp_path)
    old_t, new_t = run_both(root, args=("--platform", "win", "--arch", "x64"))
    assert old_t[0].returncode == 0, old_t[0].stderr
    assert "packages/cli/dist/assets/renet-windows-amd64" in old_t[2]
    assert "packages/cli/dist/assets/renet-windows-amd64.exe" not in old_t[2]
    meta = json.loads(old_t[2]["packages/cli/dist/assets/renet-metadata.json"])
    assert "windows-amd64" in meta["binaries"]
    config = json.loads(old_t[2]["packages/cli/sea-config.generated.json"])
    assert config["assets"]["renet-windows-amd64"] == "dist/assets/renet-windows-amd64"
    _agree(old_t, new_t, "win-x64")


def test_a_missing_renet_binary_refuses_naming_the_path(tmp_path) -> None:
    root = fixture(tmp_path, binaries=("renet-linux-amd64",))
    old_t, new_t = run_both(root, args=("--platform", "linux", "--arch", "x64"))
    assert old_t[0].returncode == 1
    assert "\u2717 Missing renet binary: " in old_t[0].stderr
    assert old_t[0].stderr.rstrip().endswith("private/bin/renet-linux-arm64")
    _agree(old_t, new_t, "missing-binary")


def test_renet_version_overrides_the_package_json(tmp_path) -> None:
    root = fixture(tmp_path)
    old_t, new_t = run_both(
        root,
        args=("--platform", "linux", "--arch", "x64"),
        env_overrides={"RENET_VERSION": "7.7.7-rc1"},
    )
    assert old_t[0].returncode == 0, old_t[0].stderr
    meta = json.loads(old_t[2]["packages/cli/dist/assets/renet-metadata.json"])
    assert meta["version"] == "7.7.7-rc1"
    assert "FAKEBIN date" in old_t[1]
    _agree(old_t, new_t, "renet-version")


def test_an_empty_renet_version_falls_through_to_jq(tmp_path) -> None:
    """`${RENET_VERSION:-...}` fires on SET-BUT-EMPTY as well as unset."""
    root = fixture(tmp_path)
    old_t, new_t = run_both(
        root,
        args=("--platform", "linux", "--arch", "x64"),
        env_overrides={"RENET_VERSION": ""},
    )
    meta = json.loads(old_t[2]["packages/cli/dist/assets/renet-metadata.json"])
    assert meta["version"] == "9.9.9"
    _agree(old_t, new_t, "empty-renet-version")


def test_a_package_json_with_no_version_yields_the_string_null(tmp_path) -> None:
    """jq's `-r` prints `null` for an absent key and the twin embeds it as-is."""
    root = fixture(tmp_path, package_json='{"name": "@rediacc/cli"}\n')
    old_t, new_t = run_both(root, args=("--platform", "linux", "--arch", "x64"))
    assert old_t[0].returncode == 0, old_t[0].stderr
    meta = json.loads(old_t[2]["packages/cli/dist/assets/renet-metadata.json"])
    assert meta["version"] == "null"
    _agree(old_t, new_t, "null-version")


def test_with_no_hashing_tool_the_run_refuses(tmp_path) -> None:
    """`file_sha256`'s `exit 1` is reached from a TOP-LEVEL `$( )`, where errexit DOES fire, so unlike `map_arch` this refusal really stops the script. The contrast with DEFECT 1 is the reason this case exists."""
    root = fixture(tmp_path)
    old_t, new_t = run_both(
        root, args=("--platform", "linux", "--arch", "x64"), drop_hash_tools=True
    )
    assert old_t[0].returncode == 1
    assert "\u2717 No sha256sum or shasum available\n" in old_t[0].stderr
    _agree(old_t, new_t, "no-hash-tool")


# --------------------------------------------------------------------------- THIRD_PARTY_LICENSES ---------------------------------------------------------------------------


def test_a_failing_generator_writes_the_placeholder_and_does_not_fail_the_build(
    tmp_path,
) -> None:
    root = fixture(tmp_path)
    old_t, new_t = run_both(
        root,
        args=("--platform", "linux", "--arch", "x64"),
        env_overrides={"FAKE_NPX_RC": "1", "FAKE_NPX_WRITES": None},
    )
    assert old_t[0].returncode == 0, "generation is best-effort and non-fatal"
    assert "\u26a0 THIRD_PARTY_LICENSES generation failed; writing placeholder" in old_t[0].stderr
    assert old_t[2]["packages/cli/dist/assets/THIRD_PARTY_LICENSES"].startswith(
        "THIRD_PARTY_LICENSES generation failed at build time."
    )
    _agree(old_t, new_t, "licenses-placeholder")


def test_defect_a_generator_that_writes_nothing_is_still_reported_as_generated(
    tmp_path,
) -> None:
    """DEFECT 4. `:190` branches on the STATUS alone. A generator that exits 0 without writing leaves the sea-config pointing at a file that is not there, and the log claims success."""
    root = fixture(tmp_path)
    old_t, new_t = run_both(
        root,
        args=("--platform", "linux", "--arch", "x64"),
        env_overrides={"FAKE_NPX_WRITES": None},
    )
    assert old_t[0].returncode == 0, "the defect is that this is a PASS"
    assert "\u2713 Generated THIRD_PARTY_LICENSES\n" in old_t[0].stderr
    assert "packages/cli/dist/assets/THIRD_PARTY_LICENSES" not in old_t[2], (
        "the file the log claims was generated"
    )
    config = json.loads(old_t[2]["packages/cli/sea-config.generated.json"])
    assert config["assets"]["THIRD_PARTY_LICENSES"] == "dist/assets/THIRD_PARTY_LICENSES"
    _agree(old_t, new_t, "licenses-phantom")


# --------------------------------------------------------------------------- The defects in the validation ---------------------------------------------------------------------------


def test_defect_an_unknown_arch_is_reported_and_then_ignored(tmp_path) -> None:
    """DEFECT 1. `map_arch`'s `exit 1` runs two command substitutions deep, and bash does not inherit errexit into `$( )`, so the refusal is printed and discarded. On `--platform linux` the value is never used and the run completes with exit 0 and a fully valid artifact set."""
    root = fixture(tmp_path)
    old_t, new_t = run_both(root, args=("--platform", "linux", "--arch", "bogus"))
    assert old_t[0].returncode == 0, "the defect is that this is a PASS"
    assert "\u2717 Unknown arch: bogus\n" in old_t[0].stderr
    assert "\u2713 CLI assets prepared successfully\n" in old_t[0].stderr
    assert "packages/cli/dist/assets/renet-metadata.json" in old_t[2]
    _agree(old_t, new_t, "bogus-arch-linux")


def test_defect_an_unknown_arch_on_mac_dies_with_the_wrong_diagnostic(tmp_path) -> None:
    """The other half of DEFECT 1: on `--platform mac` the empty `renet_arch` becomes the asset name `renet-darwin-`, which does not exist, so the run fails at `:128` complaining about a MISSING BINARY rather than about the argument it already rejected two lines earlier."""
    root = fixture(tmp_path)
    old_t, new_t = run_both(root, args=("--platform", "mac", "--arch", "bogus"))
    assert old_t[0].returncode == 1
    assert "\u2717 Unknown arch: bogus\n" in old_t[0].stderr
    assert old_t[0].stderr.rstrip().endswith("private/bin/renet-darwin-")
    _agree(old_t, new_t, "bogus-arch-mac")


def test_defect_the_platform_is_never_validated(tmp_path) -> None:
    """DEFECT 2. The usage says `linux|mac|win`; the code tests only for `mac` and `win`, so anything else silently means "linux"."""
    root = fixture(tmp_path)
    banana_t, banana_new_t = run_both(root, args=("--platform", "banana", "--arch", "x64"))
    assert banana_t[0].returncode == 0, "the defect is that this is a PASS"
    assert "Preparing CLI embedded assets for banana-x64..." in banana_t[0].stderr
    _agree(banana_t, banana_new_t, "banana-platform")

    linux_t, _ = run_both(root, args=("--platform", "linux", "--arch", "x64"))
    assert banana_t[2] == linux_t[2], "identical output to --platform linux"


def test_defect_the_reported_asset_count_is_one_short(tmp_path) -> None:
    """DEFECT 3. `:211` uses `printf '%b'` with no trailing newline and counts
    with `wc -l`, so it reports SEPARATORS. `:213`, which feeds the same string
    to jq, uses `printf '%b\\n'` -- so the FILE is right and only the report is wrong. Both halves are asserted, on both platforms, because a fix to one without the other is the plausible half-repair."""
    root = fixture(tmp_path)
    for args, real_count in (
        (("--platform", "linux", "--arch", "x64"), 5),
        (("--platform", "mac", "--arch", "arm64"), 6),
    ):
        old_t, new_t = run_both(root, args=args)
        assert old_t[0].returncode == 0, old_t[0].stderr
        config = json.loads(old_t[2]["packages/cli/sea-config.generated.json"])
        assert len(config["assets"]) == real_count
        assert ("\u2713 Generated sea-config with %d assets\n" % (real_count - 1)) in old_t[
            0
        ].stderr
        _agree(old_t, new_t, "asset-count-%s" % args[1])


# --------------------------------------------------------------------------- The pure helpers, and the planted defect ---------------------------------------------------------------------------


def test_the_helpers_are_exercised_directly_in_both_directions() -> None:
    # Must NOT fire.
    assert port.map_arch("x64") == ("amd64", None)
    assert port.map_arch("arm64") == ("arm64", None)
    # Must fire, and must still hand back a usable (empty) value: that IS the defect, and a helper that raised would be a fix, not a port.
    assert port.map_arch("bogus") == ("", "Unknown arch: bogus")

    assert port.required_binaries("linux", "x64") == (["linux-amd64", "linux-arm64"], None)
    assert port.required_binaries("mac", "x64")[0][-1] == "darwin-amd64"
    assert port.required_binaries("win", "arm64")[0][-1] == "windows-arm64"
    assert port.required_binaries("banana", "x64") == (["linux-amd64", "linux-arm64"], None)

    assert port.binary_to_meta_key("linux-amd64") == "amd64"
    assert port.binary_to_meta_key("darwin-arm64") == "darwin-arm64"
    assert port.disk_name("windows-amd64") == "renet-windows-amd64.exe"
    assert port.disk_name("linux-amd64") == "renet-linux-amd64"

    assert port.asset_count([("a", "b")] * 5) == 4
    assert port.asset_count([]) == 0


def test_the_generated_json_matches_what_jq_would_have_written(tmp_path) -> None:
    """The port builds both JSON files in Python instead of shelling out to `jq -Rn`. That is only safe if the bytes agree, so this drives the REAL jq
    with the twin's own filter and compares."""
    root = fixture(tmp_path)
    pairs = [
        ("renet-metadata.json", "dist/assets/renet-metadata.json"),
        ("third-party-credits.json", "dist/assets/third-party-credits.json"),
        ("THIRD_PARTY_LICENSES", "dist/assets/THIRD_PARTY_LICENSES"),
        ("renet-linux-amd64", "dist/assets/renet-linux-amd64"),
    ]
    jq_filter = (
        '[inputs | select(length > 0) | split("\t") | {key: .[0], value: .[1]}] | '
        "from_entries as $assets |\n"
        "     {\n"
        "       main: $main,\n"
        "       output: $output,\n"
        "       disableExperimentalSEAWarning: true,\n"
        "       useSnapshot: false,\n"
        "       useCodeCache: false,\n"
        "       assets: $assets\n"
        "     }"
    )
    proc = subprocess.run(
        [
            "jq",
            "-Rn",
            "--arg",
            "main",
            "dist/cli-bundle.cjs",
            "--arg",
            "output",
            "dist/sea-prep.blob",
            jq_filter,
        ],
        input="".join("%s\t%s\n" % pair for pair in pairs),
        capture_output=True,
        text=True,
        check=True,
        cwd=str(root),
    )
    assert port.sea_config(pairs) == proc.stdout


def test_a_planted_defect_is_caught_only_by_the_artifacts(tmp_path) -> None:
    """The proof that this differential can fail. Dropping the `linux-` prefix strip from the metadata key changes the FILE and nothing else: the exit code, both streams and the call log are identical on both sides."""
    source = (ROOT / PORT_REL).read_text(encoding="utf-8")
    planted = source.replace(
        '    if name.startswith("linux-"):\n        return name[len("linux-") :]\n',
        '    if name.startswith("linux-"):\n        return name\n',
    )
    assert planted != source, "the plant did not apply; fix the control first"
    root = fixture(tmp_path, port_source=planted)
    old_t, new_t = run_both(root, args=("--platform", "linux", "--arch", "x64"))
    assert old_t[0].returncode == new_t[0].returncode == 0, new_t[0].stderr
    assert old_t[0].stderr == new_t[0].stderr, "the streams agree, which is the point"
    assert old_t[1] == new_t[1], "the call log agrees too"
    assert old_t[2] != new_t[2], "the artifacts MUST diverge, or this suite proves nothing"
    old_meta = json.loads(old_t[2]["packages/cli/dist/assets/renet-metadata.json"])
    new_meta = json.loads(new_t[2]["packages/cli/dist/assets/renet-metadata.json"])
    assert sorted(old_meta["binaries"]) == ["amd64", "arm64"]
    assert sorted(new_meta["binaries"]) == ["linux-amd64", "linux-arm64"]


def test_the_digest_of_a_file_whose_path_holds_a_backslash_carries_no_escape_mark(tmp_path):
    """GNU sha256sum prefixes its line with a backslash for such a name; the digest must not keep it."""
    odd = tmp_path / "back\\slash"
    odd.mkdir()
    target = odd / "renet-windows-amd64"
    target.write_bytes(b"asset bytes")
    raw = subprocess.run(
        ["sha256sum", str(target)], capture_output=True, text=True, check=True
    ).stdout
    assert raw.startswith("\\"), "control: the tool does mark this name, or the test proves nothing"
    digest, error = port.file_sha256(target)
    assert error is None
    assert digest == hashlib.sha256(b"asset bytes").hexdigest()


# --release (PLAN-release-credits-compliance C1). Not differential: the retired twin has no such flag.
_COMPLETE_NOTICE = "header\nNode.js v24.1.0\nMIT licence text\n"


def _release_run(
    root: pathlib.Path,
    notice: str | None,
    *flags: str,
    cli_version: str | None = None,
):
    """Runs the port; the fake `npx` writes `notice`, or fails when it is None. `cli_version` sets (or, as None, unsets) the CLI_VERSION the parent build exports."""
    env: dict[str, str | None] = {
        "FAKE_NPX_CONTENT": notice or "",
        "FAKE_NPX_RC": "0" if notice is not None else "1",
        "CLI_VERSION": cli_version,
    }
    _reset(root)
    proc, _calls = _run(
        root, "new", args=("--platform", "linux", "--arch", "x64", *flags), env_overrides=env
    )
    return proc


def test_release_refuses_a_placeholder_notice_and_dev_accepts_it(tmp_path) -> None:
    root = fixture(tmp_path)
    placeholder = "Renet Go module dependencies: NOT GENERATED IN THIS BUILD.\nNode.js v24.1.0\n"
    refused = _release_run(root, placeholder, "--release")
    assert refused.returncode == 1, refused.stderr
    assert "NOT GENERATED" in refused.stderr
    accepted = _release_run(root, placeholder)
    assert accepted.returncode == 0, accepted.stderr


def test_release_refuses_a_missing_licence_text_and_a_missing_node_section(tmp_path) -> None:
    root = fixture(tmp_path)
    url_only = _release_run(root, _COMPLETE_NOTICE + "Full license text: https://x\n", "--release")
    assert url_only.returncode == 1
    assert "Full license text:" in url_only.stderr
    no_node = _release_run(root, "just a header\n", "--release")
    assert no_node.returncode == 1
    assert "Node.js LICENSE section" in no_node.stderr


def test_a_real_cli_version_alone_implies_release_and_the_placeholder_does_not(tmp_path) -> None:
    """No `--release` flag in any of these: `build_cli_executables` exports CLI_VERSION, and a version other than the dev placeholder makes the build publishable (review finding a00e0e43.1)."""
    root = fixture(tmp_path)
    placeholder = "Renet Go module dependencies: NOT GENERATED IN THIS BUILD.\nNode.js v24.1.0\n"
    implied = _release_run(root, placeholder, cli_version="1.2.3")
    assert implied.returncode == 1, implied.stderr
    assert "NOT GENERATED" in implied.stderr
    for version in (None, "", "0.0.0-dev"):
        dev = _release_run(root, placeholder, cli_version=version)
        assert dev.returncode == 0, (version, dev.stderr)
    complete = _release_run(root, _COMPLETE_NOTICE, cli_version="1.2.3")
    assert complete.returncode == 0, complete.stderr


def test_release_refuses_a_failed_generator_and_accepts_a_complete_notice(tmp_path) -> None:
    root = fixture(tmp_path)
    failed = _release_run(root, None, "--release")
    assert failed.returncode == 1
    assert "ships no placeholder" in failed.stderr
    ok = _release_run(root, _COMPLETE_NOTICE, "--release")
    assert ok.returncode == 0, ok.stderr


def _generate_fixture(
    tmp_path: pathlib.Path,
    *,
    inputs: list[str],
    packages: dict[str, str] | None = None,
    csv: str | None = None,
    texts: tuple[str, ...] = (),
) -> tuple[str, str]:
    """Runs the real generator against a fixture repo: `inputs` are the metafile's inputs, `packages` maps a package dir (relative to packages/cli) to its package.json text, `csv` is private/bin/renet-go-licenses.csv, `texts` the SPDX ids with a committed text."""
    repo = tmp_path / "gen-root"
    cli = repo / "packages" / "cli"
    (cli / "src" / "data" / "third-party-licenses").mkdir(parents=True)
    (cli / "dist").mkdir(parents=True)
    (cli / "src" / "data" / "third-party-credits.json").write_text(
        '{"gplWrittenOffer": "offer", "components": []}\n', encoding="utf-8"
    )
    for spdx in texts:
        (cli / "src" / "data" / "third-party-licenses" / f"{spdx}.txt").write_text(
            f"TEXT OF {spdx}\n", encoding="utf-8"
        )
    meta: dict[str, dict[str, dict[str, object]]] = {"inputs": {path: {} for path in inputs}}
    (cli / "dist" / "cli-bundle.meta.json").write_text(json.dumps(meta), encoding="utf-8")
    for rel, body in (packages or {}).items():
        (cli / rel).mkdir(parents=True)
        (cli / rel / "package.json").write_text(body, encoding="utf-8")
    if csv is not None:
        (repo / "private" / "bin").mkdir(parents=True)
        (repo / "private" / "bin" / "renet-go-licenses.csv").write_text(csv, encoding="utf-8")
    out = tmp_path / "NOTICE"
    proc = subprocess.run(
        [
            str(ROOT / "node_modules/.bin/tsx"),
            str(ROOT / port.GENERATOR_REL),
            "--repo-root",
            str(repo),
            "--output",
            str(out),
        ],
        capture_output=True,
        text=True,
        check=False,
        timeout=300,
        cwd=ROOT,
    )
    assert proc.returncode == 0, proc.stderr
    return out.read_text(encoding="utf-8"), proc.stderr


def _generate_notice(tmp_path: pathlib.Path, *, readable_pkg: bool) -> tuple[str, str]:
    """The fixture whose metafile names `node_modules/ghost-pkg`, readable or with no package.json."""
    packages = (
        {"node_modules/ghost-pkg": '{"name": "ghost-pkg", "version": "1.0.0", "license": "MIT"}'}
        if readable_pkg
        else None
    )
    return _generate_fixture(
        tmp_path, inputs=["node_modules/ghost-pkg/index.js"], packages=packages, texts=("MIT",)
    )


def test_an_unreadable_bundled_package_json_is_marked_and_refused_by_release(tmp_path) -> None:
    text, stderr = _generate_notice(tmp_path, readable_pkg=False)
    assert "ghost-pkg  [UNRESOLVED PACKAGE" in text
    assert "WARNING" in stderr  # a dev build still completes, with a warning
    assert "contains 'UNRESOLVED PACKAGE'" in port.release_problems(text)


def test_a_readable_bundled_package_json_is_listed_and_not_refused(tmp_path) -> None:
    text, _stderr = _generate_notice(tmp_path, readable_pkg=True)
    assert "ghost-pkg@1.0.0  [MIT]" in text
    assert "UNRESOLVED PACKAGE" not in text
    assert "contains 'UNRESOLVED PACKAGE'" not in port.release_problems(text)


def test_a_malformed_bundled_package_json_is_marked_as_malformed(tmp_path) -> None:
    text, stderr = _generate_fixture(
        tmp_path,
        inputs=["node_modules/bad-pkg/index.js"],
        packages={"node_modules/bad-pkg": '{"name": "bad-pkg", '},
    )
    assert "bad-pkg  [UNRESOLVED PACKAGE: package.json unreadable or malformed]" in text
    assert "unreadable or malformed" in stderr
    assert "contains 'UNRESOLVED PACKAGE'" in port.release_problems(text)


def test_scoped_and_nested_bundled_packages_resolve_to_their_own_directory(tmp_path) -> None:
    text, _stderr = _generate_fixture(
        tmp_path,
        inputs=[
            "node_modules/@scope/pkg/lib/a.js",
            "node_modules/outer/node_modules/inner/b.js",
            "node_modules/@scope/",
            "src/not-a-package.js",
        ],
        packages={
            "node_modules/@scope/pkg": '{"name": "@scope/pkg", "version": "2.0.0", "license": "MIT"}',
            "node_modules/outer/node_modules/inner": '{"name": "inner", "version": "3.0.0", "license": "MIT"}',
        },
        texts=("MIT",),
    )
    assert "@scope/pkg@2.0.0  [MIT]" in text
    assert "inner@3.0.0  [MIT]" in text
    assert "outer@" not in text
    assert "UNRESOLVED PACKAGE" not in text


def test_an_npm_licence_with_no_committed_text_is_marked_missing(tmp_path) -> None:
    text, _stderr = _generate_fixture(
        tmp_path,
        inputs=["node_modules/only-npm/index.js"],
        packages={
            "node_modules/only-npm": '{"name": "only-npm", "version": "1.0.0", "license": "(MIT OR 0BSD)"}'
        },
        texts=("MIT",),
    )
    assert "TEXT OF MIT" in text
    assert "LICENSE TEXT MISSING for 0BSD" in text
    assert "LICENSE TEXT MISSING for MIT:" not in text
    assert "contains 'LICENSE TEXT MISSING'" in port.release_problems(text)


_GO_CSV = (
    "github.com/rediacc/renet/internal/x,https://example.test/renet,Proprietary\n"
    "github.com/a/b,https://example.test/b,GPL-2.0\n"
    "github.com/c/d,https://example.test/d,GPL-3.0\n"
    "github.com/e/f,https://example.test/f,UNKNOWN\n"
)


def test_the_go_csv_is_embedded_without_renet_rows_and_ids_resolve_or_fail_closed(tmp_path) -> None:
    text, stderr = _generate_fixture(
        tmp_path,
        inputs=["node_modules/x/index.js"],
        packages={"node_modules/x": '{"name": "x", "version": "1", "license": "MIT"}'},
        csv=_GO_CSV,
        texts=("MIT", "GPL-2.0-only"),
    )
    assert "github.com/a/b  [GPL-2.0]" in text
    assert "github.com/rediacc/renet/internal/x" not in text
    assert "dropped a github.com/rediacc/renet row" in stderr
    # the deprecated GPL-2.0 id resolves through its alias to the committed text
    assert "TEXT OF GPL-2.0-only" in text
    # no committed GPL-3.0 or UNKNOWN text: both stay literal and fail closed
    assert "LICENSE TEXT MISSING for GPL-3.0:" in text
    assert "LICENSE TEXT MISSING for UNKNOWN:" in text
    assert "GPL-3.0-only" not in text


def test_the_go_placeholder_without_csv_or_submodule_names_a_command_that_can_run(tmp_path) -> None:
    text, _stderr = _generate_fixture(
        tmp_path,
        inputs=["node_modules/x/index.js"],
        packages={"node_modules/x": '{"name": "x", "version": "1", "license": "MIT"}'},
        texts=("MIT",),
    )
    go = text.split("RENET GO DEPENDENCIES", 1)[1].split("CLI NPM DEPENDENCIES", 1)[0]
    assert "NOT GENERATED IN THIS BUILD" in go
    assert "check out the renet submodule" in go
    assert "renet-binaries CI artifact" in go


def test_every_spdx_alias_targets_a_committed_text() -> None:
    src = (ROOT / port.GENERATOR_REL).read_text(encoding="utf-8")
    block = re.search(r"SPDX_ALIASES: Record<string, string> = \{(.*?)\};", src, re.DOTALL)
    assert block is not None
    targets = re.findall(r":\s*'([^']+)'", block.group(1))
    assert targets
    texts = ROOT / "packages" / "cli" / "src" / "data" / "third-party-licenses"
    for target in targets:
        assert (texts / f"{target}.txt").is_file(), target


TEXTS_REL = "packages/cli/src/data/third-party-licenses"
CREDITS_REL = "packages/cli/src/data/third-party-credits.json"


def _credits_without_a_text(components: list[dict], texts: pathlib.Path) -> list[str]:
    """Each credited SPDX id with no committed text, `various` excepted as in the generator."""
    ids = {
        part
        for c in components
        if c.get("spdx") and c["spdx"] != "various"
        for part in re.split(r"[()\s]+|\b(?:OR|AND|WITH)\b", c["spdx"])
        if part
    }
    return sorted(i for i in ids if not (texts / f"{i}.txt").is_file())


def test_every_credited_licence_has_its_committed_text() -> None:
    """The rsync static libraries were credited without the LGPL and zlib texts, and all eight CLI release builds refused the notice (GitHub run 51546866952). The inventory is judged here, before a build."""
    components = json.loads((ROOT / CREDITS_REL).read_text(encoding="utf-8"))["components"]
    assert len(components) > 10
    assert _credits_without_a_text(components, ROOT / TEXTS_REL) == []


def test_a_credited_licence_without_a_text_is_named(tmp_path) -> None:
    (tmp_path / "MIT.txt").write_text("text", encoding="utf-8")
    components = [{"spdx": "MIT"}, {"spdx": "(MIT OR Zlib)"}, {"spdx": "various"}]
    assert _credits_without_a_text(components, tmp_path) == ["Zlib"]


def _generator_argv(monkeypatch, tmp_path, windows: bool) -> list[str]:
    """The argv `main` starts the notice generator with, on a host where `npx` is only `npx.cmd`."""
    root = fixture(tmp_path)
    monkeypatch.setattr(port, "console_root", lambda: root)
    real = port.common.launchable
    monkeypatch.setattr(
        port.common, "launchable", lambda argv: real(argv, os_name="nt" if windows else "posix")
    )
    which = shutil.which
    monkeypatch.setattr(
        port.common.shutil,
        "which",
        lambda name, **kw: r"C:\node\npx.cmd" if name == "npx" else which(name, **kw),
    )
    started: list[list[str]] = []
    run = subprocess.run

    def spy(argv, *args, **kw):
        if "tsx" in argv:
            started.append(list(argv))
            return subprocess.CompletedProcess(argv, 0)
        return run(argv, *args, **kw)

    monkeypatch.setattr(port.subprocess, "run", spy)
    port.main(["--platform", "linux", "--arch", "x64"])
    assert len(started) == 1
    return started[0]


def test_the_generator_starts_through_npx_cmd_on_windows(monkeypatch, tmp_path) -> None:
    """CreateProcess finds `npx.exe` only, so a bare `npx` was status 127 on both Windows builds."""
    argv = _generator_argv(monkeypatch, tmp_path, windows=True)
    assert argv[0] == r"C:\node\npx.cmd"
    assert argv[1:3] == ["--no-install", "tsx"]


def test_the_generator_argv_is_unchanged_off_windows(monkeypatch, tmp_path) -> None:
    assert _generator_argv(monkeypatch, tmp_path, windows=False)[0] == "npx"

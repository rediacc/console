r"""`rediacc_ci.quality.account_portal` against the shell it replaces.

WHY A DIFFERENTIAL AND NOT A TABLE OF EXPECTED STRINGS. This gate reaches every one of its verdicts from an external tool's EXIT STATUS, so the only thing a port can get wrong is which command it runs, where it runs it, in what order, and what it does with each status. All four of those are properties of a process, not of a string, and a table of expected strings would be a table
of what the PORT does, asserted against itself.

The committed ledger the ledger (deleted in commit:936280cd35) compares the WHOLE gate over five distinct trees, with `npx` and `npm` stubbed so every phase is deterministic. What it cannot show is the ARGV -- both sides would agree perfectly while both ran `tsc` without `--noEmit`, which would emit JavaScript into the tree and still exit 0. This file records the argv
vectors and the working directories a run actually produces.

THE STUBS BELOW ARE THE MODULE'S OWN (`account_portal.write_stubs`), not a second copy, so a change to them cannot make the test and the selftest disagree about what "running the gate" means.
"""

import os
import pathlib
import shutil
import subprocess

import pytest

from rediacc_ci.quality import account_portal as ap
from rediacc_ci.tests import differential as diff

# A stub pair that RECORDS every invocation instead of just exiting. The gate is a sequence of process launches, so the sequence is the artifact worth capturing: one line per launch, holding the working directory and the whole argv.
_RECORDING_STUB = """#!/usr/bin/env bash
{ printf '%s' "$(basename "$0")"; printf ' %s' "$@"; printf '\\t%s\\n' "$PWD"; } >> "$TRACE"
[ "$1" = "--no-install" ] && shift
case "$1 $2 $3 $4" in
    "tsc --noEmit -p tsconfig.test.json") exit "${STUB_TESTS_RC:-0}" ;;
esac
case "$1 $2 $3" in
    "tsc --noEmit -p") exit "${STUB_E2E_RC:-0}" ;;
esac
case "$1 $2" in
    "tsc --noEmit")
        if [ "$(basename "$PWD")" = web ]; then exit "${STUB_FE_RC:-0}"; fi
        exit "${STUB_BE_RC:-0}" ;;
    "biome check") exit "${STUB_LINT_RC:-0}" ;;
    "vite build") exit "${STUB_BUILD_RC:-0}" ;;
esac
if [ "$1" = "ci" ]; then exit "${STUB_CI_RC:-0}"; fi
if [ "$1" = "run" ]; then exit "${STUB_ONB_RC:-0}"; fi
exit 0
"""


def _trace(tmp_path: pathlib.Path, **codes: str) -> tuple[int, list[tuple[str, str]]]:
    """Run the gate against a fixture tree and return (exit, [(argv, cwd)]).

    The tree is rebuilt for every call, so no test can depend on a previous one's artifacts -- which matters here more than usual, because phase 1 WRITES to the tree and phase 7 reads what phase 6 wrote.
    """
    root = tmp_path / "tree"
    bindir = tmp_path / "bin"
    trace = tmp_path / "trace.tsv"
    if root.exists():
        shutil.rmtree(root)
    root.mkdir(parents=True)
    ap.seed_tree(
        root,
        node_modules=codes.pop("_node_modules", "1") == "1",
        output=codes.pop("_output", "1") == "1",
    )
    bindir.mkdir(parents=True, exist_ok=True)
    for name in ("npx", "npm"):
        target = bindir / name
        target.write_text(_RECORDING_STUB, encoding="utf-8")
        target.chmod(0o755)
    trace.write_text("", encoding="utf-8")

    saved = {k: os.environ.get(k) for k in (ap.paths.ROOT_ENV, "PATH", "TRACE", *codes)}
    os.environ[ap.paths.ROOT_ENV] = str(root)
    os.environ["PATH"] = "%s:%s" % (bindir, saved["PATH"] or "")
    os.environ["TRACE"] = str(trace)
    for key, value in codes.items():
        os.environ[key] = value
    try:
        rc = ap.main([])
    finally:
        for key, value in saved.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value

    rows: list[tuple[str, str]] = []
    for line in trace.read_text(encoding="utf-8").split("\n"):
        if line.strip() == "":
            continue
        argv, _tab, cwd = line.partition("\t")
        rows.append((argv, cwd))
    return rc, rows


def test_the_healthy_run_launches_exactly_seven_commands(tmp_path: pathlib.Path) -> None:
    """The ARGV and the CWD of every launch, in order.

    THIS IS THE ASSERTION THE LEDGER CANNOT MAKE. Both implementations would agree perfectly while both ran `tsc` with no `--noEmit`, which EMITS JavaScript into the tree and exits 0 -- a gate that silently became a build step. The exact vectors are therefore written down here, once.

    Seven and not eight: `npm ci` is skipped because `node_modules` is present, which is the ordinary case on any machine that has run this before.
    """
    rc, rows = _trace(tmp_path)
    assert rc == 0
    root = str((tmp_path / "tree").resolve())
    assert [argv for argv, _ in rows] == [
        "npx --no-install tsc --noEmit",
        "npx --no-install tsc --noEmit",
        "npx --no-install tsc --noEmit -p e2e/tsconfig.json",
        "npx --no-install tsc --noEmit -p tsconfig.test.json --pretty false",
        "npx --no-install biome check private/account/web/src/",
        "npm run build:account-onboarding",
        "npx --no-install vite build",
    ]
    assert [cwd for _, cwd in rows] == [
        root + "/private/account/web",  # phase 2, the frontend
        root + "/private/account",  # phase 3, the backend
        root + "/private/account",  # phase 3b, the e2e project
        root + "/private/account",  # phase 3c, the imports of the tests
        root,  # phase 4, biome, from the repo root
        root,  # phase 5, the onboarding generator
        root + "/private/account/web",  # phase 6, the vite build
    ]


def test_an_absent_node_modules_adds_the_install_first(tmp_path: pathlib.Path) -> None:
    """Phase 1, the only phase that MUTATES the tree.

    Its MIRROR is the test above, where `node_modules` exists and the install is not run at all. Both directions, because a gate that always installed would be slow and a gate that never installed would fail on a fresh checkout.
    """
    rc, rows = _trace(tmp_path, _node_modules="0")
    assert rc == 0
    assert rows[0][0] == "npm ci --ignore-scripts"
    assert rows[0][1] == str((tmp_path / "tree").resolve()) + "/private/account/web"
    assert len(rows) == 8


# Each row is (the environment variable that fails a phase, how many commands should have run before the gate gave up). The count is the interesting half: it is what proves the gate STOPS rather than carrying on into a build whose inputs did not typecheck.
STOP_CASES = [
    ("STUB_FE_RC", 1),  # phase 2 fails: nothing after it runs
    ("STUB_BE_RC", 2),  # phase 3
    ("STUB_E2E_RC", 3),  # phase 3b
    ("STUB_TESTS_RC", 4),  # phase 3c
    ("STUB_ONB_RC", 6),  # phase 5, after the non-blocking lint
    ("STUB_BUILD_RC", 7),  # phase 6
]


@pytest.mark.parametrize(("variable", "launched"), STOP_CASES)
def test_a_failing_phase_stops_the_run(
    tmp_path: pathlib.Path, variable: str, launched: int
) -> None:
    rc, rows = _trace(tmp_path, **{variable: "1"})
    assert rc == 1
    assert len(rows) == launched


def test_the_lint_phase_is_the_one_that_does_not_stop(tmp_path: pathlib.Path) -> None:
    """Phase 4 warns and carries on. Its MIRROR is every row of STOP_CASES.

    Asserted by COUNTING the launches after it, not by reading the exit code: an exit code of 0 would also be produced by a gate that ran phase 4 last.
    """
    rc, rows = _trace(tmp_path, STUB_LINT_RC="1")
    assert rc == 0
    assert len(rows) == 7
    assert rows[-1][0] == "npx --no-install vite build"


def test_phase_seven_refuses_a_build_that_produced_nothing(tmp_path: pathlib.Path) -> None:
    """The anti-vacuity check, and the exact limit of it.

    `vite build` exits 0 and writes nothing: the gate must still refuse. And the limit, asserted so it is on the record -- the test is EXISTENCE, so a zero-byte file, or a stale one from a previous run, satisfies it.
    """
    rc, rows = _trace(tmp_path, _output="0")
    assert rc == 1
    assert len(rows) == 7  # every tool ran and every tool was happy

    empty = tmp_path / "tree" / ap.OUTPUT_REL
    empty.parent.mkdir(parents=True, exist_ok=True)
    empty.write_text("", encoding="utf-8")
    assert empty.is_file()
    assert empty.stat().st_size == 0


# --------------------------------------------------------------------------- Phase 3c against the real compiler ---------------------------------------------------------------------------

_TSC = pathlib.Path(diff.repo()) / "node_modules" / ".bin" / "tsc"

# One file per way of losing an import, and what the gate has to say of it. `other.ts` has an error of another kind, and `good.ts` has every one of these forms with a name that exists.
_IMPORTS = {
    "name.ts": ("import { gone } from '../src/code.js';\nexport const a = gone;\n", True),
    "module.ts": ("import { here } from '../src/no-such.js';\nexport const a = here;\n", True),
    "kind.ts": ("import type { Inner } from '../src/code.js';\nexport type A = Inner;\n", True),
    "awaited.ts": (
        "const code = await import('../src/code.js');\nexport const a = code.gone;\n",
        True,
    ),
    "taken.ts": ("export const { gone } = await import('../src/code.js');\n", True),
    "all.ts": ("import * as code from '../src/code.js';\nexport const a = code.gone;\n", True),
    "asked.ts": ("export type A = typeof import('../src/no-such.js');\n", True),
    "other.ts": (
        "import { here } from '../src/code.js';\nexport const a: string = here;\n",
        False,
    ),
    "good.ts": (
        "import { here } from '../src/code.js';\nimport * as code from '../src/code.js';\nexport const { here: b } = await import('../src/code.js');\nexport const a = here + code.here;\n",
        False,
    ),
}


def _real_tsc(tmp_path: pathlib.Path, names: list[str]) -> tuple[int, str]:
    assert _TSC.exists(), "%s is missing, so phase 3c has no control: run npm ci in the repo" % _TSC
    account = tmp_path / "account"
    (account / "src").mkdir(parents=True)
    (account / "tests").mkdir()
    (account / "src" / "code.ts").write_text(
        "interface Inner {\n  n: number;\n}\nexport const here = 1;\nexport const inner: Inner = { n: 1 };\n",
        encoding="utf-8",
    )
    (account / "tsconfig.test.json").write_text(
        '{"compilerOptions": {"module": "nodenext", "target": "es2023", "strict": true, "types": []}, "include": ["tests/*.ts"]}',
        encoding="utf-8",
    )
    (account / "package.json").write_text('{"type": "module"}', encoding="utf-8")
    for name in names:
        (account / "tests" / name).write_text(_IMPORTS[name][0], encoding="utf-8")
    done = subprocess.run(
        [str(_TSC), *ap.TSC_TESTS[3:]], cwd=account, capture_output=True, text=True, check=False
    )
    return done.returncode, done.stdout


def test_the_real_compiler_names_each_lost_import(tmp_path: pathlib.Path) -> None:
    """The control of phase 3c: the texts it looks for are the compiler's, so the compiler of the repo writes them here."""
    code, out = _real_tsc(tmp_path, list(_IMPORTS))
    lost, unjudged = ap.lost_imports(out)
    assert (code, unjudged) == (2, ""), out
    named = {line.partition("(")[0] for line in lost}
    assert named == {"tests/" + name for name, (_, is_lost) in _IMPORTS.items() if is_lost}, out
    assert "tests/other.ts" in out  # it has an error, and it is not judged


def test_the_real_compiler_without_a_file_is_no_verdict(tmp_path: pathlib.Path) -> None:
    code, out = _real_tsc(tmp_path, [])
    assert code != 0
    assert "configuration" in ap.lost_imports(out)[1], out


# Errors that keep tsc from the imports, and errors of the same kind of number that do not.
_SYNTAX = {
    "expression.ts": "export const a = ;\n",
    "zero.ts": "export const a = 08;\n",
    "assignment.ts": "let a = {}; {a} = 1;\n",
}
_NO_SYNTAX = {
    "modifier.ts": "export class A {\n  public public x = 1;\n}\n",
    "outside.ts": "export const a = 1;\nbreak;\n",
}


@pytest.mark.parametrize("name", [*_SYNTAX, *_NO_SYNTAX])
def test_the_real_compiler_and_a_number_that_says_nothing(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, name: str
) -> None:
    """A syntax error anywhere hides a lost import, and the gate says that it did not judge. The others hide none."""
    text = _SYNTAX.get(name) or _NO_SYNTAX[name]
    monkeypatch.setitem(_IMPORTS, name, (text, False))
    code, out = _real_tsc(tmp_path, ["name.ts", name])
    lost, unjudged = ap.lost_imports(out)
    assert code == 2, out
    assert "tests/%s(" % name in out
    assert (len(lost), unjudged == "") == ((0, False) if name in _SYNTAX else (1, True)), out


OTHER = "tests/a.test.ts(1,7): error TS2322: Type 'string' is not assignable to type 'number'.\n"


@pytest.mark.parametrize(
    ("status", "out", "said"),
    [
        (0, "", ""),
        (2, OTHER, ""),
        (1, OTHER, ""),
        (-9, OTHER, "SIGKILL"),
        (-6, "", "SIGABRT"),
        (-250, OTHER, "signal 250"),
        (137, OTHER, "137"),
        (127, "", "127"),
        (2, "", "no error"),
        (0, OTHER, "an error"),
    ],
)
def test_an_end_that_is_no_verdict_says_what_happened(status: int, out: str, said: str) -> None:
    answer = ap.no_verdict(status, out)
    assert said in answer
    assert (answer == "") == (said == "")


def test_a_tsc_that_is_killed_after_some_output_reds_the_gate(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, capfd: pytest.CaptureFixture[str]
) -> None:
    ap.write_stubs(tmp_path / "bin")
    monkeypatch.setenv("PATH", "%s:%s" % (tmp_path / "bin", os.environ["PATH"]))
    monkeypatch.setenv("STUB_TESTS_OUT", OTHER)
    assert ap.check_test_imports(tmp_path) == 1
    monkeypatch.setenv("STUB_TESTS_RC", "2")
    assert ap.check_test_imports(tmp_path) == 0
    monkeypatch.setenv("STUB_TESTS_KILL", "1")
    capfd.readouterr()
    assert ap.check_test_imports(tmp_path) == 1
    said = capfd.readouterr()
    assert "ended by SIGKILL" in said.out + said.err


# --------------------------------------------------------------------------- The exit-status conventions, against bash ---------------------------------------------------------------------------


def test_missing_binary_and_missing_cwd_get_bash_s_own_codes(tmp_path: pathlib.Path) -> None:
    """127 for `command not found`, 1 for a failed `cd`, measured against bash.

    Python raises the SAME exception type for both, distinguished only by the exception's `filename`, so this is the seam where a port most easily collapses two different failures into one code. Bash is the authority and is asked directly.
    """
    code, out, err = diff.bash_streams("definitely_not_a_binary_xyz; echo $?", cwd=str(tmp_path))
    assert code == 0, err
    assert out.strip().split("\n")[-1] == "127"
    assert ap.run(["definitely_not_a_binary_xyz"], tmp_path) == 127

    code, out, err = diff.bash_streams(
        'cd "%s"; echo $?' % (tmp_path / "nope" / "deeper"), cwd=str(tmp_path)
    )
    assert code == 0, err
    assert out.strip().split("\n")[-1] == "1"
    assert ap.run(["true"], tmp_path / "nope" / "deeper") == 1

    # A cwd that exists but is a FILE. Bash says 1 as well, through a different errno, and the port must not report it as a missing binary.
    afile = tmp_path / "afile"
    afile.write_text("x", encoding="utf-8")
    code, out, err = diff.bash_streams('cd "%s"; echo $?' % afile, cwd=str(tmp_path))
    assert code == 0, err
    assert out.strip().split("\n")[-1] == "1"
    assert ap.run(["true"], afile) == 1


def test_a_nonzero_status_from_any_tool_is_a_failure_not_just_one(
    tmp_path: pathlib.Path,
) -> None:
    """`if ! npx tsc ...` tests the STATUS, so 127 fails the phase too.

    Which means a missing `npx` is reported as "Frontend typecheck failed!" by both implementations. That is the twin's behaviour and it is worth an assertion rather than a comment, because it is the shape in which "the toolchain is not installed" reaches a reader as "your types are broken".
    """
    rc, rows = _trace(tmp_path, STUB_FE_RC="127")
    assert rc == 1
    assert len(rows) == 1


def test_selftest_is_green() -> None:
    """The port's own plants and mirrors, driven from pytest.

    Not redundant with running `--selftest` from the shell: this is the call that fails the pytest suite when a control is deleted, which is the failure mode the flag on its own cannot catch (nobody runs it).
    """
    assert ap.selftest() == 0

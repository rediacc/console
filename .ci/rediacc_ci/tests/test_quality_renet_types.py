"""`rediacc_ci.quality.renet_types` against the shell it replaced.

WHY A SHELL ORACLE AND NOT A TABLE OF EXPECTED STRINGS. The whole verdict of this gate rests on one four-token shell function:

    diff -q <(grep -v '_VERSION = ' "$1") <(grep -v '_VERSION = ' "$2") >/dev/null 2>&1

and every interesting property of it is an accident of how those tools compose. `grep -v` on a MISSING file writes to the script's stderr even though the diff is redirected, and returns nothing, so the comparison says "differ" and the file lands on the stale list. `diff` ignores a missing trailing newline in the sense that matters here only because the greps have already re-emitted
the content.
The marker `_VERSION = ` is a SUBSTRING with a mandatory space on each side of
the equals sign, not an anchor, so `A_VERSION=1` is compared and
`  const X_VERSION = 1` is not. None of that is inferable; it is measured below.

They are NOT the whole gate: the whole gate was compared over five distinct trees by the committed shadow ledger the ledger (deleted in commit:936280cd35), against a minimal Go stand-in for `renet functions generate-types`. That ledger licensed the port at K=5 and the bash twin `.ci/scripts/quality/check-renet-types.sh` was retired in W7 P5; the cases here cover the
seams the ledger could not isolate and still run against the real shell.
"""

import pathlib
import tempfile

import pytest

from rediacc_ci import paths
from rediacc_ci.quality import renet_types as rt
from rediacc_ci.tests import differential as diff

# The shell helper the port replaced, carried verbatim with its two arguments substituted. The bash twin was retired in W7 P5; this snippet is the oracle now, and it is run for real below rather than reasoned about.
_COMPARE = (
    """compare() { diff -q <(grep -v '_VERSION = ' "$1") <(grep -v '_VERSION = ' "$2") """
    """>/dev/null 2>&1; }; compare "$1" "$2" && echo same || echo differ"""
)

# Every shape the comparison has to survive, as (left, right, why). `None` means the file is not created at all.
COMPARE_CASES = [
    ("x\ny\n", "x\ny\n", "identical"),
    ("x\ny\n", "x\nz\n", "a changed line"),
    ("x\n", "x\ny\n", "an added line"),
    ("x\ny\n", "x\n", "a removed line"),
    ('A_VERSION = "v1";\nx\n', 'A_VERSION = "v2";\nx\n', "the version line is excluded"),
    ('A_VERSION = "v1";\nx\n', 'A_VERSION = "v2";\nz\n', "a real change beside a version line"),
    ("  const X_VERSION = 1;\ny\n", "  const X_VERSION = 2;\ny\n", "the marker is a SUBSTRING"),
    ("const A_VERSION=1;\n", "const A_VERSION=2;\n", "no spaces means NOT excluded"),
    ("x\ny\n", "x\ny", "a missing trailing newline"),
    ("", "", "two empty files"),
    ("", "x\n", "empty against non-empty"),
    (None, "x\n", "the LEFT file does not exist"),
    ("x\n", None, "the RIGHT file does not exist"),
    (None, None, "NEITHER file exists"),
]


@pytest.mark.parametrize(("left", "right", "why"), COMPARE_CASES)
def test_compare_matches_the_shell_helper(
    tmp_path: pathlib.Path, left: str | None, right: str | None, why: str
) -> None:
    """The verdict, run for real on both sides."""
    a, b = tmp_path / "a.ts", tmp_path / "b.ts"
    if left is not None:
        a.write_text(left, encoding="utf-8")
    if right is not None:
        b.write_text(right, encoding="utf-8")
    # `bash_streams` takes no positional arguments, so `set --` supplies the helper's `$1` and `$2` inside the script rather than beside it.
    code, out, _err = diff.bash_streams(
        "set -- a.ts b.ts\n%s" % _COMPARE, cwd=str(tmp_path), timeout=30
    )
    assert code == 0
    assert rt.compare_ignoring_version(a, b) is (out.strip() == "same"), why


def test_the_compare_table_exercises_both_directions() -> None:
    verdicts = set()
    with tempfile.TemporaryDirectory() as tmp:
        root = pathlib.Path(tmp)
        for left, right, _why in COMPARE_CASES:
            a, b = root / "a.ts", root / "b.ts"
            for path, content in ((a, left), (b, right)):
                if content is None:
                    path.unlink(missing_ok=True)
                else:
                    path.write_text(content, encoding="utf-8")
            verdicts.add(rt.compare_ignoring_version(a, b))
    assert verdicts == {True, False}, "the table must contain both verdicts"


def test_the_missing_file_error_matches_greps_wording(tmp_path: pathlib.Path) -> None:
    """The leak, byte for byte, because it is the port's job to leak the same.

    `2>/dev/null` on the enclosing `diff` does NOT cover a process substitution, which is easy to assume and wrong. Measured here rather than reasoned.
    """
    missing = tmp_path / "gone.ts"
    (tmp_path / "b.ts").write_text("x\n", encoding="utf-8")
    _code, _out, err = diff.bash_streams(
        "set -- gone.ts b.ts\n%s" % _COMPARE, cwd=str(tmp_path), timeout=30
    )
    assert err.strip() == "grep: gone.ts: No such file or directory"

    _lines, port_err = rt.strip_version_lines(missing)
    assert port_err == "grep: %s: No such file or directory" % missing


def frozen(script: str, *, env: dict[str, str], marker: pathlib.Path):
    """What the bash `common.sh` answered (`goldens/twins/lib.common.jsonl`, frozen before the `.sh` was deleted)."""
    return diff.twin_streams(".ci/scripts/lib/common.sh", script, env=env, work=(marker.parent,))


def test_require_submodule_skips_locally_and_fails_under_ci(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """All three rungs, against the frozen answers of the bash function sourced from common.sh.

    The CI rung is the one that must not be lost: common.sh's own comment says a gate that silently skips is worse than no gate at all, and names the three scanners that would report success while checking nothing.
    """
    marker = tmp_path / "go.mod"

    script = """
        source .ci/scripts/lib/common.sh
        require_submodule "%s" "Renet submodule" || echo SKIPPED
        echo "rc=$?"
    """

    # Present: the function returns 0 and prints nothing.
    marker.write_text("module x\n", encoding="utf-8")
    code, out, err = frozen(script % marker, env=diff.env_for(CI=None), marker=marker)
    assert code == 0
    assert "SKIPPED" not in out
    assert err.strip() == ""
    monkeypatch.delenv("CI", raising=False)
    assert rt._require_submodule(marker, "Renet submodule") is True

    # Absent, locally: warn and return 1, which the caller turns into a skip.
    marker.unlink()
    code, out, err = frozen(script % marker, env=diff.env_for(CI=None), marker=marker)
    assert code == 0
    assert "SKIPPED" in out
    assert "Renet submodule not available, skipping" in err
    assert rt._require_submodule(marker, "Renet submodule") is False

    # Absent, under CI: a HARD failure, exit 1, three lines naming the fix.
    code, out, err = frozen(script % marker, env=diff.env_for(CI="true"), marker=marker)
    assert code == 1
    assert "required in CI but missing" in err
    assert "A gate skipped here would report success while checking nothing." in err
    assert "git submodule update --init" in err
    monkeypatch.setenv("CI", "true")
    with pytest.raises(SystemExit) as excinfo:
        rt._require_submodule(marker, "Renet submodule")
    assert excinfo.value.code == 1


def test_the_compared_file_list_is_the_gate() -> None:
    """Six entries, and license-tiers is one of them.

    The list is asserted rather than trusted because the twin's own comment records what its absence cost: license-tiers.generated.ts was generated into TEMP_DIR and silently ignored until it was added, which would have let it go stale forever while the gate reported "up-to-date".
    """
    assert len(rt.FILES) == 6
    assert "license-tiers.generated.ts" in rt.FILES
    assert len(set(rt.FILES)) == 6, "a duplicated entry would be compared twice"


def test_selftest_passes() -> None:
    assert rt.selftest() == 0


REGISTRY = "export const RENET_BRIDGE_FUNCTIONS = [\n  'repository_up',\n  'setup',\n] as const;\n"

SENT_CASES = [
    ("run({ functionName: 'a_one', params: {} })", ["a_one"], "a literal"),
    ("run({ functionName: up ? 'a_one' : 'a_two' })", ["a_one", "a_two"], "a choice of two"),
    (
        "run({ functionName: verb === 'on' ? 'a_one' : 'a_two' })",
        ["a_one", "a_two"],
        "the word of a question is no name",
    ),
    ("const HOLD = 'a_one';\nrun({ functionName: HOLD })", ["a_one"], "a constant"),
    ("const plan = { fn: 'a_one' };", ["a_one"], "a plan of a job"),
    (
        "function ask(m: string, functionName: string) {}\nask('m1', 'a_one');",
        ["a_one"],
        "a function that takes the name",
    ),
    (
        "const ask = async (fn: string) => {};\nask('a_one');",
        ["a_one"],
        "an arrow function that takes it",
    ),
    ("function each(fn: () => void) {}\neach(() => say('a_one'));", [], "a callback called fn"),
    ("audit.recordOperation({ functionName: 'a_one' });", [], "a label of an audit record"),
    (
        "deps.audit?.({ functionName: 'a_one' });\nrun({ functionName: 'a_two' });",
        ["a_two"],
        "a label, and a call after it",
    ),
    ("// functionName: 'a_one'\n/* functionName: 'a_two' */", [], "a comment"),
]


@pytest.mark.parametrize(("source", "expected", "why"), SENT_CASES)
def test_the_names_that_rdc_sends_are_read_from_its_source(
    source: str, expected: list[str], why: str
) -> None:
    assert list(rt.sent_names({"a.ts": source})) == expected, why


def test_a_function_that_takes_the_name_is_followed_into_the_files_that_import_it() -> None:
    declared = "export function ask(functionName: string) {}"
    sources = {
        "ask.ts": declared,
        "uses.ts": "import { ask } from './ask.js';\nask('a_one');",
        "other.ts": "const ask = (question: string) => {};\nask('a_two');",
    }
    assert rt.sent_names(sources) == {"a_one": ["uses.ts"]}


def test_a_name_that_the_engine_lacks_is_red_and_named(capsys: pytest.CaptureFixture) -> None:
    sources = {"a.ts": "run({ functionName: 'repository_up' }); run({ functionName: 'setup' })"}
    assert rt.judge_sent(sources, REGISTRY) is True
    capsys.readouterr()
    sources["b.ts"] = "run({ functionName: 'repository_new' })"
    assert rt.judge_sent(sources, REGISTRY) is False
    assert "repository_new (b.ts)" in capsys.readouterr().err


def test_nothing_to_compare_is_red() -> None:
    sources = {"a.ts": "run({ functionName: 'repository_up' })"}
    assert rt.judge_sent(sources, "") is False
    assert rt.judge_sent({}, REGISTRY) is False


def test_the_source_of_rdc_is_read_without_its_tests() -> None:
    """The names of the repository itself, so that a move of the source or of the field is seen."""
    sources = rt.cli_sources(paths.repo_root())
    assert not [path for path in sources if "__tests__" in path or path.endswith(".test.ts")]
    assert {"repository_up", "repository_delete", "backup_push"} <= set(rt.sent_names(sources))


@pytest.mark.parametrize("ci", ["true", None])
def test_without_the_engine_the_gate_is_red(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, ci: str | None
) -> None:
    monkeypatch.setenv(paths.ROOT_ENV, str(tmp_path))
    if ci is None:
        monkeypatch.delenv("CI", raising=False)
        assert rt.main([]) == 1
    else:
        monkeypatch.setenv("CI", ci)
        with pytest.raises(SystemExit) as excinfo:
            rt.main([])
        assert excinfo.value.code == 1

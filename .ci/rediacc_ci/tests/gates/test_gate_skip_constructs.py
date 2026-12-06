"""check:ci-skip-constructs, driven through its real entry point.

Every plant goes into a GENERATED tree under tmp_path (`--root`), never into a tracked file: the generated tree is three real git repositories (console, private/renet, private/account) with enough test files to clear the gate's anti-vacuity floors, so the verdicts below come from the same scan, floors and baseline logic CI runs. One case reads the real tree and must be green.

The controls owed by the operator ruling of 2026-11-29 are the first four after the selftest: a new skip without ASKED is red, the same skip with ASKED is green, a `--write-baseline` that would grow the baseline is refused and leaves the file untouched, and the real tree is green.
"""

import json
import pathlib
import shutil
import subprocess
import sys

import pytest

from rediacc_ci import paths
from rediacc_ci.quality import skip_constructs as SC
from rediacc_ci.tests.gates import harness

ROOT = paths.repo_root()
ENV = {"PYTHONPATH": str(ROOT / ".ci")}
ASK = "ASKED:" + "2026-11-29T10:00Z"
SEED_JS = "packages/cli/tests/seed.test.ts"
SEED_JS_LINE = "test.skip(!hasCeph, 'Ceph not configured');"


def gate_argv(*args: str) -> list[str]:
    return [sys.executable, "-m", "rediacc_ci.quality.skip_constructs", *args]


def run_gate(tree: pathlib.Path, *args: str) -> harness.RunResult:
    return harness.run(gate_argv("--root", str(tree), *args), cwd=ROOT, env=ENV)


def _git(repo: pathlib.Path, *args: str) -> None:
    subprocess.run(
        ["git", "-c", "advice.addEmbeddedRepo=false", "-C", str(repo), *args],
        check=True,
        capture_output=True,
    )


def _write(repo: pathlib.Path, rel: str, text: str) -> None:
    path = repo / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def stage(tree: pathlib.Path) -> None:
    """Index every file in the three repositories; the gate reads `git ls-files`, so an unstaged plant would be invisible.

    The console repo ignores `private/`: a nested repository with no commit cannot be staged as a gitlink, and the gate reads each submodule through its own `git ls-files` anyway.
    """
    _write(tree, ".gitignore", "/private/\n")
    for sub in ("private/renet", "private/account"):
        _git(tree / sub, "add", "-A", "--", ".")
    _git(tree, "add", "-A", "--", ".")


@pytest.fixture(scope="module")
def base_tree(tmp_path_factory) -> pathlib.Path:
    """A seeded tree: floors cleared, one construct of each class baselined, gate green."""
    tree = tmp_path_factory.mktemp("skip-constructs") / "root"
    tree.mkdir()
    for repo in (tree, tree / "private/renet", tree / "private/account"):
        repo.mkdir(parents=True, exist_ok=True)
        _git(repo, "init", "-q")
    renet = tree / "private/renet"
    for i in range(SC.MIN_FILES["py-skip"]):
        _write(tree, ".ci/rediacc_ci/tests/test_n%d.py" % i, "def test_x():\n    assert True\n")
    for i in range(SC.MIN_FILES["js-skip"]):
        _write(tree, "packages/cli/tests/n%d.test.ts" % i, "it('x', () => {});\n")
    for i in range(SC.MIN_FILES["go-skip"]):
        _write(renet, "pkg/n%d_test.go" % i, "package pkg\n")
    for i in range(SC.MIN_FILES["go-flag"]):
        _write(tree, ".ci/rediacc_ci/private/w%d.py" % i, 'CMD = ["go", "test", "./..."]\n')
    _write(tree, SEED_JS, "%s\n" % SEED_JS_LINE)
    _write(
        renet,
        "pkg/seed_test.go",
        'package pkg\n\nfunc TestA(t *testing.T) {\n\tt.Skip("no tool")\n}\n',
    )
    _write(
        tree,
        SC.MANIFEST_REL,
        "export const M = [\n  {\n    id: 'check:a',\n    ci: { kind: 'step' },\n  },\n  {\n    id: 'check:b',\n    ci: { kind: 'local-only' },\n  },\n];\n",
    )
    _write(
        tree, "agent/abcd1234/scratch/test_scratch.py", "import pytest\npytest.skip('scratch')\n"
    )
    stage(tree)
    seeded = run_gate(tree, "--write-baseline", "--first-seed")
    assert seeded.rc == 0, seeded.combined
    return tree


@pytest.fixture
def tree(base_tree, tmp_path) -> pathlib.Path:
    copy = tmp_path / "root"
    shutil.copytree(base_tree, copy, symlinks=True)
    return copy


def baseline_of(tree: pathlib.Path) -> list[str]:
    return json.loads((tree / SC.BASELINE_REL).read_text(encoding="utf-8"))["entries"]


# --------------------------------------------------------------------------- the four controls the ruling names


def test_selftest_passes(gate):
    result = harness.run(gate_argv("--selftest"), cwd=ROOT, env=ENV)
    gate.assert_exit(0, result, "--selftest")
    gate.assert_contains(result.out, "detector cases", "the selftest says what it ran")
    gate.log_pass("the detectors' own both-direction cases pass")


def test_a_new_skip_without_asked_is_red(gate, tree):
    _write(tree, "packages/cli/tests/new.test.ts", "it.skipIf(!rsyncAvailable)('x', () => {});\n")
    stage(tree)
    result = run_gate(tree)
    gate.assert_exit(1, result, "a new tool skip with no ruling")
    gate.assert_contains(result.err, "packages/cli/tests/new.test.ts:1", "names the file and line")
    gate.assert_contains(result.err, "Do not add it to the baseline", "says not to baseline it")
    gate.log_pass("a new skip without ASKED is refused")


def test_the_same_skip_with_asked_is_green(gate, tree):
    _write(
        tree,
        "packages/cli/tests/new.test.ts",
        "// %s\nit.skipIf(!rsyncAvailable)('x', () => {});\n" % ASK,
    )
    stage(tree)
    result = run_gate(tree)
    gate.assert_exit(0, result, "the same skip, ruled")
    gate.assert_contains(
        result.out,
        "admitted (asked): packages/cli/tests/new.test.ts:2",
        "the admission stays visible",
    )
    gate.log_pass("ASKED on the comment line above admits it, and it is printed")


def test_a_baseline_that_would_grow_is_refused(gate, tree):
    before = (tree / SC.BASELINE_REL).read_bytes()
    _write(
        tree,
        ".ci/rediacc_ci/tests/test_new.py",
        "import pytest\n\n@pytest.mark.skipif(not HAS_JQ, reason='jq')\ndef test_a():\n    pass\n",
    )
    stage(tree)
    result = run_gate(tree, "--write-baseline")
    gate.assert_exit(1, result, "--write-baseline with a new construct")
    gate.assert_contains(result.err, "would ADD 1", "names the growth")
    gate.assert_eq(
        (tree / SC.BASELINE_REL).read_bytes(), before, "baseline bytes after a refused write"
    )
    gate.log_pass("a growing --write-baseline is refused and writes nothing")


@pytest.mark.xdist_group("skip-constructs-real-tree")
def test_the_real_tree_is_green(gate):
    result = harness.run_once(gate_argv(), cwd=ROOT, env=ENV)
    gate.assert_exit(0, result, "the real tree")
    gate.assert_contains(result.out, "file(s) read", "prints its shape")
    gate.assert_contains(
        result.out, "no new test-hiding construct", "prints the verdict with counts"
    )
    gate.log_pass("the real tree holds no unruled new construct")


# --------------------------------------------------------------------------- the classes, both directions


def test_a_go_skip_flag_in_a_wrapper_is_red(gate, tree):
    _write(
        tree,
        ".ci/rediacc_ci/private/w0.py",
        'CMD = [\n    "go",\n    "test",\n    "-skip",\n    "TestEBPF_Netaudit",\n]\n',
    )
    stage(tree)
    result = run_gate(tree)
    gate.assert_exit(1, result, "the 9705f426d9 shape")
    gate.assert_contains(
        result.err, '"-skip" "TestEBPF_Netaudit"', "keys on the flag and its argument"
    )
    gate.log_pass("go test -skip in a CI wrapper is refused")


def test_a_platform_skip_is_admitted_and_a_tool_skip_is_not(gate, tree):
    _write(
        tree,
        ".ci/rediacc_ci/tests/test_plat.py",
        "import pytest, sys\n\n@pytest.mark.skipif(sys.platform != 'linux', reason='fork')\ndef test_a():\n    pass\n",
    )
    stage(tree)
    gate.assert_exit(0, run_gate(tree), "a literal sys.platform skip")
    _write(
        tree,
        ".ci/rediacc_ci/tests/test_tool.py",
        "import pytest, shutil\n\n@pytest.mark.skipif(shutil.which('jq') is None, reason='jq')\ndef test_a():\n    pass\n",
    )
    stage(tree)
    result = run_gate(tree)
    gate.assert_exit(1, result, "a missing-tool skip")
    gate.assert_contains(result.err, "test_tool.py:3", "names the tool skip")
    gate.assert_not_contains(result.err, "test_plat.py", "the platform skip is not reported")
    gate.log_pass("platform admitted by shape, missing tool refused")


def test_a_new_local_only_entry_is_red(gate, tree):
    manifest = (tree / SC.MANIFEST_REL).read_text(encoding="utf-8")
    _write(
        tree,
        SC.MANIFEST_REL,
        manifest.replace(
            "id: 'check:a',\n    ci: { kind: 'step' }",
            "id: 'check:a',\n    ci: { kind: 'local-only' }",
        ),
    )
    stage(tree)
    result = run_gate(tree)
    gate.assert_exit(1, result, "a new local-only entry")
    gate.assert_contains(result.err, "id:check:a", "the local-only entry by id")
    gate.assert_not_contains(
        result.err, "id:check:b", "the baselined local-only entry is not reported"
    )
    gate.log_pass("a new local-only entry is refused")


def _append_entry(tree: pathlib.Path, *entries: str) -> None:
    manifest = (tree / SC.MANIFEST_REL).read_text(encoding="utf-8")
    _write(tree, SC.MANIFEST_REL, manifest.replace("];\n", "".join(entries) + "];\n"))
    stage(tree)


def test_a_new_local_only_command_with_gate_false_is_not_judged(gate, tree):
    """The narrowing: `gate: false` in the entry's own block makes it a command (a builder, a triage entry), not a hidden test."""
    _append_entry(
        tree,
        "  {\n    id: 'mobile',\n    gate: false,\n    ci: {\n      kind: 'local-only',\n    },\n  },\n",
    )
    result = run_gate(tree)
    gate.assert_exit(0, result, "a new local-only entry declaring gate: false")
    gate.assert_not_contains(result.err, "id:mobile", "the command entry is not reported")
    gate.log_pass("a gate: false local-only entry is a command and is not judged")


@pytest.mark.parametrize("gate_id", ["check:d", "test:d"])
def test_a_check_namespace_id_with_gate_false_is_still_red(gate, tree, gate_id):
    """Review 20f989a5.1: `gate: false` only says the scheduler never runs an entry, so it exempts only an id outside the check namespaces; a `check:`/`test:` id stays a check and needs ASKED."""
    _append_entry(
        tree,
        "  {\n    id: '%s',\n    gate: false,\n    ci: {\n      kind: 'local-only',\n    },\n  },\n"
        % gate_id,
    )
    result = run_gate(tree)
    gate.assert_exit(1, result, "a new local-only %s entry declaring gate: false" % gate_id)
    gate.assert_contains(result.err, "id:%s" % gate_id, "the check entry by id")
    gate.log_pass("gate: false does not exempt a local-only %s entry" % gate_id)


def test_a_command_id_with_check_after_its_prefix_stays_exempt(gate, tree):
    """The namespace is the id's PREFIX: `vm:check` is a command (the VM proof runner), not a `check:` gate."""
    _append_entry(
        tree,
        "  {\n    id: 'vm:check',\n    gate: false,\n    ci: {\n      kind: 'local-only',\n    },\n  },\n",
    )
    result = run_gate(tree)
    gate.assert_exit(0, result, "a new local-only vm:check command declaring gate: false")
    reported = [
        line
        for line in result.err.splitlines()
        if line.rstrip().endswith("[local-only] id:vm:check")
    ]
    assert not reported, "the command entry is reported: %r" % reported
    gate.log_pass("a command whose id merely contains check stays exempt")


def test_a_new_local_only_gate_with_gate_true_is_red(gate, tree):
    _append_entry(
        tree,
        "  {\n    id: 'check:c',\n    gate: true,\n    ci: {\n      kind: 'local-only',\n    },\n  },\n",
    )
    result = run_gate(tree)
    gate.assert_exit(1, result, "a new local-only entry declaring gate: true")
    gate.assert_contains(result.err, "id:check:c", "the gate entry by id")
    gate.log_pass("a gate: true local-only entry without ASKED is refused")


def test_a_neighbouring_gate_false_does_not_exempt_a_local_only_gate(gate, tree):
    """The `gate: false` sits in the entry above, outside the local-only entry's own block: it must not be read as that entry's field."""
    _append_entry(
        tree,
        "  {\n    id: 'gen:c',\n    gate: false,\n    ci: { kind: 'step' },\n  },\n",
        "  {\n    id: 'check:c',\n    ci: {\n      kind: 'local-only',\n    },\n  },\n",
    )
    result = run_gate(tree)
    gate.assert_exit(1, result, "a local-only gate after a gate: false neighbour")
    gate.assert_contains(result.err, "id:check:c", "the gate entry by id")
    gate.assert_not_contains(result.err, "id:gen:c", "the step entry is not reported")
    gate.log_pass("a neighbour's gate: false is not mistaken for the entry's own")


def test_agent_scratch_is_never_read(gate, tree):
    """The seeded tree holds a pytest.skip under agent/ (records and scratch): it is in no baseline and the gate is green."""
    gate.assert_eq(
        [k for k in baseline_of(tree) if "agent/" in k], [], "baseline keys under agent/"
    )
    gate.assert_exit(0, run_gate(tree), "a skip under agent/")
    gate.log_pass("agent/ is outside the scan")


def test_a_moved_construct_does_not_churn_the_baseline(gate, tree):
    _write(tree, SEED_JS, "\n\n// a paragraph moved above it\n\n%s\n" % SEED_JS_LINE)
    stage(tree)
    gate.assert_exit(0, run_gate(tree), "the same construct, five lines lower")
    gate.log_pass("a move keeps its key")


def test_a_fixed_construct_must_be_drained_and_the_drain_adds_nothing(gate, tree):
    old = baseline_of(tree)
    _write(tree, SEED_JS, "it('now runs', () => {});\n")
    stage(tree)
    result = run_gate(tree)
    gate.assert_exit(1, result, "a baselined construct that is gone")
    gate.assert_contains(result.err, "--write-baseline", "names the drain")
    gate.assert_exit(0, run_gate(tree, "--write-baseline"), "the drain")
    new = baseline_of(tree)
    gate.assert_eq(
        [k for k in new if k not in old], [], "keys the drain ADDED (composition, not totals)"
    )
    gate.assert_eq(len(old) - len(new), 1, "keys drained")
    gate.assert_exit(0, run_gate(tree), "after the drain")
    gate.log_pass("a fixed construct reds until drained; the drain only removes")


# --------------------------------------------------------------------------- the gate refuses to pass blind


def test_a_missing_baseline_is_red(gate, tree):
    (tree / SC.BASELINE_REL).unlink()
    result = run_gate(tree)
    gate.assert_exit(1, result, "no baseline")
    gate.assert_contains(result.err, "CANNOT RUN", "says it cannot judge")
    gate.assert_exit(1, run_gate(tree, "--write-baseline"), "a reseed without --first-seed")
    gate.log_pass("deleting the baseline does not switch the gate off")


def test_a_missing_submodule_is_red_with_the_fix(gate, tree):
    shutil.rmtree(tree / "private/account")
    result = run_gate(tree)
    gate.assert_exit(1, result, "private/account absent")
    gate.assert_contains(
        result.err, "git submodule update --init private/account", "prints the fix"
    )
    gate.log_pass("an absent submodule is a red, not a smaller scan")


def test_a_tree_below_the_floors_is_red(gate, tmp_path):
    empty = tmp_path / "empty"
    for repo in (empty, empty / "private/renet", empty / "private/account"):
        repo.mkdir(parents=True)
        _git(repo, "init", "-q")
    _write(empty, SC.MANIFEST_REL, "export const M = [];\n")
    _write(empty, SC.BASELINE_REL, json.dumps({"entries": []}) + "\n")
    stage(empty)
    result = run_gate(empty)
    gate.assert_exit(1, result, "a tree with no test files")
    gate.assert_contains(result.err, "is not seeing the tree", "names the vacuity")
    gate.log_pass("zero inputs is a failure, never a pass")


def test_a_drain_over_a_blind_tree_is_refused(gate, tree):
    """A drain is a shrink, which the write rule allows; over a tree the scan cannot see it would empty the baseline."""
    before = (tree / SC.BASELINE_REL).read_bytes()
    for wrapper in (tree / ".ci/rediacc_ci/private").glob("w*.py"):
        wrapper.unlink()
    stage(tree)
    result = run_gate(tree, "--write-baseline")
    gate.assert_exit(1, result, "--write-baseline below the floors")
    gate.assert_contains(result.err, "is not seeing the tree", "names the vacuity")
    gate.assert_eq(
        (tree / SC.BASELINE_REL).read_bytes(), before, "baseline bytes after the refused drain"
    )
    gate.log_pass("a blind drain writes nothing")


# --------------------------------------------------------------------------- review 0b0b722b: one end-to-end control per finding

REVIEW_PLANTS = [
    (
        "0b0b722b.1 a platform check in the test body is not the skip's predicate",
        ".",
        "packages/cli/tests/body.test.ts",
        "it.skip('x', () => { if (process.platform === 'win32') return; });\n",
        "body.test.ts:1",
    ),
    (
        "0b0b722b.2 a bitwise | beside the platform probe is a compound predicate",
        ".",
        "packages/cli/tests/bitwise.test.ts",
        "it.skipIf(process.platform === 'win32' | !hasTool)('x', () => {});\n",
        "bitwise.test.ts:1",
    ),
    (
        "0b0b722b.3 a wrapper tokenize cannot read still reports its -skip",
        ".",
        ".ci/rediacc_ci/private/broken.py",
        'CMD = ["go", "test", "-skip", "TestX"]\nbroken = """never closed\n',
        "broken.py:1",
    ),
    (
        "0b0b722b.4 a submodule's own agent/ directory is read",
        "private/renet",
        "agent/tools/x_test.go",
        'package tools\n\nfunc TestA(t *testing.T) {\n\tt.Skip("no tool")\n}\n',
        "private/renet/agent/tools/x_test.go:4",
    ),
    (
        "0b0b722b.5 an aliased pytest skip is a skip",
        ".",
        ".ci/rediacc_ci/tests/test_alias.py",
        "import pytest as pt\n\n\ndef test_a():\n    pt.skip('x')\n",
        "test_alias.py:5",
    ),
]


@pytest.mark.parametrize(
    ("label", "repo", "rel", "body", "needle"),
    REVIEW_PLANTS,
    ids=[p[0][:10] for p in REVIEW_PLANTS],
)
def test_review_findings_are_red(gate, tree, label, repo, rel, body, needle):
    _write(tree / repo, rel, body)
    stage(tree)
    result = run_gate(tree)
    gate.assert_exit(1, result, label)
    gate.assert_contains(result.err, needle, "names the planted construct")
    gate.log_pass(label)


def test_a_kind_on_a_node_with_no_line_number_fails_loudly(monkeypatch):
    """Review 572f4ed4.1: a kind on a node without a line number used to read lines[-1] (the file's last line); it must raise instead."""
    monkeypatch.setattr(
        SC, "_py_kind", lambda node, _names: "py-skip" if type(node).__name__ == "Module" else ""
    )
    with pytest.raises(ValueError, match="no line number"):
        SC.py_skips("t/test_x.py", 'import pytest\n\npytest.skip("x")\n')

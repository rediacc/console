"""Parity of the incremental receipt's hash contract: scripts/ci-runner/input-hash.ts and the pre-push guard.

PLAN-fast-loop box F4. The runner (TypeScript) writes a v2 receipt whose carried entries carry `defHash` and `filesHash`; the guard (Python) recomputes both at the pushed tree. Two implementations of one contract agree only if something runs both on one corpus, which is this file. The TS side is driven for real (`--print-corpus HEAD`), never mocked.
"""

import json
import shutil
import subprocess

import pytest
from rediacc_hooks.guards import block_unverified_push as G

from rediacc_ci import paths

ROOT = paths.repo_root()
LOCK = ROOT / "scripts/ci-runner/gates.lock.json"
EXEMPT = ROOT / ".ci/policy/carry-exempt.json"
MIN_REASON = 80
MIN_COMPARED = 10
SETTLE_TRIES = 5
FORBIDDEN = ("?", "[", "{")

# Skip ONLY when the toolchain to run the TS side is absent; a failure of the TS side itself is a failure here.
needs_node = pytest.mark.skipif(
    shutil.which("npx") is None or shutil.which("node") is None,
    reason="npx/node not installed: the TS side of the parity cannot run",
)


def _git(*args):
    return subprocess.run(
        ["git", *args], cwd=ROOT, check=True, capture_output=True, text=True
    ).stdout


def _lock(at="HEAD"):
    return {e["id"]: e for e in json.loads(_git("show", f"{at}:scripts/ci-runner/gates.lock.json"))}


def _scripts(at):
    return json.loads(_git("show", f"{at}:package.json")).get("scripts", {})


def _refs():
    """HEAD and every ref a gate hashes, each resolved now."""
    names = {"HEAD"} | {r for e in _lock().values() for r in e.get("refs", ())}
    return {r: G.v2_resolve_ref(str(ROOT), r) for r in sorted(names)}


def settled(read, compute, tries=SETTLE_TRIES):
    """`(before, compute(before))` of the first try during which `read()` did not change.

    A gate may hash a ref (check:ci-docs-proofs reads HEAD and origin/main), and in a shared checkout a landing or a fetch moves one while the TypeScript side runs. The two sides then hash two different commits: red on 2026-12-23, when commits landed during the run."""
    for _ in range(tries):
        before = read()
        value = compute(before)
        if read() == before:
            return before, value
    raise AssertionError(f"the refs moved during each of {tries} tries: {read()}")


@pytest.fixture(scope="module")
def snapshot():
    """The refs, and the TypeScript corpus computed while they stood still."""
    return settled(_refs, lambda refs: _corpus_at(refs["HEAD"]))


@pytest.fixture(scope="module")
def corpus(snapshot):
    return snapshot[1]


def _corpus_at(sha):
    r = subprocess.run(
        ["npx", "tsx", "scripts/ci-runner/input-hash.ts", "--print-corpus", sha],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    assert r.returncode == 0, f"--print-corpus rc={r.returncode}\nstderr:\n{r.stderr}"
    return json.loads(r.stdout)


def _files_hash(entries, inputs, refs):
    """The guard's filesHash of one gate's inputs, with the refs of the snapshot."""
    lines = G.v2_input_lines(entries, inputs["globs"], inputs["files"])
    extras, unresolved = G.v2_extra_lines(
        entries,
        inputs.get("lists", ()),
        inputs.get("names", ()),
        inputs.get("refs", ()),
        root=str(ROOT),
        resolve=refs.get,
    )
    return G.v2_files_hash(lines, extras), unresolved


@needs_node
def test_defhash_and_fileshash_equal_ts(snapshot):
    refs, corpus = snapshot
    head = refs["HEAD"]
    lock = _lock(head)
    at_head = _scripts(head)
    entries = G.v2_ls_tree(str(ROOT), _git("rev-parse", f"{head}^{{tree}}").strip())
    compared = 0
    for gid, row in corpus.items():
        if row["inputHash"] is None:
            continue
        inputs = row["inputs"]
        scripts = {n: at_head[n] for n in inputs["scripts"]}
        assert G.v2_def_hash(lock[gid], scripts) == row["defHash"], f"defHash differs for {gid}"
        files_hash, unresolved = _files_hash(entries, inputs, refs)
        assert not unresolved, f"{gid} names a ref that does not resolve: {unresolved}"
        assert files_hash == row["filesHash"], f"filesHash differs for {gid}"
        if "HEAD" in inputs.get("refs", ()):
            # CONTROL: the commit is part of the hash, so a snapshot taken across a landing cannot agree.
            moved = _files_hash(entries, inputs, {**refs, "HEAD": "0" * 40})[0]
            assert moved != row["filesHash"], f"{gid} ignores the ref it names"
        compared += 1
    assert compared >= MIN_COMPARED, f"only {compared} entries compared; the parity is vacuous"


def test_a_ref_that_moves_during_the_read_is_read_again():
    reads = iter(["a", "b", "b", "b"])
    assert settled(lambda: next(reads), lambda ref: "corpus of " + ref) == ("b", "corpus of b")


def test_refs_that_never_settle_are_a_failure_not_a_pass():
    ticks = iter(range(100))
    with pytest.raises(AssertionError, match="refs moved during each of 2 tries"):
        settled(lambda: next(ticks), lambda _ref: None, tries=2)


@needs_node
def test_forbidden_glob_chars_make_gate_non_carriable(corpus):

    for gid, entry in _lock().items():
        bad = [p for p in entry.get("paths") or [] if any(c in p for c in FORBIDDEN)]
        if not bad:
            continue
        assert corpus[gid]["inputHash"] is None, f"{gid} carries with forbidden glob {bad}"
        assert corpus[gid]["reason"] == "forbidden-glob", f"{gid}: {corpus[gid]['reason']}"


def test_exempt_file_shape_and_reasons():
    doc = json.loads(EXEMPT.read_text(encoding="utf-8"))
    assert doc["schema"] == 1
    ids = [e["id"] for e in doc["exempt"]]
    assert ids, "an empty exempt list means the file lost its entries"
    assert len(ids) == len(set(ids)), "duplicate exempt id"
    lock = _lock()
    for e in doc["exempt"]:
        assert e["id"] in lock, f"exempt id {e['id']} is not in gates.lock.json"
        assert len(e["reason"]) >= MIN_REASON, f"{e['id']}: reason shorter than {MIN_REASON}"


@needs_node
def test_exempt_ids_are_uncarriable_in_ts(corpus):
    for e in json.loads(EXEMPT.read_text(encoding="utf-8"))["exempt"]:
        row = corpus[e["id"]]
        assert row["inputHash"] is None, f"{e['id']} still carries"
        assert row["reason"] == "exempt", f"{e['id']}: reason is {row['reason']!r}, not 'exempt'"


# (glob, path, expected). `**` crosses `/`, `*` does not, everything else is literal.
GLOB_CASES = [
    ("src/**", "src/a.ts", True),
    ("src/**", "src/deep/b.ts", True),
    ("src/*.ts", "src/a.ts", True),
    ("src/*.ts", "src/deep/b.ts", False),
    ("src/*", "src/deep/b.ts", False),
    ("**/package-lock.json", "a/b/package-lock.json", True),
    ("src/a.ts", "src/aXts", False),
    ("a(b).ts", "a(b).ts", True),
    ("a+b.ts", "aab.ts", False),
    ("a+b.ts", "a+b.ts", True),
    ("private/account", "private/account", True),
    ("private/account", "private/account2", False),
    ("**/*.sh", "run.sh", False),
    ("**/*.sh", "x/run.sh", True),
    (".ci/**", ".ci/a/b/c.py", True),
    ("pyproject.toml", "sub/pyproject.toml", False),
]


@pytest.mark.parametrize(("glob", "path", "expected"), GLOB_CASES)
def test_glob_grammar_python(glob, path, expected):
    assert G.v2_match_glob(glob, path) is expected


@needs_node
def test_glob_grammar_ts_equals_python():
    script = (
        "import { matchGlob } from './scripts/ci-runner/input-hash.ts';"
        f"const cases = {json.dumps([[g, p] for g, p, _ in GLOB_CASES])};"
        "process.stdout.write(JSON.stringify(cases.map(([g, p]) => matchGlob(g, p))));"
    )
    r = subprocess.run(
        ["npx", "tsx", "-e", script], cwd=ROOT, capture_output=True, text=True, check=False
    )
    assert r.returncode == 0, f"tsx rc={r.returncode}\nstderr:\n{r.stderr}"
    ts = json.loads(r.stdout)
    assert len(ts) == len(GLOB_CASES)
    for (g, p, expected), got in zip(GLOB_CASES, ts, strict=True):
        assert got is expected, f"TS matchGlob({g!r}, {p!r}) = {got}, expected {expected}"

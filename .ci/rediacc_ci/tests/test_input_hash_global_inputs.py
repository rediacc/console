"""GLOBAL_INPUTS must reach the ROOT lockfiles, in both readers of the glob grammar.

`**/package-lock.json` needs a `/` before the name, so it never matches `package-lock.json` at the root. A root dependency bump then moved no gate's input hash and receipt carry could reuse a pass across it. The TS list is driven for real (`input-hash.ts` `GLOBAL_INPUTS` and `matchGlob`), and the push guard's Python twin `v2_match_glob` must agree on every case.

Since PLAN-ciquick-gate-contract K8 a NESTED lockfile is no GLOBAL_INPUTS entry: input-hash.ts `workspaceLockfiles` appends the ones a gate's paths or leaves reach to that gate's recorded `inputs.globs` as literal paths, so the guard re-hashes them from the receipt with no rule of its own. The rows below pin both halves.
"""

import json
import shutil
import subprocess

import pytest
from rediacc_hooks.guards import block_unverified_push as G

from rediacc_ci import paths

ROOT = paths.repo_root()

needs_node = pytest.mark.skipif(
    shutil.which("npx") is None or shutil.which("node") is None,
    reason="npx/node not installed: the TS side of the parity cannot run",
)

# (path, reached by some GLOBAL_INPUTS entry). The nested rows are per-gate since K8; the last row is the control.
CASES = [
    ("package-lock.json", True),
    ("uv.lock", True),
    ("packages/cli/package-lock.json", False),
    ("a/b/uv.lock", False),
    ("src/unrelated.ts", False),
    ("package-lock.json.bak", False),
]


def _ts_globals():
    script = "import { GLOBAL_INPUTS } from './scripts/ci-runner/input-hash.ts';process.stdout.write(JSON.stringify(GLOBAL_INPUTS));"
    r = subprocess.run(
        ["npx", "tsx", "-e", script], cwd=ROOT, capture_output=True, text=True, check=False
    )
    assert r.returncode == 0, f"tsx rc={r.returncode}\nstderr:\n{r.stderr}"
    globs = json.loads(r.stdout)
    assert globs, "GLOBAL_INPUTS is empty: the test is not seeing the list"
    return globs


def test_root_glob_alone_misses_root_lockfile_python():
    """Pins the grammar this fix works around: `**/` does not match at the root."""
    assert G.v2_match_glob("**/package-lock.json", "package-lock.json") is False


def test_ts_source_lists_the_bare_root_lockfiles_without_node():
    """Runs on a machine without node: the TS source still names both bare root entries, so the root-lockfile fix is pinned where the driven tests skip."""
    source = (ROOT / "scripts" / "ci-runner" / "input-hash.ts").read_text(encoding="utf-8")
    block = source.split("export const GLOBAL_INPUTS", 1)[1].split("];", 1)[0]
    entries = [
        line.strip().strip(",").strip("'") for line in block.splitlines()[1:] if line.strip()
    ]
    assert "package-lock.json" in entries
    assert "uv.lock" in entries
    # Control: the block parse reads more than the two lockfile lines, so the two bare entries above came from real lines and not from a parse that returns everything; and the nested form is gone (K8), so a nested lockfile is a per-gate input.
    assert "scripts/ci-runner/**" in entries
    assert "**/package-lock.json" not in entries
    assert "**/uv.lock" not in entries


@needs_node
@pytest.mark.parametrize(("path", "expected"), CASES)
def test_global_inputs_reach_python(path, expected):
    globs = _ts_globals()
    assert any(G.v2_match_glob(g, path) for g in globs) is expected, (path, globs)


@needs_node
def test_global_inputs_ts_equals_python():
    globs = _ts_globals()
    script = (
        "import { matchGlob } from './scripts/ci-runner/input-hash.ts';"
        f"const globs = {json.dumps(globs)}; const paths = {json.dumps([p for p, _ in CASES])};"
        "process.stdout.write(JSON.stringify(paths.map((p) => globs.some((g) => matchGlob(g, p)))));"
    )
    r = subprocess.run(
        ["npx", "tsx", "-e", script], cwd=ROOT, capture_output=True, text=True, check=False
    )
    assert r.returncode == 0, f"tsx rc={r.returncode}\nstderr:\n{r.stderr}"
    assert json.loads(r.stdout) == [e for _, e in CASES]


@needs_node
def test_per_gate_lockfile_globs_ts_equals_python():
    """K8: the literal lockfile globs workspaceLockfiles records are matched alike by both readers, and a gate reaching only .ci/** records none."""
    script = (
        "import { workspaceLockfiles, matchGlob } from './scripts/ci-runner/input-hash.ts';"
        "const entries = ['workers/proxy/package-lock.json', 'workers/www/package-lock.json', '.ci/x.py'].map((path) => ({ path }));"
        "const www = workspaceLockfiles(entries, ['workers/www/src/**'], []);"
        "const ci = workspaceLockfiles(entries, ['.ci/**'], ['.ci/x.py']);"
        "const probe = ['workers/www/package-lock.json', 'workers/www/package-lock.jsonx', 'workers/proxy/package-lock.json'];"
        "process.stdout.write(JSON.stringify({ www, ci, ts: probe.map((p) => www.some((g) => matchGlob(g, p))) }));"
    )
    r = subprocess.run(
        ["npx", "tsx", "-e", script], cwd=ROOT, capture_output=True, text=True, check=False
    )
    assert r.returncode == 0, f"tsx rc={r.returncode}\nstderr:\n{r.stderr}"
    got = json.loads(r.stdout)
    assert got["www"] == ["workers/www/package-lock.json"], got
    assert got["ci"] == [], got
    probe = [
        "workers/www/package-lock.json",
        "workers/www/package-lock.jsonx",
        "workers/proxy/package-lock.json",
    ]
    py = [any(G.v2_match_glob(g, p) for g in got["www"]) for p in probe]
    assert py == got["ts"] == [True, False, False], (py, got["ts"])

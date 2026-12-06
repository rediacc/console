"""Tests for `scripts/gates/check-org-gate-sites.ts` (PLAN-identity-sso D2, box F7).

The gate counts the org-selection sites (`readRequestedOrgId`, `selectUserOrg`, `resolveUserOrg`) per file under private/account/src and holds them to the shrink-only map `.ci/config/org-gate-sites.json`. This file pins, against the real gate on the real tree and on a scratch copy of it:

  1. its own controls pass and the plants named below are exercised;
  2. the real tree is green and the scan states how many files it read;
  3. a site planted into a scratch copy of a real route fires, naming the file;
  4. a site removed from a scratch copy demands a shrink of the map (STALE);
  5. a tree without the account sources is refused as VACUOUS rather than passed.

The scratch copies live in tmp_path and the real tree is never written to.
"""

import shutil

from rediacc_ci import paths
from rediacc_ci.tests.gates import harness

GATE = paths.from_root("scripts/gates", "check-org-gate-sites.ts")
SRC = "private/account/src"
MAP = ".ci/config/org-gate-sites.json"
# A swept route (box F7) that holds no site, so a planted one is new to the map.
PLANT_FILE = "private/account/src/routes/eligibility.ts"
PLANT = "\nexport const bypass = (s: any, c: any) => s.resolveUserOrg('u', c);\n"
# A mapped file with exactly one site; neutralizing it must leave the map stale.
DRAIN_FILE = "private/account/src/routes/test-agent-grant.ts"
DRAIN_FROM = "services.orgService.resolveUserOrg(owner.id)"
DRAIN_TO = "undefined"


def run(*args: str) -> harness.RunResult:
    npx = harness.require_tool(
        "npx", "install node; the gate is a TypeScript program run through tsx"
    )
    return harness.run([npx, "tsx", str(GATE), *args], cwd=paths.repo_root())


def scratch(gate, tmp_path):
    """A copy of the account sources and the map under tmp_path, for `--root`."""
    src = paths.from_root(SRC)
    if not src.is_dir():
        gate.log_fail("%s is missing; the account submodule must be checked out" % SRC)
    shutil.copytree(src, tmp_path / SRC)
    (tmp_path / MAP).parent.mkdir(parents=True, exist_ok=True)
    shutil.copy(paths.from_root(MAP), tmp_path / MAP)
    return tmp_path


def test_selftest_passes_and_exercises_the_plants(gate):
    result = run("--selftest")
    gate.assert_exit(0, result, "the gate's own controls must pass")
    for name in (
        "PLANT: a new site in a mapped file fires",
        "PLANT: a site in a file the map does not name fires",
        "PLANT: a removed site demands a shrink",
        "PLANT: an alias of the method is a site",
        "SCRATCH: a site planted into a copy of a real route fires against the real map",
        "SCRATCH: a site removed from a copy of the real tree demands a shrink",
    ):
        gate.assert_contains(result.combined, name, "the control %r must run" % name)
    gate.log_pass("the selftest runs every plant and passes")


def test_real_tree_is_green(gate):
    result = run()
    gate.assert_exit(0, result, "the real tree must agree with %s" % MAP)
    gate.assert_contains(result.combined, "file(s) scanned", "the verdict must state its coverage")
    gate.log_pass("the real tree agrees with the map")


def test_planted_site_fires(gate, tmp_path):
    root = scratch(gate, tmp_path)
    target = root / PLANT_FILE
    target.write_text(target.read_text(encoding="utf-8") + PLANT, encoding="utf-8")
    result = run("--root", str(root))
    gate.assert_exit(1, result, "a new org-selection site must fail the gate")
    gate.assert_contains(result.combined, PLANT_FILE, "the finding must name the planted file")
    gate.log_pass("a site planted into a scratch copy of a route fires")


def test_removed_site_demands_a_shrink(gate, tmp_path):
    root = scratch(gate, tmp_path)
    target = root / DRAIN_FILE
    text = target.read_text(encoding="utf-8")
    if text.count(DRAIN_FROM) != 1:
        gate.log_fail(
            "%s no longer holds exactly one %r, so this case would remove nothing and could not "
            "mean what it says; re-point it at a mapped file with one site"
            % (DRAIN_FILE, DRAIN_FROM)
        )
    target.write_text(text.replace(DRAIN_FROM, DRAIN_TO), encoding="utf-8")
    result = run("--root", str(root))
    gate.assert_exit(1, result, "a removed site must leave the map stale and fail")
    gate.assert_contains(result.combined, "STALE", "the finding must ask for the shrink")
    gate.assert_contains(result.combined, DRAIN_FILE, "the finding must name the drained file")
    gate.log_pass("a site removed from a scratch copy demands a shrink")


def test_tree_without_sources_is_refused(gate, tmp_path):
    (tmp_path / SRC).mkdir(parents=True)
    result = run("--root", str(tmp_path))
    gate.assert_exit(1, result, "a tree with no account sources must be refused, never passed")
    gate.assert_contains(result.combined, "VACUOUS", "the refusal must say why")
    gate.log_pass("an empty tree is refused rather than reported clean")

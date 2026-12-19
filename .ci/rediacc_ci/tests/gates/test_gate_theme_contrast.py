"""Integration test for `scripts/gates/check-theme-contrast.ts` (`check:ci-theme-contrast`, PLAN-ui-themes TH6).

Every case judges a scratch copy of the five inputs the gate reads (the theme specs, themes.generated.css, app.css, the style list styles.ts and the baseline) through `--root`, so a plant never touches the real tree. The real-tree green run is the gate's own CI step, and its `--selftest` plants one defect per rule; this file holds the cases that need a whole tree changed on disk: a spec deleted while styles.ts lists it, a baseline entry left stale, a finding with no entry, a missing baseline, and the `--write-baseline` drain that refuses growth. The real baseline is empty, so the finding these cases need is planted: Skytower's `--warning-foreground` set to its own `--warning` fill, which reads 1:1 against 4.5:1.
"""

import json
import re
import shutil

from rediacc_ci import paths
from rediacc_ci.tests.gates import harness

VALIDATOR = paths.from_root("scripts/gates", "check-theme-contrast.ts")
STYLES = "private/account/web/src/styles"
INPUTS = (
    f"{STYLES}/themes",
    f"{STYLES}/themes.generated.css",
    f"{STYLES}/app.css",
    "private/account/web/src/lib/theme/styles.ts",
    ".ci/config/theme-contrast-baseline.json",
)
BASELINE = ".ci/config/theme-contrast-baseline.json"
SKYTOWER_R7 = "skytower.json: R7 --warning-foreground on --warning"
KEPT_REASON = "BLOCKER: a finding planted by the gate test so the baseline has an entry to match"


def scratch(gate, tmp_path):
    """Copy the gate's inputs under tmp_path at their repo-relative paths; refuse when the account submodule is absent."""
    for rel in INPUTS:
        src = paths.from_root(rel)
        if not src.exists():
            gate.log_fail(
                "%s is absent, so this case could not run at all. Fix: git submodule update --init private/account"
                % rel
            )
        dst = tmp_path / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        if src.is_dir():
            shutil.copytree(src, dst)
        else:
            shutil.copyfile(src, dst)
    return tmp_path


def plant_skytower_finding(root) -> None:
    """Set Skytower's derived `--warning-foreground` to the colour of `--warning` itself, which fails R7 (1:1 against 4.5:1)."""
    css_path = root / STYLES / "themes.generated.css"
    css = css_path.read_text(encoding="utf-8")
    block_at = css.index("html[data-style='skytower'] {")
    fill = re.compile(r"  --warning: (#[0-9a-fA-F]{6});").search(css, block_at)
    foreground = re.compile(r"  --warning-foreground: #[0-9a-fA-F]{6};").search(css, block_at)
    assert fill, "the generated Skytower block no longer carries --warning"
    assert foreground, "the generated Skytower block no longer carries --warning-foreground"
    css_path.write_text(
        css[: foreground.start()]
        + "  --warning-foreground: %s;" % fill.group(1)
        + css[foreground.end() :],
        encoding="utf-8",
    )


def run_gate(gate, root, *extra: str) -> harness.RunResult:
    if not VALIDATOR.is_file():
        gate.log_fail("subject under test is missing: %s" % paths.relative_to_root(VALIDATOR))
    npx = harness.require_tool(
        "npx", "install node; the subject is a TypeScript program driven through tsx"
    )
    return harness.run(
        [npx, "tsx", str(VALIDATOR), "--root", str(root), *extra], cwd=paths.repo_root()
    )


def read_baseline(root) -> dict:
    return json.loads((root / BASELINE).read_text(encoding="utf-8"))


def write_baseline(root, body: dict) -> None:
    (root / BASELINE).write_text(json.dumps(body, indent=2) + "\n", encoding="utf-8")


def test_scratch_copy_is_green(gate, tmp_path):
    """CONTROL: the unmodified copy passes, so every red below is caused by its own plant."""
    root = scratch(gate, tmp_path)
    result = run_gate(gate, root)
    gate.assert_exit(0, result, "an unmodified copy of the real inputs must pass")
    gate.assert_contains(result.combined, "none new", "the success line is printed")
    gate.log_pass("the scratch copy agrees with its baseline")


def test_spec_deleted_while_listed_fails_r9(gate, tmp_path):
    """A spec removed while styles.ts still lists it would leave a Theme menu entry with no colours."""
    root = scratch(gate, tmp_path)
    (root / STYLES / "themes" / "haze.json").unlink()
    result = run_gate(gate, root)
    gate.assert_exit(1, result, "a listed style with no spec must fail")
    gate.assert_contains(result.combined, "styles.ts: R9 haze has no spec", "R9 names the style")
    gate.log_pass("a deleted spec still listed in styles.ts fails R9")


def test_stale_baseline_entry_fails(gate, tmp_path):
    """An entry no finding matches (the tree is clean) leaves the allowance wider than the tree."""
    root = scratch(gate, tmp_path)
    body = read_baseline(root)
    body["violations"][SKYTOWER_R7] = KEPT_REASON
    write_baseline(root, body)
    result = run_gate(gate, root)
    gate.assert_exit(1, result, "a baseline entry no finding matches must fail")
    gate.assert_contains(result.combined, SKYTOWER_R7 + ": STALE", "the stale entry is named")
    gate.log_pass("a stale baseline entry fails")


def test_unbaselined_finding_fails(gate, tmp_path):
    """A new finding is fixed in the palette, never absorbed: a planted finding with no entry reds."""
    root = scratch(gate, tmp_path)
    plant_skytower_finding(root)
    result = run_gate(gate, root)
    gate.assert_exit(1, result, "a finding with no baseline entry must fail")
    gate.assert_contains(result.combined, "never baselined", "the verdict says the finding is new")
    gate.assert_contains(result.combined, SKYTOWER_R7, "the planted finding is named")
    gate.log_pass("an unbaselined finding fails")


def test_reason_without_blocker_fails(gate, tmp_path):
    """Each entry carries a BLOCKER: reason; a bare note is refused."""
    root = scratch(gate, tmp_path)
    plant_skytower_finding(root)
    body = read_baseline(root)
    body["violations"][SKYTOWER_R7] = "known"
    write_baseline(root, body)
    result = run_gate(gate, root)
    gate.assert_exit(1, result, "an entry without a BLOCKER: reason must fail")
    gate.assert_contains(result.combined, 'must start with "BLOCKER: "', "the reason rule is named")
    gate.log_pass("an entry without a BLOCKER: reason fails")


def test_missing_baseline_fails(gate, tmp_path):
    """Deleting the baseline must not be a way to switch the gate off."""
    root = scratch(gate, tmp_path)
    (root / BASELINE).unlink()
    result = run_gate(gate, root)
    gate.assert_exit(1, result, "a missing baseline must fail")
    gate.assert_contains(result.combined, "is missing", "the refusal names the missing file")
    gate.log_pass("a missing baseline fails")


def test_write_baseline_drains_and_refuses_growth(gate, tmp_path):
    """`--write-baseline` drops a stale entry and keeps the kept reasons; with a new finding it refuses and writes nothing."""
    root = scratch(gate, tmp_path)
    plant_skytower_finding(root)
    body = read_baseline(root)
    body["violations"][SKYTOWER_R7] = KEPT_REASON
    body["violations"]["grid.json: R4 primary vs destructive"] = (
        "BLOCKER: a stale entry planted by the gate test to be drained"
    )
    write_baseline(root, body)
    drained = run_gate(gate, root, "--write-baseline")
    gate.assert_exit(0, drained, "a drain is allowed")
    after = read_baseline(root)["violations"]
    gate.assert_eq(
        "grid.json: R4 primary vs destructive" in after, False, "the stale entry is drained"
    )
    gate.assert_eq(
        after.get(SKYTOWER_R7), body["violations"][SKYTOWER_R7], "a kept entry keeps its reason"
    )

    shrunk = read_baseline(root)
    del shrunk["violations"][SKYTOWER_R7]
    write_baseline(root, shrunk)
    before = (root / BASELINE).read_text(encoding="utf-8")
    grown = run_gate(gate, root, "--write-baseline")
    gate.assert_exit(1, grown, "a reseed that would add a finding is refused")
    gate.assert_contains(grown.combined, "GAIN 1", "the refusal counts the addition")
    gate.assert_eq(
        (root / BASELINE).read_text(encoding="utf-8"),
        before,
        "a refused write leaves the file untouched",
    )
    gate.log_pass("--write-baseline drains and refuses growth")

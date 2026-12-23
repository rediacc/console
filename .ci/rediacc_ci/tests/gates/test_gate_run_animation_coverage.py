"""Gate test for `rediacc_ci.quality.run_animation_coverage` (`check:ci-run-animation-coverage`).

The gate holds every proxy-capable leaf to a verified run-animation overlay and every overlay to the contract, renet's step ids and the English console keys, against a shrink-only baseline (agent/plans/PLAN-run-animations.md D7, box RA16).

BOTH DIRECTIONS, ON THE REAL SHAPE. The selftest proves the rules against a small fixture. That proves the rules, not that the gate reads this tree as it is written, so the plants here start from a COPY OF THE REAL inputs (renet's Go sources, contract.json, the generated statics, animation-spec.ts, timeline.ts, the English console.json and the committed baseline) under a root override and change exactly one thing each. The unplanted copy is the control: it must be green, or every red below could be red for a reason unrelated to its plant.

THE DRAIN CONTROL is the one the baseline lives by: a real verified overlay for a baseline `R1 <command>`, citing the real renet line that emits a baseline `R3 <id>`, makes both stale, `--write-baseline` removes exactly those two and adds nothing, and the gate is green again. The `R3` entry is read from the committed baseline, so the control needs one that renet still emits, and `_baseline_drain` fails the test, naming that, once the baseline holds none. The `R1` entry is the committed one while one remains; once every leaf is drained, `_r1_entry` removes a stepless overlay from the copy and records its gap there, so the drain and growth controls keep a real gap to work on.

ZERO INPUTS IS 77. An empty root, and a filter that selects no leaf, must say they cannot run, never report a clean set.

NO `xdist_group`. Every case is a subprocess over the real tree (read only) or over its own tmp_path copy.
"""

import json
import pathlib
import shutil
import sys

from rediacc_ci import paths
from rediacc_ci.quality import renet_step_ids as spc
from rediacc_ci.quality import run_animation_coverage as rac
from rediacc_ci.tests.gates import harness

MODULE = "rediacc_ci.quality.run_animation_coverage"
SUT = paths.from_root(".ci", "rediacc_ci", "quality", "run_animation_coverage.py")
REAL_RENET = paths.from_root(*rac.RENET_REL.split("/"))
COPIED = (
    rac.CONTRACT_REL,
    rac.GENERATED_REL,
    rac.SPEC_TS_REL,
    rac.TIMELINE_REL,
    rac.CONSOLE_EN_REL,
    rac.BASELINE_REL,
)


def _run(*args: str, root: pathlib.Path | None = None) -> harness.RunResult:
    env = {"PYTHONPATH": str(paths.from_root(".ci"))}
    if root is not None:
        env[paths.ROOT_ENV] = str(root)
    return harness.run([sys.executable, "-m", MODULE, *args], cwd=paths.repo_root(), env=env)


def _require_subject(gate) -> None:
    if not SUT.is_file():
        gate.log_fail("subject under test is missing: %s" % paths.relative_to_root(SUT))
    if not (REAL_RENET / "pkg" / "output" / "steps.go").is_file():
        gate.log_fail(
            "%s is not checked out, so no case below could read a step id. Fix: git submodule update --init %s"
            % (rac.RENET_REL, rac.RENET_REL)
        )
    if not paths.from_root(*rac.CONSOLE_EN_REL.split("/")).is_file():
        gate.log_fail(
            "%s is missing. Fix: git submodule update --init private/account" % rac.CONSOLE_EN_REL
        )


def _go_only(directory: str, names: list[str]) -> list[str]:
    base = pathlib.Path(directory)
    return [n for n in names if (base / n).is_file() and not n.endswith(".go")]


def _copy_root(tmp_path: pathlib.Path) -> pathlib.Path:
    """A root holding the real renet Go sources and the gate's real inputs, and nothing else."""
    root = tmp_path / "root"
    shutil.copytree(REAL_RENET, root / rac.RENET_REL, ignore=_go_only, symlinks=True)
    for rel in COPIED:
        dst = root / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(paths.from_root(*rel.split("/")), dst)
    # The baseline is the debt of the committed overlays, so a copy without them is red by construction.
    overlays = paths.from_root(*rac.OVERLAY_DIR_REL.split("/"))
    if overlays.is_dir():
        shutil.copytree(overlays, root / rac.OVERLAY_DIR_REL)
        # R4 reads every file an overlay cites; copy each one that is not already there.
        for ov_file in overlays.glob("*.json"):
            cited = (
                json.loads(ov_file.read_text(encoding="utf-8")).get("source", {}).get("files", [])
            )
            for entry in cited:
                rel = entry.rsplit(":", 1)[0]
                src, dst = paths.from_root(*rel.split("/")), root / rel
                if src.is_file() and not dst.exists():
                    dst.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy(src, dst)
    return root


def _r1_entry(gate, root: pathlib.Path) -> str:
    """A baseline `R1 <command>` the copy really owes: the committed one while the baseline still holds one.

    Once every leaf is drained, the copy makes its own: it removes a real overlay whose steps emit nothing (so no step id loses its only claimant and R3 stays silent) and records that command's gap in the copy's baseline, which leaves the copy green with one R1 entry to work on.
    """
    baseline_path = root / rac.BASELINE_REL
    body = json.loads(baseline_path.read_text(encoding="utf-8"))
    r1 = sorted(g for g in body["gaps"] if g.startswith("R1 "))
    if r1:
        return r1[0]
    for ov_file in sorted((root / rac.OVERLAY_DIR_REL).glob("*.json")):
        overlay = json.loads(ov_file.read_text(encoding="utf-8"))
        if any(step.get("emits") for step in overlay.get("steps", [])):
            continue
        ov_file.unlink()
        entry = "R1 %s" % overlay["command"]
        body["gaps"] = sorted([*body["gaps"], entry])
        baseline_path.write_text(json.dumps(body, indent=2) + "\n", encoding="utf-8")
        return entry
    gate.log_fail("no overlay without emits to turn into an R1 gap on the copy")
    raise AssertionError("unreachable")


def _baseline_drain(gate, root: pathlib.Path) -> tuple[str, str, str]:
    """A baseline `R1 <command>` and an `R3 <id>` that renet still emits (with its source line), so a plant can drain both."""
    r1 = _r1_entry(gate, root)
    gaps = json.loads((root / rac.BASELINE_REL).read_text(encoding="utf-8"))["gaps"]
    emitted = spc.emitted_ids(str(REAL_RENET))["ids"]
    r3 = sorted(g for g in gaps if g.startswith("R3 ") and emitted.get(g[3:]))
    if not r3:
        gate.log_fail("the committed baseline holds no R3 entry renet still emits, so none drains")
    return r1, r3[0], emitted[r3[0][3:]][0]


def _write_overlay(root: pathlib.Path, overlay: dict) -> pathlib.Path:
    path = root / rac.OVERLAY_DIR_REL / rac.overlay_file_name(overlay["command"])
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(overlay, indent=2), encoding="utf-8")
    return path


def _a_console_key() -> str:
    """A key that resolves in the real English console.json, so an overlay plant is red only for its own reason."""
    console = json.loads(
        paths.from_root(*rac.CONSOLE_EN_REL.split("/")).read_text(encoding="utf-8")
    )
    for k, v in console.items():
        if isinstance(v, str):
            return "console.%s" % k
    raise AssertionError("the English console.json holds no top-level string key")


def _gap_overlay(command: str, **changes) -> dict:
    ov = {
        "command": command,
        "family": "transfer",
        "status": "gap",
        "steps": [{"id": "send", "titleKey": _a_console_key(), "emits": [], "internal": []}],
        "source": {"files": []},
    }
    ov.update(changes)
    return ov


def test_gate_green_on_real_tree_with_a_non_trivial_shape(gate):
    gate.log_test("the gate is green on the real tree and prints a non-empty shape")
    _require_subject(gate)
    result = _run()
    gate.assert_exit(0, result, "gate must pass on the committed tree and baseline")
    gate.assert_contains(result.combined, "controls first", "controls ran before the verdict")
    gate.assert_contains(
        result.combined, "every plant fired", "the selftest reported in the real run"
    )
    gate.assert_contains(
        result.combined, "run animation coverage: all ", "green summary line present"
    )
    gate.assert_contains(
        result.combined, "R3 claim half: judged", "the unfiltered run judges the claim half"
    )
    gate.log_pass("green over the committed baseline")


def test_selftest_passes(gate):
    gate.log_test("the gate's own controls pass behind --selftest")
    _require_subject(gate)
    result = _run("--selftest")
    gate.assert_exit(0, result, "selftest must pass")
    gate.assert_contains(result.combined, "every plant fired", "selftest verdict present")
    gate.log_pass("selftest green")


def test_unplanted_copy_is_green_and_a_track_judges_its_own(gate, tmp_path):
    gate.log_test("CONTROL: an untouched copy is green, whole and as track A")
    _require_subject(gate)
    root = _copy_root(tmp_path)
    result = _run(root=root)
    gate.assert_exit(0, result, "the copy must be green, or every plant below proves nothing")
    result = _run("--family-track", "A", root=root)
    gate.assert_exit(0, result, "track A must be green on the copy")
    gate.assert_contains(result.combined, "(--family-track A)", "the scope is named")
    gate.assert_contains(
        result.combined, "not judged under a filter", "the claim half is said to be skipped"
    )
    gate.log_pass("unplanted copy green")


def test_unclaimed_renet_step_is_caught(gate, tmp_path):
    gate.log_test("PLANT: a renet timer emitting an id no overlay claims is a NEW gap")
    _require_subject(gate)
    root = _copy_root(tmp_path)
    probe = root / rac.RENET_REL / "cmd" / "renet" / "zz_gate_probe.go"
    probe.write_text(
        'package main\n\nfunc zzGateProbe() {\n\ttimer := output.NewStepTimer()\n\ttimer.Start("zz_unclaimed_probe")\n}\n',
        encoding="utf-8",
    )
    result = _run(root=root)
    gate.assert_exit(1, result, "an unclaimed step id must fail")
    gate.assert_contains(result.combined, "NEW gap", "it is new debt, not forgiven")
    gate.assert_contains(
        result.combined, "zz_gate_probe.go:5", "the finding names the file and line"
    )
    gate.assert_contains(
        result.combined, "step `zz_unclaimed_probe` is emitted", "the finding names the id"
    )
    gate.log_pass("unclaimed id caught")


def test_overlay_for_a_removed_command_is_caught(gate, tmp_path):
    gate.log_test("PLANT: an overlay naming a command the contract does not have")
    _require_subject(gate)
    root = _copy_root(tmp_path)
    _write_overlay(root, _gap_overlay("repo teleport"))
    result = _run(root=root)
    gate.assert_exit(1, result, "an orphan overlay must fail")
    gate.assert_contains(result.combined, "`repo teleport` is no command", "R2 names it")
    gate.log_pass("orphan overlay caught")


def test_missing_i18n_key_is_caught(gate, tmp_path):
    gate.log_test("PLANT: an overlay key that console.json does not hold")
    _require_subject(gate)
    root = _copy_root(tmp_path)
    ov = _gap_overlay("repo push")
    ov["steps"][0]["titleKey"] = "console.zzGateProbe.missing"
    _write_overlay(root, ov)
    result = _run(root=root)
    gate.assert_exit(1, result, "a missing key must fail")
    gate.assert_contains(
        result.combined, "key `console.zzGateProbe.missing` is not a string", "R5 names it"
    )
    gate.log_pass("missing key caught")


def test_overlay_setting_destructive_is_caught(gate, tmp_path):
    gate.log_test("PLANT: an overlay that sets `destructive`, which the contract owns")
    _require_subject(gate)
    root = _copy_root(tmp_path)
    _write_overlay(root, _gap_overlay("repo push", destructive=False))
    result = _run(root=root)
    gate.assert_exit(1, result, "an overlay setting destructive must fail, whatever its value")
    gate.assert_contains(result.combined, "sets `destructive` at (root)", "R6 names it")
    gate.log_pass("destructive override caught")


def test_guessed_step_id_is_caught(gate, tmp_path):
    gate.log_test("PLANT: an overlay `emits` holding the package's guess `flush`")
    _require_subject(gate)
    root = _copy_root(tmp_path)
    ov = _gap_overlay("repo push")
    ov["steps"][0]["emits"] = ["flush"]
    _write_overlay(root, ov)
    result = _run(root=root)
    gate.assert_exit(1, result, "a guessed step id must fail")
    gate.assert_contains(result.combined, "`emits` names `flush`", "R3 names it")
    gate.log_pass("guessed id caught")


def test_track_c_overlay_reverted_to_predicted_steps_fails_r3(gate, tmp_path):
    """RA-TC control: a track C overlay put back to predicted step names is red under its own track's accept."""
    gate.log_test(
        "PLANT: repo up's overlay emits its step ids, the package's predicted names, under --family-track C"
    )
    _require_subject(gate)
    root = _copy_root(tmp_path)
    path = root / rac.OVERLAY_DIR_REL / rac.overlay_file_name("repo up")
    ov = json.loads(path.read_text(encoding="utf-8"))
    # The package named steps by what they draw (agent/programs/run-animations/package specs/commands/repo.fork.json: connect, flush, reflink, register) and left emits to be guessed from those names.
    guesses = [step["id"] for step in ov["steps"]]
    for step in ov["steps"]:
        step["emits"] = [step["id"]]
    path.write_text(json.dumps(ov, indent=2), encoding="utf-8")
    result = _run("--family-track", "C", root=root)
    gate.assert_exit(1, result, "a track C overlay on predicted names must fail its track")
    gate.assert_contains(result.combined, "(--family-track C)", "the scope is named")
    for name in guesses:
        gate.assert_contains(
            result.combined, "`emits` names `%s`, which no renet" % name, "R3 names %s" % name
        )
    gate.log_pass("track C reverted overlay caught")


def test_baseline_entry_no_longer_a_gap_fails_then_drains(gate, tmp_path):
    gate.log_test(
        "PLANT: a real verified overlay drains two baseline entries; stale fails, the write removes exactly them"
    )
    _require_subject(gate)
    root = _copy_root(tmp_path)
    r1_entry, r3_entry, where = _baseline_drain(gate, root)
    step_id = r3_entry[3:]
    ov = _gap_overlay(r1_entry[3:], status="verified")
    ov["steps"][0]["emits"] = [step_id]
    ov["source"] = {"files": [where]}
    _write_overlay(root, ov)
    baseline_path = root / rac.BASELINE_REL
    before = json.loads(baseline_path.read_text(encoding="utf-8"))["gaps"]
    result = _run(root=root)
    gate.assert_exit(1, result, "a baseline entry that is no longer a gap must fail")
    gate.assert_contains(result.combined, "STALE baseline", "named as stale")
    gate.assert_contains(result.combined, r1_entry, "the covered command is stale")
    gate.assert_contains(result.combined, r3_entry, "the claimed id is stale")
    result = _run("--write-baseline", root=root)
    gate.assert_exit(0, result, "the drain writes")
    after = json.loads(baseline_path.read_text(encoding="utf-8"))["gaps"]
    added = sorted(set(after) - set(before))
    removed = sorted(set(before) - set(after))
    if added or removed != sorted([r1_entry, r3_entry]):
        gate.log_fail("the drain changed the wrong set: added %s, removed %s" % (added, removed))
    result = _run(root=root)
    gate.assert_exit(0, result, "green after the drain")
    gate.log_pass("stale entry fails, drain removes exactly it, nothing added")


def test_write_baseline_refuses_growth(gate, tmp_path):
    gate.log_test("PLANT: --write-baseline over a NEW gap refuses rather than enshrining it")
    _require_subject(gate)
    root = _copy_root(tmp_path)
    dropped = _r1_entry(gate, root)
    baseline_path = root / rac.BASELINE_REL
    body = json.loads(baseline_path.read_text(encoding="utf-8"))
    body["gaps"].remove(dropped)
    baseline_path.write_text(json.dumps(body, indent=2), encoding="utf-8")
    result = _run("--write-baseline", root=root)
    gate.assert_exit(1, result, "a write that would grow the baseline must refuse")
    gate.assert_contains(result.combined, "+ " + dropped, "the addition is named")
    gate.log_pass("growth refused")


def test_empty_root_and_empty_filter_cannot_run(gate, tmp_path):
    gate.log_test("ANTI-VACUITY: an empty root and a filter selecting nothing are CANNOT RUN (77)")
    _require_subject(gate)
    result = _run(root=tmp_path)
    gate.assert_exit(77, result, "an empty root must refuse a verdict")
    gate.assert_contains(result.combined, "CANNOT RUN", "the refusal is named")
    result = _run("--only", "zz_no_such_group")
    gate.assert_exit(77, result, "an empty filter must refuse a verdict")
    gate.assert_contains(result.combined, "selects no animation leaf", "the empty filter is named")
    gate.log_pass("vacuous inputs refused")


def test_track_table_covers_every_family_once():
    """D8: each of the 12 families sits in exactly one track."""
    fams = [f for fs in rac.TRACK_FAMILIES.values() for f in fs]
    assert len(fams) == len(set(fams)) == 12


def test_the_scan_reads_a_file_that_names_no_timer_word_itself(tmp_path):
    """The scan blanks only the files that can hold a match. These three spell no `StepTimer`, `.Start` or `.Record`: one takes its timer from a helper, one calls through an alias, one declares the constant."""
    sources = {
        "pkg/a/timer.go": "package a\nfunc newTimer() *output.StepTimer { return nil }\n",
        "pkg/a/hold.go": "package a\nfunc x() { clock := newTimer(); run(clock) }\n",
        "pkg/a/call.go": 'package a\nfunc run() { clock.Start("step_one"); clock.Start(stepTwo) }\n',
        "pkg/a/names.go": 'package a\nconst stepTwo = "step_two"\n',
        "pkg/b/bind.go": "package b\nfunc y(timer *output.StepTimer) { use(deps{mark: timer.Record}) }\n",
        "pkg/c/alias.go": 'package c\nfunc z(d deps) { d.mark("step_three") }\n',
        "pkg/c/other.go": 'package c\nfunc w() { remark("no_step"); clockwork.Start("no_step") }\n',
    }
    for rel, text in sources.items():
        path = tmp_path / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
    found = spc.emitted_ids(str(tmp_path))
    assert sorted(found["ids"]) == ["step_one", "step_three", "step_two"]
    assert found["unresolved"] == []

"""Part 4 of the eight landing-pipeline fixes (operator ruling ASKED:2026-12-09T14:34Z, worklist item #5fdb441a).

- 4.2: the single-lease `land <id> --all` narrow run is cut to the landing gates (`worktree_land_run.landing_narrow`), as the batch's `Gates.selects` is, so it runs no clock or network gate and still runs a code gate.
- 4.3: a lease the blame confirmation clears of a red reached only through a global input (`land_delta.attribute`'s fallback to the full selection) is no longer red, while the lease red alone stays withheld.
- 4.4: a refused pending-tick row of no lease of the landing, or a refusal that is a standing judgement (owed live), no longer fails after-picks for the whole batch (/tmp/wn-owed/land-1242.log lines 32-39); a refused row of a lease of the batch withholds that lease only.

The landing cases run in the throwaway repository of test_dev_worktree_land_run.py.
"""

from __future__ import annotations

import json
import sys

from rediacc_ci.dev import land_confirm as lc
from rediacc_ci.dev import land_delta as ld
from rediacc_ci.dev import worktree_land_run as run
from rediacc_ci.tests import test_dev_worktree_land_run as fixture
from rediacc_ci.tests.test_dev_worktree_land_run import (
    _neutral_gates,
    _recorded_followups,
    repo,
)

# The fixture repository and the two autouse fixtures of its module, named here so pytest finds them in this module too.
SHARED_FIXTURES = (_neutral_gates, _recorded_followups, repo)


def _commit(repo, files, message):
    """Write `files` (new or tracked) into the fixture repository and commit them on live."""
    for name in files:
        (repo / name).parent.mkdir(parents=True, exist_ok=True)
        (repo / name).write_text(files[name])
    fixture.sh(repo, "add", "--", *files)
    fixture.live_commit(repo, files, message)


# ---- 4.2: the single-lease narrow run skips the landing's network and clock gates ----

NARROW_FAKE = """\
import json, sys
args = sys.argv[1:]
with open(%r, "a") as handle:
    handle.write(json.dumps(args) + "\\n")
if "--print" in args:
    print(json.dumps({"ids": ["check:clock", "check:code", "check:net"]}))
    sys.exit(0)
only = []
if "--only" in args:
    only = args[args.index("--only") + 1].split(",")
gates = [{"id": g, "status": "ok"} for g in only or ["check:clock", "check:code", "check:net"]]
print(json.dumps({"exitCode": 0, "gates": gates}, indent=2))
"""


def _narrow(tmp_path):
    log = tmp_path / "narrow.log"
    script = tmp_path / "narrow_fake.py"
    script.write_text(NARROW_FAKE % str(log))

    def runs():
        return [json.loads(line) for line in log.read_text().splitlines()] if log.exists() else []

    return "%s %s" % (sys.executable, script), runs


def _land_all(repo, sha, narrow):
    lines: list[str] = []
    plan = run.LandPlan(repo, "lease1", [], [sha], {sha: fixture.NONE_BOX})
    rc = run.land_all(
        plan,
        "d778",
        fixture.Calls(repo).steps(None),
        emit=lines.append,
        narrow=narrow,
        shard_check=fixture.NOOP_GATE,
        after=lambda _live, _me, **_kw: 0,
    )
    return rc, lines


def test_land_all_runs_no_clock_or_network_gate_and_still_runs_the_code_gate(
    repo, tmp_path, monkeypatch
):
    """RED before 4.2: the narrow command ran whole (`<narrow> --json`), so its clock and network gates ran in a landing. CONTROL: `check:code` is still run, base and after the picks."""
    narrow, runs = _narrow(tmp_path)
    fixture._carry_rules(repo, exempt=["check:clock"], kind="clock")
    doc = json.loads((repo / ".ci/policy/carry-exempt.json").read_text())
    doc["exempt"].append({"id": "check:net", "kind": "network"})
    _commit(repo, {".ci/policy/carry-exempt.json": json.dumps(doc)}, "chore: net")
    monkeypatch.setattr(run, "GATES", run.GateCommands("unused", narrow, receipts=""))
    sha = fixture.lease_commit(repo, {"code.txt": "b\n"}, fixture.NONE_BOX)
    rc, lines = _land_all(repo, sha, narrow)
    assert rc == 0, lines
    ran = [argv for argv in runs() if "--print" not in argv]
    assert len(ran) == 2, "one run over the base, one after the picks: %s" % ran
    for argv in ran:
        assert "--only" in argv, "RED: the narrow run was not cut to the landing gates: %s" % argv
        assert argv[argv.index("--only") + 1] == "check:code", argv
    assert any("a landing skips 2 network or clock gate(s)" in line for line in lines), lines


def test_land_all_with_every_narrow_gate_skipped_runs_nothing_and_reads_green(
    repo, tmp_path, monkeypatch
):
    narrow, runs = _narrow(tmp_path)
    exempt = [{"id": g, "kind": "clock"} for g in ("check:clock", "check:code", "check:net")]
    _commit(
        repo,
        {
            "scripts/ci-runner/gates.lock.json": "[]",
            ".ci/policy/carry-exempt.json": json.dumps({"schema": 1, "exempt": exempt}),
        },
        "chore: carry rules",
    )
    monkeypatch.setattr(run, "GATES", run.GateCommands("unused", narrow, receipts=""))
    sha = fixture.lease_commit(repo, {"code.txt": "b\n"}, fixture.NONE_BOX)
    rc, lines = _land_all(repo, sha, narrow)
    assert rc == 0, lines
    assert all("--print" in argv for argv in runs()), runs()
    assert any("the narrow set is empty after the landing skips" in line for line in lines), lines


def test_landing_narrow_with_an_unreadable_set_runs_the_narrow_command_whole(tmp_path):
    """A set that cannot be read runs more gates, never fewer, and says so."""
    lines: list[str] = []
    got = run.landing_narrow(
        tmp_path, "false", run.GateCommands("s", "o", receipts=""), lines.append
    )
    assert got == "false"
    assert any("named no set" in line for line in lines), lines


def test_control_landing_narrow_without_gates_is_the_narrow_command(tmp_path):
    assert run.landing_narrow(tmp_path, "touch x #", None, print) == "touch x #"
    assert not (tmp_path / "x").exists(), "nothing is run to read a set"


# ---- 4.3: a lease cleared of a global-input red is not red ----


class _Gates:
    def __init__(self, live, selects):
        self.live, self.selects = live, selects
        self.lines: list[str] = []
        self.emit = self.lines.append
        self.commands = run.GateCommands("s", "o")


class _Lock:
    def begin_check(self):
        return None

    def release(self):
        return None

    def take(self, _timeout):
        return ""


def test_a_lease_cleared_of_a_red_only_a_global_input_reaches_lands(tmp_path):
    """RED before 4.3: `check:shared` is reached by both leases only through a global input (no lease's own paths select it, so `attribute` falls back to the full selection). l2 is red alone and l1 green alone, so l1 is cleared, yet the re-settle read the unstripped fallback and l1 stayed red. CONTROL: l2 keeps the blame and stays red."""
    one, two = ld.Lease("l1", ("scripts/ci-runner/a.ts",)), ld.Lease("l2", ("package.json",))

    def selects(paths):
        return ("check:shared",) if paths else ()

    def own(_paths):
        return ()

    cycle = ld.Cycle(new_red=("check:shared",))
    first = ld.settle([one, two], cycle, selects, own=own)
    assert sorted(first.red) == ["l1", "l2"], "the blame before the confirmation"
    solos = {
        ("check:shared", "l1"): lc.Solo(lc.GREEN),
        ("check:shared", "l2"): lc.Solo(lc.RED),
    }
    gates = _Gates(tmp_path, selects)
    got = lc.confirm(
        gates,
        _Lock(),
        "0" * 40,
        [],
        [one, two],
        cycle,
        first,
        own,
        {},
        {},
        {},
        runner=lambda *_a: solos,
    )
    outcome = got[0]
    assert "l1" not in outcome.red, "RED: the cleared lease is still withheld: %s" % (outcome,)
    assert outcome.landed == ("l1",), outcome
    assert "l2" in outcome.red, "CONTROL: the lease red alone keeps its blame"
    areas = ld.group_areas(cycle.new_red, [one, two], got[2], {}, own=got[1])
    assert [a.leases for a in areas] == [("l2",)], "the repair brief names l2 alone"


def test_control_a_confirmation_that_clears_nobody_returns_the_runner_selection(tmp_path):
    one, two = ld.Lease("l1", ("a",)), ld.Lease("l2", ("b",))

    def selects(_paths):
        return ("check:shared",)

    cycle = ld.Cycle(new_red=("check:shared",))
    first = ld.settle([one, two], cycle, selects)
    solos = {(g, lease): lc.Solo(lc.GREEN) for g in ("check:shared",) for lease in ("l1", "l2")}
    outcome, own, chosen = lc.confirm(
        _Gates(tmp_path, selects),
        _Lock(),
        "0" * 40,
        [],
        [one, two],
        cycle,
        first,
        None,
        {},
        {},
        {},
        runner=lambda *_a: solos,
    )
    assert sorted(outcome.red) == ["l1", "l2"], "a combination keeps both"
    assert own is None
    assert chosen is selects


# ---- 4.4: a refused pending-tick row fails no batch it does not belong to ----

STANDING_ROW = (
    "  REFUSED  PLAN-console-audit-r2.md#043803fb done (agent 81e48f0539d5): the newest investigation "
    "(2026-12-08T12:30:46Z) records partial, owed live; re-investigate before a writer's tick applies (row kept)"
)
SUMMARY = "apply-ticks: 1 row(s): 0 ticked, 0 ready, 0 waiting, 0 closed, 1 refused, 0 judged short of a tick"


def _plant_worklist(repo, out, rc=1):
    """A committed stand-in for `worklist.py --apply-ticks`, printing `out` and exiting `rc`."""
    body = "import sys\nprint(%r)\nsys.exit(%d)\n" % (out, rc)
    _commit(repo, {".claude/hooks/stop/worklist.py": body}, "chore: apply-ticks fake")


def _lead_lease(repo, lease_id, files, agent=""):
    sha = fixture.new_lease_commit(repo, files, fixture.NONE_BOX)
    calls = fixture.Calls(repo)
    plan = run.LandPlan(repo, lease_id, [], [sha], {sha: fixture.NONE_BOX})
    return run.BatchLease(plan, calls.steps(), agent, ()), calls


def test_a_batch_of_lead_leases_is_not_failed_by_a_standing_refused_row(repo):
    """RED before 4.4 (land-1242): the batch's leases name no writer, so `agent` was an empty tuple, read as no landing at all, and the verb's rc 1 for a row of agent 81e48f0539d5 refused as owed live failed after-picks: no lease was review-committed or collected."""
    _plant_worklist(repo, STANDING_ROW + "\n" + SUMMARY)
    made = [_lead_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2)]
    rc, lines = fixture.land_batch([m[0] for m in made], after=run.after_picks)
    assert not any(line.startswith("step after-picks rc=1") for line in lines), lines
    assert all(m[1].ran == fixture.FULL for m in made), lines
    kept = [line for line in lines if line.startswith("kept: ")]
    assert len(kept) == 1, lines
    assert "PLAN-console-audit-r2.md#043803fb" in kept[0]
    assert "standing judgement" in kept[0]
    assert rc == 0, lines


def test_control_a_refused_row_of_one_batch_writer_withholds_that_lease_only(repo):
    row = "  REFUSED  PLAN-x.md#22222222 done (agent a30fdb2f0e71): --plan-tick rc=1: refused"
    _plant_worklist(repo, row + "\n" + SUMMARY)
    one = _lead_lease(repo, "l1", {"f1.txt": "x\n"}, agent="agent-of-l1")
    two = _lead_lease(repo, "l2", {"f2.txt": "x\n"}, agent="ada00a30fdb2f0e71")
    rc, lines = fixture.land_batch([one[0], two[0]], after=run.after_picks)
    assert rc == 1, lines
    assert one[1].ran == fixture.FULL, "the other lease is review-committed and collected"
    assert two[1].ran == ["judge"], "the lease whose writer's row was refused is withheld"
    assert any(line.startswith("withheld: lease l2:") for line in lines), lines
    assert "1 failed after the check (l2)" in lines[-1], lines


def test_a_standing_refusal_of_this_leases_own_writer_does_not_fail_land_all(tmp_path):
    fixture.fake_apply_ticks(tmp_path, STANDING_ROW + "\n" + SUMMARY, 1)
    lines: list[str] = []
    rc = run.after_picks(
        tmp_path,
        "d778",
        emit=lines.append,
        shard_check=fixture.NOOP_GATE,
        agent=("a0ea081e48f0539d5",),
    )
    assert rc == 0, lines
    assert any(line.startswith("kept: 1 refused tick row(s)") for line in lines), lines


def test_control_the_standalone_after_picks_with_no_agent_keeps_the_verbs_exit(tmp_path):
    fixture.fake_apply_ticks(tmp_path, STANDING_ROW + "\n" + SUMMARY, 1)
    lines: list[str] = []
    rc = run.after_picks(tmp_path, "d778", emit=lines.append, shard_check=fixture.NOOP_GATE)
    assert rc == 1, lines


# ---- LS9 (PLAN-land-queue-speed.md): a single-lease landing selects from the lease's own paths ----


def test_land_all_selects_the_narrow_set_from_the_lease_paths_alone(repo, tmp_path, monkeypatch):
    """RED before LS9: the selection ran `<narrow> --print --json` with no paths, so `--narrow` read every commit since the last ci:quick receipt (374 gates for a two-file lease on 2026-12-19)."""
    narrow, runs = _narrow(tmp_path)
    monkeypatch.setattr(run, "GATES", run.GateCommands("unused", narrow, receipts=""))
    sha = fixture.lease_commit(repo, {"code.txt": "b\n"}, fixture.NONE_BOX)
    rc, lines = _land_all(repo, sha, narrow)
    assert rc == 0, lines
    selects = [argv for argv in runs() if "--print" in argv]
    assert selects, runs()
    for argv in selects:
        assert "--touched" in argv, argv
        assert argv[argv.index("--paths") + 1 :] == ["code.txt"], argv


def test_landing_narrow_with_no_gate_filter_returns_the_command_with_or_without_the_lease_paths(
    tmp_path,
):
    assert run.landing_narrow(tmp_path, "touch x #", None, print) == "touch x #"
    assert (
        run.landing_narrow(tmp_path, "npm run ci -- --narrow", None, print, ["a b.txt", "c.py"])
        == "npm run ci -- --narrow --touched --paths 'a b.txt' c.py"
    )


def test_json_command_keeps_json_ahead_of_paths_already_in_the_command():
    assert run.json_command("n --narrow --touched --paths a.py b.py") == (
        "n --narrow --touched --json --paths a.py b.py"
    )
    assert run.json_command("n --narrow") == "n --narrow --json"


def test_a_failed_selection_still_runs_over_the_lease_paths(tmp_path):
    """Review bc63d27b.1: a selection that names no set returned the bare narrow, which reads every commit since the last receipt."""
    lines: list[str] = []
    got = run.landing_narrow(
        tmp_path, "false", run.GateCommands("s", "o", receipts=""), lines.append, ["a.py"]
    )
    assert got == "false --touched --paths a.py"
    assert any("named no set" in line for line in lines), lines

"""`worklist.py --apply-ticks` over submodule landings, dry-run parity and `present` pointers (Plan-Box: none -- apply-ticks defect, 2026-12-02).

The defect: a dry run reported 8 rows READY and `--write` refused all 8, each with "--plan-investigate rc=2: the note carries N citation(s) that do not resolve". Every refused row was a box whose work landed in a submodule, and the note cited the submodule's landed sha, which check:ci-plan-citations resolves only in the console repo. A `present` row naming a bare ancestor sha in its close line was refused for "1 pointer(s); at least 2 are required".

Each case below has a control that differs by one planted fact.

Since PLAN-box-lease-binding.md BB5 a row with landed commits goes through the landing judge before `--plan-tick`; every case here answers it with the stub `claude` of test_wl_box_judge_verb.py (a `tick` anchored on the first added line of the diff unless the case says otherwise), so no case spends a token.
"""

from __future__ import annotations

import json
import pathlib
import re
import sys

import pytest

from rediacc_hooks.tests import test_wl_box_judge_verb as judgefix
from rediacc_hooks.tests import wlfix

PB = wlfix.import_wl("wl_planbox")
PR = wlfix.import_wl("wl_planrec")
ME = wlfix.ME
SUB = "private/acct"

PLAN_TEXT = (
    "# PLAN\nStatus: approved\nOwner: deadbeef\nDepends-On: no-dep -- x\nPriority: P2 -- s\n"
    "Concurrency: parallel\nOwns: src/**, private/acct/src/**\n\n## Boxes\n- [ ] O1 an open box sits here\n"
    "  Accept: npm run check:fixture-gate\n"
)


@pytest.fixture(autouse=True)
def judge_stub(wl):
    """The stub `claude` the landing judge calls (test_wl_box_judge_verb.STUB), first on PATH."""
    bindir = wl.base / "stubbin"
    bindir.mkdir(parents=True, exist_ok=True)
    script = bindir / "claude"
    script.write_text(judgefix.STUB, encoding="utf-8")
    script.chmod(0o755)
    wl.env["PATH"] = "%s:%s:/usr/bin:/bin" % (bindir, pathlib.Path(sys.executable).parent)
    wl.env["STUB_COUNT"] = str(wl.base / "stub-calls")
    return wl.base / "stub-calls"


def seed(wl, gate=False):
    wl.reg_repo()
    plan = wl.proj / "agent" / "plans" / "PLAN-fx.md"
    plan.parent.mkdir(parents=True, exist_ok=True)
    plan.write_text(PLAN_TEXT, encoding="utf-8")
    (wl.proj / ".ci" / "config").mkdir(parents=True, exist_ok=True)
    (wl.proj / ".ci" / "config" / "plan-boxes.json").write_text(
        json.dumps({"plans": {}}), encoding="utf-8"
    )
    if gate:
        # A key in package.json that `npm run ci` never reaches: `resolve` alone accepts it, the record verb does not.
        (wl.proj / "package.json").write_text(
            json.dumps({"scripts": {"check:fixture-gate": "true"}}), encoding="utf-8"
        )
    wl.git("add", "-A")
    wl.git("commit", "-qm", "chore: seed plan")
    return PR.open_boxes(plan.read_text(encoding="utf-8"))[0][3]


def short(sha):
    """The shortest form of at least ten characters that holds a letter: a run of digits alone reads as a number, never as a commit, and about one id in a hundred begins with ten digits."""
    return next(sha[:n] for n in range(10, 41) if not sha[:n].isdigit())


def sgit(wl, *args):
    return wl.git("-C", SUB, *args)


def seed_submodule(wl):
    """A real submodule at private/acct (`.gitmodules` and a gitlink), cloned from a sibling origin repo."""
    origin = wl.proj.parent / "acct-origin"
    origin.mkdir(parents=True)
    for args in (
        ("init", "-q", "-b", "main"),
        ("config", "user.email", "t@t"),
        ("config", "user.name", "t"),
    ):
        wl.git("-C", str(origin), *args)
    (origin / "README.md").write_text("acct\n", encoding="utf-8")
    wl.git("-C", str(origin), "add", "-A")
    wl.git("-C", str(origin), "commit", "-qm", "chore: acct base")
    added = wl.git("-c", "protocol.file.allow=always", "submodule", "add", "-q", str(origin), SUB)
    assert added.returncode == 0, added.stderr
    sgit(wl, "config", "user.email", "t@t")
    sgit(wl, "config", "user.name", "t")
    wl.git("commit", "-qm", "chore: add the acct submodule")


def lease_then_land(_wl, git, path):
    """A lease commit on a side branch, landed on main with `cherry-pick -x`; returns (lease sha, landed sha)."""
    git("switch", "-q", "-c", "lease")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("work\n", encoding="utf-8")
    git("add", "-A")
    git("commit", "-qm", "feat: lease work")
    lease = git("rev-parse", "HEAD").stdout.strip()
    git("switch", "-q", "main")
    assert git("cherry-pick", "-x", lease).returncode == 0
    return lease, git("rev-parse", "HEAD").stdout.strip()


def queue(wl, sig, agent, state="done", commits="-", close="nothing"):
    rows = PB.parse_tick(
        "Report.\nFLOOR verify-changed rc=0\nRED-FIRST none -- fixture\n\nTICK PLAN-fx.md#%s %s commits=%s landed=all owed=-\n  close: %s\n"
        % (sig, state, commits, close)
    )
    return PB.queue_ticks(wl.proj, ME, agent, rows, "x")[0]


def plan_text(wl):
    return (wl.proj / "agent" / "plans" / "PLAN-fx.md").read_text(encoding="utf-8")


def test_submodule_landed_tick_cites_the_console_gitlink_commit(wl):
    sig = seed(wl)
    seed_submodule(wl)
    wl.git("branch", "-M", "main")
    lease, landed = lease_then_land(
        wl, lambda *a: sgit(wl, *a), wl.proj / SUB / "src" / "feature.ts"
    )
    row = queue(wl, sig, "a00000000000000c1", commits=short(lease))
    # Landed in the submodule, but no console commit moves the gitlink to it yet: nothing in the console can cite it, so the row waits.
    verdict, detail, _picks = PB.readiness(wl.proj, row)
    assert verdict == "waiting", (verdict, detail)
    assert "gitlink" in detail, detail
    assert PB.gitlink_commit(wl.proj, SUB, landed) is None
    wl.git("add", SUB)
    wl.git("commit", "-qm", "feat(submodules): bump acct")
    bump = wl.git("rev-parse", "HEAD").stdout.strip()
    assert PB.gitlink_commit(wl.proj, SUB, landed) == bump
    verdict, detail, picks = PB.readiness(wl.proj, row)
    assert (verdict, picks) == ("ready", [(SUB, landed)]), (verdict, detail)
    dry = wl.cli("--apply-ticks", ME)
    assert dry.rc == 0, (dry.out, dry.err)
    assert "READY" in dry.out, dry.out
    assert "REFUSED" not in dry.out, dry.out
    assert "commit:%s" % bump[:12] in dry.out, dry.out
    got = wl.cli("--apply-ticks", ME, "--write")
    assert got.rc == 0, (got.out, got.err)
    assert "1 ticked" in got.out, got.out
    text = plan_text(wl)
    assert "- [x] O1" in text, text
    assert "commit:%s" % bump[:12] in text, text
    # The submodule's own sha is never written in a form the citation gate reads as an object.
    assert landed[:9] not in text, text
    assert PB.pending_rows(wl.proj, ME) == []


def test_control_a_later_gitlink_bump_does_not_replace_the_first_one_that_holds_the_sha(wl):
    seed(wl)
    seed_submodule(wl)
    wl.git("branch", "-M", "main")
    _lease, landed = lease_then_land(
        wl, lambda *a: sgit(wl, *a), wl.proj / SUB / "src" / "feature.ts"
    )
    wl.git("add", SUB)
    wl.git("commit", "-qm", "feat(submodules): bump acct")
    first = wl.git("rev-parse", "HEAD").stdout.strip()
    (wl.proj / SUB / "later.txt").write_text("later\n", encoding="utf-8")
    sgit(wl, "add", "-A")
    sgit(wl, "commit", "-qm", "feat: later")
    wl.git("add", SUB)
    wl.git("commit", "-qm", "feat(submodules): bump acct again")
    assert PB.gitlink_commit(wl.proj, SUB, landed) == first
    assert PB.gitlink_commit(wl.proj, SUB, landed) != wl.git("rev-parse", "HEAD").stdout.strip()


def test_control_console_only_landing_cites_the_landed_console_commit(wl):
    sig = seed(wl)
    wl.git("branch", "-M", "main")
    lease, landed = lease_then_land(wl, wl.git, wl.proj / "src" / "work.txt")
    queue(wl, sig, "a00000000000000c2", commits=short(lease))
    dry = wl.cli("--apply-ticks", ME)
    assert dry.rc == 0, (dry.out, dry.err)
    assert "READY" in dry.out, dry.out
    got = wl.cli("--apply-ticks", ME, "--write")
    assert got.rc == 0, (got.out, got.err)
    assert "1 ticked" in got.out, got.out
    assert "commit:%s" % landed[:12] in plan_text(wl)


def test_dry_run_reports_refused_when_the_write_would_refuse(wl):
    sig = seed(wl)
    # Nothing checkable in the close line and no commit: one pointer kind (plan:), which the record verb refuses.
    queue(wl, sig, "a00000000000000c3", state="present")
    dry = wl.cli("--apply-ticks", ME)
    assert "REFUSED" in dry.out, dry.out
    assert "READY" not in dry.out, dry.out
    assert re.search(r"rc=2: .*pointer", dry.out), dry.out
    assert "0 ready" in dry.out, dry.out
    assert "1 refused" in dry.out, dry.out
    got = wl.cli("--apply-ticks", ME, "--write")
    assert got.rc == 1, (got.out, got.err)
    assert "- [ ] O1" in plan_text(wl)
    assert len(PB.pending_rows(wl.proj, ME)) == 1


def test_present_tick_naming_a_bare_ancestor_sha_gets_a_second_pointer(wl):
    sig = seed(wl)
    head = wl.git("rev-parse", "HEAD").stdout.strip()
    queue(
        wl,
        sig,
        "a00000000000000c4",
        state="present",
        close="the box is held at %s (an ancestor of HEAD), box #%s" % (short(head), sig),
    )
    dry = wl.cli("--apply-ticks", ME)
    assert "READY" in dry.out, dry.out
    got = wl.cli("--apply-ticks", ME, "--write")
    assert got.rc == 0, (got.out, got.err)
    assert "commit:%s" % short(head) in plan_text(wl)


def test_control_a_close_sha_head_does_not_reach_adds_no_pointer(wl):
    sig = seed(wl)
    wl.git("switch", "-q", "-c", "side")
    (wl.proj / "side.txt").write_text("s\n", encoding="utf-8")
    wl.git("add", "-A")
    wl.git("commit", "-qm", "feat: side")
    side = wl.git("rev-parse", "HEAD").stdout.strip()
    wl.git("switch", "-q", "-")
    queue(wl, sig, "a00000000000000c5", state="present", close="held at %s" % short(side))
    dry = wl.cli("--apply-ticks", ME)
    assert "REFUSED" in dry.out, dry.out
    assert short(side) not in plan_text(wl)


def test_an_accept_gate_npm_run_ci_never_reaches_is_dropped_not_fatal(wl):
    """The pointer pre-check uses the record verb's resolver, so a `gate:` the verb would refuse never sinks a row that has two good kinds without it."""
    sig = seed(wl, gate=True)
    wl.git("branch", "-M", "main")
    lease, landed = lease_then_land(wl, wl.git, wl.proj / "src" / "work.txt")
    queue(wl, sig, "a00000000000000c6", commits=short(lease))
    got = wl.cli("--apply-ticks", ME, "--write")
    assert got.rc == 0, (got.out, got.err)
    assert "1 ticked" in got.out, got.out
    text = plan_text(wl)
    assert "commit:%s" % landed[:12] in text, text
    assert "gate:check:fixture-gate" not in text, text


def test_repo_colon_sha_commit_resolves_in_the_named_submodule(wl):
    """A writer's `private/acct:<sha>` (and `acct:<sha>`) resolves in that repository and cites the console gitlink commit; a wrong repo prefix stays unknown."""
    sig = seed(wl)
    seed_submodule(wl)
    wl.git("branch", "-M", "main")
    lease, landed = lease_then_land(
        wl, lambda *a: sgit(wl, *a), wl.proj / SUB / "src" / "feature.ts"
    )
    wl.git("add", SUB)
    wl.git("commit", "-qm", "feat(submodules): bump acct")
    bump = wl.git("rev-parse", "HEAD").stdout.strip()
    assert PB.landing_of(wl.proj, "%s:%s" % (SUB, short(lease))) == (SUB, landed)
    assert PB.landing_of(wl.proj, "acct:%s" % short(lease)) == (SUB, landed)
    assert PB.landing_of(wl.proj, "private/other:%s" % short(lease)) == (None, None)
    row = queue(wl, sig, "a00000000000000c7", commits="%s:%s" % (SUB, short(lease)))
    verdict, detail, picks = PB.readiness(wl.proj, row)
    assert (verdict, picks) == ("ready", [(SUB, landed)]), (verdict, detail)
    got = wl.cli("--apply-ticks", ME, "--write")
    assert got.rc == 0, (got.out, got.err)
    assert "commit:%s" % bump[:12] in plan_text(wl)


def test_a_landed_row_the_judge_calls_not_done_is_not_ticked_and_is_retired(wl):
    """BB5: a writer's TICK line with landed commits never ticks on its own; the judge's `not-done` writes an `absent` row and an item, and the row leaves the queue."""
    sig = seed(wl)
    wl.git("branch", "-M", "main")
    lease, _landed = lease_then_land(wl, wl.git, wl.proj / "src" / "work.txt")
    queue(wl, sig, "a00000000000000c8", commits=short(lease))
    wl.env["STUB_VERDICT"] = "not-done"
    got = wl.cli("--apply-ticks", ME, "--write")
    assert got.rc == 0, (got.out, got.err)
    assert "judge not-done" in got.out, got.out
    assert "1 judged short of a tick" in got.out, got.out
    assert "0 ticked" in got.out, got.out
    assert "- [ ] O1" in plan_text(wl)
    assert PB.pending_rows(wl.proj, ME) == []
    assert [r["verdict"] for r in PR.read_investigations(wl.proj)] == ["absent"]


def test_control_an_unjudged_landed_row_is_kept_and_writes_nothing(wl):
    sig = seed(wl)
    wl.git("branch", "-M", "main")
    lease, _landed = lease_then_land(wl, wl.git, wl.proj / "src" / "work.txt")
    queue(wl, sig, "a00000000000000c9", commits=short(lease))
    wl.env["STUB_VERDICT"] = "invalid"
    got = wl.cli("--apply-ticks", ME, "--write")
    assert got.rc == 0, (got.out, got.err)
    assert "WAIT" in got.out, got.out
    assert "- [ ] O1" in plan_text(wl)
    assert len(PB.pending_rows(wl.proj, ME)) == 1
    assert PR.read_investigations(wl.proj) == []


def test_a_row_with_no_commit_never_calls_the_judge(wl, judge_stub):
    sig = seed(wl)
    head = wl.git("rev-parse", "HEAD").stdout.strip()
    queue(
        wl,
        sig,
        "a00000000000000ca",
        state="present",
        close="held at %s, box #%s" % (short(head), sig),
    )
    got = wl.cli("--apply-ticks", ME, "--write")
    assert got.rc == 0, (got.out, got.err)
    assert "1 ticked" in got.out, got.out
    assert not judge_stub.exists(), "a row with no landed commit went to the judge"

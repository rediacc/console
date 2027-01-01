"""`worklist.py --box-judge`, the landing judge verb (agent/plans/PLAN-box-lease-binding.md D4, box BB5).

The verb judges a landed box with `wl_boxjudge` and writes the verdict through the existing verbs only: a `tick` is one `--plan-tick ... --investigate present` call, a `partial` is progress rows plus a `partial` investigation row, a `not-done` is an `absent` row plus one worklist item, and `unjudged` writes nothing. Every model call is a stub `claude` on PATH that answers from the prompt it is given; no case spends a token.

Control: the tick sent as a plain `--plan-tick` after a late `partial` row is refused by Clause 1, which is why the verb writes the row and the tick in one `--investigate present` call.
"""

from __future__ import annotations

import json
import pathlib
import sys

import pytest

from rediacc_hooks.tests import wlfix

BA = wlfix.import_wl("wl_boxaudit")
PB = wlfix.import_wl("wl_planbox")
PR = wlfix.import_wl("wl_planrec")
ME = wlfix.ME
REL = "agent/plans/PLAN-fx.md"

# Answers from the prompt: the first `+` line of the supplied diff is every met clause's anchor, so a `met` clause always anchors inside the diff the verb built. STUB_VERDICT picks the verdict (`invalid` answers outside the schema); STUB_CLAUSES names the clauses, STUB_UNMET the ones answered unmet.
STUB = r"""#!/usr/bin/env python3
import json, os, re, sys
prompt = sys.stdin.read()
count = os.environ.get("STUB_COUNT")
if count:
    with open(count, "a") as fh:
        fh.write("call\n")
anchor, path, line = "", None, 0
for raw in prompt.splitlines():
    if raw.startswith("+++ b/"):
        path = raw[6:].strip()
        continue
    m = re.match(r"^@@ -\d+(?:,\d+)? \+(\d+)", raw)
    if m:
        line = int(m.group(1))
        continue
    if path and line:
        if raw.startswith("+") and not raw.startswith("+++"):
            anchor = "%s:%d" % (path, line)
            break
        if raw.startswith(" "):
            line += 1
verdict = os.environ.get("STUB_VERDICT", "tick")
unmet = set(filter(None, os.environ.get("STUB_UNMET", "").split(",")))
clauses = [
    {"clause": c, "state": "unmet" if c in unmet else "met", "anchor": "" if c in unmet else anchor}
    for c in os.environ.get("STUB_CLAUSES", "box").split(",")
]
answer = {"verdict": verdict, "clauses": clauses, "remaining": ", ".join(sorted(unmet)), "note": "stub verdict %s" % verdict, "owed": "code"}
if verdict == "invalid":
    answer = {"verdict": "maybe"}
print(json.dumps({"is_error": False, "total_cost_usd": 0.01, "structured_output": answer}))
"""


def plan_text(accept="`true` rc 0", tag="writer", body="add the greeting to src/app.py."):
    return (
        "# PLAN\nStatus: approved\nOwner: deadbeef\nDepends-On: no-dep -- x\nPriority: P2 -- s\n"
        "Concurrency: parallel\nOwns: src/**\n\n## Boxes\n"
        "- [ ] O1 [%s] %s Accept: %s.\n" % (tag, body, accept)
    )


@pytest.fixture(autouse=True)
def stub(wl):
    bindir = wl.base / "stubbin"
    bindir.mkdir(parents=True, exist_ok=True)
    script = bindir / "claude"
    script.write_text(STUB, encoding="utf-8")
    script.chmod(0o755)
    wl.env["PATH"] = "%s:%s:/usr/bin:/bin" % (bindir, pathlib.Path(sys.executable).parent)
    wl.env["STUB_COUNT"] = str(wl.base / "stub-calls")
    return wl.base / "stub-calls"


def seed(wl, accept="`true` rc 0", **box):
    wl.reg_repo()
    plan = wl.proj / REL
    plan.parent.mkdir(parents=True, exist_ok=True)
    plan.write_text(plan_text(accept, **box), encoding="utf-8")
    (wl.proj / ".ci" / "config").mkdir(parents=True, exist_ok=True)
    (wl.proj / ".ci" / "config" / "plan-boxes.json").write_text(
        json.dumps({"plans": {}}), encoding="utf-8"
    )
    (wl.proj / "src").mkdir(parents=True, exist_ok=True)
    (wl.proj / "src" / "app.py").write_text("def main():\n    return 0\n", encoding="utf-8")
    wl.git("add", "-A")
    wl.git("commit", "-qm", "chore: seed plan")
    return PR.open_boxes(plan.read_text(encoding="utf-8"))[0][3]


def land(wl, sig, clauses="all"):
    """One landed commit serving the box, its trailer naming it; returns its sha."""
    (wl.proj / "src" / "app.py").write_text(
        "def main():\n    print('hello')\n    return 0\n", encoding="utf-8"
    )
    wl.git("add", "-A")
    wl.git("commit", "-qm", "feat: greet\n\nPlan-Box: PLAN-fx.md#%s clauses=%s" % (sig, clauses))
    return wl.git("rev-parse", "HEAD").stdout.strip()


def investigations(wl, sig):
    return [r for r in PR.read_investigations(wl.proj) if r.get("sig") == sig]


def is_open(wl):
    return "- [ ] O1" in (wl.proj / REL).read_text(encoding="utf-8")


def late_partial(wl, sig, landed):
    """The remedy `plan-box-owed` used to print: a `partial` row written AFTER the landing, with HEAD already past the landed commit (the review or record commit a landing makes next), so the row's head is a commit the landed one does not descend from."""
    (wl.proj / "later.txt").write_text("later\n", encoding="utf-8")
    wl.git("add", "-A")
    wl.git("commit", "-qm", "chore: a record commit after the landing")
    got = wl.cli(
        "--plan-investigate",
        ME,
        REL,
        sig,
        "partial",
        "--owed",
        "code",
        "commit:%s" % landed[:12],
        "fileline:src/app.py:1",
        "--",
        "late partial row written after the landing, citing the landed commit",
        "--write",
    )
    assert got.rc == 0, (got.out, got.err)


def test_tick_writes_one_present_row_and_the_tick_past_a_late_partial(wl):
    sig = seed(wl)
    landed = land(wl, sig)
    late_partial(wl, sig, landed)
    got = wl.cli("--box-judge", ME, REL, sig, "--write")
    assert got.rc == 0, (got.out, got.err)
    assert "judge tick" in got.out, got.out
    assert not is_open(wl), got.out
    rows = investigations(wl, sig)
    assert [r["verdict"] for r in rows] == ["partial", "present"], rows
    assert ["commit", landed[:12]] in rows[-1]["pointers"], rows[-1]
    text = (wl.proj / REL).read_text(encoding="utf-8")
    assert "box judge tick: landed commit:%s" % landed[:12] in text, text
    assert "accept: 1 command(s) rc 0" in text, text


def test_control_a_plain_plan_tick_after_the_late_partial_is_refused_by_clause_1(wl):
    sig = seed(wl)
    landed = land(wl, sig)
    late_partial(wl, sig, landed)
    got = wl.cli(
        "--plan-tick", ME, REL, sig, "commit:%s landed and judged" % landed[:12], "--write"
    )
    assert got.rc == 2, (got.rc, got.out, got.err)
    assert "CLAUSE 1" in got.err, got.err
    assert is_open(wl)


def test_partial_writes_progress_rows_and_a_partial_row_and_leaves_the_box_open(wl):
    sig = seed(wl)
    defined = wl.cli(
        "--box-clauses", ME, REL, sig, "C1 [code] the greeting", "C2 [code] the docs", "--write"
    )
    assert defined.rc == 0, (defined.out, defined.err)
    landed = land(wl, sig, clauses="C1")
    wl.env.update(STUB_VERDICT="partial", STUB_CLAUSES="C1,C2", STUB_UNMET="C2")
    got = wl.cli("--box-judge", ME, REL, sig, "--write")
    assert got.rc == 0, (got.out, got.err)
    assert "judge partial" in got.out, got.out
    assert is_open(wl)
    state = PB.box_state(wl.proj, REL, sig)
    assert state.get("C1", (None,))[0] == "landed", state
    assert "C2" not in state, state
    rows = investigations(wl, sig)
    assert [r["verdict"] for r in rows] == ["partial"], rows
    assert rows[0]["owed"] == "code", rows[0]
    bound = BA.bindings(wl.proj, use_cache=False).get((REL, sig))
    assert bound, bound
    assert bound["state"] == BA.JUDGED_PARTIAL, bound
    assert bound["landed"] == [landed], bound


V2_BODY = (
    "Suite 17 with W5 on two free workers and a Ceph set that is not the live cluster on 21-23."
)
V2_ACCEPT = "`true` rc 0 against a k8s and Ceph e2e env, the suite not skipped"


def test_a_live_tagged_box_with_an_unmet_clause_owes_live(wl):
    """Box V2 of PLAN-csi-staging-redesign: every unmet clause is a fleet run, the model said `code` (defect #b3274115)."""
    sig = seed(wl, V2_ACCEPT, tag="live", body=V2_BODY)
    defined = wl.cli(
        "--box-clauses",
        ME,
        REL,
        sig,
        "C1 [code] the greeting",
        "C2 [live] the suite run",
        "--write",
    )
    assert defined.rc == 0, (defined.out, defined.err)
    land(wl, sig, clauses="C1")
    wl.env.update(STUB_VERDICT="partial", STUB_CLAUSES="C1,C2", STUB_UNMET="C2")
    got = wl.cli("--box-judge", ME, REL, sig, "--write")
    assert got.rc == 0, (got.out, got.err)
    rows = investigations(wl, sig)
    assert [r["owed"] for r in rows] == ["live"], rows


def test_control_a_writer_box_with_an_unmet_code_clause_still_owes_code(wl):
    sig = seed(wl)
    defined = wl.cli(
        "--box-clauses", ME, REL, sig, "C1 [code] the greeting", "C2 [code] the docs", "--write"
    )
    assert defined.rc == 0, (defined.out, defined.err)
    land(wl, sig, clauses="C1")
    wl.env.update(STUB_VERDICT="partial", STUB_CLAUSES="C1,C2", STUB_UNMET="C2")
    got = wl.cli("--box-judge", ME, REL, sig, "--write")
    assert got.rc == 0, (got.out, got.err)
    assert [r["owed"] for r in investigations(wl, sig)] == ["code"]


def test_not_done_writes_an_absent_row_and_one_item(wl):
    sig = seed(wl)
    land(wl, sig)
    wl.env["STUB_VERDICT"] = "not-done"
    got = wl.cli("--box-judge", ME, REL, sig, "--write")
    assert got.rc == 0, (got.out, got.err)
    assert is_open(wl)
    rows = investigations(wl, sig)
    assert [r["verdict"] for r in rows] == ["absent"], rows
    items = [line for line in wl.wl_events().splitlines() if "box judge:" in line]
    assert len(items) == 1, wl.wl_events()
    assert "PLAN-fx.md#%s" % sig in items[0], items[0]
    assert (REL, sig) not in BA.bindings(wl.proj, use_cache=False)


def test_unjudged_writes_nothing_and_exits_0(wl):
    sig = seed(wl)
    land(wl, sig)
    wl.env["STUB_VERDICT"] = "invalid"
    got = wl.cli("--box-judge", ME, REL, sig, "--write")
    assert got.rc == 0, (got.out, got.err)
    assert "judge unjudged" in got.out, got.out
    assert "retry: worklist.py --box-judge" in got.out, got.out
    assert is_open(wl)
    assert investigations(wl, sig) == []
    assert PB.read_progress(wl.proj) == []


def test_a_dry_run_writes_nothing(wl):
    sig = seed(wl)
    land(wl, sig)
    got = wl.cli("--box-judge", ME, REL, sig)
    assert got.rc == 0, (got.out, got.err)
    assert "judge tick" in got.out, got.out
    assert "would run worklist.py --plan-tick" in got.out, got.out
    assert is_open(wl)
    assert investigations(wl, sig) == []


def test_a_red_accept_keeps_a_tick_answer_open(wl):
    sig = seed(wl, accept="`false` rc 0")
    land(wl, sig)
    got = wl.cli("--box-judge", ME, REL, sig, "--write")
    assert got.rc == 0, (got.out, got.err)
    assert "judge partial" in got.out, got.out
    assert "accept `false` rc 1" in got.out, got.out
    assert is_open(wl)


def test_landed_lists_then_judges_every_landed_awaiting_tick_box_and_caches(wl, stub):
    sig = seed(wl)
    land(wl, sig)
    listed = wl.cli("--box-judge", ME)
    assert listed.rc == 0, (listed.out, listed.err)
    assert "1 box(es) landed and awaiting a tick" in listed.out, listed.out
    assert "PLAN-fx.md#%s" % sig in listed.out, listed.out
    assert not stub.exists(), "the bare listing called the model"
    dry = wl.cli("--box-judge", ME, "--landed")
    assert dry.rc == 0, (dry.out, dry.err)
    got = wl.cli("--box-judge", ME, "--landed", "--write")
    assert got.rc == 0, (got.out, got.err)
    assert "1 tick" in got.out, got.out
    assert "cached" in got.out, got.out
    assert stub.read_text().count("call") == 1, (
        "the write judged again instead of reading the cache"
    )
    assert not is_open(wl)
    again = wl.cli("--box-judge", ME)
    assert "0 box(es) landed" in again.out, again.out


def _landing_row(wl, sig, landed, note):
    """A `partial` row carrying `note`, appended with HEAD past the landed commit, as the land step's follow-up wrote it."""
    (wl.proj / "later.txt").write_text("later\n", encoding="utf-8")
    wl.git("add", "-A")
    wl.git("commit", "-qm", "chore: the record commit after the landing")
    got = wl.cli(
        "--plan-investigate",
        ME,
        REL,
        sig,
        "partial",
        "--owed",
        "code",
        "commit:%s" % landed[:12],
        "plan:%s" % REL,
        "--",
        note,
        "--write",
    )
    assert got.rc == 0, (got.out, got.err)


def test_landed_picks_a_box_whose_only_row_the_land_step_wrote_unread(wl):
    """The land step's "recorded by land at <sha>, not read" row is no judgment: `--box-judge --landed` still picks the box."""
    sig = seed(wl)
    landed = land(wl, sig)
    _landing_row(
        wl,
        sig,
        landed,
        "post-landing: box %s has landed work in %s and no investigation row; "
        "recorded by land at %s, not read" % (sig, landed[:12], landed[:12]),
    )
    dry = wl.cli("--box-judge", ME, "--landed")
    assert dry.rc == 0, (dry.out, dry.err)
    assert "box-judge: 1 box(es) (dry run)" in dry.out, dry.out
    assert "PLAN-fx.md#%s" % sig in dry.out, dry.out


def test_control_landed_skips_a_box_a_judge_read_as_partial(wl):
    """CONTROL: the same row with a judge's note keeps its judged-partial handling, so `--landed` skips the box."""
    sig = seed(wl)
    landed = land(wl, sig)
    _landing_row(
        wl, sig, landed, "the box was read against the landed diff; the docs clause is unmet"
    )
    dry = wl.cli("--box-judge", ME, "--landed")
    assert dry.rc == 0, (dry.out, dry.err)
    assert "box-judge: 0 box(es) (dry run)" in dry.out, dry.out


def test_a_box_no_landed_commit_names_is_refused(wl):
    sig = seed(wl)
    got = wl.cli("--box-judge", ME, REL, sig, "--write")
    assert got.rc == 2, (got.out, got.err)
    assert "no landed commit" in got.err, got.err


def test_accepts_file_supplies_the_accept_result(wl):
    sig = seed(wl, accept="`exit 7` rc 0")
    land(wl, sig)
    accepts = wl.base / "accepts.json"
    accepts.write_text(json.dumps([{"command": "exit 7", "rc": 0, "output": "ok"}]))
    got = wl.cli("--box-judge", ME, REL, sig, "--accepts", str(accepts), "--write")
    assert got.rc == 0, (got.out, got.err)
    assert "judge tick" in got.out, got.out
    assert not is_open(wl)


def test_a_rerun_whose_accept_output_differs_reads_the_cache(wl, stub):
    """An Accept command prints something new on every run (a test run's timing); the same landing judged twice makes one model call."""
    sig = seed(wl, accept="`date +%N` rc 0")
    land(wl, sig)
    first = wl.cli("--box-judge", ME, REL, sig)
    assert first.rc == 0, (first.out, first.err)
    again = wl.cli("--box-judge", ME, REL, sig)
    assert "cached" in again.out, again.out
    assert stub.read_text().count("call") == 1


def test_control_a_changed_accept_exit_code_misses_the_cache(wl, stub):
    sig = seed(wl, accept="`exit 0` rc 0")
    land(wl, sig)
    accepts = wl.base / "accepts.json"
    wl.cli("--box-judge", ME, REL, sig)
    accepts.write_text(json.dumps([{"command": "exit 0", "rc": 1}]))
    again = wl.cli("--box-judge", ME, REL, sig, "--accepts", str(accepts))
    assert "cached" not in again.out, again.out
    assert stub.read_text().count("call") == 2


BJ = wlfix.import_wl("wl_boxjudge")


def test_accept_env_leads_with_the_toolchain_pytest(tmp_path):
    """A pytest Accept reaches an interpreter that has pytest (2026-12-07: the system python3 has none, and every `python3 -m pytest` Accept the box judge ran was judged rc 1)."""
    tool_bin = tmp_path / ".ci" / "cache" / "toolchain" / "uv-tools" / "pytest" / "bin"
    tool_bin.mkdir(parents=True)
    (tool_bin / "python3").touch()
    assert BJ.accept_env(tmp_path)["PATH"].split(":")[0] == str(tool_bin)


def test_control_accept_env_without_the_toolchain_keeps_the_callers_path(tmp_path, monkeypatch):
    monkeypatch.setenv("PATH", "/usr/bin:/bin")
    assert BJ.accept_env(tmp_path)["PATH"] == "/usr/bin:/bin"


def test_accept_env_without_a_path_adds_no_empty_entry(tmp_path, monkeypatch):
    tool_bin = tmp_path / ".ci" / "cache" / "toolchain" / "uv-tools" / "pytest" / "bin"
    tool_bin.mkdir(parents=True)
    (tool_bin / "python3").touch()
    monkeypatch.delenv("PATH", raising=False)
    assert BJ.accept_env(tmp_path)["PATH"] == str(tool_bin)


def test_run_accepts_runs_each_command_in_the_accept_env(tmp_path, monkeypatch):
    """The call site, not only the helper: an Accept sees what accept_env returns."""
    monkeypatch.setattr(
        BJ, "accept_env", lambda _root: {"PATH": "/usr/bin:/bin", "BJ_MARK": "from-accept-env"}
    )
    (out,) = BJ.run_accepts(tmp_path, ["echo $BJ_MARK"])
    assert out.rc == 0
    assert "from-accept-env" in out.output


def _stub_uv(tmp_path):
    """A `uv` that records its argv, standing in for the real one."""
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    uv = bin_dir / "uv"
    uv.write_text('#!/bin/sh\necho "UVARGS $*"\n')
    uv.chmod(0o755)
    return bin_dir


def test_run_accepts_adds_xdist_to_a_uv_run_with_pytest_accept(tmp_path, monkeypatch):
    """The repo's pytest addopts carry `--dist`, which needs pytest-xdist; `uv run --with pytest` alone exited 4 (worklist #37aeeea0)."""
    bin_dir = _stub_uv(tmp_path)
    monkeypatch.setattr(BJ, "accept_env", lambda _root: {"PATH": "%s:/usr/bin:/bin" % bin_dir})
    cmd = "uv run --no-project --with pytest python -m pytest -q t.py"
    (out,) = BJ.run_accepts(tmp_path, [cmd])
    assert out.rc == 0
    assert "--with pytest --with pytest-xdist python" in out.output
    assert out.command == cmd


def test_control_run_accepts_leaves_a_uv_accept_that_has_xdist_or_no_pytest(tmp_path, monkeypatch):
    bin_dir = _stub_uv(tmp_path)
    monkeypatch.setattr(BJ, "accept_env", lambda _root: {"PATH": "%s:/usr/bin:/bin" % bin_dir})
    has = "uv run --with pytest --with pytest-xdist python -m pytest"
    other = "uv run --with pytest-asyncio python -m x"
    a, b = BJ.run_accepts(tmp_path, [has, other])
    assert "UVARGS run --with pytest --with pytest-xdist python" in a.output
    assert a.output.count("pytest-xdist") == 1
    assert "UVARGS run --with pytest-asyncio python" in b.output


CLI = wlfix.import_wl("wl_cli")
REPO_ROOT = pathlib.Path(__file__).resolve().parents[3]


def test_a_cap_inside_a_gate_id_never_leaves_a_half_citation():
    gate = "check:ci-plan-citations"
    text = "pad `%s` tail" % gate
    assert not _dead(CLI.plain_note(REPO_ROOT, text))
    for cut in range(len("pad `check:"), len("pad `") + len(gate)):
        out = CLI.cap_note(REPO_ROOT, text, cut)
        assert len(out) <= cut
        assert not _dead(out), (cut, out)


def _dead(note):
    g = PR._citation_gate()
    return [t for k, t in g.citations(note) if g.unresolved(REPO_ROOT, k, t)[0]]


def test_control_a_short_note_is_unchanged():
    text = "box judge partial on commit:abc: nothing odd here"
    assert CLI.cap_note(REPO_ROOT, text, 560) == CLI.plain_note(REPO_ROOT, text)


def porcelain(wl):
    return wl.git("status", "--porcelain", "--untracked-files=all").stdout.splitlines()


def plan_paths(rows):
    """The porcelain rows naming a plan file or agent/INDEX.md."""
    return [r for r in rows if r[3:].startswith("agent/plans/") or r[3:] == PR.INDEX_REL]


def test_a_tick_lands_committed_with_its_renders_and_sweeps_in_nothing_else(wl):
    """Worklist #37e52402: on 2026-12-10 the judge ticked PLAN-fu-foundation.md and PLAN-fu-cluster-apply.md in the main checkout and left each modified, so the lead's next plan commit was refused by `plan-renders` (agent/INDEX.md disagreed with the uncommitted tick). A tick now commits the plan and the outputs it moved by path, as `--tick-proven --write` does; a dirty path of someone else's stays out of the commit."""
    sig = seed(wl)
    land(wl, sig)
    (wl.proj / "src" / "other.py").write_text("x = 1\n", encoding="utf-8")
    head = wl.git("rev-parse", "HEAD").stdout.strip()
    got = wl.cli("--box-judge", ME, REL, sig, "--write")
    assert got.rc == 0, (got.out, got.err)
    assert not is_open(wl), got.out
    left = porcelain(wl)
    assert not plan_paths(left), (left, got.out)
    assert "?? src/other.py" in left, left
    log = wl.git("log", "--format=%H", "%s..HEAD" % head).stdout.split()
    assert len(log) == 1, (log, got.out)
    files = wl.git("show", "--name-only", "--format=", "HEAD").stdout.split()
    assert REL in files, files
    assert "src/other.py" not in files, files
    msg = wl.git("log", "-1", "--format=%B").stdout
    assert "PLAN-fx.md#%s" % sig in msg, msg
    assert "Release-Note:" in msg, msg


def test_landed_write_commits_its_ticks_too(wl):
    sig = seed(wl)
    land(wl, sig)
    got = wl.cli("--box-judge", ME, "--landed", "--write")
    assert got.rc == 0, (got.out, got.err)
    assert not is_open(wl), got.out
    left = porcelain(wl)
    assert not plan_paths(left), (left, got.out)


def test_a_dry_run_commits_nothing(wl):
    sig = seed(wl)
    land(wl, sig)
    head = wl.git("rev-parse", "HEAD").stdout.strip()
    dry = wl.cli("--box-judge", ME, REL, sig)
    assert dry.rc == 0, (dry.out, dry.err)
    assert wl.git("rev-parse", "HEAD").stdout.strip() == head
    assert is_open(wl)
    assert porcelain(wl) == [], porcelain(wl)


TWO_BOXES = (
    "# PLAN\nStatus: approved\nOwner: deadbeef\nDepends-On: no-dep -- x\nPriority: P2 -- s\n"
    "Concurrency: parallel\nOwns: src/**\n\n## Boxes\n"
    "- [ ] O1 [writer] add the greeting to src/app.py. Accept: `true` rc 0.\n"
    "- [ ] O2 [writer] document the greeting in docs/greeting.md. Accept: `true` rc 0.\n"
)


def seed_two(wl):
    """A scratch plan with two open boxes; returns the signatures of O1 and O2."""
    seed(wl)
    plan = wl.proj / REL
    plan.write_text(TWO_BOXES, encoding="utf-8")
    wl.git("add", "-A")
    wl.git("commit", "-qm", "chore: two boxes")
    boxes = PR.open_boxes(plan.read_text(encoding="utf-8"))
    assert len(boxes) == 2, boxes
    return boxes[0][3], boxes[1][3]


def box_lines(wl):
    return [
        line
        for line in (wl.proj / REL).read_text(encoding="utf-8").splitlines()
        if line.startswith("- [")
    ]


def test_a_tick_verdict_turns_only_the_judged_box_to_x_on_disk(wl):
    first, _second = seed_two(wl)
    land(wl, first)
    before = box_lines(wl)
    got = wl.cli("--box-judge", ME, REL, first, "--write")
    assert got.rc == 0, (got.out, got.err)
    assert "judge tick" in got.out, got.out
    after = box_lines(wl)
    assert after[0].startswith("- [x] O1"), after
    assert after[1] == before[1], after
    assert after[1].startswith("- [ ] O2"), after


def test_a_partial_verdict_leaves_the_box_line_unchanged(wl):
    sig = seed(wl)
    land(wl, sig)
    wl.env["STUB_VERDICT"] = "partial"
    wl.env["STUB_CLAUSES"] = "box"
    wl.env["STUB_UNMET"] = "box"
    text = (wl.proj / REL).read_text(encoding="utf-8")
    got = wl.cli("--box-judge", ME, REL, sig, "--write")
    assert got.rc == 0, (got.out, got.err)
    assert "judge partial" in got.out, got.out
    assert box_lines(wl) == [line for line in text.splitlines() if line.startswith("- [")]
    assert "- [ ] O1" in (wl.proj / REL).read_text(encoding="utf-8")


def test_a_tick_for_a_signature_naming_no_box_writes_nothing(wl):
    first, _second = seed_two(wl)
    land(wl, first)
    text = (wl.proj / REL).read_text(encoding="utf-8")
    head = wl.git("rev-parse", "HEAD").stdout.strip()
    got = wl.cli("--box-judge", ME, REL, "deadbeef", "--write")
    assert got.rc != 0 or "no open box" in got.out, (got.rc, got.out, got.err)
    assert "deadbeef" in got.out + got.err, (got.out, got.err)
    assert (wl.proj / REL).read_text(encoding="utf-8") == text
    assert wl.git("rev-parse", "HEAD").stdout.strip() == head
    assert investigations(wl, "deadbeef") == []

"""Lease continuity without hand bookkeeping: worker:lead, auto-lease, --relay and id lists, BLOCKED_BY (agent/plans/PLAN-stop-hook-continuity.md P2.1-P2.4).

Every case drives the real CLI and the real Stop hook through `wlfix`, and every FIRE has an inverse that differs by one planted fact.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys

from rediacc_hooks.tests import wlfix
from rediacc_hooks.tests.test_wl_pr_scope_stop import plant_dead_lease
from rediacc_hooks.tests.test_wl_roster import (
    W1,
    linked,
    mk_sub,
    plant_lease,
    plant_queued,
    private_stop,
    stamp,
    subagents_dir,
    until,
    write_plan,
)


def add(fix, text: str) -> str:
    got = fix.cli("--add", wlfix.ME, text)
    assert got.rc == 0, got.err[:300]
    found = re.search(r"added #([0-9a-f]+)", got.out)
    assert found, got.out[:200]
    return found.group(1)


def shell(ident: str) -> dict:
    return {"id": ident, "type": "shell", "status": "running", "description": "a watch"}


def hold(fix, ident: str) -> subprocess.Popen:
    """A real process holding shell `ident`'s `tasks/<id>.output` as stdout, under a harness pid pointed at this test, so `wl_liveness.verify_background` (the stream-holder oracle) confirms the shell rather than calling it suspect. The caller kills it."""
    tasks = fix.base / "bgshell" / "tasks"
    tasks.mkdir(parents=True, exist_ok=True)
    fix.env["WORKLIST_HARNESS_PID"] = str(os.getpid())
    with open(tasks / ("%s.output" % ident), "wb") as out:
        return subprocess.Popen(["sleep", "300"], stdout=out, stderr=subprocess.DEVNULL)


def ready(fix) -> None:
    fix.brief_now()
    fix.hand_now()


# ---- P2.1 worker:lead ---------------------------------------------------------


def test_l1_a_lead_lease_survives_a_shell_replacement_without_a_new_lease(wl):
    """CONTROL: before P2.1 `--lease ... worker:lead` was accepted as any other name and, with no task of that id, failed closed on the first stop after its expiry; a shell replacement needed a new `--lease` every time."""
    ready(wl)
    wl.say("starting")
    wl.run()  # writes the event sidecar a lease is checked against
    item = add(wl, "(deadbeef) driven inline by the lead")
    got = wl.cli("--lease", wlfix.ME, item, "+30", "worker:lead", "driving it")
    assert got.rc == 0, got.err[:300]
    assert "WARNING" not in got.out, "worker:lead is not a task id to verify: %s" % got.out
    said = "working\n\n## Remaining\n- #%s in flight, inline" % item
    for sid in ("bshell01", "bshell02"):
        wl.bg = json.dumps([shell(sid)])
        wl.newturn()
        wl.say(said)
        holder = hold(wl, sid)
        try:
            out = wl.run().out
        finally:
            holder.kill()
            holder.wait()
        assert "worker:lead with nothing of this session running" not in out, out[:600]
        assert "OPEN worklist item" not in out, out[:600]


def test_l1f_inverse_a_lead_lease_on_a_shell_nothing_holds_is_open(wl):
    """The stream-holder oracle (wl_stucksub.holders): a listed shell whose `tasks/<id>.output` no process holds is `suspect`, so it covers no lead lease. Under the old command-text match a shell with no command read `unverifiable` and covered it."""
    ready(wl)
    item = add(wl, "(deadbeef) driven inline by the lead")
    wl.cli("--lease", wlfix.ME, item, "+30", "worker:lead", "driving it")
    wl.bg = json.dumps([shell("bshell01")])
    wl.env["WORKLIST_HARNESS_PID"] = str(os.getpid())
    wl.say("working\n\n## Remaining\n- #%s in flight, inline" % item)
    out = wl.run().out
    assert "worker:lead with nothing of this session running" in out, out[:800]


def test_l1b_inverse_a_lead_lease_with_nothing_running_is_open(wl):
    ready(wl)
    item = add(wl, "(deadbeef) driven inline by the lead")
    wl.cli("--lease", wlfix.ME, item, "+30", "worker:lead", "driving it")
    wl.say("working\n\n## Remaining\n- #%s in flight, inline" % item)
    out = wl.run().out
    assert "worker:lead with nothing of this session running" in out, out[:800]


def test_l1c_the_lead_holds_at_most_three(wl):
    items = [add(wl, "(deadbeef) inline %d" % i) for i in range(4)]
    for item in items[:3]:
        assert wl.cli("--lease", wlfix.ME, item, "+30", "worker:lead").rc == 0
    got = wl.cli("--lease", wlfix.ME, items[3], "+30", "worker:lead")
    assert got.rc != 0, got.out
    assert "the cap is 3" in got.err, got.err[:300]


def test_l1e_a_ticked_item_refuses_a_lease_and_stays_done(wl):
    """2026-10-04: `--lease` accepted the ticked #54ee0b51 and folded it back to [>], so arm_ci_watch, which reuses its CI item only when a lease succeeds, re-leased a done item instead of adding one for the new head."""
    item = add(wl, "(deadbeef) CI verdict for a branch")
    ticked = wl.cli(
        "--tick", wlfix.ME, item, "CI Complete GREEN on the head, ci-trace exit 0 nocommit:research"
    )
    assert ticked.rc == 0, ticked.err[:300]
    got = wl.cli("--lease", wlfix.ME, item, "+30", "worker:12345")
    assert got.rc != 0, got.out
    assert "is done [x]" in got.err, got.err[:300]
    released = wl.cli("--lease", wlfix.ME, item, "release")
    assert released.rc != 0, released.out[:300]
    assert "is done [x]" in released.err, released.err[:300]
    deferred = wl.cli(
        "--defer", wlfix.ME, item, "re-check? DEFAULT: leave it WHY: a sibling verb HOW: the store"
    )
    assert deferred.rc != 0, deferred.out[:300]
    assert "is done [x]" in deferred.err, deferred.err[:300]
    listing = wl.cli("--list", "--open", wlfix.ME).out
    assert "#%s" % item not in listing, listing[:600]
    # CONTROL: the same lease on an open item is accepted.
    other = add(wl, "(deadbeef) CI verdict for the next head")
    assert wl.cli("--lease", wlfix.ME, other, "+30", "worker:12345").rc == 0


def test_l1d_a_covered_lead_lease_is_renewed_by_the_hook(wl):
    ready(wl)
    item = add(wl, "(deadbeef) driven inline by the lead")
    wl.cli("--lease", wlfix.ME, item, "+10", "worker:lead")
    wl.bg = json.dumps([shell("bshell01")])
    wl.say("working\n\n## Remaining\n- #%s in flight, inline" % item)
    holder = hold(wl, "bshell01")
    try:
        wl.run()
    finally:
        holder.kill()
        holder.wait()
    leases = [
        json.loads(ln)
        for ln in wl.wl_events().splitlines()
        if '"ev": "lease"' in ln or '"ev":"lease"' in ln
    ]
    assert len(leases) == 2, leases
    assert leases[-1]["until"] > leases[0]["until"], leases


# ---- P2.2 auto-lease from #id ----------------------------------------------------


def agent_naming(fix, aid: str, item: str) -> None:
    """A live agent whose first prompt names `#item`."""
    mk_sub(fix, aid, "general-purpose", 0)
    tx = subagents_dir(fix) / ("agent-%s.jsonl" % aid)
    lines = tx.read_text(encoding="utf-8").splitlines(keepends=True)
    first = {"type": "user", "message": {"content": "Your item is #%s. Do it." % item}}
    tx.write_text(json.dumps(first) + "\n" + "".join(lines[1:]), encoding="utf-8")


def test_l2_a_new_agent_whose_prompt_names_an_open_item_holds_its_lease(wl):
    """CONTROL: before P2.2 the item stayed open, and the roster reported an unleased writer, until the lead typed `--lease`."""
    ready(wl)
    item = add(wl, "(deadbeef) work handed to an agent")
    agent_naming(wl, "a7000000000000001", item)
    wl.say("delegated\n\n## Remaining\n- #%s with the agent" % item)
    out = wl.run().out
    assert "UNLEASED WRITER" not in out, out[:800]
    events = wl.wl_events()
    assert '"worker": "a7000000000000001"' in events or '"worker":"a7000000000000001"' in events, (
        events[-800:]
    )


def test_l2b_inverse_a_peers_item_is_never_auto_leased(wl):
    ready(wl)
    peer = wl.cli_as("cafe1234", "--add", "cafe1234", "(cafe1234) the peer's own work")
    found = re.search(r"added #([0-9a-f]+)", peer.out)
    assert found, peer.out[:200]
    item = found.group(1)
    agent_naming(wl, "a7000000000000001", item)
    wl.say("delegated\n\n## Remaining\n- nothing of mine")
    wl.run()
    assert '"a7000000000000001"' not in wl.wl_events(), wl.wl_events()[-600:]


# ---- P2.3 id lists and --relay -----------------------------------------------------


def test_l3_relay_moves_three_leases_in_one_call(wl):
    """CONTROL: before P2.3 a replaced shell needed one `--lease` per item it had held."""
    items = [add(wl, "(deadbeef) watched %d" % i) for i in range(3)]
    got = wl.cli("--lease", wlfix.ME, ",".join(items), "+30", "worker:bold01")
    assert got.rc == 0, got.err[:300]
    assert got.out.count("leased #") == 3, got.out
    got = wl.cli("--relay", wlfix.ME, "bold01", "worker:bnew02")
    assert got.rc == 0, got.err[:300]
    assert "relayed 3 lease(s) from worker:bold01 to worker:bnew02" in got.out, got.out
    listed = wl.cli("--list").out
    assert listed.count("worker:bnew02") == 3, listed


def test_l3b_inverse_relay_from_a_worker_holding_nothing_is_refused(wl):
    got = wl.cli("--relay", wlfix.ME, "nobody1", "bnew02")
    assert got.rc != 0, got.out
    assert "nothing relayed" in got.err, got.err


# ---- P2.4 BLOCKED_BY ---------------------------------------------------------------


def test_l4_a_blocked_item_waits_and_reopens_when_its_blocker_closes(wl):
    """CONTROL: before P2.4 the blocked item was ordinary open work, so `open-items` listed both."""
    ready(wl)
    root = add(wl, "(deadbeef) the root of the chain")
    child = add(wl, "(deadbeef) waits on the root BLOCKED_BY:#%s" % root)
    wl.say("working\n\n## Remaining\n- #%s and #%s" % (root, child))
    reason = json.loads(wl.run().out)["reason"]
    open_block = reason.split("OPEN worklist item(s)", 1)[1].split("\n\n", 1)[0]
    assert "1 OPEN worklist item(s)" in reason, reason[:800]
    assert "the root of the chain" in open_block, open_block
    assert "waits on the root" not in open_block, open_block
    # The waiting row is the guide's, which a block no longer carries: read it where the guide lives.
    assert "#%s waiting (#%s)" % (child, root) in wl.cli("--list", "--open", wlfix.ME).out, reason[
        -800:
    ]
    assert wl.cli("--tick", wlfix.ME, root, "done, exit code 0 nocommit:research").rc == 0
    wl.newturn()
    wl.say("working\n\n## Remaining\n- #%s" % child)
    out = wl.run().out
    assert "1 OPEN worklist item(s)" in out, out[:800]
    assert "waits on the root" in out, out[:800]
    doc = json.loads(wl.stem(".state-deadbeef.json").read_text(encoding="utf-8"))
    texts = [e.get("text", "") for e in doc.get("outq", {}).get("items", [])]
    assert (
        any(t.startswith("UNBLOCKED #%s" % child) for t in texts) or "UNBLOCKED #%s" % child in out
    ), (
        texts,
        out[-600:],
    )


def test_l4b_inverse_an_unknown_blocker_and_a_cycle_are_refused(wl):
    got = wl.cli("--add", wlfix.ME, "(deadbeef) waits on nothing BLOCKED_BY:#abcdef12")
    assert got.rc == 2, (got.rc, got.err)
    a = add(wl, "(deadbeef) first")
    b = add(wl, "(deadbeef) second BLOCKED_BY:#%s" % a)
    got = wl.cli("--update", wlfix.ME, a, "now waits on the second BLOCKED_BY:#%s" % b)
    assert got.rc == 2, (got.rc, got.err)
    assert "cycle" in got.err, got.err


def test_l4c_a_blocked_by_set_by_update_makes_the_item_wait(wl):
    """2026-09-25: `--update <id> 'BLOCKED_BY:#<root>'` passed validation, then the fold kept it only as the display note, so `waiting_on` never saw it and the item stayed open work. A later update without the token must not unblock it either."""
    ready(wl)
    root = add(wl, "(deadbeef) the root of the chain")
    child = add(wl, "(deadbeef) an ordinary item")
    assert wl.cli("--update", wlfix.ME, child, "BLOCKED_BY:#%s waits on the root" % root).rc == 0
    assert wl.cli("--update", wlfix.ME, child, "progress note with no token").rc == 0
    wl.say("working\n\n## Remaining\n- #%s and #%s" % (root, child))
    reason = json.loads(wl.run().out)["reason"]
    open_block = reason.split("OPEN worklist item(s)", 1)[1].split("\n\n", 1)[0]
    assert "1 OPEN worklist item(s)" in reason, reason[:800]
    assert "an ordinary item" not in open_block, open_block
    assert "#%s waiting (#%s)" % (child, root) in wl.cli("--list", "--open", wlfix.ME).out, reason[
        -800:
    ]


def test_l5_a_lease_names_exactly_one_worker(wl):
    """2026-09-25: `worker:a1,a2` was accepted and stored whole; the roster matches one id, so both writers read as UNLEASED."""
    ready(wl)
    item = add(wl, "(deadbeef) two writers on one item")
    got = wl.cli("--lease", wlfix.ME, item, "+60", "worker:abc123def,fed321cba", "note")
    assert got.rc != 0, (got.rc, got.out)
    assert "not one worker id" in got.err, got.err
    assert wl.cli("--lease", wlfix.ME, item, "+60", "worker:abc123def", "note").rc == 0


def queue_with(wl, block: str):
    """Plant the fixture project's QUEUE.md with `block` as the body of its `stop-hook` fence."""
    path = wl.proj / "agent" / "plans" / "QUEUE.md"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        "# Plan queue\n\n## Settings\n\n```stop-hook\n%s\n```\n\n## Promoted\n\n" % block,
        encoding="utf-8",
    )
    return path


def test_l6_the_queue_switch_turns_the_stop_path_off_and_only_it(wl):
    """agent/plans/PLAN-stop-hook-effort.md, replacing the 2026-10-04 `stop_hook: off` switch: `effort: off` (written by the verb) makes the hook exit at once, so an open item no longer holds the stop; verbs keep working; `stop_hook: off` is an unknown key that quiets nothing; a malformed `effort:` line, or a name of the retired dial, is the fail-safe `on`; a stray `.ci/config/stop-hook.json` disables nothing."""
    ready(wl)
    add(wl, "(deadbeef) open work that would block")
    wl.say("working\n\n## Remaining\n- the item")
    assert (
        "OPEN worklist item" in wl.run().out
    )  # CONTROL: the fixture's level (on), the hook blocks
    # The retired switch: a file at the old path, even one saying enabled:false, is not read.
    cfg = wl.proj / ".ci" / "config" / "stop-hook.json"
    cfg.parent.mkdir(parents=True, exist_ok=True)
    cfg.write_text('{"enabled": false}', encoding="utf-8")
    wl.newturn()
    wl.say("working\n\n## Remaining\n- the item")
    assert "OPEN worklist item" in wl.run().out
    # The retired key and a malformed level both keep every check on.
    for bad in (
        "stop_hook: off",
        "effort: of",
        "effort: off\neffort: off",
        "effort: ultra",
        "effort: high",  # a retired name is refused, so the level is the fail-safe `on`
    ):
        queue_with(wl, bad)
        wl.newturn()
        wl.say("working\n\n## Remaining\n- the item")
        got = wl.run()
        assert "OPEN worklist item" in got.out, (bad, got.out[:300])
    # off: the open item no longer blocks, rc 0, and the verbs are unaffected.
    queue_with(wl, "effort: off -- pause: operator test reason")
    wl.newturn()
    wl.say("working\n\n## Remaining\n- the item")
    got = wl.run()
    assert got.rc == 0, (got.rc, got.err[:300])
    assert '"decision": "block"' not in got.out, got.out[:300]
    assert "OPEN worklist item" not in got.out
    assert wl.cli("--list", "--open", wlfix.ME).rc == 0  # verbs unaffected
    # A settings problem rides the stop as an advisory, at every level that advises it.
    queue_with(wl, "effort: on\nturbo: on")
    wl.newturn()
    wl.say("working\n\n## Remaining\n- the item")
    got = wl.run()
    state = json.loads(wl.wl.with_suffix(".state-%s.json" % wlfix.ME).read_text(encoding="utf-8"))
    texts = [e.get("text") or "" for e in (state.get("outq") or {}).get("items", [])]
    # At `on` `open-items` still blocks, so the advisory waits in the queue behind the block: this pins the QUEUED path alone (review b4ce975b.2).
    assert got.rc == 0, (got.rc, got.err[:300])
    assert '"decision": "block"' in got.out, got.out[
        :300
    ]  # open-items blocks at on, so the advisory queued
    assert any("SETTINGS PROBLEM" in t and "'turbo' is not a setting" in t for t in texts), texts


# ---- R20260925.5: an expired queue lease on a waiting item reads as waiting ---------------------------


def queued_waiter_world(fix, with_token: bool) -> None:
    """A blocker leased to a live writer, and a queued item whose queue lease expired: with `with_token` it declares BLOCKED_BY the blocker (the #bea10927 shape of 19:45:03 on 2026-09-24), without it it is an ordinary dead queue lease."""
    ready(fix)
    mk_sub(fix, W1, "general-purpose", 1)
    plant_lease(fix, "b10c0001", W1)
    text = "(deadbeef) golden update waits on the writer"
    plant_queued(
        fix, "q0000old", text + (" BLOCKED_BY:#b10c0001" if with_token else ""), 30, expired=True
    )
    fix.say(
        "working\n\n## Remaining\n"
        "- the blocker (#b10c0001) on the writer, the golden update (#q0000old) queued"
    )


def test_l7_an_expired_queue_lease_waiting_on_an_open_blocker_does_not_fail_closed(wl):
    """CONTROL: before R20260925.5 the expired lease failed closed into an open item although its blocker was still being worked, and the lead renewed it by hand with the note "blocked on A3"."""
    queued_waiter_world(wl, with_token=True)
    out = wl.run().out
    assert "lease expired; finish it" not in out, out[:1200]
    # The guide says the same: waiting, not a dead lease to re-lease.
    assert "#q0000old LEASE DEAD" not in out, out[:1600]
    assert "[>] #q0000old waiting (#b10c0001)" in out, out[:1600]


def test_l7b_inverse_the_same_lease_without_the_token_fails_closed_and_names_the_remedy(wl):
    queued_waiter_world(wl, with_token=False)
    out = wl.run().out
    assert "lease expired; finish it" in out, out[:1200]
    # The dead-lease row is the guide's, which a block no longer carries: read it where the guide lives.
    guide = wl.cli("--list", "--open", wlfix.ME).out
    assert "#q0000old LEASE DEAD" in guide, guide[:1600]
    assert "--update deadbeef q0000old 'BLOCKED_BY:#<blocker>'" in out, out[:1600]


CLASSIFY_PROBE = r"""
import json, sys
sys.path.insert(0, sys.argv[1])
import wl_core as C, wl_store as S
ev = json.loads(sys.stdin.read())
fold = S.load(C.worklist_for(C.project_start(ev)), sync=True)
got = S.classify_items(fold, ev["session_id"])
print(json.dumps({"open": got[0], "waiting": [r["id"] for r in fold.items if r.get("waiting_on")]}))
"""


def test_l7d_an_expired_worker_lease_that_took_the_named_remedy_reads_as_waiting(wl):
    """2026-10-04: #6512e909's lease on a finished shell expired; the stop named `--update <id> 'BLOCKED_BY:#<blocker>'`, the session ran exactly that, and the next stop refused the same item word for word, because classify_items honoured BLOCKED_BY only on a `worker:queue` lease. Probed at classify_items itself: through the whole hook a live writer or an earlier block hides which bucket the item fell into."""
    blocker = add(wl, "(deadbeef) CI verdict for the head")
    waiter = "dead0001"
    plant_dead_lease(wl, waiter, "bgone0001")

    def classify() -> dict:
        proc = subprocess.run(
            [sys.executable, "-c", CLASSIFY_PROBE, str(wlfix.STOP_DIR)],
            input=wl.event(),
            capture_output=True,
            text=True,
            env=wl.stop_env(),
            check=False,
        )
        assert proc.returncode == 0, proc.stderr[-1200:]
        return json.loads(proc.stdout)

    # CONTROL: without the token the dead lease fails closed into the open list.
    before = classify()
    assert any(waiter in line and "lease expired" in line for line in before["open"]), before
    got = wl.cli("--update", wlfix.ME, waiter, "BLOCKED_BY:#%s -- follows CI" % blocker)
    assert got.rc == 0, got.err[:300]
    after = classify()
    assert not any(waiter in line for line in after["open"]), after
    assert waiter in after["waiting"], after
    # NOT WAITING FOREVER: once the blocker closes, the dead lease has nothing left to wait on and fails closed into the open list again, so a crashed worker cannot hide behind a finished blocker.
    ticked = wl.cli(
        "--tick",
        wlfix.ME,
        blocker,
        "CI Complete GREEN on the head, ci-trace exit 0 nocommit:research",
    )
    assert ticked.rc == 0, ticked.err[:300]
    done = classify()
    assert any(waiter in line and "lease expired" in line for line in done["open"]), done
    assert waiter not in done["waiting"], done


def test_l7c_the_queue_slot_block_names_blocked_by_as_the_remedy(wl):
    """V_QUEUE_SLOT: a queued item no plan holds; the block says how to mark one that is really waiting."""
    ready(wl)
    mk_sub(wl, W1, "general-purpose", 1)
    plant_lease(wl, "b10c0001", W1)
    plant_queued(wl, "q0000new", "(deadbeef) independent writer work", 10)
    wl.say("working\n\n## Remaining\n- #b10c0001 on the writer, #q0000new queued")
    out = wl.run().out
    assert "QUEUED WORK NOTHING HOLDS" in out, out[:1200]
    assert "start #q0000new" in out, out[:1200]
    assert "--update deadbeef <id> 'BLOCKED_BY:#<blocker>'" in out, out[:1600]


# ---- agent/plans/PLAN-plan-priority-concurrency.md section 5b (T9): a queue lease is only for an item a live plan holds (agent/plans/PLAN-unlimited-writers.md) ----


def held_world(fix, f_owns: str = "src/e/golden/**") -> tuple[str, str]:
    """A PEER's fresh lease on an item of EXCLUSIVE plan E (the cross-session holder), and two open items of this session: one on plan F, which E's mutex holds, and one on E itself, which it does not. No writer of this session is live.

    F's Owns overlap E's by default, since an exclusive plan is a mutex over ITS files (711841c55, operator ruling 2026-10-28); `f_owns` sets a disjoint F for the twin."""
    ready(fix)
    e = write_plan(fix, "e", conc="exclusive -- regenerates every golden file")
    f = write_plan(fix, "f", owns=f_owns)
    plant_lease(
        fix, "e3000009", "a5555555555555555", owner="cafe1234", text=linked(e, "peer", "cafe1234")
    )
    return add(fix, linked(f, "held work")), add(fix, linked(e, "free work"))


def test_l8_a_queue_lease_is_accepted_for_a_held_item(wl):
    held, _free = held_world(wl)
    got = wl.cli("--lease", wlfix.ME, held, "+60", "worker:queue", "waiting on E")
    assert got.rc == 0, got.err[:600]
    assert "queued behind a live plan: PLAN-e.md is exclusive" in got.err, got.err[:600]
    notes = [
        json.loads(line).get("note", "")
        for line in wl.wl_events().splitlines()
        if line.strip()
        and json.loads(line).get("ev") == "lease"
        and json.loads(line).get("id") == held
    ]
    assert notes, "no lease event for #%s" % held
    assert notes[-1] == "waiting on E HELD_BY:PLAN-e.md", notes


def test_l8d_inverse_a_disjoint_plans_item_is_not_held_and_is_refused(wl):
    """The overlap rule's twin of l8 (711841c55): F disjoint from the live exclusive E is startable, so a queue lease on it is refused."""
    held, _free = held_world(wl, f_owns="src/f/**")
    got = wl.cli("--lease", wlfix.ME, held, "+60", "worker:queue", "waiting on E")
    assert got.rc != 0, got.out[:300]
    assert "#%s stays OPEN (not leased)" % held in got.err, got.err[:600]


def test_l8b_inverse_an_unheld_item_is_refused(wl):
    _held, free = held_world(wl)
    got = wl.cli("--lease", wlfix.ME, free, "+60", "worker:queue")
    assert got.rc != 0, got.out[:300]
    assert "no live plan holds it: start the work instead" in got.err, got.err[:600]
    # R20260925.7: the refusal says the item is still open, naming it.
    assert "#%s stays OPEN (not leased)" % free in got.err, got.err[:600]


# R20260925.7: --add warns on an owned near-duplicate, and still adds. The fixture is #91224636 and #48bc48b4 of 2026-09-24.
FIRST = (
    "Retro writer A finding: .claude/hooks/stop/wl_checks.py:1521 handle_session_start calls mark_context_fresh "
    "for source=compact without compaction attribution; if a sub-agent's compaction fires SessionStart with the "
    "lead's session_id it stamps the lead's ctx_fresh. Gate it on _compaction_owner"
)
SECOND = (
    "handle_session_start (wl_checks.py:1521) marks ctx_fresh for source=compact without compaction attribution "
    "-- retro writer B abc22ce fixing with the measured-payload test"
)


def test_l9_add_warns_on_an_owned_near_duplicate(wl):
    first = wl.cli("--add", wlfix.ME, FIRST)
    assert first.rc == 0, first.err[:400]
    assert "similar open item" not in first.err, first.err[:400]
    fid = first.out.split("#", 1)[1].split(":", 1)[0]
    second = wl.cli("--add", wlfix.ME, SECOND)
    assert second.rc == 0, second.err[:400]
    assert "added #" in second.out, second.out[:300]
    assert "similar open item: %s" % fid in second.err, second.err[:600]


def test_l9b_inverse_an_unrelated_add_does_not_warn(wl):
    wl.cli("--add", wlfix.ME, FIRST)
    got = wl.cli("--add", wlfix.ME, "fix the German translation artifacts in the de catalog")
    assert got.rc == 0, got.err[:400]
    assert "similar open item" not in got.err, got.err[:400]


def test_l8c_inverse_an_expired_peer_lease_holds_nothing(wl):
    """v2's control: only a FRESH lease makes a plan live."""
    ready(wl)
    e = write_plan(wl, "e", conc="exclusive -- regenerates every golden file")
    f = write_plan(wl, "f")
    with wl.events.open("a", encoding="utf-8") as fh:
        for ev in (
            {"ev": "add", "id": "e3000009", "at": stamp(300), "by": "cafe1234", "s": " ", "o": "cafe1234", "t": linked(e, "peer", "cafe1234")},
            {"ev": "lease", "id": "e3000009", "at": stamp(290), "by": "cafe1234", "until": until(-200), "worker": "a5555555555555555", "note": ""},
        ):  # fmt: skip
            fh.write(json.dumps(ev) + "\n")
    held = add(wl, linked(f, "held work"))
    got = wl.cli("--lease", wlfix.ME, held, "+60", "worker:queue")
    assert got.rc != 0, got.out[:300]
    assert "worker:queue is only for writer work" in got.err, got.err[:600]


def test_l8m_without_the_held_branch_l8_is_refused_again(wl):
    held, _free = held_world(wl)
    stop = private_stop(wl, "wl_cli.py", "            if not _held_by:\n", "            if True:\n")
    wl.hook = stop / "worklist.py"
    got = wl.cli("--lease", wlfix.ME, held, "+60", "worker:queue")
    assert got.rc != 0, "l8m: l8 does not depend on the held branch: %s" % got.err[:400]

#!/usr/bin/env python3
"""Controls for the STOP-HOOK PRIORITY LADDER and the INVARIANT (`always`) tier.

    python3 .claude/hooks/stop/test-always-tier.py

Run by `.claude/rediacc_hooks/tests/test_hooks_delegates.py` beside the other stop-hook selftests.

WHY A PINNED SET RATHER THAN A RULE. The admission rule for `always=True` is
prose (I1/I2/I3, in wl_checks.py beside `vadd`), and prose is exactly what failed: the file DESCRIBED the rule, named the three checks where another party pays in `carry_through_pause`, and left all three in the rotating tier where a crowded session could starve them 23 keys deep. Nobody could point at a failing assertion, because there was none. A pinned literal cannot be talked
past: a promotion or a demotion is a diff to this file, which is where the argument for it belongs.

THE THIRD ASSERTION IS THE ONE THAT WOULD HAVE CAUGHT THE SEAM -- every key the ladder classifies must be a key some `vadd` can actually produce. A ladder entry naming a check that does not exist is silent by construction: the tier looks populated, the check it meant to promote stays hygiene, and everything still passes.
"""

import ast
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
CHECKS = HERE / "wl_checks.py"

# --------------------------------------------------------------------------- THE PINNED INVARIANT SET. A key belongs here iff it satisfies I1, I2 or I3 in wl_checks.py's tier comment. Adding one is a deliberate act with an argument attached; the corollary there (an I1-only check should move its latch to display time instead of being promoted) is why this set is not longer.
ALWAYS_KEYS = frozenset(
    {
        # I3 -- the hook or a gate cannot see.
        "event-unparseable",
        "hook-blind",
        "ci-unreadable",
        "pr-unreadable",
        "cl-shape",
        "adhoc-watch",
        "adhoc-watch-broken",
        "pr-finish",  # only its fail-closed arm; the ordinary finding rotates
        "loop-next",  # only its fail-closed arm (a loop check that raised); the arms themselves rotate
        # I3 -- an evidence/liveness verdict whose silence would be read as a pass.
        "stuck",
        "idle-stall",
        "unblocked-claim",
        "pending-ask",
        "ci-red",
        # I3 -- per-commit reviews (agent/plans/PLAN-per-commit-review.md section 7): an open high finding and a hand-edited record are each a verdict whose silence would read as a reviewed, clean branch.
        "commit-review",
        "commit-review-malformed",
        "ladder-investigate",
        "ladder-gone",
        "ladder-idle",
        "ladder-resolve",
        "agent-bootstrap",
        # I1 -- the producer spends a budget while computing.
        "plan-fidelity",
        "bg-report",
        "agent-pushback",
        "giveup-claim",
        # I3 -- the parallel-writer roster (wl_roster). The operator asked for a 20-minute ping with "no escape hatches", and a rotating or pausable key IS a hatch: the cadence and the rotation would hand the stop back while a silent writer edits the tree. Each is a verdict about live workers whose silence would read as a pass.
        "roster-silent",
        "roster-unleased",
        "roster-dead",
        # I3 -- a background wait with no wake-up timer (wl_wake): silence would read as "the wait will end", which is exactly the deadlock.
        "wake-timer",
        # Split out of roster-dead by agent/plans/PLAN-stop-hook-retro-20260924.md R.5 and kept at its strength: queued writer work no live plan holds any more is the same roster verdict, and a rotating key would let the queue park work that could start.
        "queue-slot",
        # I3 -- the Stop-side backstop of block_plan_concurrency (agent/plans/PLAN-plan-priority-concurrency.md section 5c): two live writers of this session already serve plans that break a mutex or share files, so the pre-agent guard was bypassed or blind when one started. Same roster family as roster-silent/-unleased/-dead: a verdict about live workers whose silence would read as a pass, and a rotating key would let a crowded session skip past a mutex collision already in progress.
        "roster-concurrency",
        # I3 -- a shell waiter the roster no longer counts live (wl_stuckshell, agent/plans/PLAN-writers-now-cadence.md WN4): its final report is captured or its shell outlived the bound. On 2026-11-23 such a writer showed "waiting on 1 shell" for hours while every check read it as live; a rotating key would let the same silence read as a pass.
        "stuck-shell",
        # I3 -- a sub-agent an API error killed (wl_roster_resume, operator 2026-11-24). Measured 2026-11-24: SubagentStop did not fire for such a death, so this block is the only place it surfaces; a rotating key would let the dead writer read as a finished one.
        "resume-dead-agent",
        # I2 -- somebody else is blocked and cannot see this session stand down.
        "unread-reports",
        # I2 -- a scheduled workflow red on main (wl_schedred): the release pipeline is the party blocked (promote-stable counts only green scheduled runs) and it cannot see this session stop, so a rotating key would let the red sit another night behind unrelated checks.
        "scheduled-red",
        # I3 -- a trapguard rule raised and was skipped (wl_trapfires, PLAN-trap-enforcement.md section 4.3.4): the dispatcher fails open per rule, so a rotating key would let a silently dead guard read as a working one.
        "trapguard-errors",
        # I1/I2 -- `wisdom-due` (wl_checks.wisdom_due): the window closes at compaction and never reopens for that context, and the party owed is the next context, which cannot see this one. A rotating or pausable key could be skipped until the summary has already replaced what the briefs needed.
        "wisdom-due",
    }
)

# Keys built at runtime (`"agent-pushback:%s" % name`, the per-slug checklist keys from wl_checklist._ckey) or passed through from another module, so the AST sees no literal. Named here so assertion 3 stays honest about them instead of quietly ignoring every non-literal call.
DYNAMIC_KEYS = frozenset(
    {
        "agent-pushback",
        "giveup-claim",
        "cl-shape",
        "cl-flip",
        "cl-owner",
        "cl-producing",
        "cl-waves",
    }
)

# Checks deliberately left at T_HYGIENE. Pinned for the same reason the ladder is: hygiene must be a DECISION, not what a check inherits by being forgotten.
HYGIENE_KEYS = frozenset(
    {
        "sweep-moment",
        "intent-expired",
        "plan-drift",
        "stale-local",
        "diverged",
        "submodule",
        "pr-stale",
        "solo-grind",
        "agent-state",
        "bigpieces",
        "agent-absent",
        "idle",
        "deferred-finding",
        "deflected-finding",
        "bg-orphan",
        "found-not-fixed",
        "no-remaining",
        "loop-died",
        # Landed work on an open plan box with no investigation row (wl_boxaudit, PLAN-tick-tracking T10): it blocks only after OWED_STOPS consecutive stops (pinned by test_wl_boxaudit.py test_stopcheck_quiet_for_two_stops_blocks_on_the_third_and_the_row_silences_it), and the box's own worklist item is a mission check at T_MISSION (wl_checks.py, the T_MISSION comment: the worklist's `- [ ]` items), so this nag stays out of the always tier on purpose.
        "plan-box-owed",
        # The verdict on a `Trigger:` box whose deciding boxes are ticked (PLAN-box-lease-binding.md D6): record-keeping like plan-box-owed beside it, so asked-for work outranks it.
        "contingency-verdict-due",
        # The weekly lessons cadence (PLAN-weekly-lessons.md D4): a calendar duty, one claim holder, parked in the landing tree. Housekeeping on purpose, so asked-for work outranks it.
        "lessons-weekly",
        # The hourly /r-writers cadence (PLAN-writers-now-cadence.md WN2): a clock duty like lessons-weekly, parked in the landing tree and the merge phase. Hygiene on purpose, so a red CI, a dead writer or an unread report is answered before the next round starts.
        "writers-now-due",
        # Writer TICK rows whose commits landed, queued at SubagentStop for `worklist.py --apply-ticks` (operator 2026-11-24). Record-keeping the lead runs in one command; it blocks only at `high` (effort.json), so asked-for work outranks it.
        "ready-ticks",
        # Writer TICK rows a landing kept because `--apply-ticks` refuses them (an investigation owed, a plan or commit not found; worklist #a43284ad). The same record-keeping as ready-ticks, named once per row per context with a display-time latch, so a rotation miss names it on the next stop.
        "ticks-kept",
    }
)


def vadd_keys(tree):
    """Every literal first argument to a `vadd(...)` call in wl_checks.py."""
    keys, dynamic = set(), 0
    for node in ast.walk(tree):
        if not isinstance(node, ast.Call):
            continue
        fn = node.func
        if not (isinstance(fn, ast.Name) and fn.id == "vadd"):
            continue
        if not node.args:
            continue
        arg = node.args[0]
        if isinstance(arg, ast.Constant) and isinstance(arg.value, str):
            keys.add(arg.value)
        elif isinstance(arg, ast.BinOp) and isinstance(arg.left, ast.Constant):
            # `"agent-pushback:%s" % name` -- the literal prefix is the key.
            keys.add(str(arg.left.value).split(":", 1)[0])
        else:
            dynamic += 1
    return keys, dynamic


def always_keys(tree):
    """Keys whose `vadd` passes always=True. Positional second argument only,
    which is how every call site in the file spells it."""
    out = set()
    for node in ast.walk(tree):
        if not isinstance(node, ast.Call):
            continue
        fn = node.func
        if not (isinstance(fn, ast.Name) and fn.id == "vadd"):
            continue
        if len(node.args) < 2:
            continue
        arg, flag = node.args[0], node.args[1]
        if not (isinstance(flag, ast.Constant) and flag.value is True):
            continue
        if isinstance(arg, ast.Constant) and isinstance(arg.value, str):
            out.add(arg.value)
        elif isinstance(arg, ast.BinOp) and isinstance(arg.left, ast.Constant):
            out.add(str(arg.left.value).split(":", 1)[0])
    return out


def stuck_shell_controls(tree):
    """Controls for the stuck-shell check's two outputs (wl_stuckshell.stop_check) and its lease bound (review f4b82bed.3 and .4). Returns the failures."""
    import datetime

    import wl_stuckshell as S

    fails = []
    owned = {"shell": "bshell01", "reason": "runtime", "report": "", "age_min": 200.0}
    owned.update(live="python3 cf_retire", leased="")
    waits = {"shell": "bshell02", "reason": "runtime", "report": "", "age_min": 200.0}
    waits.update(live="", leased="")

    def drive(rows):
        said: list[tuple] = []
        blocked: list = []
        out = S.stop_check(rows, lambda k, b: said.append((k, b)), blocked.append)
        return said, blocked, out

    # f4b82bed.3: the owned row reaches the advisory queue with its body, and only the waiting row blocks.
    said, blocked, out = drive([("agent1", owned), ("agent2", waits)])
    keys = [k for k, _b in said]
    if keys != ["stuck-shell-live"]:
        fails.append("stop_check advised %r, wanted exactly ['stuck-shell-live']" % keys)
    elif "agent agent1 waiting on shell bshell01: working: python3 cf_retire" not in said[0][1]:
        fails.append("the stuck-shell-live body does not name the working shell: %r" % said[0][1])
    elif "no TaskStop order" not in said[0][1] or "TaskStop bshell01" in said[0][1]:
        fails.append("the stuck-shell-live body orders a TaskStop: %r" % said[0][1])
    if blocked != [[("agent2", waits)]] or out != [("agent2", waits)]:
        fails.append("stop_check blocked %r, wanted only agent2" % blocked)
    elif "TaskStop bshell02" not in S.render(blocked[0]):
        fails.append("the blocking row's render names no TaskStop for bshell02")
    # CONTROL: with no owned row nothing is advised, so the assertion above can fail.
    said, blocked, _out = drive([("agent2", waits)])
    if said or len(blocked) != 1:
        fails.append("CONTROL: a waiting-only set advised %r / blocked %r" % (said, blocked))

    # The Stop hook routes its stuck rows through stop_check, so the advisory cannot be dropped from wl_checks without this failing.
    called = {
        node.func.attr
        for node in ast.walk(tree)
        if isinstance(node, ast.Call)
        and isinstance(node.func, ast.Attribute)
        and isinstance(node.func.value, ast.Name)
        and node.func.value.id == "wl_stuckshell"
    }
    if "stop_check" not in called:
        fails.append(
            "wl_checks.py no longer routes the stuck rows through wl_stuckshell.stop_check"
        )

    # f4b82bed.4: an expired lease names no shell; CONTROL: a fresh one does.
    now = datetime.datetime.now(datetime.UTC)

    def item(minutes):
        until = (now + datetime.timedelta(minutes=minutes)).strftime("%Y-%m-%dT%H:%MZ")
        line = "- [>] (sess0000) long verify until:%s worker:bshell01" % until
        return {"id": "abcd1234", "state": ">", "line": line}

    if S.leased_shells([item(-30)]):
        fails.append("an expired lease still exempts its shell: %r" % S.leased_shells([item(-30)]))
    if S.leased_shells([item(60)]) != {"bshell01": "abcd1234"}:
        fails.append("CONTROL: a fresh lease no longer exempts its shell")
    return fails


def main():
    sys.path.insert(0, str(HERE))
    # The module under test, imported here so the hop above has run.
    import wl_checks

    tree = ast.parse(CHECKS.read_text(encoding="utf-8"))
    seen, dynamic = vadd_keys(tree)
    seen |= DYNAMIC_KEYS
    fails = []

    # 1. The invariant tier is exactly what is pinned above.
    got = always_keys(tree) | {
        # wl_checklist hands `cl-shape` through with always=True from its own
        # fail-closed arms; the AST of THIS file cannot see those.
        "cl-shape"
    }
    if got != ALWAYS_KEYS:
        fails.append(
            "the always tier drifted from the pinned set:\n"
            "    newly always: %s\n"
            "    no longer always: %s\n"
            "  If the change is deliberate, edit ALWAYS_KEYS here WITH the I1/I2/I3\n"
            "  argument for it -- that is what this control is for."
            % (sorted(got - ALWAYS_KEYS) or "(none)", sorted(ALWAYS_KEYS - got) or "(none)")
        )

    # 2. Every ladder key is a key some vadd can really produce. THIS is the assertion that catches a promotion that never took effect.
    laddered = set()
    for _tier, keys in wl_checks.PRIORITY_LADDER:
        laddered |= set(keys)
    ghosts = sorted(laddered - seen)
    if ghosts:
        fails.append(
            "PRIORITY_LADDER names %d key(s) no vadd produces, so their tier is\n"
            "  unreachable and they silently sit at T_HYGIENE: %s" % (len(ghosts), ghosts)
        )

    # 3. Every check is CLASSIFIED -- laddered or pinned as hygiene. A new check must be placed on purpose rather than default into the bottom tier.
    unclassified = sorted(seen - laddered - HYGIENE_KEYS)
    if unclassified:
        fails.append(
            "these checks are neither on the PRIORITY_LADDER nor pinned as hygiene,\n"
            "  so they default to T_HYGIENE by accident: %s" % unclassified
        )

    # 4. Every invariant is at least T_INTEGRITY. A check that cannot be rotated away but sorts below docs drift in the collapse is a contradiction.
    misplaced = sorted(k for k in ALWAYS_KEYS if wl_checks.check_tier(k) > wl_checks.T_INTEGRITY)
    if misplaced:
        fails.append("invariants sitting below T_INTEGRITY on the ladder: %s" % misplaced)

    # 5. THE CONTROL FOR THE CONTROL. The parser must actually find things; a
    # green run over an empty key set proves nothing at all.
    if len(seen) < 40 or not always_keys(tree):
        fails.append(
            "the AST scan found only %d vadd key(s) and %d always -- the parser is\n"
            "  broken, so every assertion above passed vacuously"
            % (len(seen), len(always_keys(tree)))
        )

    # 6. check_tier's prefix matching, which every per-subject key depends on.
    if wl_checks.check_tier("cl-waves:demo") != wl_checks.T_MISSION:
        fails.append("check_tier does not resolve a `prefix:subject` key by its prefix")
    if wl_checks.check_tier("a-key-nobody-defined") != wl_checks.T_HYGIENE:
        fails.append("check_tier does not default an unknown key to T_HYGIENE")

    # 7. Pinned placements a later edit must argue against. `armed-action-due` (agent/plans/PLAN-armed-actions.md Design 4) is held work whose trigger cleared, the generalisation of an expired DEFAULT, so it shares `defer-expired`'s tier and stays off the invariant tier (a pause must be able to hold a held landing, Design 5).
    fails.extend(
        "%s is not on T_MISSION (tier %s)" % (key, wl_checks.check_tier(key))
        for key in ("armed-action-due", "defer-expired")
        if wl_checks.check_tier(key) != wl_checks.T_MISSION
    )
    if "armed-action-due" in ALWAYS_KEYS:
        fails.append("armed-action-due is pinned always; Design 5 keeps it out of the FLOOR")

    # 8. The stuck-shell check's advisory and lease bound (wl_stuckshell).
    fails.extend(stuck_shell_controls(tree))

    for f in fails:
        print("FAIL: %s" % f)
    print(
        "always-tier control: %d check key(s), %d invariant(s), %d dynamic call(s), %s"
        % (len(seen), len(ALWAYS_KEYS), dynamic, "FAILED" if fails else "ok")
    )
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())

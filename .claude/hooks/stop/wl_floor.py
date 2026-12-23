"""wl_floor: the Stop hook's FLOOR, the checks that block at every effort level (agent/plans/PLAN-stop-hook-effort.md).

`effort` in agent/plans/QUEUE.md `## Settings` switches the battery (`off`, `proof` or `on`), and `.claude/config/effort.json` gives every other check its mark (`on`, `advise` or `none`). The FLOOR is what no level may turn off: the hook cannot see, a watch is broken, CI is unreadable or red, a writer is dead, a report is unread, a background wait has no wake-up timer, ready work has no writer or runner and no checkable hold (`ready-unstaffed`, operator ruling ASKED:2026-12-04, item #57610e77: staffing ready work fires at `on` and at a plain `off`; the `proof` level and a pause stand it down), the landing and development branches are out of step (`branch-sync`, operator rulings ASKED 2026-12-05). A plain `off` (no `pause:` note, the quiet level, operator ruling 2026-12-18) is this set and nothing else, and it replaces the `stop_hook: off` switch that used to skip these too. A pause (`off` with a `pause: <why>` note, written by /r-pause with its marker) is the one state in which not even this set runs: worklist.py exits before the battery.

SEALED, beside `wl_standdown.CORE`. `.ci/policy/worklist-env-registry.json` lists this file under `sealed_modules`: it reads no environment variable and imports nothing, so no knob can shrink the set. effort.json marks each of these keys `"floor"`, and the effort-table rule of `npm run check:ci-plan-record` refuses a table that gives one of them a level instead, so a demotion is a diff to this file, where the argument for it belongs.
"""

# Blocks at every level, whatever effort.json says.
FLOOR = frozenset(
    {
        "hook-blind",
        "event-unparseable",
        "cl-shape",
        "adhoc-watch",
        "adhoc-watch-broken",
        "trapguard-errors",
        "ci-red",
        "ci-unreadable",
        "roster-dead",
        "unread-reports",
        "wake-timer",
        # Ready work never idles (operator ruling ASKED:2026-12-04, item #57610e77): an unstaffed live target, a free startable cluster or a free lane (a hand-run check or a read-only lane, `wl_writersnow.lanes_ready`) blocks at every level until it is staffed or held. At the `proof` level only the hand-run checks nobody runs block (`wl_checks.staffing_demand`). A pause (effort `off` with a `pause:` note), the landing tree, the merge phase and a roster that cannot count stand it down, each in the check itself.
        "ready-unstaffed",
        # A hold this session placed that starves ready work (operator request 2026-12-08T05:52Z, wl_starve): an hour old, its release condition moved by nothing, startable work behind it. It orders /r-unblock; the `proof` level, a pause, the landing tree, the merge phase and an /r-unblock run of the last 20 minutes stand it down, each in the check itself.
        "starving-hold",
        # The two branches out of step (operator rulings ASKED 2026-12-05, wl_prscope.branch_sync_floor): a landing commit the development branch lacks, one that cannot apply there and waits on its writer, or a red landing gate a development commit already fixed. Each is a fix the PR or the next branch is missing, so no level silences it.
        "branch-sync",
    }
)

# Blocks at every level only while compaction is due (the late context band with STATE.md not current): the recovery document must be written before the context is summarised. Outside that band effort.json's threshold decides.
FLOOR_WHEN_COMPACTING = frozenset({"agent-state", "agent-absent"})


def base(key):
    """The check class of a key: `agent-pushback:<name>` -> `agent-pushback`."""
    return str(key).split(":", 1)[0]


def floored(key, compaction_due=False):
    """True when `key` blocks at every level."""
    head = base(key)
    return head in FLOOR or (bool(compaction_due) and head in FLOOR_WHEN_COMPACTING)

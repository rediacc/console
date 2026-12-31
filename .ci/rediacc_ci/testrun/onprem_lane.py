"""The on-premise CI lane (PLAN-rmcp-executor-hardening.md, Design 17, box EHOP3).

    npm run test:onprem [-- <onprem_scenarios arguments>]

The arguments are forwarded to the scenario runner and checked against ITS set before the stack starts: `--all`, `--list`, `--suite <name>`, `--env <file>` and `--compare bench` (the valued three also as `--flag=value`).

Brings the on-premise stack up with a container machine and a certificate signed by a throwaway root key (`--certificate throwaway`), runs the scenario runner (every registered suite unless the arguments name `--suite`, `--all` or `--list`), and takes the stack down again whatever the run did. The lane's exit code is the runner's, or the teardown's when the runner passed and `down` did not, so a stack left running never reads as green.

The lane asks the bench for nothing and reads no store entry, so it runs the same on a hosted runner, on a pull request and on a workstation. Its machine runs no renet, so nothing in it judges a licence by the production key; `onprem_stack up` without the option is what proves that chain.
"""

from __future__ import annotations

import sys
from collections.abc import Callable

from rediacc_ci import log
from rediacc_ci.testrun import onprem_scenarios, onprem_stack

SELF = "rediacc_ci.testrun.onprem_lane"
Runner = Callable[[list[str]], int]


# They make an app, and the machine of the lane is a container without an engine. Operator ruling ASKED:2026-12-31T09:41Z ("On our own test machines"): `python3 -m rediacc_ci.testrun.onprem_stack up --machines vm` and then the scenario runner prove them before a release. A new scenario of this kind is red here until it is decided too.
NOT_HERE = (
    "local-mcp/fork_write_admitted",
    "local-mcp/grand_write_refused_without_opt_in",
    "local-mcp/grand_write_admitted_with_opt_in",
    "orphan/planted_orphan_is_named_by_tool_and_listing",
    "writeback/create_reserves_and_records",
    "writeback/delete_pushes_one_version",
    "writeback/fork_reserves_and_records",
    "writeback/racing_pushes_keep_both_edits",
    "writeback/account_unreachable_fails_without_a_host_job",
)


def main(
    argv: list[str],
    stack: Runner = onprem_stack.main,
    scenarios: Runner = onprem_scenarios.main,
) -> int:
    up = stack(["up", "--machines", "container", "--certificate", "throwaway"])
    if up != 0:
        # `up` undoes every start it recorded before it fails, so there is nothing to take down.
        log.error(f"{SELF}: the stack did not come up (rc {up})")
        return up
    try:
        ran = scenarios([*(argv or ["--all"]), *("--not-here=" + name for name in NOT_HERE)])
    finally:
        down = stack(["down"])
    if ran == 0 and down != 0:
        log.error(f"{SELF}: the scenarios passed but `down` failed (rc {down})")
        return down
    return ran


if __name__ == "__main__":
    from rediacc_ci.quality import gate_args

    # Refused here, before the stack starts: `main` hands argv to `onprem_scenarios.main`, whose argparse would only refuse after `up` had run. The set is that parser's (`--suite` repeatable, `--env`, `--compare`, `--all`, `--list`), each valued flag in both spellings; its `--help` is left out on purpose, since the lane would bring the stack up to print it.
    gate_args.parse(
        "onprem_lane.py",
        sys.argv[1:],
        switches=("--all", "--list"),
        valued=("--suite", "--env", "--compare"),
        equals=("--suite", "--env", "--compare"),
    )
    sys.exit(main(sys.argv[1:]))

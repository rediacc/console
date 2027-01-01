"""Does every open PR head have a Console CI run (agent/plans/PLAN-preprod-simulation.md D-presence, box M2).

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.ci_run_presence [--minutes 30]

WHY IT EXISTS. From 2026-11-01 to 2026-11-28 GitHub did not trigger Console CI on pushes, and nothing saw it: a check inside CI cannot see a missing CI run. This one runs locally. `ops_health refresh` runs it as source `local-ci-presence` (PLAN-account-api-health.md A1 puts that source in the emergency class, so the Worker mails it within one cron run) and the Stop hook reports it (effort key `ci-presence`).

THE CHECK. `gh pr list` names every open PR with its head commit, and the commits API gives the time that commit was committed. A head whose commit is more than `--minutes` (default 30) old (the head commit's committer time, the one time the commits API gives) with no workflow run named `Console CI` on it is RED, whatever that run's status: a cancelled or failed run is a run. A head younger than the window is GREEN (CI may still be starting). A commit time without a timezone, or more than 5 minutes in the future (the committer sets it), is UNKNOWN, never green. A `gh` failure, an answer that is not the expected JSON, or a commit time that cannot be read is UNKNOWN, never green.

Exit codes: 0 green, 1 red (each head named on stdout, by PR number and short sha), 2 unknown (stderr names what could not be read).
"""

from __future__ import annotations

import argparse
import datetime
import json
import sys
from collections.abc import Callable
from typing import TYPE_CHECKING, Any

from rediacc_ci.core import gh_retry

if TYPE_CHECKING:
    from collections.abc import Sequence

WORKFLOW = "Console CI"
DEFAULT_MINUTES = 30
GREEN, RED, UNKNOWN = "green", "red", "unknown"
EXIT = {GREEN: 0, RED: 1, UNKNOWN: 2}

# (gh args) -> an object with `.ok`, `.stdout` and `.stderr`, the shape `gh_retry.gh` returns.
Gh = Callable[[list[str]], Any]


class UnreadableError(Exception):
    """An answer the check cannot judge; the check is unknown, not green."""


FUTURE_SKEW = datetime.timedelta(minutes=5)


def _call(gh: Gh, args: list[str], what: str) -> Any:
    result = gh(args)
    if not result.ok:
        raise UnreadableError(
            "%s: gh failed (%s)" % (what, (result.stderr or "no output").strip()[:120])
        )
    try:
        return json.loads(result.stdout)
    except ValueError:
        raise UnreadableError("%s: gh printed no JSON" % what) from None


def _committed_at(gh: Gh, pr: dict) -> datetime.datetime:
    """The head commit's time, from the commits API (`gh pr list --json commits` asks GraphQL for up to a million nodes and is refused)."""
    commit = _call(
        gh, ["api", "repos/{owner}/{repo}/commits/%s" % pr.get("headRefOid")], "gh api commit"
    )
    stamp = str((((commit or {}).get("commit") or {}).get("committer") or {}).get("date") or "")
    try:
        when = datetime.datetime.fromisoformat(stamp)
    except ValueError:
        raise UnreadableError(
            "PR %s: the head commit time %r is unreadable" % (pr.get("number"), stamp)
        ) from None
    if when.tzinfo is None:
        raise UnreadableError(
            "PR %s: the head commit time %r carries no timezone" % (pr.get("number"), stamp)
        )
    return when


def check(
    gh: Gh, *, now: datetime.datetime, minutes: int = DEFAULT_MINUTES
) -> tuple[str, list[str]]:
    """(verdict, lines): the heads with no run past the window, or why the check could not judge."""
    try:
        prs = _call(
            gh,
            [
                "pr",
                "list",
                "--state",
                "open",
                "--limit",
                "100",
                "--json",
                "number,headRefOid",
            ],
            "gh pr list",
        )
        if not isinstance(prs, list):
            raise UnreadableError("gh pr list printed no list")
        missing: list[str] = []
        for pr in prs:
            sha = str(pr.get("headRefOid") or "")
            if not sha:
                raise UnreadableError("PR %s names no head commit" % pr.get("number"))
            age = now - _committed_at(gh, pr)
            if age < -FUTURE_SKEW:
                raise UnreadableError(
                    "PR %s: the head commit time is %d minutes in the future"
                    % (pr.get("number"), -age.total_seconds() // 60)
                )
            if age < datetime.timedelta(minutes=minutes):
                continue
            runs = _call(
                gh,
                ["run", "list", "--commit", sha, "--limit", "50", "--json", "name"],
                "gh run list for PR %s" % pr.get("number"),
            )
            if not isinstance(runs, list):
                raise UnreadableError("gh run list printed no list")
            if not any(r.get("name") == WORKFLOW for r in runs if isinstance(r, dict)):
                missing.append(
                    "PR %s head %s has no %s run %d minutes after its push"
                    % (pr.get("number"), sha[:8], WORKFLOW, minutes)
                )
    except UnreadableError as exc:
        return UNKNOWN, [str(exc)]
    return (
        (RED, missing)
        if missing
        else (
            GREEN,
            ["%d open PR head(s), each with a run or inside %d minutes" % (len(prs), minutes)],
        )
    )


def main(
    argv: Sequence[str] | None = None,
    *,
    gh: Gh | None = None,
    now: Callable[[], datetime.datetime] | None = None,
) -> int:
    parser = argparse.ArgumentParser(prog="ci_run_presence", description=__doc__.splitlines()[0])
    parser.add_argument("--minutes", type=int, default=DEFAULT_MINUTES)
    try:
        args = parser.parse_args(list(argv) if argv is not None else None)
    except SystemExit as exc:
        return 2 if exc.code else 0
    if args.minutes < 1:
        print("ci_run_presence: --minutes must be at least 1", file=sys.stderr)
        return 2
    verdict, lines = check(
        gh or gh_retry.gh,
        now=(now or (lambda: datetime.datetime.now(datetime.UTC)))(),
        minutes=args.minutes,
    )
    stream = sys.stderr if verdict == UNKNOWN else sys.stdout
    print("ci_run_presence: %s" % verdict.upper(), file=stream)
    for line in lines:
        print("  " + line, file=stream)
    return EXIT[verdict]


if __name__ == "__main__":
    raise SystemExit(main())

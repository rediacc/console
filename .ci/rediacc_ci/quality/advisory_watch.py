"""check:ci-advisory-watch -- somebody has looked at the public lists of security holes within the last two days.

WHAT IT READS. The server's record of the last finished look (`GET /admin/advisories/watch/last`), written by `./run.sh advisory look`. Under REMIND_HOURS it says nothing; from REMIND_HOURS it prints one reminder and passes; from RED_HOURS it fails with the one command that does the look. When nobody has looked yet, the time counts from the watch's start date. What a look found plays no part, and neither does a list that is behind: both are the look's own report.

UNKNOWN PASSES HERE, by the operator's decision of 2026-12-23. A server, network or sign-in that cannot be asked is said in one line and passes, so an outage never stops a push. That is the opposite of this repository's usual rule for a gate, which is why it is written down.

NO SIGN-IN MOST OF THE TIME. This machine remembers when the last look it heard of ended. The server's record only moves forward, so a remembered look younger than REMIND_HOURS settles it without network, credentials or a one-time code.

LOCAL ONLY. It judges the calendar, not a change, so it stays out of a pull request's checks. A release reads the receipt of the run made before it started and never runs this check, so a release under way cannot be stopped by it.

---- gate ----
kind: local-only
blocker: BLOCKER: it reads a production root record with a session's own root sign-in, which no CI job holds, and it judges how long ago somebody looked, which no pull request can cause or fix.
needs: none
why: the public lists of security holes are watched by sessions, and a habit nobody checks stops without a sign.
---- end gate ----
"""

from __future__ import annotations

import contextlib
import io
import json
import subprocess
import sys
from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING

from rediacc_ci import log, paths
from rediacc_ci.advisory_watch import foreign, memory
from rediacc_ci.controls import Checker

if TYPE_CHECKING:
    from collections.abc import Callable

REMIND_HOURS = 12
RED_HOURS = 48
ASK_TIMEOUT_S = 45
LOOK = "./run.sh advisory look"
SKEW = timedelta(minutes=5)


class UnreachableError(Exception):
    """The record could not be read; the message says why."""


# (the server's clock, when the last look ended or None, the watch's start)
Answer = tuple[datetime, datetime | None, datetime]


def ask_server() -> Answer:
    """`advisory status --json` as a child, which binds the sign-in profile itself, so this process holds no credential."""
    argv = [sys.executable, "-m", "rediacc_ci.advisory_watch.cli", "status", "--json"]
    try:
        done = subprocess.run(
            argv,
            cwd=paths.repo_root(),
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            timeout=ASK_TIMEOUT_S,
            check=False,
        )
    except subprocess.TimeoutExpired:
        raise UnreachableError("no answer within %d s" % ASK_TIMEOUT_S) from None
    except OSError as exc:
        raise UnreachableError(type(exc).__name__) from None
    if done.returncode != 0:
        said = [line for line in done.stderr.splitlines() if line.strip()] or ["no reason given"]
        raise UnreachableError(foreign.cut(said[-1], 200))
    try:
        doc = json.loads(done.stdout.strip().splitlines()[-1])
        ended = memory.instant(doc["endedAt"]) if doc["endedAt"] else None
        return memory.instant(doc["now"]), ended, memory.instant(doc["startDate"])
    except (ValueError, KeyError, IndexError, TypeError):
        raise UnreachableError("an answer that cannot be read") from None


def judge(remembered: datetime | None, now: datetime, ask: Callable[[], Answer]) -> tuple[int, str]:
    """(exit code, the one line to print or "")."""
    if remembered is not None and -SKEW <= now - remembered < timedelta(hours=REMIND_HOURS):
        return 0, ""
    try:
        clock, ended, start = ask()
    except UnreachableError as exc:
        return 0, (
            "advisory watch: NOT CHECKED, the server could not be asked when somebody last looked (%s). "
            "This passes." % exc
        )
    hours = int((clock - (ended or start)).total_seconds() // 3600)
    since = "the last look at the public security lists was %d h ago" % hours
    if ended is None:
        since = (
            "nobody has looked at the public security lists since the watch began %d h ago" % hours
        )
    if hours < REMIND_HOURS:
        return 0, ""
    if hours < RED_HOURS:
        return 0, "advisory watch: reminder, %s. Run %s (red from %d h)." % (since, LOOK, RED_HOURS)
    return 1, "advisory watch: %s. Run: %s" % (since, LOOK)


def selftest() -> bool:
    """The planted cases; True when one of them did not behave."""
    check = Checker()
    now = datetime(2026, 12, 28, 12, tzinfo=UTC)
    start = datetime(2026, 12, 23, tzinfo=UTC)

    def at(hours: float | None) -> Callable[[], Answer]:
        ended = None if hours is None else now - timedelta(hours=hours)
        return lambda: (now, ended, start)

    def down() -> Answer:
        raise UnreachableError("planted outage")

    check("under 12 h: silent", judge(None, now, at(11.9)) == (0, ""))
    rc, said = judge(None, now, at(12))
    check("from 12 h: one reminder, exit 0", rc == 0 and "reminder" in said and "\n" not in said)
    check("just under 48 h: still a reminder", judge(None, now, at(47.9))[0] == 0)
    rc, said = judge(None, now, at(48))
    check("from 48 h: red with the command", rc == 1 and said.endswith("Run: " + LOOK))
    check("nobody ever looked: counted from the start", judge(None, now, at(None))[0] == 1)
    rc, said = judge(None, now, down)
    check("unreachable: said, and passes", rc == 0 and "NOT CHECKED" in said)
    check(
        "a remembered fresh look asks nobody",
        judge(now - timedelta(hours=3), now, down) == (0, ""),
    )
    check(
        "a remembered old look asks the server",
        judge(now - timedelta(hours=60), now, at(1)) == (0, "")
        and judge(now - timedelta(hours=60), now, at(60))[0] == 1,
    )
    check(
        "a remembered look in the future proves nothing",
        judge(now + timedelta(hours=1), now, at(60))[0] == 1,
    )
    return not check.ok


def main(argv: list[str]) -> int:
    if "--selftest" in argv:
        return 1 if selftest() else 0
    # Controls first, kept quiet when they hold: under 12 h this gate says nothing at all.
    said = io.StringIO()
    with contextlib.redirect_stdout(said), contextlib.redirect_stderr(said):
        broken = selftest()
    if broken:
        sys.stderr.write(said.getvalue())
        log.error("the instrument's own controls failed, so there is no verdict")
        return 2
    rc, line = judge(memory.remembered(memory.DEFAULT_REGION), datetime.now(UTC), ask_server)
    if line:
        (log.error if rc else log.warn)(line)
    return rc


if __name__ == "__main__":
    from rediacc_ci.quality import gate_args

    gate_args.parse("advisory_watch.py", sys.argv[1:], switches=("--selftest",))
    raise SystemExit(main(sys.argv[1:]))

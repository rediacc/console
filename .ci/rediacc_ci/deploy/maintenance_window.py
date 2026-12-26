"""No account deploy across a backup maintenance run.

WHY. `deploy_account` applies the D1 migrations first and uploads the Worker a few minutes later. In between, the Worker of the version before runs on the new schema. A statement of it that no longer fits fails and is repeated by itself, but the failure is on record, and the maintenance run mails the customer about every failed backup and copy it finds (services/backup-gc.service.ts, alertPhase). Migration 0242 is the first such case: a copy to a second backup store.

WHEN. The run is a cron of the Worker. Its time is read from the code that acts on it (`BACKUP_SWEEP_CRON`, private/account/src/entry/cloudflare.ts), and it counts only when the config about to be deployed schedules it, so there is no second list of times. Today that is minute 17 of EVERY hour, in UTC, in every region.

A deploy that would straddle the run is refused, with the minute from which it may start. In CI it only warns: a merge deploys by itself, and a red deploy costs more than a mail. `REDIACC_ALLOW_DEPLOY_IN_MAINTENANCE=1` goes on regardless and says what may happen.
"""

from __future__ import annotations

import datetime
import re
import tomllib
import typing

from rediacc_ci import log

if typing.TYPE_CHECKING:
    import pathlib

SOURCE = ("private", "account", "src", "entry", "cloudflare.ts")
OVERRIDE = "REDIACC_ALLOW_DEPLOY_IN_MAINTENANCE"
# From the start of the deploy to the new Worker serving: the preflights, the migrations and the upload.
BEFORE = datetime.timedelta(minutes=15)
# A run that has just begun still reads the rows the migration changes.
AFTER = datetime.timedelta(minutes=3)

_CRON = re.compile(r"^export const BACKUP_SWEEP_CRON = '([^']+)';$", re.MULTILINE)
_HOURLY = re.compile(r"^([0-5]?\d) \* \* \* \*$")


class UnreadableError(Exception):
    """The time of the run could not be read, so nobody can say whether the deploy meets it."""


def run_minute(root: pathlib.Path, config: pathlib.Path) -> int | None:
    """The minute of the hour the run starts at, or None when `config` does not schedule it."""
    try:
        crons = tomllib.loads(config.read_text(encoding="utf-8")).get("triggers", {}).get("crons")
    except (OSError, tomllib.TOMLDecodeError):
        # The preflights that own the config name an unreadable one.
        return None
    if not crons:
        return None
    try:
        found = _CRON.search(root.joinpath(*SOURCE).read_text(encoding="utf-8"))
    except OSError as exc:
        raise UnreadableError(str(exc)) from None
    if found is None:
        raise UnreadableError("BACKUP_SWEEP_CRON is not in %s" % "/".join(SOURCE))
    if found.group(1) not in crons:
        return None
    hourly = _HOURLY.match(found.group(1))
    if hourly is None:
        raise UnreadableError(
            "the maintenance cron %r is no longer hourly; teach this check the new form"
            % found.group(1)
        )
    return int(hourly.group(1))


def free_from(minute: int, now: datetime.datetime) -> datetime.datetime | None:
    """When a deploy may start instead, or None when it may start now."""
    this_hour = now.replace(minute=minute, second=0, microsecond=0)
    for run in (this_hour, this_hour + datetime.timedelta(hours=1)):
        if run - BEFORE < now < run + AFTER:
            return run + AFTER
    return None


def refused(
    root: pathlib.Path,
    config: pathlib.Path,
    env: typing.Mapping[str, str],
    now: datetime.datetime | None = None,
) -> bool:
    """True when the deploy must not start now. Says why, and what to do."""
    now = now or datetime.datetime.now(datetime.UTC)
    try:
        minute = run_minute(root, config)
        until = None if minute is None else free_from(minute, now)
    except UnreadableError as exc:
        problem = "the time of the backup maintenance run cannot be read (%s)" % exc
    else:
        if minute is None or until is None:
            return False
        problem = (
            "the hourly backup maintenance runs at minute %02d UTC, while this deploy is between the migration and the new Worker. "
            "Start it from %s UTC" % (minute, until.strftime("%H:%M"))
        )
    may = "A copy to a second backup store may then show as failed, and its owner may get a mail. It is repeated by itself, and no backup is lost."
    if env.get(OVERRIDE) == "1":
        log.warn("%s. Going on, as %s=1 says. %s" % (problem, OVERRIDE, may))
        return False
    if env.get("CI"):
        log.warn("%s. Going on, because this is CI. %s" % (problem, may))
        return False
    log.error("%s. Nothing was deployed." % problem)
    log.error("In an emergency: %s=1. %s" % (OVERRIDE, may))
    return True

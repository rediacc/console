"""The do-not-touch list of a live target: the repositories no check or drill uses at any hour, and the hours in which all of them may restart (PLAN-proof-auto.md R6, operator rulings ASKED:2026-12-22T09:17Z, 11:06Z and 11:20Z).

The list is the `protected` entry of a target in `tiers.live.targets` of `.ci/config/proof-tiers.json`: `repos`, `restart_window` (local `HH:MM` start and end) and `time_zone`. Until 2026-12-22 it was a sentence in `.claude/commands/r-proof.md`, and the cycle's engine update restarted every repository of hostinger at any hour.

`refusal(argv)` is asked right before a command starts. It fails closed: a list that cannot be read, an unknown time zone and a word that merely spells a protected name all refuse.
"""

import datetime
import itertools
import json
import pathlib
import re
import zoneinfo
from collections.abc import Sequence
from typing import Any

from rediacc_ci import paths

MAP_REL = ".ci/config/proof-tiers.json"
# The first full round of hostinger took 2,014 s (2026-12-22), so a restart that would start later than this before the end of the window could run past it.
ROUND_MARGIN_MIN = 45
# The targets that must carry a list: a map without one refuses, it does not open the machine.
REQUIRED = ("hostinger",)
# The rdc verbs and remote commands that restart repositories. `restart-services --repo <name>` restarts that one alone (`_restarts_one`).
RESTART_RE = re.compile(
    r"\brestart-services\b|\bmachine\s+(?:setup|provision|update|reboot)\b|\bdaemons?[ -](?:upgrade|restart)\b"
    r"|\bsystemctl\s+(?:restart|stop|kill)\b|\b(?:reboot|shutdown|poweroff)\b"
)
PLAIN_WORD_RE = re.compile(r"[\w.:@/=,-]+")


class ProtectedListError(ValueError):
    """The list of a target is missing a field or holds one that cannot be used."""


def _targets(root: pathlib.Path) -> dict[str, Any]:
    doc = json.loads((root / MAP_REL).read_text(encoding="utf-8"))
    return doc["tiers"]["live"]["targets"]


def _clock(text: object) -> int:
    m = re.fullmatch(r"([01]\d|2[0-3]):([0-5]\d)", str(text))
    if not m:
        raise ProtectedListError("%r is no HH:MM time" % (text,))
    return int(m[1]) * 60 + int(m[2])


def window_open(entry: dict[str, Any], now: datetime.datetime) -> bool:
    """Whether a full restart may start at `now` (aware): inside the target's local window, early enough to end in it."""
    window = entry.get("restart_window")
    if not isinstance(window, list) or len(window) != 2:
        raise ProtectedListError("restart_window needs a start and an end")
    start, end = _clock(window[0]), _clock(window[1])
    if end - start <= ROUND_MARGIN_MIN:
        raise ProtectedListError("restart_window is shorter than one round")
    try:
        local = now.astimezone(zoneinfo.ZoneInfo(str(entry.get("time_zone"))))
    except (zoneinfo.ZoneInfoNotFoundError, ValueError) as exc:
        raise ProtectedListError("time_zone %r is unknown" % entry.get("time_zone")) from exc
    return start <= local.hour * 60 + local.minute <= end - ROUND_MARGIN_MIN


def _names(argv: Sequence[str], repos: Sequence[str]) -> str:
    """The first protected repository a word of `argv` names (`mail`, `mail:tag`, `mail@hostinger`, a path ending in it), or "". A host such as `x.rediacc.cloud` names none."""
    pattern = re.compile(r"(?<![\w.-])(%s)(?![\w.-])" % "|".join(map(re.escape, repos)))
    for word in argv:
        found = pattern.search(word)
        if found:
            return found[1]
    return ""


def _restarts_one(argv: Sequence[str]) -> bool:
    """Whether `argv` is the plain command `... machine restart-services <m> --repo <name>`. Every word must be plain, so no shell text can carry a second command beside it (reviews 7596468a.2 and f328165c.1); the same command inside a `-c` string is judged like a full restart."""
    if "restart-services" not in argv or not all(PLAIN_WORD_RE.fullmatch(w) for w in argv):
        return False
    named = any(a == "--repo" and not b.startswith("-") for a, b in itertools.pairwise(argv))
    return named or any(re.fullmatch(r"--repo=[^=]+", w) for w in argv)


def _concerns(argv: Sequence[str], target: str, entry: dict[str, Any]) -> bool:
    """Whether `argv` reaches the target: a word holds its name or one of its machines, or `--config` names its rdc config."""
    machines = [target, *(str(m) for m in entry.get("machines") or ())]
    if any(re.search(r"(?<![\w-])%s(?![\w-])" % re.escape(m), w) for m in machines for w in argv):
        return True
    config = str(entry.get("config") or "")
    return bool(config) and (
        "--config=" + config in argv
        or any(a == "--config" and b == config for a, b in itertools.pairwise(argv))
    )


def refusal(
    argv: Sequence[str], now: datetime.datetime | None = None, root: pathlib.Path | None = None
) -> str:
    """Why `argv` may not run against a target with a do-not-touch list, or "" when it may."""
    words = [str(a) for a in argv]
    try:
        targets = _targets(root or paths.repo_root())
        for target in dict.fromkeys((*REQUIRED, *targets)):
            entry = targets[target]
            if target not in REQUIRED and "protected" not in entry:
                continue
            if not _concerns(words, target, entry):
                continue
            rule = entry["protected"]
            repos = [str(r) for r in rule["repos"]]
            if not repos:
                raise ProtectedListError("the list is empty")
            named = _names(words, repos)
            if named:
                return (
                    "%s on %s is on the do-not-touch list: no check or drill uses it at any hour"
                    % (named, target)
                )
            if RESTART_RE.search(" ".join(words)) and not _restarts_one(words):
                at = now or datetime.datetime.now(datetime.UTC)
                if not window_open(rule, at):
                    opens, closes = rule["restart_window"]
                    return (
                        "it restarts every repository on %s, %s included, which is allowed only between %s and %s %s, started at least %d minutes before the end"
                        % (
                            target,
                            " and ".join(repos),
                            opens,
                            closes,
                            rule["time_zone"],
                            ROUND_MARGIN_MIN,
                        )
                    )
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as exc:
        return "the do-not-touch list of %s cannot be read (%s: %s), so nothing runs" % (
            MAP_REL,
            type(exc).__name__,
            exc,
        )
    return ""

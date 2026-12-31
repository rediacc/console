"""The suite registry of the on-premise scenario runner (PLAN-rmcp-executor-hardening.md, Design 16).

A suite is a module of this package. Importing it registers its scenarios through the `scenario` decorator; `load_all` imports every module, so a sibling plan adds a suite by adding one file here and touching nothing else. A scenario is a function of a `rediacc_ci.testrun.onprem_scenarios.Context` returning a `Result`; the runner turns each into one JSON verdict line.

`targets` names where a scenario can run: `onprem` (the local stack, `.onprem/stack.env`) and `bench` (`./rdc.sh --config eu-bench`). `--compare bench` runs only the scenarios that name both and fails when their verdicts or codes differ, which is the D49 parity tier; a scenario naming only `onprem` (anything that needs the daemon) is listed as skipped in a comparison, never silently dropped.

`needs_engine` marks a scenario that makes an app on the machine. The container machine is an sshd without renet, so there such a scenario is a failed verdict that names the reason, and nothing of it runs: a command that fails for want of an engine must not pass as the refusal a scenario looks for.
"""

from __future__ import annotations

import dataclasses
import importlib
import json
import pkgutil
import re
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    import subprocess
    from collections.abc import Callable

    from rediacc_ci.testrun.onprem_scenarios import Context

TARGETS = ("onprem", "bench")
SAID_LIMIT = 200
NO_ENGINE = "renet is not installed on %s"


@dataclasses.dataclass(frozen=True)
class Result:
    """One scenario's outcome: pass or fail, the exit code or HTTP status that decided it (None when none did), and a short reason."""

    ok: bool
    code: int | None = None
    detail: str = ""


def cli_data(stdout: str) -> object:
    """The `data` of the envelope `rdc --output json` prints; a ValueError when stdout is not one."""
    envelope = json.loads(stdout)
    if not isinstance(envelope, dict) or "data" not in envelope:
        raise ValueError("rdc --output json printed no envelope with data")
    return envelope["data"]


def errors_of(stdout: str) -> str:
    """The errors of the envelope `rdc` prints on stdout without a terminal, as one text; "" when stdout is no such envelope."""
    try:
        envelope = json.loads(stdout)
    except ValueError:
        return ""
    errors = envelope.get("errors") if isinstance(envelope, dict) else None
    named = [e for e in errors if isinstance(e, dict)] if isinstance(errors, list) else []
    return "; ".join("%s: %s" % (e.get("code"), e.get("message")) for e in named)


def said(done: subprocess.CompletedProcess[str]) -> str:
    """Why a command ended as it did: the errors of its envelope, else the end of stderr and of stdout. Without a terminal rdc writes the error to stdout, and stderr holds only the progress."""
    errors = errors_of(done.stdout)
    if errors:
        return errors[-2 * SAID_LIMIT :]
    ends = [text.strip()[-SAID_LIMIT:] for text in (done.stderr, done.stdout)]
    return " | ".join(end for end in ends if end) or "it printed nothing"


def on_container(ctx: Context) -> bool:
    """Whether the stack's machine is the sshd container, which has no renet."""
    return ctx.target == "onprem" and ctx.env.get("ONPREM_MACHINES") == "container"


def reached_without_engine(ctx: Context, text: str) -> bool:
    """Whether `text` is the answer a command ends with on the container machine: rdc reached it over SSH and named the missing renet. On any other machine that answer is a failure."""
    answer = re.escape(NO_ENGINE % ctx.value("ONPREM_MACHINE_NAME"))
    return on_container(ctx) and re.search(answer + r"(?![\w-])", text) is not None


def passed(detail: str = "", code: int | None = 0) -> Result:
    return Result(True, code, detail)


def failed(detail: str, code: int | None = None) -> Result:
    return Result(False, code, detail)


@dataclasses.dataclass(frozen=True)
class Scenario:
    suite: str
    name: str
    targets: tuple[str, ...]
    run: Callable[[Context], Result]
    needs_engine: bool = False


SUITES: dict[str, dict[str, Scenario]] = {}


def scenario(
    suite: str,
    name: str,
    targets: tuple[str, ...] = ("onprem",),
    *,
    needs_engine: bool = False,
) -> Callable[[Callable[[Context], Result]], Callable[[Context], Result]]:
    """Register `fn` as scenario `name` of `suite`. A duplicate name or an unknown target is a programming error and raises at import."""
    unknown = [t for t in targets if t not in TARGETS]
    if unknown or not targets:
        raise ValueError(
            "scenario %s/%s: targets %r must be drawn from %r" % (suite, name, targets, TARGETS)
        )

    def register(fn: Callable[[Context], Result]) -> Callable[[Context], Result]:
        members = SUITES.setdefault(suite, {})
        if name in members:
            raise ValueError("scenario %s/%s is registered twice" % (suite, name))
        members[name] = Scenario(suite, name, targets, fn, needs_engine)
        return fn

    return register


def load_all() -> dict[str, dict[str, Scenario]]:
    """Import every suite module and return the registry."""
    for info in pkgutil.iter_modules(__path__):
        importlib.import_module("%s.%s" % (__name__, info.name))
    return SUITES

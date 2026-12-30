"""The second run of the tests a push can have broken for a GitHub runner only: same tests, `GITHUB_ACTIONS=true` and `CI=true`.

WHY. On 2026-12-30 (run 52681473590) two parts of the Python suite were red on GitHub after a green full check here: `pytest_slow_ratchet.py` had begun to read GITHUB_ACTIONS (98b1ce7105), and the tests that drive it had only ever run with the variable unset. check_pytest.py runs this pass after a green suite, on a workstation only: a CI run has the environment already.

WHICH TESTS, in this order: a changed test file; a test whose import closure holds a changed module that reads one of ENV_NAMES; any other test whose import closure holds a changed module. The pass is bounded by BUDGET_S, priced by the junit times of the run that just ended, and a file the bound leaves out is counted and, in the first two groups, named.

WHAT IT CANNOT SEE: a test that starts the changed module as a program without importing it, a file left out by the bound, and everything else that differs on a runner (its user, its tools, its processor).

RUNNER_ENVIRONMENT IS NEVER SET. Code that changes the machine (infra/apt_mirror.py) acts only when it reads `github-hosted` there.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    import pathlib
    from collections.abc import Callable, Iterable, Mapping

# The names that tell code it runs on a runner; a module holding one of them as a string literal reads it.
ENV_NAMES = ("GITHUB_ACTIONS", "CI")
_READS_ENV = re.compile(r"""(["'])(?:%s)\1""" % "|".join(ENV_NAMES))
# The files a step appends to. Set to scratch files, so a test that writes one as it would on a runner does not fail for want of it.
COMMAND_FILES = ("GITHUB_ENV", "GITHUB_OUTPUT", "GITHUB_PATH", "GITHUB_STEP_SUMMARY")
# Recorded test-seconds the pass may cost per worker. The wall is about twice that: 476 of them on five workers took 194 s on a busy machine (2026-12-30), so this is about a minute.
BUDGET_S = 25.0
# Priced for a file with no recorded time.
UNKNOWN_S = 5.0


@dataclass
class Picked:
    files: list[str] = field(default_factory=list)
    # Left out by the bound: first the two groups that are named, then the count of the rest.
    left: list[str] = field(default_factory=list)
    left_importers: int = 0


def reads_runner_env(source: str) -> bool:
    return _READS_ENV.search(source) is not None


def pick(
    changed: Iterable[str],
    closures: Mapping[str, Iterable[str]],
    reads_env: Callable[[str], bool],
    seconds: Mapping[str, float],
    workers: int,
) -> Picked:
    """The test files to run again. `closures` is `{test file: the files it imports, transitively}`."""
    changed = set(changed)
    modules = {c for c in changed if c.endswith(".py") and c not in closures}
    env_modules = {m for m in modules if reads_env(m)}
    groups: tuple[list[str], list[str], list[str]] = ([], [], [])
    for test, closure in closures.items():
        reached = modules.intersection(closure)
        if test in changed:
            groups[0].append(test)
        elif reached & env_modules:
            groups[1].append(test)
        elif reached:
            groups[2].append(test)
    out = Picked()
    room = BUDGET_S * max(1, workers)
    for number, group in enumerate(groups):
        for test in sorted(group, key=lambda t: (seconds.get(t, UNKNOWN_S), t)):
            cost = seconds.get(test, UNKNOWN_S)
            if cost <= room:
                room -= cost
                out.files.append(test)
            elif number < 2:
                out.left.append(test)
            else:
                out.left_importers += 1
    out.files.sort()
    return out


def runner_env(base: Mapping[str, str], scratch: pathlib.Path) -> dict[str, str]:
    """`base` with what a runner sets, its command files created empty under `scratch`."""
    env = {**base, "CI": "true", "GITHUB_ACTIONS": "true"}
    env.pop("RUNNER_ENVIRONMENT", None)
    for name in COMMAND_FILES:
        target = scratch / name.lower()
        target.write_text("", encoding="utf-8")
        env[name] = str(target)
    return env

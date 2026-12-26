#!/usr/bin/env python3
"""Port of `.ci/scripts/private/run-account.sh`, the registered gate `check:ci-account-server`.

A thin wrapper: check that the `private/account` submodule is checked out, install its dependencies if nothing else has, and run one stage. It reimplements nothing that `private/account`'s own npm scripts do.

THIS MODULE IS WHAT `check:ci-account-server` RUNS, since W7P4-W. `package.json` spells the gate `PYTHONPATH=.ci python3 -m rediacc_ci.private.run_account test`, `scripts/ci-runner/manifest.ts` names this file as the gate's `leaf`, and `.github/workflows/ci-quality.yml` runs the same module form. The licence is
the ledger (deleted in commit:936280cd35), ten clean trees at `--assert --k 5`.

THE `---- gate ----` HEADER MOVED HERE when the twin was retired, the way `rediacc_ci.quality.staging_tag_guard` carries its own. `scripts/gate-bind.ts` resolves a gate by where its header lives, so one file claims `id: check:ci-account-server` and it is this one; the header's `run:` was already the module form, which is what the binder emits into the workflow.

-----------------------------------------------------------------------------
THE SUBMODULE GUARD HAS THREE ARMS AND THE MIDDLE ONE IS THE WHOLE POINT
-----------------------------------------------------------------------------
    package.json present    -> run the stage
    absent, `CI` == "true"  -> three `log_error` lines and EXIT 1
    absent, otherwise       -> two `log_warn` lines and EXIT 0

The twin's own comment says why the middle arm exists: `check:ci-account-server` is a gate in `ci-quality.yml`, and a silent exit 0 there means the account suite never ran while the job reported green.

IT IS HAND-ROLLED, NOT `require_submodule`. `common.sh:488-502` already answers this question with the same three arms, and the twin does not call it: it tests `-f "$ACCOUNT_DIR/package.json"` itself and writes five sentences of its own. `rediacc_ci.core.common.require_submodule` is therefore NOT used here either, because its wording differs ("Account server not available at <dir>,
skipping." against "<label> not available, skipping (this is a hard failure in CI)") and a port that swapped one for the other would change what a caller greps. The duplication belongs to the twin and is named rather than repaired.

`CI` is tested as the LITERAL `"${CI:-}" == "true"`, so `CI=1` and
`GITHUB_ACTIONS=true` with `CI` unset both take the LOCAL arm. Driven; the
differential pins both.

THE MARKER TEST IS `-f "$ACCOUNT_DIR/package.json"`, so an uninitialised submodule's empty directory takes the ABSENT arm, unlike `run-renet.sh`'s `-e` on the directory itself.

-----------------------------------------------------------------------------
`npm ci` RUNS BEFORE THE STAGE IS VALIDATED, AND THAT IS A REAL DEFECT
-----------------------------------------------------------------------------
The twin's order is `cd`, then `npm ci` if `node_modules` is absent, then the `case`. So `run-account.sh deploy` and `run-account.sh bogus` each perform a full clean install of the account server's dependency tree and only then refuse. Driven 2026-09-14 with a recording `npm` on a scratch PATH: both print `npm ci` before their refusal.

REPRODUCED, NOT FIXED, and the differential's `calls` comparison is what makes it visible: moving the validation earlier in the port would show up as a missing `npm ci` in the call log rather than as a silent improvement. Reported as a finding against the twin; reordering it is a cutover-box decision.

-----------------------------------------------------------------------------
THE `deploy` STAGE REFUSES, AND THE REFUSAL IS THE FEATURE
-----------------------------------------------------------------------------
Five `log_error` lines and exit 1. The twin records why: this stage used to run `npx wrangler deploy` from `private/account` with no `--config`, picking up that directory's local-dev `wrangler.toml`, whose worker name and D1 id are live nowhere, so the deploy published an orphan worker. Nothing invokes the stage. The five lines are reproduced verbatim, including the two-space
indents, because they name the seven real configs and the script that resolves them.

-----------------------------------------------------------------------------
WHAT IS SHELLED OUT TO
-----------------------------------------------------------------------------
`npm ci` and `npm run test`, each with the parent's stdout and stderr, and their exit status returned unchanged under `set -e`. The differential puts a recording `npm` on a scratch PATH and compares its argv AND its cwd, because a port that printed the same banner while running npm from the console root instead of `private/account` would satisfy a stdout-only comparison and test
the wrong
package.

`cd "$ACCOUNT_DIR"` really is a `cd`: `node_modules` is then tested RELATIVE to it, and both npm invocations inherit it. `os.chdir` is used rather than a
`cwd=` argument for exactly that reason.

-----------------------------------------------------------------------------
ENVIRONMENT
-----------------------------------------------------------------------------
One variable, `CI`, read with `os.environ.get("CI", "")` at the call site and
never through an `env = dict(os.environ)` alias, so the env-registry AST scanner
can see the name.

CONSOLE ROOT comes from this file's own location (`parents[3]`), matching the twin's `get_repo_root` (common.sh:205-210). `rediacc_ci.paths.repo_root()` is deliberately not used, on the `run_renet.py` precedent: it honours `$REDIACC_CI_ROOT` and the twin honours nothing.

---- gate ----
step: Run account integration tests
needs: none
id: check:ci-account-server
run: PYTHONPATH=.ci python3 -m rediacc_ci.private.run_account test
lane: quality-account
---- end gate ----
"""

from __future__ import annotations

import inspect
import json
import os
import pathlib
import subprocess
import sys

from rediacc_ci import log

# `STAGE="${1:-quality}"`. Three are handled; anything else is refused by name.
DEFAULT_STAGE = "quality"
TEST_STAGES = ("quality", "test")
DEPLOY_STAGE = "deploy"

# `[[ "${CI:-}" == "true" ]]`: the literal, not `is_ci()`.
CI_TRUE = "true"

# The five lines the `deploy` stage refuses with, verbatim from the twin including the two-space continuation indents, except the last, which names the Python port rediacc_ci.deploy.deploy_account in place of the deleted deploy-account.sh (the delta its golden header records).
DEPLOY_REFUSAL = (
    "This stage cannot deploy the account server.",
    "Production and edge are the seven configs under workers/account/:",
    "  wrangler.{eu,us,asia}.toml, wrangler.edge-{eu,us,asia}.toml, wrangler.bench-eu.toml",
    "Deploy through the script that resolves them:",
    "  PYTHONPATH=.ci python3 -m rediacc_ci.deploy.deploy_account --region <eu|us|asia> [--target edge]",
)


def console_root() -> pathlib.Path:
    """The repository root, derived the way the twin derives it: from the subject file's own path, never from cwd and never from an env override."""
    # This file: <root>/.ci/rediacc_ci/private/run_account.py
    return pathlib.Path(__file__).resolve().parents[3]


def _shell_diagnostic(message: str) -> str:
    """`<$0>: line <n>: <message>`, the shape bash puts on a script's stderr.

    The line number is the CALLER's, taken from the live frame rather than hard-coded, so it cannot go stale when this file is reflowed.
    """
    frame = inspect.currentframe()
    back = frame.f_back if frame is not None else None
    lineno = back.f_lineno if back is not None else 0
    return "%s: line %d: %s" % (sys.argv[0], lineno, message)


def stage_of(argv: list[str]) -> str:
    """`"${1:-quality}"`: unset OR EMPTY yields `quality`, and `$2` onward is
    ignored. `run-account.sh test deploy` runs the tests and says nothing about the second word; reproduced deliberately, not endorsed."""
    return argv[0] if argv and argv[0] else DEFAULT_STAGE


def shard_of(argv: list[str]) -> str:
    """The `<k>/<n>` of `--shard=<k>/<n>` after the stage, or "" for the whole suite."""
    given = [a.removeprefix(SHARD_FLAG + "=") for a in argv[1:] if a.startswith(SHARD_FLAG + "=")]
    return given[-1] if given else ""


def _npm(args: list[str]) -> int:
    """One `npm` invocation under `set -e`: its status, or bash's 127.

    A missing `npm` is bash's `command not found` on STDERR and status 127, which is what a caller sees today and what the differential pins. The port has no shell to produce that line, so it is composed by hand.
    """
    try:
        return subprocess.run(["npm", *args], check=False).returncode
    except FileNotFoundError:
        print(_shell_diagnostic("npm: command not found"), file=sys.stderr, flush=True)
        return 127


CARRY_SCRIPT = ("scripts", "ci-runner", "account-unit-carry.ts")
UNIT_PREFIX = "account-server:"
SHARD_FLAG = "--shard"
# path-trace.ts COLD_CACHE_ENV exports this as "0" for every traced command: a warm carry store would run only the moved units, so the trace would record a fraction of the suite's read set and trace-honest would vouch for paths it never saw read.
CARRY_OFF_ENV = "CI_UNIT_CARRY"
# The vitest JSON report of a carried run, relative to the console root: a red run records the files it marks passed (`account-unit-carry.ts record --report`), so one red file does not send every file that passed beside it into the next run (item 37731e01).
REPORT_PATH = ".ci/cache/account-units/vitest-report.json"


def _carry_plan(root: pathlib.Path) -> dict | None:
    """The per-unit carry plan (PLAN-ciquick-gate-contract K7), or None for a plain full run.

    None when `CI` is true (CI has no carry store and runs every file), when `CI_UNIT_CARRY` is "0" (a path trace, which must see the cold read set), when the planner file is absent (the differential's fixture copies hold only this module), or when the planner fails: each of those is the old behaviour, never a skipped test.
    """
    script = root.joinpath(*CARRY_SCRIPT)
    if (
        os.environ.get("CI", "") == CI_TRUE
        or os.environ.get(CARRY_OFF_ENV, "") == "0"
        or not script.is_file()
    ):
        return None
    done = subprocess.run(
        ["npx", "tsx", str(script), "plan"], cwd=root, capture_output=True, text=True, check=False
    )
    if done.returncode != 0:
        log.warn(
            "unit carry plan failed (rc=%d), running every file: %s"
            % (done.returncode, done.stderr.strip()[-300:])
        )
        return None
    lines = done.stdout.strip().splitlines()
    try:
        plan = json.loads(lines[-1]) if lines else None
    except ValueError:
        plan = None
    if not (
        isinstance(plan, dict)
        and isinstance(plan.get("carried"), int)
        and isinstance(plan.get("total"), int)
        and isinstance(plan.get("run"), list)
    ):
        log.warn(
            "unit carry plan printed no plan (rc=0), running every file: %r" % done.stdout[-300:]
        )
        return None
    return plan


def _run_tests(root: pathlib.Path, shard: str = "") -> int:
    """`npm run test`, narrowed to the units whose hash moved since they last passed.

    A carried run also writes vitest's JSON report. A `--reporter` on the command line replaces vitest's own choice, so the console reporter is named too: `minimal`, the one vitest 5 picks under an agent (defaults chunk: `isAgent ? "minimal" : "default"`), failures and the summary only; `default` printed every test's stdout, 249,514 lines against 219 on the same tree. CI never carries, so its run keeps vitest's choice. Green, every planned unit is recorded; red, only the files the report marks passed (`record --report`), and no report (a killed run) records nothing. The verdict is always the suite's own exit code.
    """
    if shard:
        # vitest cuts its file list into `<n>` parts and runs the k-th. Such a run reads and writes no carry record: it saw a part of the suite only.
        return _npm(["run", "test", "--", "--shard=%s" % shard])
    plan = _carry_plan(root)
    if plan is not None and plan["carried"] > 0 and not plan["run"]:
        log.step(
            "All %d account test files carried (nothing they depend on changed)." % plan["total"]
        )
        return 0
    report = root / REPORT_PATH
    reporter = []
    if plan is not None:
        report.parent.mkdir(parents=True, exist_ok=True)
        report.unlink(missing_ok=True)
        reporter = ["--reporter=minimal", "--reporter=json", "--outputFile.json=%s" % report]
    if plan is None or plan["carried"] == 0:
        rc = _npm(["run", "test", *(["--", *reporter] if reporter else [])])
    else:
        log.step(
            "Running %d of %d account test files; %d carried."
            % (len(plan["run"]), plan["total"], plan["carried"])
        )
        rc = _npm(["run", "test", "--", *reporter, *[u[len(UNIT_PREFIX) :] for u in plan["run"]]])
    if plan is None:
        return rc
    tool = ["npx", "tsx", str(root.joinpath(*CARRY_SCRIPT)), "record"]
    if rc == 0:
        subprocess.run(tool, cwd=root, check=False)
    elif report.is_file():
        subprocess.run([*tool, "--report", str(report)], cwd=root, check=False)
    return rc


def main(argv: list[str]) -> int:
    stage = stage_of(argv)
    account_dir = console_root() / "private" / "account"

    # A missing submodule must not read as "tests passed".
    if not (account_dir / "package.json").is_file():
        if os.environ.get("CI", "") == CI_TRUE:
            log.error(
                "Account server not available at %s (submodule not checked out)." % account_dir
            )
            log.error("CI=true: failing rather than reporting success for tests that never ran.")
            log.error("Check out the submodule, or drop this gate from the job that needs it.")
            return 1
        log.warn("Account server not available at %s, skipping." % account_dir)
        log.warn("CI is not 'true', so absence is a soft skip here; in CI it is a hard failure.")
        return 0

    try:
        os.chdir(account_dir)
    except OSError as exc:
        # Unreachable in practice: `package.json` was just seen inside this directory. Here so a race (the submodule vanishing between the two syscalls) exits like the shell rather than raising a traceback.
        print(
            _shell_diagnostic("cd: %s: %s" % (account_dir, exc.strerror)),
            file=sys.stderr,
            flush=True,
        )
        return 1

    # The directory just entered, exactly as `[[ ! -d node_modules ]]` means it. BEFORE the stage is validated -- see the docstring; that ordering is a defect being reproduced, and the call log is where it stays visible.
    #
    # SPELLED ABSOLUTE rather than relative, 2026-09-21, and the behaviour is identical: the `os.chdir(account_dir)` twelve lines up is what made the bare name correct, so joining the same directory explicitly answers the same question without depending on it. The relative spelling was the shape check:ci-tree-shape reports, because a reader cannot tell it from the one that really
    # does answer the caller's working directory -- which is how a second reggate ledger came to be written under .claude/hooks/stop/agent/.
    if not (account_dir / "node_modules").is_dir():
        rc = _npm(["ci"])
        if rc != 0:
            return rc

    if stage in TEST_STAGES:
        log.step("Running account tests...")
        # `set -e`: npm's own status, unchanged, and nothing added on success.
        return _run_tests(console_root(), shard_of(argv))

    if stage == DEPLOY_STAGE:
        for line in DEPLOY_REFUSAL:
            log.error(line)
        return 1

    log.error("Unknown stage: %s" % stage)
    return 1


if __name__ == "__main__":
    from rediacc_ci.quality import gate_args

    # `main` reads `$1` as the stage and drops `$2` onward, which is how `test deploy` ran the tests and said nothing about `deploy`. One bare argument, first, and no flag.
    _parsed = gate_args.parse(
        "run_account.py", sys.argv[1:], equals=(SHARD_FLAG,), positional="<stage>"
    )
    if len(_parsed.positionals) > 1 or _parsed.argv[:1] != _parsed.positionals[:1]:
        print(
            "run_account.py: takes one stage and after it only --shard=<k>/<n>, got %r (accepted: <stage>, --shard=<value>)"
            % sys.argv[1:],
            file=sys.stderr,
        )
        raise SystemExit(2)
    raise SystemExit(main(sys.argv[1:]))

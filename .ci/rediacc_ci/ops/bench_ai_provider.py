"""Configure the AI provider of the operator's bench org (operator ask 2026-11-29: a bench account should have its AI provider set without a portal visit).

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.bench_ai_provider [--region eu|us|asia]

BENCH ONLY. The run refuses any region, server or rdc config that is not a bench's own (`login_bench.parse_target`, exit 2) before it reads a credential, and `login_bench` calls `seed` as its last step so every login leaves the provider set.

WHERE A PROVIDER LIVES. An AI provider profile is a secret leaf of the zero-knowledge encrypted config (`ai.providers.<name>` of PLAN-console-ai-providers.md D2); the account server never holds it and has no route that sets one. So the seed goes through the CLI the portal's own write path uses, `rdc --config <bench> config field set --pointer /ai/providers/anthropic --new -`, which pushes the edit to the config store. The profile, key included, travels on the child's STDIN (`--new -`), never on argv, and nothing here prints or logs it.

THE KEY. The store holds no Anthropic API key. The one Anthropic credential the `bench-login-<region>` profile binds is ANTHROPIC_CLAUDE_CODE_OAUTH_TOKEN (optional), a Claude Code OAuth token, which Anthropic accepts as a bearer token with the `oauth-2025-04-20` beta header (PLAN-console-ai-providers.md AP-L1). An unset or placeholder token skips the step, naming the entry.

IDEMPOTENT. A config that already carries `/ai/providers/anthropic` is left alone (a secret leaf is replaced through `rdc config field rotate` at a terminal, which an agent cannot do); `/ai/default` is set only when absent.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
from collections.abc import Callable, Mapping, Sequence

from rediacc_ci import log, paths
from rediacc_ci.ops import bench_preflight, login_bench

# login_bench imports this module, so nothing of it is read at import time (its PROFILE_ROLE is "login").
PROFILE_ROLE = "login"
CREDENTIAL_ENV = "ANTHROPIC_CLAUDE_CODE_OAUTH_TOKEN"
PROVIDER_NAME = "anthropic"
PROVIDER_POINTER = "/ai/providers/" + PROVIDER_NAME
DEFAULT_POINTER = "/ai/default"
# packages/shared/src/config/well-known.generated.ts WK_ANTHROPIC_API_BASE and the `anthropic` preset of packages/shared/src/ai/presets.ts.
BASE_URL = "https://api.anthropic.com/v1"
MODEL = "claude-sonnet-5-5"
OAUTH_BETA = "oauth-2025-04-20"

# (argv, env, stdin text or None) -> (rc, stdout). Stdout is never echoed.
Exec = Callable[[Sequence[str], Mapping[str, str], str | None], tuple[int, str]]


def _exec(argv: Sequence[str], env: Mapping[str, str], stdin: str | None) -> tuple[int, str]:
    proc = subprocess.run(
        list(argv),
        env=dict(env),
        cwd=str(paths.repo_root()),
        input=stdin,
        stdout=subprocess.PIPE,
        text=True,
        check=False,
    )
    return proc.returncode, proc.stdout or ""


def profile(token: str) -> dict:
    """The Anthropic profile for an OAuth bearer token (packages/shared/src/ai/profile.ts ProfileSchema)."""
    return {
        "format": "anthropic-messages",
        "baseURL": BASE_URL,
        "key": token,
        "authScheme": "bearer",
        "model": MODEL,
        "headers": {"anthropic-beta": OAUTH_BETA},
        "capabilities": {
            "tools": True,
            "streaming": True,
            "parallelToolCalls": True,
            "vision": True,
        },
        "preset": PROVIDER_NAME,
    }


def _token(env: Mapping[str, str]) -> str | None:
    value = (env.get(CREDENTIAL_ENV) or "").strip()
    return None if not value or value == login_bench.PLACEHOLDER else value


def _field(config: str, *args: str) -> list[str]:
    return [
        str(paths.repo_root() / "rdc.sh"),
        "--config",
        config,
        "-o",
        "json",
        "config",
        "field",
        *args,
    ]


# `rdc config field get` exits 0 with the value, and 2 (INVALID_ARGUMENTS, packages/cli/src/types/index.ts EXIT_CODES) for a pointer the config does not hold. Any other exit is a failed read, not an absent value.
POINTER_ABSENT_RC = 2


def _present(config: str, pointer: str, env: Mapping[str, str], run: Exec) -> bool:
    """True when the config already holds a value at POINTER (the CLI redacts a secret leaf). False only for the CLI's own "pointer not found" exit; any other failure raises, so a transient read error never reads as absent and overwrites an existing provider."""
    rc, _ = run(_field(config, "get", "--pointer", pointer), env, None)
    if rc == 0:
        return True
    if rc == POINTER_ABSENT_RC:
        return False
    raise login_bench.LoginError(
        "reading %s on %s failed (exit %d); nothing was written" % (pointer, config, rc), rc=1
    )


def refusal(target: login_bench.Target) -> login_bench.LoginError:
    return login_bench.LoginError(
        "bench_ai_provider refuses %s at %s: it writes a bench's own config only"
        % (target.config, target.server),
        rc=2,
    )


def seed(target: login_bench.Target, env: Mapping[str, str], run: Exec = _exec) -> str:
    """Set the Anthropic provider on `target`'s bench config; return "created", "exists" or "skipped". Refuses (LoginError rc 2) a target that is not a bench's own. Raises LoginError when the CLI refuses the write; the message never carries the token."""
    if target not in {login_bench.target_for(r) for r in login_bench.REGION_CONFIGS}:
        raise refusal(target)
    token = _token(env)
    if token is None:
        log.warn(
            "%s is unset or a placeholder: the AI provider of %s is not configured (entry %s)"
            % (CREDENTIAL_ENV, target.config, login_bench._bws_entry(CREDENTIAL_ENV))
        )
        return "skipped"
    child = login_bench.base_env(env)
    child.pop(CREDENTIAL_ENV, None)
    config = target.config
    if _present(config, PROVIDER_POINTER, child, run):
        outcome = "exists"
    else:
        log.step(
            "Setting the Anthropic AI provider on %s (config field set, key on stdin)" % config
        )
        rc, _ = run(
            _field(config, "set", "--pointer", PROVIDER_POINTER, "--new", "-"),
            child,
            json.dumps(profile(token)),
        )
        if rc != 0:
            raise login_bench.LoginError(
                "setting %s on %s failed (exit %d)" % (PROVIDER_POINTER, config, rc), rc=1
            )
        outcome = "created"
    if not _present(config, DEFAULT_POINTER, child, run):
        rc, _ = run(
            _field(config, "set", "--pointer", DEFAULT_POINTER, "--new", PROVIDER_NAME),
            child,
            None,
        )
        if rc != 0:
            raise login_bench.LoginError(
                "setting %s on %s failed (exit %d)" % (DEFAULT_POINTER, config, rc), rc=1
            )
    return outcome


def _reexec(argv: Sequence[str], region: str) -> int | None:
    """This entry under the bench's login profile; None when it is already bound."""
    bound = [p for p in (os.environ.get("REDIACC_BWS_PROFILES") or "").split(",") if p]
    profile_name = bench_preflight.profile_for(PROFILE_ROLE, region)
    if profile_name in bound:
        return None
    env = dict(os.environ)
    ci = str(paths.repo_root() / ".ci")
    env["PYTHONPATH"] = ci + (os.pathsep + env["PYTHONPATH"] if env.get("PYTHONPATH") else "")
    return subprocess.run(
        [
            sys.executable,
            "-m",
            "rediacc_ci.core.bws_env",
            "exec",
            "--profile",
            profile_name,
            "--",
            sys.executable,
            "-m",
            "rediacc_ci.ops.bench_ai_provider",
            *argv,
        ],
        env=env,
        check=False,
    ).returncode


def main(argv: Sequence[str] | None = None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    try:
        target = login_bench.parse_target(args)
        rebound = _reexec(args, target.region)
        if rebound is not None:
            return rebound
        outcome = seed(target, os.environ)
    except login_bench.LoginError as exc:
        log.error(str(exc))
        return exc.rc
    log.info("AI provider of %s: %s" % (target.config, outcome))
    return 0


if __name__ == "__main__":
    sys.exit(main())

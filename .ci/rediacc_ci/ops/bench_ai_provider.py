"""Configure and test the AI provider of the operator's bench org (operator asks 2026-11-29: a bench account has its AI provider set without a portal visit, on a real Anthropic API key, and an agent can run the portal's provider test).

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.bench_ai_provider [--region eu|us|asia]
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.bench_ai_provider smoke [--region eu|us|asia]

BENCH ONLY. Both verbs refuse any region, server or rdc config that is not a bench's own (`login_bench.parse_target`, exit 2) before they read a credential, and `login_bench` calls `seed` as its last step so every login leaves the provider set.

WHERE A PROVIDER LIVES. An AI provider profile is a secret leaf of the zero-knowledge encrypted config (`ai.providers.<name>` of PLAN-console-ai-providers.md D2); the account server never holds it and has no route that sets one. So the seed goes through the CLI the portal's own write path uses, `rdc --config <bench> config field set --pointer /ai/providers/anthropic --new -`, which pushes the edit to the config store. The profile, key included, travels on the child's STDIN (`--new -`), never on argv, and nothing here prints or logs it.

THE KEY. ANTHROPIC_API_KEY_BENCH (optional in every `bench-login-<region>` profile) is the bench orgs' Anthropic API key, sent as `x-api-key`. Its own name, not ANTHROPIC_API_KEY: that is the SDK's ambient variable (the `residue` of .ci/config/secret-supply.json), and binding a store entry under it would hand the key to every SDK a bound child runs. When the key is unset or still a placeholder, the seed falls back, with a warning, to ANTHROPIC_CLAUDE_CODE_OAUTH_TOKEN (bound by `bench-login-eu` alone), a Claude Code sign-in token that Anthropic accepts as a bearer token with the `oauth-2025-04-20` beta header (PLAN-console-ai-providers.md AP-L1) and rate-limits hard (the portal's test answered HTTP 429 on it, worklist #353f1515). Neither set skips the step, naming the entries.

IDEMPOTENT, AND NEVER REPLACED HERE. The seed reads `config field get --digest` of the stored profile (an unkeyed SHA-256 over its canonical JSON, packages/cli/src/schema/fingerprint.ts) and compares it with the same digest of the profile the store's credential builds (`canonical_json` mirrors packages/shared/src/config-schema/walker.ts). Equal is left alone; absent is created; different is left as it is, with a warning that names the command: the CLI takes a new value for a stored key only from somebody who knows the old one, or from a person at a terminal (`config field rotate`). `/ai/default` is set only when absent.

THE AGENT ORG STORE. The browser checks (the UI crawl, the chat drills) run in the agent org `bench_store provision` recorded in `.ci/cache/bench-store/<region>.json` ("Agent bench"), whose store is not the one the CLI config enrolled in; a profile seeded only through the CLI left that org's chat answering AI_PROFILE_UNRESOLVED (bench crawl 2026-12-01). So `seed` also writes the same profile into the agent store, through private/account/e2e/scripts/bench-store-ai-seed.ts: a node child signs nothing itself, takes a 2FA session of the bench login user (`bench_store.sign_in`) and the store's recovery code (BENCH_STORE_RECOVERY_CODE) in its environment and the profile on stdin, opens the store through its recovery slot, and pushes the next version only when the profile or the default differs. That open counts as one recovery-code use on the server. No agent org recorded, or no code bound, skips this half with a line saying so; a failed write raises like the CLI half. `bench_store provision` seeds a store it has just created the same way.

THE SMOKE. `smoke` runs .ci/scripts/ops/bench-ai-smoke.ts under the bench config: the portal's test on save (POST /console/ai/test, the executor's /v1/ai/test in packages/cli/src/services/serve/ai-profile-routes.ts) is `runSmoke` over `createProviderModel(profile)`, and the script calls those two on the config's default profile, read through the CLI's config service instead of a browser CEK grant. It prints the status, latency and what the turn showed (tool calls, streaming), never the key; exit 0 on a pass, 1 on a failed smoke.
"""

from __future__ import annotations

import hashlib
import importlib
import json
import os
import subprocess
import sys
from collections.abc import Callable, Mapping, Sequence

from rediacc_ci import log, paths
from rediacc_ci.ops import bench_preflight, login_bench
from rediacc_ci.well_known import ANTHROPIC_API_BASE

# login_bench imports this module, so nothing of it is read at import time (its PROFILE_ROLE is "login").
PROFILE_ROLE = "login"
API_KEY_ENV = "ANTHROPIC_API_KEY_BENCH"
SIGN_IN_ENV = "ANTHROPIC_CLAUDE_CODE_OAUTH_TOKEN"
CREDENTIAL_ENVS = (API_KEY_ENV, SIGN_IN_ENV)
# The value an entry holds before the operator pastes the real one: the repo-wide placeholder (login_bench.PLACEHOLDER, spelled out because login_bench is only partly initialised when it imports this module; a test holds the two equal) and the one ANTHROPIC_API_KEY_BENCH was created with.
PLACEHOLDERS = frozenset({"PLACEHOLDER-operator-fills", "PASTE-ANTHROPIC-API-KEY-HERE"})
SMOKE_SCRIPT = (".ci", "scripts", "ops", "bench-ai-smoke.ts")
PROVIDER_NAME = "anthropic"
PROVIDER_POINTER = "/ai/providers/" + PROVIDER_NAME
DEFAULT_POINTER = "/ai/default"
# WK_ANTHROPIC_API_BASE, the value the `anthropic` preset of packages/shared/src/ai/presets.ts also reads.
BASE_URL = ANTHROPIC_API_BASE
MODEL = "claude-sonnet-5-6"
OAUTH_BETA = "oauth-2025-04-20"

# The agent-store child, under private/account/e2e (bench-store-ai-seed.ts).
AGENT_SEED_SCRIPT = ("scripts", "bench-store-ai-seed.ts")
E2E_PARTS = ("private", "account", "e2e")
TSX_PARTS = ("private", "account", "node_modules", ".bin", "tsx")
AGENT_OUTCOMES = frozenset({"created", "replaced", "unchanged"})

# (argv, env, stdin text or None) -> (rc, stdout). Stdout is never echoed; stderr goes to the terminal.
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


def profile(credential: str, scheme: str = "x-api-key") -> dict:
    """The Anthropic profile for `credential` (packages/shared/src/ai/profile.ts ProfileSchema): an API key as `x-api-key`, or a sign-in token as a bearer with the OAuth beta header."""
    built: dict = {
        "format": "anthropic-messages",
        "baseURL": BASE_URL,
        "key": credential,
        "authScheme": scheme,
        "model": MODEL,
        "capabilities": {
            "tools": True,
            "streaming": True,
            "parallelToolCalls": True,
            "vision": True,
        },
        "preset": PROVIDER_NAME,
    }
    if scheme == "bearer":
        built["headers"] = {"anthropic-beta": OAUTH_BETA}
    return built


def _value(env: Mapping[str, str], name: str) -> str | None:
    value = (env.get(name) or "").strip()
    return None if not value or value in PLACEHOLDERS else value


def credential(env: Mapping[str, str]) -> tuple[str, str] | None:
    """(value, auth scheme) of the credential to seed: the API key, else the sign-in token with a warning, else None."""
    key = _value(env, API_KEY_ENV)
    if key is not None:
        return key, "x-api-key"
    token = _value(env, SIGN_IN_ENV)
    if token is not None:
        log.warn(
            "%s is unset or a placeholder: falling back to the Claude Code sign-in token %s, which Anthropic rate-limits (entry %s)"
            % (API_KEY_ENV, SIGN_IN_ENV, login_bench._bws_entry(API_KEY_ENV))
        )
        return token, "bearer"
    return None


def canonical_json(value: object) -> str:
    """packages/shared/src/config-schema/walker.ts `canonicalJson`: sorted keys, no whitespace, `@null` for null. Keys sort by code point, which equals the walker's UTF-16 order for the ASCII keys a profile has."""
    if value is None:
        return "@null"
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, str):
        return json.dumps(value, ensure_ascii=False)
    if isinstance(value, (int, float)):
        return str(value)
    if isinstance(value, list):
        return "[" + ",".join(canonical_json(v) for v in value) + "]"
    if isinstance(value, dict):
        return (
            "{"
            + ",".join(
                "%s:%s" % (json.dumps(k, ensure_ascii=False), canonical_json(value[k]))
                for k in sorted(value)
            )
            + "}"
        )
    return str(value)


def digest(value: object) -> str:
    """packages/cli/src/schema/fingerprint.ts `digestForPointer` over `value`."""
    return hashlib.sha256(canonical_json(value).encode("utf-8")).hexdigest()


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


def _read(config: str, pointer: str, env: Mapping[str, str], run: Exec) -> str | None:
    """The stored digest at POINTER, or None for the CLI's own "pointer not found" exit. Any other failure raises, so a transient read error never reads as absent and overwrites an existing provider."""
    rc, out = run(_field(config, "get", "--pointer", pointer, "--digest"), env, None)
    if rc == POINTER_ABSENT_RC:
        return None
    if rc == 0:
        try:
            found = json.loads(out)["data"]["digest"]
        except (ValueError, KeyError, TypeError):
            found = None
        if isinstance(found, str) and len(found) == 64:
            return found
        raise login_bench.LoginError(
            "reading %s on %s answered no digest; nothing was written" % (pointer, config), rc=1
        )
    raise login_bench.LoginError(
        "reading %s on %s failed (exit %d); nothing was written%s"
        % (pointer, config, rc, _remedy_hint(out)),
        rc=1,
    )


def _remedy_hint(text: str) -> str:
    """`; run <REMEDY_ALL>` when `text` is the CLI saying the login is tied to another address or absent (a new IP is registered for all three benches at once, operator ruling 2026-11-29); empty otherwise."""
    return "; run `%s`" % login_bench.REMEDY_ALL if login_bench.login_needed(text) else ""


def refusal(target: login_bench.Target) -> login_bench.LoginError:
    return login_bench.LoginError(
        "bench_ai_provider refuses %s at %s: it writes a bench's own config only"
        % (target.config, target.server),
        rc=2,
    )


def _key(target: login_bench.Target) -> tuple[str, str, str]:
    return (target.region, target.server, target.config)


def _require_bench(target: login_bench.Target) -> None:
    # Fields, not dataclass equality: `python3 -m rediacc_ci.ops.login_bench` runs that module as __main__, so the Target it passes is a different class from the imported module's and never compares equal.
    if _key(target) not in {_key(login_bench.target_for(r)) for r in login_bench.REGION_CONFIGS}:
        raise refusal(target)


def _child_env(env: Mapping[str, str]) -> dict[str, str]:
    child = login_bench.base_env(env)
    for name in CREDENTIAL_ENVS:
        child.pop(name, None)
    return child


def seed(
    target: login_bench.Target,
    env: Mapping[str, str],
    run: Exec = _exec,
    agent: Callable[..., str] | None = None,
) -> str:
    """Set the Anthropic provider on `target`'s bench config, then on the agent org's store (`agent`, default `seed_agent_store`); return the CLI config's "created", "outdated" (another key is stored, which only a person replaces), "unchanged" or "skipped". Refuses (LoginError rc 2) a target that is not a bench's own. Raises LoginError when either write is refused; the message never carries the credential."""
    outcome = _seed_cli_config(target, env, run)
    if outcome != "skipped":
        agent_outcome = (agent or seed_agent_store)(target, env)
        log.info("AI provider of the agent org store on %s: %s" % (target.server, agent_outcome))
    return outcome


def _seed_cli_config(target: login_bench.Target, env: Mapping[str, str], run: Exec) -> str:
    _require_bench(target)
    chosen = credential(env)
    if chosen is None:
        log.warn(
            "%s and %s are unset or placeholders: the AI provider of %s is not configured (entries %s, %s)"
            % (
                API_KEY_ENV,
                SIGN_IN_ENV,
                target.config,
                login_bench._bws_entry(API_KEY_ENV),
                login_bench._bws_entry(SIGN_IN_ENV),
            )
        )
        return "skipped"
    wanted = profile(*chosen)
    child = _child_env(env)
    config = target.config
    stored = _read(config, PROVIDER_POINTER, child, run)
    if stored == digest(wanted):
        outcome = "unchanged"
    elif stored is not None:
        outcome = "outdated"
        log.warn(
            "%s holds another AI key than the environment. A stored key is replaced only by a person: run `rdc --config %s config field rotate --pointer %s/key --new <key>` at a terminal. The old key stays in use until then"
            % (config, config, PROVIDER_POINTER)
        )
    else:
        outcome = "created"
        log.step(
            "Setting the Anthropic AI provider on %s (%s, config field set, key on stdin)"
            % (config, wanted["authScheme"])
        )
        # `--current null` says that nothing is there yet, which an agent has to state.
        rc, set_out = run(
            _field(
                config,
                "set",
                "--pointer",
                PROVIDER_POINTER,
                "--new",
                "-",
                "--current",
                "null",
            ),
            child,
            json.dumps(wanted),
        )
        if rc != 0:
            raise login_bench.LoginError(
                "setting %s on %s failed (exit %d)%s"
                % (PROVIDER_POINTER, config, rc, _remedy_hint(set_out)),
                rc=1,
            )
    if _read(config, DEFAULT_POINTER, child, run) is None:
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


def _agent_exec(argv: Sequence[str], env: Mapping[str, str], stdin: str | None) -> tuple[int, str]:
    """The agent-store child, run from private/account/e2e; stdout captured, stderr to the terminal."""
    proc = subprocess.run(
        list(argv),
        env=dict(env),
        cwd=str(paths.repo_root().joinpath(*E2E_PARTS)),
        input=stdin,
        stdout=subprocess.PIPE,
        text=True,
        check=False,
    )
    return proc.returncode, proc.stdout or ""


def seed_agent_store(
    target: login_bench.Target,
    env: Mapping[str, str],
    *,
    run: Exec = _agent_exec,
    account: login_bench.Poster | None = None,
    code: str | None = None,
    directory: str | None = None,
) -> str:
    """Set the Anthropic provider in the agent org's store that `bench_store provision` recorded for `target`'s region; return "created", "replaced", "unchanged" or "skipped". `account` reuses a signed-in session (else one is signed in), `code` overrides BENCH_STORE_RECOVERY_CODE (a store provisioned a moment ago). Refuses a target that is not a bench's own; raises LoginError when the child fails or answers no outcome."""
    # Resolved at call time: bench_store imports login_bench, which imports this module, so a
    # top-level import would read login_bench half-initialised.
    bench_store = importlib.import_module("rediacc_ci.ops.bench_store")

    _require_bench(target)
    chosen = credential(env)
    if chosen is None:
        log.warn(
            "neither %s nor %s is set: the agent org store is not seeded"
            % (API_KEY_ENV, SIGN_IN_ENV)
        )
        return "skipped"
    state = bench_store.read_state(target.region, directory or bench_store.state_dir())
    if state is None:
        log.step(
            "no agent org recorded for %s (bench_store provision): its store is not seeded"
            % target.region
        )
        return "skipped"
    raw = code if code is not None else bench_store.stored_code(env)
    if raw is None:
        log.warn(
            "%s is not bound: the agent org store of %s is not seeded"
            % (login_bench.store_name(bench_store.CODE_ENV, target.region), target.region)
        )
        return "skipped"
    try:
        canonical = bench_store.canonical_code(raw)
    except ValueError as exc:
        raise login_bench.LoginError(
            "the agent store's recovery code is malformed: %s" % exc, rc=1
        ) from None
    if account is None:
        account = login_bench.AccountApi(target.server)
        bench_store.sign_in(
            account, login_bench.read_values(env, target.region), org_id=state["orgId"]
        )
    store_id = bench_store.store_of(account, state["orgId"])
    if store_id is None:
        raise login_bench.LoginError(
            "the recorded agent org %s holds no store; run bench_store provision"
            % bench_store.cut(state["orgId"]),
            rc=1,
        )
    child = _child_env(env)
    child.pop(bench_store.CODE_ENV, None)
    child.update(
        {
            "BENCH_STORE_ORIGIN": target.server,
            "BENCH_STORE_ID": store_id,
            "BENCH_STORE_COOKIES": bench_store.cookie_header(account),
            "BENCH_STORE_RECOVERY_CODE": canonical,
        }
    )
    root = paths.repo_root()
    argv = [str(root.joinpath(*TSX_PARTS)), os.path.join(*AGENT_SEED_SCRIPT)]
    log.step(
        "Seeding the Anthropic AI provider into the agent org store %s (bench-store-ai-seed.ts, key on stdin)"
        % bench_store.cut(store_id)
    )
    rc, out = run(argv, child, json.dumps({"name": PROVIDER_NAME, "profile": profile(*chosen)}))
    answer = None
    for line in reversed(out.splitlines()):
        if line.startswith("{"):
            try:
                answer = json.loads(line)
            except ValueError:
                continue
            break
    outcome = answer.get("outcome") if isinstance(answer, dict) else None
    if rc != 0 or not isinstance(outcome, str) or outcome not in AGENT_OUTCOMES:
        raise login_bench.LoginError(
            "seeding the agent org store %s failed (exit %d)%s"
            % (bench_store.cut(store_id), rc, _remedy_hint(out)),
            rc=1,
        )
    return str(outcome)


def _redact(text: str, env: Mapping[str, str]) -> str:
    for name in CREDENTIAL_ENVS:
        value = (env.get(name) or "").strip()
        if len(value) >= 8:
            text = text.replace(value, "<redacted>")
    return text


# Where the smoke child's stderr tail starts in the captured text.
STDERR_MARK = "--- stderr ---\n"


def _smoke_exec(argv: Sequence[str], env: Mapping[str, str], stdin: str | None) -> tuple[int, str]:
    """The smoke child: stdout captured, stderr captured too, since the AI SDK logs the provider's error object there; the caller relays only a redacted tail of it, on a crash."""
    proc = subprocess.run(
        list(argv),
        env=dict(env),
        cwd=str(paths.repo_root()),
        input=stdin,
        capture_output=True,
        text=True,
        check=False,
    )
    out = proc.stdout or ""
    if proc.returncode not in (0, 1, 2):
        out += "\n" + STDERR_MARK + (proc.stderr or "")
    return proc.returncode, out


def smoke(target: login_bench.Target, env: Mapping[str, str], run: Exec = _smoke_exec) -> int:
    """Run the portal's provider test on `target`'s default AI profile and log its verdict; return 0 on a pass, 1 otherwise. Refuses (LoginError rc 2) a target that is not a bench's own. Nothing printed carries a credential."""
    _require_bench(target)
    child = _child_env(env)
    child["REDIACC_CONFIG"] = target.config
    script = str(paths.repo_root().joinpath(*SMOKE_SCRIPT))
    tsx = str(paths.repo_root() / "node_modules" / ".bin" / "tsx")
    rc, out = run([tsx, script], child, None)
    # Redact the whole capture before any cut, so a cut never splits a credential into a fragment the redaction cannot match.
    out = _redact(out, env)
    if STDERR_MARK in out:
        head, tail = out.split(STDERR_MARK, 1)
        out = head + STDERR_MARK + tail[-2000:]
    result = None
    for line in reversed(out.splitlines()):
        if line.startswith("{"):
            try:
                result = json.loads(line)
            except ValueError:
                continue
            break
    if not isinstance(result, dict):
        last_lines = out.split(STDERR_MARK, 1)[-1].strip().splitlines()[-5:]
        raise login_bench.LoginError(
            "the provider test on %s answered no verdict (exit %d)%s%s"
            % (
                target.config,
                rc,
                (": " + " | ".join(last_lines)) if last_lines else "",
                _remedy_hint(out),
            ),
            rc=1,
        )
    if result.get("reason") == "no-profile":
        raise login_bench.LoginError(
            "%s holds no AI profile %r to test; run the seed first"
            % (target.config, result.get("profile")),
            rc=1,
        )
    observed = result.get("observed") or {}
    summary = "profile %s (%s, %s): %s, latency %s ms, tools %s, streaming %s" % (
        result.get("profile"),
        result.get("authScheme"),
        result.get("model"),
        "PASS" if result.get("ok") else "FAIL",
        result.get("latencyMs"),
        "yes" if observed.get("tools") else "no",
        "yes" if observed.get("streaming") else "no",
    )
    if result.get("ok"):
        log.info("AI provider test on %s: %s" % (target.config, summary))
        return 0
    status = result.get("status")
    log.error(
        "AI provider test on %s: %s; reason %s%s: %s"
        % (
            target.config,
            summary,
            result.get("reason"),
            ", HTTP %s" % status if status is not None else "",
            str(result.get("message") or "")[:500],
        )
    )
    return 1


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
    verb = "smoke" if args[:1] == ["smoke"] else "seed"
    target_args = args[1:] if verb == "smoke" else args
    try:
        target = login_bench.parse_target(target_args)
        rebound = _reexec(args, target.region)
        if rebound is not None:
            return rebound
        if verb == "smoke":
            return smoke(target, os.environ)
        outcome = seed(target, os.environ)
    except login_bench.LoginError as exc:
        log.error(_redact(str(exc), os.environ))
        return exc.rc
    log.info("AI provider of %s: %s" % (target.config, outcome))
    return 0


if __name__ == "__main__":
    sys.exit(main())

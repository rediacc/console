"""The two bench test organizations of the live console steps: what their encrypted configs hold, and the seed that puts the test machine back.

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.live_console_store status
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.live_console_store seed --org a|b [--write] [--fork-source <name:tag>]

WHY. A repair of 2026-12-20 pushed the standard console fixture into both stores, and with it the machine `hostinger` and its key were gone. No command could put them back (worklist #5f544542).

`status` prints the machine and repository names of each organization and whether an SSH key is stored, never a value. Exit 0 when both hold the machine, 1 when one does not. It runs under the profile `live-console`, which does not bind the key.

`seed` adds four things beside what the config holds: the machine `LIVE_CONSOLE_MACHINE`, the probe key, one drill fork source, and that fork's network id. It is dry unless `--write` is given: it opens the config and names what is missing. It removes nothing and overwrites nothing but the fixture's placeholder key, a stored entry that differs is refused, and a second run changes nothing. It runs under `live-console-seed`, the one profile that binds LIVE_CONSOLE_PROBE_SSH_KEY.

Both verbs open the store with its recovery code. The server counts each opening as one use of the code and mails the members, so neither verb belongs in a loop.

THE FACTS of the machine and the fork source (address, user, host key, repository ids) are read from the local rdc config `eu-bench`, plain fields only; none stands in this file. The fork source must be a fork, on that machine, and is `demo-heartbeat:console-drill` unless `--fork-source` names another. When it does not exist the refusal prints the command that makes it. Its disk credential is sealed in the local config and is not read: when LIVE_CONSOLE_FORK_CREDENTIAL is set it is added too, and without it a fork can be registered but an encrypted one cannot be started from the console.

REFUSED: every organization but the two below (by organization id, by store id, and once more in the store script), every repository of the `protected` list of `.ci/config/proof-tiers.json`, and every copy of one under another name (by its repository ids, or by the protected name inside its own), and a fork whose origin the local config does not name.

SECRETS. No value is put on a command line. The script gets the recovery code, the key and the credential in its environment and the config token on stdin, its output passes a filter that cuts every secret of the run, and an unexpected error is printed by its class alone.

TAKING THE KEY BACK, on the machine first and then in the vault:

    ./rdc.sh --config eu-bench machine access remove hostinger --key console-probe
    ./rdc.sh --config eu-bench machine access push hostinger

then delete the OpenBao entry admin/archive/LIVE_CONSOLE_PROBE_SSH_KEY and the profile `live-console-seed`. The copies in the test organizations' configs open nothing after the push. The operator rulings that keep the key on the machine until then are ASKED:2026-10-28T11:31Z (agent/plans/_done/PLAN-ssh-key-source-ranges.md) and the one of 2026-11-07 (agent/plans/PLAN-backup-program.md).
"""

from __future__ import annotations

import json
import os
import pathlib
import re
import subprocess
import sys
import time
from collections.abc import Callable, Mapping, Sequence
from datetime import UTC, datetime
from typing import Any, NamedTuple

from rediacc_ci import log, paths
from rediacc_ci.ops import bench_preflight, bench_store, login_bench, totp
from rediacc_ci.ops.login_bench import LoginError
from rediacc_ci.proof import protected

REGION = "eu"
STATUS_PROFILE = "live-console"
SEED_PROFILE = "live-console-seed"
KEY_ENV = "LIVE_CONSOLE_PROBE_SSH_KEY"
CODE_ENV = "LIVE_CONSOLE_RECOVERY_CODE"
MACHINE_ENV = "LIVE_CONSOLE_MACHINE"
CREDENTIAL_ENV = "LIVE_CONSOLE_FORK_CREDENTIAL"
DEFAULT_FORK_SOURCE = "demo-heartbeat:console-drill"
SOURCE_CONFIG = login_bench.REGION_CONFIGS[REGION]
MACHINE_FIELDS = ("ip", "user", "port", "datastore", "knownHosts")
ACCOUNT_PARTS = ("private", "account")
SCRIPT = os.path.join("scripts", "seed-live-console.ts")
SCRIPT_TIMEOUT_S = 180
MAIL_MODE = "--mail-code"
MAIL_QUERY = (
    "SELECT text_body FROM captured_emails WHERE recipient = %s AND kind = 'magic-link' "
    "AND created_at >= %s ORDER BY created_at DESC LIMIT 1"
)
MAIL_CODE = re.compile(r"(?<![0-9A-Za-z])([0-9]{6})(?![0-9A-Za-z])")
USAGE = "usage: live_console_store status | seed --org a|b [--write] [--fork-source <name:tag>]"


class Org(NamedTuple):
    """A test organization and its store, by the first 8 characters of their ids."""

    org: str
    store: str


ORGS = {"a": Org("08103c52", "8ac49aba"), "b": Org("61fa8f2c", "af2cc6f6")}


class Args(NamedTuple):
    verb: str
    org: str = ""
    write: bool = False
    fork_source: str = DEFAULT_FORK_SOURCE


ScriptRun = Callable[[Sequence[str], Mapping[str, str], str], tuple[int, str, str]]


def run_script(argv: Sequence[str], env: Mapping[str, str], payload: str) -> tuple[int, str, str]:
    try:
        done = subprocess.run(
            list(argv),
            cwd=str(paths.repo_root().joinpath(*ACCOUNT_PARTS)),
            env=dict(env),
            input=payload,
            capture_output=True,
            text=True,
            check=False,
            timeout=SCRIPT_TIMEOUT_S,
        )
    except subprocess.TimeoutExpired:
        raise LoginError("the store script ran past %d s" % SCRIPT_TIMEOUT_S) from None
    return done.returncode, done.stdout, done.stderr


def read_local_config(env: Mapping[str, str]) -> dict[str, Any]:
    """The local `eu-bench` config as stored: its sealed fields are absent, and none is asked for."""
    path = login_bench._config_path(SOURCE_CONFIG, env)
    try:
        doc = json.loads(pathlib.Path(path or "").read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise LoginError(
            "the local rdc config %s cannot be read (%s)" % (SOURCE_CONFIG, type(exc).__name__)
        ) from None
    if not isinstance(doc, dict):
        raise LoginError("the local rdc config %s is no config" % SOURCE_CONFIG)
    return doc


class Deps(NamedTuple):
    """The edges of a run, replaced by fakes in the tests."""

    account: Callable[[str], Any] = login_bench.AccountApi
    script: ScriptRun = run_script
    config: Callable[[Mapping[str, str]], dict[str, Any]] = read_local_config
    capture: login_bench.Capture = login_bench._subprocess_capture
    now: Callable[[], float] = time.time
    sleep: Callable[[float], None] = time.sleep


def parse_args(argv: Sequence[str]) -> Args:
    """The verb and its options. A refused argument is named by its place, since it could be a secret."""
    if not argv or argv[0] not in ("status", "seed"):
        raise LoginError(USAGE, rc=2)
    args = Args(argv[0])
    rest = list(argv[1:])
    while rest:
        arg = rest.pop(0)
        if args.verb == "seed" and arg == "--write":
            args = args._replace(write=True)
        elif args.verb == "seed" and arg == "--org" and rest and rest[0] in ORGS:
            args = args._replace(org=rest.pop(0))
        elif args.verb == "seed" and arg == "--fork-source" and rest:
            args = args._replace(fork_source=rest.pop(0))
        else:
            place = len(argv) - len(rest) - 1
            raise LoginError("%s (argument %d is refused)" % (USAGE, place), rc=2)
    if args.verb == "seed" and not args.org:
        raise LoginError("%s (--org is required)" % USAGE, rc=2)
    return args


def member_names(org: str) -> tuple[str, str, str]:
    """The names of ORG's member email, password and TOTP secret."""
    stem = "LIVE_CONSOLE_ORG_%s_" % org.upper()
    return stem + "EMAIL", stem + "PASSWORD", stem + "TOTP_SECRET"


def names_for(org: str) -> tuple[str, ...]:
    """Every name a seed of ORG needs from the profile."""
    return (*member_names(org), CODE_ENV, MACHINE_ENV, KEY_ENV)


def require(env: Mapping[str, str], names: Sequence[str], profile: str) -> None:
    missing = [n for n in names if not (env.get(n) or "").strip()]
    if missing:
        raise LoginError(
            "%s not set: the profile %s binds them" % (", ".join(missing), profile), rc=2
        )


# ── secrets ──────────────────────────────────────────────────────────────


def _secret_names() -> set[str]:
    return {KEY_ENV, CODE_ENV, CREDENTIAL_ENV} | {n for o in ORGS for n in member_names(o)[1:]}


def redactor(env: Mapping[str, str], *more: object) -> Callable[[str], str]:
    """A filter that cuts every secret of this run, each line of a multi-line one by itself."""
    values = [env.get(n) or "" for n in _secret_names()] + [str(m or "") for m in more]
    parts = {line.strip() for v in values for line in v.splitlines()}
    # A short part would cut ordinary words; no secret of this run is that short.
    ordered = sorted((p for p in parts if len(p) >= 8), key=len, reverse=True)

    def cut(text: str) -> str:
        for part in ordered:
            text = text.replace(part, "[cut]")
        return text

    return cut


# ── the fork source ──────────────────────────────────────────────────────


def _guids(record: Mapping[str, Any]) -> set[str]:
    return {str(record[k]) for k in ("repositoryGuid", "grandGuid", "parentGuid") if record.get(k)}


def wanted(
    config: Mapping[str, Any], machine: str, source: str, root: pathlib.Path | None = None
) -> dict[str, Any]:
    """What the store script adds, from the plain fields of the local config; a protected repository, a copy of one, and a production line are refused."""
    family, _, tag = source.partition(":")
    tag = tag or "latest"
    root = root or paths.repo_root()
    # The machine is named in the words, so the list of its target is always the one consulted; an unreadable list refuses.
    refused = protected.refusal(["repo", "fork", "%s:%s@%s" % (family, tag, machine)], root=root)
    if refused:
        raise LoginError("the fork source is refused: %s" % refused, rc=2)
    resources = config.get("resources") or {}
    repositories = resources.get("repositories") or {}
    entry = (resources.get("machines") or {}).get(machine)
    if not isinstance(entry, dict) or not entry.get("ip") or not entry.get("user"):
        raise LoginError("the local rdc config %s holds no machine %s" % (SOURCE_CONFIG, machine))
    repo = repositories.get(family) or {}
    record = (repo.get("tags") or {}).get(tag)
    if not isinstance(record, dict) or (repo.get("placement") or {}).get("machine") != machine:
        raise LoginError(
            "%s:%s is not on %s; make it with `./rdc.sh --config %s repo fork %s@%s --tag %s`"
            % (family, tag, machine, SOURCE_CONFIG, family, machine, tag)
        )
    guarded = protected._targets(root)[protected.REQUIRED[0]]["protected"]["repos"]
    kept = {
        guid
        for name in guarded
        for r in ((repositories.get(name) or {}).get("tags") or {}).values()
        for guid in _guids(r)
    }
    # A restored copy holds no id of its origin, so its name is read too (`mail-rt`).
    if _guids(record) & kept or set(family.split("-")) & set(guarded):
        raise LoginError("%s:%s is a copy of a protected repository" % (family, tag), rc=2)
    if not record.get("grandGuid") or record["grandGuid"] == record.get("repositoryGuid"):
        raise LoginError("%s:%s is not a fork: only a drill fork is seeded" % (family, tag), rc=2)
    known = {
        str(r.get("repositoryGuid"))
        for other in repositories.values()
        for r in (other.get("tags") or {}).values()
    }
    if str(record["grandGuid"]) not in known:
        raise LoginError(
            "%s:%s has an origin no entry of the config names, so it could be a protected one"
            % (family, tag),
            rc=2,
        )
    fork: dict[str, Any] = {
        "family": family,
        "tag": tag,
        "record": {
            k: record[k] for k in ("repositoryGuid", "grandGuid", "parentGuid") if record.get(k)
        },
    }
    repos = (config.get("state") or {}).get("repos") or {}
    network = ((repos.get(family) or {}).get(tag) or {}).get("networkId")
    if isinstance(network, int):
        fork["networkId"] = network
    return {
        "machineName": machine,
        "machine": {k: entry[k] for k in MACHINE_FIELDS if entry.get(k) is not None},
        "fork": fork,
    }


# ── the session and the store ────────────────────────────────────────────


def _clean_env(env: Mapping[str, str]) -> dict[str, str]:
    """The environment of a child that needs no secret of this run."""
    child = login_bench.base_env(env)
    for name in _secret_names():
        child.pop(name, None)
    return child


def under_profile(profile: str) -> list[str]:
    """The start of a command that runs this module with PROFILE bound."""
    bws = ["-m", "rediacc_ci.core.bws_env", "exec", "--profile", profile, "--"]
    return [sys.executable, *bws, sys.executable, "-m", "rediacc_ci.ops.live_console_store"]


def mailed_code(
    email: str, since: str, env: Mapping[str, str], capture: login_bench.Capture
) -> str:
    """The sign-in code bench mailed to the member, through a child under the bench deploy profile."""
    child = login_bench._with_ci_path(_clean_env(env))
    child[login_bench.EMAIL_ENV] = email
    profile = bench_preflight.profile_for(login_bench.D1_PROFILE_ROLE, REGION)
    rc, out = capture(
        [*under_profile(profile), MAIL_MODE, since],
        child,
    )
    if rc != 0 or not re.fullmatch(r"[0-9]{6}", out.strip()):
        raise LoginError(
            "no sign-in code for the test member reached the bench mail (exit %d)" % rc
        )
    return out.strip()


def mail_code_main(email: str, since: str) -> int:
    """`--mail-code`: print the newest mailed sign-in code and nothing else; read by the parent process only."""
    sql = MAIL_QUERY % (login_bench._sql_literal(email), login_bench._sql_literal(since))
    for attempt in range(login_bench.MAIL_ATTEMPTS):
        if attempt:
            time.sleep(login_bench.MAIL_WAIT_S)
        for row in login_bench._d1_rows(sql, login_bench.target_for(REGION)):
            found = MAIL_CODE.search(str(row.get("text_body") or ""))
            if found:
                print(found.group(1))
                return 0
    return 1


def sign_in(account: Any, org: str, env: Mapping[str, str], deps: Deps) -> None:
    """A two-factor session of ORG's test member. A sign-in bench wants proved by mail is finished with the mailed code."""
    email_name, pw_name, seed_name = member_names(org)
    email, seed = env[email_name], env[seed_name].strip()
    since = datetime.fromtimestamp(deps.now(), UTC) - login_bench.CLOCK_SKEW
    with login_bench.root_login_lock() as held:
        status, answer = account.post("login", {"email": email, "password": env[pw_name]})
        if status == 403 and answer.get("emailProofRequired"):
            log.step("Bench asks for the mailed sign-in code: reading it from the captured mail")
            code = mailed_code(email, since.strftime("%Y-%m-%dT%H:%M:%S"), env, deps.capture)
            status, answer = account.post("magic-link/code", {"email": email, "code": code})
        challenge = answer.get("challengeToken")
        if status != 200 or not answer.get("requiresTwoFactor") or not isinstance(challenge, str):
            raise LoginError(
                "the sign-in of the test member of organization %s answered HTTP %d with no two-factor challenge"
                % (org.upper(), status)
            )
        code, window = login_bench.unspent_code(seed, held, deps.now, deps.sleep)
        status, _ = account.post("2fa/verify", {"challengeToken": challenge, "code": code})
        if status != 200:
            raise LoginError("POST /auth/2fa/verify answered HTTP %d" % status)
        held.record(seed, window)


def open_store(org: str, env: Mapping[str, str], deps: Deps) -> tuple[str, str, dict[str, Any]]:
    """(origin, store id, unlock material) of test organization ORG. Any other organization or store is refused before its material is asked for."""
    known = ORGS[org]
    origin = login_bench.target_for(REGION).server
    account = deps.account(origin)
    sign_in(account, org, env, deps)
    ids = [o["id"] for o in bench_store.list_orgs(account) if o["id"].startswith(known.org + "-")]
    if len(ids) != 1:
        raise LoginError(
            "the signed-in member is not in test organization %s (%s)" % (org.upper(), known.org)
        )
    store = bench_store.store_of(account, ids[0]) or ""
    if not store.startswith(known.store + "-"):
        raise LoginError(
            "organization %s holds the store %s, not the recorded test store %s"
            % (org.upper(), bench_store.cut(store) or "none", known.store)
        )
    status, material = account.post(
        bench_store.CONFIGS_API + "bootstrap-session", {"storeId": store, "method": "recovery"}
    )
    if status != 200:
        raise LoginError("POST /configs/bootstrap-session answered HTTP %d" % status)
    return origin, store, material


def run_store(
    org: str, mode: str, env: Mapping[str, str], deps: Deps, want: dict[str, Any] | None = None
) -> dict[str, Any]:
    """One run of the store script; its answer, with every secret of the run cut from it."""
    origin, store, material = open_store(org, env, deps)
    cut = redactor(env, material.get("token"), material.get("serverSecret"))
    child = _clean_env(env)
    child[CODE_ENV] = env[CODE_ENV]
    if want is not None:
        child[KEY_ENV] = env[KEY_ENV]
        if env.get(CREDENTIAL_ENV):
            child[CREDENTIAL_ENV] = env[CREDENTIAL_ENV]
    payload: dict[str, Any] = {
        "mode": mode,
        "origin": origin,
        "storeId": store,
        "material": material,
    }
    if want is not None:
        payload["want"] = want
    tsx = paths.repo_root().joinpath(*bench_store.TSX_PARTS)
    rc, out, err = deps.script([str(tsx), SCRIPT], child, json.dumps(payload))
    if err.strip():
        log.info(cut(err).strip())
    lines = [line for line in cut(out).splitlines() if line.startswith("{")]
    if rc != 0 or not lines:
        raise LoginError(
            "the store script failed for organization %s (exit %d)" % (org.upper(), rc)
        )
    return json.loads(lines[-1])


def report(org: str, answer: Mapping[str, Any]) -> None:
    log.step(
        "organization %s (%s), config version %s: machines %s; repositories %s; SSH key %s"
        % (
            org.upper(),
            ORGS[org].org,
            answer["version"],
            ", ".join(answer["machines"]) or "none",
            ", ".join(answer["repositories"]) or "none",
            answer["sshKey"],
        )
    )


# ── verbs ────────────────────────────────────────────────────────────────


def status(env: Mapping[str, str], deps: Deps) -> int:
    require(env, [n for o in ORGS for n in names_for(o) if n != KEY_ENV], STATUS_PROFILE)
    machine = env[MACHINE_ENV].strip()
    lacking = []
    for org in ORGS:
        answer = run_store(org, "status", env, deps)
        report(org, answer)
        if machine not in answer["machines"]:
            lacking.append(org)
    for org in lacking:
        log.error("organization %s lacks %s: `seed --org %s`" % (org.upper(), machine, org))
    return 1 if lacking else 0


def seed(args: Args, env: Mapping[str, str], deps: Deps) -> int:
    require(env, names_for(args.org), SEED_PROFILE)
    # Every refusal of the fork source comes before the sign-in.
    want = wanted(deps.config(env), env[MACHINE_ENV].strip(), args.fork_source)
    answer = run_store(args.org, "write" if args.write else "plan", env, deps, want)
    report(args.org, answer)
    changes = answer["changes"]
    for change in changes:
        log.info("%s %s" % ("added" if answer["written"] else "would add", change))
    if not env.get(CREDENTIAL_ENV):
        log.info(
            "%s is not set: the fork source is seeded without its disk credential" % CREDENTIAL_ENV
        )
    if not changes:
        log.success("nothing to add: the config already holds every entry")
    elif answer["written"]:
        log.success("the config was written and read back")
    else:
        log.success("dry run: nothing was written (--write writes it)")
    return 0


def _reexec(argv: Sequence[str], profile: str, run: login_bench.Runner) -> int | None:
    """This entry under PROFILE; None when it is already bound."""
    if profile in (os.environ.get("REDIACC_BWS_PROFILES") or "").split(","):
        return None
    return run(
        [*under_profile(profile), *argv],
        login_bench._with_ci_path(os.environ),
    )


def main(
    argv: Sequence[str] | None = None, run: login_bench.Runner = login_bench._subprocess_runner
) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if args and args[0] in ("-h", "--help"):
        print((__doc__ or "").strip())
        return 0
    try:
        if len(args) == 2 and args[0] == MAIL_MODE:
            return mail_code_main(os.environ[login_bench.EMAIL_ENV], args[1])
        parsed = parse_args(args)
        profile = STATUS_PROFILE if parsed.verb == "status" else SEED_PROFILE
        rebound = _reexec(args, profile, run)
        if rebound is not None:
            return rebound
        return (
            status(os.environ, Deps())
            if parsed.verb == "status"
            else seed(parsed, os.environ, Deps())
        )
    except LoginError as exc:
        log.error(redactor(os.environ)(str(exc)))
        return exc.rc
    except (OSError, ValueError, KeyError, TypeError, AttributeError, totp.TotpError) as exc:
        # The text of a foreign error can quote the value it met.
        log.error("live_console_store stopped on an unexpected %s" % type(exc).__name__)
        return 1


if __name__ == "__main__":
    sys.exit(main())

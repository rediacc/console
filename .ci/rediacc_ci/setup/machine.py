"""`./run.sh setup` and `./run.sh setup --check`, ported from bash.

WHAT MOVED. `setup()` at `.ci/legacy/run-legacy.sh:543-715` (173 lines) and `setup_check()` at `:719-817` (99 lines), plus the nine functions in `.ci/lib/setup.sh` (845 lines) they drive. 1,117 lines of bash, measured 2026-09-09 with `wc -l` and `sed -n`.

WHAT DID NOT MOVE, AND WHY THAT IS THE RIGHT SCOPE. Six of the fifteen phases live in `.ci/lib/local-common.sh` (shell) and `core.devbox` (the port of the deleted `.ci/lib/devbox.sh`), which other verbs also call. They are reached through `bridge.py`;
see that module's header. This file owns the ORCHESTRATION -- which phase, in what order, fatal or not -- and `host.py` owns the nine that were only ever `setup`'s.

THE TWO CONTRACTS THIS FILE IS JUDGED ON.

  IDEMPOTENCE. `.ci/lib/setup.sh:17`: "EVERY FUNCTION HERE IS IDEMPOTENT and
  returns 0 early when its condition is already met ... a second run must do no
  work." Enforced per phase in `host.py` and driven twice per phase by
  `the shadow driver` (deleted by agent/plans/PLAN-tooling-code-reduction.md CR1; last at commit:aa829a19dc).

  `--check` MUTATES NOTHING. `check()` below runs no installer, writes no file
  and starts no container. `.ci/rediacc_ci/quality/setup_idempotency.py` check B
  proves it the only way it can be proved: it snapshots `git status --porcelain`,
  runs the real `./run.sh setup --check`, and snapshots again.

  AND THE THIRD, WHICH IS THE ONE THAT WENT WRONG ONCE. Every phase `setup()`
  PERFORMS must be REPORTED by `--check`. `.ci/legacy/run-legacy.sh:738-744`
  records the day it did not: "it said '2 item(s) would be acted on' while setup
  would also have installed gh and written a git identity". A phase that acts and
  is not reported makes the count a lie, so `CHECK_ROWS` below is a table and
  `phases.PHASES` is a table, and this package's tests compare them.
"""

from __future__ import annotations

import json
import os
import shlex
import sys
import time
from dataclasses import dataclass
from typing import TYPE_CHECKING

from rediacc_ci import log, paths, proc
from rediacc_ci.core import bao_env, bws_env, devbox, dockerx
from rediacc_ci.core import env as envfile
from rediacc_ci.setup import bridge, githooks, host, inotify, mobile_toolchain, phases
from rediacc_ci.setup.ctx import Ctx

if TYPE_CHECKING:  # pragma: no cover - `pathlib` is only ever an annotation here
    import pathlib

# `--help` for this verb, byte for byte the heredoc at `.ci/legacy/run-legacy.sh:564-574`. A person who has memorised the old output should see no diff, and a gate test can compare the two while both exist.
HELP = """Usage: ./run.sh setup [OPTIONS]

  --check      Report what is missing and change nothing
  --pull       Re-pull the devcontainer image even if present
  --no-start   Prepare the host and image, but do not create the container
  --help       Show this help

Related: ./run.sh devbox [up|status|stop|remove|shell|logs]"""

# `return 2` for an unknown option, `.ci/legacy/run-legacy.sh:578`. Named because 2 is this repository's usage-error code everywhere else too (`rediacc_ci/__main__.py:55`, `core/env.py`, `core/ports.py`).
EXIT_USAGE = 2


@dataclass(frozen=True)
class Options:
    """Parsed `setup` flags. `error` is set when parsing itself failed."""

    check: bool = False
    pull: bool = False
    start: bool = True
    help: bool = False
    error: str = ""


def parse_args(argv: list[str]) -> Options:
    """The `while [[ $# -gt 0 ]]` loop at `.ci/legacy/run-legacy.sh:549-581`.

    ORDER-INSENSITIVE AND REPEAT-TOLERANT, exactly like the loop: `--check --check` is `--check`, and `--pull --check` is the same as `--check --pull`. The bash returns 0 immediately on `--help` without reading the rest, so a `--help` anywhere wins over a later unknown option; that is carried.
    """
    check = pull = False
    start = True
    for arg in argv:
        if arg == "--check":
            check = True
        elif arg == "--pull":
            pull = True
        elif arg == "--no-start":
            start = False
        elif arg in ("--help", "-h"):
            return Options(check=check, pull=pull, start=start, help=True)
        else:
            return Options(error=arg)
    return Options(check=check, pull=pull, start=start)


# --------------------------------------------------------------------------- the docker-group re-exec ---------------------------------------------------------------------------


def reexec_with_docker_group(root: pathlib.Path, argv: list[str], env: dict[str, str]) -> None:
    """`reexec_with_docker_group`, `.ci/lib/local-common.sh:630`. Returns or EXECS.

    After `usermod -aG docker` the current shell keeps the group set it was created with, so `docker ps` keeps failing until the operator logs out. `dockerx.group_command` runs a command with a group the user is entitled to but has not activated (`sg`, or `sudo -n -u` where `sg` is absent), so re-executing ourselves under it fixes the problem in place.

    MEMBERSHIP IS READ FROM `getent group docker`, NOT FROM `id -nG`, and the bash's comment at `:626-628` is the reason: "id reports the CURRENT process's groups, which is exactly the stale information we are working around, so it would answer 'no' in the one case that matters".

    PORTED RATHER THAN BRIDGED, because it is the one call that cannot be bridged: it must `exec`, and a bridged `exec` would replace the bash child and leave this process waiting on it.
    """
    if env.get("REDIACC_DOCKER_GROUP_REEXEC"):
        return
    probe = Ctx(root=root, env=env)
    if probe.run(["docker", "version"], timeout=30).rc == 0:
        return
    if not probe.which("docker"):
        return
    group = probe.run(["getent", "group", "docker"], timeout=10)
    if group.rc != 0:
        return
    # The members field is the 4th colon-separated column of the group line.
    fields = group.out.strip().split(":")
    members = fields[3] if len(fields) > 3 else ""
    user = env.get("USER", "")
    if not user or user not in [m for m in members.split(",") if m]:
        return
    # Prove it actually helps before re-executing, so a broken daemon does not send us round a pointless loop.
    guard = {"REDIACC_DOCKER_GROUP_REEXEC": "1"}
    check = dockerx.group_command("docker version", user=user, env=env, extra_env=guard)
    if check is None or probe.run(check, timeout=30).rc != 0:
        return

    probe.info("Applying your docker group membership to this run (no logout needed)")
    os.environ["REDIACC_DOCKER_GROUP_REEXEC"] = "1"
    command = shlex.join([str(root / "run.sh"), "setup", *argv])
    wrapped = dockerx.group_command(command, user=user, env=env, extra_env=guard)
    if wrapped is not None:
        proc.exec_replace(wrapped)


# --------------------------------------------------------------------------- the report ---------------------------------------------------------------------------


def _devbox_facts(root: pathlib.Path, env: dict[str, str]) -> dict[str, str]:
    """Everything `setup_check()` asks `core.devbox`, one in-process call each.

    EVERY VALUE IS A STRING AND AN ABSENT ONE IS "", never a raised error: this is a REPORT, and a report that dies because one row could not be computed is worse than a report with one row missing. The value rows mirror the bash's `$(devbox_x 2>/dev/null || echo "")`: stderr is dropped and the stdout is kept whatever the status. The image and container rows are the status alone (`if devbox_image_present`), with stderr inherited.
    """

    def value(name: str) -> str:
        _, out = bridge.capture(name, root, env, quiet_err=True)
        return out.rstrip("\n")

    return {
        "worktree": value("devbox_worktree"),
        "image": "1" if bridge.call("devbox_image_present", root, env) == 0 else "0",
        "base_port": value("devbox_base_port"),
        "running": "1" if bridge.call("devbox_container_running", root, env) == 0 else "0",
        "container_id": value("devbox_container_id"),
        "container_name": value("devbox_container_name"),
    }


def _port_block_row(facts: dict[str, str], constants: dict[str, str]) -> str:
    """The `port block` row. NEVER counted against `pending`.

    THE `'?'` FALLBACK WAS A LANDMINE and the bash records it at `.ci/legacy/run-legacy.sh:783-789`: run.sh is `set -euo pipefail` and `$(('?' + N))` is an arithmetic syntax error, so the printf never ran and `setup_check` ABORTED, surfacing as a gate failure that named the wrong cause entirely. Python has no such trap here, and the guard is kept anyway: a non-numeric answer takes
    the "unavailable" arm, which is what the bash MEANT to do.
    """
    base = facts.get("base_port", "")
    if base.isdigit():
        block = int(constants.get("DEVBOX_PORT_BLOCK", "0") or 0)
        return "  port block  %s-%s" % (base, int(base) + block - 1)
    return "  port block  unavailable (no free block in %s-%s)" % (
        constants.get("DEVBOX_PORT_RANGE_START", ""),
        constants.get("DEVBOX_PORT_RANGE_END", ""),
    )


def check(ctx: Ctx, constants: dict[str, str], started: float | None = None) -> int:
    """`setup_check()`, `.ci/legacy/run-legacy.sh:719`. 0 nothing to do, 1 pending.

    REPORT ONLY. Nothing here writes, installs, pulls or starts anything, which is the contract `.ci/rediacc_ci/quality/setup_idempotency.py` check B drives against the real command.

    EVERY ROW GOES TO STDOUT and every heading to stderr, because that is where the bash's `printf` and `log_step` respectively put them. It reads like a detail and it is not: `check:ci-setup-idempotency` greps this output.
    """
    pending = 0
    facts = _devbox_facts(ctx.root, ctx.env)

    ctx.step("Setup status for %s" % facts.get("worktree", ""))
    ctx.say()

    if ctx.which("node"):
        version = ctx.run(["node", "--version"], timeout=10).out.strip()
        floor = constants.get("NODE_VERSION_MIN", "")
        # JUDGED AGAINST THE FLOOR, the same `_at_least` `host.node_toolchain` refuses on. Printed bare, a Node 22 host read as healthy here after the floor moved to 24 while `./run.sh setup` itself stopped on it.
        if floor and not host._at_least(version.removeprefix("v"), floor):
            ctx.say("  node        %s OLDER than the floor %s" % (version, floor))
            pending += 1
        else:
            ctx.say("  node        %s" % version)
    else:
        ctx.say(
            "  node        MISSING (install Node >= %s)" % constants.get("NODE_VERSION_MIN", "")
        )
        pending += 1

    if ctx.which("npm"):
        npm = ctx.run(["npm", "-v"], timeout=30).out.strip()
        try:
            want = host.npm_pin(ctx)
        except host.toolchain.PinError:
            want = ""
        # JUDGED AGAINST THE PIN, the exact version `host.node_toolchain` installs; any other npm rewrites lockfiles the pinned one would not.
        if want and npm != want:
            ctx.say("  npm         %s (pinned %s) STALE" % (npm, want))
            pending += 1
        else:
            ctx.say("  npm         %s" % npm)

    # NOT COUNTED. Go is only installed when docker is missing, so a machine without it is not a machine with work pending.
    if ctx.which("go"):
        raw = ctx.run(["go", "version"], timeout=30).out.split()
        ctx.say("  go          %s" % (raw[2] if len(raw) > 2 else ""))
    else:
        ctx.say("  go          absent (setup installs it only if docker is missing)")

    if ctx.which("gh"):
        first = ctx.run(["gh", "--version"], timeout=30).first_line().split()
        ctx.say("  gh          %s" % (first[2] if len(first) > 2 else ""))
    else:
        ctx.say("  gh          MISSING (setup installs it; the PR guards fail closed without it)")
        pending += 1

    if ctx.which("cc") or ctx.which("gcc"):
        # `(cc --version 2>/dev/null || gcc --version) | head -1 |
        #  awk '{print $1, $NF}'` -- the first and LAST field of the banner.
        banner = ctx.run(["cc", "--version"], timeout=10)
        if banner.rc != 0 or not banner.out.strip():
            banner = ctx.run(["gcc", "--version"], timeout=10)
        words = banner.first_line().split()
        ctx.say("  compiler    %s" % ("%s %s" % (words[0], words[-1]) if words else ""))
    else:
        ctx.say("  compiler    MISSING (setup installs build-essential; install:natives needs it)")
        pending += 1

    row, hooks_pending = githooks.check_row(ctx.root)
    ctx.say(row)
    pending += hooks_pending

    inotify_row, inotify_pending = inotify.check_row()
    ctx.say(inotify_row)
    pending += int(inotify_pending)

    email = host._git_global(ctx, "user.email")
    if email:
        # NOTE THE COLUMN. The bash writes `' git identity %s\n'`, two spaces narrower than every other row because the label is two characters longer. It looks like a typo and it is the existing output; changing it would be a diff in a gate's input for no reason.
        ctx.say("  git identity %s" % email)
    else:
        ctx.say("  git identity UNSET (setup asks for it once, then remembers)")
        pending += 1

    if ctx.run(["docker", "version"], timeout=30).rc == 0:
        version = ctx.run(["docker", "--version"], timeout=15).out.strip()
        ctx.say("  docker      %s" % version.split(",", 1)[0])
    elif ctx.which("docker"):
        ctx.say(
            "  docker      installed but NOT usable as %s (log out/in, or newgrp docker)"
            % ctx.env.get("USER", "")
        )
        pending += 1
    else:
        ctx.say(
            "  docker      MISSING (setup installs it via renet install-docker "
            "--source=docker-repo)"
        )
        pending += 1

    # THE MOST EXPENSIVE PHASE: `npm install` plus the native rebuild, ~45s. Without this row `--check` said "Nothing to do" in front of a run that would do exactly that.
    # Asked THROUGH THE BRIDGE, so this is the same `deps_are_current` the real run's `ensure_deps` consults, not a second copy of the rule.
    # The STALE wording avoids the literal install command on purpose: `check:ci-native-rebuild` reads source text and would pair it with a rebuild.
    if bridge.call("deps_are_current", ctx.root, ctx.env) == 0:
        ctx.say("  deps        installed (stamp matches)")
    else:
        ctx.say("  deps        STALE (dependencies and native modules pending)")
        pending += 1

    # NOT COUNTED, like go: the pin is compiled into the CLI, and asking it means `./rdc.sh`, which builds the CLI and renet first, so `--check` could not stay read-only. The step is a no-op once the pinned version is in rdc's tools dir.
    ctx.say(
        "  tofu        setup runs ./rdc.sh tools install tofu (no-op once the pin is installed)"
    )

    image = devbox.DEVBOX_IMAGE
    if facts.get("image") == "1":
        ctx.say("  image       present (%s)" % image)
    else:
        ctx.say("  image       MISSING (%s)" % image)
        pending += 1

    ctx.say(_port_block_row(facts, constants))

    if facts.get("running") == "1":
        ctx.say("  devbox      running (%s)" % facts.get("container_name", ""))
    elif facts.get("container_id", ""):
        ctx.say("  devbox      stopped (%s)" % facts.get("container_name", ""))
        pending += 1
    else:
        ctx.say("  devbox      not created")
        pending += 1

    ctx.say()
    took = _elapsed_suffix(started)
    if pending == 0:
        ctx.info("Nothing to do; ./run.sh setup would be a no-op%s" % took)
        bridge.call("devbox_status", ctx.root, ctx.env)
        return 0
    ctx.warn("%d item(s) would be acted on by ./run.sh setup%s" % (pending, took))
    return 1


def _elapsed_suffix(started: float | None) -> str:
    """` (checked in Ns)`, whole seconds as bash `SECONDS` counted them; empty when the caller kept no start time."""
    if started is None:
        return ""
    return " (checked in %ds)" % int(time.monotonic() - started)


# --------------------------------------------------------------------------- the verb ---------------------------------------------------------------------------


def run_setup(ctx: Ctx, options: Options, _constants: dict[str, str]) -> int:
    """`setup()`'s body after argument parsing. `.ci/legacy/run-legacy.sh:591`.

    THE PHASE ORDER IS `phases.PHASES` AND NOTHING ELSE. This function is written as a straight line rather than a loop over the table on purpose: each phase's failure message is different, three of them are conditional, and a loop with a per-phase callback table would be the same code with an indirection that makes the order harder to read, not easier. `phases.plan()` is the
    machine-readable statement of the same order and the tests compare the two.
    """
    # THE CONDITIONALS COME FROM `phases.plan`, NOT FROM A SECOND COPY HERE. `.gitmodules` and the credential-drift pair were written out twice while this function was first drafted, which is two predicates that can disagree about the same question: the table would then describe a run nobody performs, and `check:ci-setup-port-parity` A1 would still pass because it compares NAMES
    # and not conditions. One evaluation, consulted twice.
    selected = set(phases.plan(ctx.root, ctx.env, start=options.start))

    ctx.step("Rediacc console setup")
    ctx.say()

    if host.node_toolchain(ctx) != 0:
        return 1
    # NO `:-22.0.0` DEFAULT. `bridge.constants` refuses an empty floor rather than substituting a looser one; see `.ci/lib/setup.sh:44-51` for the day that mattered.
    if bridge.call('check_node_version "$NODE_VERSION_MIN"', ctx.root, ctx.env) != 0:
        return 1
    ctx.say()

    # Before npm install: install:natives hard-requires a compiler.
    if host.system_tools(ctx) != 0:
        return 1
    ctx.say()

    # SUBMODULES BEFORE THE FIRST PHASE THAT READS ONE, and `setup_go_toolchain` below is that phase: it reads `private/renet/go.mod`. Getting this edge wrong resurrects "Cannot determine the required Go version" on a fresh clone, a message that never mentions submodules. `check:ci-setup-idempotency` check G is the gate that refuses it.
    if "init-submodules.sh" in selected:
        ctx.step("Initializing submodules")
        # Best effort, `|| true`: a developer without access to every private submodule should still get a working devbox.
        ctx.run(
            ["bash", str(ctx.root / ".devcontainer" / "init-submodules.sh"), "--quiet"],
            timeout=1800,
        )
        ctx.say()

    # The commit-policy hooks, once the submodules exist: `git-hooks-path` points core.hooksPath at .claude/rediacc_hooks/git in the console and every checked-out submodule.
    ctx.step("Commit-policy git hooks")
    if githooks.install(ctx.root, say=ctx.info) != 0:
        return 1
    ctx.say()

    if host.go_toolchain(ctx) != 0:
        return 1
    ctx.say()

    if host.gh_cli(ctx) != 0:
        return 1
    ctx.say()

    # Advisory, never fatal: the sysctl floors `npm run ci` and `wrangler dev` need.
    inotify.ensure(ctx)

    # KEPT, not replaced by `system_tools`. `ensure_host_tools` also checks zstd, curl and git, which none of the installers cover, so deleting it would quietly narrow the preflight while looking like a simplification.
    if bridge.call("ensure_host_tools", ctx.root, ctx.env) != 0:
        return 1
    bridge.call("ensure_bashcov_sup", ctx.root, ctx.env)
    ctx.say()

    ctx.step("Git and GitHub account")
    # NOT FATAL, and the bash is the same: `setup_git_identity` is called without `|| return 1` while the credential check on the next line has it.
    host.git_identity(ctx)
    if host.git_credentials(ctx) != 0:
        return 1
    ctx.say()

    # Dependencies THROUGH ensure_deps, never a raw npm install: it hashes
    # package.json, package-lock.json and .npmrc and skips on a match.
    bridge.call("ensure_deps", ctx.root, ctx.env)

    if _install_tofu(ctx) != 0:
        return 1

    # OPT-IN: the JDK, Gradle and Android SDK the Capacitor shell builds with (PLAN-ai-security-fixes-mobile MO1). Not a phase of the table: a machine that never builds the app installs nothing.
    if ctx.env.get("MOBILE_TOOLCHAIN", "") == "1" and mobile_toolchain.run_install(ctx) != 0:
        return 1

    if "account-bws-bootstrap" in selected and _account_bws_bootstrap(ctx) != 0:
        return 1

    if "check:env-credential-drift" in selected:
        _credential_drift(ctx)

    if bridge.call("ensure_docker_installed", ctx.root, ctx.env) != 0:
        ctx.error("Docker could not be prepared; cannot continue")
        return 1

    if bridge.call('devbox_ensure_image "%s"' % _bool_word(options.pull), ctx.root, ctx.env) != 0:
        ctx.error("Could not obtain %s" % devbox.DEVBOX_IMAGE)
        return 1

    if "devbox_up" not in selected:
        ctx.info("Host prepared. Create the container with: ./run.sh devbox up")
        return 0

    if bridge.call("devbox_up", ctx.root, ctx.env) != 0:
        return 1

    # THE URLS ARE THE DELIVERABLE. `devbox_up` has already printed the probed route table, so these two lines are the bookmark, not the report.
    _, url = bridge.capture("devbox_url", ctx.root, ctx.env)
    _, term = bridge.capture("devbox_url term", ctx.root, ctx.env)
    ctx.say()
    ctx.info("Setup complete.")
    ctx.info("  VS Code:  %s" % url.strip())
    ctx.info("  Terminal: %s   tmux in the browser" % term.strip())
    ctx.say()
    ctx.info("Everything below runs INSIDE the devbox:")
    ctx.info("  ./run.sh account dev    start the account dev stack")
    ctx.info("  ./run.sh account db     browse the dev database")
    ctx.info("  ./run.sh devbox shell   a shell in the container")
    return 0


def _install_tofu(ctx: Ctx) -> int:
    """Install the pinned OpenTofu through the customer path, `./rdc.sh tools install tofu`.

    The pin lives in `.ci/config/pins.json` (leaf `cli-tool:opentofu`) and is compiled into the CLI, so nothing here names a version or a checksum: the reported version is read from `tools list -o json`. The install is a no-op when the pinned version is already in rdc's tools dir, so a second setup does no work.
    """
    ctx.step("OpenTofu (rdc tools)")
    rdc = str(ctx.root / "rdc.sh")
    # A cold CLI build can precede the first call, hence the generous deadline.
    installed = ctx.run([rdc, "tools", "install", "tofu"], timeout=900)
    if installed.rc != 0:
        ctx.error(
            "rdc tools install tofu failed (rc=%d): %s"
            % (installed.rc, (installed.err.strip() or installed.out.strip())[-400:])
        )
        return 1
    listed = ctx.run([rdc, "tools", "list", "-o", "json"], timeout=300)
    version = ""
    if listed.rc == 0:
        try:
            pinned = json.loads(listed.out[listed.out.index("{") :])["data"]["pinned"]["tofu"]
        except (ValueError, KeyError, TypeError):
            pinned = None
        # A JSON null or a non-string must not become the text "None".
        version = pinned if isinstance(pinned, str) else ""
    if not version:
        ctx.error("rdc tools list did not report the pinned tofu version (rc=%d)" % listed.rc)
        return 1
    ctx.info("OpenTofu %s installed (rdc tools)" % version)
    ctx.say()
    return 0


# The account's retired local env files. `account-bws-bootstrap` refuses to continue while either still carries anything but the bootstrap token (PLAN-account-env-to-bws T20).
RETIRED_ENV_FILES = ("private/account/.env", "private/account/.env.bench")

# The PUBLIC-key cache the build-time readers use (T15): the production public keys, unaliased. There is one account keypair for every build, gateway, bench and drill (agent/plans/PLAN-production-key-only.md), so the cache holds exactly what a released renet bakes.
PUBLIC_KEY_CACHE = "private/account/.cache/public-keys.env"
PUBLIC_KEY_SPECS = (
    "ACCOUNT_ED25519_PUBLIC_KEY",
    "ACCOUNT_X25519_PUBLIC_KEY",
)


def retired_env_findings(root: pathlib.Path) -> list[str]:
    """One line per retired env file that still holds more than the bootstrap token. Names only, never values."""

    findings = []
    for rel in RETIRED_ENV_FILES:
        path = root / rel
        if not path.is_file():
            continue
        extra = sorted(k for k in envfile.keys(path) if k != "BWS_ACCESS_TOKEN")
        if extra or rel.endswith(".bench"):
            findings.append(
                "%s still exists and assigns %d name(s) besides the token" % (rel, len(extra))
            )
    return findings


def _account_bws_bootstrap(ctx: Ctx) -> int:
    """T20 then T15: the token of the store in force and the retired files are checked BLOCKING; the public-key cache is refreshed advisory.

    Every secret the account stack reads comes from the store `.ci/config/secret-store.json` names, through `bws_env exec --profile ...`, and the one credential that cannot (that store's token) lives in its own 0600 file. A leftover `private/account/.env` would be a second source of truth that nothing reconciles, which is why this stops setup rather than warning.
    """

    ctx.say()
    ctx.step("Secret store bootstrap (account)")
    try:
        store, said_by = bws_env.chosen_store([], ctx.env)
        source = bao_env.OpenBaoSource() if store == bws_env.OPENBAO else bws_env.BitwardenSource()
        token = source.token("", ctx.env)
    except bws_env.RefusalError as refusal:
        for line in refusal.lines:
            ctx.error(line)
        return 1
    if not token:
        for line in source.no_token(ctx.env):
            ctx.error(line)
        if store == bws_env.BITWARDEN:
            ctx.error(
                "Create it from your own terminal (never paste it into a session): scripts/dev/bws-rotate.py"
            )
        return 1
    token_at = source.token_path("", ctx.env)
    ctx.info("Secrets come from %s (%s); its token: %s" % (store, said_by, token_at))
    findings = retired_env_findings(ctx.root)
    if findings:
        for line in findings:
            ctx.error(line)
        ctx.error(
            "Those values live in the secret store now (agent/plans/PLAN-account-env-to-bws.md)."
        )
        ctx.error("Delete the file(s); the token belongs in %s." % token_at)
        return 1
    (ctx.root / PUBLIC_KEY_CACHE).parent.mkdir(parents=True, exist_ok=True)
    result = ctx.run(
        [
            sys.executable,
            "-m",
            "rediacc_ci.core.bws_env",
            "cache-to",
            str(ctx.root / PUBLIC_KEY_CACHE),
            *PUBLIC_KEY_SPECS,
        ],
        timeout=120,
    )
    if result.rc != 0:
        ctx.warn(
            "Could not refresh %s from %s; ./rdc.sh reads the key from there on its next renet build instead."
            % (PUBLIC_KEY_CACHE, store)
        )
        for line in result.err.strip().splitlines()[:4]:
            ctx.warn("  %s" % line)
    else:
        ctx.info("Public-key cache refreshed: %s" % PUBLIC_KEY_CACHE)
    return 0


def _bool_word(value: bool) -> str:
    """`true` / `false`, because `devbox_ensure_image` takes the bash spelling."""
    return "true" if value else "false"


def _credential_drift(ctx: Ctx) -> None:
    """The advisory drift report. `.ci/legacy/run-legacy.sh:672-684`. Never fatal.

    ADVISORY BY DECISION, not by omission: "blocking a developer's bootstrap on a credential only an ops owner can rotate strands the one person who cannot fix it". It compares IDENTIFIERS against `rotation-manifest.json`, never secrets, and never contacts a provider.
    """
    if ctx.env.get("SKIP_ENV_DRIFT_CHECK") == "1":
        return
    ctx.say()
    ctx.step("Credential drift check")
    if ctx.run(["npm", "run", "--silent", "check:env-credential-drift"], timeout=600).rc != 0:
        ctx.warn(
            "A credential local development reads from Bitwarden is not in the rotation manifest."
        )
        ctx.warn("ROTATION IS AN OPS TASK, NOT A DEVELOPER ONE, so this does not stop setup.")
        ctx.warn("It surfaces later as an unrelated failure (a 403 from an API days on),")
        ctx.warn("and the developer who hits that is not the person who can fix it.")
        ctx.warn("Whoever owns rotation: ./run.sh rotation rotate <slug>")


def main(argv: list[str] | None = None) -> int:
    """The verb entry point. `argv` is everything after `setup`.

    THE RE-EXEC HAPPENS FIRST, exactly as `.ci/legacy/run-legacy.sh:547` does it, and before argument parsing: a bad flag under a stale docker group should still be reported by the process that can see docker, not by the one that cannot.
    """
    started = time.monotonic()
    args = list(sys.argv[1:] if argv is None else argv)
    root = paths.repo_root()
    env = dict(os.environ)

    reexec_with_docker_group(root, args, env)

    options = parse_args(args)
    # NAMED `printer`, NOT `logger`, and the reason is a lint rule rather than a style: ruff's flake8-logging family (G002, G010) recognises a `logger` binding as a STDLIB logging.Logger and objects to `%` formatting and to a `warn` method. `rediacc_ci.log.Logger` is neither of those things, and the honest fix is to stop calling it by the stdlib's name.
    printer = log.Logger()
    if options.error:
        printer.emit("error", "Unknown option for setup: %s" % options.error)
        return EXIT_USAGE
    if options.help:
        print(HELP)
        return 0

    ctx = Ctx(root=root, env=env, stdin_tty=sys.stdin.isatty(), logger=printer)
    try:
        constants = bridge.constants(root, env)
    except bridge.BridgeError as exc:
        # A HARNESS FAULT, NAMED AS ONE. Without this the first symptom is an empty Node floor deep inside `host.node_toolchain`, which reports the wrong subject entirely.
        printer.emit("error", str(exc))
        return 1
    # The floor and the major reach `host.py` through the env, which is how the bash passes them too: `constants.sh` exports them and the functions read `$NODE_VERSION_MIN`. One mechanism, not two.
    env.update(constants)

    if options.check:
        return check(ctx, constants, started)
    rc = run_setup(ctx, options, constants)
    # A number on screen is what makes the next slowdown noticeable; nobody knew a warm run spent 8s until it was timed by hand. Only on success, after the bookmark block, as the bash printed it.
    if rc == 0:
        ctx.say()
        ctx.info("Setup took %ds." % int(time.monotonic() - started))
    return rc


if __name__ == "__main__":
    raise SystemExit(main())

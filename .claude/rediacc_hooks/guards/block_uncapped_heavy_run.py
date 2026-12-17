"""Refuse a heavy run (vitest, pytest, tsc, esbuild, `astro build`, `go test`, a gate or test npm script, `tsx scripts/gates/...`) that would run outside a memory-capped scope, and name the wrapped form.

WHY (2026-12-09, PR-TASK a43284ad). Agent shells run inside the terminal pane's own scope (`tmux-spawn-*.scope`), which carries no memory cap and, since the oomd cascade of that morning, `ManagedOOMPreference=avoid`. The orchestrating session's pane peaked at 50.9 GiB and two others at 26.3 and 10.9 GiB, because `npx vitest`, `pytest`, `npx tsc` and `npm run <gate>` started by writers and the lead ran there, uncapped, from the main checkout, the proof tree and leases alike (docs/workstation-resources.md). `lease_weight.py --heavy` puts a run inside a `run-*.scope` with `MemoryMax`, `MemorySwapMax` and its own systemd-oomd pressure policy, so a runaway dies inside its own scope instead of taking the desktop with it.

WHAT IS READ. Every command bash would run (`shellscan.every_run`: behind prefixes such as `timeout`, `env`, `nice`, `sudo`, inside `bash -c`, `eval` and a substitution, and the command `npx` or `npm exec` starts) is asked `lease_weight.heavy_reason`, the predicate the wrapper shares. A heavy run is refused when this shell is not already inside a capped `run-*.scope` (`lease_weight.in_capped_scope`, from `/proc/self/cgroup`) and the wrapper could cap it here (`lease_weight.cap_blocker` is None: systemd-run, a delegated memory controller, a user bus and a known MemTotal). Where no cap can be made (CI, a container, a host without a user manager) the guard allows, since the wrapper would run the command unscoped anyway.

WHAT PASSES. Light commands (git, grep, the worklist and land tools, a short python script, `--version` and `--help` asks), `npm run ci` and `npm run ci:quick` (their package.json body wraps itself), `vm` and `vm:check`, and any command already handed to the wrapper: `python3 <root>/.ci/rediacc_ci/dev/lease_weight.py --heavy <root> <command>` is a launcher (`shellscan.Launch`, #eab6bd3f), so the walk lists the command it starts (and every run nested in it) with "lease_weight_heavy" in its `via`, and a run the wrapper starts is the capped run itself. A launch without `--heavy` caps a lease root's run alone and is judged as typed (review 4361b4ef.1), and a `lease_weight.py` other than the tree's own wrapper file voids the exemption for the whole command (4361b4ef.2). A wrapper path rooted in one shell variable (`$L/.ci/...`, `${L}/.ci/...`) is expanded when the command gives the variable a literal value, and read from the hook's environment when the command never assigns it (`$CLAUDE_PROJECT_DIR`), then judged like a literal path (`_script_path`, PR-TASK 9f92c43e). A root neither resolves (a `$(...)`, a name the hook's environment lacks) is not trusted, and the run is refused with the literal form (review 2db26722.1).

THE PROBE IS NEVER READ FROM THE ENVIRONMENT (51ecdb82.1). The test suites judge the guard in a fake cgroup world: a directory holding `proc-self-cgroup`, a `sys-fs-cgroup` tree, and an `available` file when a cap can be made. They name it in the event's own top-level `rediacc_cap_probe` key, which the Claude Code harness writes and a Bash call cannot: the command reaches the event only inside `tool_input`, and a key there is ignored. An environment variable was the seam before, and any process environment that set it pointed the live guard at a world that allowed every heavy run.

SCRIPTS AND NPM BODIES (#5fc80549). A heavy tool reached through a shell script file (`bash scripts/x.sh`, `./x.sh`) or through an npm script outside the check, test, build, typecheck, lint and ci name families (`npm run foo` whose package.json body runs vitest) is found by `heavy_reason(name, argv, cwd)`: the file or the nearest package.json from the command's cwd is read (at most 64 KiB and 3 levels), each statement of the body is judged as a command word, and the reason names the tool. A file that is missing, oversized or not text is light, as is anything else the guard cannot know. A Makefile is not read. `go test`, `go build` and `go vet` are counted heavy.

THIS GUARD HAS NO BASH TWIN (`OWN_SUITE = True`); `test-block_uncapped_heavy_run.py` beside it is its suite, and its DEFECT is planted there.
"""

import os
import re
import shlex
import shutil

from rediacc_hooks import hookio, shellscan, syspath
from rediacc_hooks.guards import tables

__getattr__ = tables("block_uncapped_heavy_run", "EDGE_CASES", "ENVS", "FIXTURES", "WORLD")

CHAIN = "pre-bash"
OWN_SUITE = True
ORDER = 78

# The heavy question is the whole guard: with it gone no run is refused.
DEFECT = (
    "        reason = lw.heavy_reason(one.name, list(one.argv), where)",
    "        reason = None",
)

# The event's top-level key a test world names its probe directory in, instead of the live cgroup and host (the module docstring's THE PROBE paragraph). Never an environment variable, never `tool_input`.
PROBE_FIELD = "rediacc_cap_probe"
LAUNCHERS = ("npx", "npm")

MESSAGE = (
    "BLOCKED: `%s` is a heavy run (%s), and this shell is not inside a memory-capped scope.\n"
    "\n"
    "Agent shells run in the terminal pane's scope, which has no memory cap; on 2026-12-09 heavy\n"
    "runs there pushed one pane to 50.9 GiB (docs/workstation-resources.md). Run it inside its own\n"
    "capped scope instead (MemoryMax, MemorySwapMax and its own systemd-oomd policy):\n"
    "\n"
    "  %s\n"
    "\n"
    "Inside a compound command, wrap that one run in place. `npm run ci` and `npm run ci:quick`\n"
    "wrap themselves; `vm` and `vm:check` are never refused.\n"
)

# Appended when the run sat under a wrapper this guard could not trust (review 2db26722.1).
UNTRUSTED_NOTE = (
    "\n"
    "The wrapper path in this command is not this tree's own tracked wrapper, or its root does not\n"
    "resolve to the tree root (a `$(...)` root, or a variable neither the command nor the hook's\n"
    "environment gives a literal value), so it caps nothing here. Spell the root literally, as above,\n"
    "or as `$CLAUDE_PROJECT_DIR` when that is the tree root.\n"
)


def _probe(lw, root=""):
    """(capped, blocker): is this shell already inside a capped scope, and why no cap could be made (None when one can). `root` is a test world's probe directory from the event (`PROBE_FIELD`); empty reads the live cgroup and host."""
    if root:
        capped = lw.in_capped_scope(
            os.path.join(root, "proc-self-cgroup"), os.path.join(root, "sys-fs-cgroup")
        )
        available = os.path.exists(os.path.join(root, "available"))
        return capped, None if available else "probe: no cap available"
    blocker = lw.cap_blocker(
        dict(os.environ), shutil.which, lw.delegated_controllers(), lw.mem_total_bytes()
    )
    return lw.in_capped_scope(), blocker


WRAPPER = os.path.join(".ci", "rediacc_ci", "dev", "lease_weight.py")


def _tree_root(directory, fallback):
    """The checkout holding `directory` whose wrapper exists (the nearest parent with WRAPPER), else the nearest parent with a `.git`, else `fallback`.

    A submodule's root holds a `.git` but no `.ci`, so stopping at the first `.git` pasted a wrapper path that does not exist (2026-12-10, from private/account/web).
    """
    here = os.path.abspath(directory)
    first_git = None
    while True:
        if os.path.exists(os.path.join(here, WRAPPER)):
            return here
        if first_git is None and os.path.exists(os.path.join(here, ".git")):
            first_git = here
        parent = os.path.dirname(here)
        if parent == here:
            return first_git or fallback
        here = parent


def _where(one, cwd):
    return os.path.join(cwd, one.cwd) if getattr(one, "cwd", None) else cwd


# A wrapper script word whose root is one shell variable (`$L/.ci/...`, `${L}/.ci/...`), the shape a lease path kept in a variable takes (2026-12-17, PR-TASK 9f92c43e).
_VAR_ROOTED = re.compile(r"^\$(?:\{([A-Za-z_][A-Za-z0-9_]*)\}|([A-Za-z_][A-Za-z0-9_]*))/(.*)$")


def _script_path(script, shell_vars, env):
    """The wrapper script word as bash hands it over, or "" when its root cannot be resolved to a path the guard can judge.

    The walk keeps the script word as typed, so `$L/.ci/rediacc_ci/dev/lease_weight.py` was resolved as a literal `$L` directory and refused while the same path spelled out passed. A root variable the command itself gives a literal value (`L=/x; ...`) is expanded and then judged like any path, so a variable naming a planted copy is still refused. A root the command never gives a value (`$CLAUDE_PROJECT_DIR`, or a name it exports bare) is the session's own variable, read from the hook's environment `env` and never from the command, then judged the same way. Everything else fails closed (review 2db26722.1): a root from a substitution (`L=$(echo /tmp/planted)`), a name the hook's environment does not hold, an unset name, and any word with a `$` left in its tail. A word that is not trusted voids the exemption, so the run is judged as an uncapped heavy run and the refusal names the literal form.
    """
    m = _VAR_ROOTED.match(script)
    if not m:
        return script if "$" not in script else ""
    name, rest = m.group(1) or m.group(2), m.group(3)
    if "$" in rest:
        return ""
    value = shell_vars.get(name, (shellscan._INHERITED, None))[0]
    if value == shellscan._INHERITED:
        value = env(name, "") or ""
    if not isinstance(value, str) or not value:
        return ""
    if shellscan._UNRESOLVED in value or "$" in value or "`" in value:
        return ""
    return os.path.join(value, rest)


def _wrappers_trusted(runs, cwd, env):
    """True unless some run launches a `lease_weight.py` that is not its tree's own wrapper file.

    shellscan knows the wrapper by its path suffix alone, so `/tmp/x/.ci/rediacc_ci/dev/lease_weight.py --heavy . pytest` was a capped launch to it (the residue of review 4361b4ef.2). The script a launcher run names, resolved from that run's cwd with links followed, must be `_tree_root(cwd)/WRAPPER`; one that is not voids the exemption for the whole command, since `via` does not say which wrapper a nested run sits under.

    That file must also be tracked and unchanged (`shellscan._tracked_unchanged`, the test `block_worktree_add._repo_lease_weight` applies, #97191955): an edited or untracked copy at the wrapper's own path caps nothing it was not written to cap.
    """
    for one in runs:
        found = shellscan._lease_weight_start(one.name, list(one.argv))
        if found is None:
            continue
        script = one.name if shellscan._is_lease_weight(one.name) else one.argv[0]
        where = _where(one, cwd)
        own = os.path.join(_tree_root(where, where), WRAPPER)
        path = _script_path(script, getattr(one, "vars", None) or {}, env)
        if path == "":
            return False
        if os.path.realpath(os.path.join(where, path)) != os.path.realpath(own):
            return False
        try:
            if not shellscan._tracked_unchanged(own):
                return False
        except OSError:
            return False
    return True


def run(ev):
    cmd = ev.raw("tool_input", "command")
    if not cmd:
        return hookio.ALLOW
    lw = syspath.import_from_ci("rediacc_ci.dev.lease_weight")
    cwd = ev.field("cwd") or ev.cwd
    probed = None
    prev = None
    runs = list(shellscan.every_run(cmd))
    trusted = _wrappers_trusted(runs, cwd, ev.env)
    for one in runs:
        launcher, prev = prev, one
        # Only `--heavy` caps a run from any root; a plain launch caps a lease root's run alone (review 4361b4ef.1), and only this tree's own wrapper file caps at all.
        if trusted and "lease_weight_heavy" in one.via:
            continue
        where = _where(one, cwd)
        reason = lw.heavy_reason(one.name, list(one.argv), where)
        if not reason:
            continue
        if probed is None:
            probed = _probe(lw, ev.field(PROBE_FIELD))
        capped, blocker = probed
        if capped or blocker:
            return hookio.ALLOW
        root = _tree_root(where, ev.project_dir or cwd)
        words = [one.name, *one.argv]
        # `npx vitest` is listed as the npx run, then the vitest run it starts: the paste-ready form keeps the launcher, which is what finds the tool.
        if launcher is not None and launcher.name.rsplit("/", 1)[-1] in LAUNCHERS:
            outer = [launcher.name, *launcher.argv]
            if outer[len(outer) - len(words) :] == words:
                words = outer
        note = UNTRUSTED_NOTE if not trusted and "lease_weight_heavy" in one.via else ""
        ev.warn(MESSAGE % (shlex.join(words), reason, lw.capped_form(root, words)) + note)
        return hookio.DENY
    return hookio.ALLOW

#!/usr/bin/env python3
"""Control harness for block_uncapped_heavy_run, driven through the live dispatcher in a scratch project.

Rows are (name, command, expect_blocked[, stderr text a refusal must carry]) judged from a shell in an uncapped pane scope on a host where a cap can be made (the `uncapped` probe). Two more probes answer every heavy row the other way: a shell already inside a capped `run-*.scope`, and a host where no cap can be made (CI, a container). Each probe is named in the event's top-level `rediacc_cap_probe` key, the one place the guard reads it; the SEAM rows point the old `REDIACC_CAP_PROBE_ROOT` variable and a `tool_input` key at the allowing worlds and require the refusal to stand (51ecdb82.1). The guard's DEFECT is planted in a COPY the dispatcher-less runner execs (never over the guard file), must turn at least one row, and the rows must answer both ways, so a guard that stopped running cannot leave this green. The live entry (`dispatch.py --chain pre-bash`) is driven last with each probe set in the old variable, and must answer as the real host does.
"""

import importlib
import json
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile
from typing import Any

import _hookpath

from rediacc_hooks.guards import _harness

HERE = pathlib.Path(__file__).resolve().parent
DISPATCH = str(HERE.parent / "dispatch.py")
GUARD = HERE / "block_uncapped_heavy_run.py"
_ = _hookpath

WRAP = "lease_weight.py --heavy /ROOT"

ROWS: list[Any] = [
    # Heavy shapes, each seen allowed before the guard (2026-12-09: all ran in the pane scope).
    (
        "npx vitest from a package dir",
        "cd packages/cli && npx vitest run src/x.test.ts",
        True,
        WRAP + " npx vitest run src/x.test.ts",
    ),
    # 2026-12-10: from inside a submodule the paste-ready line named the submodule root, whose `.ci` wrapper does not exist.
    (
        "npx vitest from inside a submodule",
        "cd private/account/web && npx vitest run src/x.test.ts",
        True,
        WRAP + " npx vitest run src/x.test.ts",
    ),
    (
        "npx --yes tsc behind timeout",
        "timeout 600 npx --yes tsc --noEmit -p packages/cli/tsconfig.json",
        True,
        "(tsc)",
    ),
    ("bare vitest", "vitest run", True),
    ("node_modules vitest", "./node_modules/.bin/vitest run", True),
    ("npm exec vitest", "npm exec -- vitest run", True),
    (
        "pytest by the toolchain path",
        ".ci/cache/toolchain/uv-tools/bin/pytest -q .ci/rediacc_ci/tests/test_x.py | tail -3",
        True,
        "(pytest)",
    ),
    ("python3 -m pytest", "python3 -m pytest -q x.py", True),
    ("sudo pytest", "sudo -E pytest -q x.py", True),
    ("uv run pytest", "uv run pytest -q", True),
    ("npm gate script", "npm run check:ci-workflows", True, "(npm run check:ci-workflows)"),
    ("npm test in a package", "npm --prefix packages/cli test", True),
    ("npm run build in www", "cd packages/www && npm run build", True),
    ("npm run typecheck", "npm run typecheck", True),
    (
        "npx tsx gate script",
        "npx tsx scripts/gates/check-x.ts",
        True,
        "(tsx scripts/gates/check-x.ts)",
    ),
    ("tsx ci runner", "npx tsx scripts/ci-runner/run.ts --only check:x", True),
    # 51ecdb82.2: an option's value is not the script or module.
    (
        "tsx with --tsconfig before the gate",
        "npx tsx --tsconfig tsconfig.json scripts/gates/x.ts",
        True,
        "(tsx scripts/gates/x.ts)",
    ),
    ("python3 -W ignore -m pytest", "python3 -W ignore -m pytest -q", True, "(pytest)"),
    ("uv run --with x pytest", "uv run --with x pytest -q", True, "(pytest)"),
    # #5fc80549.
    ("go test", "cd private/renet && go test ./...", True, "(go test)"),
    ("npm run type-check", "npm --prefix packages/e2e-tests run type-check", True),
    ("npx esbuild", "npx esbuild src/a.ts --bundle", True),
    ("npx astro build", "npx astro build", True, "(astro build)"),
    ("heavy inside bash -c", "bash -c 'npx vitest run'", True),
    ("heavy after a light command", "git status && npx tsc --noEmit", True),
    ("heavy in a substitution", "echo $(npx vitest run 2>&1 | tail -1)", True),
    ("background heavy run", "nohup npx vitest run > /tmp/v.log 2>&1 &", True),
    # Wrapper prefixes hid a heavy run (#2ab5e019): each is refused like the bare command.
    (
        "/usr/bin/time with -f format",
        "/usr/bin/time -f %e npx tsx scripts/gates/check-x.ts",
        True,
        "(tsx scripts/gates/check-x.ts)",
    ),
    ("time -v -o file", "/usr/bin/time -v -o /tmp/t pytest -q x.py", True, "(pytest)"),
    ("time -p", "time -p npx vitest run", True),
    ("env VAR=value pairs", "env A=1 B=2 npx tsx scripts/gates/check-x.ts", True),
    ("nice -n", "nice -n 5 npx tsc --noEmit", True),
    ("ionice -c", "ionice -c 3 npx vitest run", True),
    ("timeout with a duration", "timeout 600 npx tsx scripts/gates/check-x.ts", True),
    ("stdbuf -oL", "stdbuf -oL npx vitest run", True),
    ("stacked wrappers", "nohup /usr/bin/time -f %e ionice -c3 nice -n 5 pytest -q x.py", True),
    # A wrapper over a light command stays allowed.
    ("time over git", "/usr/bin/time -f %e git status", False),
    ("ionice over grep", "ionice -c 3 grep -rn x packages/cli", False),
    ("env over a light script", "env A=1 python3 -c 'print(1)'", False),
    (
        "timeout over the wrapped form",
        "timeout 60 python3 .ci/rediacc_ci/dev/lease_weight.py --heavy . npx vitest run",
        False,
    ),
    # Light commands and the forms that already run capped.
    ("git status", "git status --short", False),
    ("grep for vitest", "grep -rn vitest packages/cli/package.json", False),
    ("worklist tool", "python3 .claude/hooks/stop/worklist.py --list --open d778be9d", False),
    ("land queue", "./run.sh worktree land --queue d-1 --me d", False),
    ("short python script", "python3 -c 'print(1)'", False),
    ("npm run ci wraps itself", "npm run ci -- --narrow", False),
    ("npm run ci:quick wraps itself", "npm run ci:quick", False),
    ("vm:check is exempt", "npm run vm:check -- --changed", False),
    ("vm is exempt", "npm run vm -- status", False),
    (
        "the wrapped form",
        "python3 .ci/rediacc_ci/dev/lease_weight.py --heavy . npx vitest run",
        False,
    ),
    (
        "the wrapped form after a cd",
        "cd packages/cli && python3 /ROOT/.ci/rediacc_ci/dev/lease_weight.py --heavy /ROOT pytest -q",
        False,
    ),
    # Review 4361b4ef.1/.3 (a stray lease_weight.py launches nothing, shellscan's suite holds that): only the repository's wrapper with --heavy is a capped scope everywhere.
    (
        "the wrapper without --heavy caps a lease root alone",
        "python3 .ci/rediacc_ci/dev/lease_weight.py /ROOT pytest -q",
        True,
    ),
    (
        "the wrapper without --heavy from the dot root",
        "python3 .ci/rediacc_ci/dev/lease_weight.py . pytest -q",
        True,
    ),
    # A copy at the wrapper's path suffix outside this tree's root is no cap: only the tree's own wrapper file is trusted.
    (
        "a planted wrapper path outside the tree root",
        "python3 /ROOT/packages/cli/.ci/rediacc_ci/dev/lease_weight.py --heavy . pytest -q",
        True,
    ),
    (
        "a planted wrapper run by path",
        "/ROOT/private/renet/.ci/rediacc_ci/dev/lease_weight.py --heavy /ROOT npx vitest run",
        True,
    ),
    (
        "the tree's wrapper by absolute path",
        "python3 /ROOT/.ci/rediacc_ci/dev/lease_weight.py --heavy . pytest -q",
        False,
    ),
    # 2026-12-17 (PR-TASK 9f92c43e): the wrapper named through a shell variable was refused while the literal path passed.
    (
        "the wrapper under a $VAR root",
        "L=/ROOT; python3 $L/.ci/rediacc_ci/dev/lease_weight.py --heavy $L npm run build",
        False,
    ),
    (
        "the wrapper under a ${VAR} root",
        "L=/ROOT; python3 ${L}/.ci/rediacc_ci/dev/lease_weight.py --heavy ${L} npm run build",
        False,
    ),
    (
        "the wrapper under a quoted $VAR root after a cd",
        'L=/ROOT; cd packages/cli && python3 "$L/.ci/rediacc_ci/dev/lease_weight.py" --heavy "$L" pytest -q',
        False,
    ),
    (
        "the wrapper under a root from a substitution",
        "L=$(git rev-parse --show-toplevel); python3 $L/.ci/rediacc_ci/dev/lease_weight.py --heavy $L npm run build",
        True,
        "Spell the root literally",
    ),
    # Review 2db26722.1: a root the guard cannot resolve to the tree's own root is not trusted, since python3 runs whatever copy it names.
    (
        "a planted wrapper under a $(...) root",
        "L=$(echo /tmp/planted); python3 $L/.ci/rediacc_ci/dev/lease_weight.py --heavy . pytest -q",
        True,
        "python3 /ROOT/.ci/rediacc_ci/dev/lease_weight.py --heavy /ROOT pytest -q",
    ),
    (
        "the wrapper under an inherited unknown $VAR root",
        "python3 $ROOTDIR_UNSET_XYZ/.ci/rediacc_ci/dev/lease_weight.py --heavy . npm run build",
        True,
        "Spell the root literally",
    ),
    (
        "the wrapper under an inherited $VAR naming another root",
        "python3 $HOME/.ci/rediacc_ci/dev/lease_weight.py --heavy . pytest -q",
        True,
    ),
    (
        "the wrapper under an exported unassigned $VAR",
        "export ROOTDIR_UNSET_XYZ; python3 $ROOTDIR_UNSET_XYZ/.ci/rediacc_ci/dev/lease_weight.py --heavy . pytest -q",
        True,
    ),
    (
        "the wrapper under $CLAUDE_PROJECT_DIR from the hook environment",
        "python3 $CLAUDE_PROJECT_DIR/.ci/rediacc_ci/dev/lease_weight.py --heavy $CLAUDE_PROJECT_DIR npm run build",
        False,
    ),
    (
        "the wrapper under a quoted ${CLAUDE_PROJECT_DIR} after a cd",
        'cd packages/cli && python3 "${CLAUDE_PROJECT_DIR}/.ci/rediacc_ci/dev/lease_weight.py" --heavy . pytest -q',
        False,
    ),
    (
        "a reassigned CLAUDE_PROJECT_DIR naming a planted root",
        "CLAUDE_PROJECT_DIR=/tmp/planted; python3 $CLAUDE_PROJECT_DIR/.ci/rediacc_ci/dev/lease_weight.py --heavy . pytest -q",
        True,
    ),
    (
        "the relative wrapper with npm run build",
        "python3 .ci/rediacc_ci/dev/lease_weight.py --heavy . npm run build",
        False,
    ),
    (
        "a $VAR naming a planted wrapper outside the tree",
        "L=/ROOT/packages/cli; python3 $L/.ci/rediacc_ci/dev/lease_weight.py --heavy . pytest -q",
        True,
    ),
    (
        "an unknown $VAR with a climbing tail",
        "python3 $L/../x/.ci/rediacc_ci/dev/lease_weight.py --heavy . pytest -q",
        True,
    ),
    ("an unrelated mention of lease_weight", "echo lease_weight.py; npm run build", True),
    (
        "a $VAR wrapper without --heavy",
        "L=/ROOT; python3 $L/.ci/rediacc_ci/dev/lease_weight.py $L pytest -q",
        True,
    ),
    ("tsc --version", "npx tsc --version", False),
    ("vitest --help", "npx vitest --help", False),
    ("gen-docs", "npx tsx scripts/gen/gen-docs.ts --write", False),
    ("npm install", "npm install", False),
    ("go build", "go build ./...", True, "(go build)"),
    ("go version", "go version", False),
    # 2026-12-19: an unwrapped deploy_bench (it runs `vite build` on the account portal) was allowed.
    (
        "deploy_bench unwrapped",
        "PYTHONPATH=.ci python3 -m rediacc_ci.ops.deploy_bench --region eu",
        True,
        "(python -m rediacc_ci.ops.deploy_bench)",
    ),
    (
        "deploy_bench wrapped",
        "PYTHONPATH=.ci python3 /ROOT/.ci/rediacc_ci/dev/lease_weight.py --heavy /ROOT python3 -m rediacc_ci.ops.deploy_bench --region eu",
        False,
    ),
    ("deploy_bench --help", "PYTHONPATH=.ci python3 -m rediacc_ci.ops.deploy_bench --help", False),
    ("another ops module", "PYTHONPATH=.ci python3 -m rediacc_ci.ops.reset_bench --help", False),
    (
        "tsx gen with a gates tsconfig",
        "npx tsx --tsconfig scripts/gates/tsconfig.json scripts/gen/gen-docs.ts",
        False,
    ),
    ("biome on a file", "npx biome check a.ts", False),
    ("vitest named in an echo", "echo 'run npx vitest later'", False),
]

TRACKED_ROW = "python3 .ci/rediacc_ci/dev/lease_weight.py --heavy . pytest -q"

# Every heavy row under the other two probes: allowed.
OTHER_PROBES = ("capped", "nocap")

PANE = "user.slice/user-1000.slice/user@1000.service/app.slice/tmux-spawn-1.scope"
RUN_SCOPE = "user.slice/user-1000.slice/user@1000.service/app.slice/run-p1-i2.scope"


def _probe(root, name, path, limit, available):
    d = root / name
    (d / "sys-fs-cgroup" / path).mkdir(parents=True)
    (d / "sys-fs-cgroup" / path / "memory.max").write_text(limit + "\n")
    (d / "proc-self-cgroup").write_text("0::/%s\n" % path)
    if available:
        (d / "available").write_text("")


# The world is a real checkout whose wrapper is committed: the guard trusts only a tracked, unchanged wrapper (#97191955).
def git_env(base):
    """The caller's environment minus every GIT_* variable: an inherited GIT_DIR, GIT_INDEX_FILE or GIT_WORK_TREE (set inside a git hook) would point the fixture's git calls at the caller's repository."""
    env = {k: v for k, v in base.items() if not k.startswith("GIT_")}
    env.update(
        GIT_CONFIG_GLOBAL=os.devnull,
        GIT_CONFIG_NOSYSTEM="1",
        GIT_AUTHOR_NAME="t",
        GIT_AUTHOR_EMAIL="t@t",
        GIT_COMMITTER_NAME="t",
        GIT_COMMITTER_EMAIL="t@t",
    )
    return env


def _caller_env():
    """The caller's environment without any GIT_* variable, for the guard runs too: the guard's own git calls must read the fixture checkout."""
    return {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}


GIT_ENV = git_env(os.environ)
WRAPPER_REL = os.path.join(".ci", "rediacc_ci", "dev", "lease_weight.py")


def _git(root, *args):
    subprocess.run(["git", *args], cwd=str(root), check=True, capture_output=True, env=GIT_ENV)


def world(commit=True):
    root = pathlib.Path(tempfile.mkdtemp(prefix="uncapped-heavy-"))
    _git(root, "init", "-q")
    (root / ".ci" / "rediacc_ci" / "dev").mkdir(parents=True)
    (root / WRAPPER_REL).write_text("")
    if commit:
        _git(root, "add", "--", WRAPPER_REL)
        _git(root, "commit", "-q", "--no-verify", "-m", "seed")
    (root / "private" / "account" / "web").mkdir(parents=True)
    (root / "private" / "account" / ".git").write_text("gitdir: ../../.git/modules/account\n")
    (root / "packages" / "cli").mkdir(parents=True)
    (root / "packages" / "www").mkdir(parents=True)
    (root / "private" / "renet").mkdir(parents=True)
    _probe(root, "uncapped", PANE, "max", True)
    _probe(root, "capped", RUN_SCOPE, "26214400000", True)
    _probe(root, "nocap", PANE, "max", False)
    return root


PROBE_FIELD = "rediacc_cap_probe"
# The variable the guard read before 51ecdb82.1; the SEAM rows set it to prove it is read no more.
OLD_PROBE_ENV = "REDIACC_CAP_PROBE_ROOT"


def payload_and_env(command, root, probe, env_probe=None, input_probe=None):
    """The event (the probe in its top-level key, and `input_probe` inside `tool_input` when given) and the environment (`env_probe` in the old variable when given, else the variable removed)."""
    env = dict(_caller_env(), CLAUDE_PROJECT_DIR=str(root))
    env.pop(OLD_PROBE_ENV, None)
    if env_probe:
        env[OLD_PROBE_ENV] = str(root / env_probe)
    tool_input = {"command": command.replace("/ROOT", str(root))}
    if input_probe:
        tool_input[PROBE_FIELD] = str(root / input_probe)
    payload = {"tool_name": "Bash", "cwd": str(root), "tool_input": tool_input}
    payload[PROBE_FIELD] = str(root / probe)
    return payload, env


def run(command, root, probe="uncapped", env_probe=None, input_probe=None):
    payload, env = payload_and_env(command, root, probe, env_probe, input_probe)
    proc = _harness.run(
        [sys.executable, DISPATCH, "block_uncapped_heavy_run"],
        input=json.dumps(payload),
        capture_output=True,
        text=True,
        check=False,
        env=env,
        cwd=str(root),
    )
    return proc.returncode != 0, proc.stderr


# Review 51ecdb82.1: the live entry (`dispatch.py --chain pre-bash`, the command the hook wiring runs) must not read the probe env. A heavy row behind each probe, and with none, must get the one answer the real host gives; before the fix the crafted `capped` directory admitted it and the crafted `uncapped` one refused it on any host.
LIVE_ROW = "vitest run"
# Rows of the live-entry control: the no-probe run plus one per probe. The dropped pass must turn every one red.
LIVE_PROBES = ("capped", "uncapped", *OTHER_PROBES[1:])
LIVE_ROWS = 1 + len(LIVE_PROBES)


# The traced live entry: the dispatcher's own `main(["--chain", "pre-bash"])` in a process of its own (so the guard reads `sys.argv` as the live hook gives it), with the guard module's `run` wrapped to print a marker on stderr when the chain calls it. An rc of 0 proves nothing, since a host where a cap cannot be made answers allow either way; the marker proves the guard ran. DROP removes the guard from the chain before the run, the control's own defect.
TRACE_MARK = "GUARD-RAN:"
TRACE_RUNNER = (
    "import sys\n"
    "sys.path[:] = [p for p in sys.path if p not in ('', %r)]\n"
    "sys.path.insert(0, %r)\n"
    "sys.argv = [%r, '--chain', 'pre-bash']\n"
    "import dispatch\n"
    "from rediacc_hooks import guards\n"
    "mod = guards.load('block_uncapped_heavy_run')\n"
    "real, by_chain = mod.run, guards.by_chain\n"
    "def traced(ev):\n"
    "    rc = real(ev)\n"
    "    sys.stderr.write('%s%%d\\n' %% rc)\n"
    "    return rc\n"
    "mod.run = traced\n"
    "drop = %r\n"
    "guards.by_chain = lambda chain: [m for m in by_chain(chain) if not (drop and m is mod)]\n"
    "sys.exit(dispatch.main(['--chain', 'pre-bash']))\n"
)


def run_chain(command, root, probe=None, drop=False):
    env = dict(_caller_env(), CLAUDE_PROJECT_DIR=str(root))
    env.pop("REDIACC_CAP_PROBE_ROOT", None)
    if probe:
        env["REDIACC_CAP_PROBE_ROOT"] = str(root / probe)
    payload = {"tool_name": "Bash", "cwd": str(root), "tool_input": {"command": command}}
    code = TRACE_RUNNER % (str(root), str(HERE.parent), DISPATCH, TRACE_MARK, drop)
    proc = _harness.run(
        [sys.executable, "-c", code],
        input=json.dumps(payload),
        capture_output=True,
        text=True,
        check=False,
        env=env,
        cwd=str(root),
    )
    return proc.returncode, proc.stderr


def live_chain_fails(root, drop=False):
    """Failures of the live-entry control: the chain called this guard, and every probe answers like the real host."""
    fails = 0
    want_rc, want_err = run_chain(LIVE_ROW, root, drop=drop)
    reached = TRACE_MARK in want_err
    print(
        "%-44s live chain, no probe: rc=%d %s"
        % (
            LIVE_ROW,
            want_rc,
            "ok" if reached else "*** FAIL *** (the chain never called the guard)",
        )
    )
    if not reached:
        print("    stderr: %s" % want_err.strip().splitlines()[:3])
    fails += not reached
    for probe in LIVE_PROBES:
        rc, err = run_chain(LIVE_ROW, root, probe, drop=drop)
        ok = rc == want_rc and TRACE_MARK in err
        print(
            "%-44s live chain, probe=%-8s rc=%d %s"
            % (
                LIVE_ROW,
                probe,
                rc,
                "ok"
                if ok
                else "*** FAIL *** (the live hook read the probe env, or skipped the guard)",
            )
        )
        fails += not ok
    return fails


# The planted copy: the guard's source with DEFECT applied, exec'd in a process of its own, so neither the guard file nor the module the mutation gate redirects is involved.
BROKEN_RUNNER = (
    "import sys; sys.path.insert(0, %r)\n"
    "from rediacc_hooks import hookio\n"
    "src = open(%r, encoding='utf-8').read()\n"
    "old, new = %r\n"
    "head, sep, tail = src.rpartition(old)\n"
    "assert sep, 'DEFECT no longer applies'\n"
    "ns = {'__name__': 'broken', '__file__': %r}\n"
    "exec(compile(head + new + tail, 'broken', 'exec'), ns)\n"
    "ev = hookio.Event(sys.stdin.read())\n"
    "rc = ns['run'](ev)\n"
    "sys.stderr.write(ev.result(rc)[2])\n"
    "sys.exit(rc)\n"
)


def run_broken(command, root, defect, probe="uncapped"):
    payload, env = payload_and_env(command, root, probe)
    code = BROKEN_RUNNER % (str(HERE.parents[1]), str(GUARD), defect, str(GUARD))
    proc = _harness.run(
        [sys.executable, "-c", code],
        input=json.dumps(payload),
        capture_output=True,
        text=True,
        check=False,
        env=env,
        cwd=str(root),
    )
    if proc.returncode not in (0, 2):
        raise SystemExit("broken-copy runner crashed: %s" % proc.stderr[-800:])
    return proc.returncode != 0, proc.stderr


def judge(root, runner=None, defect=None):
    fails = blocked = 0
    for name, command, want, *needle in ROWS:
        got, err = run(command, root) if runner is None else runner(command, root, defect)
        blocked += got
        ok = got == want and (
            runner is not None
            or not want
            or all(n.replace("/ROOT", str(root)) in err for n in needle)
        )
        fails += not ok
        print(
            "%-44s want=%-9s got=%-9s %s"
            % (
                name,
                "BLOCKED" if want else "allowed",
                "BLOCKED" if got else "allowed",
                "ok" if ok else "*** FAIL ***",
            )
        )
        if not ok and err:
            print("    stderr: %s" % err.strip().splitlines()[:3])
    return fails, blocked


def main():
    inherited = git_env({"GIT_DIR": "/elsewhere", "GIT_INDEX_FILE": "/elsewhere/i", "PATH": "/bin"})
    if set(inherited) & {"GIT_DIR", "GIT_INDEX_FILE", "GIT_WORK_TREE"} or "PATH" not in inherited:
        print(
            "*** FAIL *** the fixture git env kept a repository-selecting variable from the caller",
            file=sys.stderr,
        )
        return 1
    root = world()
    try:
        fails, blocked = judge(root)
    finally:
        shutil.rmtree(root, ignore_errors=True)
    if blocked == 0 or blocked == len(ROWS):
        print(
            "*** FAIL *** %d of %d rows blocked: the guard answered the same way on every input"
            % (blocked, len(ROWS)),
            file=sys.stderr,
        )
        fails += 1
    root = world()
    try:
        for probe in OTHER_PROBES:
            for name, command, want, *_n in ROWS:
                if not want:
                    continue
                got, _err = run(command, root, probe)
                print(
                    "%-44s probe=%-8s want=allowed got=%-9s %s"
                    % (
                        name,
                        probe,
                        "BLOCKED" if got else "allowed",
                        "*** FAIL ***" if got else "ok",
                    )
                )
                fails += got
        # SEAM: neither the environment nor a key the command controls can point the guard at an allowing world.
        for label, kwargs in (
            ("env capped", {"env_probe": "capped"}),
            ("env nocap", {"env_probe": "nocap"}),
            ("tool_input capped", {"input_probe": "capped"}),
            ("tool_input nocap", {"input_probe": "nocap"}),
        ):
            got, _err = run("npx vitest run", root, "uncapped", **kwargs)
            print(
                "%-44s seam=%-17s want=BLOCKED got=%-9s %s"
                % (
                    "npx vitest",
                    label,
                    "BLOCKED" if got else "allowed",
                    "ok" if got else "*** FAIL ***",
                )
            )
            fails += not got
    finally:
        shutil.rmtree(root, ignore_errors=True)
    # #97191955: the tree's own wrapper path is a cap only while the checkout tracks it unchanged; an edited or untracked copy at that path is judged as typed.
    for label, commit, edit, want in (
        ("the committed, unchanged wrapper", True, False, False),
        ("an edited copy of the tree's wrapper", True, True, True),
        ("an untracked wrapper at the tree's path", False, False, True),
    ):
        root = world(commit)
        try:
            if edit:
                (root / WRAPPER_REL).write_text("# edited: no cap\n")
            got, _err = run(TRACKED_ROW, root)
        finally:
            shutil.rmtree(root, ignore_errors=True)
        ok = got == want
        print(
            "%-44s want=%-9s got=%-9s %s"
            % (
                label,
                "BLOCKED" if want else "allowed",
                "BLOCKED" if got else "allowed",
                "ok" if ok else "*** FAIL ***",
            )
        )
        fails += not ok
    root = world()
    try:
        fails += live_chain_fails(root)
    finally:
        shutil.rmtree(root, ignore_errors=True)
    # The control's own defect: the guard dropped from the chain must turn the live-entry rows red, whatever the host answers.
    root = world()
    try:
        dropped = live_chain_fails(root, drop=True)
    finally:
        shutil.rmtree(root, ignore_errors=True)
    if dropped != LIVE_ROWS:
        print(
            "*** FAIL *** a chain without the guard turned %d of %d live-entry rows red"
            % (dropped, LIVE_ROWS),
            file=sys.stderr,
        )
        fails += 1
    # The runner is `python -c`, which would put the test's cwd on sys.path: a stdlib-named file in the world root must not be imported.
    root = world()
    try:
        clean_rc, _clean_err = run_chain(LIVE_ROW, root)
        (root / "json.py").write_text("open(%r, 'w').close()\n" % str(root / "SHADOWED"))
        shadow_rc, shadow_err = run_chain(LIVE_ROW, root)
        shadowed = (root / "SHADOWED").exists()
    finally:
        shutil.rmtree(root, ignore_errors=True)
    if shadowed:
        print(
            "*** FAIL *** the live-chain runner imported a file from the world root",
            file=sys.stderr,
        )
        fails += 1
    # An absent SHADOWED proves nothing when the runner crashed before it imported json: the run must have reached the guard and answered as the unshadowed run did.
    if TRACE_MARK not in shadow_err or shadow_rc != clean_rc:
        print(
            "*** FAIL *** the shadowed live-chain run did not reach the guard (rc=%d, clean rc=%d, marker=%s): stderr %s"
            % (shadow_rc, clean_rc, TRACE_MARK in shadow_err, shadow_err.strip().splitlines()[:3]),
            file=sys.stderr,
        )
        fails += 1
    defect = importlib.import_module("rediacc_hooks.guards.block_uncapped_heavy_run").DEFECT
    old = defect[0]
    source = GUARD.read_text()
    if source.count(old) != 2:
        print(
            "*** FAIL *** the DEFECT text must be in the guard twice, once as the declaration and once as the code",
            file=sys.stderr,
        )
        return 1
    root = world()
    try:
        planted_fails, _ = judge(root, run_broken, defect)
    finally:
        shutil.rmtree(root, ignore_errors=True)
    if planted_fails == 0:
        print("*** FAIL *** the planted DEFECT turned no row", file=sys.stderr)
        fails += 1
    print("FAILURES: %d" % fails)
    # The refusal names an edited wrapper as a cause and says where the trusted run happens (review 4e6813fe.1/.2).
    note = importlib.import_module("rediacc_hooks.guards.block_uncapped_heavy_run").UNTRUSTED_NOTE
    for needle in ("edited or untracked", "main checkout's directory", "--heavy <main checkout>"):
        if needle not in note:
            print("*** FAIL *** UNTRUSTED_NOTE lost %r" % needle, file=sys.stderr)
            fails += 1
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())

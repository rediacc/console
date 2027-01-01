"""The `go` shim's engine: a `go build|test|vet|install` takes its width from the machine-wide core lease.

    python3 .ci/rediacc_ci/go_lease.py --real <go> [--wait-timeout S] -- <go args>...

WHY. Go sizes its package parallelism (`-p`) and its scheduler (`GOMAXPROCS`) to every core, and it reads no config a checkout could set. One `go test ./...` in private/renet was measured at 20 concurrent linkers and about 16 cores on 2026-12-03, beside every other tree's work, outside the pool (`core_lease.py`) that the ci-runner, the pytest wrapper, vitest and vm:check share. The `go` that agents reach first on PATH is a shim `.ci/bootstrap.sh` writes (`go_shim_text`); it runs this file for the building verbs and execs the real go for everything else.

WHAT IT DOES.
- `go env|version|mod|fmt|...` (any verb outside LEASED), a run in CI and a run on Windows exec the real go untouched.
- Under an enclosing grant (`CI_CORE_LEASE_HELD` and a positive `CI_RUNNER_CORES`, as a ci-runner gate or `core_lease.py run` exports), the grant is the ceiling: `-p` and `GOMAXPROCS` are capped at it, never raised. An explicit `-p` (or one in `GOFLAGS`) below the grant stays, and a call with none gains `-p=<grant>` right after the verb.
- With no enclosing grant it leases like `core_lease.py run`: it registers a run marker, asks for the explicit `-p` (or `GOMAXPROCS`, else the whole pool) capped at this run's share, ceil(pool / live runs), waits at most `--wait-timeout` seconds (60), and execs go holding the tokens with the grant exported, so a go process tree releases them by exiting.
- It never stops go from running: a pool still full after the wait runs one unleased worker and says so on stderr, and an unusable pool leaves the width alone.

It does not use `core_lease.py acquire --share` (a holder for a tool that cannot be exec'd into, landed with the vitest lease): a shim can exec, so it holds the descriptors itself, as `run` does. Stdlib only, with core_lease.py and proc.py (both stdlib-only) loaded from beside this file, because the shim runs it by path, where `rediacc_ci` is not importable; the exec goes through proc.exec_replace, the package's one exec site.
"""

from __future__ import annotations

import argparse
import importlib.util
import os
import pathlib
import sys
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from collections.abc import Mapping, Sequence

# The verbs that build packages, and so take `-p`. `go run` is left out on purpose: the program it starts may be a server that would hold its tokens for hours.
LEASED = frozenset({"build", "test", "vet", "install"})
# Where go's own flags end: everything after `-args` belongs to the test binary.
ARGS_END = frozenset({"-args", "--args"})
WAIT_TIMEOUT_S = 60.0
EXIT_NOEXEC = 127


def _sibling(stem: str) -> Any:
    """`<stem>.py` from this file's directory (core_lease.py, proc.py: both stdlib-only), so the checkout the shim chose supplies every module."""
    name = "rediacc_go_lease_%s" % stem
    loaded = sys.modules.get(name)
    if loaded is not None:
        return loaded
    spec = importlib.util.spec_from_file_location(
        name, pathlib.Path(__file__).with_name(stem + ".py")
    )
    if spec is None or spec.loader is None:
        raise ImportError("%s.py is not loadable beside %s" % (stem, __file__))
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


def _err(message: str) -> None:
    print("go_lease: %s" % message, file=sys.stderr, flush=True)


def _positive(raw: str | None) -> int | None:
    text = (raw or "").strip()
    return int(text) if text.isdigit() and int(text) > 0 else None


def verb_index(args: Sequence[str]) -> int | None:
    """Index of go's verb in `args`: the first word, or the one after a leading `-C dir`."""
    i = 0
    while i < len(args):
        arg = args[i]
        if arg == "-C":
            i += 2
            continue
        if arg.startswith("-C="):
            i += 1
            continue
        return None if arg.startswith("-") else i
    return None


def _p_options(args: Sequence[str], start: int) -> list[tuple[int, int, str]]:
    """(start, stop, value) of every `-p` in `args[start:]` before `-args`, in go's spellings `-p N`, `-p=N`, `--p N`, `--p=N`."""
    found: list[tuple[int, int, str]] = []
    i = start
    while i < len(args):
        arg = args[i]
        if arg in ARGS_END:
            break
        if arg in {"-p", "--p"}:
            if i + 1 < len(args):
                found.append((i, i + 2, args[i + 1]))
            i += 2
            continue
        if arg.startswith(("-p=", "--p=")):
            found.append((i, i + 1, arg.split("=", 1)[1]))
        i += 1
    return found


def _goflags_p(environ: Mapping[str, str]) -> int | None:
    value: int | None = None
    for word in (environ.get("GOFLAGS") or "").split():
        if word.startswith(("-p=", "--p=")):
            value = _positive(word.split("=", 1)[1])
    return value


def asked(args: Sequence[str], verb: int, environ: Mapping[str, str]) -> int | None:
    """The width this call asks for on its own: its last `-p`, else `GOFLAGS`' `-p`, else None."""
    found = _p_options(args, verb + 1)
    if found:
        return _positive(found[-1][2])
    return _goflags_p(environ)


def capped(
    args: Sequence[str], verb: int, grant: int, environ: Mapping[str, str]
) -> tuple[list[str], dict[str, str]]:
    """`args` and `environ` with `-p` and GOMAXPROCS at most `grant`; a call naming no `-p` gains `-p=<width>` right after the verb."""
    width = min(grant, asked(args, verb, environ) or grant)
    found = _p_options(args, verb + 1)
    out: list[str] = []
    if found:
        pos = 0
        for start, stop, _value in found:
            out.extend(args[pos:start])
            out.extend(["-p", str(width)])
            pos = stop
        out.extend(args[pos:])
    else:
        out = [*args[: verb + 1], "-p=%d" % width, *args[verb + 1 :]]
    env = dict(environ)
    env["GOMAXPROCS"] = str(min(grant, _positive(environ.get("GOMAXPROCS")) or grant))
    return out, env


def _exec_or_127(real: str, args: Sequence[str], env: Mapping[str, str] | None = None) -> int:
    """Become the real go through proc.exec_replace, the package's one exec site; 127 when it cannot start."""
    try:
        _sibling("proc").exec_replace([real, *args], env=env)
    except (ImportError, OSError, SyntaxError) as exc:
        _err("cannot execute %s: %s" % (real, exc))
    return EXIT_NOEXEC


def _lease_and_exec(real: str, args: list[str], verb: int, wait_timeout: float) -> int:
    environ = dict(os.environ)
    try:
        lease = _sibling("core_lease")
    except (ImportError, OSError, SyntaxError) as exc:
        _err("core_lease.py is not loadable (%s); go runs at its own width" % exc)
        return _exec_or_127(real, args)
    try:
        pool = lease.Pool.from_env()
        pool.ensure()
        label = "go " + " ".join(args)
        marker = pool.register(label)
        want = min(
            asked(args, verb, environ) or _positive(environ.get("GOMAXPROCS")) or pool.size,
            pool.size,
        )
        share = max(1, min(want, -(-pool.size // max(1, pool.live_runs()))))
        told: list[bool] = []

        def notice() -> None:
            if not told:
                told.append(True)
                _err(
                    "no core token free in %s; waiting up to %d s" % (pool.directory, wait_timeout)
                )

        tokens = pool.acquire(
            1, share, wait=True, timeout=wait_timeout, label=label, on_wait=notice
        )
    except (lease.LeaseError, OSError, ValueError) as exc:
        _err("core lease unusable (%s); go runs at its own width" % exc)
        return _exec_or_127(real, args)
    if not tokens:
        marker.close()
        _err("no core token freed in %d s; running with one unleased worker" % wait_timeout)
        out, env = capped(args, verb, 1, environ)
        return _exec_or_127(real, out, env)
    out, env = capped(args, verb, len(tokens), environ)
    env[lease.ENV] = str(len(tokens))
    env[lease.HELD_ENV] = "1"
    for token in tokens:
        os.set_inheritable(token.fd, True)
    os.set_inheritable(marker.fd, True)
    code = _exec_or_127(real, out, env)
    lease.Pool.release(tokens)
    marker.close()
    return code


def run(real: str, args: list[str], wait_timeout: float = WAIT_TIMEOUT_S) -> int:
    verb = verb_index(args)
    if (
        verb is None
        or args[verb] not in LEASED
        or os.name == "nt"
        or os.environ.get("CI") == "true"
    ):
        return _exec_or_127(real, args)
    if os.environ.get("CI_CORE_LEASE_HELD"):
        grant = _positive(os.environ.get("CI_RUNNER_CORES"))
        if grant is not None:
            out, env = capped(args, verb, grant, os.environ)
            return _exec_or_127(real, out, env)
        return _exec_or_127(real, args)
    return _lease_and_exec(real, args, verb, wait_timeout)


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="go_lease.py", description="The go shim's core lease.")
    parser.add_argument("--real", required=True, help="the real go binary")
    parser.add_argument("--wait-timeout", type=float, default=WAIT_TIMEOUT_S)
    parser.add_argument("args", nargs=argparse.REMAINDER)
    ns = parser.parse_args(argv)
    args = list(ns.args)
    if args and args[0] == "--":
        args = args[1:]
    if not (os.path.isfile(ns.real) and os.access(ns.real, os.X_OK)):
        _err(
            "the real go %s is missing or not executable; run `bash .ci/bootstrap.sh install` to rewrite the shim"
            % ns.real
        )
        return EXIT_NOEXEC
    return run(ns.real, args, ns.wait_timeout)


if __name__ == "__main__":
    sys.exit(main())

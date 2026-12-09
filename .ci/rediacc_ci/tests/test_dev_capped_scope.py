"""`lease_weight.py`'s shared predicate: which runs are heavy, when a shell is already inside a capped scope, and when a cap can be made at all. `block_uncapped_heavy_run` reads the same three functions, so a row here is a row of the guard too."""

from __future__ import annotations

import pathlib

import pytest

from rediacc_ci.dev import lease_weight as lw

GIB = 1024**3
ALL = frozenset({"cpu", "memory", "pids"})


def _which(found):
    return lambda _name: "/usr/bin/systemd-run" if found else None


@pytest.mark.parametrize(
    ("name", "argv", "want"),
    [
        ("vitest", ["run", "src/x.test.ts"], "vitest"),
        ("node_modules/.bin/vitest", [], "vitest"),
        ("pytest", ["-q", "x.py"], "pytest"),
        ("/repo/.ci/cache/toolchain/uv-tools/bin/pytest", ["-q"], "pytest"),
        ("python3", ["-m", "pytest", "-q"], "pytest"),
        ("python3.12", ["-m", "pytest"], "pytest"),
        ("uv", ["run", "pytest", "-q"], "pytest"),
        ("tsc", ["--noEmit", "-p", "packages/cli/tsconfig.json"], "tsc"),
        ("esbuild", ["src/a.ts", "--bundle"], "esbuild"),
        ("astro", ["build"], "astro build"),
        ("astro", ["check"], "astro check"),
        ("vite", ["build"], "vite build"),
        ("tsx", ["scripts/gates/check-x.ts"], "tsx scripts/gates/check-x.ts"),
        ("tsx", ["scripts/ci-runner/run.ts", "--narrow"], "tsx scripts/ci-runner/run.ts"),
        ("node", ["scripts/gates/check-y.mjs"], "node scripts/gates/check-y.mjs"),
        ("npm", ["run", "check:test-cli"], "npm run check:test-cli"),
        ("npm", ["run", "test:unit", "--", "-t", "x"], "npm run test:unit"),
        ("npm", ["test"], "npm test"),
        ("npm", ["--prefix", "packages/cli", "test"], "npm test"),
        ("npm", ["-w", "packages/www", "run", "build"], "npm run build"),
        ("npm", ["run", "typecheck"], "npm run typecheck"),
        ("npm", ["run", "lint:fix"], "npm run lint:fix"),
        ("npm", ["run-script", "check:x"], "npm run check:x"),
    ],
)
def test_heavy_runs(name, argv, want):
    assert lw.heavy_reason(name, argv) == want


@pytest.mark.parametrize(
    ("name", "argv"),
    [
        ("git", ["status"]),
        ("grep", ["-rn", "vitest", "."]),
        ("python3", [".claude/hooks/stop/worklist.py", "--list", "--open"]),
        ("python3", ["-c", "print(1)"]),
        ("./run.sh", ["worktree", "land", "--queue", "x"]),
        ("npm", ["run", "ci", "--", "--narrow"]),
        ("npm", ["run", "ci:quick"]),
        ("npm", ["run", "vm:check", "--", "--changed"]),
        ("npm", ["run", "vm"]),
        ("npm", ["run", "pins", "--", "lockfiles"]),
        ("npm", ["install"]),
        ("npm", ["--version"]),
        ("vitest", ["--version"]),
        ("tsc", ["-v"]),
        ("pytest", ["--help"]),
        ("astro", ["dev"]),
        ("vite", ["preview"]),
        ("tsx", ["scripts/gen/gen-docs.ts", "--write"]),
        ("node", ["-e", "1"]),
        ("biome", ["check", "a.ts"]),
        ("ruff", ["check", "a.py"]),
        ("npx", ["vitest", "run"]),
    ],
)
def test_light_runs(name, argv):
    assert lw.heavy_reason(name, argv) is None


def _cgroups(tmp_path, path, limits):
    """A fake `/proc/self/cgroup` naming `path`, and a cgroup root where each `{rel: memory.max}` of `limits` exists."""
    proc = tmp_path / "cgroup"
    proc.write_text("0::%s\n" % path)
    root = tmp_path / "fs"
    for rel, value in limits.items():
        d = root / rel.strip("/")
        d.mkdir(parents=True, exist_ok=True)
        (d / "memory.max").write_text(value + "\n")
    return str(proc), str(root)


USER = "/user.slice/user-1000.slice/user@1000.service/app.slice"


def test_a_capped_run_scope_counts(tmp_path):
    scope = USER + "/run-p1-i2.scope"
    assert lw.in_capped_scope(*_cgroups(tmp_path, scope, {scope: "26214400000"}))


def test_a_nested_cgroup_under_a_capped_scope_counts(tmp_path):
    scope = USER + "/run-p1-i2.scope"
    assert lw.in_capped_scope(*_cgroups(tmp_path, scope + "/inner", {scope: "1000"}))


def test_an_uncapped_run_scope_does_not_count(tmp_path):
    scope = USER + "/run-p1-i2.scope"
    assert not lw.in_capped_scope(*_cgroups(tmp_path, scope, {scope: "max"}))


def test_the_pane_scope_does_not_count_even_capped(tmp_path):
    pane = USER + "/tmux-spawn-6cee.scope"
    assert not lw.in_capped_scope(*_cgroups(tmp_path, pane, {pane: "1000"}))


def test_an_unreadable_cgroup_does_not_count(tmp_path):
    assert not lw.in_capped_scope(str(tmp_path / "missing"), str(tmp_path))


def test_the_live_cgroup_reads_without_error():
    assert lw.in_capped_scope() in (True, False)


@pytest.mark.parametrize(
    ("found", "controllers", "total", "bus", "env", "blocked"),
    [
        (True, ALL, 64 * GIB, True, {}, False),
        (False, ALL, 64 * GIB, True, {}, True),
        (True, frozenset({"cpu", "pids"}), 64 * GIB, True, {}, True),
        (True, ALL, 64 * GIB, False, {}, True),
        (True, ALL, None, True, {}, True),
        (True, ALL, None, True, {"REDIACC_SCOPE_MEMORY_MAX": "20G"}, False),
        (True, ALL, 64 * GIB, True, {"REDIACC_SCOPE_MEMORY_MAX": "lots"}, True),
    ],
)
def test_cap_blocker_agrees_with_the_heavy_plan(found, controllers, total, bus, env, blocked):
    """The guard's question (`cap_blocker`) and the wrapper's answer (`plan(..., heavy=True)`) never disagree: a cap is demanded exactly where the wrapper makes one."""
    blocker = lw.cap_blocker(env, _which(found), controllers, total, bus=bus)
    assert (blocker is not None) == blocked
    try:
        argv, _env, _note = lw.plan(
            ["vitest", "run"],
            pathlib.Path("/repo"),
            env,
            _which(found),
            controllers,
            total,
            heavy=True,
            bus=bus,
        )
    except ValueError:
        assert blocked
        return
    assert (argv[0] != "/usr/bin/systemd-run") == blocked


def test_a_run_already_inside_a_capped_scope_is_not_wrapped_again():
    argv, env, note = lw.plan(
        ["vitest", "run"],
        pathlib.Path("/repo"),
        {},
        _which(True),
        ALL,
        64 * GIB,
        heavy=True,
        bus=True,
        scoped=True,
    )
    assert argv == ["vitest", "run"]
    assert lw.MARK not in env
    assert note is None


def test_a_lease_run_inside_a_capped_scope_is_not_wrapped_again():
    lease = pathlib.Path("/repo/.claude/worktrees/d778be9d-1")
    argv, _env, _note = lw.plan(
        ["./run.sh", "x"], lease, {}, _which(True), ALL, 64 * GIB, bus=True, scoped=True
    )
    assert argv == ["./run.sh", "x"]


def test_capped_form_is_the_package_json_spelling_with_absolute_paths():
    assert lw.capped_form("/r/t", ["npx", "vitest", "run", "a b"]) == (
        "python3 /r/t/.ci/rediacc_ci/dev/lease_weight.py --heavy /r/t npx vitest run 'a b'"
    )


def test_systemd_run_does_not_expand_the_wrapped_command():
    """systemd-run expands `${...}` in the command it starts unless told not to (systemd 259, 2026-12-09: `sh -c 'S=a/b; echo ${S##*/}'` printed an empty line and `Invalid environment variable name`), which corrupts any wrapped `sh -c` script."""
    argv, _env, _note = lw.plan(
        ["sh", "-c", "echo ${HOME}"],
        pathlib.Path("/repo"),
        {},
        _which(True),
        ALL,
        64 * GIB,
        heavy=True,
        bus=True,
    )
    assert "--expand-environment=no" in argv[: argv.index("sh")]
    assert argv[-3:] == ["sh", "-c", "echo ${HOME}"]

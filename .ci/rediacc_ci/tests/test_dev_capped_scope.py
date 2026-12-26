"""`lease_weight.py`'s shared predicate: which runs are heavy, when a shell is already inside a capped scope, and when a cap can be made at all. `block_uncapped_heavy_run` reads the same three functions, so a row here is a row of the guard too."""

from __future__ import annotations

import os
import pathlib
import shutil
import subprocess
import sys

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
        # Wrapper prefixes are opened (#2ab5e019).
        (
            "/usr/bin/time",
            ["-f", "%e", "npx", "tsx", "scripts/gates/x.ts"],
            "tsx scripts/gates/x.ts",
        ),
        ("/usr/bin/time", ["-v", "-o", "/tmp/t", "pytest", "-q"], "pytest"),
        ("time", ["-p", "npx", "vitest", "run"], "vitest"),
        ("env", ["A=1", "B=2", "tsc", "--noEmit"], "tsc"),
        ("nice", ["-n", "5", "esbuild", "a.ts"], "esbuild"),
        ("ionice", ["-c", "3", "-n", "7", "npx", "vitest"], "vitest"),
        ("timeout", ["-k", "5", "600", "npm", "test"], "npm test"),
        ("stdbuf", ["-oL", "pytest"], "pytest"),
        ("nohup", ["/usr/bin/time", "ionice", "-c3", "tsc"], "tsc"),
        # 51ecdb82.2: an option that takes the next word as its value is not the script or module.
        ("tsx", ["--tsconfig", "tsconfig.json", "scripts/gates/x.ts"], "tsx scripts/gates/x.ts"),
        ("node", ["--import", "tsx", "scripts/gates/x.ts"], "node scripts/gates/x.ts"),
        (
            "node",
            ["-r", "ts-node/register", "--", "scripts/ci-runner/run.ts"],
            "node scripts/ci-runner/run.ts",
        ),
        ("python3", ["-W", "ignore", "-m", "pytest", "-q"], "pytest"),
        ("python3", ["-X", "dev", "-B", "-m", "pytest"], "pytest"),
        ("python3", ["-mpytest"], "pytest"),
        ("uv", ["run", "--with", "x", "pytest"], "pytest"),
        ("uv", ["run", "--python", "3.12", "--", "pytest", "-q"], "pytest"),
        ("uv", ["run", "python", "-m", "pytest"], "pytest"),
        ("uv", ["run", "-m", "pytest"], "pytest"),
        ("uv", ["run", "vitest", "run"], "vitest"),
        ("npm", ["run", "--workspace", "packages/cli", "test:unit"], "npm run test:unit"),
        # #5fc80549: a family name after a namespace, or spelled with a dash (packages/e2e-tests `type-check` runs tsc).
        ("npm", ["run", "type-check"], "npm run type-check"),
        ("npm", ["run", "i18n:check-hashes"], "npm run i18n:check-hashes"),
        ("npm", ["run", "version:check"], "npm run version:check"),
        # #5fc80549: `go test` builds and runs every package's tests.
        ("go", ["test", "./..."], "go test"),
        ("go", ["-C", "private/renet", "test", "-race", "./pkg/..."], "go test"),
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
        ("/usr/bin/time", ["-f", "%e", "git", "status"]),
        ("ionice", ["-c", "3", "grep", "-rn", "x", "."]),
        ("env", ["A=1", "python3", "-c", "print(1)"]),
        ("timeout", ["60", "npx", "vitest", "--version"]),
        ("nice", []),
        ("/usr/bin/time", ["-f", "%e"]),
        # 51ecdb82.2's other side: an option's value that looks like a heavy path is not the script, and inline code runs no script.
        ("tsx", ["--tsconfig", "scripts/gates/tsconfig.json", "scripts/gen/gen-docs.ts"]),
        ("node", ["--import", "tsx", "-e", "1"]),
        ("python3", ["-W", "ignore", "-c", "import pytest"]),
        ("python3", ["-W", "ignore", "scripts/x.py"]),
        ("uv", ["run", "--with", "pytest", "python", "x.py"]),
        ("npm", ["run", "i18n:naturalize-status"]),
        ("npm", ["run", "checkout"]),
        ("go", ["version"]),
        ("go", ["test", "-h"]),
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


USER = "/user.slice/user-%d.slice/user@%d.service/app.slice" % (os.getuid(), os.getuid())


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


LEASE = pathlib.Path("/repo/.claude/worktrees/d778be9d-1")
SCOPE = USER + "/run-p1-i2.scope"


def test_a_lease_run_inside_a_capped_scope_is_not_wrapped_again_but_keeps_the_lease_limits():
    """51ecdb82.3: no second scope (it would leave the enclosing cap for a cap of its own), and still the worker cap and the low CPU weight a lease run gets."""
    argv, env, note = lw.plan(
        ["./run.sh", "x"], LEASE, {}, _which(True), ALL, 64 * GIB, bus=True, scoped=SCOPE
    )
    assert argv == ["./run.sh", "x"]
    assert env["VITEST_MAX_WORKERS"] == "4"
    assert note is None
    assert lw.nested_weight(["./run.sh", "x"], LEASE, SCOPE, _systemctl(True)) == [
        "/usr/bin/systemctl",
        "--user",
        "set-property",
        "--runtime",
        "run-p1-i2.scope",
        "CPUWeight=20",
    ]


def _systemctl(found):
    return lambda name: "/usr/bin/%s" % name if found else None


def test_control_a_heavy_run_inside_a_capped_scope_gets_no_lease_limits():
    argv, env, _note = lw.plan(
        ["vitest", "run"],
        pathlib.Path("/repo"),
        {},
        _which(True),
        ALL,
        64 * GIB,
        heavy=True,
        bus=True,
        scoped=SCOPE,
    )
    assert argv == ["vitest", "run"]
    assert "VITEST_MAX_WORKERS" not in env
    assert (
        lw.nested_weight(["vitest", "run"], pathlib.Path("/repo"), SCOPE, _systemctl(True)) is None
    )


@pytest.mark.parametrize(
    ("argv", "scope", "found"),
    [
        (["./run.sh", "vm:check"], SCOPE, True),
        (["./run.sh", "x"], None, True),
        (["./run.sh", "x"], "/system.slice/run-p1-i2.scope", True),
        (["./run.sh", "x"], SCOPE, False),
    ],
)
def test_nested_weight_lowers_only_a_user_scope_around_a_lease_run(argv, scope, found):
    assert lw.nested_weight(argv, LEASE, scope, _systemctl(found)) is None


def test_capped_scope_names_the_scope_and_in_capped_scope_agrees(tmp_path):
    assert lw.capped_scope(*_cgroups(tmp_path, SCOPE + "/inner", {SCOPE: "1000"})) == SCOPE
    uncapped = tmp_path / "u"
    uncapped.mkdir()
    assert lw.capped_scope(*_cgroups(uncapped, SCOPE, {SCOPE: "max"})) is None


def test_main_applies_the_lease_limits_inside_a_capped_scope(monkeypatch):
    """The whole path: `main` lowers the enclosing scope, then runs the command unwrapped with the worker cap."""
    calls = []

    class Done:
        returncode = 0

    def fake_run(cmd, env=None, **_kw):
        calls.append((list(cmd), dict(env or {})))
        return Done()

    monkeypatch.setattr(lw, "capped_scope", lambda: SCOPE)
    monkeypatch.setattr(lw.shutil, "which", lambda name: "/usr/bin/%s" % name)
    monkeypatch.setattr(lw.subprocess, "run", fake_run)
    monkeypatch.delenv(lw.MARK, raising=False)
    monkeypatch.delenv("VITEST_MAX_WORKERS", raising=False)
    assert lw.main(["lease_weight.py", str(LEASE), "./run.sh", "x"]) == 0
    assert [c for c, _e in calls] == [
        [
            "/usr/bin/systemctl",
            "--user",
            "set-property",
            "--runtime",
            "run-p1-i2.scope",
            "CPUWeight=20",
        ],
        ["./run.sh", "x"],
    ]
    assert calls[1][1]["VITEST_MAX_WORKERS"] == "4"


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


# --- the core split (agent/plans/PLAN-local-load-github-feed.md R2, box LG2): heavy runs on the performance threads, panes on the efficient cores ---

POOLS = lw.Pools(heavy="0-15", pane="16-23")
CPUSET = ALL | {"cpuset"}
QUICK = ["tsx", "scripts/ci-runner/quick-clone.ts"]
PROOF = ["/repo/run.sh", "worktree", "proof", "cycle", "--me", "d778be9d"]
LEASE_ROOT = pathlib.Path("/repo/.claude/worktrees/d778be9d-1")


def _pool_plan(argv, root=pathlib.Path("/repo"), controllers=CPUSET, pools=POOLS, **kw):
    kw.setdefault("bus", True)
    return lw.plan(argv, root, {}, _which(True), controllers, 64 * GIB, pools=pools, **kw)


def _scope_props(argv):
    return [argv[i + 1] for i, a in enumerate(argv) if a == "-p"]


def test_a_heavy_run_lands_in_the_heavy_pool_when_cpuset_is_delegated():
    argv, _env, note = _pool_plan(["vitest", "run"], heavy=True)
    assert argv[0] == "/usr/bin/systemd-run"
    assert "--slice=%s" % lw.HEAVY_SLICE in argv[: argv.index("vitest")]
    assert "AllowedCPUs=0-15" in _scope_props(argv)
    assert note is None


def test_without_cpuset_a_heavy_run_keeps_todays_scope_and_says_so_once():
    argv, _env, note = _pool_plan(["vitest", "run"], controllers=ALL, heavy=True)
    today, _e, _n = lw.plan(
        ["vitest", "run"],
        pathlib.Path("/repo"),
        {},
        _which(True),
        ALL,
        64 * GIB,
        heavy=True,
        bus=True,
    )
    assert argv == today
    assert not any(p.startswith("AllowedCPUs=") for p in _scope_props(argv))
    assert not any(a.startswith("--slice=") for a in argv)
    assert note is not None
    assert "\n" not in note
    assert "cpuset" in note
    assert "docs/workstation-resources.md" in note


def test_a_lease_run_keeps_its_low_weight_inside_the_heavy_pool():
    argv, _env, note = _pool_plan(["./run.sh", "x"], root=LEASE_ROOT)
    props = _scope_props(argv)
    assert "CPUWeight=20" in props
    assert "AllowedCPUs=0-15" in props
    assert note is None


def test_a_ci_quick_run_outweighs_the_leases_and_joins_the_check_slice():
    argv, env, _note = _pool_plan(QUICK, heavy=True)
    assert "--slice=%s" % lw.GATE_SLICE in argv
    assert env[lw.RUN_WEIGHT_ENV] == lw.GATE_RUN_WEIGHT
    props = _scope_props(argv)
    assert "CPUWeight=%d" % lw.QUICK_WEIGHT in props
    assert lw.QUICK_WEIGHT > 20
    assert "AllowedCPUs=0-15" in props


def test_without_cpuset_a_ci_quick_run_keeps_todays_weight():
    argv, _env, note = _pool_plan(QUICK, controllers=ALL, heavy=True)
    assert not any(p.startswith("CPUWeight=") for p in _scope_props(argv))
    assert "cpuset" in note


def test_a_proof_run_lands_among_the_check_runs_uncapped():
    argv, env, note = _pool_plan(PROOF)
    assert argv[0] == "/usr/bin/systemd-run"
    assert argv[-len(PROOF) :] == PROOF
    props = _scope_props(argv)
    assert props == ["AllowedCPUs=0-15"]
    assert "--slice=%s" % lw.GATE_SLICE in argv
    assert lw.MARK not in env
    assert env.get(lw.POOL_MARK) == "1"
    assert note is None


def test_without_cpuset_a_proof_run_stays_plain_and_says_so_once():
    argv, env, note = _pool_plan(PROOF, controllers=ALL)
    assert argv == PROOF
    assert lw.MARK not in env
    assert env.get(lw.POOL_MARK) == "1"
    assert "cpuset" in note
    assert "\n" not in note


def test_a_host_with_no_core_split_keeps_todays_scope_silently():
    argv, _env, note = _pool_plan(["vitest", "run"], pools=None, heavy=True)
    assert not any(p.startswith("AllowedCPUs=") for p in _scope_props(argv))
    assert not any(a.startswith("--slice=") for a in argv)
    assert note is None
    argv, _env, note = _pool_plan(PROOF, pools=None)
    assert argv == PROOF
    assert note is None


def _sysfs(tmp_path, core=None, atom=None):
    for name, cpus in (("cpu_core", core), ("cpu_atom", atom)):
        if cpus is not None:
            (tmp_path / name).mkdir()
            (tmp_path / name / "cpus").write_text(cpus + "\n")
    return tmp_path


def test_core_pools_read_the_hybrid_split(tmp_path):
    assert lw.core_pools({}, _sysfs(tmp_path, "0-15", "16-23")) == POOLS._replace(only="0-3")


def test_core_pools_are_none_on_a_host_without_the_split(tmp_path):
    assert lw.core_pools({}, _sysfs(tmp_path)) is None


def test_core_pools_are_none_with_only_one_core_type(tmp_path):
    assert lw.core_pools({}, _sysfs(tmp_path, core="0-7")) is None


def test_core_pools_take_the_overrides(tmp_path):
    env = {"REDIACC_HEAVY_CPUS": "0-7", "REDIACC_PANE_CPUS": "8-11"}
    assert lw.core_pools(env, _sysfs(tmp_path)) == lw.Pools(heavy="0-7", pane="8-11", only="0-3")
    with pytest.raises(ValueError, match="REDIACC_HEAVY_CPUS"):
        lw.core_pools({"REDIACC_HEAVY_CPUS": "all"}, _sysfs(tmp_path, "0-15", "16-23"))


def test_the_live_core_pools_read_without_error():
    assert lw.core_pools({}) is None or isinstance(lw.core_pools({}), lw.Pools)


def test_a_heavy_command_run_through_the_wrapper_lands_in_a_memory_capped_scope():
    """Live: the wrapper actually starts the command under a cgroup whose memory.max is a number, not `max` (the cap the guard and the plan promise).

    Inside a capped scope already (a landing check) the wrapper does not wrap again, so the test asserts that instead of passing on the inherited cap (review finding 22b2efd6.1); outside one it must make a scope, and where no systemd user manager answers (CI runners, containers) it asserts the unwrapped fallback.
    """

    root = pathlib.Path(__file__).resolve().parents[3]
    wrapper = [
        sys.executable,
        str(root / ".ci/rediacc_ci/dev/lease_weight.py"),
        "--heavy",
        str(root),
        "cat",
        "/proc/self/cgroup",
    ]
    if lw.in_capped_scope():
        # Inside a capped scope the wrapper does not wrap again: the command sees this process's own cgroup.
        out = subprocess.run(wrapper, capture_output=True, text=True, check=False, timeout=120)
        assert out.returncode == 0, out.stderr
        assert out.stdout == pathlib.Path("/proc/self/cgroup").read_text()
        return
    probe = None
    if shutil.which("systemd-run") is not None and os.environ.get("XDG_RUNTIME_DIR"):
        probe = subprocess.run(
            ["systemd-run", "--user", "--scope", "--quiet", "true"],
            capture_output=True,
            text=True,
            check=False,
        )
    if probe is None or probe.returncode != 0:
        # No usable user manager (a CI runner, a container): the documented fallback runs the command unwrapped and says why on stderr.
        out = subprocess.run(wrapper, capture_output=True, text=True, check=False, timeout=120)
        assert out.returncode == 0, out.stderr
        assert out.stdout.startswith("0::"), out.stdout
        assert "lease_weight:" in out.stderr, out.stderr
        return
    out = subprocess.run(wrapper, capture_output=True, text=True, check=False, timeout=120)
    assert out.returncode == 0, out.stderr
    path = next(
        line.split("::", 1)[1] for line in out.stdout.splitlines() if line.startswith("0::")
    )
    limit = None
    cg = pathlib.Path("/sys/fs/cgroup") / path.lstrip("/")
    for node in [cg, *cg.parents]:
        f = node / "memory.max"
        if f.is_file() and f.read_text().strip() != "max":
            limit = f.read_text().strip()
            break
        if node == pathlib.Path("/sys/fs/cgroup"):
            break
    assert limit is not None, f"no memory cap above {path}: {out.stderr}"
    assert limit.isdigit(), limit


@pytest.mark.parametrize(
    "argv",
    [
        ["/usr/bin/time", "-vo", "/tmp/t", "pytest", "-q"],
        ["/usr/bin/time", "-vf", "%e", "pytest", "-q"],
        ["/usr/bin/time", "-o/tmp/t", "pytest", "-q"],
        ["/usr/bin/time", "-vo/tmp/t", "pytest", "-q"],
    ],
)
def test_bundled_short_options_of_a_wrapper_still_find_the_heavy_command(argv):
    """`-vo /tmp/t` is getopt's `-v -o /tmp/t`: the value of the last bundled letter is the next word, so the command after it is judged, not the value (review finding 756be94d.1)."""
    assert lw.heavy_reason(argv[0], argv[1:]) is not None, argv


def test_a_bundled_flag_set_without_a_value_letter_skips_one_word():
    assert lw.heavy_reason("/usr/bin/time", ["-vp", "pytest", "-q"]) is not None
    assert lw.heavy_reason("/usr/bin/time", ["-vp", "echo", "hi"]) is None


# --------------------------------------------------------------------------- checks first (operator ruling 2026-12-23)

KEPT = lw.Pools(heavy="0-15", pane="16-23", only="0-3")


def _cpus(argv):
    return next(p for p in _scope_props(argv) if p.startswith("AllowedCPUs="))


def test_only_check_runs_may_use_the_threads_kept_for_them():
    for argv, kw in (
        (["vitest", "run"], {"heavy": True}),
        (["./run.sh", "x"], {"root": LEASE_ROOT}),
    ):
        out, _env, _note = _pool_plan(argv, pools=KEPT, **kw)
        assert _cpus(out) == "AllowedCPUs=4-15"
        assert "--slice=%s" % lw.HEAVY_SLICE in out
    for argv, kw in ((QUICK, {"heavy": True}), (PROOF, {})):
        out, _env, _note = _pool_plan(argv, pools=KEPT, **kw)
        assert _cpus(out) == "AllowedCPUs=0-15"
        assert "--slice=%s" % lw.GATE_SLICE in out


def test_a_land_batch_is_a_check_run_and_a_lease_never_is():
    env = {lw.CPU_WEIGHT_ENV: "1000"}
    for root, slice_name in (
        (pathlib.Path("/repo"), lw.GATE_SLICE),
        (LEASE_ROOT, lw.HEAVY_SLICE),
    ):
        argv, _env, _note = lw.plan(
            ["npm", "run", "ci"],
            root,
            env,
            _which(True),
            CPUSET,
            64 * GIB,
            heavy=True,
            bus=True,
            pools=KEPT,
        )
        assert "--slice=%s" % slice_name in argv


def test_a_callers_run_weight_is_kept():
    argv, env, _note = lw.plan(
        QUICK,
        pathlib.Path("/repo"),
        {lw.RUN_WEIGHT_ENV: "3"},
        _which(True),
        CPUSET,
        64 * GIB,
        heavy=True,
        bus=True,
        pools=KEPT,
    )
    assert argv
    assert env[lw.RUN_WEIGHT_ENV] == "3"


def _siblings(tmp_path, cores=8):
    """A fake topology of `cores` cores with two threads each: 0-1, 2-3, ..."""
    for cpu in range(cores * 2):
        directory = tmp_path / ("system/cpu/cpu%d/topology" % cpu)
        directory.mkdir(parents=True)
        first = cpu - cpu % 2
        (directory / "thread_siblings_list").write_text("%d-%d\n" % (first, first + 1))
    return tmp_path


def test_the_kept_threads_are_whole_cores_inside_the_pool(tmp_path):
    sysfs = _siblings(tmp_path)
    assert lw.gate_only_cpus({}, "0-15", sysfs) == "0-3"
    assert lw.gate_only_cpus({lw.GATE_ONLY_ENV: "0-7"}, "0-15", sysfs) == "0-7"
    assert lw.gate_only_cpus({lw.GATE_ONLY_ENV: "none"}, "0-15", sysfs) == ""
    # A default that does not fit the host is dropped, without a word.
    assert lw.gate_only_cpus({}, "0-3", sysfs) == ""
    assert lw.gate_only_cpus({}, "8-15", sysfs) == ""


@pytest.mark.parametrize("bad", ["0-4", "1-2", "0-15", "20-21", "four"])
def test_an_override_that_splits_a_core_or_leaves_nothing_is_refused(tmp_path, bad):
    with pytest.raises(ValueError, match=lw.GATE_ONLY_ENV):
        lw.gate_only_cpus({lw.GATE_ONLY_ENV: bad}, "0-15", _siblings(tmp_path))


@pytest.mark.parametrize("text", ["0-3", "4-15", "0-3,8", "5", "0,2,4-6"])
def test_a_cpu_list_reads_back_as_written(text):
    assert lw.cpu_list(lw.cpu_set(text)) == text


def _weights(tmp_path, **now):
    top = tmp_path / "rediacc.slice"
    for name, weight in now.items():
        directory = top if name == "top" else top / ("rediacc-%s.slice" % name)
        directory.mkdir(parents=True, exist_ok=True)
        (directory / "cpu.weight").write_text("%d\n" % weight)
    return tmp_path


def test_a_start_sets_only_the_slice_weights_that_are_not_set_yet(tmp_path):
    def which(_name):
        return "/usr/bin/systemctl"

    base = _weights(tmp_path, top=100, heavy=100)
    todo = lw.slice_weights({}, which, base)
    assert [(a[4], a[5]) for a in todo] == [
        ("rediacc.slice", "CPUWeight=10000"),
        (lw.GATE_SLICE, "CPUWeight=10000"),
    ]
    assert all(a[1:4] == ["--user", "set-property", "--runtime"] for a in todo)
    assert lw.slice_weights({}, which, _weights(tmp_path, top=10000, gate=10000)) == []
    assert lw.slice_weights({lw.PRIORITY_ENV: "off"}, which, _weights(tmp_path, top=100)) == []
    assert lw.slice_weights({}, lambda _name: None, base) == []


def test_a_start_puts_the_checks_before_every_sibling_on_both_levels(tmp_path, monkeypatch):
    """What `main` hands to systemctl before it starts the run. The sessions sit in app.slice at the default 100 beside rediacc.slice: a weight inside it says nothing to them."""
    ran: list[list[str]] = []

    def record(argv, **_kw):
        ran.append(list(argv))
        return subprocess.CompletedProcess(argv, 0)

    started = ["/usr/bin/systemd-run", "--slice=" + lw.GATE_SLICE, "true"]
    monkeypatch.delenv(lw.PRIORITY_ENV, raising=False)
    monkeypatch.setattr(lw, "user_cgroup_dir", lambda: tmp_path)
    monkeypatch.setattr(lw, "capped_scope", lambda: None)
    monkeypatch.setattr(lw, "core_pools", lambda _env: None)
    monkeypatch.setattr(lw, "plan", lambda _argv, _root, env, *_a, **_kw: (started, env, None))
    monkeypatch.setattr(lw.shutil, "which", lambda name: "/usr/bin/" + name)
    monkeypatch.setattr(lw.subprocess, "run", record)
    assert lw.main(["lease_weight.py", "--heavy", str(tmp_path), "true"]) == 0
    assert ran[-1] == started, "the weights are set before the run starts"
    assert all(argv[1:4] == ["--user", "set-property", "--runtime"] for argv in ran[:-1])
    weights = {argv[4]: int(argv[5].removeprefix("CPUWeight=")) for argv in ran[:-1]}
    assert weights["rediacc.slice"] >= 100 * 100
    assert weights[lw.GATE_SLICE] >= 100 * weights[lw.HEAVY_SLICE]

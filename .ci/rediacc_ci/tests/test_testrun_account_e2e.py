"""`rediacc_ci.testrun.account_e2e` against its bash twin `.ci/scripts/test/run-account-e2e.sh`, on a FIXTURE tree.

The twin resolves its root from its own location and the port from `$REDIACC_CI_ROOT`, so one fixture (a copy of the script and `common.sh`, plus a fake `private/account` with its `e2e/tests`) is handed to both. Fakes: `npx` (starts `testrun_stub_server.py` for `tsx`, records everything else), `npm`, and `stripe`. Compared: the ordered call log, stdout, stderr and exit code. The REAL account server and a real Playwright run are exercised by the live run in the porting report, not here.

INTENTIONAL DELTAS (Rule T), each a `test_delta_*` failing on the bash behaviour: unknown flags refused; secrets checked before anything starts; the backend's process tree is stopped; a missing account checkout fails under CI.
"""

from __future__ import annotations

import contextlib
import json
import os
import pathlib
import shutil
import subprocess
import typing

import pytest

from rediacc_ci import xdist_groups
from rediacc_ci.testrun import account_e2e
from rediacc_ci.tests import differential as diff
from rediacc_ci.tests import testrun_support as ts

# THE HOST'S PORT SPACE IS SLICED PER WORKER (agent/plans/PLAN-prepush-full-cpu.md PF14, 2026-10-05). free_port() used to `bind(0)` and release the port before the server bound it, so two xdist workers could draw the same one (a 1-in-4 flake under load on 2026-10-01), and this module joined the `ports` group for it. It now draws from `xdist_groups.free_port_in_range()`, this worker's disjoint slice of 20000-30000, below the kernel's ephemeral range, so no other worker and no `bind(0)` can be handed it.

STUB = pathlib.Path(__file__).with_name("testrun_stub_server.py")
SCRIPT_REL = ".ci/scripts/test/run-account-e2e.sh"
TWIN = SCRIPT_REL
MODULE = "rediacc_ci.testrun.account_e2e"
SECRETS = {
    "ACCOUNT_ED25519_PRIVATE_KEY": "edpriv",
    "ACCOUNT_ED25519_PUBLIC_KEY": "edpub",
    "ACCOUNT_SERVER_API_KEY": "k" * 40,
    "ACCOUNT_JWT_SECRET": "j" * 40,
    "ROOT_EMAIL": "root@example.invalid",
}

# `tsx` becomes the stub server (so /health answers) after leaving a child behind that outlives a wrapper-only kill; everything else is the recording fake.
NPX_BODY = ts.FAKE_TEMPLATE.replace(
    'out="FAKE_OUT_$up"',
    'if [[ " $* " == *" tsx src/entry/node.ts "* ]]; then python3 -c "import threading; threading.Event().wait()" >/dev/null 2>&1 & echo $! > "$FAKE_ORPHAN"; exec python3 "'
    + str(STUB)
    + '" "$PORT" "$STUB_LOG" "$STUB_MODE" >/dev/null 2>&1; fi\nout="FAKE_OUT_$up"',
    1,
)


def webauthn_fixture(counts: dict[str, int]) -> dict:
    tests = []
    for status, n in counts.items():
        tests += [
            {
                "title": f"t-{status}-{i}",
                "tests": [{"projectName": "chromium", "status": status}],
                "tags": ["@webauthn"],
            }
            for i in range(n)
        ]
    return {
        "suites": [
            {
                "title": "root",
                "specs": tests[:1],
                "suites": [{"title": "inner", "specs": tests[1:]}],
            }
        ]
    }


def free_port() -> int:
    return xdist_groups.free_port_in_range()


def fixture(directory: pathlib.Path, report: bool = True) -> pathlib.Path:
    root = directory / "root"
    (root / ".ci/scripts/test").mkdir(parents=True)
    (root / ".ci/scripts/lib").mkdir(parents=True)
    if (
        ts.ROOT / SCRIPT_REL
    ).is_file():  # only a re-freeze from bash runs the twin (PLAN-retire-bash-oracles B3)
        shutil.copy(ts.ROOT / SCRIPT_REL, root / SCRIPT_REL)
    (root / ".ci/config").mkdir(parents=True)
    shutil.copy(ts.ROOT / ".ci/config/well-known.env", root / ".ci/config/well-known.env")
    # common.sh sources the generated projection (de630e818); without it the twin died on its first line.
    shutil.copy(
        ts.ROOT / ".ci/config/well-known.generated.sh",
        root / ".ci/config/well-known.generated.sh",
    )
    (root / ".git").write_text("gitdir: x\n")
    (root / "package.json").write_text("{}")
    account = root / "private" / "account"
    for sub in ("", "web", "e2e"):
        (account / sub / "node_modules").mkdir(parents=True)
    (account / "package.json").write_text("{}")
    for name, body in {
        "01-auth/a.spec.ts": "x",
        "20-webauthn/w.spec.ts": "@webauthn",
    }.items():
        target = account / "e2e" / "tests" / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(body)
    if report:
        results = account / "e2e" / "reports" / "e2e" / "results.json"
        results.parent.mkdir(parents=True)
        results.write_text(json.dumps(webauthn_fixture({"expected": 21})))
    return root


class Case(typing.NamedTuple):
    out: ts.Outcome
    root: pathlib.Path
    orphan: int | None
    # The retired twin's answer to "is its backend's child still running": frozen, since the twin no longer runs.
    orphan_up: bool | None = None


def drive(
    tmp_path: pathlib.Path,
    name: str,
    args: list[str],
    env: dict[str, str] | None = None,
    root: pathlib.Path | None = None,
    tools: tuple[str, ...] = ("npx", "npm"),
    report: bool = True,
) -> Case:
    directory = tmp_path / name
    directory.mkdir()
    root = root or fixture(directory, report)
    full = {
        "ACCOUNT_API_PORT": str(free_port()),
        "E2E_PORT": "5999",
        "STUB_LOG": str(directory / "stub.jsonl"),
        "FAKE_ORPHAN": str(directory / "orphan.pid"),
        "CI": "",
        "GITHUB_ACTIONS": "",
        "GITLAB_CI": "",
        **SECRETS,
        **(env or {}),
    }
    if name.startswith("bash"):
        return bash_drive(tmp_path, directory, root, args, full, tools)
    runner = ts.py_cmd(MODULE, *args)
    full = ts.py_env({**full, "REDIACC_CI_ROOT": str(root)})
    outcome = ts.run_side(
        runner, directory, tools, full, cwd=directory, bodies={"npx": NPX_BODY}, timeout=90
    )
    orphan_file = directory / "orphan.pid"
    return Case(outcome, root, int(orphan_file.read_text()) if orphan_file.exists() else None)


def bash_drive(
    tmp_path: pathlib.Path,
    directory: pathlib.Path,
    root: pathlib.Path,
    args: list[str],
    full: dict[str, str],
    tools: tuple[str, ...],
) -> Case:
    """The retired twin's run, from `goldens/twins/test.run-account-e2e.jsonl` (PLAN-retire-bash-oracles B3).

    The backend's port is random per run, so records carry `<PORT>` and a replay puts this run's port back. What the twin left behind (its backend's child, the account database) is a record of its own.
    """
    port = full["ACCOUNT_API_PORT"]
    cell: dict[str, ts.Outcome] = {}

    def sub(text: str) -> str:
        return text.replace(port, "<PORT>")

    def go() -> tuple[int, str, str]:
        out = ts.run_side(
            ts.bash_cmd(str(root / SCRIPT_REL), *args),
            directory,
            tools,
            full,
            cwd=directory,
            bodies={"npx": NPX_BODY},
            timeout=90,
        )
        cell["o"] = out
        return out.code, sub(out.out), sub(out.err)

    def orphan() -> str:
        pid_file = directory / "orphan.pid"
        if not pid_file.exists():
            return diff.ABSENT
        return "1" if alive(int(pid_file.read_text())) else "0"

    def db() -> str:
        return "1" if (root / "private/account/e2e-account.db").exists() else "0"

    keyed = {k: ("<PORT>" if k == "ACCOUNT_API_PORT" else v) for k, v in full.items()}
    rc, out, err, got = diff.twin_run(
        TWIN,
        ["args=%r" % (args,), "env=%r" % (sorted(keyed.items()),), "tools=%r" % (tools,)],
        go,
        extras={
            "calls": lambda: sub(json.dumps(cell["o"].calls)),
            "orphan": orphan,
            "db": db,
        },
        work=(str(tmp_path),),
    )
    live = diff.regolden_mode(TWIN) is not None
    calls = cell["o"].calls if live else json.loads(got["calls"].replace("<PORT>", port))
    if got["db"] == "1" and not live:
        (root / "private/account/e2e-account.db").write_text("")
    outcome = ts.Outcome(rc, out.replace("<PORT>", port), err.replace("<PORT>", port), calls)
    orphan_file = directory / "orphan.pid"
    pid = int(orphan_file.read_text()) if live and orphan_file.exists() else None
    up = None if live else got["orphan"] == "1"
    return Case(outcome, root, pid, up)


def alive(pid: int | None) -> bool:
    if pid is None:
        return False
    try:
        os.kill(pid, 0)
    except OSError:
        return False
    return True


def orphan_alive(case: Case) -> bool:
    return alive(case.orphan) if case.orphan_up is None else case.orphan_up


def norm_calls(case: Case) -> list[tuple]:
    rows = []
    for call in case.out.calls:
        cwd = call["cwd"].replace(str(case.root), "<ROOT>")
        argv = [a for a in call["argv"] if "localhost" not in a]
        if call["tool"] == "npx" and argv[:1] == ["--no-install"]:
            argv = argv[1:]  # asserted separately: `test_default_run_matches_the_twin`
        rows.append((call["tool"], argv, cwd))
    return rows


def norm_text(text: str, case: Case) -> str:
    return text.replace(str(case.root), "<ROOT>")


def same(a: Case, b: Case) -> None:
    assert norm_calls(a)[1:] == norm_calls(b)[1:] or norm_calls(a) == norm_calls(b)
    assert (a.out.code, norm_text(a.out.out, a), norm_text(a.out.err, a)) == (
        b.out.code,
        norm_text(b.out.out, b),
        norm_text(b.out.err, b),
    )


@pytest.fixture
def reap() -> typing.Iterator[list[int | None]]:
    seen: list[int | None] = []
    yield seen
    for pid in seen:
        if pid is not None:
            with contextlib.suppress(OSError):
                os.kill(pid, 9)


def run_both(
    tmp_path: pathlib.Path,
    reaper: list[int | None],
    args: list[str],
    env: dict[str, str] | None = None,
    report: bool = True,
) -> tuple[Case, Case]:
    old = drive(tmp_path, "bash", args, env, report=report)
    new = drive(tmp_path, "py", args, env, report=report)
    reaper.extend([old.orphan, new.orphan])
    return old, new


def test_default_run_matches_the_twin(tmp_path: pathlib.Path, reap: list[int | None]) -> None:
    old, new = run_both(tmp_path, reap, [])
    assert old.out.code == 0, old.out.err
    assert norm_calls(old) == norm_calls(new)
    # npx never downloads an unpinned tool: every npx call the port makes carries --no-install.
    npx_calls = [c for c in new.out.calls if c["tool"] == "npx"]
    assert npx_calls, "the run made no npx call"
    assert all(c["argv"][:1] == ["--no-install"] for c in npx_calls), npx_calls
    assert old.out.code == new.out.code
    assert any(c[1][:2] == ["playwright", "install"] for c in norm_calls(old))
    assert any(c[1][:2] == ["playwright", "test"] for c in norm_calls(old))
    assert not (old.root / "private/account/e2e-account.db").exists()


def test_projects_grep_and_workers_reach_playwright(
    tmp_path: pathlib.Path, reap: list[int | None]
) -> None:
    old, new = run_both(
        tmp_path,
        reap,
        ["--projects", "chromium firefox", "--grep", "@auth", "--workers", "3", "--skip-setup"],
    )
    argv = next(c[1] for c in norm_calls(old) if c[1][:2] == ["playwright", "test"])
    assert argv == [
        "playwright",
        "test",
        "--project=chromium",
        "--project=firefox",
        "--workers=3",
        "--timeout=60000",
        "--grep",
        "@auth",
    ]
    assert not any(c[1][:1] == ["tsx"] for c in norm_calls(old)), "--skip-setup starts no backend"
    assert norm_calls(old) == norm_calls(new)
    assert old.out.code == new.out.code == 0


def test_shard_files_are_appended(tmp_path: pathlib.Path, reap: list[int | None]) -> None:
    manifest = tmp_path / "m.json"
    manifest.write_text(
        json.dumps({"of": 4, "legs": [{"index": 2, "ids": ["account-e2e:01-auth/a.spec.ts"]}]})
    )
    old, new = run_both(
        tmp_path, reap, ["--shard-manifest", str(manifest), "--shard", "2/4", "--skip-setup"]
    )
    argv = next(c[1] for c in norm_calls(old) if c[1][:2] == ["playwright", "test"])
    assert argv[-1] == "01-auth/a.spec.ts"
    assert old.out.code == new.out.code == 0
    assert norm_calls(old) == norm_calls(new)


def test_test_failure_is_exit_one(tmp_path: pathlib.Path, reap: list[int | None]) -> None:
    old, new = run_both(
        tmp_path, reap, ["--skip-setup"], {"FAKE_RC_NPX": "5", "FAKE_RCWHEN_NPX": "test"}
    )
    assert old.out.code == new.out.code == 1
    assert "Account Portal E2E tests failed" in old.out.err
    assert "Account Portal E2E tests failed" in new.out.err


def test_missing_report_fails_the_webauthn_floor_on_both_sides(
    tmp_path: pathlib.Path, reap: list[int | None]
) -> None:
    old, new = run_both(tmp_path, reap, ["--skip-setup"], report=False)
    assert old.out.code == new.out.code == 1
    assert "no Playwright JSON report at" in old.out.err
    assert "no Playwright JSON report at" in new.out.err
    assert "WebAuthn virtual-authenticator coverage check failed" in new.out.err


def test_shard_pair_alone_matches_the_twin(tmp_path: pathlib.Path, reap: list[int | None]) -> None:
    old, new = run_both(tmp_path, reap, ["--shard", "1/4"])
    assert old.out.code == new.out.code == 1
    assert "must both be given" in old.out.err
    assert "must both be given" in new.out.err


@pytest.mark.parametrize(
    "counts",
    [
        {"expected": 21},
        {"expected": 20},
        {"expected": 19},
        {"expected": 25, "skipped": 1},
        {"expected": 25, "unexpected": 1},
    ],
)
def test_webauthn_verdict_matches_the_embedded_node_program(
    tmp_path: pathlib.Path, counts: dict[str, int]
) -> None:
    """The twin's heredoc is extracted verbatim and run under node, then compared with the Python judgement."""

    def read_twin() -> tuple[int, str, str]:
        text = (ts.ROOT / SCRIPT_REL).read_text()
        return 0, text.split("<<'NODE'; then\n", 1)[1].split("\nNODE\n", 1)[0], ""

    # Frozen with the retired twin: its embedded node program, verbatim.
    program = diff.twin_call(
        SCRIPT_REL, ["embedded node program"], read_twin, label="node-program"
    )[1]
    report = tmp_path / "results.json"
    report.write_text(json.dumps(webauthn_fixture(counts)))
    done = subprocess.run(
        ["node", "-", str(report), "20"], input=program, capture_output=True, text=True, check=False
    )
    assert (done.returncode == 0) == account_e2e.check_webauthn(report, 20)


def leg_report(statuses: dict[str, str]) -> dict:
    """A report as Playwright writes it: one suite per spec file, named by its path below the tests folder."""
    return {
        "suites": [
            {
                "title": name,
                "file": name,
                "suites": [
                    {
                        "title": "Keys @webauthn",
                        "specs": [
                            {
                                "title": "t",
                                "tests": [{"projectName": "chromium", "status": status}],
                            }
                        ],
                    }
                ],
            }
            for name, status in statuses.items()
        ]
    }


@pytest.mark.parametrize(
    ("statuses", "passes"),
    [
        ({"a.test.ts": "expected", "b.test.ts": "expected"}, True),
        ({"a.test.ts": "expected"}, False),
        ({"a.test.ts": "expected", "c.test.ts": "expected"}, False),
        ({"a.test.ts": "expected", "b.test.ts": "skipped"}, False),
        ({"a.test.ts": "expected", "b.test.ts": "unexpected"}, False),
        ({}, False),
    ],
)
def test_each_webauthn_spec_of_a_leg_has_passed_a_test(
    tmp_path: pathlib.Path, statuses: dict[str, str], passes: bool
) -> None:
    report = tmp_path / "results.json"
    report.write_text(json.dumps(leg_report(statuses)))
    assert account_e2e.check_webauthn(report, 2, ["a.test.ts", "b.test.ts"]) == passes


def test_a_silent_webauthn_spec_is_named_though_the_number_is_reached(
    tmp_path: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    report = tmp_path / "results.json"
    report.write_text(json.dumps(leg_report({"a.test.ts": "expected", "c.test.ts": "expected"})))
    assert account_e2e.check_webauthn(report, 2)
    assert not account_e2e.check_webauthn(report, 2, ["a.test.ts", "b.test.ts"])
    assert "no @webauthn test of b.test.ts ran" in capsys.readouterr().err


def test_a_leg_counts_its_own_webauthn_specs_without_the_live_ones(tmp_path: pathlib.Path) -> None:
    for name in ("20-14-key.test.ts", "20-94-live-key.test.ts"):
        (tmp_path / name).write_text("test.describe('Keys @webauthn', () => {})")
    (tmp_path / "plain.test.ts").write_text("test('x')")
    names = [path.name for path in tmp_path.iterdir()]
    assert account_e2e.webauthn_files(names, tmp_path) == ["20-14-key.test.ts"]
    assert not account_e2e.has_webauthn_files(["20-94-live-key.test.ts", "plain.test.ts"], tmp_path)


# ---- intentional deltas ----------------------------------------------------------------------------------------------------


def test_delta_unknown_flag_is_refused(tmp_path: pathlib.Path, reap: list[int | None]) -> None:
    old, new = run_both(tmp_path, reap, ["--proejcts", "firefox", "--skip-setup"])
    assert old.out.code == 0, "bash ignored the typo and ran chromium"
    assert new.out.code == 2
    assert not new.out.calls


def test_delta_skip_setup_is_a_switch(tmp_path: pathlib.Path, reap: list[int | None]) -> None:
    old = drive(tmp_path, "bash", ["--skip-setup", "yes"])
    reap.append(old.orphan)
    assert any(c[1][:1] == ["tsx"] for c in norm_calls(old)), (
        "bash read the word as the value, so setup was NOT skipped"
    )
    new = drive(tmp_path, "py", ["--skip-setup", "yes"])
    assert new.out.code == 2, "a stray word is an unknown argument, never a silent value"


def test_delta_missing_secret_is_refused_before_anything_starts(
    tmp_path: pathlib.Path, reap: list[int | None]
) -> None:
    env = {
        "ACCOUNT_JWT_SECRET": "",
        "STRIPE_SANDBOX_SECRET_KEY": "sk_test_x",
        "FAKE_OUT_STRIPE": "Ready! signing secret is whsec_fake123",
    }
    old = drive(tmp_path, "bash", [], env, tools=("npx", "npm", "stripe"))
    new = drive(tmp_path, "py", [], env, tools=("npx", "npm", "stripe"))
    reap.extend([old.orphan, new.orphan])
    assert old.out.code == 1
    assert "ACCOUNT_JWT_SECRET" in old.out.err
    assert any(c["tool"] == "stripe" for c in old.out.calls), (
        "bash had already started stripe listen"
    )
    assert new.out.code == 1
    assert "ACCOUNT_JWT_SECRET must be set" in new.out.err
    assert not new.out.calls, "nothing was started"


def test_delta_the_backend_process_tree_is_stopped(
    tmp_path: pathlib.Path, reap: list[int | None]
) -> None:
    old, new = run_both(tmp_path, reap, ["--projects", "firefox"])
    assert old.out.code == new.out.code == 0
    assert orphan_alive(old), "bash killed the npx wrapper and left the backend's child running"
    assert not orphan_alive(new)


def test_delta_a_missing_checkout_fails_under_ci(tmp_path: pathlib.Path) -> None:
    results = []
    for name in ("bash", "py"):
        directory = tmp_path / name
        directory.mkdir()
        root = fixture(directory)
        (root / "private/account/package.json").unlink()
        results.append(drive(tmp_path, name + "2", ["--skip-setup"], {"CI": "true"}, root=root))
    old, new = results
    assert old.out.code == 0, "bash warned and passed"
    assert new.out.code == 1
    assert "submodules: true" in new.out.err
    outside_ci = drive(tmp_path, "py3", ["--skip-setup"], root=results[1].root)
    assert outside_ci.out.code == 0, "outside CI the skip is kept"


# ---- the real-provider spec (delta 6) ----------------------------------------------------------------------------------


def real_provider_report(counts: dict[str, int]) -> dict:
    """The 21 `@webauthn` tests the floor wants, plus `counts` tests tagged `@real-provider` in their describe title, the way the spec tags them."""
    report = webauthn_fixture({"expected": 21})
    specs = [
        {
            "title": f"rp-{status}-{i}",
            "tests": [{"projectName": "chromium", "status": status}],
        }
        for status, n in counts.items()
        for i in range(n)
    ]
    report["suites"].append({"title": "the real extension @config @real-provider", "specs": specs})
    return report


def real_provider_root(directory: pathlib.Path, counts: dict[str, int]) -> pathlib.Path:
    root = fixture(directory)
    e2e = root / "private" / "account" / "e2e"
    spec = e2e / "tests" / "20-config-storage" / "20-12-real-provider.spec.ts"
    spec.parent.mkdir(parents=True)
    spec.write_text("describe('x @config @real-provider')")
    (e2e / "reports" / "e2e" / "results.json").write_text(json.dumps(real_provider_report(counts)))
    return root


@pytest.mark.parametrize(
    ("counts", "verdict"),
    [
        ({"expected": 1}, True),
        ({"expected": 2}, True),
        ({}, False),
        ({"skipped": 1}, False),
        ({"expected": 1, "skipped": 1}, False),
        ({"expected": 1, "unexpected": 1}, False),
        ({"expected": 1, "flaky": 1}, False),
    ],
)
def test_real_provider_verdict(
    tmp_path: pathlib.Path, counts: dict[str, int], verdict: bool
) -> None:
    report = tmp_path / "results.json"
    report.write_text(json.dumps(real_provider_report(counts)))
    assert account_e2e.check_real_provider(report) is verdict
    assert account_e2e.check_webauthn(report, 20), "the real-provider tests are not @webauthn tests"


def test_real_provider_is_read_from_the_files(tmp_path: pathlib.Path) -> None:
    plain = fixture(tmp_path / "plain") / "private/account/e2e/tests"
    assert not account_e2e.has_real_provider([], plain), "the twin's tree holds no such spec"
    tagged = real_provider_root(tmp_path / "tagged", {"expected": 1}) / "private/account/e2e/tests"
    assert account_e2e.has_real_provider([], tagged)
    assert account_e2e.has_real_provider(["20-config-storage/20-12-real-provider.spec.ts"], tagged)
    assert not account_e2e.has_real_provider(["01-auth/a.spec.ts"], tagged), (
        "a leg without the spec owes no proof"
    )


def test_delta_a_real_provider_spec_that_ran_passes(tmp_path: pathlib.Path) -> None:
    directory = tmp_path / "tree"
    directory.mkdir()
    new = drive(
        tmp_path, "py", ["--skip-setup"], root=real_provider_root(directory, {"expected": 1})
    )
    assert new.out.code == 0, new.out.err
    assert "Real-provider tests ran" in new.out.out + new.out.err


@pytest.mark.parametrize("counts", [{}, {"skipped": 1}])
def test_delta_a_real_provider_spec_that_did_not_run_fails_the_leg(
    tmp_path: pathlib.Path, counts: dict[str, int]
) -> None:
    directory = tmp_path / "tree"
    directory.mkdir()
    new = drive(tmp_path, "py", ["--skip-setup"], root=real_provider_root(directory, counts))
    assert new.out.code == 1, "Playwright exited 0, and the leg still fails"
    assert "Real-provider coverage check failed" in new.out.out + new.out.err


def test_delta_a_grep_that_excludes_the_real_provider_spec_owes_no_proof(
    tmp_path: pathlib.Path,
) -> None:
    directory = tmp_path / "tree"
    directory.mkdir()
    new = drive(
        tmp_path, "py", ["--skip-setup", "--grep", "@auth"], root=real_provider_root(directory, {})
    )
    assert new.out.code == 0, new.out.err
    assert "Real-provider" not in new.out.out + new.out.err


# --- install_system_deps: a mirror outage must not stall the lane (run 43043942649) ---


class _Fake:
    """Records calls; `dry` is the dry-run stdout, `installed` the dpkg-known packages, `apt` the real install-deps result."""

    def __init__(self, dry: str, installed: set[str], apt: object = 0) -> None:
        self.dry, self.installed, self.apt = dry, installed, apt
        self.calls: list[list[str]] = []

    def __call__(self, argv: list[str], **_kw: typing.Any) -> subprocess.CompletedProcess[str]:
        self.calls.append(argv)
        if argv[0] == "dpkg-query":
            ok = argv[-1] in self.installed
            return subprocess.CompletedProcess(
                argv, 0 if ok else 1, "install ok installed" if ok else "", ""
            )
        if "--dry-run" in argv:
            return subprocess.CompletedProcess(
                argv, 1 if "Missing system dependencies" in self.dry else 0, self.dry, ""
            )
        if isinstance(self.apt, BaseException):
            raise self.apt
        return subprocess.CompletedProcess(argv, int(typing.cast("int", self.apt)), "", "")


DRY = "Missing system dependencies (3):\n  libnss3\n  libatk1.0-0\n  libgbm1\n"
ALL_PRESENT = "All system dependencies are installed.\n"


def test_dry_run_packages_parse() -> None:
    assert account_e2e.dry_run_packages(DRY) == ["libnss3", "libatk1.0-0", "libgbm1"]
    assert account_e2e.dry_run_packages("nothing to do\n") == []
    assert account_e2e.dry_run_packages(ALL_PRESENT) == []


@pytest.mark.parametrize("bad", ["--allow-downgrades", "-o", "libnss3 (2.0)", "LibNSS3"])
def test_dry_run_packages_refuses_a_listed_line_that_is_not_a_package_name(bad: str) -> None:
    """Reviews b7e661a3.1 and 5d45445a.1: such a line never becomes an argv token, and is not silently dropped either."""
    out = f"Missing system dependencies (2):\n  libnss3\n  {bad}\n  libgbm1\n"
    with pytest.raises(account_e2e.RefusedError, match="not a package name"):
        account_e2e.dry_run_packages(out)


def test_system_deps_present_skips_apt() -> None:
    fake = _Fake(DRY, {"libnss3", "libatk1.0-0", "libgbm1"})
    assert account_e2e.install_system_deps("chromium", ".", fake) is False
    assert not any(c[0] == "npx" and "--dry-run" not in c for c in fake.calls)


def test_system_deps_missing_runs_apt_bounded() -> None:
    # control: the skip is conditional, a missing package still reaches apt
    fake = _Fake(DRY, {"libnss3"})
    assert account_e2e.install_system_deps("chromium", ".", fake) is True
    assert any(c[0] == "npx" and "--dry-run" not in c for c in fake.calls)


def test_system_deps_timeout_fails_by_name() -> None:
    fake = _Fake(DRY, set(), apt=subprocess.TimeoutExpired("npx", 120))
    fell_back: list[int] = []
    with pytest.raises(
        account_e2e.RefusedError, match=r"install-deps chromium.*timed out after 120s"
    ):
        account_e2e.install_system_deps(
            "chromium", ".", fake, sleep=lambda _s: None, fallback=lambda: fell_back.append(1)
        )
    assert fell_back == [1]
    assert sum(1 for c in fake.calls if c[0] == "npx" and "--dry-run" not in c) == 3


def test_system_deps_apt_failure_fails_by_name() -> None:
    fake = _Fake(DRY, set(), apt=100)
    with pytest.raises(account_e2e.RefusedError, match=r"install-deps chromium.*exited 100"):
        account_e2e.install_system_deps("chromium", ".", fake, sleep=lambda _s: None)


def test_a_dry_run_that_prints_no_apt_line_is_refused_not_skipped() -> None:
    fake = _Fake("Playwright changed its output\n", set())
    with pytest.raises(
        account_e2e.RefusedError, match="printed no `Missing system dependencies` list"
    ):
        account_e2e.install_system_deps("chromium", ".", fake)
    assert not any(c[0] == "npx" and "--dry-run" not in c for c in fake.calls)


def test_a_dry_run_that_fails_is_refused_by_name() -> None:
    def failing(argv: list[str], **_kw: typing.Any) -> subprocess.CompletedProcess[str]:
        return subprocess.CompletedProcess(argv, 3, "", "boom")

    with pytest.raises(account_e2e.RefusedError, match=r"--dry-run chromium failed \(rc=3\): boom"):
        account_e2e.install_system_deps("chromium", ".", failing)


def test_a_dry_run_that_times_out_is_refused_by_name() -> None:
    def hanging(argv: list[str], **_kw: typing.Any) -> subprocess.CompletedProcess[str]:
        raise subprocess.TimeoutExpired(argv, 120)

    with pytest.raises(account_e2e.RefusedError, match=r"--dry-run chromium timed out"):
        account_e2e.install_system_deps("chromium", ".", hanging)


def test_a_dry_run_with_empty_stdout_is_refused_too() -> None:
    """e099399f.1: nothing printed is as unreadable as an unrecognised line, so the gate stops instead of skipping apt."""
    fake = _Fake("", set())
    with pytest.raises(
        account_e2e.RefusedError, match="printed no `Missing system dependencies` list"
    ):
        account_e2e.install_system_deps("chromium", ".", fake)


def test_playwright_165_all_present_dry_run_skips_apt() -> None:
    """The 1.65 shape (rc=0, no package list) is a clean skip; the 1.64-era apt-get line parse read it as unreadable."""
    fake = _Fake(ALL_PRESENT, set())
    assert account_e2e.install_system_deps("chromium", ".", fake) is False
    assert not any(c[0] == "npx" and "--dry-run" not in c for c in fake.calls)


def test_playwright_165_missing_list_with_rc1_reaches_apt() -> None:
    """Run 43360983417: rc=1 plus a `Missing system dependencies` list on stdout was refused as a failed dry run."""
    fake = _Fake(DRY, set())
    assert account_e2e.install_system_deps("chromium", ".", fake) is True


def test_a_dry_run_rc1_with_no_list_is_still_refused_and_shows_stdout() -> None:
    def failing(argv: list[str], **_kw: typing.Any) -> subprocess.CompletedProcess[str]:
        return subprocess.CompletedProcess(argv, 1, "unsupported platform\n", "")

    with pytest.raises(account_e2e.RefusedError, match=r"failed \(rc=1\): unsupported platform"):
        account_e2e.install_system_deps("chromium", ".", failing)


def test_a_dry_run_failure_with_whitespace_only_stderr_shows_stdout() -> None:
    """Review b7e661a3.2: a stderr of "\\n" is no diagnostic, so stdout is shown."""

    def failing(argv: list[str], **_kw: typing.Any) -> subprocess.CompletedProcess[str]:
        return subprocess.CompletedProcess(argv, 1, "unsupported platform\n", "\n")

    with pytest.raises(account_e2e.RefusedError, match=r"failed \(rc=1\): unsupported platform"):
        account_e2e.install_system_deps("chromium", ".", failing)


def _real_report_pair() -> tuple[str, str]:
    done = subprocess.run(
        ["node", "-e", account_e2e.ED25519_PROGRAM],
        capture_output=True,
        text=True,
        check=True,
    )
    pair = json.loads(done.stdout)
    return pair["private"], pair["public"]


def test_backend_env_opens_test_mode_and_closes_the_terms_gate(monkeypatch) -> None:
    """6325a494.1: the e2e users never accept the Terms, so the backend gets TERMS_GATE=false beside TEST_MODE=true."""
    seen: dict[str, typing.Any] = {}

    class StopHereError(Exception):
        pass

    caller_priv, caller_pub = _real_report_pair()
    real_popen = account_e2e.subprocess.Popen

    def fake_popen(*args: typing.Any, **kwargs: typing.Any) -> typing.Any:
        if args[0][0] == "node":
            return real_popen(*args, **kwargs)
        seen.update(kwargs["env"])
        raise StopHereError

    monkeypatch.setattr(account_e2e.subprocess, "Popen", fake_popen)
    monkeypatch.setenv("ACCOUNT_X25519_PRIVATE_KEY", "xpriv")
    monkeypatch.setenv("ACCOUNT_X25519_PUBLIC_KEY", "xpub")
    monkeypatch.setenv("REPORT_ED25519_PRIVATE_KEY", caller_priv)
    monkeypatch.setenv("REPORT_ED25519_PUBLIC_KEY", caller_pub)
    monkeypatch.setenv("TERMS_GATE", "true")
    monkeypatch.setenv("ADVISORY_TICK_MS", "3600000")
    monkeypatch.setenv("PARTNER_CHAT_URL", "https://chat.example")
    monkeypatch.setenv("PARTNER_CHAT_KEY", "from-the-shell")
    run = account_e2e.Run.__new__(account_e2e.Run)
    run.api_port = "3001"
    run.e2e_port = "5173"
    run.account_dir = pathlib.Path()
    with pytest.raises(StopHereError):
        run.start_backend()
    assert seen["TEST_MODE"] == "true"
    assert seen["TERMS_GATE"] == "false"
    # The advisory tick pulls the feed of the hosted production server at start, and its failure stands on the admin page the crawl reads.
    assert seen["ADVISORY_TICK_MS"] == "0"
    # A page of the partner program that the crawl visits; whatever the caller's shell holds, no question leaves the machine.
    assert seen["PARTNER_CHAT_URL"] == "https://partner-chat.invalid"
    assert seen["PARTNER_CHAT_KEY"] == "e2e-no-key"
    assert all(seen[f"PARTNER_CHAT_{name}"] for name in ("MODEL", "REGION"))
    assert (seen["REPORT_ED25519_PRIVATE_KEY"], seen["REPORT_ED25519_PUBLIC_KEY"]) == (
        caller_priv,
        caller_pub,
    )


def test_backend_env_carries_a_report_signing_pair_that_verifies(monkeypatch) -> None:
    """TEST_MODE report generation stopped at REPORT_KEY_NOT_CONFIGURED: both REPORT_ED25519_* names reach the backend as PKCS8/SPKI base64, minted per start-up, and a signature by the private half verifies under the public one."""
    monkeypatch.delenv("REPORT_ED25519_PRIVATE_KEY", raising=False)
    monkeypatch.delenv("REPORT_ED25519_PUBLIC_KEY", raising=False)
    run = account_e2e.Run.__new__(account_e2e.Run)
    priv, pub = run.report_pair()
    assert (priv, pub) != run.report_pair()
    program = (
        "const c=require('crypto');"
        "const k=c.createPrivateKey({key:Buffer.from(process.env.P,'base64'),format:'der',type:'pkcs8'});"
        "const u=c.createPublicKey({key:Buffer.from(process.env.U,'base64'),format:'der',type:'spki'});"
        "const m=Buffer.from('report');const s=c.sign(null,m,k);"
        "process.exit(c.verify(null,m,u,s)?0:1)"
    )
    done = subprocess.run(
        ["node", "-e", program],
        env={**os.environ, "P": priv, "U": pub},
        capture_output=True,
        text=True,
        check=False,
    )
    assert done.returncode == 0, done.stderr
    caller = _real_report_pair()
    monkeypatch.setenv("REPORT_ED25519_PRIVATE_KEY", caller[0])
    monkeypatch.setenv("REPORT_ED25519_PUBLIC_KEY", caller[1])
    assert run.report_pair() == caller


def test_a_mismatched_caller_report_pair_is_refused(monkeypatch) -> None:
    """d7ff84ce.2: a REPORT_ED25519_* pair whose halves are from different keys is refused, as the ACCOUNT_ED25519 pair is."""
    first, second = _real_report_pair(), _real_report_pair()
    monkeypatch.setenv("REPORT_ED25519_PRIVATE_KEY", first[0])
    monkeypatch.setenv("REPORT_ED25519_PUBLIC_KEY", second[1])
    run = account_e2e.Run.__new__(account_e2e.Run)
    with pytest.raises(account_e2e.RefusedError, match="not one pair"):
        run.report_pair()
    monkeypatch.setenv("REPORT_ED25519_PRIVATE_KEY", "not-a-key")
    with pytest.raises(account_e2e.RefusedError, match="could not derive"):
        run.report_pair()

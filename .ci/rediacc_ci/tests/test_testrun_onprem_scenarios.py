"""Tests for the on-premise scenario runner and its `smoke` and `daemon` suites, against a fake runtime: no stack, no CLI, no network."""

from __future__ import annotations

import json
import os
import sqlite3
import subprocess
from typing import TYPE_CHECKING

import pytest

from rediacc_ci.testrun import onprem_lane, onprem_stack, onprem_suites
from rediacc_ci.testrun import onprem_scenarios as mod
from rediacc_ci.testrun.onprem_suites import Result, failed, passed

if TYPE_CHECKING:
    import pathlib

TOKEN = "tok-secret-value"
OTHER = "tok-other-value"
DAEMON = "http://127.0.0.1:8480"
ACCOUNT_HEALTH = "http://127.0.0.1:4910/health"
TLS_URL = "https://127.0.0.1:8492/v1/server-info"
PLAIN_URL = "http://127.0.0.1:8492/v1/server-info"


def done(argv: list[str], rc: int = 0, out: str = "", err: str = "") -> subprocess.CompletedProcess:
    return subprocess.CompletedProcess(argv, rc, out, err)


class FakeRuntime(onprem_stack.Runtime):
    """Scripted CLI answers and HTTP answers; records every call."""

    def __init__(self) -> None:
        super().__init__()
        self.calls: list[tuple[list[str], dict[str, str] | None]] = []
        self.http: dict[str, tuple[int, str]] = {}
        self.listening: set[int] = set()
        self.rdc_rc: dict[str, int] = {}
        self.stdout: dict[str, str] = {}
        self.spawned: list[list[str]] = []
        self.killed: list[int] = []
        self.exit_codes: list[int | None] = []
        self.other_token_refused = False
        self.proxied_remove = "That needs a passkey for exactly this command."
        self.lsof = "node 1 u 3u IPv4 TCP 127.0.0.1:8480 (LISTEN)"

    def run(self, argv, env=None, cwd=None, timeout=600) -> subprocess.CompletedProcess:
        del cwd, timeout  # the fake takes the real signature and ignores both
        self.calls.append((argv, env))
        if argv[0] == "lsof":
            return done(argv, 0 if self.lsof else 1, self.lsof)
        if self.other_token_refused and env and env.get("REDIACC_TOKEN") == OTHER:
            return done(argv, 1, "", "forbidden")
        joined = " ".join(argv)
        if "--proxy" in argv and "machine remove" in joined and self.proxied_remove:
            error = {"code": "PASSKEY_REQUIRED", "message": self.proxied_remove}
            return done(argv, 1, json.dumps({"success": False, "errors": [error]}), "Starting CLI")
        for key, rc in self.rdc_rc.items():
            if key in joined:
                return done(argv, rc, self.stdout.get(key, ""), "failure text" if rc else "")
        for key, out in self.stdout.items():
            if key in joined:
                return done(argv, 0, out)
        return done(argv)

    def http_get(self, url: str, *_unused) -> tuple[int, str]:
        return self.http.get(url, (0, ""))

    def port_answers(self, port: int) -> bool:
        return port in self.listening

    def spawn_group(self, argv, *_unused) -> int:
        self.spawned.append(argv)
        return 4242

    def exited(self, _pgid: int) -> int | None:
        return self.exit_codes.pop(0) if self.exit_codes else None

    def kill_group(self, pgid: int) -> None:
        self.killed.append(pgid)

    def sleep(self, _seconds: float) -> None:
        return


@pytest.fixture
def stack_env(tmp_path: pathlib.Path) -> pathlib.Path:
    for name, value in (("executor", TOKEN), ("caller", TOKEN), ("other", OTHER)):
        (tmp_path / ("%s.token" % name)).write_text(value + "\n", encoding="utf-8")
    values = {
        "ONPREM_ACCOUNT_URL": "http://127.0.0.1:4910",
        "ONPREM_DAEMON_URL": DAEMON,
        "ONPREM_DAEMON_PORT": "8480",
        "ONPREM_DAEMON_HOME": str(tmp_path),
        "ONPREM_CONFIG_NAME": "onprem-stack",
        "ONPREM_MACHINE_NAME": "onprem-1",
        "ONPREM_MACHINE_IP": "192.168.111.11",
        "ONPREM_MACHINE_USER": "tester",
        "ONPREM_MACHINE_PORT": "22",
        "ONPREM_MACHINE_KEY": str(tmp_path / "machine.key"),
        "ONPREM_EXECUTOR_TOKEN_FILE": str(tmp_path / "executor.token"),
        "ONPREM_CALLER_TOKEN_FILE": str(tmp_path / "caller.token"),
        "ONPREM_OTHER_TOKEN_FILE": str(tmp_path / "other.token"),
    }
    path = tmp_path / "stack.env"
    path.write_text("".join("%s=%s\n" % kv for kv in values.items()), encoding="utf-8")
    return path


@pytest.fixture
def rt() -> FakeRuntime:
    runtime = FakeRuntime()
    runtime.http[ACCOUNT_HEALTH] = (200, "ok")
    runtime.http[DAEMON + "/v1/server-info"] = (200, '{"mode":"daemon"}')
    return runtime


@pytest.fixture
def lines() -> list[dict]:
    return []


def _main(rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict], *argv: str) -> int:
    return mod.main(
        [*argv, "--env", str(stack_env)], runtime=rt, root=stack_env.parent, emit=lines.append
    )


@pytest.fixture
def scratch(monkeypatch: pytest.MonkeyPatch) -> dict:
    """An empty registry the test fills, so the shipped suites do not run.

    The shipped suites register into `SUITES` when their module is FIRST imported, and `load_all` imports them. So they are loaded into the real registry before the swap: a scratch case that was the first on its worker to reach `main` imported smoke and daemon into this throwaway dict, and every later case on that worker read "unknown suite daemon; registered: orphan, writeback".
    """
    onprem_suites.load_all()
    registry: dict = {}
    monkeypatch.setattr(onprem_suites, "SUITES", registry)
    return registry


def _verdict(lines: list[dict], name: str) -> dict:
    return next(line for line in lines if line["scenario"] == name)


# ── registration and verdict lines ──────────────────────────────────────────


def test_the_shipped_suites_register_their_scenarios() -> None:
    registry = onprem_suites.load_all()
    assert {"smoke", "daemon"} <= set(registry)
    assert {"account_health", "config_current", "repo_list", "machine_listed"} <= set(
        registry["smoke"]
    )
    assert "server_info_is_daemon" in registry["daemon"]
    assert registry["smoke"]["repo_list"].targets == ("onprem", "bench")
    assert registry["daemon"]["repo_list_through_daemon"].targets == ("onprem",)


@pytest.mark.usefixtures("scratch")
def test_a_duplicate_scenario_or_unknown_target_raises() -> None:
    def one(_ctx: object) -> Result:
        return passed()

    onprem_suites.scenario("t", "one")(one)
    with pytest.raises(ValueError, match="registered twice"):
        onprem_suites.scenario("t", "one")(one)
    with pytest.raises(ValueError, match="targets"):
        onprem_suites.scenario("t", "two", targets=("moon",))
    with pytest.raises(ValueError, match="targets"):
        onprem_suites.scenario("t", "three", targets=())


@pytest.mark.usefixtures("scratch")
def test_each_scenario_is_one_json_verdict_line(
    rt: FakeRuntime, stack_env: pathlib.Path, capsys: pytest.CaptureFixture
) -> None:
    onprem_suites.scenario("t", "good")(lambda _ctx: passed("fine", 200))
    onprem_suites.scenario("t", "bad")(lambda _ctx: failed("nope", 7))
    assert (
        mod.main(["--suite", "t", "--env", str(stack_env)], runtime=rt, root=stack_env.parent) == 1
    )
    out = capsys.readouterr().out.splitlines()
    base = {"suite": "t", "target": "onprem"}
    assert [json.loads(line) for line in out] == [
        {**base, "scenario": "good", "ok": True, "code": 200, "detail": "fine"},
        {**base, "scenario": "bad", "ok": False, "code": 7, "detail": "nope"},
    ]


@pytest.mark.usefixtures("scratch")
def test_all_passing_is_exit_0(rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict]) -> None:
    onprem_suites.scenario("t", "good")(lambda _ctx: passed())
    assert _main(rt, stack_env, lines, "--suite", "t") == 0
    assert lines[0]["ok"] is True


@pytest.mark.usefixtures("scratch")
def test_a_raising_scenario_is_a_failed_verdict_and_the_rest_still_run(
    rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict]
) -> None:
    def boom(ctx: mod.Context) -> Result:
        ctx.value("ONPREM_NO_SUCH_KEY")
        return passed()

    onprem_suites.scenario("t", "boom")(boom)
    onprem_suites.scenario("t", "after")(lambda _ctx: passed())
    assert _main(rt, stack_env, lines, "--suite", "t") == 1
    assert lines[0]["ok"] is False
    assert "KeyError" in lines[0]["detail"]
    assert lines[1]["scenario"] == "after"
    assert lines[1]["ok"] is True


@pytest.mark.usefixtures("scratch")
@pytest.mark.usefixtures("scratch")
@pytest.mark.parametrize(
    "error", [sqlite3.OperationalError("attempt to write"), TypeError("tok-value-1"), KeyError("k")]
)
def test_no_exception_of_a_scenario_ends_the_run(
    rt: FakeRuntime,
    stack_env: pathlib.Path,
    lines: list[dict],
    capsys: pytest.CaptureFixture[str],
    error: Exception,
) -> None:
    def raises(ctx: mod.Context) -> Result:
        ctx.remember("tok-value-1")
        raise error

    onprem_suites.scenario("s", "raises")(raises)
    onprem_suites.scenario("s", "after")(lambda _ctx: passed())
    assert _main(rt, stack_env, lines, "--suite", "s") == 1
    assert [line["ok"] for line in lines] == [False, True]
    assert type(error).__name__ in lines[0]["detail"]
    trace = capsys.readouterr().err
    assert "in raises" in trace
    assert "tok-value-1" not in trace + lines[0]["detail"]


@pytest.mark.usefixtures("scratch")
def test_an_interrupt_ends_the_run(
    rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict]
) -> None:
    def interrupted(_ctx: mod.Context) -> Result:
        raise KeyboardInterrupt

    onprem_suites.scenario("s", "interrupted")(interrupted)
    with pytest.raises(KeyboardInterrupt):
        _main(rt, stack_env, lines, "--suite", "s")


def test_a_long_detail_keeps_its_start_and_its_end() -> None:
    assert mod.shorten("x" * mod.DETAIL_LIMIT) == "x" * mod.DETAIL_LIMIT
    cut = mod.shorten("repo create exited 1: " + "x" * mod.DETAIL_LIMIT + " no datastore")
    assert len(cut) == mod.DETAIL_LIMIT
    assert cut.startswith("repo create exited 1: ")
    assert cut.endswith(" no datastore")


@pytest.mark.usefixtures("scratch")
def test_a_verdict_carries_the_end_of_a_long_reason(
    rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict]
) -> None:
    onprem_suites.scenario("s", "long")(lambda _ctx: failed("x" * 2000 + " no datastore"))
    _main(rt, stack_env, lines, "--suite", "s")
    assert lines[0]["detail"].endswith(" no datastore")


@pytest.mark.parametrize(
    ("out", "err", "expected"),
    [
        ('{"errors":[{"code":"A","message":"m"}]}', "Starting CLI", "A: m"),
        ('{"errors":[]}', "progress", 'progress | {"errors":[]}'),
        ("plain", "", "plain"),
        ("", "x" * 500 + "end", "x" * 197 + "end"),
        ("", "", "it printed nothing"),
    ],
)
def test_said_names_the_error_before_the_progress(out: str, err: str, expected: str) -> None:
    assert onprem_suites.said(done(["rdc"], 1, out, err)) == expected


@pytest.mark.usefixtures("scratch")
@pytest.mark.parametrize(("machines", "ran"), [("container", False), ("vm", True)])
def test_a_scenario_that_makes_an_app_fails_by_name_on_the_container_machine(
    rt: FakeRuntime,
    stack_env: pathlib.Path,
    lines: list[dict],
    machines: str,
    ran: bool,
) -> None:
    calls: list[str] = []

    def makes_an_app(ctx: mod.Context) -> Result:
        calls.append(ctx.target)
        return passed()

    onprem_suites.scenario("s", "makes", needs_engine=True)(makes_an_app)
    _set_machines(stack_env, machines)
    assert _main(rt, stack_env, lines, "--suite", "s") == (0 if ran else 1)
    assert calls == (["onprem"] if ran else [])
    assert ran or lines[0]["detail"] == mod.NEEDS_ENGINE


@pytest.mark.usefixtures("scratch")
def test_a_scenario_named_as_not_run_here_is_no_failure_and_no_pass(
    rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict], capsys: pytest.CaptureFixture[str]
) -> None:
    onprem_suites.scenario("s", "makes", needs_engine=True)(lambda _ctx: passed())
    onprem_suites.scenario("s", "looks")(lambda _ctx: passed())
    _set_machines(stack_env, "container")
    named = "--not-here=s/makes"
    assert _main(rt, stack_env, lines, "--suite", "s", named) == 0
    assert {line["scenario"]: line["ok"] for line in lines} == {"makes": None, "looks": True}
    assert "1 scenarios did not run here: s/makes" in capsys.readouterr().err
    # Controls: without its name it is red, a red one beside it stays red, and a run in which nothing ran is red.
    assert _main(rt, stack_env, lines, "--suite", "s") == 1
    onprem_suites.scenario("s", "breaks")(lambda _ctx: failed("no"))
    assert _main(rt, stack_env, lines, "--suite", "s", named) == 1
    onprem_suites.scenario("t", "makes", needs_engine=True)(lambda _ctx: passed())
    assert _main(rt, stack_env, lines, "--suite", "t", "--not-here=t/makes") == 1
    # On a machine with an engine the list changes nothing.
    _set_machines(stack_env, "vm")
    lines.clear()
    assert _main(rt, stack_env, lines, "--suite", "t", "--not-here=t/makes") == 0
    assert lines[0]["ok"] is True


@pytest.mark.usefixtures("scratch")
@pytest.mark.parametrize("name", ["s/gone", "s/looks"])
def test_a_name_that_needs_no_engine_is_refused_in_the_list(
    rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict], name: str
) -> None:
    onprem_suites.scenario("s", "looks")(lambda _ctx: passed())
    assert _main(rt, stack_env, lines, "--suite", "s", "--not-here=" + name) == 2
    assert lines == []


def test_every_scenario_that_makes_an_app_says_so() -> None:
    """On the container machine `repo create` fails for want of renet, which a scenario that looks for a refusal must not take for one."""
    suites = onprem_suites.load_all()
    marked = {"%s/%s" % (n, s.name) for n in suites for s in suites[n].values() if s.needs_engine}
    assert marked == set(onprem_lane.NOT_HERE)
    assert marked == {
        "local-mcp/fork_write_admitted",
        "local-mcp/grand_write_refused_without_opt_in",
        "local-mcp/grand_write_admitted_with_opt_in",
        *("orphan/" + name for name in suites["orphan"]),
        *("writeback/" + name for name in suites["writeback"]),
    }


def test_token_values_never_reach_a_verdict(
    rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict]
) -> None:
    onprem_suites.scenario("t", "leak")(
        lambda ctx: failed("the server said %s" % ctx.token("executor"))
    )
    assert _main(rt, stack_env, lines, "--suite", "t") == 1
    assert TOKEN not in json.dumps(lines)
    assert "***" in lines[0]["detail"]


@pytest.mark.usefixtures("scratch")
def test_usage_errors_exit_2(rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict]) -> None:
    onprem_suites.scenario("t", "good")(lambda _ctx: passed())
    assert _main(rt, stack_env, lines) == 2
    assert _main(rt, stack_env, lines, "--suite", "nope") == 2
    missing = str(stack_env.parent / "missing.env")
    assert mod.main(["--suite", "t", "--env", missing], runtime=rt) == 2


def test_a_suite_with_nothing_for_the_target_is_a_usage_error(
    rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict], scratch: dict
) -> None:
    scratch["empty"] = {}
    assert _main(rt, stack_env, lines, "--suite", "empty") == 2


def test_list_prints_every_scenario(
    rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict]
) -> None:
    assert _main(rt, stack_env, lines, "--list") == 0
    names = {(line["suite"], line["scenario"]) for line in lines}
    assert ("smoke", "account_health") in names
    assert ("daemon", "other_org_token_refused") in names


# ── --compare ───────────────────────────────────────────────────────────────


def _both(onprem_result: Result, bench_result: Result) -> None:
    onprem_suites.scenario("t", "shared", targets=("onprem", "bench"))(
        lambda ctx: onprem_result if ctx.target == "onprem" else bench_result
    )


@pytest.mark.usefixtures("scratch")
def test_compare_passes_when_the_verdicts_and_codes_match(
    rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict]
) -> None:
    _both(passed("a", 0), passed("different words", 0))
    assert _main(rt, stack_env, lines, "--suite", "t", "--compare", "bench") == 0
    assert lines[0]["match"] is True


@pytest.mark.usefixtures("scratch")
def test_compare_fails_on_a_planted_code_mismatch(
    rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict]
) -> None:
    _both(passed("ok", 0), passed("ok", 3))
    assert _main(rt, stack_env, lines, "--suite", "t", "--compare", "bench") == 1
    assert lines[0]["match"] is False
    assert lines[0]["bench"]["code"] == 3


@pytest.mark.usefixtures("scratch")
def test_compare_fails_on_a_planted_verdict_mismatch(
    rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict]
) -> None:
    _both(passed("ok", 0), failed("bench broke", 0))
    assert _main(rt, stack_env, lines, "--suite", "t", "--compare", "bench") == 1


@pytest.mark.usefixtures("scratch")
def test_compare_lists_an_onprem_only_scenario_as_skipped(
    rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict]
) -> None:
    _both(passed(), passed())
    onprem_suites.scenario("t", "local")(lambda _ctx: failed("would fail"))
    assert _main(rt, stack_env, lines, "--suite", "t", "--compare", "bench") == 0
    assert {"compare": "t/local", "skipped": "onprem only"} in lines


@pytest.mark.usefixtures("scratch")
def test_an_empty_comparison_is_a_failure(
    rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict]
) -> None:
    onprem_suites.scenario("t", "local")(lambda _ctx: passed())
    assert _main(rt, stack_env, lines, "--suite", "t", "--compare", "bench") == 1


@pytest.mark.usefixtures("scratch")
def test_compare_runs_bench_against_the_bench_config(
    rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict]
) -> None:
    onprem_suites.scenario("t", "cfg", targets=("onprem", "bench"))(
        lambda ctx: passed(code=ctx.rdc("repo", "list").returncode)
    )
    assert _main(rt, stack_env, lines, "--suite", "t", "--compare", "bench") == 0
    configs = [argv[argv.index("--config") + 1] for argv, _ in rt.calls]
    assert configs == ["onprem-stack", "eu-bench"]
    onprem_env, bench_env = rt.calls[0][1], rt.calls[1][1]
    assert onprem_env is not None
    assert bench_env is not None
    assert onprem_env["REDIACC_ACCOUNT_SERVER"] == "http://127.0.0.1:4910"
    assert bench_env.get("REDIACC_ACCOUNT_SERVER") != "http://127.0.0.1:4910"


# ── the smoke suite ─────────────────────────────────────────────────────────


def test_smoke_passes_on_a_healthy_stack(
    rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict]
) -> None:
    rt.stdout["config current"] = "Active config: onprem-stack"
    rt.stdout["machine list"] = '[{"name":"onprem-1"}]'
    assert _main(rt, stack_env, lines, "--suite", "smoke") == 0
    assert [line["scenario"] for line in lines] == [
        "account_health",
        "config_current",
        "repo_list",
        "machine_listed",
    ]


def test_smoke_fails_each_way(rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict]) -> None:
    rt.http[ACCOUNT_HEALTH] = (503, "")
    rt.stdout["config current"] = "Active config: somewhere-else"
    rt.rdc_rc["repo list"] = 1
    rt.stdout["machine list"] = "[]"
    assert _main(rt, stack_env, lines, "--suite", "smoke") == 1
    assert [line["ok"] for line in lines] == [False, False, False, False]
    assert lines[0]["code"] == 503
    assert lines[2]["code"] == 1


# ── the daemon suite ────────────────────────────────────────────────────────


def test_daemon_suite_passes_on_a_healthy_daemon(
    rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict]
) -> None:
    rt.stdout["machine list"] = '[{"name":"scenario-extra"}]'
    rt.other_token_refused = True
    # The non-loopback refusal exits non-zero; the TLS probe stays up and answers HTTPS only.
    rt.exit_codes = [2]
    rt.http[TLS_URL] = (200, '{"mode":"daemon"}')
    (stack_env.parent / "probe.log").write_text("Error: pass --tls-cert and --tls-key\n")
    assert _main(rt, stack_env, lines, "--suite", "daemon") == 0, lines
    assert len(lines) == 7


@pytest.mark.parametrize("answer", ["", "connection refused"])
def test_a_machine_remove_the_daemon_does_not_refuse_for_the_passkey_fails(
    rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict], answer: str
) -> None:
    rt.stdout["machine list"] = '[{"name":"scenario-extra"}]'
    rt.proxied_remove = answer
    _main(rt, stack_env, lines, "--suite", "daemon")
    assert _verdict(lines, "config_write_through_daemon")["ok"] is False
    # The machine goes from the config all the same.
    removes = [argv for argv, _ in rt.calls if "remove" in argv and "--proxy" not in argv]
    assert len(removes) == 1


def test_the_daemon_suite_names_the_machine_of_every_repo_list(
    rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict]
) -> None:
    """`rdc repo list` without `-m` is a usage error, which failed the suite on a healthy daemon (2026-12-23)."""
    _main(rt, stack_env, lines, "--suite", "daemon")
    calls = [
        argv
        for argv, _ in rt.calls
        if argv[-4:-2] == ["repo", "list"] or argv[-2:] == ["repo", "list"]
    ]
    assert len(calls) == 3
    assert all(argv[-2:] == ["-m", "onprem-1"] for argv in calls)


def test_a_cli_call_on_the_stack_keeps_its_ssh_aliases_in_the_run_directory(
    rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict], tmp_path: pathlib.Path
) -> None:
    """`machine add` writes an alias under $HOME/.ssh, which was the operator's own file until 2026-12-23. The bench half keeps the ambient home, since its config lives there."""
    _main(rt, stack_env, lines, "--suite", "daemon")
    homes = {env["HOME"] for argv, env in rt.calls if env and argv[0].endswith("rdc.sh")}
    assert homes == {str(tmp_path.parent / "cli-home")}
    bench = mod.Context("bench", {}, tmp_path)
    assert bench.cli_env().get("HOME") == os.environ.get("HOME")


def test_the_other_orgs_token_being_served_fails_the_refusal_scenario(
    rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict]
) -> None:
    assert _main(rt, stack_env, lines, "--suite", "daemon") == 1
    verdict = _verdict(lines, "other_org_token_refused")
    assert verdict["ok"] is False
    assert "another org was served" in verdict["detail"]


def test_the_refusal_scenario_needs_its_control_to_pass(
    rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict]
) -> None:
    rt.rdc_rc["repo list"] = 1
    _main(rt, stack_env, lines, "--suite", "daemon")
    verdict = _verdict(lines, "other_org_token_refused")
    assert verdict["ok"] is False
    assert "control" in verdict["detail"]


@pytest.mark.parametrize(
    ("machines", "answer", "listed", "refused"),
    [
        ("container", "renet is not installed on onprem-1, and this", True, True),
        ("vm", "renet is not installed on onprem-1, and this", False, False),
        ("container", "the session ended", False, False),
    ],
)
def test_the_daemon_may_find_no_renet_on_the_container_machine_only(
    rt: FakeRuntime,
    stack_env: pathlib.Path,
    lines: list[dict],
    machines: str,
    answer: str,
    listed: bool,
    refused: bool,
) -> None:
    _set_machines(stack_env, machines)
    rt.rdc_rc["repo list"] = 12
    rt.stdout["repo list"] = json.dumps({"errors": [{"code": "X", "message": answer}]})
    rt.other_token_refused = True
    _main(rt, stack_env, lines, "--suite", "daemon")
    assert _verdict(lines, "repo_list_through_daemon")["ok"] is listed
    assert _verdict(lines, "other_org_token_refused")["ok"] is refused


def test_another_orgs_token_that_reaches_the_container_machine_was_served(
    rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict]
) -> None:
    _set_machines(stack_env, "container")
    rt.rdc_rc["repo list"] = 12
    rt.stdout["repo list"] = "renet is not installed on onprem-1"
    _main(rt, stack_env, lines, "--suite", "daemon")
    assert "another org was served" in _verdict(lines, "other_org_token_refused")["detail"]


def test_a_wildcard_listener_fails_the_loopback_default(
    rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict]
) -> None:
    rt.lsof = "node 1 u 3u IPv4 TCP *:8480 (LISTEN)"
    _main(rt, stack_env, lines, "--suite", "daemon")
    assert _verdict(lines, "default_bind_is_loopback")["ok"] is False


def test_a_plain_http_daemon_on_a_wildcard_host_fails_and_is_stopped(
    rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict]
) -> None:
    rt.exit_codes = []  # the probe never exits: it kept serving
    _main(rt, stack_env, lines, "--suite", "daemon")
    assert _verdict(lines, "non_loopback_host_without_tls_refused")["ok"] is False
    assert 4242 in rt.killed
    assert "--host" in rt.spawned[0]
    assert "--tls-cert" not in rt.spawned[0]


def test_a_probe_port_already_answering_fails_the_probe(
    rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict]
) -> None:
    rt.listening = {8491, 8492}
    _main(rt, stack_env, lines, "--suite", "daemon")
    names = ("non_loopback_host_without_tls_refused", "non_loopback_host_with_tls_serves_https")
    assert [line["ok"] for line in lines if line["scenario"] in names] == [False, False]
    assert rt.spawned == []


def test_a_tls_daemon_that_also_answers_plain_http_fails(
    rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict]
) -> None:
    rt.http[TLS_URL] = (200, '{"mode":"daemon"}')
    rt.http[PLAIN_URL] = (200, "{}")
    _main(rt, stack_env, lines, "--suite", "daemon")
    verdict = _verdict(lines, "non_loopback_host_with_tls_serves_https")
    assert verdict["ok"] is False
    assert "plain HTTP" in verdict["detail"]
    assert 4242 in rt.killed


def test_a_tls_daemon_that_exits_fails(
    rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict]
) -> None:
    rt.exit_codes = [2, 1]
    _main(rt, stack_env, lines, "--suite", "daemon")
    verdict = _verdict(lines, "non_loopback_host_with_tls_serves_https")
    assert verdict["ok"] is False
    assert "exited 1" in verdict["detail"]


def test_a_refusal_for_another_reason_does_not_pass_the_tls_refusal(
    rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict]
) -> None:
    """Review d9974c2f.2: a crash that never mentions the TLS pair is not the Design 9 refusal."""
    rt.exit_codes = [2]
    (stack_env.parent / "probe.log").write_text("TypeError: cannot read properties\n")
    _main(rt, stack_env, lines, "--suite", "daemon")
    verdict = _verdict(lines, "non_loopback_host_without_tls_refused")
    assert verdict["ok"] is False
    assert "not with the TLS refusal" in verdict["detail"]


def test_a_timed_out_other_org_call_is_not_a_refusal(
    rt: FakeRuntime,
    stack_env: pathlib.Path,
    lines: list[dict],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Review d9974c2f.1: exit 124 (the helper's timeout) must not read as the other org's token being refused."""
    real = rt.run

    def run(argv, env=None, cwd=None, timeout=600):
        if env and env.get("REDIACC_TOKEN") == OTHER:
            return done(argv, 124, "", "timed out")
        return real(argv, env=env, cwd=cwd, timeout=timeout)

    monkeypatch.setattr(rt, "run", run)
    _main(rt, stack_env, lines, "--suite", "daemon")
    verdict = _verdict(lines, "other_org_token_refused")
    assert verdict["ok"] is False
    assert "timed out" in verdict["detail"]


def test_an_https_body_that_only_mentions_daemon_fails(
    rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict]
) -> None:
    """Review d9974c2f.3: the TLS scenario needs mode daemon, not the word."""
    rt.exit_codes = [2]
    rt.http[TLS_URL] = (200, '{"note":"not a daemon"}')
    _main(rt, stack_env, lines, "--suite", "daemon")
    verdict = _verdict(lines, "non_loopback_host_with_tls_serves_https")
    assert verdict["ok"] is False
    assert "does not name the daemon" in verdict["detail"]


# ── smoke: repo list against a container machine ────────────────────────────

NO_RENET = "renet is not installed on onprem-1; run 'rdc machine setup onprem-1'"


def _set_machines(stack_env: pathlib.Path, machines: str) -> None:
    with stack_env.open("a", encoding="utf-8") as handle:
        handle.write("ONPREM_MACHINES=%s\n" % machines)


def _repo_list_verdict(
    rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict], machines: str
) -> dict:
    _set_machines(stack_env, machines)
    rt.rdc_rc["repo list"] = 1
    rt.stdout["repo list"] = NO_RENET
    rt.stdout["config current"] = "Active config: onprem-stack"
    rt.stdout["machine list"] = '[{"name":"onprem-1"}]'
    _main(rt, stack_env, lines, "--suite", "smoke")
    return next(line for line in lines if line["scenario"] == "repo_list")


def test_smoke_repo_list_names_the_machine_and_accepts_the_unprovisioned_container(
    rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict]
) -> None:
    verdict = _repo_list_verdict(rt, stack_env, lines, "container")
    assert verdict["ok"] is True
    repo_calls = [argv for argv, _ in rt.calls if "repo" in argv]
    assert repo_calls
    assert all(argv[-2:] == ["-m", "onprem-1"] for argv in repo_calls)


def test_smoke_repo_list_control_a_vm_machine_must_list(
    rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict]
) -> None:
    # The same refusal on a provisioned-machine run is a failure: only the container machine is excused.
    verdict = _repo_list_verdict(rt, stack_env, lines, "vm")
    assert verdict["ok"] is False


# ── the envelope of `rdc --output json` ─────────────────────────────────────


def test_cli_data_reads_the_data_of_the_envelope() -> None:
    assert onprem_suites.cli_data('{"success": true, "data": [1]}') == [1]


@pytest.mark.parametrize("stdout", ['[{"name": "a"}]', '{"success": true}', '"data"'])
def test_cli_data_refuses_stdout_that_is_no_envelope(stdout: str) -> None:
    with pytest.raises(ValueError, match="no envelope"):
        onprem_suites.cli_data(stdout)


def test_orphan_names_an_unreadable_listing_as_its_cause_and_removes_the_repo(
    rt: FakeRuntime, stack_env: pathlib.Path, lines: list[dict]
) -> None:
    rt.stdout["repo list"] = "[]"
    _main(rt, stack_env, lines, "--suite", "orphan")
    verdict = next(line for line in lines if line.get("suite") == "orphan")
    assert verdict["ok"] is False
    assert "no envelope" in verdict["detail"]
    assert any("delete" in argv for argv, _ in rt.calls), rt.calls

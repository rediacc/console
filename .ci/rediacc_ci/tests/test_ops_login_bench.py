"""rediacc_ci.ops.login_bench with a fake runner: bench-only refusals, placeholder refusals, and no secret on any child's argv."""

import base64
import fcntl
import importlib.util
import json
import os
import runpy
import subprocess
import sys
import threading
import time
from typing import ClassVar

import pytest

from rediacc_ci import paths
from rediacc_ci.ops import bench_preflight, bench_store, login_bench, totp
from rediacc_ci.tests.retired_hosts import RETIRED_BENCH_ORIGIN
from rediacc_ci.well_known import (
    ACCOUNT_DEFAULT_ORIGIN,
    BENCH_ORIGIN,
    PRODUCT_DOMAIN,
    SITE_ORIGIN,
)

REAL_TOKEN_REUSABLE = login_bench.token_reusable
REAL_TOKEN_FILE_ORG = login_bench.token_file_org
SEED = base64.b32encode(b"bench-seed-0123456789").decode().rstrip("=")
VALUES = {
    login_bench.EMAIL_ENV: "operator@example.invalid",
    login_bench.PW_ENV: "pw-Secret-31337",
    login_bench.TOTP_SEED_ENV: SEED,
}
# The id rides argv by design; the secret never does.
MS_ID = "0b6c8f6e-1d2a-4c55-9a8e-7f00d1e2c3b4"
MS_SECRET = "RM1-0123ABCD-4567EFGH-89JKMNPQ-RSTVWXYZ"
ENROLL = {login_bench.MS_ID_ENV: MS_ID, login_bench.MS_ENV: MS_SECRET}
NEW_SEED = base64.b32encode(b"enrolled-seed-9876543").decode().rstrip("=")
FIXED_NOW = 1_800_000_010.0  # 20 s left in the window


class FakeRunner:
    def __init__(
        self,
        fail_at: int | None = None,
        enable: tuple[int, str] | list[tuple[int, str]] = (0, ""),
    ):
        self.calls: list[tuple[list[str], dict[str, str]]] = []
        self.captured: list[tuple[list[str], dict[str, str]]] = []
        self.fail_at = fail_at
        self.enable = enable

    def __call__(self, argv, env):
        self.calls.append((list(argv), dict(env)))
        return 7 if self.fail_at == len(self.calls) - 1 else 0

    def capture(self, argv, env):
        self.calls.append((list(argv), dict(env)))
        self.captured.append((list(argv), dict(env)))
        if isinstance(self.enable, list):
            return self.enable[min(len(self.captured), len(self.enable)) - 1]
        return self.enable


@pytest.fixture(autouse=True)
def _no_ip_detection(tmp_path, monkeypatch):
    """`main` reads the public IP and a state file; no test reaches the network or the repo's cache."""
    monkeypatch.setenv("BENCH_LOGIN_NO_FANOUT", "1")
    monkeypatch.setattr(
        login_bench.bench_access, "detect_public_ips", lambda *_a, **_k: ["192.0.2.1"]
    )
    monkeypatch.setattr(
        login_bench, "ip_state_path", lambda: str(tmp_path / "ip-state" / "ip.json")
    )


@pytest.fixture(autouse=True)
def _login_lock_in_tmp(tmp_path, monkeypatch):
    """The per-region lock lives in a temp cache, and no stored token is reusable unless a test says so."""
    monkeypatch.setattr(login_bench, "lock_dir", lambda: str(tmp_path / "lock-cache"))
    monkeypatch.setattr(login_bench, "token_reusable", lambda *_a, **_k: False)
    # The token a login wrote is bound to the pinned org unless a test says otherwise.
    monkeypatch.setattr(
        login_bench,
        "token_file_org",
        lambda config, _env: login_bench.store_org(
            login_bench.config_region(["--config", config]) or ""
        ),
    )


def _env(**overrides):
    env = {
        "PATH": "/usr/bin",
        "RDC_DEV": "1",
        "REDIACC_CONFIG": "dev",
        "REDIACC_TOKEN": "tok-inherited",
        "REDIACC_ACCOUNT_SERVER": "http://localhost:1",
        **VALUES,
        **ENROLL,
    }
    env.update(overrides)
    return env


class FakeApi:
    """The account's /auth routes: a TOTP challenge by default, `challenge=False` for an account with TOTP off."""

    def __init__(
        self,
        challenge: bool = True,
        verify: int | list[int] = 200,
        fail: dict | None = None,
        satisfied: bool = True,
        accept_records: bool = True,
        status_body: dict | None = None,
        reread_status: int = 0,
        reread_body: dict | None = None,
    ):
        self.calls: list[tuple[str, dict]] = []
        self.gets: list[str] = []
        self.satisfied = satisfied
        self.accept_records = accept_records
        self.status_body = status_body
        self.reread_status = reread_status
        self.reread_body = reread_body
        self.challenge = challenge
        self.verify = list(verify) if isinstance(verify, list) else [verify]
        self.fail = fail or {}

    def get(self, route):
        self.gets.append(route)
        if self.reread_status and len(self.gets) > 1:
            return self.reread_status, {}
        if self.reread_body is not None and len(self.gets) > 1:
            return 200, self.reread_body
        if route in self.fail:
            return self.fail[route], {}
        if self.status_body is not None:
            return 200, self.status_body
        return 200, {
            "satisfied": self.satisfied,
            "current": {"version": "2026-11-11", "sha256": "a" * 64},
            "consentVariant": "US",
        }

    def post(self, route, body=None):
        self.calls.append((route, dict(body or {})))
        if route in self.fail:
            return self.fail[route], {}
        if route == "login":
            if self.challenge:
                return 200, {"requiresTwoFactor": True, "challengeToken": "chal-1"}
            return 200, {"user": {"id": "u"}}
        if route == "2fa/verify":
            index = sum(1 for r, _b in self.calls if r == "2fa/verify") - 1
            return self.verify[min(index, len(self.verify) - 1)], {}
        if route == "2fa/setup":
            return 200, {"secret": NEW_SEED, "uri": "otpauth://x"}
        if route == "/account/api/v1/portal/terms/accept":
            assert (
                body["shownNoticeSha256"]
                == "cd52069c14030320154e0fe39938241e17f9ed31db8a2687b78137ac28f65bd4"
            )
            self.satisfied = self.accept_records
            return 201, {}
        if route == "2fa/enable":
            return 200, {"enabled": True, "backupCodes": ["bk-1111"]}
        return 200, {}


def _login(runner, argv=(), env=None, api=None, linked=None):
    login_bench.login(
        list(argv),
        env or _env(),
        runner,
        now=lambda: FIXED_NOW,
        sleep=lambda _s: None,
        capture=runner.capture,
        api=api or FakeApi(),
        config_exists=lambda _c, _e: True,
        linked_url=lambda _c, _e: linked,
    )


def test_a_login_seeds_the_bench_ai_provider_and_a_failed_seed_fails_the_login(monkeypatch):
    """Review f01bc005.3: `login` ends by seeding the AI provider, so its LoginError reaches the caller and its success is the control."""
    seeded = []

    def seed(target, env, *_a, **_k):
        seeded.append((target, dict(env)))
        return "created"

    monkeypatch.setattr(login_bench.bench_ai_provider, "seed", seed)
    _login(FakeRunner())
    assert len(seeded) == 1
    assert seeded[0][0] == login_bench.target_for("eu")

    def refuse(*_a, **_k):
        raise login_bench.LoginError(
            "setting /ai/providers/anthropic on eu-bench failed (exit 1)", rc=1
        )

    monkeypatch.setattr(login_bench.bench_ai_provider, "seed", refuse)
    with pytest.raises(login_bench.LoginError, match="/ai/providers/anthropic"):
        _login(FakeRunner())


def _secrets(env) -> list[str]:
    code = totp.code(SEED, at=FIXED_NOW)
    return [*VALUES.values(), MS_SECRET, code, env.get("REDIACC_TOKEN", "")]


# ---- bench-only ---------------------------------------------------------------


@pytest.mark.parametrize(
    "argv",
    [
        ["--server", SITE_ORIGIN],
        ["--server=" + ACCOUNT_DEFAULT_ORIGIN],
        ["--server", BENCH_ORIGIN.replace("https:", "http:")],
        ["--server", BENCH_ORIGIN + ".evil.invalid"],
    ],
)
def test_another_server_is_refused_with_rc_2_before_any_child(argv, capsys):
    runner = FakeRunner()
    assert login_bench.main(argv, runner) == 2
    assert runner.calls == []
    assert "refuses server" in capsys.readouterr().err


@pytest.mark.parametrize(
    "argv", [["--config", "eu-edge"], ["--config=rediacc"], ["--config", "dev"]]
)
def test_another_config_is_refused_with_rc_2_before_any_child(argv, capsys):
    runner = FakeRunner()
    assert login_bench.main(argv, runner) == 2
    assert runner.calls == []
    assert "refuses config" in capsys.readouterr().err


def test_an_unknown_argument_is_refused():
    runner = FakeRunner()
    assert login_bench.main(["--password", "x"], runner) == 2
    assert runner.calls == []


def test_the_explicit_bench_target_is_accepted():
    assert login_bench.parse_args(["--server", BENCH_ORIGIN + "/", "--config", "eu-bench"]) == (
        login_bench.SERVER,
        login_bench.CONFIG,
    )
    assert login_bench.SERVER == BENCH_ORIGIN


# ---- the profile ---------------------------------------------------------------


def test_unbound_it_reexecutes_under_the_bench_login_profile(monkeypatch):
    monkeypatch.delenv("REDIACC_BWS_PROFILES", raising=False)
    for name in VALUES:
        monkeypatch.delenv(name, raising=False)
    runner = FakeRunner()
    assert login_bench.main([], runner) == 0
    assert len(runner.calls) == 1
    argv = runner.calls[0][0]
    assert argv[1:6] == ["-m", "rediacc_ci.core.bws_env", "exec", "--profile", "bench-login-eu"]
    assert argv[-2:] == ["-m", "rediacc_ci.ops.login_bench"]


def test_unbound_a_us_run_reexecutes_under_the_us_login_profile(monkeypatch):
    """`bench-login-eu` binds the eu bench's password and seed; a us run under it signed in to bench-us with the eu credentials."""
    monkeypatch.delenv("REDIACC_BWS_PROFILES", raising=False)
    runner = FakeRunner()
    assert login_bench.main(["--region", "us"], runner) == 0
    argv = runner.calls[0][0]
    assert argv[argv.index("--profile") + 1] == "bench-login-us"
    assert argv[-2:] == ["--region", "us"]


def test_another_benchs_login_profile_bound_is_refused(monkeypatch):
    """`bws_env exec` keeps a name already set, so nesting bench-login-us under bench-login-eu would keep the eu values."""
    monkeypatch.setenv("REDIACC_BWS_PROFILES", "bench-login-eu")
    with pytest.raises(
        login_bench.LoginError, match="refuses to run under bench-login-eu"
    ) as caught:
        login_bench._reexec_under_profile(["--region", "us"], FakeRunner(), "us")
    assert caught.value.rc == 2


def test_the_home_profile_bound_runs_an_eu_login_in_place(monkeypatch):
    monkeypatch.setenv("REDIACC_BWS_PROFILES", "bench-login-eu")
    assert login_bench._reexec_under_profile([], FakeRunner(), "eu") is None


# ---- placeholder and missing values ---------------------------------------------


@pytest.mark.parametrize("name", [*login_bench.SOURCE_NAMES, *login_bench.ENROLL_NAMES])
def test_a_placeholder_value_is_refused_naming_its_bitwarden_entry(name):
    runner = FakeRunner()
    with pytest.raises(login_bench.LoginError) as caught:
        _login(runner, env=_env(**{name: login_bench.PLACEHOLDER}))
    assert caught.value.rc == 2
    assert name in str(caught.value)
    assert "PLACEHOLDER-operator-fills" in str(caught.value)
    assert runner.calls == []


def test_the_refusal_names_the_regions_own_entry_and_its_uuid():
    with pytest.raises(login_bench.LoginError) as caught:
        login_bench.read_values(_env(BENCH_ROOT_PASSWORD=login_bench.PLACEHOLDER), "us")
    assert "BENCH_ROOT_PASSWORD_US (%s)" % "f3cd94c2-486a-4d0f-86ee-b503012389d1" in str(
        caught.value
    )


def test_the_eu_refusal_names_the_eu_entry_not_the_unsuffixed_one():
    with pytest.raises(login_bench.LoginError) as caught:
        login_bench.read_values(_env(BENCH_ROOT_PASSWORD=login_bench.PLACEHOLDER))
    assert "BENCH_ROOT_PASSWORD_EU" in str(caught.value)


def test_the_unset_refusal_names_the_profile_of_its_region():
    env = _env()
    del env["BENCH_ROOT_PASSWORD"]
    with pytest.raises(login_bench.LoginError) as caught:
        login_bench.read_values(env, "asia")
    assert "bws_env exec --profile bench-login-asia" in str(caught.value)
    assert "BENCH_ROOT_PASSWORD_ASIA" in str(caught.value)


@pytest.mark.parametrize("name", [*login_bench.SOURCE_NAMES, *login_bench.ENROLL_NAMES])
def test_a_missing_value_is_refused(name):
    env = _env()
    del env[name]
    runner = FakeRunner()
    with pytest.raises(login_bench.LoginError) as caught:
        _login(runner, env=env)
    assert caught.value.rc == 2
    assert name in str(caught.value)
    assert runner.calls == []


@pytest.mark.parametrize(
    ("region", "entry"),
    [
        ("eu", "REDIACC_MACHINE_SECRET_ID_BENCH_EU"),
        ("us", "REDIACC_MACHINE_SECRET_ID_BENCH_US"),
        ("asia", "REDIACC_MACHINE_SECRET_ID_BENCH_ASIA"),
    ],
)
def test_a_missing_machine_secret_id_names_its_benchs_own_entry(region, entry):
    """The secret is one shared entry; the id is per store, so the refusal names the region's id entry."""
    env = _env()
    del env[login_bench.MS_ID_ENV]
    with pytest.raises(login_bench.LoginError) as caught:
        login_bench.read_enroll_values(env, region)
    assert caught.value.rc == 2
    assert entry in str(caught.value)
    assert "bench-login-%s" % region in str(caught.value)


def test_a_missing_machine_secret_names_the_one_shared_entry():
    env = _env()
    del env[login_bench.MS_ENV]
    with pytest.raises(login_bench.LoginError) as caught:
        login_bench.read_enroll_values(env, "asia")
    message = str(caught.value)
    assert message.startswith("REDIACC_MACHINE_SECRET (")  # the shared entry, with its vault id
    assert "REDIACC_MACHINE_SECRET_ID" not in message


@pytest.mark.parametrize("region", login_bench.REGIONS)
def test_each_bench_login_profile_binds_the_shared_secret_and_its_own_id(region):
    """Red once: the profiles bound BENCH_STORE_MASTER_PASSWORD_<R> and no machine-secret pair. The secret is ONE entry for every config, the id is the region's own (operator ruling ASKED:2026-11-24T13:43Z)."""
    supply = json.loads(
        login_bench.paths.from_root(".ci", "config", "secret-supply.json").read_text(
            encoding="utf-8"
        )
    )["consumers"][bench_preflight.profile_for(login_bench.PROFILE_ROLE, region)]
    bound = {}
    for spec in supply["required"]:
        store, _, local = spec.partition(">")
        bound[(local or store).strip()] = store.strip()
    assert set(login_bench.SOURCE_NAMES) | set(login_bench.ENROLL_NAMES) <= set(bound)
    assert bound[login_bench.MS_ENV] == "REDIACC_MACHINE_SECRET"
    assert bound[login_bench.MS_ID_ENV] == "REDIACC_MACHINE_SECRET_ID_BENCH_%s" % region.upper()
    assert not any("MASTER_PASSWORD" in store for store in bound.values())


def test_read_values_leaves_the_enrollment_pair_to_its_own_reader():
    """root_grants and feedback sign in through read_values and enroll nothing, so a profile without the pair still signs in."""
    env = _env()
    for name in login_bench.ENROLL_NAMES:
        del env[name]
    assert set(login_bench.read_values(env)) == set(login_bench.SOURCE_NAMES)


def test_a_bad_seed_is_refused_without_echoing_it():
    with pytest.raises(login_bench.LoginError) as caught:
        login_bench.read_values(_env(BENCH_ROOT_TOTP_SEED="ABC18"))
    assert caught.value.rc == 2
    assert "ABC18" not in str(caught.value)


# ---- the run -------------------------------------------------------------------


def test_the_steps_run_in_order_against_bench_and_eu_bench():
    runner = FakeRunner()
    _login(runner)
    argvs = [argv for argv, _env_ in runner.calls]
    assert argvs[0][-3:] == ["-m", "rediacc_ci.ops.bench_access", "add-current"]
    assert argvs[1][1:] == [
        "--config",
        "eu-bench",
        "auth",
        "login",
        "--server",
        BENCH_ORIGIN,
    ]
    assert argvs[2][1:] == [
        "--config",
        "eu-bench",
        "-o",
        "json",
        "vault",
        "enable",
        "--machine-secret",
        MS_ID,
        "--force",
        "--api-url",
        BENCH_ORIGIN,
    ]
    assert argvs[3][1:] == ["--config", "eu-bench", "vault", "status"]
    assert all(argv[0].endswith("/rdc.sh") for argv in argvs[1:])


def test_no_child_argv_holds_a_secret():
    runner = FakeRunner()
    env = _env()
    _login(runner, env=env)
    secrets = [s for s in _secrets(env) if s]
    for argv, _child_env in runner.calls + runner.captured:
        joined = "\0".join(argv)
        for secret in secrets:
            assert secret not in joined


def test_the_recovery_code_never_reaches_a_child():
    child = login_bench.base_env({"BENCH_STORE_RECOVERY_CODE": "rc", "KEEP": "1"})
    assert "BENCH_STORE_RECOVERY_CODE" not in child
    assert child["KEEP"] == "1"


def test_each_child_gets_only_its_own_values_by_name():
    runner = FakeRunner()
    _login(runner)
    access, login, enable, status = (child_env for _argv, child_env in runner.calls)
    # The probe spent the code of this window, so the CLI gets the next window's.
    code = totp.code(SEED, at=FIXED_NOW + 20.5)
    assert login["REDIACC_LOGIN_EMAIL"] == VALUES[login_bench.EMAIL_ENV]
    assert login["REDIACC_LOGIN_PASSWORD"] == VALUES[login_bench.PW_ENV]
    assert login["REDIACC_LOGIN_TOTP"] == code
    assert "REDIACC_MACHINE_SECRET" not in login
    assert enable["REDIACC_MACHINE_SECRET"] == MS_SECRET
    assert login_bench.MS_ID_ENV not in enable
    assert "REDIACC_LOGIN_PASSWORD" not in enable
    for child in (access, login, enable, status):
        for name in login_bench.SOURCE_NAMES:
            assert name not in child
        for name in login_bench.SCRUBBED_SELECTORS:
            # The login child alone carries the pinned org of the store.
            if child is login and name == login_bench.LOGIN_ORG_ENV:
                continue
            assert name not in child
    for child in (access, status):
        assert not set(child) & set(login_bench.CHILD_SECRET_NAMES)


def _enable_call(runner):
    return next((a, e) for a, e in runner.calls if "enable" in a)


def _argv_leaks(calls, secret):
    """The child argvs that carry `secret`."""
    return [argv for argv, _e in calls if secret in "\0".join(argv)]


def test_enable_takes_the_machine_secret_id_on_argv_and_the_secret_only_in_its_env():
    """Red once against the master-password form: `--master-password` is gone from the CLI, so `npm run login:bench` exited 1 at its last step (operator ruling ASKED:2026-11-24T13:43Z)."""
    runner = FakeRunner()
    _login(runner)
    argv, env = _enable_call(runner)
    assert argv[argv.index("--machine-secret") + 1] == MS_ID
    assert "--master-password" not in argv
    assert "--config-id" not in argv  # the CLI refuses it beside --machine-secret
    assert env["REDIACC_MACHINE_SECRET"] == MS_SECRET
    assert "REDIACC_STORE_MASTER_PASSWORD" not in env
    assert _argv_leaks(runner.calls, MS_SECRET) == []


def test_control_the_argv_leak_check_sees_a_secret_on_argv():
    """Silent control: the leak check is not vacuous, a planted secret on an argv is found."""
    planted: list[tuple[list[str], dict[str, str]]] = [
        (["rdc.sh", "vault", "enable", "--machine-secret", MS_SECRET], {})
    ]
    assert _argv_leaks(planted, MS_SECRET) == [planted[0][0]]
    assert _argv_leaks(planted, "RM1-NOT-PRESENT") == []


def test_a_failed_step_names_itself_and_stops():
    runner = FakeRunner(fail_at=1)
    with pytest.raises(login_bench.LoginError) as caught:
        _login(runner)
    assert caught.value.rc == 1
    assert "auth login" in str(caught.value)
    assert "exit 7" in str(caught.value)
    assert len(runner.calls) == 2


def test_nothing_secret_is_printed(capsys):
    runner = FakeRunner()
    env = _env()
    _login(runner, env=env)
    out, err = capsys.readouterr()
    for secret in _secrets(env):
        if secret:
            assert secret not in out + err


def test_the_code_comes_from_the_next_window_when_the_current_one_is_closing():
    clock = [1_800_000_028.0]  # 2 s left
    slept: list[float] = []

    def sleep(seconds):
        slept.append(seconds)
        clock[0] += seconds

    code = login_bench.fresh_code(SEED, now=lambda: clock[0], sleep=sleep)
    assert slept
    assert slept[0] > 2
    assert code == totp.code(SEED, at=1_800_000_031.0)


ENABLE_REENROLLED = (0, "This device is enrolled again.\n")
ENABLE_REFUSED_CAN_OPEN = (
    2,
    json.dumps(
        {
            "success": False,
            "errors": [
                {
                    "code": "VALIDATION_ERROR",
                    "message": 'Config "eu-bench" is already linked to remote storage and this device can open it, so there is nothing to enable. To unlink it, run: rdc vault disable',
                }
            ],
        }
    ),
)


def test_enable_always_runs_and_status_is_not_consulted():
    runner = FakeRunner(enable=ENABLE_REENROLLED)
    _login(runner)
    assert len(runner.captured) == 1
    assert "enable" in runner.captured[0][0]
    assert [argv[-1] for argv, _e in runner.calls].count("status") == 1
    assert runner.calls[-1][0][1:] == ["--config", "eu-bench", "vault", "status"]


def _argvs(runner):
    return [" ".join(argv) for argv, _e in runner.calls]


def test_a_config_linked_to_the_pre_rename_origin_is_unlinked_and_enabled_with_force():
    runner = FakeRunner(enable=ENABLE_REENROLLED)
    _login(runner, linked=RETIRED_BENCH_ORIGIN)
    calls = _argvs(runner)
    disable = [i for i, c in enumerate(calls) if c.endswith("vault disable --local -y")]
    enable = [i for i, c in enumerate(calls) if "vault enable" in c]
    assert len(disable) == 1
    assert len(enable) == 1
    login = [i for i, c in enumerate(calls) if "auth login" in c]
    assert disable[0] < login[0] < enable[0]
    assert "--force" in calls[enable[0]].split()


def test_a_rerun_after_a_failed_enable_still_passes_force():
    """Run 1: linked elsewhere, `disable --local` ok, enable fails. Run 2: the config is now unlinked and enable still gets `--force`."""
    first = FakeRunner(enable=(1, "boom"))
    with pytest.raises(login_bench.LoginError):
        _login(first, linked=RETIRED_BENCH_ORIGIN)
    assert any(c.endswith("vault disable --local -y") for c in _argvs(first))
    second = FakeRunner(enable=ENABLE_REENROLLED)
    _login(second, linked=None)
    enable = [c for c in _argvs(second) if "vault enable" in c]
    assert len(enable) == 1
    assert "--force" in enable[0].split()


def _region_rows():
    return json.loads(paths.from_root("regions.json").read_text(encoding="utf-8"))["regions"]


class AgentRunner(FakeRunner):
    """FakeRunner with the CLI's two rules for an agent: no login to another server while the config is linked, and no unlink from a server that is not a bench of regions.json."""

    def __init__(self, linked):
        super().__init__(enable=ENABLE_REENROLLED)
        self.linked = linked
        rows = _region_rows()
        hosts = [h for r in rows for h in (r["bench"]["host"], *r["bench"].get("retiredHosts", []))]
        self.benches = ["https://" + h for h in hosts]

    def __call__(self, argv, env):
        rc = super().__call__(argv, env)
        if "disable" in argv:
            if self.linked not in self.benches:
                return 2
            self.linked = None
        if "login" in argv and "auth" in argv:
            server = argv[argv.index("--server") + 1]
            if self.linked is not None and self.linked != server:
                return 2
        return rc


def _login_as_agent(runner):
    login_bench.login(
        [],
        _env(),
        runner,
        now=lambda: FIXED_NOW,
        sleep=lambda _s: None,
        capture=runner.capture,
        api=FakeApi(),
        config_exists=lambda _c, _e: True,
        linked_url=lambda _c, _e: runner.linked,
    )


@pytest.mark.parametrize("linked", [None, BENCH_ORIGIN, RETIRED_BENCH_ORIGIN])
def test_the_whole_login_runs_as_an_agent_under_the_rules_of_the_cli(linked):
    runner = AgentRunner(linked)
    _login_as_agent(runner)
    calls = _argvs(runner)
    assert any("auth login" in c for c in calls)
    assert any("vault enable" in c for c in calls)
    assert calls[-1].endswith("vault status")
    assert any("vault disable" in c for c in calls) == (linked == RETIRED_BENCH_ORIGIN)


def test_an_agent_does_not_unlink_a_bench_config_from_a_production_server():
    runner = AgentRunner("https://" + _region_rows()[0]["domain"])
    with pytest.raises(login_bench.LoginError, match="unlinking it locally"):
        _login_as_agent(runner)
    assert not any("auth login" in c for c in _argvs(runner))


def test_a_failure_after_the_unlink_names_the_rerun_that_finishes_the_work():
    first = FakeRunner(enable=(1, "boom"))
    with pytest.raises(login_bench.LoginError) as caught:
        _login(first, linked=RETIRED_BENCH_ORIGIN)
    assert RETIRED_BENCH_ORIGIN in str(caught.value)
    assert "npm run login:bench -- --region eu` again" in str(caught.value)
    plain = FakeRunner(enable=(1, "boom"))
    with pytest.raises(login_bench.LoginError) as caught:
        _login(plain, linked=BENCH_ORIGIN)
    assert "unlinked" not in str(caught.value)


def test_an_unlinked_config_is_enabled_with_force_and_not_disabled():
    """A rerun after a failed enable finds the config unlinked (the earlier `disable --local` stuck): it still gets `--force`."""
    runner = FakeRunner(enable=ENABLE_REENROLLED)
    _login(runner, linked=None)
    calls = _argvs(runner)
    assert not any("remote disable" in c for c in calls)
    enable = [c for c in calls if "vault enable" in c]
    assert len(enable) == 1
    assert "--force" in enable[0].split()


@pytest.mark.parametrize("linked", [BENCH_ORIGIN, BENCH_ORIGIN + "/"])
def test_a_config_already_on_the_target_gets_neither_disable_nor_force(linked):
    runner = FakeRunner(enable=ENABLE_REENROLLED)
    _login(runner, linked=linked)
    calls = _argvs(runner)
    assert not any("remote disable" in c for c in calls)
    assert not any("--force" in c.split() for c in calls)


def test_linked_api_url_reads_the_remote_pointer_and_refuses_a_broken_file(tmp_path):
    env = {"XDG_CONFIG_HOME": str(tmp_path)}
    assert login_bench.linked_api_url("eu-bench", env) is None
    d = tmp_path / login_bench.CONFIG_DIR_NAME
    d.mkdir()
    (d / "eu-bench.json").write_text(json.dumps({"remote": {"apiUrl": RETIRED_BENCH_ORIGIN}}))
    assert login_bench.linked_api_url("eu-bench", env) == RETIRED_BENCH_ORIGIN
    (d / "eu-bench.json").write_text('{"account": {}}')
    assert login_bench.linked_api_url("eu-bench", env) is None
    (d / "eu-bench.json").write_text("{not json")
    with pytest.raises(login_bench.LoginError, match=r"eu-bench\.json"):
        login_bench.linked_api_url("eu-bench", env)


def test_enable_exit_0_reenroll_is_success():
    _login(FakeRunner(enable=ENABLE_REENROLLED))


def test_enable_refusal_that_the_device_can_open_it_is_success():
    runner = FakeRunner(enable=ENABLE_REFUSED_CAN_OPEN)
    _login(runner)
    assert runner.calls[-1][0][-1] == "status"


def test_enable_refusal_that_the_device_can_open_it_prints_one_note_not_the_json(capsys):
    runner = FakeRunner(enable=ENABLE_REFUSED_CAN_OPEN)
    _login(runner)
    out = capsys.readouterr()
    text = out.out + out.err
    assert "already linked and this device can open it: nothing to enable" in text
    assert '"success": false' not in text


def test_enable_settled_is_success_for_the_refusal_and_failure_for_a_real_error():
    assert login_bench.enable_settled(*ENABLE_REFUSED_CAN_OPEN) is True
    assert (
        login_bench.enable_settled(2, '{"success": false, "errors": [{"message": "bad flag"}]}')
        is False
    )
    assert login_bench.enable_settled(1, ENABLE_REFUSED_CAN_OPEN[1]) is False


@pytest.mark.parametrize(
    "result",
    [
        (2, '{"success": false, "errors": [{"code": "VALIDATION_ERROR", "message": "bad flag"}]}'),
        (2, ""),
        (
            2,
            '{"success": false, "errors": [{"code": "VALIDATION_ERROR", "message": "Config \\"eu-bench\\" has no store, so there is nothing to enable."}]}',
        ),
        (2, "Config is linked, so there is nothing to enable."),
        (2, "not json: " + json.loads(ENABLE_REFUSED_CAN_OPEN[1])["errors"][0]["message"]),
        (1, ENABLE_REFUSED_CAN_OPEN[1]),
        (3, "boom"),
    ],
)
def test_any_other_enable_failure_is_a_login_error(result):
    runner = FakeRunner(enable=result)
    with pytest.raises(login_bench.LoginError) as caught:
        _login(runner)
    assert caught.value.rc == 1
    assert "vault enable" in str(caught.value)
    assert runner.calls[-1][0][-1] != "status"


def test_enable_non_json_exit_2_names_the_output():
    runner = FakeRunner(enable=(2, "plain text refusal"))
    with pytest.raises(login_bench.LoginError) as caught:
        _login(runner)
    assert "plain text refusal" in str(caught.value)


def test_enable_runs_json_and_pins_the_cli_language_to_english():
    runner = FakeRunner(enable=ENABLE_REENROLLED)
    _login(runner)
    argv, env = runner.captured[0]
    assert argv[argv.index("-o") + 1] == "json"
    assert env[login_bench.CLI_LANG_ENV] == "en"
    assert env["REDIACC_LANG"] == "en"


def test_enable_pins_english_over_an_inherited_locale():
    runner = FakeRunner(enable=ENABLE_REENROLLED)
    _login(runner, env=_env(REDIACC_LANG="de"))
    assert runner.captured[0][1]["REDIACC_LANG"] == "en"


# ---- whose step it is (operator order 2026-10-30) ----


@pytest.mark.parametrize(
    "text",
    [
        "The config token could not be renewed because this device's login is tied to another network address.",
        "Your IP address changed, and this login only works from the old one.",
        "Not logged in. Humans should run `rdc auth login`.",
    ],
)
def test_the_cli_login_failures_read_as_login_needed(text):
    assert login_bench.login_needed(text)


def test_an_unrelated_failure_is_not_login_needed():
    assert not login_bench.login_needed("connection reset by peer")


@pytest.mark.parametrize("rc", [0, 7])
def test_relogin_once_runs_the_regional_remedy_once_and_reports_its_rc(rc):
    class Done:
        def __init__(self, rc):
            self.rc = rc

    ran = []
    notes: list = []

    def run_login(argv):
        ran.append(argv)
        return Done(rc)

    argv = ["rdc.sh", "--config", "us-bench", "term"]
    ok, reason = login_bench.relogin_once(argv, run_login, notes.append)
    assert ran == [list(login_bench.remedy_for("us")[1])]
    assert len(notes) == 1
    assert (ok, reason) == ((True, "") if rc == 0 else (False, f"login:bench exited {rc}"))


@pytest.mark.parametrize(
    ("argv", "want"),
    [
        (["./rdc.sh", "--config", "eu-bench", "machine", "status", "hostinger"], True),
        (["./rdc.sh", "--config=eu-bench", "auth", "status"], True),
        (["./rdc.sh", "--config", "rediacc", "machine", "status", "hostinger"], False),
        (["./rdc.sh", "machine", "status", "eu-bench"], False),
        (["./rdc.sh", "--config"], False),
    ],
)
def test_targets_config_reads_only_the_eu_bench_selection(argv, want):
    assert login_bench.targets_config(argv) is want


def test_the_remedy_is_the_npm_script():
    assert login_bench.REMEDY == "npm run login:bench"
    assert login_bench.REMEDY_ARGV[-1] == "login:bench"
    scripts = json.loads(
        (login_bench.paths.repo_root() / "package.json").read_text(encoding="utf-8")
    )["scripts"]
    assert "rediacc_ci.ops.login_bench" in scripts["login:bench"]


# ---- the two-factor probe and the re-enrolment -------------------------------------


class EnrolCapture:
    """capture() for a run that re-enrols: the mail-token child and the bws writer, recorded, plus the enable answer."""

    def __init__(self, runner, mail_value="tok-reauth-1", write_rc=0):
        self.runner = runner
        self.mail_value = mail_value
        self.write_rc = write_rc
        self.order: list[str] = []
        self.envs: list[dict] = []

    def __call__(self, argv, env):
        argv = list(argv)
        if "store-from-env" in argv:
            self.order.append("bws")
            self.envs.append(dict(env))
            return self.write_rc, "BENCH_ROOT_TOTP_SEED MATCH\n"
        if login_bench.MAIL_MODE in argv:
            self.order.append("mail")
            self.envs.append(dict(env))
            return 0, self.mail_value + "\n"
        return self.runner.capture(argv, env)


def _enrol_login(api, cap=None, env=None, runner=None):
    runner = runner or (cap.runner if cap else FakeRunner())
    cap = cap or EnrolCapture(runner)
    login_bench.login(
        [],
        env or _env(),
        runner,
        now=lambda: FIXED_NOW,
        sleep=lambda _s: None,
        capture=cap,
        api=api,
        config_exists=lambda _c, _e: True,
    )
    return runner, cap


def test_a_challenge_takes_the_normal_path_and_never_enrols():
    api = FakeApi(challenge=True)
    runner, cap = _enrol_login(api)
    assert [r for r, _b in api.calls] == ["login", "2fa/verify"]
    assert api.calls[1][1] == {"challengeToken": "chal-1", "code": totp.code(SEED, at=FIXED_NOW)}
    assert cap.order == []
    assert len(runner.calls) == 4


def test_no_challenge_enrols_the_seed_in_order():
    api = FakeApi(challenge=False)
    runner, cap = _enrol_login(api)
    assert [r for r, _b in api.calls] == [
        "login",
        "reauth",
        "reauth/verify",
        "2fa/setup",
        "2fa/enable",
    ]
    assert api.calls[2][1] == {"token": "tok-reauth-1"}
    assert api.calls[4][1] == {"code": totp.code(NEW_SEED, at=FIXED_NOW)}
    assert cap.order == ["mail", "bws"]
    assert cap.envs[1][login_bench.TOTP_SEED_NEW_ENV] == NEW_SEED
    # The CLI login uses the NEW seed, from a window after the one enable spent.
    login_env = runner.calls[1][1]
    assert login_env["REDIACC_LOGIN_TOTP"] == totp.code(NEW_SEED, at=FIXED_NOW + 20.5)


def test_the_seed_is_stored_before_it_is_enabled():
    seen: list[str] = []

    class Api(FakeApi):
        def post(self, route, body=None):
            seen.append(route)
            return super().post(route, body)

    runner = FakeRunner()
    cap = EnrolCapture(runner)
    inner = cap.__call__

    def capture(argv, env):
        if "store-from-env" in argv:
            seen.append("bws")
        return inner(argv, env)

    login_bench.login(
        [],
        _env(),
        runner,
        now=lambda: FIXED_NOW,
        sleep=lambda _s: None,
        capture=capture,
        api=Api(challenge=False),
    )
    assert seen.index("2fa/setup") < seen.index("bws") < seen.index("2fa/enable")


def test_a_failed_bws_write_stops_before_enable():
    api = FakeApi(challenge=False)
    runner = FakeRunner()
    cap = EnrolCapture(runner, write_rc=1)
    with pytest.raises(login_bench.LoginError) as caught:
        _enrol_login(api, cap)
    assert "TOTP stays off" in str(caught.value)
    assert "2fa/enable" not in [r for r, _b in api.calls]


@pytest.mark.parametrize("rc", [3, 4])
def test_a_seed_bitwarden_holds_is_enabled_and_the_run_ends_red(rc):
    """The next login reads the seed from Bitwarden, so stopping here would leave a stored seed the account does not know."""
    api = FakeApi(challenge=False)
    cap = EnrolCapture(FakeRunner(), write_rc=rc)
    with pytest.raises(login_bench.LoginError, match="logged in, but BENCH_ROOT_TOTP_SEED_EU"):
        _enrol_login(api, cap)
    assert "2fa/enable" in [r for r, _b in api.calls]
    assert len(cap.runner.calls) == 4, "the login ran to its end"


def test_a_seed_bitwarden_answers_otherwise_is_not_enabled():
    """Exit 7: OpenBao holds the new seed and Bitwarden another one, so an enabled TOTP would lock the next login out."""
    api = FakeApi(challenge=False)
    cap = EnrolCapture(FakeRunner(), write_rc=7)
    with pytest.raises(login_bench.LoginError, match="TOTP stays off") as caught:
        _enrol_login(api, cap)
    assert "2fa/enable" not in [r for r, _b in api.calls]
    assert "BENCH_ROOT_TOTP_SEED_EU" in str(caught.value)
    assert "bao_env get NAME --to-file PATH" in str(caught.value)


def test_the_writer_argv_carries_names_never_the_seed(capsys):
    api = FakeApi(challenge=False)
    captured: list[list[str]] = []
    runner = FakeRunner()
    cap = EnrolCapture(runner)

    def capture(argv, env):
        captured.append(list(argv))
        return cap(argv, env)

    login_bench.login(
        [],
        _env(),
        runner,
        now=lambda: FIXED_NOW,
        sleep=lambda _s: None,
        capture=capture,
        api=api,
    )
    write = next(a for a in captured if "store-from-env" in a)
    assert write[-1] == "BENCH_ROOT_TOTP_SEED_EU > BENCH_ROOT_TOTP_SEED_NEW"
    mail = next(a for a in captured if login_bench.MAIL_MODE in a)
    assert mail[mail.index("--profile") + 1] == "deploy-bench-eu"
    out, err = capsys.readouterr()
    for secret in (NEW_SEED, SEED, "bk-1111", "tok-reauth-1", VALUES[login_bench.PW_ENV]):
        assert secret not in out + err
        assert all(secret not in "\0".join(a) for a in captured)
        assert all(secret not in "\0".join(a) for a, _e in runner.calls)


def _ticking_login(api, runner):
    clock = [FIXED_NOW]

    def sleep(seconds):
        clock[0] += seconds

    login_bench.login(
        [],
        _env(),
        runner,
        now=lambda: clock[0],
        sleep=sleep,
        capture=EnrolCapture(runner),
        api=api,
    )


def test_a_refused_code_is_retried_once_in_the_next_window():
    api = FakeApi(challenge=True, verify=[400, 200])
    runner = FakeRunner()
    _ticking_login(api, runner)
    assert [r for r, _b in api.calls if r in ("login", "2fa/verify")] == [
        "login",
        "2fa/verify",
        "2fa/verify",
    ]
    first, second = [b for r, b in api.calls if r == "2fa/verify"]
    assert first["challengeToken"] == second["challengeToken"] == "chal-1"
    assert first["code"] == totp.code(SEED, at=FIXED_NOW)
    assert second["code"] == totp.code(SEED, at=FIXED_NOW + 30)
    assert first["code"] != second["code"]


def test_two_refused_windows_are_the_stale_seed_refusal_and_do_not_loop():
    api = FakeApi(challenge=True, verify=400)
    runner = FakeRunner()
    with pytest.raises(login_bench.LoginError) as caught:
        _ticking_login(api, runner)
    message = str(caught.value)
    assert "stale" in message
    assert "two consecutive 30 s windows" in message
    assert "BENCH_ROOT_TOTP_SEED" in message
    assert SEED not in message
    assert [r for r, _b in api.calls] == ["login", "2fa/verify", "2fa/verify"]
    assert [a[-1] for a, _e in runner.calls] == ["add-current"]


def test_a_refused_password_stops_before_any_cli_login():
    api = FakeApi(fail={"login": 401})
    runner = FakeRunner()
    with pytest.raises(login_bench.LoginError) as caught:
        _enrol_login(api, EnrolCapture(runner))
    assert "401" in str(caught.value)
    assert len(runner.calls) == 1


def test_the_mail_mode_reads_only_a_reauth_token(monkeypatch, capsys):
    rows = [{"text_body": "open https://bench/account/reauth/verify?token=abc_DEF-1 now"}]
    seen: list[str] = []

    def fake_rows(sql, _target=None):
        seen.append(sql)
        return rows

    monkeypatch.setattr(login_bench, "_d1_rows", fake_rows)
    assert login_bench.mail_token_main("o'x@example.invalid", "2026-11-11T10:00:00") == 0
    assert capsys.readouterr().out == "abc_DEF-1\n"
    assert "kind = 'reauth'" in seen[0]
    assert "'o''x@example.invalid'" in seen[0]


class UnprovenApi(FakeApi):
    """An account whose mailbox was never proven: the right password earns a mailed code, and the code the challenge."""

    code_status = 200

    def post(self, route, body=None):
        if route == "login":
            self.calls.append((route, dict(body or {})))
            return 403, {"error": "Confirm your email address", "emailProofRequired": True}
        if route == "magic-link/code":
            self.calls.append((route, dict(body or {})))
            if self.code_status != 200:
                return self.code_status, {}
            return 200, {"requiresTwoFactor": True, "challengeToken": "chal-1"}
        return super().post(route, body)


def test_an_unproven_mailbox_is_proven_with_the_mailed_code_and_the_login_goes_on():
    """2026-12-27: the us and asia benches answered 403 after an IP change, and the tool called the password refused."""
    api = UnprovenApi()
    runner = FakeRunner()
    cap = EnrolCapture(runner, mail_value="123456")
    _enrol_login(api, cap)
    assert [r for r, _b in api.calls] == ["login", "magic-link/code", "2fa/verify"]
    assert api.calls[1][1] == {"email": api.calls[0][1]["email"], "code": "123456"}
    assert cap.order == ["mail"]


def test_control_a_refused_mailed_code_and_a_plain_403_both_stop_the_login():
    api = UnprovenApi()
    api.code_status = 400
    with pytest.raises(login_bench.LoginError, match="magic-link/code answered HTTP 400"):
        _enrol_login(api, EnrolCapture(FakeRunner(), mail_value="123456"))
    plain = FakeApi(fail={"login": 403})
    cap = EnrolCapture(FakeRunner())
    with pytest.raises(login_bench.LoginError, match="password was refused"):
        _enrol_login(plain, cap)
    assert cap.order == [], "a plain 403 reads no mail"


def test_the_mail_mode_reads_the_code_of_a_sign_in_mail_and_no_other_number(monkeypatch, capsys):
    seen: list[str] = []
    texts = [
        "https://bench/account/verify?token=a1234567890b\nRequest 20261227",
        "Sign in\n\nYour code: 123 456\n\nhttps://bench/account/verify?token=x",
    ]

    def fake_rows(sql, _target=None):
        seen.append(sql)
        return [{"text_body": t} for t in texts]

    monkeypatch.setattr(login_bench, "_d1_rows", fake_rows)
    since = "2026-12-27T04:00:00"
    assert login_bench.mail_token_main("o@example.invalid", since, "us", "proof") == 0
    assert capsys.readouterr().out == "123456\n"
    assert "kind = 'magic-link'" in seen[0]


def test_control_a_satisfied_account_accepts_nothing():
    api = FakeApi(satisfied=True)
    _login(FakeRunner(), api=api)
    assert api.gets == [login_bench.TERMS_STATUS]
    assert login_bench.TERMS_ACCEPT not in [route for route, _ in api.calls]


def test_an_unaccepted_bench_account_accepts_the_version_the_server_reports():
    api = FakeApi(satisfied=False)
    runner = FakeRunner()
    _login(runner, api=api)
    routes = [route for route, _ in api.calls]
    assert routes.index("2fa/verify") < routes.index(login_bench.TERMS_ACCEPT)
    body = dict(api.calls)[login_bench.TERMS_ACCEPT]
    assert body == {
        "version": "2026-11-11",
        "sha256": "a" * 64,
        "locale": "en",
        "method": "web-checkbox",
        "shownNoticeSha256": "cd52069c14030320154e0fe39938241e17f9ed31db8a2687b78137ac28f65bd4",
    }
    # The CLI login runs only after the acceptance.
    assert any("login" in call[0] for call in runner.calls)


def test_an_unreadable_terms_status_or_a_refused_accept_stops_the_run():
    with pytest.raises(login_bench.LoginError, match="Terms status is unreadable"):
        _login(FakeRunner(), api=FakeApi(fail={login_bench.TERMS_STATUS: 500}))
    with pytest.raises(login_bench.LoginError, match="acceptance was refused"):
        _login(
            FakeRunner(),
            api=FakeApi(satisfied=False, fail={login_bench.TERMS_ACCEPT: 403}),
        )


def test_a_status_without_a_boolean_satisfied_accepts_nothing():
    api = FakeApi(status_body={"current": {"version": "2026-11-11", "sha256": "a" * 64}})
    with pytest.raises(login_bench.LoginError, match="no boolean `satisfied`"):
        _login(FakeRunner(), api=api)
    assert login_bench.TERMS_ACCEPT not in [route for route, _ in api.calls]


def test_an_accept_the_status_does_not_reflect_stops_the_run():
    api = FakeApi(satisfied=False, accept_records=False)
    with pytest.raises(
        login_bench.LoginError, match="does not report version 2026-11-11 satisfied"
    ):
        _login(FakeRunner(), api=api)
    assert api.gets == [login_bench.TERMS_STATUS, login_bench.TERMS_STATUS]


def test_a_failed_reread_after_the_accept_stops_the_run_and_says_so():
    api = FakeApi(satisfied=False, reread_status=503)
    with pytest.raises(login_bench.LoginError, match=r"re-read GET .* answered HTTP 503"):
        _login(FakeRunner(), api=api)


def test_a_reread_satisfied_for_another_version_stops_the_run():
    api = FakeApi(
        satisfied=False,
        reread_body={"satisfied": True, "current": {"version": "2026-12-01", "sha256": "b" * 64}},
    )
    with pytest.raises(login_bench.LoginError, match="it reports '2026-12-01'"):
        _login(FakeRunner(), api=api)


def test_a_server_fault_on_verify_is_not_called_a_stale_seed():
    """38201847.1 and a316d763.2: 5xx and 429 name a fault, never the stale-seed refusal."""
    for status in (500, 429):
        api = FakeApi(challenge=True, verify=status)
        with pytest.raises(login_bench.LoginError) as caught:
            _ticking_login(api, FakeRunner())
        assert "stale" not in str(caught.value)
        assert "fault" in str(caught.value)
        assert [r for r, _b in api.calls].count("2fa/verify") == 1
    # A fault on the retry is reported as a fault too.
    api = FakeApi(challenge=True, verify=[400, 503])
    with pytest.raises(login_bench.LoginError, match="HTTP 503: a rate-limit or server fault"):
        _ticking_login(api, FakeRunner())


def test_a_two_factor_answer_without_a_challenge_never_re_enrols():
    """a316d763.1: requiresTwoFactor with no challengeToken is refused before reauth or 2fa/setup."""

    class Odd(FakeApi):
        def post(self, route, body=None):
            if route == "login":
                self.calls.append((route, {}))
                return 200, {"requiresTwoFactor": True}
            return super().post(route, body)

    api = Odd()
    with pytest.raises(login_bench.LoginError, match="named no challengeToken"):
        _enrol_login(api)
    assert [r for r, _b in api.calls] == ["login"]


@pytest.mark.parametrize("route", ["reauth", "reauth/verify", "2fa/setup", "2fa/enable"])
def test_a_non_200_on_each_enrolment_route_stops_the_run(route):
    """a316d763.3: the failure path of every enrolment call."""
    api = FakeApi(challenge=False, fail={route: 500})
    with pytest.raises(login_bench.LoginError, match="HTTP 500"):
        _enrol_login(api)


class _Headers:
    extra: dict

    def get_all(self, _name):
        return ["sid=abc; Path=/; HttpOnly"]

    def items(self):
        return list(getattr(self, "extra", {}).items())


class _Resp:
    status = 200
    headers = _Headers()

    def read(self):
        return b'{"ok": true}'


class _Conn:
    seen: ClassVar[list[tuple]] = []

    def __init__(self, host, **_kw):
        self.host = host

    def request(self, method, path, payload, headers):
        _Conn.seen.append((method, path, payload, dict(headers)))

    def getresponse(self):
        return _Resp()

    def close(self):
        pass


def test_the_account_api_sends_the_cookie_it_was_given_and_reads_json(monkeypatch):
    """a316d763.3: the real AccountApi over a recorded connection."""
    _Conn.seen = []
    monkeypatch.setattr(login_bench.http.client, "HTTPSConnection", _Conn)
    api = login_bench.AccountApi("https://bench.example")
    assert api.post("login", {"a": 1}) == (200, {"ok": True})
    assert api.get("/account/api/v1/portal/terms") == (200, {"ok": True})
    assert "Cookie" not in _Conn.seen[0][3]
    assert _Conn.seen[1][3]["Cookie"] == "sid=abc"
    assert _Conn.seen[1][1] == "/account/api/v1/portal/terms"
    assert _Conn.seen[0][1].endswith("login")


def _answering(monkeypatch, status, body, headers=None):
    class Resp(_Resp):
        def read(self):
            return body

    Resp.status = status
    Resp.headers = _Headers()
    Resp.headers.extra = headers or {}

    class Conn(_Conn):
        def getresponse(self):
            return Resp()

    monkeypatch.setattr(login_bench.http.client, "HTTPSConnection", Conn)


def test_a_cloudflare_block_page_names_the_bench_allowlist(monkeypatch):
    _answering(monkeypatch, 403, b"<title>Attention Required! | Cloudflare</title>")
    with pytest.raises(login_bench.LoginError, match="not on the bench allowlist") as caught:
        login_bench.AccountApi("https://bench.example").post("login")
    assert "bench_access preflight" in str(caught.value)
    assert "password" not in str(caught.value)


def test_a_cf_mitigated_header_names_the_bench_allowlist(monkeypatch):
    _answering(monkeypatch, 403, b"", {"cf-mitigated": "block"})
    with pytest.raises(login_bench.LoginError, match="not on the bench allowlist"):
        login_bench.AccountApi("https://bench.example").get("/account/api/v1/configs/store-info")


def test_an_api_shaped_403_is_not_the_allowlist(monkeypatch):
    _answering(monkeypatch, 403, b'{"error": "Not your organization"}')
    status, answer = login_bench.AccountApi("https://bench.example").post("login")
    assert (status, answer) == (403, {"error": "Not your organization"})
    text = login_bench._refusal("POST /auth/login", status, "the bench password was refused")
    assert "not the bench allowlist" in text
    assert "preflight" not in text


def test_the_account_api_binds_the_session_to_the_named_org(monkeypatch):
    """The 2026-12-11 store-info 403 (ORG_SESSION_MISMATCH): a sign-in without X-Org-Id binds the last-session org."""
    _Conn.seen = []
    monkeypatch.setattr(login_bench.http.client, "HTTPSConnection", _Conn)
    api = login_bench.AccountApi("https://bench.example")
    api.post("login")
    api.org_id = "5bea9645-0000-4000-8000-000000000000"
    api.post("login")
    assert "X-Org-Id" not in _Conn.seen[0][3]
    assert _Conn.seen[1][3]["X-Org-Id"] == api.org_id


def test_the_account_api_names_a_transport_failure(monkeypatch):
    class Dead(_Conn):
        def request(self, *_a):
            raise OSError("down")

    monkeypatch.setattr(login_bench.http.client, "HTTPSConnection", Dead)
    with pytest.raises(login_bench.LoginError, match="reached no answer"):
        login_bench.AccountApi("https://bench.example").post("login")


def test_the_d1_reader_takes_the_cf_job_token_as_the_bearer(monkeypatch):
    for name in ("CLOUDFLARE_API_TOKEN", "CF_GLOBAL_API_KEY", "CF_EMAIL"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("CF_JOB_TOKEN", "job")
    seen = {}

    class Done:
        returncode = 0
        stdout = '[{"results": []}]'

    def fake_run(_argv, **kw):
        seen["env"] = kw["env"]
        return Done()

    monkeypatch.setattr(login_bench.subprocess, "run", fake_run)
    assert login_bench._d1_rows("SELECT 1") == []
    assert seen["env"]["CLOUDFLARE_API_TOKEN"] == "job"


def test_the_d1_reader_needs_the_key_pair_and_parses_the_results(monkeypatch):
    monkeypatch.delenv("CF_JOB_TOKEN", raising=False)
    monkeypatch.delenv("CF_GLOBAL_API_KEY", raising=False)
    monkeypatch.delenv("CF_EMAIL", raising=False)
    with pytest.raises(login_bench.LoginError, match="CF_GLOBAL_API_KEY"):
        login_bench._d1_rows("SELECT 1")
    monkeypatch.setenv("CF_GLOBAL_API_KEY", "k")
    monkeypatch.setenv("CF_EMAIL", "e@example.invalid")

    class Done:
        returncode = 0
        stdout = '[{"results": [{"text_body": "x"}, 5]}]'

    monkeypatch.setattr(login_bench.subprocess, "run", lambda *_a, **_k: Done())
    assert login_bench._d1_rows("SELECT 1") == [{"text_body": "x"}]
    Done.returncode = 1
    with pytest.raises(login_bench.LoginError, match="exit 1"):
        login_bench._d1_rows("SELECT 1")


# ---- the three benches (PLAN-multi-region-bench W5) -----------------------------


def _regions_bench() -> dict[str, dict]:
    doc = json.loads((login_bench.paths.repo_root() / "regions.json").read_text(encoding="utf-8"))
    return {row["id"]: row["bench"] for row in doc["regions"]}


def _bench_host(region: str) -> str:
    """The bench host regions.json names for `region`, through the registry reader every bench tool shares (`bench_preflight.bench_object`), so no test file carries its own copy of the parse."""
    return str(bench_preflight.bench_object(region)["host"])


def test_the_config_table_is_regions_json():
    bench = _regions_bench()
    assert {r: b["config"] for r, b in bench.items()} == login_bench.REGION_CONFIGS
    assert set(login_bench.REGION_CONFIGS.values()) <= set(login_bench.BENCH_CONFIGS)
    assert "bench" in login_bench.BENCH_CONFIGS


@pytest.mark.parametrize("region", ["us", "asia"])
def test_a_regional_bench_targets_its_own_host_config_and_database(region):
    bench = _regions_bench()[region]
    target = login_bench.parse_target(["--region", region])
    assert target.server == "https://" + bench["host"]
    assert target.config == f"{region}-bench"
    assert target.d1_name == bench["d1"]["name"]
    assert target.d1_config == f"wrangler.bench-{region}.toml"
    assert login_bench.parse_args([f"--region={region}"]) == (target.server, target.config)


def test_control_the_home_bench_is_unchanged():
    target = login_bench.parse_target([])
    assert (target.server, target.config) == (login_bench.SERVER, login_bench.CONFIG)
    assert target == login_bench.parse_target(["--region", "eu"])
    bench = _regions_bench()["eu"]
    assert (target.d1_name, target.d1_config) == (bench["d1"]["name"], "wrangler.bench-eu.toml")


def test_a_config_name_selects_its_region():
    assert login_bench.parse_target(["--config", "us-bench"]).region == "us"
    assert login_bench.parse_target(["--config=asia-bench"]).region == "asia"


@pytest.mark.parametrize(
    "argv",
    [
        ["--region", "us", "--config", "eu-bench"],
        ["--region", "asia", "--server", BENCH_ORIGIN],
        ["--region", "us", "--server", "https://%s" % _bench_host("asia")],
        ["--region", "eu", "--config", "us-bench"],
    ],
)
def test_a_region_refuses_another_regions_server_or_config(argv, capsys):
    runner = FakeRunner()
    assert login_bench.main(argv, runner) == 2
    assert runner.calls == []
    assert "refuses" in capsys.readouterr().err


def test_an_unknown_region_is_refused_before_any_child(capsys):
    runner = FakeRunner()
    assert login_bench.main(["--region", "mars"], runner) == 2
    assert runner.calls == []
    assert "refuses region" in capsys.readouterr().err


@pytest.mark.parametrize(
    ("config", "region"), [("eu-bench", "eu"), ("us-bench", "us"), ("asia-bench", "asia")]
)
def test_targets_config_reads_each_regional_selection(config, region):
    for argv in (["./rdc.sh", "--config", config, "x"], ["./rdc.sh", f"--config={config}"]):
        assert login_bench.targets_config(argv) is True
        assert login_bench.config_region(argv) == region
    assert login_bench.config_region(["./rdc.sh", "--config", "rediacc"]) is None


def test_the_remedy_names_the_region_it_logs_in():
    assert login_bench.remedy_for("eu") == (
        "npm run login:bench -- --region eu",
        (*login_bench.REMEDY_ARGV, "--", "--region", "eu"),
    )
    text, argv = login_bench.remedy_for("us")
    assert text == "npm run login:bench -- --region us"
    assert argv[-3:] == ("--", "--region", "us")


def test_a_regional_login_runs_rdc_on_its_config_and_enables_with_its_machine_secret():
    runner = FakeRunner()
    login_bench.login(
        ["--region", "us"],
        _env(),
        runner,
        now=lambda: FIXED_NOW,
        sleep=lambda _s: None,
        capture=runner.capture,
        api=FakeApi(),
    )
    us = _regions_bench()["us"]
    rdc = [argv for argv, _ in runner.calls if "--config" in argv and "us-bench" in argv]
    assert rdc, runner.calls
    assert all("eu-bench" not in argv for argv, _ in runner.calls)
    login_argv = next(a for a in rdc if "login" in a)
    assert login_argv[-2:] == ["--server", "https://" + us["host"]]
    enable = next(a for a in rdc if "enable" in a)
    assert "--config-id" not in enable
    assert enable[enable.index("--machine-secret") + 1] == MS_ID
    assert enable[-2:] == ["--api-url", "https://" + us["host"]]


def test_the_mail_child_carries_its_region_for_every_region():
    class Cap:
        def __init__(self):
            self.argv = []

        def __call__(self, argv, _env):
            self.argv.append(list(argv))
            return 0, "tok-1\n"

    for region, tail in (("us", ["us"]), ("eu", ["eu"])):
        cap = Cap()
        login_bench._mail_token("o@example.invalid", "2026-11-11T10:00:00", {}, cap, region)
        want = [login_bench.MAIL_MODE, "2026-11-11T10:00:00", *tail]
        assert cap.argv[0][-len(want) :] == want
        assert len(cap.argv[0][cap.argv[0].index(login_bench.MAIL_MODE) :]) == len(want)


def test_the_mail_mode_reads_the_regional_database(monkeypatch, capsys):
    seen = []

    def fake_run(argv, **_k):
        seen.append(argv)

        class Done:
            returncode = 0
            stdout = '[{"results": [{"text_body": "go reauth/verify?token=abc_1 now"}]}]'

        return Done()

    monkeypatch.setenv("CF_GLOBAL_API_KEY", "k")
    monkeypatch.setenv("CF_EMAIL", "e@example.invalid")
    monkeypatch.setattr(login_bench.subprocess, "run", fake_run)
    assert login_bench.mail_token_main("o@example.invalid", "2026-11-11T10:00:00", "asia") == 0
    argv = seen[0]
    assert argv[argv.index("execute") + 1] == _regions_bench()["asia"]["d1"]["name"]
    assert argv[argv.index("--config") + 1] == "wrangler.bench-asia.toml"
    assert capsys.readouterr().out == "abc_1\n"


def test_a_us_reenrolment_writes_the_us_seed_entry_never_the_eu_one():
    """The re-enrolled seed went to BENCH_ROOT_TOTP_SEED whatever the region, overwriting the eu bench's seed with the us account's."""
    api = FakeApi(challenge=False)
    captured: list[list[str]] = []
    runner = FakeRunner()
    cap = EnrolCapture(runner)

    def capture(argv, env):
        captured.append(list(argv))
        return cap(argv, env)

    login_bench.login(
        ["--region", "us"],
        _env(),
        runner,
        now=lambda: FIXED_NOW,
        sleep=lambda _s: None,
        capture=capture,
        api=api,
    )
    write = next(a for a in captured if "store-from-env" in a)
    assert write[-1] == "BENCH_ROOT_TOTP_SEED_US > BENCH_ROOT_TOTP_SEED_NEW"
    mail = next(a for a in captured if login_bench.MAIL_MODE in a)
    assert mail[mail.index("--profile") + 1] == "deploy-bench-us"


@pytest.mark.parametrize(
    ("region", "entry"),
    [
        ("eu", "BENCH_ROOT_TOTP_SEED_EU"),
        ("us", "BENCH_ROOT_TOTP_SEED_US"),
        ("asia", "BENCH_ROOT_TOTP_SEED_ASIA"),
    ],
)
def test_seed_entry_names_each_benchs_own_entry(region, entry):
    assert login_bench.seed_entry(region) == entry


# ---- a first link: the rdc config is created ----------


def test_a_missing_regional_config_is_created_before_the_subscription_login():
    runner = FakeRunner()
    login_bench.login(
        ["--region", "us"],
        _env(),
        runner,
        now=lambda: FIXED_NOW,
        sleep=lambda _s: None,
        capture=runner.capture,
        api=FakeApi(),
        config_exists=lambda _c, _e: False,
    )
    argvs = [argv for argv, _e in runner.calls]
    init = argvs[1]
    assert init[0].endswith("/rdc.sh")
    assert init[1:] == [
        "--config",
        "us-bench",
        "config",
        "init",
        "us-bench",
        "--server",
        "https://bench-us." + PRODUCT_DOMAIN,
    ]
    assert argvs[2][1:4] == ["--config", "us-bench", "auth"]


def test_an_existing_config_is_not_initialised():
    """Control: the default fake world has the config, so no init runs."""
    runner = FakeRunner()
    _login(runner)
    assert all("init" not in argv for argv, _e in runner.calls)


def test_the_config_file_is_looked_up_under_xdg_then_home(tmp_path):
    (tmp_path / "rediacc").mkdir()
    (tmp_path / "rediacc" / "us-bench.json").write_text("{}", encoding="utf-8")
    assert login_bench.config_file_exists("us-bench", {"XDG_CONFIG_HOME": str(tmp_path)})
    assert not login_bench.config_file_exists("asia-bench", {"XDG_CONFIG_HOME": str(tmp_path)})
    home = tmp_path / "home"
    (home / ".config" / "rediacc").mkdir(parents=True)
    (home / ".config" / "rediacc" / "asia-bench.json").write_text("{}", encoding="utf-8")
    assert login_bench.config_file_exists("asia-bench", {"HOME": str(home)})


# --------------------------------------------------------------------------- review findings


def test_with_no_home_and_no_xdg_a_stray_relative_config_is_not_read(tmp_path, monkeypatch):
    stray = tmp_path / ".config" / "rediacc"
    stray.mkdir(parents=True)
    (stray / "eu-bench.json").write_text(json.dumps({"remote": {"apiUrl": "https://x"}}))
    monkeypatch.chdir(tmp_path)
    assert login_bench.config_file_exists("eu-bench", {}) is False
    assert login_bench.linked_api_url("eu-bench", {}) is None


def test_control_a_set_home_still_finds_its_config(tmp_path):
    cfg = tmp_path / ".config" / "rediacc"
    cfg.mkdir(parents=True)
    (cfg / "eu-bench.json").write_text(json.dumps({"remote": {"apiUrl": "https://x"}}))
    env = {"HOME": str(tmp_path)}
    assert login_bench.config_file_exists("eu-bench", env) is True
    assert login_bench.linked_api_url("eu-bench", env) == "https://x"


def test_the_d1_reader_prefers_the_bearer_token_over_the_key_pair(monkeypatch):
    monkeypatch.setenv("CLOUDFLARE_API_TOKEN", "tok")
    monkeypatch.setenv("CF_GLOBAL_API_KEY", "k")
    monkeypatch.setenv("CF_EMAIL", "e@example.invalid")
    seen = {}

    class Done:
        returncode = 0
        stdout = '[{"results": []}]'

    def run(*_a, **kw):
        seen.update(kw["env"])
        return Done()

    monkeypatch.setattr(login_bench.subprocess, "run", run)
    login_bench._d1_rows("SELECT 1")
    assert seen["CLOUDFLARE_API_TOKEN"] == "tok"
    assert "CLOUDFLARE_API_KEY" not in seen
    assert "CLOUDFLARE_EMAIL" not in seen


# ---- all regions and the IP-change fan-out (operator ruling 2026-11-29) -------------


class RegionRunner:
    """Records every child; `fail` maps a region to its exit status."""

    def __init__(self, fail: dict[str, int] | None = None):
        self.fail = fail or {}
        self.children: list[str] = []
        self.envs: list[dict[str, str]] = []

    def __call__(self, argv, env):
        argv = list(argv)
        if "--profile" in argv:  # the re-execution under the login profile
            self.children.append(argv[-1])
            self.envs.append(dict(env))
            return self.fail.get(argv[-1], 0)
        region = argv[argv.index("--region") + 1]
        self.children.append(region)
        self.envs.append(dict(env))
        return self.fail.get(region, 0)


def _ips(tmp_path, recorded):
    path = tmp_path / "bench-login" / "ip.json"
    if recorded is not None:
        path.parent.mkdir()
        path.write_text(json.dumps({"ips": recorded}))
    return path


def _main(args, runner, tmp_path, recorded, current):
    path = _ips(tmp_path, recorded)
    rc = login_bench.main(args, runner, lambda: list(current), lambda: str(path))
    return rc, path


def test_all_regions_runs_eu_us_and_asia_and_records_the_ip(tmp_path):
    runner = RegionRunner()
    rc, path = _main(["--all-regions"], runner, tmp_path, None, ["198.51.100.7"])
    assert rc == 0
    assert runner.children == ["eu", "us", "asia"]
    assert all(e.get("BENCH_LOGIN_NO_FANOUT") == "1" for e in runner.envs)
    assert json.loads(path.read_text()) == {"ips": ["198.51.100.7"]}


def test_all_regions_continues_past_a_failure_and_names_it(tmp_path, capsys):
    runner = RegionRunner(fail={"us": 1})
    rc, path = _main(["--all-regions"], runner, tmp_path, ["203.0.113.1"], ["198.51.100.7"])
    assert rc == 1
    assert runner.children == ["eu", "us", "asia"]
    assert "us (exit 1)" in capsys.readouterr().err
    # The address stays unrecorded, so a rerun repeats the fan-out.
    assert json.loads(path.read_text()) == {"ips": ["203.0.113.1"]}


def test_all_regions_takes_no_other_argument(tmp_path):
    runner = RegionRunner()
    rc, _ = _main(["--all-regions", "--region", "us"], runner, tmp_path, None, ["198.51.100.7"])
    assert rc == 2
    assert runner.children == []


def test_a_changed_ip_logs_the_other_two_regions_in(tmp_path, monkeypatch):
    monkeypatch.setenv("REDIACC_BWS_PROFILES", "bench-login-us")
    monkeypatch.delenv("BENCH_LOGIN_NO_FANOUT", raising=False)
    monkeypatch.setattr(login_bench, "login", lambda *_a, **_k: None)
    runner = RegionRunner()
    rc, path = _main(["--region", "us"], runner, tmp_path, ["203.0.113.1"], ["198.51.100.7"])
    assert rc == 0
    assert runner.children == ["eu", "asia"]
    assert json.loads(path.read_text()) == {"ips": ["198.51.100.7"]}


def test_an_unchanged_ip_logs_only_the_asked_region_in(tmp_path, monkeypatch):
    monkeypatch.setenv("REDIACC_BWS_PROFILES", "bench-login-us")
    monkeypatch.delenv("BENCH_LOGIN_NO_FANOUT", raising=False)
    monkeypatch.setattr(login_bench, "login", lambda *_a, **_k: None)
    runner = RegionRunner()
    rc, _ = _main(["--region", "us"], runner, tmp_path, ["198.51.100.7"], ["198.51.100.7"])
    assert rc == 0
    assert runner.children == []


def test_no_record_means_no_fan_out_and_no_record_is_seeded_by_one_region(tmp_path, monkeypatch):
    monkeypatch.setenv("REDIACC_BWS_PROFILES", "bench-login-us")
    monkeypatch.delenv("BENCH_LOGIN_NO_FANOUT", raising=False)
    monkeypatch.setattr(login_bench, "login", lambda *_a, **_k: None)
    runner = RegionRunner()
    rc, path = _main(["--region", "us"], runner, tmp_path, None, ["198.51.100.7"])
    assert rc == 0
    assert runner.children == []
    # One region's login says nothing about the other regions' binding, so no record is written (review cb483b54.2); `--all-regions` seeds it.
    assert not path.exists()


def test_all_regions_seeds_the_record_when_there_is_none(tmp_path, monkeypatch):
    monkeypatch.delenv("REDIACC_BWS_PROFILES", raising=False)
    runner = RegionRunner()
    rc, path = _main(["--all-regions"], runner, tmp_path, None, ["198.51.100.7"])
    assert rc == 0
    assert json.loads(path.read_text()) == {"ips": ["198.51.100.7"]}


def test_the_unbound_run_reexecutes_then_fans_out_from_the_outer_process(tmp_path, monkeypatch):
    """Review cb483b54.3: the production path. Nothing is bound, so the outer process re-executes under the region's login profile, then logs the other regions in itself and records the new address; every child is marked not to fan out."""
    monkeypatch.delenv("REDIACC_BWS_PROFILES", raising=False)
    monkeypatch.delenv("BENCH_LOGIN_NO_FANOUT", raising=False)
    runner = RegionRunner()
    rc, path = _main(["--region", "us"], runner, tmp_path, ["203.0.113.1"], ["198.51.100.7"])
    assert rc == 0
    assert runner.children == ["us", "eu", "asia"]
    assert all(env.get("BENCH_LOGIN_NO_FANOUT") == "1" for env in runner.envs)
    assert json.loads(path.read_text()) == {"ips": ["198.51.100.7"]}


def test_a_failed_fan_out_region_fails_the_run_and_keeps_the_old_record(tmp_path, monkeypatch):
    monkeypatch.setenv("REDIACC_BWS_PROFILES", "bench-login-us")
    monkeypatch.delenv("BENCH_LOGIN_NO_FANOUT", raising=False)
    monkeypatch.setattr(login_bench, "login", lambda *_a, **_k: None)
    runner = RegionRunner(fail={"eu": 1})
    rc, path = _main(["--region", "us"], runner, tmp_path, ["203.0.113.1"], ["198.51.100.7"])
    assert rc == 1
    assert runner.children == ["eu", "asia"]
    assert json.loads(path.read_text()) == {"ips": ["203.0.113.1"]}


def test_a_child_never_fans_out(tmp_path, monkeypatch):
    monkeypatch.setenv("REDIACC_BWS_PROFILES", "bench-login-us")
    monkeypatch.setenv("BENCH_LOGIN_NO_FANOUT", "1")
    monkeypatch.setattr(login_bench, "login", lambda *_a, **_k: None)
    runner = RegionRunner()
    rc, path = _main(["--region", "us"], runner, tmp_path, ["203.0.113.1"], ["198.51.100.7"])
    assert rc == 0
    assert runner.children == []
    assert json.loads(path.read_text()) == {"ips": ["203.0.113.1"]}


def test_a_403_refusal_claims_no_more_than_the_missing_block_marker():
    """cf445e2f.1: is_edge_block knows three markers, so a block page with other text lands here; the message must say what was seen, not that it is the account API itself."""
    text = login_bench._refusal("POST /auth/login", 403, "the bench password was refused")
    assert "no Cloudflare block marker" in text
    assert "from the account API itself" not in text
    assert "not the bench allowlist" in text


def _lock_path(tmp_path):
    return str(tmp_path / "lock-cache" / login_bench.ROOT_LOGIN_LOCK)


def _calls_with(runner, *words):
    """The argv of every child that names all of WORDS."""
    return [argv for argv, _env_ in runner.calls if all(w in argv for w in words)]


def test_a_reusable_token_skips_the_login_but_still_enables_the_store(monkeypatch):
    """63a401a1.1: `auth status` answers 0 on a device whose keyring was emptied by a restart, so a reused token must not skip `vault enable`: step 5 is the one that gives this device the store's key back."""
    monkeypatch.setattr(login_bench, "token_reusable", lambda *_a, **_k: True)
    runner, api = FakeRunner(), FakeApi()
    _login(runner, api=api)
    assert api.calls == []
    assert _calls_with(runner, "auth", "login") == []
    assert _calls_with(runner, "config", "init") == []
    assert _calls_with(runner, "rediacc_ci.ops.bench_access") == []
    assert len(_calls_with(runner, "vault", "enable")) == 1
    assert len(_calls_with(runner, "vault", "status")) == 1
    (enable_argv, enable_env) = runner.captured[0]
    assert enable_argv[enable_argv.index("--machine-secret") + 1] == MS_ID
    assert enable_env[login_bench.MS_ENV] == MS_SECRET
    assert MS_SECRET not in enable_argv
    forced = FakeRunner()
    _login(forced, argv=["--force"], api=FakeApi())
    assert _calls_with(forced, "auth", "login")


def test_a_reusable_token_with_a_failing_vault_enable_fails_the_run(monkeypatch):
    """63a401a1.1: the reuse path reports a store this device cannot open instead of exiting 0."""
    monkeypatch.setattr(login_bench, "token_reusable", lambda *_a, **_k: True)
    with pytest.raises(login_bench.LoginError, match="vault enable") as raised:
        _login(FakeRunner(enable=(1, "boom")), api=FakeApi())
    assert raised.value.rc == 1


def test_a_reusable_token_without_the_enrollment_values_is_refused_before_any_child(monkeypatch):
    monkeypatch.setattr(login_bench, "token_reusable", lambda *_a, **_k: True)
    runner = FakeRunner()
    env = _env()
    del env[login_bench.MS_ENV]
    with pytest.raises(login_bench.LoginError):
        _login(runner, env=env)
    assert runner.calls == []


class _AuthLoginFails(FakeRunner):
    def __call__(self, argv, env):
        self.calls.append((list(argv), dict(env)))
        return 7 if argv[-4:-1] == ["auth", "login", "--server"] else 0


def test_the_totp_window_is_recorded_before_the_cli_step_can_fail(tmp_path):
    """63a401a1.3: TOTP off (the enrolment spends a code) and the CLI step then fails; the lock file already holds the window."""
    with pytest.raises(login_bench.LoginError):
        _enrol_login(FakeApi(challenge=False), runner=_AuthLoginFails())
    with open(_lock_path(tmp_path), encoding="utf-8") as handle:
        windows = json.load(handle)["windows"]
    assert windows[login_bench.seed_key(NEW_SEED)] >= int(FIXED_NOW // totp.STEP)


def test_the_lock_wait_is_bounded_and_names_the_lock_file(tmp_path, monkeypatch):
    """63a401a1.4: control, a holder that never lets go ends the wait with a named error."""
    os.makedirs(tmp_path / "lock-cache")
    holder = os.open(_lock_path(tmp_path), os.O_RDWR | os.O_CREAT, 0o600)
    fcntl.flock(holder, fcntl.LOCK_EX)
    monkeypatch.setattr(login_bench, "LOCK_WAIT_S", 0.3)
    monkeypatch.setattr(login_bench, "LOCK_POLL_S", 0.05)
    try:
        with (
            pytest.raises(login_bench.LoginError, match=login_bench.ROOT_LOGIN_LOCK),
            login_bench.root_login_lock(),
        ):
            pytest.fail("the lock cannot be held while another descriptor holds it")
    finally:
        os.close(holder)


def test_token_reusable_asks_auth_status_and_needs_an_existing_config():
    asked = []

    def capture(argv, _env):
        asked.append(list(argv))
        return 0, ""

    assert not REAL_TOKEN_REUSABLE("eu-bench", _env(), capture, lambda _c, _e: False)
    assert asked == []
    assert REAL_TOKEN_REUSABLE("eu-bench", _env(), capture, lambda _c, _e: True)
    assert asked[0][-2:] == ["auth", "status"]
    assert not REAL_TOKEN_REUSABLE("eu-bench", _env(), lambda *_a: (1, ""), lambda *_a: True)


def test_a_second_run_waits_for_the_lock_and_rechecks_the_token(tmp_path, monkeypatch):
    """Control: without the lock the run starts at once; with it the run waits, then sees the token the first run left."""
    os.makedirs(tmp_path / "lock-cache")
    holder = os.open(_lock_path(tmp_path), os.O_RDWR | os.O_CREAT, 0o600)
    fcntl.flock(holder, fcntl.LOCK_EX)
    checks = []

    def reusable(*_a, **_k):
        checks.append(time.monotonic())
        return True

    monkeypatch.setattr(login_bench, "token_reusable", reusable)
    runner = FakeRunner()
    thread = threading.Thread(target=lambda: _login(runner))
    thread.start()
    thread.join(0.4)
    assert thread.is_alive()
    assert checks == []
    fcntl.flock(holder, fcntl.LOCK_UN)
    os.close(holder)
    thread.join(5)
    assert not thread.is_alive()
    assert len(checks) == 1
    assert _calls_with(runner, "auth", "login") == []


def test_the_same_totp_window_is_never_submitted_twice_from_one_host(tmp_path):
    """Control: a run whose window the previous run already used waits for the next window, and the verified window is recorded."""
    first = FakeApi()
    _login(FakeRunner(), api=first)
    code_1 = next(b["code"] for r, b in first.calls if r == "2fa/verify")
    assert code_1 == totp.code(SEED, at=FIXED_NOW)
    with open(_lock_path(tmp_path), encoding="utf-8") as handle:
        windows = json.load(handle)["windows"]
    assert max(windows.values()) >= int(FIXED_NOW // totp.STEP)
    slept: list[float] = []
    second = FakeApi()
    login_bench.login(
        [],
        _env(),
        FakeRunner(),
        now=lambda: FIXED_NOW,
        sleep=slept.append,
        capture=FakeRunner().capture,
        api=second,
        config_exists=lambda _c, _e: True,
        linked_url=lambda _c, _e: None,
    )
    code_2 = next(b["code"] for r, b in second.calls if r == "2fa/verify")
    left = totp.STEP - (FIXED_NOW % totp.STEP)
    assert slept
    assert slept[0] == left + 0.5
    assert code_2 == totp.code(SEED, at=FIXED_NOW + left + 0.5) != code_1


EU_ORG = "35eb74dc-f9b7-baed-363f-ab09c20f9c71"
AGENT_BENCH_ORG = "5bea9645-0000-4000-8000-000000000000"


def test_the_store_org_comes_from_the_tracked_map():
    assert login_bench.store_org("eu") == EU_ORG
    assert login_bench.store_org("nowhere") is None


def test_an_unreadable_or_malformed_store_map_is_a_named_error(tmp_path, monkeypatch):
    """eed7a99e.1: a missing file or a malformed row must not read as 'pin nothing'."""
    target = tmp_path / "bench-store-orgs.json"

    class Fake:
        def read_text(self, encoding="utf-8"):
            return target.read_text(encoding=encoding)

    monkeypatch.setattr(login_bench.paths, "from_root", lambda *_a: Fake())
    with pytest.raises(login_bench.LoginError, match="unreadable or malformed"):
        login_bench.store_org("eu")
    target.write_text("{not json")
    with pytest.raises(login_bench.LoginError, match="unreadable or malformed"):
        login_bench.store_org("eu")
    target.write_text(json.dumps({"stores": {"eu": {"store_id": "x"}}}))
    with pytest.raises(login_bench.LoginError, match="no org_id"):
        login_bench.store_org("eu")
    assert login_bench.store_org("us") is None


def _auth_login_envs(runner):
    return [env for argv, env in runner.calls if argv[-4:-1] == ["auth", "login", "--server"]]


def test_the_auth_login_child_is_pinned_to_the_org_of_the_store():
    runner = FakeRunner()
    _login(runner)
    assert [e[login_bench.LOGIN_ORG_ENV] for e in _auth_login_envs(runner)] == [EU_ORG]
    others = [env for argv, env in runner.calls if "auth" not in argv]
    assert all(login_bench.LOGIN_ORG_ENV not in e for e in others)


def test_an_inherited_login_org_never_reaches_the_login():
    runner = FakeRunner()
    _login(runner, env=_env(**{login_bench.LOGIN_ORG_ENV: AGENT_BENCH_ORG}))
    assert _auth_login_envs(runner)[0][login_bench.LOGIN_ORG_ENV] == EU_ORG


def test_a_login_that_landed_in_the_agent_org_stops_before_vault_enable(monkeypatch):
    """Control: the server binds a multi-org user to the newest session's org (Agent bench); the token file then names it."""
    monkeypatch.setattr(login_bench, "token_file_org", lambda *_a: AGENT_BENCH_ORG)
    runner = FakeRunner()
    with pytest.raises(login_bench.LoginError, match=AGENT_BENCH_ORG) as raised:
        _login(runner)
    assert raised.value.rc == 1
    assert "vault" not in [a for argv, _e in runner.calls for a in argv]


def test_a_token_bound_to_another_org_is_never_reused(monkeypatch):
    bound = [AGENT_BENCH_ORG]
    monkeypatch.setattr(login_bench, "token_file_org", lambda _c, _e: bound[0])
    args = ("eu-bench", _env(), lambda *_a: (0, ""), lambda *_a: True)
    assert not REAL_TOKEN_REUSABLE(*args, EU_ORG)
    bound[0] = EU_ORG
    assert REAL_TOKEN_REUSABLE(*args, EU_ORG)


def test_token_file_org_reads_the_config_dir_token(tmp_path):
    directory = tmp_path / "rediacc"
    directory.mkdir()
    (directory / "api-token-eu-bench.json").write_text(json.dumps({"orgId": EU_ORG}))
    env = {"XDG_CONFIG_HOME": str(tmp_path)}
    assert REAL_TOKEN_FILE_ORG("eu-bench", env) == EU_ORG
    assert REAL_TOKEN_FILE_ORG("us-bench", env) is None


def test_the_root_login_lock_is_reentrant_in_one_thread():
    with login_bench.root_login_lock() as outer, login_bench.root_login_lock() as inner:
        assert inner is outer


def test_the_root_login_lock_is_reentrant_across_two_copies_of_the_module(tmp_path, monkeypatch):
    """Under `python3 -m` the running login_bench is `__main__` while bench_store imports a second copy; both must share one holder, or the nested lock blocks on its own flock (2026-12-20 hang)."""
    spec = importlib.util.spec_from_file_location("__login_bench_copy__", login_bench.__file__)
    assert spec is not None
    assert spec.loader is not None
    copy = importlib.util.module_from_spec(spec)
    monkeypatch.setitem(sys.modules, spec.name, copy)
    spec.loader.exec_module(copy)
    monkeypatch.setattr(copy, "lock_dir", lambda: str(tmp_path / "lock-cache"))
    assert copy is not login_bench
    done = threading.Event()

    def nested():
        with login_bench.root_login_lock(), copy.root_login_lock():
            done.set()

    worker = threading.Thread(target=nested, daemon=True)
    worker.start()
    worker.join(timeout=10)
    assert done.is_set(), "the second module copy blocked on the lock the first copy holds"


def test_the_entry_point_run_as_main_never_blocks_on_its_own_login_lock(tmp_path, monkeypatch):
    """DEFECT-1 (2026-12-20): `python3 -m rediacc_ci.ops.login_bench` ran the module as `__main__`, a second copy beside the one `bench_store` imports, so the AI-provider seed's `bench_store.sign_in` met an empty `_HOLDER`, skipped the reentrant path and waited on a flock its own process held. The run below is that entry with the subprocess boundary and the seed's sign-in faked: it must return 0, and a blocking flock (nobody else holds the lock here) fails it at once."""
    config_home = tmp_path / "xdg-config"
    (config_home / login_bench.CONFIG_DIR_NAME).mkdir(parents=True)
    pin = login_bench.store_org("eu")
    (config_home / login_bench.CONFIG_DIR_NAME / "eu-bench.json").write_text(
        json.dumps({"remote": {"apiUrl": login_bench.target_for("eu").server}})
    )
    (config_home / login_bench.CONFIG_DIR_NAME / "api-token-eu-bench.json").write_text(
        json.dumps({"orgId": pin})
    )
    for name, value in {**VALUES, **ENROLL}.items():
        monkeypatch.setenv(name, value)
    monkeypatch.setenv("XDG_CONFIG_HOME", str(config_home))
    # Both module copies must lock the same file: the `__main__` copy reads XDG_CACHE_HOME, the imported one is pinned to it.
    monkeypatch.setenv("XDG_CACHE_HOME", str(tmp_path / "xdg-cache"))
    monkeypatch.setattr(login_bench, "lock_dir", lambda: str(tmp_path / "xdg-cache" / "rediacc"))
    monkeypatch.setenv("REDIACC_BWS_PROFILES", bench_preflight.profile_for("login", "eu"))
    monkeypatch.setattr("sys.argv", ["login_bench"])
    # The stored token is reusable (rdc answers 0), so the run is `_enable_store` and the seed; the seed signs in again through bench_store.
    monkeypatch.setattr(login_bench, "token_reusable", REAL_TOKEN_REUSABLE)
    monkeypatch.setattr(login_bench, "token_file_org", REAL_TOKEN_FILE_ORG)
    monkeypatch.setattr(
        subprocess, "run", lambda argv, **_k: subprocess.CompletedProcess(argv, 0, "", "")
    )
    signed_in = []

    def seed(*_a, **_k):
        api = FakeApi()
        bench_store.sign_in(api, VALUES, now=lambda: FIXED_NOW, sleep=lambda _s: None)
        signed_in.append([route for route, _body in api.calls])
        return "unchanged"

    monkeypatch.setattr(login_bench.bench_ai_provider, "seed", seed)
    real_flock = login_bench.fcntl.flock

    def flock(fd, operation):
        if operation & login_bench.fcntl.LOCK_EX and not operation & login_bench.fcntl.LOCK_NB:
            raise AssertionError("a blocking flock on the login lock this process already holds")
        return real_flock(fd, operation)

    monkeypatch.setattr(login_bench.fcntl, "flock", flock)
    with pytest.raises(SystemExit) as exited:
        runpy.run_path(login_bench.__file__, run_name="__main__")
    assert exited.value.code == 0
    assert signed_in == [["login", "2fa/verify"]]
    # The run released the lock: a fresh descriptor takes it without waiting.
    fd = os.open(tmp_path / "xdg-cache" / "rediacc" / login_bench.ROOT_LOGIN_LOCK, os.O_RDWR)
    try:
        real_flock(fd, login_bench.fcntl.LOCK_EX | login_bench.fcntl.LOCK_NB)
    finally:
        os.close(fd)

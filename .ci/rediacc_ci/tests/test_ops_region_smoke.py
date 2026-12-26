"""rediacc_ci.ops.region_smoke: the probe sign-in, store read and baseline comparison, driven by a fake `rdc` so nothing reaches a region."""

from __future__ import annotations

import json
from typing import TYPE_CHECKING

import pytest

from rediacc_ci.ops import region_smoke as rs
from rediacc_ci.well_known import ACCOUNT_DEFAULT_ORIGIN, BENCH_ORIGIN

if TYPE_CHECKING:
    import pathlib

SEED = "JBSWY3DPEHPK3PXP"
VALUES = {
    rs.EMAIL_ENV: "probe@example.invalid",
    rs.PW_ENV: "pw-secret",
    rs.MS_ID_ENV: "ms-id-1",
    rs.MS_ENV: "RM1-secret",
}
SHOWN = json.dumps({"machines": {"a": 1}, "repos": []})


class FakeRdc:
    """Records every argv and env; answers `config show` with SHOWN and every other verb with rc 0."""

    def __init__(self, show: str = SHOWN, fail: str = "") -> None:
        self.calls: list[tuple[list[str], dict[str, str]]] = []
        self.show = show
        self.fail = fail

    def _rc(self, argv) -> int:
        return 1 if self.fail and self.fail in " ".join(argv) else 0

    def run(self, argv, env) -> int:
        self.calls.append((list(argv), dict(env)))
        return self._rc(argv)

    def capture(self, argv, env, merge_stderr=False):
        del merge_stderr
        self.calls.append((list(argv), dict(env)))
        rc = self._rc(argv)
        return rc, (self.show if argv[-2:] == ["config", "show"] else "")

    def verbs(self) -> list[str]:
        return [" ".join(a[3:]) for a, _ in self.calls]


def _smoke(fake: FakeRdc, region: str = "eu", values=VALUES) -> str:
    return rs.smoke(
        region, values, {"PATH": "/bin", "RDC_DEV": "1"}, fake.run, fake.capture, lambda: 1000.0
    )


def test_the_origin_is_the_regions_domain_or_the_bench_origin() -> None:
    assert rs.origin("eu") == ACCOUNT_DEFAULT_ORIGIN
    assert rs.origin("bench") == BENCH_ORIGIN
    with pytest.raises(rs.SmokeError) as err:
        rs.origin("mars")
    assert err.value.rc == 2


def test_the_smoke_runs_init_login_enable_refresh_and_show_in_order() -> None:
    fake = FakeRdc()
    digest = _smoke(fake)
    assert fake.verbs() == [
        "config init region-smoke-eu",
        f"auth login --server {ACCOUNT_DEFAULT_ORIGIN}",
        f"-o json vault enable --machine-secret ms-id-1 --api-url {ACCOUNT_DEFAULT_ORIGIN}",
        "vault refresh",
        "-o json config show",
    ]
    assert digest == rs.canonical_digest(json.loads(SHOWN))


def test_secrets_reach_only_the_children_that_need_them_and_never_argv() -> None:
    fake = FakeRdc()
    _smoke(fake)
    for argv, _env in fake.calls:
        # The secret's id is a public handle and rides argv; the secret itself never does.
        assert not any(v in " ".join(argv) for k, v in VALUES.items() if k != rs.MS_ID_ENV)
    login = next(e for a, e in fake.calls if a[3] == "auth")
    enable = next(e for a, e in fake.calls if "enable" in a)
    assert login[rs.LOGIN_PW_ENV] == "pw-secret"
    assert rs.CLI_MS_ENV not in login
    assert enable[rs.CLI_MS_ENV] == "RM1-secret"
    assert rs.LOGIN_PW_ENV not in enable
    assert all("RDC_DEV" not in e for _a, e in fake.calls)
    assert all(rs.EMAIL_ENV not in e and rs.PW_ENV not in e for _a, e in fake.calls)


def test_a_totp_seed_adds_a_code_to_the_login_child_only() -> None:
    fake = FakeRdc()
    _smoke(fake, values={**VALUES, rs.TOTP_SEED_ENV: SEED})
    login = next(e for a, e in fake.calls if a[3] == "auth")
    assert len(login[rs.LOGIN_TOTP_ENV]) == 6
    assert all(rs.LOGIN_TOTP_ENV not in e for a, e in fake.calls if a[3] != "auth")


@pytest.mark.parametrize(
    ("fail", "named"),
    [
        ("auth login", "auth login"),
        ("vault enable", "vault enable"),
        ("vault refresh", "vault refresh"),
        ("config show", "config show"),
    ],
)
def test_a_failed_step_is_named_and_exits_1(fail: str, named: str) -> None:
    with pytest.raises(rs.SmokeError, match=named) as err:
        _smoke(FakeRdc(fail=fail))
    assert err.value.rc == 1


def test_config_init_that_already_exists_is_not_a_failure() -> None:
    class Exists(FakeRdc):
        def capture(self, argv, env, merge_stderr=False):
            if argv[-3:-1] == ["config", "init"]:
                # The CLI prints this thrown error on stderr: seen only when the caller merges it.
                return 1, ('Config "region-smoke-eu" already exists' if merge_stderr else "")
            return super().capture(argv, env, merge_stderr)

    assert _smoke(Exists())


def test_a_non_json_config_show_is_a_failed_step() -> None:
    with pytest.raises(rs.SmokeError, match="JSON"):
        _smoke(FakeRdc(show="not json"))


def test_the_digest_is_independent_of_key_order_and_changes_with_content() -> None:
    a = rs.canonical_digest({"x": 1, "y": [1, 2]})
    assert a == rs.canonical_digest({"y": [1, 2], "x": 1})
    assert a != rs.canonical_digest({"x": 1, "y": [2, 1]})


def test_values_refuse_a_missing_entry_and_the_placeholder() -> None:
    with pytest.raises(rs.SmokeError, match=rs.PW_ENV) as err:
        rs.read_values({rs.EMAIL_ENV: "e", rs.MS_ID_ENV: "i", rs.MS_ENV: "m"})
    assert err.value.rc == 2
    with pytest.raises(rs.SmokeError, match="placeholder"):
        rs.read_values({**VALUES, rs.EMAIL_ENV: rs.PLACEHOLDER})
    assert rs.TOTP_SEED_ENV not in rs.read_values(VALUES)


def test_a_bad_totp_seed_is_refused_before_any_step() -> None:
    with pytest.raises(rs.SmokeError, match=rs.TOTP_SEED_ENV):
        rs.read_values({**VALUES, rs.TOTP_SEED_ENV: "not base32 !!"})


def test_arguments_are_refused_with_rc_2() -> None:
    for argv in ([], ["--region"], ["--region", "mars"], ["--region", "eu", "--bogus"]):
        with pytest.raises(rs.SmokeError) as err:
            rs.parse_args(argv)
        assert err.value.rc == 2, argv
    assert rs.parse_args(["--region", "eu", "--record-baseline"]) == ("eu", True, None)


def _main(argv, fake: FakeRdc, monkeypatch) -> int:
    monkeypatch.setenv("REDIACC_BWS_PROFILES", rs.profile_for("bench"))
    for name, value in VALUES.items():
        monkeypatch.setenv(name, value)
    monkeypatch.delenv(rs.TOTP_SEED_ENV, raising=False)
    return rs.main(argv, fake.run, fake.capture)


def test_record_then_compare_passes_and_a_changed_store_exits_3(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    base = tmp_path / "eu.json"
    args = ["--region", "bench", "--baseline", str(base)]
    assert _main([*args, "--record-baseline"], FakeRdc(), monkeypatch) == 0
    assert json.loads(base.read_text())["sha256"] == rs.canonical_digest(json.loads(SHOWN))
    assert _main(args, FakeRdc(), monkeypatch) == 0
    changed = FakeRdc(show=json.dumps({"machines": {"a": 2}}))
    assert _main(args, changed, monkeypatch) == 3


def test_a_missing_baseline_is_a_refusal_before_any_rdc_call(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake = FakeRdc()
    rc = _main(["--region", "eu", "--baseline", str(tmp_path / "none.json")], fake, monkeypatch)
    assert rc == 2
    assert fake.calls == []


def test_a_baseline_of_another_region_is_refused(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    base = tmp_path / "b.json"
    rs.write_baseline(base, "us", "00")
    assert _main(["--region", "bench", "--baseline", str(base)], FakeRdc(), monkeypatch) == 2


def test_main_without_the_profile_re_executes_under_it(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("REDIACC_BWS_PROFILES", raising=False)
    fake = FakeRdc()
    base = tmp_path / "eu.json"
    rc = rs.main(["--region", "bench", "--baseline", str(base), "--record-baseline"], fake.run)
    assert rc == 0
    argv = fake.calls[0][0]
    assert argv[1:6] == [
        "-m",
        "rediacc_ci.core.bws_env",
        "exec",
        "--profile",
        rs.profile_for("bench"),
    ]
    assert argv[-5:] == ["--region", "bench", "--baseline", str(base), "--record-baseline"]


def test_a_region_without_a_declared_profile_is_refused_naming_it(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    fake = FakeRdc()
    rc = _main(
        ["--region", "eu", "--baseline", str(tmp_path / "eu.json"), "--record-baseline"],
        fake,
        monkeypatch,
    )
    assert rc == 2
    assert fake.calls == []
    assert "region-smoke-eu" in capsys.readouterr().err


def test_the_missing_profile_is_refused_before_the_missing_baseline(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """A compare run of an undeclared region with no baseline names the profile, the docstring's step 1."""
    fake = FakeRdc()
    rc = _main(["--region", "eu", "--baseline", str(tmp_path / "none.json")], fake, monkeypatch)
    err = capsys.readouterr().err
    assert rc == 2
    assert "region-smoke-eu" in err
    assert "no readable baseline" not in err


def test_the_bench_profile_is_declared_and_the_declared_set_is_read_from_the_supply_file() -> None:
    assert rs.profile_for("bench") in rs.declared_profiles()
    assert rs.profile_for("mars") not in rs.declared_profiles()


def _bound_locals(profile: str) -> dict[str, str]:
    """LOCAL -> STORE for every spec a declared profile binds (required and optional)."""
    path = rs.paths.repo_root().joinpath(*rs.SUPPLY_REL)
    supply = json.loads(path.read_text(encoding="utf-8"))["consumers"][profile]
    out: dict[str, str] = {}
    for spec in [*supply["required"], *supply.get("optional", [])]:
        store, _, local = spec.partition(">")
        out[(local or store).strip()] = store.strip()
    return out


def test_the_bench_profile_binds_every_name_the_smoke_requires() -> None:
    """Red once: the profile bound REDIACC_SMOKE_MASTER_PASSWORD and no machine-secret pair, so a bench smoke refused at its value check (operator ruling ASKED:2026-11-24T13:43Z: one shared machine secret)."""
    bound = _bound_locals(rs.profile_for("bench"))
    assert set(rs.REQUIRED_NAMES) <= set(bound)
    assert bound[rs.MS_ENV] == "REDIACC_MACHINE_SECRET"
    assert bound[rs.MS_ID_ENV] == "REDIACC_MACHINE_SECRET_ID_BENCH_EU"
    assert "REDIACC_SMOKE_MASTER_PASSWORD" not in bound


def test_a_failing_remote_enable_with_a_partial_phrase_is_a_failed_step() -> None:
    """4f1397c0.3: only the CLI's already-linked message excuses a non-zero enable."""

    class Enable(FakeRdc):
        text = ""

        def capture(self, argv, env, merge_stderr=False):
            if "enable" in argv:
                return 1, self.text
            return super().capture(argv, env, merge_stderr)

    partial = Enable()
    partial.text = "token refused: this device can open it later"
    with pytest.raises(rs.SmokeError, match="vault enable"):
        _smoke(partial)
    linked = Enable()
    linked.text = 'Config "x" is already linked to remote storage and this device can open it, so'
    assert _smoke(linked)


def test_a_failing_remote_enable_names_the_clis_own_error() -> None:
    """Red once: a refused enable printed only `vault enable failed (exit 2)`, hiding the server's team-scope refusal measured on bench 2026-11-24."""
    said = "This enroll token's team scope does not cover the machine secret's scope"
    envelope = json.dumps(
        {"success": False, "errors": [{"code": "VALIDATION_ERROR", "message": said}]}
    )

    class Enable(FakeRdc):
        def capture(self, argv, env, merge_stderr=False):
            if "enable" in argv:
                return 2, "-> Starting CLI (config x)\n" + envelope
            return super().capture(argv, env, merge_stderr)

    with pytest.raises(rs.SmokeError) as err:
        _smoke(Enable())
    assert said in str(err.value)


def test_a_log_line_with_a_brace_before_the_envelope_still_names_the_error() -> None:
    said = "the enroll token is expired"
    envelope = json.dumps({"success": False, "errors": [{"code": "X", "message": said}]})
    out = "-> retry {attempt 2} of 3\n" + envelope
    assert rs.cli_error_messages(out) == [said]


def test_control_a_non_envelope_enable_failure_carries_no_output() -> None:
    """Control: plain output (which can hold config content) never reaches the error text."""

    class Enable(FakeRdc):
        def capture(self, argv, env, merge_stderr=False):
            if "enable" in argv:
                return 1, "machines: SECRET-CONTENT"
            return super().capture(argv, env, merge_stderr)

    with pytest.raises(rs.SmokeError) as err:
        _smoke(Enable())
    assert str(err.value) == "vault enable failed (exit 1)"


def test_the_capture_merges_stderr_only_when_asked() -> None:
    """4f1397c0.2: the real subprocess path, with a child that writes to stderr."""
    argv = ["sh", "-c", "echo oops >&2; exit 1"]
    assert rs._subprocess_capture(argv, {}, merge_stderr=True) == (1, "oops\n")
    assert rs._subprocess_capture(argv, {}) == (1, "")


def test_a_non_json_config_show_error_does_not_carry_the_output() -> None:
    """4f1397c0.1: the config content never reaches the error text."""
    with pytest.raises(rs.SmokeError) as err:
        _smoke(FakeRdc(show="machines: SECRET-CONTENT"))
    assert "SECRET-CONTENT" not in str(err.value)

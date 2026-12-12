"""rediacc_ci.ops.bench_ai_provider with a fake rdc: the API key preferred over the sign-in token, a placeholder never seeded, replaced on a change and left alone when unchanged, bench-only, the credential only on stdin; the agent org store seeded beside the CLI config; and the smoke verb over a fake transport."""

import dataclasses
import hashlib
import json
import subprocess

import pytest

from rediacc_ci import paths
from rediacc_ci.core import regions as region_reader
from rediacc_ci.ops import bench_ai_provider as sut
from rediacc_ci.ops import login_bench
from rediacc_ci.well_known import ACCOUNT_DEFAULT_ORIGIN

API_KEY = "sk-ant-api03-SECRET-KEY-VALUE-0123456789"
TOKEN = "sk-ant-oat01-SECRET-VALUE-0123456789"
CODE = "RC1-0123ABCD-4567EFGH-89JKMNPQ-RSTVWXYZ"
AGENT_ORG = "33333333-cccc-4ccc-8ccc-000000000003"
AGENT_STORE = "dc140240-b7c7-435d-95d3-55857a56a0f3"
REAL_SEED_AGENT_STORE = sut.seed_agent_store


@pytest.fixture(autouse=True, name="agent_seeds")
def _agent_seeds(monkeypatch):
    """The agent-store half `seed` ends with, recorded instead of run (its own tests call REAL_SEED_AGENT_STORE)."""
    calls = []

    def fake(target, env, **kw):
        calls.append((target, env, kw))
        return "unchanged"

    monkeypatch.setattr(sut, "seed_agent_store", fake)
    return calls


class FakeRdc:
    """`config field get --digest` and `config field set` over an in-memory map of pointer -> value."""

    def __init__(self, stored=None):
        self.stored = dict(stored or {})
        self.calls = []

    def __call__(self, argv, env, stdin):
        self.calls.append((list(argv), dict(env), stdin))
        pointer = argv[argv.index("--pointer") + 1]
        if "get" in argv:
            if pointer not in self.stored:
                return sut.POINTER_ABSENT_RC, ""
            body = {"data": {"pointer": pointer, "digest": sut.digest(self.stored[pointer])}}
            return 0, json.dumps(body)
        new = argv[argv.index("--new") + 1]
        self.stored[pointer] = json.loads(stdin) if new == "-" else new
        return 0, ""

    def writes(self):
        return [c for c in self.calls if "set" in c[0]]


def test_the_absent_pointer_code_is_the_clis_invalid_arguments_exit():
    """Review 4cc7070e.1: FakeRdc takes the absent code from the constant under test, so the constant is pinned to the CLI's own EXIT_CODES here."""
    source = paths.from_root("packages", "cli", "src", "types", "index.ts").read_text(
        encoding="utf-8"
    )
    assert "INVALID_ARGUMENTS: %d," % sut.POINTER_ABSENT_RC in source


def _production_origin(region):
    """A region's production origin, read from regions.json rather than spelled here."""
    return "https://" + next(r["domain"] for r in region_reader.rows() if r["id"] == region)


def _env(**extra):
    return {"PATH": "/usr/bin", sut.API_KEY_ENV: API_KEY, "RDC_DEV": "1", **extra}


def _assert_no_secret_outside_stdin(rdc, *secrets):
    for argv, env, _ in rdc.calls:
        for secret in secrets:
            assert secret not in " ".join(argv)
            assert secret not in env.values()
        assert "RDC_DEV" not in env
        assert sut.API_KEY_ENV not in env
        assert sut.SIGN_IN_ENV not in env


def test_the_api_key_is_preferred_and_sent_as_x_api_key_on_stdin_only():
    rdc = FakeRdc()
    assert (
        sut.seed(login_bench.target_for("eu"), _env(**{sut.SIGN_IN_ENV: TOKEN}), rdc) == "created"
    )
    writes = rdc.writes()
    assert [w[0][w[0].index("--pointer") + 1] for w in writes] == [
        sut.PROVIDER_POINTER,
        sut.DEFAULT_POINTER,
    ]
    sent = json.loads(writes[0][2])
    assert sent["key"] == API_KEY
    assert sent["authScheme"] == "x-api-key"
    assert "headers" not in sent
    assert writes[0][0][-2:] == ["--new", "-"]
    assert all(w[0][2] == "eu-bench" for w in writes)
    _assert_no_secret_outside_stdin(rdc, API_KEY, TOKEN)


@pytest.mark.parametrize("placeholder", sorted(sut.PLACEHOLDERS))
def test_a_placeholder_key_falls_back_to_the_token_with_a_warning(placeholder, capsys):
    rdc = FakeRdc()
    env = _env(**{sut.API_KEY_ENV: placeholder, sut.SIGN_IN_ENV: TOKEN})
    assert sut.seed(login_bench.target_for("eu"), env, rdc) == "created"
    sent = json.loads(rdc.writes()[0][2])
    assert sent["key"] == TOKEN
    assert sent["authScheme"] == "bearer"
    assert sent["headers"] == {"anthropic-beta": sut.OAUTH_BETA}
    err = capsys.readouterr().err
    assert sut.API_KEY_ENV in err
    assert "falling back" in err
    assert placeholder not in json.dumps(sent)


def test_the_placeholders_include_login_benchs_own():
    assert login_bench.PLACEHOLDER in sut.PLACEHOLDERS


def test_an_absent_key_falls_back_to_the_token():
    rdc = FakeRdc()
    env = {"PATH": "/usr/bin", sut.SIGN_IN_ENV: TOKEN}
    sut.seed(login_bench.target_for("eu"), env, rdc)
    assert json.loads(rdc.writes()[0][2])["authScheme"] == "bearer"


def test_both_unset_or_placeholders_skip():
    rdc = FakeRdc()
    target = login_bench.target_for("eu")
    assert sut.seed(target, {"PATH": "/usr/bin"}, rdc) == "skipped"
    both = {sut.API_KEY_ENV: login_bench.PLACEHOLDER, sut.SIGN_IN_ENV: login_bench.PLACEHOLDER}
    assert sut.seed(target, {"PATH": "/usr/bin", **both}, rdc) == "skipped"
    assert rdc.calls == []


def test_a_changed_credential_replaces_the_stored_profile():
    """The bench config holds the sign-in-token profile; the store now holds an API key."""
    rdc = FakeRdc(
        stored={
            sut.PROVIDER_POINTER: sut.profile(TOKEN, "bearer"),
            sut.DEFAULT_POINTER: sut.PROVIDER_NAME,
        }
    )
    assert sut.seed(login_bench.target_for("eu"), _env(), rdc) == "replaced"
    writes = rdc.writes()
    assert len(writes) == 1
    assert writes[0][0][writes[0][0].index("--pointer") + 1] == sut.PROVIDER_POINTER
    assert rdc.stored[sut.PROVIDER_POINTER] == sut.profile(API_KEY)
    _assert_no_secret_outside_stdin(rdc, API_KEY, TOKEN)


def test_a_rotated_key_replaces_and_an_unchanged_one_writes_nothing():
    target = login_bench.target_for("us")
    rdc = FakeRdc()
    assert sut.seed(target, _env(), rdc) == "created"
    rdc.calls.clear()
    assert sut.seed(target, _env(), rdc) == "unchanged"
    assert rdc.writes() == []
    rotated = API_KEY + "-ROTATED"
    assert sut.seed(target, _env(**{sut.API_KEY_ENV: rotated}), rdc) == "replaced"
    assert rdc.stored[sut.PROVIDER_POINTER]["key"] == rotated
    assert all(w[0][2] == "us-bench" for w in rdc.writes())


def test_the_digest_matches_the_cli_canonical_form():
    """The value packages/cli `config field get --digest` printed for this profile (measured 2026-11-29 on a scratch config)."""
    probe = {
        "format": "anthropic-messages",
        "baseURL": "https://x/v1",
        "key": "K",
        "authScheme": "x-api-key",
        "model": "m",
        "capabilities": {
            "tools": True,
            "streaming": True,
            "parallelToolCalls": True,
            "vision": True,
        },
    }
    assert sut.digest(probe) == "1750a046b4ed3ec8c4435a4083471b9a0e0300ed600d1bcad479ee3ae14fc1c8"
    assert sut.digest("FAKE-TWO") == hashlib.sha256(b'"FAKE-TWO"').hexdigest()
    assert sut.canonical_json(None) == "@null"


def test_a_failed_read_is_never_taken_for_an_absent_provider():
    """Review f01bc005.1: a get that fails for another reason (network, auth) must not make seed overwrite a provider the config already holds."""

    class Flaky(FakeRdc):
        def __call__(self, argv, env, stdin):
            if "get" in argv:
                self.calls.append((list(argv), dict(env), stdin))
                return 6, ""
            return super().__call__(argv, env, stdin)

    rdc = Flaky(stored={sut.PROVIDER_POINTER: sut.profile(TOKEN, "bearer")})
    with pytest.raises(login_bench.LoginError, match=r"reading .* failed"):
        sut.seed(login_bench.target_for("eu"), _env(), rdc)
    assert rdc.writes() == []


def test_a_read_with_no_digest_writes_nothing():
    def garbled(argv, _env, _stdin):
        return (0, "not json") if "get" in argv else (0, "")

    with pytest.raises(login_bench.LoginError, match="no digest"):
        sut.seed(login_bench.target_for("eu"), _env(), garbled)


@pytest.mark.parametrize(
    "server",
    ["https://account.rediacc.com", ACCOUNT_DEFAULT_ORIGIN, "https://bench.rediacc.cloud"],
)
def test_production_and_other_targets_are_refused(server):
    rdc = FakeRdc()
    bad = login_bench.Target("eu", server, "rediacc", None, None)
    with pytest.raises(login_bench.LoginError) as err:
        sut.seed(bad, _env(), rdc)
    assert err.value.rc == 2
    with pytest.raises(login_bench.LoginError) as smoke_err:
        sut.smoke(bad, _env(), rdc)
    assert smoke_err.value.rc == 2
    assert rdc.calls == []
    assert API_KEY not in str(err.value)


@pytest.mark.parametrize("argv", [["--server", ACCOUNT_DEFAULT_ORIGIN], ["--config", "rediacc"]])
def test_main_refuses_a_production_target_before_any_read(argv, monkeypatch):
    monkeypatch.setattr(sut, "_reexec", lambda *_: pytest.fail("re-exec before the refusal"))
    assert sut.main(argv) == 2
    assert sut.main(["smoke", *argv]) == 2


def test_a_failed_write_names_no_secret(capsys):
    def failing(argv, _env, _stdin):
        return (sut.POINTER_ABSENT_RC, "") if "get" in argv else (3, API_KEY)

    with pytest.raises(login_bench.LoginError) as err:
        sut.seed(login_bench.target_for("eu"), _env(), failing)
    assert API_KEY not in str(err.value)
    assert API_KEY not in capsys.readouterr().err


# The smoke verb.


def _verdict(**fields):
    base = {
        "ok": True,
        "latencyMs": 812,
        "observed": {"tools": True, "streaming": True},
        "profile": "anthropic",
        "model": sut.MODEL,
        "authScheme": "x-api-key",
    }
    return json.dumps({**base, **fields})


class FakeSmoke:
    def __init__(self, rc, out):
        self.rc, self.out, self.calls = rc, out, []

    def __call__(self, argv, env, stdin):
        self.calls.append((list(argv), dict(env), stdin))
        return self.rc, self.out


def test_smoke_pass_prints_status_latency_and_capability(capsys):
    fake = FakeSmoke(0, "noise\n" + _verdict())
    assert sut.smoke(login_bench.target_for("eu"), _env(**{sut.SIGN_IN_ENV: TOKEN}), fake) == 0
    err = capsys.readouterr().err
    assert "PASS" in err
    assert "812 ms" in err
    assert "tools yes" in err
    assert "streaming yes" in err
    argv, env, stdin = fake.calls[0]
    assert argv[-1].endswith("bench-ai-smoke.ts")
    assert env["REDIACC_CONFIG"] == "eu-bench"
    assert stdin is None
    assert sut.API_KEY_ENV not in env
    assert sut.SIGN_IN_ENV not in env
    assert "RDC_DEV" not in env
    assert API_KEY not in err


def test_smoke_auth_error_is_reported_with_its_status_and_redacted(capsys):
    """A provider message that quoted the key (a fake that misbehaves on purpose) still prints no key."""
    out = _verdict(
        ok=False,
        reason="provider-error",
        status=401,
        message="invalid x-api-key " + API_KEY,
        observed={"tools": False, "streaming": False},
    )
    assert sut.smoke(login_bench.target_for("eu"), _env(), FakeSmoke(1, out)) == 1
    err = capsys.readouterr().err
    assert "FAIL" in err
    assert "HTTP 401" in err
    assert "provider-error" in err
    assert "invalid x-api-key" in err
    assert API_KEY not in err
    assert "<redacted>" in err


def test_smoke_rate_limit_names_429(capsys):
    out = _verdict(ok=False, reason="provider-error", status=429, message="rate_limit_error")
    assert sut.smoke(login_bench.target_for("eu"), _env(), FakeSmoke(1, out)) == 1
    assert "HTTP 429" in capsys.readouterr().err


def test_smoke_with_no_profile_says_so():
    out = json.dumps({"ok": False, "reason": "no-profile", "profile": None})
    with pytest.raises(login_bench.LoginError, match="holds no AI profile"):
        sut.smoke(login_bench.target_for("eu"), _env(), FakeSmoke(2, out))


def test_a_crashed_smoke_is_a_clean_error_with_a_redacted_tail():
    out = "\n" + sut.STDERR_MARK + "TypeError: boom near " + API_KEY
    with pytest.raises(login_bench.LoginError) as err:
        sut.smoke(login_bench.target_for("eu"), _env(), FakeSmoke(3, out))
    assert "no verdict (exit 3)" in str(err.value)
    assert "boom" in str(err.value)
    assert API_KEY not in str(err.value)


def test_smoke_exec_relays_stderr_only_on_a_crash(monkeypatch):
    def fake_run(argv, **_kwargs):
        rc = int(argv[-1])
        return subprocess.CompletedProcess(argv, rc, stdout="{}", stderr="the sdk dump")

    monkeypatch.setattr(sut.subprocess, "run", fake_run)
    assert sut._smoke_exec(["x", "1"], {}, None) == (1, "{}")
    rc, out = sut._smoke_exec(["x", "3"], {}, None)
    assert rc == 3
    assert sut.STDERR_MARK in out
    assert "the sdk dump" in out


def test_a_key_straddling_the_stderr_cut_leaves_no_fragment():
    """Review 4323c938.1: the capture is redacted before its tail is cut, so a cut never leaves a key fragment too short to match."""
    filler = "x" * (2000 - 10)
    out = "\n" + sut.STDERR_MARK + "dump " + API_KEY + filler
    with pytest.raises(login_bench.LoginError) as err:
        sut.smoke(login_bench.target_for("eu"), _env(), FakeSmoke(3, out))
    for size in range(8, len(API_KEY)):
        assert API_KEY[-size:] not in str(err.value)


def test_smoke_exec_hands_back_the_whole_stderr_for_redaction(monkeypatch):
    big = "y" * 5000

    def fake_run(argv, **_kwargs):
        return subprocess.CompletedProcess(argv, 3, stdout="", stderr=big)

    monkeypatch.setattr(sut.subprocess, "run", fake_run)
    _rc, out = sut._smoke_exec(["x"], {}, None)
    assert out.endswith(big)


def test_a_target_from_login_bench_run_as_main_is_still_a_bench():
    """login:bench runs login_bench as __main__, so its Target is a second class; the bench check compares fields (us and asia refused on 2026-11-29)."""
    real = login_bench.target_for("us")
    twin_cls = dataclasses.make_dataclass(
        "Target", [f.name for f in dataclasses.fields(real)], frozen=True
    )
    twin = twin_cls(**dataclasses.asdict(real))
    assert twin != real
    sut._require_bench(twin)
    with pytest.raises(login_bench.LoginError, match="refuses"):
        sut._require_bench(
            twin_cls(**{**dataclasses.asdict(real), "server": _production_origin("us")})
        )


MISMATCH = "Error: this device's login is tied to another network address"


def test_an_ip_mismatch_on_the_read_names_the_all_regions_remedy():
    def run(*_args):
        return 1, MISMATCH

    with pytest.raises(login_bench.LoginError) as err:
        sut.seed(login_bench.target_for("us"), _env(), run)
    assert login_bench.REMEDY_ALL in str(err.value)


def test_an_ip_mismatch_on_the_write_names_the_all_regions_remedy():
    class Rdc(FakeRdc):
        def __call__(self, argv, env, stdin):
            if "set" in argv:
                return 1, MISMATCH
            return super().__call__(argv, env, stdin)

    with pytest.raises(login_bench.LoginError) as err:
        sut.seed(login_bench.target_for("asia"), _env(), Rdc())
    assert login_bench.REMEDY_ALL in str(err.value)


def test_an_ip_mismatch_in_the_smoke_names_the_all_regions_remedy():
    def run(*_args):
        return 1, MISMATCH

    with pytest.raises(login_bench.LoginError) as err:
        sut.smoke(login_bench.target_for("us"), _env(), run)
    assert login_bench.REMEDY_ALL in str(err.value)


def test_an_unrelated_failure_gets_no_remedy_hint():
    def run(*_args):
        return 1, "boom"

    with pytest.raises(login_bench.LoginError) as err:
        sut.seed(login_bench.target_for("us"), _env(), run)
    assert login_bench.REMEDY_ALL not in str(err.value)


# ── the agent org store (bench crawl 2026-12-01: AI_PROFILE_UNRESOLVED in "Agent bench") ──


class FakeAccount:
    """`GET /configs/store-info?orgId=` of the bench account, recorded."""

    def __init__(self, stores=None):
        self.stores = {AGENT_ORG: AGENT_STORE} if stores is None else stores
        self.cookies = {"access_token": "at-xyz", "refresh_token": "rt-xyz"}
        self.requests = []
        # The session is already bound to the agent org, so `bench_store.bind_org` posts no switch; a poster with no org_id is refused there.
        self.org_id = AGENT_ORG

    def get(self, route):
        self.requests.append(("GET", route))
        org = route.rsplit("orgId=", 1)[-1]
        store = self.stores.get(org)
        return 200, {"configured": store is not None, "storeId": store}

    def post(self, route, _body=None):
        raise AssertionError("the agent seed posts nothing itself: %s" % route)


class FakeChild:
    """bench-store-ai-seed.ts: records (argv, env, stdin) and answers one outcome line."""

    def __init__(self, rc=0, out='{"outcome":"created","store":"dc140240","config":"b58c2f1a"}\n'):
        self.rc, self.out, self.calls = rc, out, []

    def __call__(self, argv, env, stdin):
        self.calls.append((list(argv), dict(env), stdin))
        return self.rc, self.out


def _state(tmp_path, region="eu"):
    (tmp_path / ("%s.json" % region)).write_text(
        json.dumps({"orgId": AGENT_ORG, "orgName": "Agent bench", "store": AGENT_STORE[:8]})
    )
    return str(tmp_path)


def test_seed_also_seeds_the_agent_org_store(agent_seeds):
    rdc = FakeRdc()
    env = _env()
    assert sut.seed(login_bench.target_for("eu"), env, rdc) == "created"
    ((target, passed, _kw),) = agent_seeds
    assert target.region == "eu"
    assert passed is env


def test_a_skipped_seed_does_not_open_the_agent_store(agent_seeds):
    assert sut.seed(login_bench.target_for("eu"), {"PATH": "/usr/bin"}, FakeRdc()) == "skipped"
    assert agent_seeds == []


def test_the_agent_store_gets_the_same_profile_on_stdin_and_the_code_in_its_env(tmp_path):
    child, account = FakeChild(), FakeAccount()
    env = _env(BENCH_STORE_RECOVERY_CODE=CODE.lower())
    outcome = REAL_SEED_AGENT_STORE(
        login_bench.target_for("eu"), env, run=child, account=account, directory=_state(tmp_path)
    )
    assert outcome == "created"
    ((argv, child_env, stdin),) = child.calls
    assert argv[-1].endswith("bench-store-ai-seed.ts")
    sent = json.loads(stdin)
    assert sent == {"name": sut.PROVIDER_NAME, "profile": sut.profile(API_KEY)}
    assert child_env["BENCH_STORE_ID"] == AGENT_STORE
    assert child_env["BENCH_STORE_ORIGIN"] == login_bench.target_for("eu").server
    assert child_env["BENCH_STORE_COOKIES"] == "access_token=at-xyz; refresh_token=rt-xyz"
    # The code reaches the child canonical, in its environment only; the key on stdin only.
    assert child_env["BENCH_STORE_RECOVERY_CODE"] == CODE
    assert API_KEY not in " ".join(argv)
    assert API_KEY not in child_env.values()
    assert CODE not in " ".join(argv)
    assert sut.API_KEY_ENV not in child_env
    assert "RDC_DEV" not in child_env
    assert account.requests == [("GET", "/account/api/v1/configs/store-info?orgId=" + AGENT_ORG)]


def test_a_code_passed_in_wins_over_the_bound_one(tmp_path):
    child = FakeChild(out='{"outcome":"unchanged"}')
    env = _env(BENCH_STORE_RECOVERY_CODE="RC1-ZZZZZZZZ-YYYYYYYY-XXXXXXXX-WWWWWWWW")
    assert (
        REAL_SEED_AGENT_STORE(
            login_bench.target_for("eu"),
            env,
            run=child,
            account=FakeAccount(),
            code=CODE,
            directory=_state(tmp_path),
        )
        == "unchanged"
    )
    assert child.calls[0][1]["BENCH_STORE_RECOVERY_CODE"] == CODE


def test_no_recorded_agent_org_or_no_code_skips_without_a_child(tmp_path):
    child = FakeChild()
    target = login_bench.target_for("eu")
    assert (
        REAL_SEED_AGENT_STORE(
            target,
            _env(BENCH_STORE_RECOVERY_CODE=CODE),
            run=child,
            account=FakeAccount(),
            directory=str(tmp_path),
        )
        == "skipped"
    )
    assert (
        REAL_SEED_AGENT_STORE(
            target, _env(), run=child, account=FakeAccount(), directory=_state(tmp_path)
        )
        == "skipped"
    )
    assert child.calls == []


def test_a_failed_agent_seed_raises_and_names_no_secret(tmp_path):
    child = FakeChild(rc=1, out="")
    with pytest.raises(login_bench.LoginError) as err:
        REAL_SEED_AGENT_STORE(
            login_bench.target_for("eu"),
            _env(BENCH_STORE_RECOVERY_CODE=CODE),
            run=child,
            account=FakeAccount(),
            directory=_state(tmp_path),
        )
    assert "dc140240" in str(err.value)
    assert API_KEY not in str(err.value)
    assert CODE not in str(err.value)


def test_an_answer_with_no_outcome_is_a_failure(tmp_path):
    with pytest.raises(login_bench.LoginError):
        REAL_SEED_AGENT_STORE(
            login_bench.target_for("eu"),
            _env(BENCH_STORE_RECOVERY_CODE=CODE),
            run=FakeChild(out='{"store":"dc140240"}'),
            account=FakeAccount(),
            directory=_state(tmp_path),
        )


def test_an_agent_org_without_a_store_says_provision(tmp_path):
    with pytest.raises(login_bench.LoginError, match="bench_store provision"):
        REAL_SEED_AGENT_STORE(
            login_bench.target_for("eu"),
            _env(BENCH_STORE_RECOVERY_CODE=CODE),
            run=FakeChild(),
            account=FakeAccount(stores={}),
            directory=_state(tmp_path),
        )


def test_the_agent_seed_refuses_a_target_that_is_not_a_bench(tmp_path):
    target = dataclasses.replace(login_bench.target_for("eu"), server=ACCOUNT_DEFAULT_ORIGIN)
    with pytest.raises(login_bench.LoginError) as err:
        REAL_SEED_AGENT_STORE(
            target, _env(), run=FakeChild(), account=FakeAccount(), directory=_state(tmp_path)
        )
    assert err.value.rc == 2


def test_the_agent_seed_script_exists_where_the_child_runs_it():
    script = paths.from_root(*sut.E2E_PARTS, *sut.AGENT_SEED_SCRIPT)
    assert script.is_file()
    assert "BENCH_STORE_RECOVERY_CODE" in script.read_text(encoding="utf-8")


def test_an_unset_credential_skips_with_a_warning_and_no_child(tmp_path, monkeypatch):
    """Review dc7dbaf9.1/.2: the documented warning is printed and no child runs."""
    warnings: list[str] = []
    monkeypatch.setattr(sut.log, "warn", warnings.append)
    child = FakeChild()
    env = {"PATH": "/usr/bin", "RDC_DEV": "1", "BENCH_STORE_RECOVERY_CODE": CODE}
    assert (
        REAL_SEED_AGENT_STORE(
            login_bench.target_for("eu"),
            env,
            run=child,
            account=FakeAccount(),
            directory=_state(tmp_path),
        )
        == "skipped"
    )
    assert child.calls == []
    assert len(warnings) == 1
    assert sut.API_KEY_ENV in warnings[0]


@pytest.mark.parametrize("outcome", ["[1]", '{"a": 1}'])
def test_an_unhashable_outcome_is_a_login_error_not_a_crash(tmp_path, outcome):
    """Review dc7dbaf9.3: a list or object outcome must not raise TypeError."""
    with pytest.raises(login_bench.LoginError):
        REAL_SEED_AGENT_STORE(
            login_bench.target_for("eu"),
            _env(BENCH_STORE_RECOVERY_CODE=CODE),
            run=FakeChild(out='{"outcome": %s}' % outcome),
            account=FakeAccount(),
            directory=_state(tmp_path),
        )

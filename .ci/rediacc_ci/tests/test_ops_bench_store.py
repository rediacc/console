"""rediacc_ci.ops.bench_store with a fake account, fake bws and fake Playwright edges: the code is never printed, a dry run writes nothing, an existing store is never touched or deleted, and status only reads."""

import base64
import fcntl
import json
import os
import re
import subprocess
import threading
from typing import TYPE_CHECKING, Any

import pytest

from rediacc_ci.ops import bench_ai_provider, bench_store, login_bench
from rediacc_ci.well_known import BENCH_ORIGIN

if TYPE_CHECKING:
    from collections.abc import Sequence

SEED = base64.b32encode(b"bench-seed-0123456789").decode().rstrip("=")
CODE = "RC1-0123ABCD-4567EFGH-89JKMNPQ-RSTVWXYZ"
NEW_CODE = "RC1-ZZZZZZZZ-YYYYYYYY-XXXXXXXX-WWWWWWWW"
ENV = {
    login_bench.EMAIL_ENV: "operator@example.invalid",
    login_bench.PW_ENV: "pw-Secret-31337",
    login_bench.TOTP_SEED_ENV: SEED,
    bench_store.CODE_ENV: CODE,
}
OPERATOR_ORG = "11111111-aaaa-4aaa-8aaa-000000000001"
OPERATOR_STORE = "22222222-bbbb-4bbb-8bbb-000000000002"
AGENT_ORG = "33333333-cccc-4ccc-8ccc-000000000003"
NEW_ORG = "44444444-dddd-4ddd-8ddd-000000000004"
NEW_STORE = "55555555-eeee-4eee-8eee-000000000005"
FIXED_NOW = 1_800_000_010.0
LOGIN_POSTS = {"login", "2fa/verify"}
# A read of an org first re-binds the session to it (org switch); that writes nothing.
READ_POSTS = LOGIN_POSTS | {"/account/api/v1/portal/org/switch"}


@pytest.fixture
def lock_cache(tmp_path_factory):
    return tmp_path_factory.mktemp("lock-cache")


@pytest.fixture(autouse=True)
def _login_lock_in_tmp(lock_cache, monkeypatch):
    """The bench root login lock lives in a temp cache, never the user's (and never in a test's own tmp_path, which some tests assert stays empty)."""
    monkeypatch.setattr(login_bench, "lock_dir", lambda: str(lock_cache))


class FakeAccount:
    """The bench account's routes as `login_bench.Poster` sees them; every request is recorded."""

    def __init__(self, orgs=None, stores=None, slots=None, totp=True, create_status=201):
        self.orgs = (
            orgs
            if orgs is not None
            else [{"id": OPERATOR_ORG, "name": "operator@example.invalid", "role": "owner"}]
        )
        self.stores = dict(stores if stores is not None else {OPERATOR_ORG: OPERATOR_STORE})
        self.slots = slots if slots is not None else {OPERATOR_STORE: ["passkey", "recovery"]}
        self.totp = totp
        self.create_status = create_status
        self.requests: list[tuple[str, str, dict | None]] = []
        self.cookies = {"access_token": "at-xyz", "refresh_token": "rt-xyz"}
        self.post_status: int | None = None
        self.org_id: str | None = None

    def post(self, route, body=None):
        self.requests.append(("POST", route, body))
        if self.post_status is not None:
            return self.post_status, {}
        if route == "login":
            return 200, ({"requiresTwoFactor": True, "challengeToken": "ch"} if self.totp else {})
        if route == "2fa/verify":
            return 200, {}
        if route.endswith("/bootstrap-session"):
            return 200, {"serverSecret": "c2", "kdfParams": {"salt": "c2FsdA=="}, "wrappedCek": "x"}
        if route.endswith("/org/create"):
            if self.create_status != 201:
                return self.create_status, {}
            self.orgs.append({"id": NEW_ORG, "name": body["name"], "role": "owner"})
            return 201, {"id": NEW_ORG, "name": body["name"]}
        if route.endswith("/terms/accept"):
            return 201, {}
        if route.endswith("/org/switch"):
            return 200, {}
        return 404, {}

    def get(self, route):
        self.requests.append(("GET", route, None))
        if route.endswith("/org/list"):
            return 200, {"organizations": list(self.orgs)}
        if "/store-info?orgId=" in route:
            org = route.split("orgId=", 1)[1]
            store = self.stores.get(org)
            return 200, ({"configured": True, "storeId": store} if store else {"configured": False})
        if "/slots?storeId=" in route:
            store = route.split("storeId=", 1)[1]
            return 200, {"slots": [{"method": m} for m in self.slots.get(store, [])]}
        if route.endswith("/portal/terms"):
            return 200, {"satisfied": True}
        return 404, {}

    def posts(self):
        return [r for m, r, _ in self.requests if m == "POST"]


class Edges:
    def __init__(self, setup_outcome=None, bws_rc=0):
        self.captured: list[tuple[list[str], dict]] = []
        self.ran: list[list[str]] = []
        self.setups: list[tuple] = []
        self.seeds: list[str] = []
        self.setup_outcome = setup_outcome
        self.bws_rc = bws_rc
        self.out_dir = None

    def capture(self, argv, env):
        self.captured.append((list(argv), dict(env)))
        return self.bws_rc, "BENCH_STORE_RECOVERY_CODE_EU MATCH\n"

    def run(self, argv, _env):
        self.ran.append(list(argv))
        return 0

    def setup(self, origin, org_id, cookies, seed, out, _env):
        self.setups.append((origin, org_id, cookies, out))
        self.seeds.append(seed)
        self.out_dir = os.path.dirname(out)
        assert oct(os.stat(self.out_dir).st_mode & 0o777) == "0o700"
        if self.setup_outcome is not None:
            fd = os.open(out, os.O_WRONLY | os.O_CREAT, 0o600)
            with os.fdopen(fd, "w") as fh:
                json.dump(self.setup_outcome, fh)
        return 0


@pytest.fixture(autouse=True, name="no_elevation")
def _no_elevation(monkeypatch):
    calls = []
    monkeypatch.setattr(login_bench, "elevate", lambda *a, **_k: calls.append(a))
    return calls


@pytest.fixture(autouse=True, name="ai_seeds")
def _ai_seeds(monkeypatch):
    """The agent-store AI seed a provision ends with, recorded instead of run."""
    calls = []

    def fake(target, env, **kw):
        calls.append((target, env, kw))
        return "created"

    monkeypatch.setattr(bench_ai_provider, "seed_agent_store", fake)
    return calls


CURRENT = {"config": "b58c2f1a", "team": False, "version": 3, "envelopeVersion": 5}
FRESH = {**CURRENT, "wrapped": True, "stale": False, "reseeded": False}
# The bench state of 2026-12-02: the fixture seeded on 2026-11-30 as envelope v4, wrap and all.
STALE_V4 = {
    **CURRENT,
    "version": 2,
    "envelopeVersion": 4,
    "wrapped": True,
    "stale": True,
    "reseeded": False,
}


# The real child runner, kept before the autouse fixture below swaps in the fake.
REAL_RUN_FIXTURE = bench_store.run_fixture


class FakeFixture:
    """bench-store-fixture.ts as the orchestrator sees it: one answer per mode, every call recorded."""

    def __init__(self, check=None, reseed=None):
        self.answers = {
            "check": {"current": 5, "configs": check if check is not None else [FRESH]},
            "reseed": {"current": 5, "configs": reseed if reseed is not None else [FRESH]},
        }
        self.calls: list[tuple[str, str, str, dict, str]] = []

    def __call__(self, mode, origin, store_id, material, code, _env):
        self.calls.append((mode, origin, store_id, material, code))
        return self.answers[mode]


@pytest.fixture(autouse=True, name="fixture_child")
def _fixture_child(monkeypatch):
    """The fixture child, answering current configs unless a test says otherwise."""
    fake = FakeFixture()
    monkeypatch.setattr(bench_store, "run_fixture", fake)
    return fake


def _never_unwrap(_material, _code):
    raise AssertionError("the unlock probe ran")


def _record(sink, value, result):
    """Append `value` to `sink` and answer `result`: a recording fake in one lambda."""
    sink.append(value)
    return result


def _kw(**extra):
    return {"now": lambda: FIXED_NOW, "sleep": lambda _s: None, **extra}


def _assert_no_code(text, *codes):
    for code in codes or (CODE, NEW_CODE):
        assert code not in text
        assert code.replace("-", "") not in text


# ── the code ─────────────────────────────────────────────────────────────


def test_canonical_code_folds_like_slots_ts():
    assert bench_store.canonical_code("rc1 0123abcd 4567efgh 89jkmnpq rstvwxyz") == CODE
    assert bench_store.canonical_code("0123ABCD4567EFGH89JKMNPQRSTVWXYZ") == CODE
    assert bench_store.canonical_code("RC1-" + CODE[4:].replace("0", "O").replace("1", "l")) == CODE


@pytest.mark.parametrize("bad", ["RC1-SHORT", CODE + "A", CODE.replace("Z", "U")])
def test_canonical_code_refuses_without_echoing(bad):
    with pytest.raises(ValueError, match="recovery code") as err:
        bench_store.canonical_code(bad)
    assert bad not in str(err.value)


def test_node_unwrap_opens_a_real_wrap_and_refuses_another_code():
    """The local unwrap against a wrap made the way slots.ts makes one, with node's own crypto."""
    make = r"""
const { hkdfSync, createCipheriv, randomBytes } = require('node:crypto');
const code = process.argv[1];
const salt = randomBytes(16), server = randomBytes(32), iv = randomBytes(12), cek = randomBytes(32);
const slot = Buffer.from(hkdfSync('sha256', Buffer.from(code), salt, 'rediacc-recovery-slot-v1', 32));
const key = Buffer.from(hkdfSync('sha256', Buffer.concat([slot, server]),
  Buffer.from('rediacc-wrapping-salt-v1'), 'rediacc-config-wrapping-key-v1', 32));
const c = createCipheriv('aes-256-gcm', key, iv);
const ct = Buffer.concat([c.update(cek), c.final()]);
process.stdout.write(JSON.stringify({ kdfParams: { salt: salt.toString('base64') },
  serverSecret: server.toString('base64'),
  wrappedCek: Buffer.concat([iv, ct, c.getAuthTag()]).toString('base64') }));
"""
    done = subprocess.run(
        ["node", "-e", make, CODE], capture_output=True, text=True, check=True, timeout=30
    )
    material = json.loads(done.stdout)
    assert bench_store.node_unwrap(material, CODE) is True
    assert bench_store.node_unwrap(material, NEW_CODE) is False


@pytest.mark.parametrize("drop", ["serverSecret", "wrappedCek"])
def test_node_unwrap_raises_on_a_malformed_answer_instead_of_reading_it_as_a_wrong_code(drop):
    """Review b3d576e4.1: an answer missing a field is a broken check, so provision must not create a store over it."""
    material = {
        "kdfParams": {"salt": "AAAAAAAAAAAAAAAAAAAAAA=="},
        "serverSecret": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
        "wrappedCek": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    }
    material.pop(drop)
    with pytest.raises(login_bench.LoginError):
        bench_store.node_unwrap(material, CODE)


def test_node_unwrap_raises_on_a_present_but_corrupt_wrapped_key():
    """Review c8c5b8c6.3: a present wrappedCek too short to hold an auth tag is a broken check, not a wrong code."""
    material = {
        "kdfParams": {"salt": "AAAAAAAAAAAAAAAAAAAAAA=="},
        "serverSecret": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
        "wrappedCek": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    }
    material["wrappedCek"] = "AAAA"
    with pytest.raises(login_bench.LoginError):
        bench_store.node_unwrap(material, CODE)


@pytest.mark.parametrize("status", [403, 500])
def test_opens_raises_on_a_refusal_that_is_not_no_slot(status):
    """Review b3d576e4.3: only a 404 reads as 'does not open'; a 403 must not lead provision to overwrite the code."""
    account = FakeAccount()
    account.post_status = status
    with pytest.raises(login_bench.LoginError):
        bench_store.opens(account, OPERATOR_STORE, CODE, lambda _m, _c: True)


def test_opens_reads_a_404_as_does_not_open():
    account = FakeAccount()
    account.post_status = 404
    assert bench_store.opens(account, OPERATOR_STORE, CODE, lambda _m, _c: True) is False


# ── status ───────────────────────────────────────────────────────────────


@pytest.mark.parametrize(("opens", "rc"), [(True, 0), (False, 1)])
def test_status_reads_only_and_never_prints_the_code(tmp_path, capsys, opens, rc):
    account = FakeAccount()
    seen: list[str] = []
    result = bench_store.status(
        "eu",
        ENV,
        **_kw(
            api=account,
            unwrap=lambda _m, c: _record(seen, c, opens),
            directory=str(tmp_path),
        ),
    )
    assert result == rc
    assert seen == [CODE]
    # Only the sign-in and the one unlock probe are POSTs; everything else is a GET.
    assert set(account.posts()) == READ_POSTS | {"/account/api/v1/configs/bootstrap-session"}
    assert all(m in ("GET", "POST") for m, _, _ in account.requests)
    assert not list(tmp_path.iterdir())
    out = capsys.readouterr()
    _assert_no_code(out.out + out.err)
    # The operator org's name is an address; output carries no org name but an agent one.
    assert "example.invalid" not in out.out + out.err


def test_status_without_a_code_probes_nothing(tmp_path):
    account = FakeAccount()
    env = {k: v for k, v in ENV.items() if k != bench_store.CODE_ENV}
    rc = bench_store.status(
        "eu", env, **_kw(api=account, unwrap=_never_unwrap, directory=str(tmp_path))
    )
    assert rc == 1
    assert set(account.posts()) == LOGIN_POSTS


def test_status_skips_a_store_with_no_recovery_slot(tmp_path):
    account = FakeAccount(slots={OPERATOR_STORE: ["passkey"]})
    rc = bench_store.status(
        "eu", ENV, **_kw(api=account, unwrap=_never_unwrap, directory=str(tmp_path))
    )
    assert rc == 1
    assert set(account.posts()) == READ_POSTS


def test_status_probes_only_the_recorded_store(tmp_path):
    bench_store.write_state("eu", str(tmp_path), {"orgId": AGENT_ORG, "orgName": "Agent bench"})
    account = FakeAccount(
        orgs=[
            {"id": OPERATOR_ORG, "name": "x", "role": "owner"},
            {"id": AGENT_ORG, "name": "Agent bench", "role": "owner"},
        ],
        stores={OPERATOR_ORG: OPERATOR_STORE, AGENT_ORG: NEW_STORE},
        slots={OPERATOR_STORE: ["recovery"], NEW_STORE: ["recovery"]},
    )
    assert (
        bench_store.status(
            "eu", ENV, **_kw(api=account, unwrap=lambda _m, _c: True, directory=str(tmp_path))
        )
        == 0
    )
    reads = [r for m, r, _ in account.requests if m == "GET"]
    assert not any(OPERATOR_ORG in r or OPERATOR_STORE in r for r in reads)


def _agent_account(tmp_path):
    """The recorded agent org and its store, which the code opens."""
    bench_store.write_state("eu", str(tmp_path), {"orgId": AGENT_ORG, "orgName": "Agent bench"})
    return FakeAccount(
        orgs=[{"id": AGENT_ORG, "name": "Agent bench", "role": "owner"}],
        stores={AGENT_ORG: NEW_STORE},
        slots={NEW_STORE: ["recovery"]},
    )


def test_status_fails_a_store_that_opens_but_holds_a_stale_fixture(tmp_path, capsys, fixture_child):
    """Bench 2026-12-02: the code opened store dc140240 and status exited 0 while its fixture was envelope v4, so the agent-grant mint failed with config_key_missing."""
    account = _agent_account(tmp_path)
    fixture_child.answers["check"]["configs"] = [STALE_V4]
    rc = bench_store.status(
        "eu", ENV, **_kw(api=account, unwrap=lambda _m, _c: True, directory=str(tmp_path))
    )
    assert rc == 1
    out = capsys.readouterr()
    assert "envelope v4 (current v5)" in out.out + out.err
    assert "bench_store provision --region eu" in out.out + out.err
    _assert_no_code(out.out + out.err)


def test_status_checks_with_the_probe_answer_and_adds_no_recovery_use(tmp_path, fixture_child):
    account = _agent_account(tmp_path)
    rc = bench_store.status(
        "eu", ENV, **_kw(api=account, unwrap=lambda _m, _c: True, directory=str(tmp_path))
    )
    assert rc == 0
    assert [c[0] for c in fixture_child.calls] == ["check"]
    _mode, origin, store, material, code = fixture_child.calls[0]
    assert origin == BENCH_ORIGIN
    assert store == NEW_STORE
    assert material["wrappedCek"] == "x"
    assert code == CODE
    assert account.posts().count("/account/api/v1/configs/bootstrap-session") == 1


def test_status_fails_an_empty_store(tmp_path, fixture_child):
    account = _agent_account(tmp_path)
    fixture_child.answers["check"]["configs"] = []
    rc = bench_store.status(
        "eu", ENV, **_kw(api=account, unwrap=lambda _m, _c: True, directory=str(tmp_path))
    )
    assert rc == 1


def test_provision_reseeds_a_stale_fixture_in_the_recorded_agent_store(
    tmp_path, fixture_child, ai_seeds
):
    account = _agent_account(tmp_path)
    edges = Edges()
    fixture_child.answers["reseed"]["configs"] = [{**FRESH, "version": 3, "reseeded": True}]
    rc = bench_store.provision(
        "eu",
        ENV,
        **_kw(
            api=account,
            unwrap=lambda _m, _c: True,
            capture=edges.capture,
            run=edges.run,
            setup=edges.setup,
            directory=str(tmp_path),
        ),
    )
    assert rc == 0
    assert [c[0] for c in fixture_child.calls] == ["reseed"]
    # The reseed replaced the config that carried the AI profile, so the profile is seeded again.
    assert len(ai_seeds) == 1
    assert ai_seeds[0][2]["code"] == CODE
    assert edges.setups == []
    assert edges.captured == []
    assert not any(r.endswith("/org/create") for r in account.posts())


def test_provision_writes_nothing_in_a_store_it_did_not_record(tmp_path, fixture_child, ai_seeds):
    """The code opens an operator store (no state recorded): its stale config is reported, never reseeded."""
    account = FakeAccount()
    fixture_child.answers["check"]["configs"] = [STALE_V4]
    rc = bench_store.provision(
        "eu",
        ENV,
        **_kw(
            api=account,
            unwrap=lambda _m, _c: True,
            capture=Edges().capture,
            run=Edges().run,
            setup=Edges().setup,
            directory=str(tmp_path),
        ),
    )
    assert rc == 1
    assert [c[0] for c in fixture_child.calls] == ["check"]
    assert ai_seeds == []


def test_provision_fails_when_a_config_stays_stale_after_the_reseed(
    tmp_path, fixture_child, ai_seeds
):
    """A stale config of another id is left alone by the child, and provision says so."""
    account = _agent_account(tmp_path)
    fixture_child.answers["reseed"]["configs"] = [{**STALE_V4, "config": "deadbeef"}]
    rc = bench_store.provision(
        "eu",
        ENV,
        **_kw(
            api=account,
            unwrap=lambda _m, _c: True,
            capture=Edges().capture,
            run=Edges().run,
            setup=Edges().setup,
            directory=str(tmp_path),
        ),
    )
    assert rc == 1
    assert ai_seeds == []


def test_a_reseed_beside_another_stale_config_restores_the_provider_and_exits_1(
    tmp_path, fixture_child, ai_seeds
):
    """The reseed wrote the fixture and dropped its AI provider, so the provider returns even though the other config keeps the exit at 1."""
    account = _agent_account(tmp_path)
    fixture_child.answers["reseed"]["configs"] = [
        {**FRESH, "version": 3, "reseeded": True},
        {**STALE_V4, "config": "deadbeef"},
    ]
    rc = bench_store.provision(
        "eu",
        ENV,
        **_kw(
            api=account,
            unwrap=lambda _m, _c: True,
            capture=Edges().capture,
            run=Edges().run,
            setup=Edges().setup,
            directory=str(tmp_path),
        ),
    )
    assert rc == 1
    assert len(ai_seeds) == 1


def test_a_malformed_config_entry_is_named_in_the_report(capsys):
    stale = bench_store.report_fixture({"current": 5, "configs": ["junk"]}, "store x")
    assert stale == ["junk"]
    assert "malformed config entry 'junk'" in capsys.readouterr().err


@pytest.mark.parametrize(("mode", "code_bound"), [("check", False), ("reseed", True)])
def test_run_fixture_keeps_the_code_to_the_reseed_and_the_token_on_stdin(
    monkeypatch, mode, code_bound
):
    seen: dict[str, Any] = {}

    def fake_run(argv, **kw):
        seen.update(kw, argv=argv)
        return subprocess.CompletedProcess(argv, 0, '{"current": 5, "configs": []}\n', "")

    monkeypatch.setattr(bench_store.subprocess, "run", fake_run)
    material = {"token": "cfg-token-secret", "wrappedCek": "x"}
    answer = REAL_RUN_FIXTURE(
        mode, BENCH_ORIGIN, NEW_STORE, material, CODE, {**ENV, "PATH": "/bin"}
    )
    assert answer == {"current": 5, "configs": []}
    assert seen["argv"][-1].endswith("bench-store-fixture.ts")
    assert json.loads(seen["input"]) == {"mode": mode, "material": material}
    assert (seen["env"].get(bench_store.CODE_ENV) == CODE) is code_bound
    assert seen["env"][bench_store.FIXTURE_STORE_ENV] == NEW_STORE
    assert not any("cfg-token-secret" in str(a) for a in seen["argv"])


def test_run_fixture_raises_on_a_failed_child(monkeypatch):
    monkeypatch.setattr(
        bench_store.subprocess,
        "run",
        lambda argv, **_kw: subprocess.CompletedProcess(
            argv, 1, "", "bench-store-fixture: GET /configs answered HTTP 500\n"
        ),
    )
    with pytest.raises(login_bench.LoginError, match="exit 1"):
        REAL_RUN_FIXTURE("check", BENCH_ORIGIN, NEW_STORE, {}, CODE, ENV)


def test_totp_off_is_refused_with_the_login_remedy(tmp_path):
    with pytest.raises(login_bench.LoginError, match="login:bench"):
        bench_store.status(
            "eu",
            ENV,
            **_kw(api=FakeAccount(totp=False), unwrap=_never_unwrap, directory=str(tmp_path)),
        )


# ── provision ────────────────────────────────────────────────────────────


def test_dry_run_writes_nothing(tmp_path, capsys, no_elevation, ai_seeds):
    account = FakeAccount()
    edges = Edges(setup_outcome={"code": NEW_CODE, "setupComplete": True})
    rc = bench_store.provision(
        "eu",
        ENV,
        dry_run=True,
        **_kw(
            api=account,
            unwrap=_never_unwrap,
            capture=edges.capture,
            run=edges.run,
            setup=edges.setup,
            directory=str(tmp_path),
        ),
    )
    assert rc == 0
    assert set(account.posts()) == READ_POSTS
    assert edges.captured == []
    assert edges.ran == []
    assert edges.setups == []
    assert no_elevation == []
    assert ai_seeds == []
    assert not list(tmp_path.iterdir())
    out = capsys.readouterr()
    assert "Agent bench" in out.out + out.err
    _assert_no_code(out.out + out.err)


def test_provision_stops_when_the_code_already_opens(tmp_path):
    account = FakeAccount()
    edges = Edges()
    rc = bench_store.provision(
        "eu",
        ENV,
        **_kw(
            api=account,
            unwrap=lambda _m, _c: True,
            capture=edges.capture,
            run=edges.run,
            setup=edges.setup,
            directory=str(tmp_path),
        ),
    )
    assert rc == 0
    assert edges.setups == []
    assert edges.captured == []
    assert not any(r.endswith("/org/create") for r in account.posts())


def test_provision_creates_a_new_store_and_never_touches_an_existing_one(
    tmp_path, capsys, no_elevation, ai_seeds
):
    # An agent org that already holds a store is skipped, so the next name is created.
    account = FakeAccount(
        orgs=[
            {"id": OPERATOR_ORG, "name": "operator@example.invalid", "role": "owner"},
            {"id": AGENT_ORG, "name": "Agent bench", "role": "owner"},
        ],
        stores={OPERATOR_ORG: OPERATOR_STORE, AGENT_ORG: "66666666-ffff-4fff-8fff-000000000006"},
        slots={OPERATOR_STORE: ["passkey", "recovery"]},
    )
    edges = Edges(
        setup_outcome={
            "code": NEW_CODE,
            "setupComplete": True,
            "storeId": NEW_STORE,
            "passkeyRemoved": True,
            "seeded": True,
        }
    )
    rc = bench_store.provision(
        "eu",
        ENV,
        **_kw(
            api=account,
            unwrap=lambda _m, _c: False,
            capture=edges.capture,
            run=edges.run,
            setup=edges.setup,
            directory=str(tmp_path),
        ),
    )
    assert rc == 0
    creates = [b for m, r, b in account.requests if r.endswith("/org/create")]
    assert creates == [{"name": "Agent bench 2"}]
    # No request names an existing store except the read-only slots read and the probe.
    for method, route, body in account.requests:
        assert method in ("GET", "POST")
        if method == "POST" and not route.endswith("/bootstrap-session"):
            assert OPERATOR_STORE not in json.dumps(body or {})
    assert edges.setups[0][1] == NEW_ORG
    assert edges.setups[0][2] == "access_token=at-xyz; refresh_token=rt-xyz"
    assert len(no_elevation) == 1
    # The temp directory the code passed through is gone.
    assert edges.out_dir
    assert not os.path.exists(edges.out_dir)
    # The code reaches bws through the environment only.
    ((argv, env),) = edges.captured
    assert argv[-2:] == [
        "store-from-env",
        "BENCH_STORE_RECOVERY_CODE_EU > BENCH_STORE_RECOVERY_CODE_NEW",
    ]
    assert env[bench_store.CODE_NEW_ENV] == NEW_CODE
    _assert_no_code(" ".join(argv))
    # The old code and the login secrets do not ride the writer's environment.
    assert bench_store.CODE_ENV not in env
    assert login_bench.PW_ENV not in env
    state = json.loads((tmp_path / "eu.json").read_text())
    assert state["orgId"] == NEW_ORG
    assert state["store"] == NEW_STORE[:8]
    assert state["origin"] == login_bench.target_for("eu").server
    assert NEW_CODE not in json.dumps(state)
    out = capsys.readouterr()
    _assert_no_code(out.out + out.err)
    assert "example.invalid" not in out.out + out.err
    # The new store gets the bench AI provider through the same session and the new code.
    ((target, _env, kw),) = ai_seeds
    assert target.region == "eu"
    assert kw["account"] is account
    assert kw["code"] == NEW_CODE
    assert kw["directory"] == str(tmp_path)


def test_provision_reuses_an_agent_org_without_a_store(tmp_path):
    account = FakeAccount(
        orgs=[{"id": AGENT_ORG, "name": "Agent bench", "role": "owner"}],
        stores={},
    )
    edges = Edges(
        setup_outcome={
            "code": NEW_CODE,
            "setupComplete": True,
            "storeId": NEW_STORE,
            "passkeyRemoved": True,
            "seeded": True,
        }
    )
    rc = bench_store.provision(
        "eu",
        ENV,
        **_kw(
            api=account,
            unwrap=_never_unwrap,
            capture=edges.capture,
            run=edges.run,
            setup=edges.setup,
            directory=str(tmp_path),
        ),
    )
    assert rc == 0
    assert not any(r.endswith("/org/create") for r in account.posts())
    assert edges.setups[0][1] == AGENT_ORG


def test_an_incomplete_setup_writes_no_code(tmp_path):
    account = FakeAccount(stores={}, slots={})
    edges = Edges(setup_outcome={"code": NEW_CODE, "setupComplete": False})
    with pytest.raises(login_bench.LoginError, match="did not complete"):
        bench_store.provision(
            "eu",
            ENV,
            **_kw(
                api=account,
                unwrap=_never_unwrap,
                capture=edges.capture,
                run=edges.run,
                setup=edges.setup,
                directory=str(tmp_path),
            ),
        )
    assert edges.captured == []
    assert not (tmp_path / "eu.json").exists()
    assert edges.out_dir
    assert not os.path.exists(edges.out_dir)


def test_an_unseeded_store_still_keeps_its_code(tmp_path):
    account = FakeAccount(stores={}, slots={})
    edges = Edges(
        setup_outcome={
            "code": NEW_CODE,
            "setupComplete": True,
            "storeId": NEW_STORE,
            "passkeyRemoved": True,
            "seeded": False,
        }
    )
    rc = bench_store.provision(
        "eu",
        ENV,
        **_kw(
            api=account,
            unwrap=_never_unwrap,
            capture=edges.capture,
            run=edges.run,
            setup=edges.setup,
            directory=str(tmp_path),
        ),
    )
    assert rc == 1
    assert len(edges.captured) == 1
    assert json.loads((tmp_path / "eu.json").read_text())["seeded"] is False


def test_a_setup_that_kept_its_passkey_is_an_error_and_still_keeps_its_code(tmp_path):
    account = FakeAccount(stores={}, slots={})
    edges = Edges(
        setup_outcome={
            "code": NEW_CODE,
            "setupComplete": True,
            "storeId": NEW_STORE,
            "passkeyRemoved": False,
            "seeded": True,
        }
    )
    rc = bench_store.provision(
        "eu",
        ENV,
        **_kw(
            api=account,
            unwrap=_never_unwrap,
            capture=edges.capture,
            run=edges.run,
            setup=edges.setup,
            directory=str(tmp_path),
        ),
    )
    assert rc == 1
    assert edges.seeds == [ENV[login_bench.TOTP_SEED_ENV]]
    assert len(edges.captured) == 1


def test_a_refused_org_create_names_the_slot(tmp_path):
    account = FakeAccount(stores={}, slots={}, create_status=403)
    edges = Edges()
    with pytest.raises(login_bench.LoginError, match="no org slot left") as err:
        bench_store.provision(
            "eu",
            ENV,
            **_kw(
                api=account,
                unwrap=_never_unwrap,
                capture=edges.capture,
                run=edges.run,
                setup=edges.setup,
                directory=str(tmp_path),
            ),
        )
    assert err.value.rc == 3
    assert edges.setups == []


@pytest.mark.parametrize(
    ("bws_rc", "said"), [(1, "Bitwarden does not hold"), (7, "bao_env get NAME --to-file PATH")]
)
def test_a_code_bitwarden_does_not_hold_records_no_state(tmp_path, bws_rc, said):
    account = FakeAccount(stores={}, slots={})
    edges = Edges(
        setup_outcome={
            "code": NEW_CODE,
            "setupComplete": True,
            "storeId": NEW_STORE,
            "passkeyRemoved": True,
            "seeded": True,
        },
        bws_rc=bws_rc,
    )
    with pytest.raises(login_bench.LoginError, match=re.escape(said)) as err:
        bench_store.provision(
            "eu",
            ENV,
            **_kw(
                api=account,
                unwrap=_never_unwrap,
                capture=edges.capture,
                run=edges.run,
                setup=edges.setup,
                directory=str(tmp_path),
            ),
        )
    _assert_no_code(str(err.value))
    assert not (tmp_path / "eu.json").exists()


# ── arguments ────────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    "argv",
    [
        [],
        ["delete"],
        ["status", "--dry-run"],
        ["status", "--region", "mars"],
        ["provision", "--yes"],
    ],
)
def test_bad_arguments_exit_2_before_any_credential(argv, monkeypatch):
    ran: list[Sequence[str]] = []
    monkeypatch.delenv("REDIACC_BWS_PROFILES", raising=False)
    assert bench_store.main(argv, run=lambda a, _e: _record(ran, a, 0)) == 2
    assert ran == []


def test_main_reexecutes_under_the_region_login_profile(monkeypatch):
    ran: list[Sequence[str]] = []
    monkeypatch.delenv("REDIACC_BWS_PROFILES", raising=False)
    assert (
        bench_store.main(
            ["provision", "--region", "us", "--dry-run"], run=lambda a, _e: _record(ran, a, 0)
        )
        == 0
    )
    (argv,) = ran
    assert argv[argv.index("--profile") + 1] == "bench-login-us"
    assert argv[-4:] == ["provision", "--region", "us", "--dry-run"]


def test_main_refuses_another_bench_login_profile(monkeypatch):
    monkeypatch.setenv("REDIACC_BWS_PROFILES", "bench-login-eu")
    assert bench_store.main(["status", "--region", "us"], run=lambda _a, _e: 0) == 2


class BoundApi:
    """A session bound to one org, like the account server's: a store-info naming another org is 403 ORG_SESSION_MISMATCH until POST /portal/org/switch re-binds it."""

    def __init__(self, bound, stores):
        self.org_id = bound
        self.bound = bound
        self.stores = stores

    def post(self, route, body=None):
        if route.endswith("/org/switch"):
            self.bound = body["orgId"]
            return 200, {}
        return 404, {}

    def get(self, route):
        org = route.split("orgId=", 1)[1]
        if org != self.bound:
            return 403, {"error": "not bound", "code": "ORG_SESSION_MISMATCH"}
        store = self.stores.get(org)
        return 200, ({"configured": True, "storeId": store} if store else {"configured": False})


def test_store_of_rebinds_the_session_to_a_second_org():
    """2026-12-11: GET /configs/store-info for any org but the bound one answered 403 ORG_SESSION_MISMATCH."""
    api = BoundApi("org-one", {"org-one": "store-1", "org-two": "store-2"})
    assert bench_store.store_of(api, "org-one") == "store-1"
    assert bench_store.store_of(api, "org-two") == "store-2"
    assert bench_store.store_of(api, "org-one") == "store-1"


def test_bind_org_refuses_a_poster_that_cannot_carry_the_binding():
    class NoOrg:
        def post(self, *_args):
            raise AssertionError("no request may be made")

        get = post

    with pytest.raises(bench_store.LoginError, match="carries no org_id"):
        bench_store.store_of(NoOrg(), "org-one")


def test_candidates_reads_every_org_not_only_the_bound_one(monkeypatch):
    api = BoundApi("org-one", {"org-one": "store-1", "org-two": "store-2"})
    monkeypatch.setattr(
        bench_store,
        "list_orgs",
        lambda _a: [{"id": "org-one", "name": "a"}, {"id": "org-two", "name": "b"}],
    )
    assert [c[2] for c in bench_store.candidates(api, None)] == ["store-1", "store-2"]


class _NoOrgSlot:
    """A Poster with no org_id attribute: the X-Org-Id bind has nowhere to go."""

    def __init__(self):
        self.calls = []

    def post(self, route, body=None):
        self.calls.append((route, body))
        return 200, {}

    def get(self, route):
        self.calls.append((route, None))
        return 200, {}


def test_sign_in_refuses_an_org_it_cannot_bind_rather_than_skipping_it():
    """cf445e2f.2: a silent skip left the last-session org and the ORG_SESSION_MISMATCH 403 on the first org route."""
    account = _NoOrgSlot()
    with pytest.raises(
        login_bench.LoginError, match="cannot bind the bench session to org org-two"
    ):
        bench_store.sign_in(account, {}, org_id="org-two")
    assert account.calls == []


def test_sign_in_waits_for_the_shared_root_login_lock(lock_cache):
    """Control: a Python tool signing in while `login_bench` (or another tool) holds the root login lock waits for it."""
    holder = os.open(str(lock_cache / login_bench.ROOT_LOGIN_LOCK), os.O_RDWR | os.O_CREAT, 0o600)
    fcntl.flock(holder, fcntl.LOCK_EX)
    account = FakeAccount()
    thread = threading.Thread(
        target=lambda: bench_store.sign_in(
            account,
            {login_bench.EMAIL_ENV: "e", login_bench.PW_ENV: "p", login_bench.TOTP_SEED_ENV: SEED},
            **_kw(),
        )
    )
    thread.start()
    thread.join(0.4)
    assert thread.is_alive()
    assert account.requests == []
    fcntl.flock(holder, fcntl.LOCK_UN)
    os.close(holder)
    thread.join(5)
    assert not thread.is_alive()
    assert account.posts() == ["login", "2fa/verify"]


@pytest.mark.parametrize(
    ("limited", "wait", "said"),
    [("login", 41, "wait 41 s"), ("2fa/verify", None, "wait a minute")],
)
def test_a_sign_in_the_server_limits_is_not_read_as_a_refused_password(limited, wait, said):
    class Limited(FakeAccount):
        retry_after = wait

        def post(self, route, body=None):
            return (429, {}) if route == limited else super().post(route, body)

    with pytest.raises(login_bench.LoginError, match="too many tries") as caught:
        bench_store.sign_in(Limited(), ENV, now=lambda: FIXED_NOW, sleep=lambda _s: None)
    message = str(caught.value)
    assert said in message
    assert "HTTP 429" in message
    assert "refused" not in message

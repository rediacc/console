"""The company executor key at onboarding (agent/plans/PLAN-config-unlock-security.md box E9K, Design E9): every run of the secrets step draws a fresh Ed25519 key, stores both halves as one entry, pushes the private half to the company proxy as EXECUTOR_IDENTITY_KEY and the public half to the company account Worker as EXECUTOR_PUBLIC_KEY, and records the public half. No private value reaches argv, a log line, the step detail or an exception. Nothing reaches bws or Cloudflare."""

from __future__ import annotations

import base64
import hashlib
import json
import logging
import types
from typing import Any

import pytest

from rediacc_ci.enterprise import onboarding, secrets
from rediacc_ci.tests.test_enterprise_add import World, _ctx

COMPANY = secrets.Company(id="c0123456789abcdef", name="acme", region="eu", cf_account_id="a" * 32)


class Store:
    """The store seam: `put` writes in place, as BaoStore.put does."""

    def __init__(self) -> None:
        self.entries: dict[str, str] = {}
        self.writes: list[str] = []

    def put(self, name: str, value: str) -> None:
        self.entries[name] = value
        self.writes.append(name)

    def read(self, names):
        return {n: self.entries[n] for n in names if n in self.entries}

    def create(self, name: str, value: str) -> None:
        self.put(name, value)


class Push:
    def __init__(self, rcs: list[int] | None = None) -> None:
        self.calls: list[tuple[list[str], str]] = []
        self.rcs = list(rcs or [])

    def __call__(self, argv: list[str], payload: str) -> int:
        self.calls.append((argv, payload))
        return self.rcs.pop(0) if self.rcs else 0


def counter_bytes():
    state = {"n": 0}

    def draw(k: int) -> bytes:
        state["n"] += 1
        return hashlib.sha256(b"seed-%d" % state["n"]).digest()[:k]

    return draw


def test_ed25519_public_matches_rfc8032_test_vector_1():
    seed = bytes.fromhex("9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60")
    want = "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a"
    assert secrets.ed25519_public(seed).hex() == want
    with pytest.raises(secrets.SecretsError):
        secrets.ed25519_public(b"short")


def test_the_pair_is_pkcs8_and_spki_of_one_seed():
    pair = secrets.executor_keypair(counter_bytes())
    private = base64.b64decode(pair[secrets.EXECUTOR_PRIVATE])
    public = base64.b64decode(pair[secrets.EXECUTOR_PUBLIC])
    assert private[:16] == secrets.ED25519_PKCS8_PREFIX
    assert len(private) == 48
    assert public[:12] == secrets.ED25519_SPKI_PREFIX
    assert len(public) == 44
    assert secrets.ed25519_public(private[16:]) == public[12:]


def test_rotate_stores_then_pushes_each_half_to_its_own_worker():
    store, push = Store(), Push()
    public = secrets.rotate_executor_key(
        COMPANY, store=store, push=push, random_bytes=counter_bytes()
    )
    name = "c0123456789abcdef_COMPANY_EXECUTOR_KEYPAIR"
    pair = json.loads(store.entries[name])
    assert pair[secrets.EXECUTOR_PUBLIC] == public
    assert [c[0][-1] for c in push.calls] == ["proxy-acme", "account-acme"]
    assert json.loads(push.calls[0][1]) == {"EXECUTOR_IDENTITY_KEY": pair["EXECUTOR_IDENTITY_KEY"]}
    assert json.loads(push.calls[1][1]) == {"EXECUTOR_PUBLIC_KEY": public}
    # The private half rides stdin only: never argv, never the account Worker's document.
    for argv, _payload in push.calls:
        assert not any(pair["EXECUTOR_IDENTITY_KEY"] in a for a in argv)
    assert pair["EXECUTOR_IDENTITY_KEY"] not in push.calls[1][1]


def test_every_run_rotates_the_key_in_place():
    store, push = Store(), Push()
    draw = counter_bytes()
    first = secrets.rotate_executor_key(COMPANY, store=store, push=push, random_bytes=draw)
    second = secrets.rotate_executor_key(COMPANY, store=store, push=push, random_bytes=draw)
    assert first != second
    assert store.writes == ["c0123456789abcdef_COMPANY_EXECUTOR_KEYPAIR"] * 2
    assert json.loads(store.entries[store.writes[0]])[secrets.EXECUTOR_PUBLIC] == second


@pytest.mark.parametrize("rcs", [[1], [0, 1]])
def test_a_failed_push_is_refused_naming_no_value(rcs):
    store, push = Store(), Push(rcs)
    with pytest.raises(secrets.SecretsError) as caught:
        secrets.rotate_executor_key(COMPANY, store=store, push=push, random_bytes=counter_bytes())
    pair = json.loads(next(iter(store.entries.values())))
    text = str(caught.value)
    assert "exited 1" in text
    assert pair["EXECUTOR_IDENTITY_KEY"] not in text
    assert pair["EXECUTOR_PUBLIC_KEY"] not in text
    # Durable before pushed: the entry exists even though a push failed.
    assert store.writes


def test_a_store_that_raises_keeps_only_the_error_type():
    class Broken(Store):
        def put(self, name, value):
            del name
            raise RuntimeError("value %s leaked" % value)

    with pytest.raises(secrets.SecretsError) as caught:
        secrets.rotate_executor_key(
            COMPANY, store=Broken(), push=Push(), random_bytes=counter_bytes()
        )
    assert "RuntimeError" in str(caught.value)
    assert "leaked" not in str(caught.value)
    assert caught.value.__context__ is None


def _bao():
    writes: list[tuple[str, str]] = []

    def write(path: str, value: str) -> str | None:
        writes.append((path, value))
        return None

    store = secrets.BaoStore("enterprise", read=lambda _p: None, write=write)
    return store, writes


def test_bao_put_writes_a_new_version_at_the_company_path():
    name = "c0123456789abcdef_COMPANY_EXECUTOR_KEYPAIR"
    store, writes = _bao()
    store.put(name, "v2")
    store.put(name, "v3")
    path = "enterprise/c0123456789abcdef/COMPANY_EXECUTOR_KEYPAIR"
    assert writes == [(path, "v2"), (path, "v3")]
    with pytest.raises(secrets.SecretsError, match="non-opaque"):
        store.put("acme_KEY", "v")


def test_the_onboarding_step_records_the_public_half_and_logs_no_private_value(caplog, capsys):
    caplog.set_level(logging.DEBUG)
    store, push = Store(), Push()

    def provision(company):
        report = secrets.Report(company_id=company.id)
        report.executor_public_key = secrets.rotate_executor_key(
            company, store=store, push=push, random_bytes=counter_bytes()
        )
        return report

    actions = onboarding.live_actions(runner=None, provision=provision)
    detail = actions["secrets"](_ctx(World()))
    pair = json.loads(next(iter(store.entries.values())))
    assert "executor key %s" % pair["EXECUTOR_PUBLIC_KEY"] in detail
    assert len(detail) <= onboarding.MAX_DETAIL
    out = capsys.readouterr()
    for text in (detail, out.out, out.err, caplog.text):
        assert pair["EXECUTOR_IDENTITY_KEY"] not in text


def test_live_provision_rotates_the_key_after_the_secrets_push(monkeypatch):
    store, push = Store(), Push()
    order: list[str] = []

    def provision(company, shared, *, store, minter, push):
        del shared, minter, store, push
        order.append("provision")
        return secrets.Report(company_id=company.id)

    real_rotate = secrets.rotate_executor_key

    def rotate(company, *, store, push):
        order.append("rotate")
        return real_rotate(company, store=store, push=push, random_bytes=counter_bytes())

    monkeypatch.setattr(secrets, "preflight", lambda *_a: None)
    monkeypatch.setattr(secrets, "shared_from_env", lambda *_a: {})
    monkeypatch.setattr(secrets, "provision", provision)
    monkeypatch.setattr(secrets, "rotate_executor_key", rotate)
    monkeypatch.setattr(secrets.BaoStore, "from_env", classmethod(lambda *_a: store))
    monkeypatch.setattr(secrets, "wrangler_push", push)
    env: dict[str, Any] = {"CF_MANAGEMENT_TOKEN": "t", "AWS_SES_FROM": "mail@example.com"}
    report = onboarding.live_provision("proj", env=env)(COMPANY)
    assert order == ["provision", "rotate"]
    assert report.executor_public_key.startswith("MCowBQYDK2VwAyEA")
    assert [c[0][-1] for c in push.calls] == ["proxy-acme", "account-acme"]


def test_a_provisioner_report_without_the_field_still_reads():
    def provision(company):
        del company
        return types.SimpleNamespace(created=[], reused=[], pushed=[])

    detail = onboarding.live_actions(runner=None, provision=provision)["secrets"](_ctx(World()))
    assert "executor key" not in detail


@pytest.mark.parametrize("stream", ["stdout", "stderr"])
def test_a_push_refused_for_an_undeployed_version_names_the_cause_and_no_worker(stream):
    said = (
        "Secret edit failed for proxy-acme. You attempted to modify a secret, but the latest "
        "version of your Worker isn't currently deployed."
    )

    def runner(argv, **_kw):
        del argv
        return types.SimpleNamespace(returncode=1, **{"stdout": "", "stderr": "", stream: said})

    def push(argv, payload):
        return secrets.wrangler_push(argv, payload, runner=runner)

    with pytest.raises(secrets.VersionNotDeployedError) as err:
        secrets.rotate_executor_key(COMPANY, store=Store(), push=push, random_bytes=counter_bytes())
    assert "not the deployed one" in str(err.value)
    assert "acme" not in str(err.value)

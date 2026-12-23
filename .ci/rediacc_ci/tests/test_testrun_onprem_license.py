"""Tests for `rediacc_ci.testrun.onprem_license`: the stack's certificate request and the chain check, with keys made here and no request to the bench."""

from __future__ import annotations

import base64
import json
import stat
import subprocess
from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING

import pytest

from rediacc_ci.core import bws_env
from rediacc_ci.release import renet_key_gate
from rediacc_ci.testrun import onprem_license as mod
from rediacc_ci.testrun import start_account

if TYPE_CHECKING:
    import pathlib

BEARER = "rdt_the_delegation_bearer"
SUB = "0b7e0e64-6d2b-4a7e-9a55-1f6f0f5c1a01"
NOW = datetime(2026, 12, 23, 9, 0, tzinfo=UTC)
SIGN = """
const crypto = require("crypto");
const { key, payload } = JSON.parse(require("fs").readFileSync(0, "utf8"));
const priv = crypto.createPrivateKey({ key: Buffer.from(key, "base64"), format: "der", type: "pkcs8" });
process.stdout.write(crypto.sign(null, Buffer.from(payload), priv).toString("base64"));
"""
Pair = dict[str, str]


@pytest.fixture(scope="module")
def root() -> Pair:
    """A pair standing in for the production root."""
    return start_account.generate_keys()


@pytest.fixture(scope="module")
def stack() -> Pair:
    """The pair a stack makes at `up`."""
    return start_account.generate_keys()


def iso(moment: datetime) -> str:
    return moment.strftime("%Y-%m-%dT%H:%M:%S.000Z")


def cert(signer: Pair, delegated: Pair, **changes: object) -> dict[str, str]:
    """A certificate signed as the account server signs one: Ed25519 over the base64 payload string."""
    fields: dict[str, object] = {
        "version": 1,
        "subscriptionId": SUB,
        "planCode": "PROFESSIONAL",
        "delegatedPublicKey": delegated["edPub"],
        "validFrom": iso(NOW),
        "validUntil": iso(NOW + timedelta(days=1)),
        **changes,
    }
    payload = base64.b64encode(json.dumps(fields).encode()).decode()
    signature = subprocess.run(
        ["node", "-e", SIGN],
        input=json.dumps({"key": signer["edPriv"], "payload": payload}),
        capture_output=True,
        text=True,
        check=True,
    ).stdout
    return {
        "payload": payload,
        "signature": signature,
        "publicKeyId": renet_key_gate.key_fingerprint(signer["edPub"]),
    }


def judge(signed: object, root: Pair, stack: Pair, now: datetime = NOW) -> str:
    return mod.check(signed, root["edPub"], SUB, stack["edPub"], now)


# ── the chain, with real signatures ─────────────────────────────────────────


def test_a_one_day_certificate_of_the_root_for_this_key_passes(root: Pair, stack: Pair) -> None:
    assert judge(cert(root, stack), root, stack) == iso(NOW + timedelta(days=1))


def test_an_expired_certificate_is_refused(root: Pair, stack: Pair) -> None:
    with pytest.raises(mod.LicenceError, match="expired at"):
        judge(cert(root, stack), root, stack, NOW + timedelta(days=1, seconds=1))


def test_a_certificate_of_another_subscription_is_refused(root: Pair, stack: Pair) -> None:
    signed = cert(root, stack, subscriptionId="11111111-6d2b-4a7e-9a55-1f6f0f5c1a01")
    with pytest.raises(mod.LicenceError, match="names subscription 11111111"):
        judge(signed, root, stack)


def test_a_locally_generated_root_is_refused_whatever_key_it_names(root: Pair, stack: Pair) -> None:
    local = start_account.generate_keys()
    with pytest.raises(mod.LicenceError, match="not the production key"):
        judge(cert(local, stack), root, stack)
    forged = {**cert(local, stack), "publicKeyId": renet_key_gate.key_fingerprint(root["edPub"])}
    with pytest.raises(mod.LicenceError, match="signature does not verify"):
        judge(forged, root, stack)


def test_a_certificate_for_another_key_is_refused(root: Pair, stack: Pair) -> None:
    with pytest.raises(mod.LicenceError, match="delegates to key"):
        judge(cert(root, start_account.generate_keys()), root, stack)


def test_a_certificate_longer_than_a_day_is_refused(root: Pair, stack: Pair) -> None:
    signed = cert(root, stack, validUntil=iso(NOW + timedelta(days=15)))
    with pytest.raises(mod.LicenceError, match="longer than the 1 day asked for"):
        judge(signed, root, stack)


@pytest.mark.parametrize(
    "signed", [None, {}, {"payload": "e30=", "signature": "", "publicKeyId": "x"}]
)
def test_an_answer_that_is_no_certificate_is_refused(
    root: Pair, stack: Pair, signed: object
) -> None:
    with pytest.raises(mod.LicenceError, match="no signed certificate"):
        judge(signed, root, stack)


def test_a_verifier_that_cannot_run_is_an_error_not_a_bad_signature(
    root: Pair, stack: Pair, monkeypatch: pytest.MonkeyPatch
) -> None:
    signed = cert(root, stack)

    def run(argv: list[str], **_kw: object) -> subprocess.CompletedProcess:
        return subprocess.CompletedProcess(argv, 3, "", "bad option")

    monkeypatch.setattr(mod.subprocess, "run", run)
    with pytest.raises(mod.LicenceError, match="could not be checked"):
        judge(signed, root, stack)


def test_an_unreadable_key_is_an_error_not_a_bad_signature(root: Pair, stack: Pair) -> None:
    signed = cert(root, stack)
    with pytest.raises(mod.LicenceError, match="node exited 2"):
        mod.signature_holds("bm90IGEga2V5", signed["payload"], signed["signature"])


# ── the request ─────────────────────────────────────────────────────────────


class Bench:
    def __init__(self, answer: mod.Answer) -> None:
        self.answer = answer
        self.asked: list[tuple[str, dict, str]] = []

    def __call__(self, path: str, body: dict, bearer: str) -> mod.Answer:
        self.asked.append((path, body, bearer))
        return self.answer


CREDENTIALS = mod.Credentials(BEARER, SUB)


def test_the_request_names_the_subscription_the_key_and_one_day() -> None:
    signed = {"payload": "p", "signature": "s", "publicKeyId": "k"}
    bench = Bench(mod.Answer(201, {"id": "cert-1", "cert": signed, "autoRenewToken": "never-kept"}))
    assert mod.request(bench, CREDENTIALS, "PUB") == ("cert-1", signed)
    assert bench.asked == [
        (
            "/account/api/v1/delegation/issue",
            {"subscriptionId": SUB, "delegatedPublicKey": "PUB", "validDays": 1},
            BEARER,
        )
    ]


@pytest.mark.parametrize(
    ("answer", "said"),
    [
        (mod.Answer(0, {}, "ConnectionRefusedError"), "bench did not answer"),
        (mod.Answer(403, {}, "", True), "allowlist"),
        (
            mod.Answer(403, {"error": "Missing required scope: delegation:issue"}),
            "HTTP 403: Missing required scope",
        ),
        (
            mod.Answer(409, {"code": "DELEGATION_CERT_ALREADY_ACTIVE", "existingCertId": "old-1"}),
            "old-1.*onprem_license_account revoke",
        ),
        (
            mod.Answer(429, {"code": "DELEGATION_CERT_RATE_LIMITED", "retryAfterSec": 60}),
            "HTTP 429",
        ),
        (mod.Answer(500, {}), "HTTP 500"),
        (mod.Answer(201, {"id": "x"}), "no certificate"),
    ],
)
def test_every_refusal_of_the_bench_is_a_failure_by_name(answer: mod.Answer, said: str) -> None:
    with pytest.raises(mod.LicenceError, match=said) as refused:
        mod.request(Bench(answer), CREDENTIALS, "PUB")
    assert BEARER not in str(refused.value)


def test_the_bench_is_the_one_origin_and_an_unreachable_one_is_status_0(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    hosts: list[str] = []

    class Down:
        def __init__(self, host: str, **_kw: object) -> None:
            hosts.append(host)

        def request(self, *_a: object, **_k: object) -> None:
            raise ConnectionRefusedError

        def close(self) -> None:
            return

    monkeypatch.setattr(mod.http.client, "HTTPSConnection", Down)
    assert mod.bench_post("/x", {}, BEARER) == mod.Answer(0, {}, "ConnectionRefusedError")
    assert ["https://" + h for h in hosts] == [mod.BENCH_ORIGIN]


# ── the credentials ─────────────────────────────────────────────────────────


def test_the_credentials_come_from_the_secret_store() -> None:
    asked: list[list[str]] = []

    def load(names: list[str], **_kw: object) -> tuple[dict[str, str], list[str], int]:
        asked.append(names)
        return dict(zip(names, (BEARER, SUB), strict=True)), [], 0

    assert mod.read_credentials(load) == CREDENTIALS
    assert asked == [[mod.BEARER_ENTRY, mod.SUBSCRIPTION_ENTRY]]
    assert BEARER not in repr(CREDENTIALS)


def test_an_absent_entry_or_store_names_the_command_that_makes_it() -> None:
    def absent(names: list[str], **_kw: object) -> tuple[dict[str, str], list[str], int]:
        return {names[1]: SUB}, [names[0]], 1

    with pytest.raises(mod.LicenceError, match="%s.*provision" % mod.BEARER_ENTRY):
        mod.read_credentials(absent)

    def closed(_names: list[str], **_kw: object) -> tuple[dict[str, str], list[str], int]:
        raise bws_env.RefusalError(["no token file"])

    with pytest.raises(mod.LicenceError, match="no token file"):
        mod.read_credentials(closed)


# ── the inbox ───────────────────────────────────────────────────────────────


def test_the_certificate_is_dropped_whole_into_a_private_inbox(tmp_path: pathlib.Path) -> None:
    folder = tmp_path / "licence"
    mod.drop(folder, {"payload": "p"})
    inbox = folder / "cert-inbox"
    assert stat.S_IMODE(inbox.stat().st_mode) == 0o700
    assert [p.name for p in inbox.iterdir()] == ["new.json"]
    assert json.loads((inbox / "new.json").read_text(encoding="utf-8")) == {
        "cert": {"payload": "p"}
    }
    assert mod.answered(folder) is None
    (inbox / "rejected.json").write_text("{}", encoding="utf-8")
    assert mod.answered(folder) == "rejected"
    (inbox / "rejected.json").unlink()
    (inbox / "applied.json").write_text("{}", encoding="utf-8")
    assert mod.answered(folder) == "applied"

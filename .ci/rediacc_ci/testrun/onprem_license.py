"""The licence chain of the on-premise test stack: a one-day delegation certificate for a key the stack makes itself (PLAN-rmcp-executor-hardening.md, Design 15; operator ruling ASKED:2026-12-23T08:21Z).

`onprem_stack up` makes its own Ed25519 pair, asks the bench for a certificate that delegates to it, and drops that certificate into the inbox of its account server. The server then embeds it in every licence it signs, and an unmodified release renet follows the chain to the production key it bakes. No renet build carries another key or a build tag (`release/renet_key_gate.py` refuses both), and the production private key never leaves the bench's Worker.

  - The request is `POST /account/api/v1/delegation/issue` with a token that holds `delegation:issue` for ONE dedicated test subscription and nothing else. The token and the subscription id are the store entries `ONPREM_DELEGATION_TOKEN` and `ONPREM_DELEGATION_SUBSCRIPTION_ID`, read in process through `core.bws_env`: they are on no command line, in no file and in no child's environment. `onprem_license_account provision` makes the subscription and both entries.
  - The answer is judged before the stack uses it (`check`), by the rules renet judges it by: signed by the production key, for this subscription and this key, inside its window, and no longer than the one day asked for.
  - The answer's `autoRenewToken` is dropped unread: a stack lives for less than its certificate.
  - `up --certificate throwaway` asks nobody: `issue_throwaway` signs the certificate with a root pair made for that one stack, and the account server is told to trust its public half. The certificate takes the same way as the bench's (the same `check`, the same inbox, the same adoption), and it needs no store entry and no network. No release renet accepts a licence under it, so it is for a stack that runs no renet: the container machine of the CI lane.
  - A subscription holds one active certificate, an expired one included, so the certificate of the last `up` has to be revoked before the next one: `onprem_license_account revoke`. The bench admits ten certificates per subscription and day.

Every failure is a `LicenceError` that names its cause. There is no fallback, because a stack whose licences renet refuses looks like a broken product.
"""

from __future__ import annotations

import base64
import binascii
import dataclasses
import hashlib
import http.client
import json
import os
import subprocess
import uuid
from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING, Literal
from urllib.parse import urlsplit

from rediacc_ci.core import bws_env, local_common
from rediacc_ci.ops import bench_access
from rediacc_ci.release import renet_key_gate
from rediacc_ci.well_known import BENCH_ORIGIN

if TYPE_CHECKING:
    import pathlib
    from collections.abc import Callable

BEARER_ENTRY = "ONPREM_DELEGATION_TOKEN"
SUBSCRIPTION_ENTRY = "ONPREM_DELEGATION_SUBSCRIPTION_ID"
ISSUE_PATH = "/account/api/v1/delegation/issue"
VALID_DAYS = 1
# The bench's clock and this host's may differ by this much.
CLOCK_SKEW = timedelta(minutes=5)
HTTP_TIMEOUT_S = 30
VERIFY_TIMEOUT_S = 30
ACCOUNT_TOOL = "PYTHONPATH=.ci python3 -m rediacc_ci.testrun.onprem_license_account"
CERT_NAME = "delegation-cert.json"
# The account server's certificate inbox beside the live file (private/account/src/services/cert-inbox.service.ts).
INBOX_NAME = "cert-inbox"
# Exit 0: verified; 1: a signature that does not verify; anything else: the check did not run.
VERIFY_PROGRAM = """
process.on("uncaughtException", (e) => { console.error(e.message); process.exit(2); });
const crypto = require("crypto");
const { key, payload, signature } = JSON.parse(require("fs").readFileSync(0, "utf8"));
const pub = crypto.createPublicKey({ key: Buffer.from(key, "base64"), format: "der", type: "spki" });
const good = crypto.verify(null, Buffer.from(payload), pub, Buffer.from(signature, "base64"));
process.exitCode = good ? 0 : 1;
"""
SIGN_PROGRAM = """
const crypto = require("crypto");
const { key, payload } = JSON.parse(require("fs").readFileSync(0, "utf8"));
const half = crypto.createPrivateKey({ key: Buffer.from(key, "base64"), format: "der", type: "pkcs8" });
process.stdout.write(crypto.sign(null, Buffer.from(payload), half).toString("base64"));
"""
# What a throwaway certificate allows (packages/shared/src/subscription/types.ts DelegationCert). The two machine numbers are no plan's own, so the `machines` suite sees whether the server took them from the certificate.
THROWAWAY_TERMS = {
    "version": 1,
    "planCode": "PROFESSIONAL",
    "maxMachines": 7,
    "maxNewMachines": 4,
    "licenses": 2,
    "maxRepositorySizeGb": 100,
    "maxRepoLicenseIssuancesPerMonth": 1000,
    "maxTotalIssuances": 1000,
    "genesisHash": "genesis",
    "genesisSequence": 0,
}
# packages/shared/src/subscription/delegation-cert-id.ts DELEGATION_CERT_ID_LENGTH
CERT_ID_LENGTH = 16


class LicenceError(Exception):
    """The stack has no licence chain; the message names why, and never a token."""


@dataclasses.dataclass(frozen=True)
class Credentials:
    bearer: str = dataclasses.field(repr=False)
    subscription_id: str


@dataclasses.dataclass(frozen=True)
class Answer:
    """One bench answer. Status 0 is no answer at all, with `error` naming why; `blocked` is Cloudflare's own refusal, which never reached the account server."""

    status: int
    body: dict
    error: str = ""
    blocked: bool = False


@dataclasses.dataclass(frozen=True)
class Certificate:
    cert_id: str
    signed: dict[str, str]
    valid_until: str


def read_credentials(
    load: Callable[..., tuple[dict[str, str], list[str], int]] = bws_env.load,
) -> Credentials:
    """The token and the subscription id, from the secret store and nowhere else."""
    names = [BEARER_ENTRY, SUBSCRIPTION_ENTRY]
    try:
        resolved, missing, _rc = load(names)
    except bws_env.RefusalError as exc:
        raise LicenceError(
            "the stack's delegation token cannot be read from the secret store: %s"
            % " ".join(line.strip() for line in exc.lines)
        ) from None
    if missing:
        raise LicenceError(
            "the secret store holds no %s; `%s provision` makes the test subscription and its token"
            % (" and no ".join(missing), ACCOUNT_TOOL)
        )
    return Credentials(resolved[BEARER_ENTRY], resolved[SUBSCRIPTION_ENTRY])


def production_key(root: pathlib.Path) -> str:
    """The public key this tree's renet bakes, from the same source its build reads; a retired one is refused."""
    try:
        key = local_common.resolve_renet_account_key(str(root / "private" / "renet"), os.environ)
        renet_key_gate.expected_fingerprint(key)
    except (local_common.LocalCommonError, renet_key_gate.KeyGateError) as exc:
        raise LicenceError("the production public key is not usable: %s" % exc) from None
    return key


def bench_post(path: str, body: dict, bearer: str) -> Answer:
    """One JSON POST to the bench, the only origin this module knows. The token travels in the header, never on argv."""
    connection = http.client.HTTPSConnection(urlsplit(BENCH_ORIGIN).netloc, timeout=HTTP_TIMEOUT_S)
    try:
        connection.request(
            "POST",
            path,
            body=json.dumps(body),
            headers={"Content-Type": "application/json", "Authorization": "Bearer " + bearer},
        )
        response = connection.getresponse()
        raw = response.read()
        blocked = bench_access.is_edge_block(response.status, dict(response.headers.items()), raw)
        status = response.status
    except (OSError, http.client.HTTPException) as exc:
        return Answer(0, {}, type(exc).__name__)
    finally:
        connection.close()
    try:
        decoded = json.loads(raw)
    except ValueError:
        decoded = {}
    return Answer(status, decoded if isinstance(decoded, dict) else {}, blocked=blocked)


def request(
    post: Callable[[str, dict, str], Answer], credentials: Credentials, public_key: str
) -> tuple[str, dict[str, str]]:
    """The id and the signed certificate the bench issues for `public_key`; every other answer raises."""
    answer = post(
        ISSUE_PATH,
        {
            "subscriptionId": credentials.subscription_id,
            "delegatedPublicKey": public_key,
            "validDays": VALID_DAYS,
        },
        credentials.bearer,
    )
    if answer.status == 0:
        raise LicenceError(
            "the bench did not answer %s%s (%s)" % (BENCH_ORIGIN, ISSUE_PATH, answer.error)
        )
    if answer.blocked:
        raise LicenceError(bench_access.ALLOWLIST_MESSAGE)
    body = answer.body
    if body.get("code") == "DELEGATION_CERT_ALREADY_ACTIVE":
        raise LicenceError(
            "the test subscription still holds the certificate of an earlier stack (%s); run `%s revoke`, then `up` again"
            % (body.get("existingCertId"), ACCOUNT_TOOL)
        )
    if answer.status not in (200, 201):
        raise LicenceError(
            "the bench refused the certificate, HTTP %d: %s %s"
            % (answer.status, body.get("error") or "no reason given", body.get("code") or "")
        )
    signed, cert_id = body.get("cert"), body.get("id")
    if not isinstance(signed, dict) or not isinstance(cert_id, str):
        raise LicenceError("the bench answered HTTP %d with no certificate" % answer.status)
    return cert_id, signed


def sign(private_key: str, payload: str) -> str:
    """The Ed25519 signature of the payload string, made by node. The private half travels on stdin, never on argv or in a file."""
    try:
        done = subprocess.run(
            ["node", "-e", SIGN_PROGRAM],
            input=json.dumps({"key": private_key, "payload": payload}),
            capture_output=True,
            text=True,
            check=False,
            timeout=VERIFY_TIMEOUT_S,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise LicenceError(
            "the throwaway certificate could not be signed: %s" % type(exc).__name__
        ) from None
    if done.returncode != 0 or not done.stdout:
        # node's own text stays out: it can quote the input it could not read.
        raise LicenceError(
            "the throwaway certificate could not be signed: node exited %d" % done.returncode
        )
    return done.stdout


def issue_throwaway(
    root_private: str, root_public: str, subscription_id: str, delegated_key: str, now: datetime
) -> tuple[str, dict[str, str]]:
    """The id and the signed certificate of a root pair made for one stack, in the shape `request` answers."""
    start = now.isoformat()
    fields = {
        **THROWAWAY_TERMS,
        "subscriptionId": subscription_id,
        "delegatedPublicKey": delegated_key,
        "validFrom": start,
        "validUntil": (now + timedelta(days=VALID_DAYS)).isoformat(),
        "issuedAt": start,
    }
    payload = base64.b64encode(json.dumps(fields).encode()).decode()
    signed = {
        "payload": payload,
        "signature": sign(root_private, payload),
        "publicKeyId": renet_key_gate.key_fingerprint(root_public),
    }
    return hashlib.sha256(payload.encode()).hexdigest()[:CERT_ID_LENGTH], signed


def throwaway_subscription() -> str:
    """The id of a subscription no other server knows; the stack's own org is moved to it."""
    return str(uuid.uuid4())


def signature_holds(public_key: str, payload: str, signature: str) -> bool:
    """Whether `signature` is `public_key`'s Ed25519 signature over the payload string, checked by node (the system Python has no Ed25519)."""
    try:
        done = subprocess.run(
            ["node", "-e", VERIFY_PROGRAM],
            input=json.dumps({"key": public_key, "payload": payload, "signature": signature}),
            capture_output=True,
            text=True,
            check=False,
            timeout=VERIFY_TIMEOUT_S,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise LicenceError(
            "the certificate's signature could not be checked: %s" % type(exc).__name__
        ) from None
    if done.returncode not in (0, 1):
        raise LicenceError(
            "the certificate's signature could not be checked: node exited %d: %s"
            % (done.returncode, done.stderr.strip()[-200:])
        )
    return done.returncode == 0


def _instant(cert: dict, field: str) -> datetime:
    try:
        return datetime.fromisoformat(str(cert.get(field))).astimezone(UTC)
    except ValueError:
        raise LicenceError("the certificate has no readable %s" % field) from None


def check(
    signed: object,
    root_key: str,
    subscription_id: str,
    delegated_key: str,
    now: datetime,
    verify: Callable[[str, str, str], bool] = signature_holds,
) -> str:
    """The end of a certificate an unmodified release renet accepts for `delegated_key`; anything else raises. The rules are those of renet's `verifyDelegationCert` and `ValidateRepoTwoLevel`, plus the one-day bound."""
    fields = ("payload", "signature", "publicKeyId")
    if not isinstance(signed, dict) or not all(
        isinstance(signed.get(f), str) and signed[f] for f in fields
    ):
        raise LicenceError("the bench answered no signed certificate")
    root_id = renet_key_gate.key_fingerprint(root_key)
    if signed["publicKeyId"] != root_id:
        raise LicenceError(
            "the certificate is signed by key %s, not the production key %s a release renet trusts"
            % (signed["publicKeyId"], root_id)
        )
    if not verify(root_key, signed["payload"], signed["signature"]):
        raise LicenceError(
            "the certificate's signature does not verify under the production key %s" % root_id
        )
    try:
        cert = json.loads(base64.b64decode(signed["payload"], validate=True))
    except (binascii.Error, ValueError):
        cert = None
    if not isinstance(cert, dict):
        raise LicenceError("the certificate's payload is not readable")
    if cert.get("subscriptionId") != subscription_id:
        raise LicenceError(
            "the certificate names subscription %s, not the stack's %s"
            % (cert.get("subscriptionId"), subscription_id)
        )
    try:
        delegated = renet_key_gate.key_fingerprint(str(cert.get("delegatedPublicKey")))
    except renet_key_gate.KeyGateError:
        delegated = "(unreadable)"
    own = renet_key_gate.key_fingerprint(delegated_key)
    if delegated != own:
        raise LicenceError(
            "the certificate delegates to key %s, not the stack's %s" % (delegated, own)
        )
    start, end = _instant(cert, "validFrom"), _instant(cert, "validUntil")
    if now > end:
        raise LicenceError("the certificate expired at %s" % cert["validUntil"])
    if now + CLOCK_SKEW < start:
        raise LicenceError("the certificate is not valid before %s" % cert["validFrom"])
    if end - start > timedelta(days=VALID_DAYS) + CLOCK_SKEW:
        raise LicenceError(
            "the certificate runs until %s, longer than the %d day asked for"
            % (cert["validUntil"], VALID_DAYS)
        )
    return str(cert["validUntil"])


def machine_numbers(signed: dict[str, str]) -> tuple[int | None, int | None]:
    """The machines, and the new machines at once, a certificate that passed `check` allows; None for a number it does not name. Read here, because the image's server keeps the file as root."""
    cert = json.loads(base64.b64decode(signed["payload"], validate=True))
    named = [cert.get("maxMachines"), cert.get("maxNewMachines")]
    machines, new = (n if isinstance(n, int) else None for n in named)
    return machines, new


def make_inbox(folder: pathlib.Path) -> pathlib.Path:
    """The inbox under `folder`, made here so that both directories belong to this user: the image's server runs as root, and what it writes into them can then still be deleted."""
    inbox = folder / INBOX_NAME
    folder.mkdir(parents=True, exist_ok=True, mode=0o700)
    inbox.mkdir(exist_ok=True, mode=0o700)
    return inbox


def drop(folder: pathlib.Path, signed: dict[str, str]) -> None:
    """Hand the certificate to the running server: written whole, then renamed, as the inbox asks."""
    inbox = make_inbox(folder)
    partial = inbox / "new.json.tmp"
    partial.write_text(json.dumps({"cert": signed}) + "\n", encoding="utf-8")
    partial.rename(inbox / "new.json")


def answered(folder: pathlib.Path) -> Literal["applied", "rejected"] | None:
    """The server's answer, by which file it left: the image writes it as root with mode 0600, so it can be seen here but not read."""
    inbox = folder / INBOX_NAME
    if (inbox / "applied.json").exists():
        return "applied"
    return "rejected" if (inbox / "rejected.json").exists() else None

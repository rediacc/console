"""Company secrets for an Enterprise company's account Worker (agent/plans/PLAN-enterprise-isolation.md D2).

WHAT A COMPANY GETS. Generated per company: the X25519 pair (a shared one would let one breached Worker open another company's captured request tunnel), `ACCOUNT_JWT_SECRET`, `ACCOUNT_CONFIG_SERVER_KEY` (stored durably, because losing it loses layer 3 of the config store), `ACCOUNT_SERVER_API_KEY`, `ACCOUNT_BACKUP_STORE_KEK` and the incident-report signing pair `REPORT_ED25519_{PRIVATE,PUBLIC}_KEY` (one Ed25519 key per company, base64 PKCS8 and SPKI like the shared Workers' regional pair, so one company's reports never verify under another's key). Minted per company: an IAM user on the shared SES sender, allowed `ses:SendEmail` and `ses:SendRawEmail` only, and an R2 token scoped to object read and write on `backups-<company>`, pushed as R2's S3 pair (the token id and sha256 of its value, as rotation's `r2-keypair` shape does); two more R2 tokens, scoped the same way to `configs-<company>` and to `audit-<company>`, are kept in the store only (`BUCKET_KEYS`), since the Worker binds those buckets and only the lifecycle verbs reach them over S3. When the region's forensics endpoint is handed in, a fourth R2 token, `enterprise-<id>-forensics`, scoped to object read and write on `forensics-<company>` in the evidence account the endpoint names (PLAN-forensics-shipping D4), is pushed as `ACCOUNT_FORENSICS_S3_{ACCESS_KEY_ID,SECRET_ACCESS_KEY}` beside that endpoint; with no endpoint all three are empty and the Worker's forensics routes answer 503, the shared Workers' own rule. Derived per company: the contact and alerts senders `contact@` and `alerts@` the SES sender's domain (the only domain the company's SES user may send from), and the two recipients from the company config (`Company.contact_email`, `Company.alerts_email`), `ROOT_EMAIL` when it names none. Shared and handed in by the caller: the Ed25519 PUBLIC key, the Turnstile secret, the region's OTLP credentials and forensics endpoint (`ACCOUNT_FORENSICS_S3_ENDPOINT_<SUFFIX>`, optional), the SES sender, `ROOT_EMAIL`, and the shared ops-health ingest token, which is never pushed: the Worker gets its own `OPS_HEALTH_INGEST_TOKEN` derived from it (`company_ingest_token`), good for its own masked heartbeat source only; the SES region is the region's `sesRegion` from regions.json, the one the IAM user's policy allows. Absent, and refused if offered: the Ed25519 private key (the signer holds it), `FREE_LICENSE_HMAC_KEY` (a company issues no FREE licences), Stripe and every `SELLER_*` (contract billing lives outside). The shared pusher demands the FREE key (`set_account_worker_secrets.REQUIRED_NONEMPTY`), so a company has its own `COMPANY_REQUIRED`.

OPAQUE NAMES. A company is known outside its control row by `c<16 hex>`, drawn from the OS's randomness and never derived from the name: a hash of a guessable company name is reversed by a dictionary. Store entries are `<id>_<WORKER KEY>` in OpenBao at `enterprise/<id>/<KEY>`, the Cloudflare tokens are `enterprise-<id>-backups`, `enterprise-<id>-configs`, `enterprise-<id>-audit` and `enterprise-<id>-forensics`, and the IAM user `rediacc-ses-<id>`. The bucket and Worker names carry the label, as the Design's Shape fixes; they appear inside the Worker payload and in wrangler's `--name`, never in a store name.

NO VALUE IN ARGV, A LOG LINE OR AN EXCEPTION. Values reach wrangler as one JSON document on its STDIN through `set_account_worker_secrets.wrangler_argv`, and wrangler's output is captured, not echoed, since it can name the Worker. The OpenBao write goes through `bao_env.write_value`, whose request body rides the HTTPS connection, never argv. Every refusal names keys and the opaque id only. A seam that raises is re-raised as `SecretsError` carrying the step and the exception's TYPE, because an external error text may quote what it was handed. Every `SecretsError` that translates another exception is raised AFTER the except block has closed, so it carries neither `__cause__` nor `__context__`: `from None` inside the block only hides the original from the printed traceback, and the original stays reachable as `__context__`. The production adapters translate their libraries' own errors the same way.

DURABLE BEFORE PUSHED, AND RESUMABLE. Each generated or minted value is written to the store before the push, and a rerun reuses whatever the store already holds, so `enterprise add` resumes without regenerating the config server key or minting a second token. Each pair (X25519, SES, R2's S3 pair) is ONE store entry, `<id>_<PAIR>` holding a JSON object of both halves, so a crash between two writes cannot leave half a pair; an entry missing a half is refused, because the missing half cannot be re-derived. The minters resume too: the IAM minter continues from a user an earlier run created, and both minters revoke what an earlier run minted but never stored (the IAM user's access keys, the same-named Cloudflare token), because the store is the only place a minted secret can be recovered from and the minters run only when the store holds no pair. Every caller-supplied value, the OTLP credential's JSON shape included, is checked before the store is read, anything is minted or anything is written.

THE COMPANY EXECUTOR KEY (agent/plans/PLAN-config-unlock-security.md Design E9, docs/DESIGN-EXECUTOR-SIGNER.md). `rotate_executor_key` draws one Ed25519 key per company on every run, so a reapply that runs the secrets step rotates it: the pair is written to the store first as one entry, `<id>_COMPANY_EXECUTOR_KEYPAIR` (`BaoStore.put` writes a new version of the entry), then the private half reaches the company proxy as the Worker secret `EXECUTOR_IDENTITY_KEY` and the public half the company account Worker as `EXECUTOR_PUBLIC_KEY`, each as the JSON document on the stdin of its own `wrangler secret bulk`. The account Worker asks its signer to certify that public key; no client pins it. The public half is returned and recorded by the onboarding step; the private half never reaches argv, a log line, the report or an exception.

A ROLLED-BACK DEPLOY BLOCKS THE PUSH. `wrangler secret bulk` changes the deployed version only, and Cloudflare refuses it while a newer upload is not deployed, which a rolled-back deploy leaves behind. The push raises `VersionNotDeployedError` and nothing serving changes. `wrangler versions secret bulk` is not used: it patches the newest version, which is the rolled-back code. `enterprise reapply` deploys first and then pushes (`reapply`).

EVERY EXTERNAL CALL IS A SEAM. `provision` takes a `Store`, a `Minter` and a `push` callable; the production adapters (`BaoStore`, `CloudflareMinter`, `IamMinter`, `wrangler_push`) take their transports as arguments too, so `tests/test_enterprise_secrets.py` drives all of it with fakes and nothing reaches OpenBao, Cloudflare or AWS.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import subprocess
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any, Protocol

from rediacc_ci import paths
from rediacc_ci.core import awscli, bao_env
from rediacc_ci.deploy import set_account_worker_secrets
from rediacc_ci.enterprise import configs, names
from rediacc_ci.ops import cf_auth

if TYPE_CHECKING:
    import pathlib

RandomBytes = Callable[[int], bytes]

# The opaque id: `c` and 16 lowercase hex characters (64 random bits). Inside the leak gate's `c[0-9a-f]{8,}` and the control schema's CHECK.
COMPANY_ID = re.compile(r"c[0-9a-f]{16}")
STORE_NAME = re.compile(r"c[0-9a-f]{16}_[A-Z][A-Z0-9_]*")
_WORKER_KEY = re.compile(r"[A-Z][A-Z0-9_]*")

X25519_PKCS8_PREFIX = bytes.fromhex("302e020100300506032b656e04220420")
ED25519_PKCS8_PREFIX = bytes.fromhex("302e020100300506032b657004220420")
ED25519_SPKI_PREFIX = bytes.fromhex("302a300506032b6570032100")
# The company executor key: one store entry holding both halves, and the Worker secret each half becomes.
EXECUTOR_ENTRY = "COMPANY_EXECUTOR_KEYPAIR"
EXECUTOR_PRIVATE = "EXECUTOR_IDENTITY_KEY"
EXECUTOR_PUBLIC = "EXECUTOR_PUBLIC_KEY"
X25519_SPKI_PREFIX = bytes.fromhex("302a300506032b656e032100")

# Generated here, one fresh value per company.
GENERATED: tuple[str, ...] = (
    "ACCOUNT_X25519_PRIVATE_KEY",
    "ACCOUNT_X25519_PUBLIC_KEY",
    "ACCOUNT_JWT_SECRET",
    "ACCOUNT_CONFIG_SERVER_KEY",
    "ACCOUNT_SERVER_API_KEY",
    "ACCOUNT_BACKUP_STORE_KEK",
)
X25519_PAIR = ("ACCOUNT_X25519_PRIVATE_KEY", "ACCOUNT_X25519_PUBLIC_KEY")
SES_PAIR = ("AWS_SES_ACCESS_KEY_ID", "AWS_SES_SECRET_ACCESS_KEY")
BACKUP_PAIR = ("ACCOUNT_BACKUP_S3_ACCESS_KEY_ID", "ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY")
# The key over the company's configs bucket only. Not a Worker secret (the Worker binds that bucket), so it is outside MINTED and the payload; the lifecycle verbs read and empty the bucket with it.
CONFIGS_PAIR = ("COMPANY_CONFIGS_S3_ACCESS_KEY_ID", "COMPANY_CONFIGS_S3_SECRET_ACCESS_KEY")
CONFIGS_ENTRY = "COMPANY_CONFIGS_S3_KEYPAIR"
# The key over the company's audit bucket only, kept the same way as the configs key: the Worker binds the bucket, and the lifecycle verbs read and empty it with this key.
AUDIT_PAIR = ("COMPANY_AUDIT_S3_ACCESS_KEY_ID", "COMPANY_AUDIT_S3_SECRET_ACCESS_KEY")
AUDIT_ENTRY = "COMPANY_AUDIT_S3_KEYPAIR"
BACKUP_ENTRY = "ACCOUNT_BACKUP_S3_KEYPAIR"
MINTED: tuple[str, ...] = (*SES_PAIR, *BACKUP_PAIR)
# The incident-report signing pair, generated per company and drawn after every GENERATED value, so adding it moved none of them.
REPORT_PAIR = ("REPORT_ED25519_PRIVATE_KEY", "REPORT_ED25519_PUBLIC_KEY")
REPORT_ENTRY = "REPORT_ED25519_KEYPAIR"
# The key over the company's forensics bucket in the evidence account, minted only when the region hands in its forensics endpoint.
FORENSICS_PAIR = ("ACCOUNT_FORENSICS_S3_ACCESS_KEY_ID", "ACCOUNT_FORENSICS_S3_SECRET_ACCESS_KEY")
FORENSICS_ENTRY = "ACCOUNT_FORENSICS_S3_KEYPAIR"
FORENSICS_ENDPOINT_KEY = "ACCOUNT_FORENSICS_S3_ENDPOINT"
OWNED: tuple[str, ...] = (*GENERATED, *REPORT_PAIR, *MINTED, *FORENSICS_PAIR)

# Each pair is one store entry holding both halves as a JSON object, so it is written atomically.
PAIRS: dict[str, tuple[str, str]] = {
    "ACCOUNT_X25519_KEYPAIR": X25519_PAIR,
    "AWS_SES_KEYPAIR": SES_PAIR,
    "ACCOUNT_BACKUP_S3_KEYPAIR": BACKUP_PAIR,
    "COMPANY_CONFIGS_S3_KEYPAIR": CONFIGS_PAIR,
    "COMPANY_AUDIT_S3_KEYPAIR": AUDIT_PAIR,
    REPORT_ENTRY: REPORT_PAIR,
    FORENSICS_ENTRY: FORENSICS_PAIR,
}
SINGLES: tuple[str, ...] = tuple(k for k in GENERATED if k not in X25519_PAIR)
# The store entry keys: one per unpaired generated secret, one per pair.
STORED: tuple[str, ...] = (*SINGLES, *PAIRS)

# Shared values the caller hands in, already fanned in for the company's region.
SHARED: tuple[str, ...] = (
    "ACCOUNT_ED25519_PUBLIC_KEY",
    "CLOUDFLARE_TURNSTILE_SECRET_KEY",
    "OBS_OTLP_CREDENTIALS",
    "AWS_SES_REGION",
    "AWS_SES_FROM",
    "AWS_SES_CONFIGURATION_SET",
    "ROOT_EMAIL",
    "OPS_HEALTH_INGEST_TOKEN",
    # The evidence account's S3 host for the company's jurisdiction; optional, "" while the region has no forensics store.
    FORENSICS_ENDPOINT_KEY,
)
# The shared ops-health ingest token is handed in but never pushed: the Worker gets its company's own token, derived from it (company_ingest_token).
INGEST_KEY = "OPS_HEALTH_INGEST_TOKEN"
INGEST_DERIVATION_LABEL = "company-ingest:"
# Computed from the company, not secret.
DERIVED: tuple[str, ...] = ("ACCOUNT_BACKUP_S3_ENDPOINT", "ACCOUNT_BACKUP_S3_BUCKET")
# The contact and alerts senders and recipients (private/account email.service.ts `MailRouting`), derived per company (`mail_addresses`).
MAIL_KEYS: tuple[str, ...] = (
    "CONTACT_FROM_EMAIL",
    "ALERTS_FROM_EMAIL",
    "CONTACT_NOTIFY_EMAIL",
    "ALERTS_NOTIFY_EMAIL",
)

# The keys a company had before the report pair, the forensics connection and the mail addresses keep their places; those follow. `rediacc_ci.deploy.account_secret_set` holds this tuple to the shared pusher's full set (path `enterprise`): a key added there must be pushed here or declared omitted there with its reason.
PAYLOAD_KEYS: tuple[str, ...] = (
    *GENERATED,
    *MINTED,
    *(k for k in SHARED if k != FORENSICS_ENDPOINT_KEY),
    *DERIVED,
    *REPORT_PAIR,
    FORENSICS_ENDPOINT_KEY,
    *FORENSICS_PAIR,
    *MAIL_KEYS,
)

# Every payload key that must be non-empty. AWS_SES_FROM and AWS_SES_CONFIGURATION_SET stay optional, as on the shared tier, and the forensics triple is all set or all empty.
COMPANY_REQUIRED: tuple[str, ...] = tuple(
    k
    for k in PAYLOAD_KEYS
    if k
    not in ("AWS_SES_FROM", "AWS_SES_CONFIGURATION_SET", FORENSICS_ENDPOINT_KEY, *FORENSICS_PAIR)
)

# Never on a company Worker.
FORBIDDEN: tuple[str, ...] = (
    "ACCOUNT_ED25519_PRIVATE_KEY",
    "FREE_LICENSE_HMAC_KEY",
    "STRIPE_SECRET_KEY",
    "STRIPE_WEBHOOK_SECRET",
    *(k for k, _v, _s in set_account_worker_secrets.KEYS if k.startswith("SELLER_")),
)

OTLP_KEY = "OBS_OTLP_CREDENTIALS"
R2_BUCKET_SCOPE = "com.cloudflare.edge.r2.bucket"
# An R2 S3 host: the 32-hex account id, then the jurisdiction label when the bucket has one.
R2_ENDPOINT = re.compile(r"https://([0-9a-f]{32})\.(?:([a-z]+)\.)?r2\.cloudflarestorage\.com")
MAIL_ADDRESS = re.compile(r"[^@\s<>]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+")
SENDER_DOMAIN = re.compile(r"[a-z0-9-]+(\.[a-z0-9-]+)+")
R2_BUCKET_PERMISSIONS = (
    "Workers R2 Storage Bucket Item Read",
    "Workers R2 Storage Bucket Item Write",
)

# What a seam may raise. Anything else is a bug here and propagates as itself.
SEAM_ERRORS = (
    OSError,
    RuntimeError,
    ValueError,
    LookupError,
    TypeError,
    AttributeError,
    subprocess.SubprocessError,
)


class SecretsError(RuntimeError):
    """A refusal or a failed step. The message names keys and the opaque id, never a value or the company label."""


# --- opaque ids and names --------------------------------------------------------


class VersionNotDeployedError(SecretsError):
    """Cloudflare refused a secret change because the newest uploaded version of the Worker is not the deployed one; a deploy clears it."""


# What `wrangler_push` returns for that refusal, whichever of the two codes Cloudflare gave; no process exit status reaches this value.
VERSION_NOT_DEPLOYED_RC = 10215
# The sentence wrangler prints for codes 10214 and 10215.
VERSION_NOT_DEPLOYED_SAID = "latest version of your Worker isn't currently deployed"


def _push_error(company_id: str, what: str, rc: int) -> SecretsError:
    """The refusal of a failed push. Wrangler's output stays withheld, so the one known cause is named here."""
    if rc == VERSION_NOT_DEPLOYED_RC:
        return VersionNotDeployedError(
            "company %s: %s was refused: the newest uploaded version of the Worker is not the deployed one (Cloudflare code 10214 or 10215, left by a rolled-back deploy); a deploy clears it, and `enterprise reapply` deploys first"
            % (company_id, what)
        )
    return SecretsError(
        "company %s: %s exited %d; its output is withheld because it names the Worker"
        % (company_id, what, rc)
    )


def new_company_id(random_bytes: RandomBytes = os.urandom) -> str:
    return "c" + random_bytes(8).hex()


def _check_id(company_id: str) -> str:
    if not isinstance(company_id, str) or not COMPANY_ID.fullmatch(company_id):
        raise SecretsError("not an opaque company id (c and 16 lowercase hex characters)")
    return company_id


def store_name(company_id: str, key: str) -> str:
    """`<id>_<KEY>`, the name a company secret is known by; its OpenBao path is `bao_path_of`'s."""
    _check_id(company_id)
    if not _WORKER_KEY.fullmatch(key):
        raise SecretsError("store key %r is not an UPPER_SNAKE Worker key" % key)
    return "%s_%s" % (company_id, key)


@dataclass(frozen=True)
class Company:
    id: str
    name: str
    region: str
    cf_account_id: str
    r2_jurisdiction: str | None = None
    # A bench company is not watched (operator ruling ASKED:2026-11-28T18:14Z), so its Worker is pushed an EMPTY ingest token instead of a derived one the ops-health Worker would accept.
    bench: bool = False
    # The company config's contact and alerts recipients; "" mails ROOT_EMAIL, the Worker's own fallback.
    contact_email: str = ""
    alerts_email: str = ""

    def __post_init__(self) -> None:
        _check_id(self.id)
        for label, value in (
            ("contact_email", self.contact_email),
            ("alerts_email", self.alerts_email),
        ):
            if value and not MAIL_ADDRESS.fullmatch(value):
                raise SecretsError("company %s: %s is not a mail address" % (self.id, label))
        try:
            names.check(self.name)
            usable = True
        except names.CompanyNameError:
            usable = False
        if not usable:
            raise SecretsError("company %s has an unusable name" % self.id)

    @property
    def worker(self) -> str:
        return "account-%s" % self.name

    @property
    def backup_bucket(self) -> str:
        return "backups-%s" % self.name

    @property
    def backup_endpoint(self) -> str:
        jurisdiction = "%s." % self.r2_jurisdiction if self.r2_jurisdiction else ""
        return "https://%s.%sr2.cloudflarestorage.com" % (self.cf_account_id, jurisdiction)

    @property
    def configs_bucket(self) -> str:
        return "configs-%s" % self.name

    def _resource(self, bucket: str) -> str:
        return "%s.%s_%s_%s" % (
            R2_BUCKET_SCOPE,
            self.cf_account_id,
            self.r2_jurisdiction or "default",
            bucket,
        )

    @property
    def bucket_resource(self) -> str:
        return self._resource(self.backup_bucket)

    @property
    def configs_resource(self) -> str:
        return self._resource(self.configs_bucket)

    @property
    def audit_bucket(self) -> str:
        return "audit-%s" % self.name

    @property
    def audit_resource(self) -> str:
        return self._resource(self.audit_bucket)

    @property
    def forensics_bucket(self) -> str:
        return "forensics-%s" % self.name

    def forensics_resource(self, endpoint: str) -> str:
        """The token resource of `forensics-<company>` in the evidence account `endpoint` names. Refused unless the endpoint is an R2 host whose jurisdiction label is the company's own, since the bucket follows the company's jurisdiction and a host of another one cannot reach it."""
        match = R2_ENDPOINT.fullmatch(endpoint)
        if not match or match.group(2) != self.r2_jurisdiction:
            raise SecretsError(
                "company %s: %s is not an R2 host of the company's jurisdiction"
                % (self.id, FORENSICS_ENDPOINT_KEY)
            )
        return "%s.%s_%s_%s" % (
            R2_BUCKET_SCOPE,
            match.group(1),
            self.r2_jurisdiction or "default",
            self.forensics_bucket,
        )


def r2_token_name(company: Company) -> str:
    return "enterprise-%s-backups" % company.id


def configs_token_name(company: Company) -> str:
    return "enterprise-%s-configs" % company.id


def audit_token_name(company: Company) -> str:
    return "enterprise-%s-audit" % company.id


def forensics_token_name(company: Company) -> str:
    return "enterprise-%s-forensics" % company.id


def ses_user_name(company: Company) -> str:
    return "rediacc-ses-%s" % company.id


# --- generation ------------------------------------------------------------------

_P = 2**255 - 19
_A24 = 121665


def x25519_public(private: bytes) -> bytes:
    """The X25519 public key of a 32-byte private scalar (RFC 7748 section 5, base point 9)."""
    if len(private) != 32:
        raise SecretsError("an X25519 private key is 32 bytes")
    k = bytearray(private)
    k[0] &= 248
    k[31] &= 127
    k[31] |= 64
    scalar = int.from_bytes(k, "little")
    x1, x2, z2, x3, z3, swap = 9, 1, 0, 9, 1, 0
    for t in reversed(range(255)):
        bit = (scalar >> t) & 1
        swap ^= bit
        if swap:
            x2, x3, z2, z3 = x3, x2, z3, z2
        swap = bit
        a, b = (x2 + z2) % _P, (x2 - z2) % _P
        aa, bb = a * a % _P, b * b % _P
        e = (aa - bb) % _P
        c, d = (x3 + z3) % _P, (x3 - z3) % _P
        da, cb = d * a % _P, c * b % _P
        x3 = (da + cb) ** 2 % _P
        z3 = x1 * (da - cb) ** 2 % _P
        x2 = aa * bb % _P
        z2 = e * (aa + _A24 * e) % _P
    if swap:
        x2, z2 = x3, z3
    return (x2 * pow(z2, _P - 2, _P) % _P).to_bytes(32, "little")


_ED_Q = 2**255 - 19
_ED_L = 2**252 + 27742317777372353535851937790883648493
_ED_D = -121665 * pow(121666, _ED_Q - 2, _ED_Q) % _ED_Q
_ED_I = pow(2, (_ED_Q - 1) // 4, _ED_Q)


def _ed_xrecover(y: int) -> int:
    xx = (y * y - 1) * pow(_ED_D * y * y + 1, _ED_Q - 2, _ED_Q)
    x = pow(xx, (_ED_Q + 3) // 8, _ED_Q)
    if (x * x - xx) % _ED_Q != 0:
        x = (x * _ED_I) % _ED_Q
    return _ED_Q - x if x % 2 else x


_ED_BY = 4 * pow(5, _ED_Q - 2, _ED_Q) % _ED_Q
_ED_B = (_ed_xrecover(_ED_BY), _ED_BY, 1, _ed_xrecover(_ED_BY) * _ED_BY % _ED_Q)


def _ed_add(
    p: tuple[int, int, int, int], q: tuple[int, int, int, int]
) -> tuple[int, int, int, int]:
    """Extended-coordinate point addition on edwards25519 (RFC 8032 section 5.1.4)."""
    x1, y1, z1, t1 = p
    x2, y2, z2, t2 = q
    a = (y1 - x1) * (y2 - x2) % _ED_Q
    b = (y1 + x1) * (y2 + x2) % _ED_Q
    c = t1 * 2 * _ED_D * t2 % _ED_Q
    dd = z1 * 2 * z2 % _ED_Q
    e, f, g, h = b - a, dd - c, dd + c, b + a
    return (e * f % _ED_Q, g * h % _ED_Q, f * g % _ED_Q, e * h % _ED_Q)


def ed25519_public(seed: bytes) -> bytes:
    """The Ed25519 public key of a 32-byte private seed (RFC 8032 section 5.1.5)."""
    if len(seed) != 32:
        raise SecretsError("an Ed25519 private key is 32 bytes")
    h = hashlib.sha512(seed).digest()
    a = int.from_bytes(h[:32], "little")
    a &= (1 << 254) - 8
    a |= 1 << 254
    point = (0, 1, 1, 0)
    addend = _ED_B
    while a:
        if a & 1:
            point = _ed_add(point, addend)
        addend = _ed_add(addend, addend)
        a >>= 1
    x, y, z, _t = point
    zi = pow(z, _ED_Q - 2, _ED_Q)
    x, y = x * zi % _ED_Q, y * zi % _ED_Q
    return (y | ((x & 1) << 255)).to_bytes(32, "little")


def executor_keypair(random_bytes: RandomBytes = os.urandom) -> dict[str, str]:
    """A fresh company executor key: the private half as base64 PKCS8 (what `loadExecutorIdentity` imports) and the public half as base64 SPKI (what the signer certifies)."""
    seed = random_bytes(32)
    return {
        EXECUTOR_PRIVATE: base64.b64encode(ED25519_PKCS8_PREFIX + seed).decode(),
        EXECUTOR_PUBLIC: base64.b64encode(ED25519_SPKI_PREFIX + ed25519_public(seed)).decode(),
    }


def _token(random_bytes: RandomBytes) -> str:
    """48 random bytes, base64url without padding: 64 characters, over every `min(32)` in the Worker schema."""
    return base64.urlsafe_b64encode(random_bytes(48)).rstrip(b"=").decode("ascii")


def generate(random_bytes: RandomBytes = os.urandom) -> dict[str, str]:
    """A fresh value for every GENERATED key. The X25519 pair is base64 PKCS8 and SPKI, the forms `importX25519PrivateKey` and the published key list read."""
    private = random_bytes(32)
    values = {
        "ACCOUNT_X25519_PRIVATE_KEY": base64.b64encode(X25519_PKCS8_PREFIX + private).decode(),
        "ACCOUNT_X25519_PUBLIC_KEY": base64.b64encode(
            X25519_SPKI_PREFIX + x25519_public(private)
        ).decode(),
    }
    for key in GENERATED:
        if key not in values:
            values[key] = _token(random_bytes)
    # Drawn after every GENERATED value, so a fixed source gives those the same values it gave before the pair existed.
    seed = random_bytes(32)
    values[REPORT_PAIR[0]] = base64.b64encode(ED25519_PKCS8_PREFIX + seed).decode()
    values[REPORT_PAIR[1]] = base64.b64encode(ED25519_SPKI_PREFIX + ed25519_public(seed)).decode()
    return values


def mail_addresses(company: Company, ses_from: str, root_email: str) -> dict[str, str]:
    """The four MAIL_KEYS of a company: both senders on the SES sender's domain (`IamMinter.policy` lets the company's SES user send from nothing else), both recipients from the company config, `root_email` for one it leaves empty. Refuses a sender with no domain, naming the key only."""
    local, at, domain = ses_from.rpartition("@")
    domain = domain.strip("> ").strip().lower()
    if not (at and local and SENDER_DOMAIN.fullmatch(domain)):
        raise SecretsError(
            "company %s: AWS_SES_FROM names no sender domain for the contact and alerts senders"
            % company.id
        )
    return {
        "CONTACT_FROM_EMAIL": "contact@%s" % domain,
        "ALERTS_FROM_EMAIL": "alerts@%s" % domain,
        "CONTACT_NOTIFY_EMAIL": company.contact_email or root_email,
        "ALERTS_NOTIFY_EMAIL": company.alerts_email or root_email,
    }


# The profile that binds every environment input of the secrets step (.ci/config/secret-supply.json `consumers`).
MINT_PROFILE = "enterprise-mint"
SES_REGION_KEY = "AWS_SES_REGION"


def step_env_names(suffix: str) -> tuple[str, ...]:
    """Every environment name the secrets step reads for a region whose `secretSuffix` is `suffix`, each one required non-empty.

    The minters' credentials (`CF_MANAGEMENT_TOKEN` for the bucket token, the aws CLI's `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`, bound from the ops pair `AWS_OPS_ACCESS_KEY_ID` and `AWS_OPS_SECRET_ACCESS_KEY` (IAM user rediacc-ops-automation), for the SES user), the wrangler push's `CLOUDFLARE_API_TOKEN`, `AWS_SES_FROM` (optional on the Worker, but its domain scopes the SES user's policy), and every required SHARED key under the name the environment carries it: the OTLP credential as `OBS_OTLP_CREDENTIALS_<SUFFIX>`. `AWS_SES_REGION` is absent because it comes from regions.json, and `AWS_SES_CONFIGURATION_SET` because it is optional everywhere.
    """
    shared = [
        "%s_%s" % (OTLP_KEY, suffix) if k == OTLP_KEY else k
        for k in SHARED
        if k in COMPANY_REQUIRED and k != SES_REGION_KEY
    ]
    return (
        "CF_MANAGEMENT_TOKEN",
        "AWS_ACCESS_KEY_ID",
        "AWS_SECRET_ACCESS_KEY",
        "CLOUDFLARE_API_TOKEN",
        "AWS_SES_FROM",
        *shared,
    )


def preflight(env: Mapping[str, str], suffix: str) -> None:
    """Refuse, in ONE error, every environment input of the secrets step that is absent or empty, so a live run names them all at once instead of peeling one per run. Names only."""
    missing = [n for n in step_env_names(suffix) if not env.get(n)]
    if missing:
        raise SecretsError(
            "the secrets step is missing %d input(s): %s (bound by --profile %s)"
            % (len(missing), ", ".join(missing), MINT_PROFILE)
        )


def ses_region(suffix: str, root: pathlib.Path | None = None) -> str:
    """The `sesRegion` of the regions.json entry whose `secretSuffix` is `suffix`: the region the IAM minter's policy allows, so the Worker's AWS_SES_REGION is the same one."""
    doc = json.loads(((root or paths.repo_root()) / "regions.json").read_text(encoding="utf-8"))
    entries = [r for r in doc["regions"] if r.get("secretSuffix") == suffix]
    if len(entries) != 1:
        raise SecretsError(
            "regions.json has %d region(s) with secretSuffix %r, not 1" % (len(entries), suffix)
        )
    if not entries[0].get("sesRegion"):
        raise SecretsError(
            "regions.json region %r (secretSuffix %r) has no sesRegion"
            % (entries[0].get("id"), suffix)
        )
    return str(entries[0]["sesRegion"])


def shared_from_env(
    env: Mapping[str, str], suffix: str, root: pathlib.Path | None = None
) -> dict[str, str]:
    """The SHARED keys from an environment, after `preflight` has named every missing input of the step at once. The OTLP credential is read as `OBS_OTLP_CREDENTIALS_<SUFFIX>` and the forensics endpoint as `ACCOUNT_FORENSICS_S3_ENDPOINT_<SUFFIX>` ("" when unset), and AWS_SES_REGION is the region's `sesRegion` from regions.json, never the environment's single value: the IAM minter's policy allows only that region, so any other one would leave the company unable to send. Anything else in `env` is ignored."""
    preflight(env, suffix)
    out = {
        k: env[k]
        for k in SHARED
        if k not in (OTLP_KEY, SES_REGION_KEY, FORENSICS_ENDPOINT_KEY) and k in env
    }
    out[OTLP_KEY] = env["%s_%s" % (OTLP_KEY, suffix)]
    # Optional, like the shared pusher's: a region without a forensics store hands in "".
    out[FORENSICS_ENDPOINT_KEY] = env.get("%s_%s" % (FORENSICS_ENDPOINT_KEY, suffix), "")
    out[SES_REGION_KEY] = ses_region(suffix, root)
    return out


def ingest_token_for_key(shared_token: str, key: str) -> str:
    """Lowercase hex HMAC-SHA256 keyed with the shared token over `company-ingest:<key>`; workers/ops-health/src/index.ts `companyIngestToken` computes the same, and both tests pin one vector."""
    return hmac.new(
        shared_token.encode("utf-8"),
        (INGEST_DERIVATION_LABEL + key).encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def company_ingest_token(shared_token: str, company_id: str) -> str:
    """The ops-health ingest bearer of one company's Worker: lowercase hex HMAC-SHA256 keyed with the shared OPS_HEALTH_INGEST_TOKEN over `company-ingest:<key>`, the key being the masked company key its heartbeat source carries (`configs.company_key`). The ops-health Worker derives the same value (workers/ops-health/src/index.ts `companyIngestToken`) and accepts it for `cron-ent-<job>-<key>` only, so a company Worker never holds the shared token and ops-health keeps no per-company list. Rotating the shared token voids every company token until the `secrets` step runs again; a rerun of a finished company does that only when its configs drifted (`onboarding.CONVERGE_STEPS`), since a rotation alone is not drift."""
    if not shared_token:
        raise SecretsError(
            "company %s: no %s to derive its ingest token from" % (company_id, INGEST_KEY)
        )
    return ingest_token_for_key(shared_token, configs.company_key(_check_id(company_id)))


# --- seams -----------------------------------------------------------------------


class Store(Protocol):
    def read(self, names: Sequence[str]) -> dict[str, str]: ...

    def create(self, name: str, value: str) -> None: ...


class KeyStore(Protocol):
    """The store as the executor key needs it: one entry written in place, created when absent."""

    def put(self, name: str, value: str) -> None: ...


class BucketMinter(Protocol):
    def r2_bucket_token(self, token_name: str, bucket_resource: str) -> tuple[str, str]: ...


class Minter(BucketMinter, Protocol):
    def ses_user(self, user_name: str) -> tuple[str, str]: ...


Push = Callable[[list[str], str], int]


def _step(what: str, fn: Callable[..., Any], *args: Any) -> Any:
    """Run one seam call; a failure keeps only its type, because its text may quote a value. Raised outside the except block, so neither `__cause__` nor `__context__` holds the seam exception."""
    try:
        return fn(*args)
    except SecretsError:
        raise
    except SEAM_ERRORS as exc:
        failed = type(exc).__name__
    raise SecretsError("%s failed (%s)" % (what, failed))


# --- provision -------------------------------------------------------------------


@dataclass
class Report:
    company_id: str
    created: list[str] = field(default_factory=list)
    reused: list[str] = field(default_factory=list)
    pushed: list[str] = field(default_factory=list)
    # The company executor key's public half (base64 SPKI) once `rotate_executor_key` ran; public, so the onboarding ledger records it.
    executor_public_key: str = ""

    def lines(self) -> list[str]:
        return [
            "company %s: %d secret(s) created, %d reused, %d key(s) pushed"
            % (self.company_id, len(self.created), len(self.reused), len(self.pushed)),
            *("  created %s" % k for k in self.created),
            *("  reused %s" % k for k in self.reused),
        ]


def check_shared(shared: Mapping[str, str]) -> None:
    """Refuse a forbidden, company-owned or unknown key in the shared set. Names only."""
    forbidden = sorted(k for k in shared if k in FORBIDDEN)
    if forbidden:
        raise SecretsError(
            "refused on a company Worker: %s (the signing key, FREE licences and billing stay off it)"
            % ", ".join(forbidden)
        )
    owned = sorted(k for k in shared if k in OWNED or k in STORED)
    if owned:
        raise SecretsError("generated or minted per company, not shared: %s" % ", ".join(owned))
    unknown = sorted(k for k in shared if k not in SHARED)
    if unknown:
        raise SecretsError("not a shared company key: %s" % ", ".join(unknown))


def _refuse_missing(payload: Mapping[str, str], keys: Sequence[str], company_id: str) -> None:
    missing = [k for k in keys if not payload.get(k)]
    if missing:
        raise SecretsError(
            "company %s: missing or empty required secret(s): %s" % (company_id, ", ".join(missing))
        )


def check_otlp(value: str, company_id: str) -> None:
    """The OTLP credential in the shape the Worker parses: a JSON object with string `user` and `pass`."""
    try:
        otlp = json.loads(value)
        shaped = isinstance(otlp.get("user"), str) and isinstance(otlp.get("pass"), str)
    except (ValueError, AttributeError):
        shaped = False
    if not shaped:
        raise SecretsError(
            'company %s: %s is not a JSON {"user","pass"} object' % (company_id, OTLP_KEY)
        )


def check_required(payload: Mapping[str, str], company_id: str) -> None:
    """Every COMPANY_REQUIRED key non-empty, and the OTLP credential in the shape the Worker parses."""
    _refuse_missing(payload, COMPANY_REQUIRED, company_id)
    check_otlp(payload[OTLP_KEY], company_id)


def _unpack_pair(entry: str, raw: str, company_id: str) -> dict[str, str]:
    """A pair entry's two halves, or a value-free refusal naming the entry."""
    halves = PAIRS[entry]
    try:
        held = json.loads(raw)
        whole = (
            isinstance(held, dict)
            and set(held) == set(halves)
            and all(isinstance(held[k], str) and held[k] for k in halves)
        )
    except ValueError:
        whole = False
    if not whole:
        raise SecretsError(
            "company %s: the store entry %s is not both halves of its pair; the missing half cannot be re-derived, so nothing is completed"
            % (company_id, entry)
        )
    return {k: held[k] for k in halves}


@dataclass(frozen=True)
class BucketKey:
    """A bucket-only key held in the store and never on the Worker: its label, the token behind it, and the bucket it reaches."""

    label: str
    token_name: Callable[[Company], str]
    resource: Callable[[Company], str]


# The bucket-only keys outside the Worker payload, in mint order. `enterprise configs-key` and `enterprise audit-key` mint one each for a company onboarded before `enterprise add` minted it.
BUCKET_KEYS: dict[str, BucketKey] = {
    CONFIGS_ENTRY: BucketKey("configs", configs_token_name, lambda c: c.configs_resource),
    AUDIT_ENTRY: BucketKey("audit", audit_token_name, lambda c: c.audit_resource),
}


def _mint_bucket_key(
    company: Company,
    entry: str,
    minter: BucketMinter,
    keep: Callable[[str, str | dict[str, str]], None],
) -> None:
    spec = BUCKET_KEYS[entry]
    token_id, token_value = _step(
        "minting the %s token" % spec.label,
        minter.r2_bucket_token,
        spec.token_name(company),
        spec.resource(company),
    )
    secret_key = hashlib.sha256(token_value.encode()).hexdigest()
    keep(entry, dict(zip(PAIRS[entry], (token_id, secret_key), strict=True)))


def ensure_bucket_key(company: Company, entry: str, *, store: Store, minter: BucketMinter) -> bool:
    """Mint one bucket-only key (`BUCKET_KEYS`) for a company onboarded without it; True when minted, False when the store already holds it. Touches nothing else: no other entry, no push, so the deployed Worker keeps its secrets."""
    if entry not in BUCKET_KEYS:
        raise SecretsError("%s is not a bucket-only key" % entry)
    name = store_name(company.id, entry)
    held = _step("reading the store", store.read, [name])
    if held.get(name):
        _unpack_pair(entry, held[name], company.id)
        return False

    def keep(_entry: str, value: str | dict[str, str]) -> None:
        raw = json.dumps(value, sort_keys=True) if isinstance(value, dict) else value
        _step("storing %s" % name, store.create, name, raw)

    _mint_bucket_key(company, entry, minter, keep)
    return True


def provision(
    company: Company,
    shared: Mapping[str, str],
    *,
    store: Store,
    minter: Minter,
    push: Push,
    random_bytes: RandomBytes = os.urandom,
) -> Report:
    """Generate, store, mint and push one company's secrets; reuse what the store already holds. Raises SecretsError, value-free."""
    cid = company.id
    check_shared(shared)
    base = {k: shared.get(k, "") for k in SHARED}
    base["ACCOUNT_BACKUP_S3_ENDPOINT"] = company.backup_endpoint
    base["ACCOUNT_BACKUP_S3_BUCKET"] = company.backup_bucket
    # Every caller-supplied check runs before the store is read, anything is minted or anything is written.
    base.update(mail_addresses(company, base["AWS_SES_FROM"], base["ROOT_EMAIL"]))
    _refuse_missing(base, [k for k in COMPANY_REQUIRED if k in base], cid)
    check_otlp(base[OTLP_KEY], cid)
    endpoint = base[FORENSICS_ENDPOINT_KEY]
    forensics_resource = company.forensics_resource(endpoint) if endpoint else None

    by_entry = {k: store_name(cid, k) for k in STORED}
    held = _step("reading the store", store.read, list(by_entry.values()))
    existing = {k: held[n] for k, n in by_entry.items() if held.get(n)}
    pairs = {k: _unpack_pair(k, existing[k], cid) for k in PAIRS if k in existing}

    report = Report(company_id=cid)
    values: dict[str, str] = {}

    def keep(entry: str, value: str | dict[str, str]) -> None:
        """Store one entry; a pair goes in as one JSON object, so it is never half written."""
        raw = json.dumps(value, sort_keys=True) if isinstance(value, dict) else value
        _step("storing %s" % by_entry[entry], store.create, by_entry[entry], raw)
        values.update(value if isinstance(value, dict) else {entry: value})
        report.created.append(entry)

    def reuse(entry: str) -> None:
        values.update(pairs[entry] if entry in PAIRS else {entry: existing[entry]})
        report.reused.append(entry)

    fresh = generate(random_bytes)
    for entry in SINGLES:
        if entry in existing:
            reuse(entry)
        else:
            keep(entry, fresh[entry])

    if "ACCOUNT_X25519_KEYPAIR" in pairs:
        reuse("ACCOUNT_X25519_KEYPAIR")
    else:
        keep("ACCOUNT_X25519_KEYPAIR", {k: fresh[k] for k in X25519_PAIR})

    if REPORT_ENTRY in pairs:
        reuse(REPORT_ENTRY)
    else:
        keep(REPORT_ENTRY, {k: fresh[k] for k in REPORT_PAIR})

    if "AWS_SES_KEYPAIR" in pairs:
        reuse("AWS_SES_KEYPAIR")
    else:
        key_id, secret = _step("minting the SES user", minter.ses_user, ses_user_name(company))
        keep("AWS_SES_KEYPAIR", dict(zip(SES_PAIR, (key_id, secret), strict=True)))

    if "ACCOUNT_BACKUP_S3_KEYPAIR" in pairs:
        reuse("ACCOUNT_BACKUP_S3_KEYPAIR")
    else:
        token_id, token_value = _step(
            "minting the backup token",
            minter.r2_bucket_token,
            r2_token_name(company),
            company.bucket_resource,
        )
        secret_key = hashlib.sha256(token_value.encode()).hexdigest()
        keep(
            "ACCOUNT_BACKUP_S3_KEYPAIR", dict(zip(BACKUP_PAIR, (token_id, secret_key), strict=True))
        )

    for entry in BUCKET_KEYS:
        if entry in pairs:
            reuse(entry)
        else:
            _mint_bucket_key(company, entry, minter, keep)

    # No endpoint, no forensics: the Worker refuses a half-configured store, so a stored pair stays off it too.
    if forensics_resource is not None:
        if FORENSICS_ENTRY in pairs:
            reuse(FORENSICS_ENTRY)
        else:
            token_id, token_value = _step(
                "minting the forensics token",
                minter.r2_bucket_token,
                forensics_token_name(company),
                forensics_resource,
            )
            secret_key = hashlib.sha256(token_value.encode()).hexdigest()
            keep(FORENSICS_ENTRY, dict(zip(FORENSICS_PAIR, (token_id, secret_key), strict=True)))
    else:
        values.update(dict.fromkeys(FORENSICS_PAIR, ""))

    merged = {**values, **base}
    payload = {k: merged[k] for k in PAYLOAD_KEYS}
    check_required(payload, cid)
    payload[INGEST_KEY] = "" if company.bench else company_ingest_token(payload[INGEST_KEY], cid)

    rc = _step(
        "pushing to the company Worker",
        push,
        set_account_worker_secrets.wrangler_argv(company.worker),
        json.dumps(payload),
    )
    if rc != 0:
        raise _push_error(cid, "wrangler secret bulk", rc)
    report.pushed = list(PAYLOAD_KEYS)
    return report


def proxy_worker(company: Company) -> str:
    return "proxy-%s" % company.name


def rotate_executor_key(
    company: Company,
    *,
    store: KeyStore,
    push: Push,
    random_bytes: RandomBytes = os.urandom,
) -> str:
    """Draw a fresh company executor key, store it, push the private half to the company proxy and the public half to the company account Worker; return the public half (base64 SPKI). Raises SecretsError, value-free."""
    cid = company.id
    pair = executor_keypair(random_bytes)
    name = store_name(cid, EXECUTOR_ENTRY)
    _step("storing %s" % name, store.put, name, json.dumps(pair, sort_keys=True))
    for worker, key in (
        (proxy_worker(company), EXECUTOR_PRIVATE),
        (company.worker, EXECUTOR_PUBLIC),
    ):
        rc = _step(
            "pushing %s" % key,
            push,
            set_account_worker_secrets.wrangler_argv(worker),
            json.dumps({key: pair[key]}),
        )
        if rc != 0:
            raise _push_error(cid, "wrangler secret bulk for %s" % key, rc)
    return pair[EXECUTOR_PUBLIC]


# --- production adapters ---------------------------------------------------------


BAO_BASE = re.compile(r"enterprise(?:/(c[0-9a-f]{16}))?")


def bao_base(base: str) -> str:
    """`--bao-path`: `enterprise` (every company) or `enterprise/<id>` (one company); anything else is refused, since company secrets never live outside the `enterprise` mount's company space."""
    if not isinstance(base, str) or not BAO_BASE.fullmatch(base):
        raise SecretsError(
            "--bao-path names the OpenBao path company secrets live under: enterprise or enterprise/<company id>"
        )
    return base


def bao_path_of(base: str, name: str) -> str:
    """`enterprise/<id>/<KEY>` for the store name `<id>_<KEY>`; a base bound to one company refuses another's names."""
    match = BAO_BASE.fullmatch(bao_base(base))
    if not STORE_NAME.fullmatch(name):
        raise SecretsError("refusing a non-opaque store name")
    company_id, _, key = name.partition("_")
    if match and match.group(1) and match.group(1) != company_id:
        raise SecretsError("refusing a store name of another company than --bao-path binds")
    return "enterprise/%s/%s" % (company_id, key)


def bao_session() -> tuple[dict, str]:
    """`(map document, admin token)`, the token read from the process's own XDG config directory: `bao-admin-token` (0600 in a 0700 directory), which never leaves this process. A refusal names the file, never a value."""
    try:
        return bao_env.load_map(), bao_env.read_token("admin")
    except bao_env.RefusalError as exc:
        first = str(exc).splitlines()[0] if str(exc) else ""
        if "missing" in first or "empty" in first:
            first = "no admin bao token (bao-admin-token)"
        raise SecretsError(first or "no admin bao token (bao-admin-token)") from None


class BaoStore:
    """Company secrets at `enterprise/<id>/<KEY>` in OpenBao (KV v2, field `value`). `read(path)` returns the value or None; `write(path, value)` returns None or a value-free reason."""

    def __init__(
        self,
        base: str,
        *,
        read: Callable[[str], str | None],
        write: Callable[[str, str], str | None],
    ) -> None:
        self.base = bao_base(base)
        self._read = read
        self._write = write

    def read(self, names: Sequence[str]) -> dict[str, str]:
        out: dict[str, str] = {}
        for name in dict.fromkeys(names):
            value = self._read(bao_path_of(self.base, name))
            if value is not None:
                out[name] = value
        return out

    def create(self, name: str, value: str) -> None:
        self.put(name, value)

    def put(self, name: str, value: str) -> None:
        """Write one entry as the new version of its path."""
        path = bao_path_of(self.base, name)
        failure = self._write(path, value)
        if failure is not None:
            raise SecretsError("writing %s failed (%s)" % (name, failure))

    @classmethod
    def from_env(cls, base: str) -> BaoStore:
        """The live store: reads and writes through `bao_env` with the `admin` token."""
        bao_base(base)
        doc, token = bao_session()

        def write(path: str, value: str) -> str | None:
            try:
                bao_env.write_value(doc, token, path, value)
            except bao_env.RefusalError as exc:
                return str(exc).splitlines()[0][:120]
            return None

        def read(path: str) -> str | None:
            try:
                return bao_env.read_value(doc, token, path)
            except bao_env.RefusalError as exc:
                raise SecretsError("reading a company secret failed: %s" % exc) from None

        return cls(base, read=read, write=write)


Http = Callable[..., dict]


class CloudflareMinter:
    """Mints the bucket-scoped R2 token. `http(method, path, body=None) -> dict` speaks the Cloudflare API under an admin credential."""

    def __init__(self, *, http: Http) -> None:
        self._http = http

    def _group_ids(self) -> list[str]:
        groups = self._http("GET", "/user/tokens/permission_groups").get("result") or []
        ids: list[str] = []
        for wanted in R2_BUCKET_PERMISSIONS:
            hits = [
                str(g.get("id"))
                for g in groups
                if isinstance(g, dict)
                and g.get("name") == wanted
                and R2_BUCKET_SCOPE in (g.get("scopes") or [])
            ]
            if len(hits) != 1:
                raise SecretsError("permission group %r not resolvable" % wanted)
            ids.append(hits[0])
        return ids

    def _revoke_named(self, token_name: str) -> None:
        """Delete every token already named `token_name`: one an earlier run minted but never stored, whose value is lost."""
        stale: list[str] = []
        page, pages = 1, 1
        while page <= pages:
            answer = self._http("GET", "/user/tokens?page=%d&per_page=50" % page)
            rows = answer.get("result")
            if not isinstance(rows, list):
                raise SecretsError("listing tokens before minting %s failed" % token_name)
            stale += [
                str(r["id"]) for r in rows if isinstance(r, dict) and r.get("name") == token_name
            ]
            info = answer.get("result_info")
            pages = int(info.get("total_pages") or 1) if isinstance(info, dict) else 1
            page += 1
        for token_id in stale:
            self._http("DELETE", "/user/tokens/%s" % token_id)

    def r2_bucket_token(self, token_name: str, bucket_resource: str) -> tuple[str, str]:
        self._revoke_named(token_name)
        payload = {
            "name": token_name,
            "policies": [
                {
                    "effect": "allow",
                    "resources": {bucket_resource: "*"},
                    "permission_groups": [{"id": g} for g in self._group_ids()],
                }
            ],
        }
        created = self._http("POST", "/user/tokens", json.dumps(payload)).get("result")
        token_id = created.get("id") if isinstance(created, dict) else None
        value = created.get("value") if isinstance(created, dict) else None
        if not token_id or not value:
            raise SecretsError("creating token %s failed" % token_name)
        return str(token_id), str(value)

    @classmethod
    def from_headers(cls, headers: list[str]) -> CloudflareMinter:
        """The live minter over `cf_auth.curl_json`, which moves the auth headers to curl's stdin."""

        def http(method: str, path: str, body: str | None = None) -> dict:
            try:
                return cf_auth.curl_json(method, cf_auth.CF_API_BASE + path, headers, body)
            except cf_auth.CfAuthError:
                pass
            raise SecretsError("Cloudflare %s %s failed" % (method, path))

        return cls(http=http)


Aws = Callable[[list[str]], tuple[int, str]]


# The managed policy every `rediacc-ses-*` user carries as its permissions boundary: SES send only. The ops IAM user that runs this minter (rediacc-ops-automation, bound by the enterprise-mint profile) may create such a user or put its inline policy ONLY with this boundary attached (an `iam:PermissionsBoundary` condition), so the key cannot mint a user stronger than SES send.
SES_BOUNDARY_POLICY = "policy/rediacc/rediacc-ses-send-boundary"
SES_POLICY_NAME = "ses-send-only"


class IamMinter:
    """Creates a send-only IAM user on the shared SES sender. `aws(argv) -> (rc, stdout)`; no secret is ever an argument, and the secret key arrives on stdout.

    A new user is created with the `SES_BOUNDARY_POLICY` permissions boundary, whose ARN takes the account id from `aws sts get-caller-identity` (a call that needs no permission); the ops key's policy refuses a `create-user` without it.

    Resumable: a user an earlier run created is reused, the policy put is an overwrite, and every access key the user already holds is deleted before the new one is created. `provision` calls `ses_user` only when the store holds no SES pair, so any such key is one the store never received: its secret is lost, and leaving it live would leave an unrecoverable credential behind (and IAM's two-key limit would block the mint).
    """

    def __init__(self, *, aws: Aws, ses_region: str, from_domain: str) -> None:
        self._aws = aws
        self.ses_region = ses_region
        self.from_domain = from_domain

    def policy(self) -> str:
        return json.dumps(
            {
                "Version": "2012-10-17",
                "Statement": [
                    {
                        "Effect": "Allow",
                        "Action": ["ses:SendEmail", "ses:SendRawEmail"],
                        "Resource": "*",
                        "Condition": {
                            "StringEquals": {"aws:RequestedRegion": self.ses_region},
                            "StringLike": {"ses:FromAddress": "*@%s" % self.from_domain},
                        },
                    }
                ],
            }
        )

    def _call(self, argv: list[str]) -> str:
        rc, out = self._aws(argv)
        if rc != 0:
            raise SecretsError(
                "aws %s %s exited %d; its output is withheld" % (argv[1], argv[2], rc)
            )
        return out

    def boundary_arn(self) -> str:
        out = self._call([awscli.AWS, "sts", "get-caller-identity", "--output", "json"])
        try:
            account = str(json.loads(out)["Account"])
        except (ValueError, KeyError, TypeError):
            account = ""
        if not account.isdigit():
            raise SecretsError("aws sts get-caller-identity answered an unexpected shape")
        return "arn:aws:iam::%s:%s" % (account, SES_BOUNDARY_POLICY)

    def _exists(self, user: list[str]) -> bool:
        rc, _out = self._aws([awscli.AWS, "iam", "get-user", *user, "--output", "json"])
        return rc == 0

    def _key_ids(self, user: list[str]) -> list[str]:
        out = self._call([awscli.AWS, "iam", "list-access-keys", *user, "--output", "json"])
        try:
            ids = [str(k["AccessKeyId"]) for k in json.loads(out)["AccessKeyMetadata"]]
        except (ValueError, KeyError, TypeError):
            ids = None
        if ids is None:
            raise SecretsError("aws iam list-access-keys answered an unexpected shape")
        return ids

    def ses_user(self, user_name: str) -> tuple[str, str]:
        user = ["--user-name", user_name]
        if not self._exists(user):
            boundary = self.boundary_arn()
            rc, _out = self._aws(
                [awscli.AWS, "iam", "create-user", *user, "--permissions-boundary", boundary]
            )
            if rc != 0:
                # `get-user` exits non-zero for AccessDenied and throttling as well as NoSuchEntity, and stderr is dropped, so a user that exists reaches this create. Raised outside any except block, so the error carries no context.
                raise SecretsError(
                    "aws iam create-user exited %d after get-user found no user; get-user's non-zero exit also covers AccessDenied and throttling, so the user may already exist or the call may be denied; its output is withheld"
                    % rc
                )
        self._call(
            [
                *(awscli.AWS, "iam", "put-user-policy", *user),
                *("--policy-name", SES_POLICY_NAME, "--policy-document", self.policy()),
            ]
        )
        for key_id in self._key_ids(user):
            self._call([awscli.AWS, "iam", "delete-access-key", *user, "--access-key-id", key_id])
        out = self._call([awscli.AWS, "iam", "create-access-key", *user, "--output", "json"])
        try:
            key = json.loads(out)["AccessKey"]
            pair = (str(key["AccessKeyId"]), str(key["SecretAccessKey"]))
        except (ValueError, KeyError, TypeError):
            pair = None
        if pair is None:
            raise SecretsError("aws iam create-access-key answered an unexpected shape")
        return pair

    @staticmethod
    def live_aws(argv: list[str]) -> tuple[int, str]:
        """The live transport: the pinned aws CLI, stdout captured, stderr captured and dropped."""
        proc = awscli.run(argv, capture_output=True, text=True)
        return proc.returncode, proc.stdout


# The mail user of one company, and of nothing else: the regional senders and the ops user carry other names.
COMPANY_SES_USER = re.compile(r"rediacc-ses-c[0-9a-f]{16}")
NO_SUCH_ENTITY = "NoSuchEntity"


def live_aws_code(argv: list[str]) -> tuple[int, str]:
    """The live transport of a delete: stdout on success, on a failure the error code alone (`NoSuchEntity`), never the message."""
    proc = awscli.run(argv, capture_output=True, text=True)
    if proc.returncode == 0:
        return 0, proc.stdout
    code = re.search(r"\((\w+)\) when calling", proc.stderr or "")
    return proc.returncode, code.group(1) if code else ""


def delete_ses_user(aws: Aws, user_name: str) -> bool:
    """Delete the mail user of a removed company with its keys and its policy; False when no such user exists. A rerun after a cut-off goes on where it stopped."""
    if not COMPANY_SES_USER.fullmatch(user_name):
        raise SecretsError("refusing to delete a user that is not the mail user of a company")
    user = ["--user-name", user_name]

    def call(verb: str, *more: str) -> str | None:
        rc, out = aws([awscli.AWS, "iam", verb, *user, *more])
        if rc == 0:
            return out
        if out == NO_SUCH_ENTITY:
            return None
        raise SecretsError("aws iam %s exited %d (%s)" % (verb, rc, out or "no error code"))

    listed = call("list-access-keys", "--output", "json")
    if listed is None:
        return False
    try:
        key_ids = [str(k["AccessKeyId"]) for k in json.loads(listed)["AccessKeyMetadata"]]
    except (ValueError, KeyError, TypeError):
        key_ids = None
    if key_ids is None:
        raise SecretsError("aws iam list-access-keys answered an unexpected shape")
    for key_id in key_ids:
        call("delete-access-key", "--access-key-id", key_id)
    call("delete-user-policy", "--policy-name", SES_POLICY_NAME)
    return call("delete-user") is not None


def wrangler_push(
    argv: list[str], payload: str, runner: Callable[..., Any] = subprocess.run
) -> int:
    """`wrangler secret bulk` with the document on stdin and both streams captured, never echoed. It starts in `workers/account`, the install `npx --no-install` finds (finding e69747ea). A failure that wrangler blames on an undeployed newest version returns `VERSION_NOT_DEPLOYED_RC`."""
    proc = runner(
        argv,
        input=payload,
        capture_output=True,
        text=True,
        check=False,
        cwd=set_account_worker_secrets.worker_dir(),
    )
    rc = int(proc.returncode)
    if rc != 0 and VERSION_NOT_DEPLOYED_SAID in "%s%s" % (proc.stdout, proc.stderr):
        return VERSION_NOT_DEPLOYED_RC
    return rc

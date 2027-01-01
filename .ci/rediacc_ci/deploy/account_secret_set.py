"""The account Worker's required secret set, and the subset each deploy path declares.

ONE HOME. `set_account_worker_secrets.KEYS` is the full set: the shared regions push it (cd-deploy-account.yml) and so does the local entry (`account_secrets_local`, which `release:local` runs per region), both through that one table. Every other path that pushes secrets to an account Worker keeps its own list, because its values come from somewhere else (bench reads its own profile, a preview mints its own keys, a company Worker gets per-company values). Before this module nothing tied those lists to the full set, so a key added to the shared pusher (the report signing pair, commit 5c8df02173) reached the paths someone remembered and silently skipped the rest.

THE CONTRACT. A path pushes `FULL` minus the keys it declares omitted here, each omission with its reason, and nothing outside `FULL`. A key added to `KEYS` therefore either reaches a path or makes that path's check fail until the path pushes it or declares it omitted. `tests/test_account_secret_set.py` holds every path to it, and `deploy_bench.secrets_payload` refuses a payload that breaks it at run time.

A `gap` omission is a key the path SHOULD push and does not yet: declared so the check stays green while the gap is visible by name, never as a design decision. `gaps()` lists them.

Paths that push to a Worker that is not an account Worker (the www Worker, whose production deploy binds no DB and forwards /account/api to the regional Worker) are outside this set.
"""

from __future__ import annotations

import dataclasses

from rediacc_ci.deploy import set_account_worker_secrets as pusher

# The full set, in the shared pusher's push order.
FULL: tuple[str, ...] = tuple(key for key, _var, _source in pusher.KEYS)
# The settings the shared pusher sends only while they hold a value (`pusher.optional_settings`): never demanded, and admitted only on a path that omits nothing.
OPTIONAL: tuple[str, ...] = (*pusher.SELLER_OPTIONAL_KEYS, *pusher.PARTNER_PROGRAM_KEYS)

_REPORT = pusher.REPORT_KEY_NAMES
_SELLER = tuple(k for k in FULL if k.startswith("SELLER_"))
_OAUTH = pusher.OAUTH_KEYS
_FORENSICS = pusher.FORENSICS_PREFIXES
_MAIL_ADDRESSES = (
    "SALES_NOTIFY_EMAIL",
    "CONTACT_FROM_EMAIL",
    "ALERTS_FROM_EMAIL",
    "CONTACT_NOTIFY_EMAIL",
    "ALERTS_NOTIFY_EMAIL",
)
_BACKUP = (
    "ACCOUNT_BACKUP_S3_ENDPOINT",
    "ACCOUNT_BACKUP_S3_BUCKET",
    "ACCOUNT_BACKUP_S3_ACCESS_KEY_ID",
    "ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY",
    "ACCOUNT_BACKUP_STORE_KEK",
)
_ACCOUNT_WIDE = (
    "ACCOUNT_AE_READ_TOKEN",
    "AI_GATEWAY_LOGS_TOKEN",
    "CLOUDFLARE_ACCOUNT_ID",
)
_FREE = ("FREE_LICENSE_HMAC_KEY", "FREE_BUDGET_KEY")
_SES = (
    "AWS_SES_ACCESS_KEY_ID",
    "AWS_SES_SECRET_ACCESS_KEY",
    "AWS_SES_REGION",
    "AWS_SES_FROM",
    "AWS_SES_CONFIGURATION_SET",
)


@dataclasses.dataclass(frozen=True)
class Omission:
    """Keys a path does not push, and why."""

    keys: tuple[str, ...]
    reason: str
    gap: bool = False


# The keys every preview omits: an ephemeral Worker runs no backup plane, issues no FREE licence, bills nobody, posts no heartbeat, ships no forensics, signs no incident report and offers no social sign-in.
_PREVIEW_COMMON: tuple[Omission, ...] = (
    Omission(_FREE, "a preview issues no FREE licence and meters no free executor budget"),
    Omission(
        _ACCOUNT_WIDE,
        "the account-wide Analytics Engine and AI Gateway read tokens stay on production Workers",
    ),
    Omission(
        ("ACCOUNT_CONFIG_SERVER_KEY",),
        "layer 3 of the config store; a preview holds no production config store",
    ),
    Omission(_BACKUP, "a preview binds no backup plane"),
    Omission(("OBS_OTLP_CREDENTIALS",), "a preview sends no telemetry to the production collector"),
    Omission((*_SELLER, *_MAIL_ADDRESSES), "a preview bills nobody and mails no operator inbox"),
    Omission(
        ("OPS_HEALTH_INGEST_TOKEN",),
        "a preview posts no heartbeat that could answer for a production source",
    ),
    Omission(_FORENSICS, "a preview ships no forensics evidence"),
    Omission(
        _REPORT,
        "a preview signs no incident report; the region's report key never leaves its production Worker",
    ),
    Omission(_OAUTH, "social sign-in clients are registered for production hosts only"),
)

# Path id -> the keys it declares omitted. Every path that pushes to an account Worker has a row.
PATHS: dict[str, tuple[Omission, ...]] = {
    # set_account_worker_secrets, run by cd-deploy-account.yml: the source of FULL.
    "shared": (),
    # account_secrets_local, run by release:local per region: pushes set_account_worker_secrets.KEYS itself.
    "local": (),
    # deploy_bench.secrets_payload: its own profile, the full set.
    "bench": (),
    # set_preview_worker_secrets.KEYS, the document release_preview pushes to the per-release preview Worker.
    "release-preview": _PREVIEW_COMMON,
    # preview_keys, the PR preview (ci.yml deploy-preview, preview_smoke_local): minted keys, mail off.
    "pr-preview": (
        *_PREVIEW_COMMON,
        Omission(
            _SES, "outbound mail is off on a PR preview (PLAN-pr-path-ephemeral-credentials D3)"
        ),
    ),
    # enterprise.secrets.PAYLOAD_KEYS, pushed by enterprise add/reapply (cd-enterprise-release.yml through rings_run).
    "enterprise": (
        Omission(_FREE, "a company issues no FREE licence (enterprise.secrets.FORBIDDEN)"),
        Omission(
            _ACCOUNT_WIDE,
            "a company Worker gets no account-wide Cloudflare read token",
        ),
        Omission(
            (*_SELLER, "SALES_NOTIFY_EMAIL"),
            "contract billing lives outside the company Worker (enterprise.secrets.FORBIDDEN)",
        ),
        Omission(_OAUTH, "social sign-in clients are registered for the shared production hosts"),
    ),
}


class SecretSetError(ValueError):
    """A path's key list breaks the contract. The message names keys, never a value."""


def omitted(path: str) -> tuple[str, ...]:
    if path not in PATHS:
        raise SecretSetError("unknown account deploy path %r (known: %s)" % (path, " ".join(PATHS)))
    return tuple(k for o in PATHS[path] for k in o.keys)


def declared(path: str) -> tuple[str, ...]:
    """The keys `path` must push, in FULL's order."""
    skip = set(omitted(path))
    return tuple(k for k in FULL if k not in skip)


def problems(path: str, pushed: list[str] | tuple[str, ...] | set[str]) -> list[str]:
    """Each way `pushed` differs from the declared set, one line per key. Empty when it holds."""
    have = set(pushed)
    want = declared(path)
    known = {*FULL, *(() if omitted(path) else OPTIONAL)}
    out = [
        "%s: does not push %s and declares no omission for it" % (path, k)
        for k in want
        if k not in have
    ]
    out += [
        "%s: pushes %s, outside the account Worker's set" % (path, k) for k in sorted(have - known)
    ]
    out += [
        "%s: pushes %s while declaring it omitted" % (path, k) for k in omitted(path) if k in have
    ]
    return out


def check(path: str, pushed: list[str] | tuple[str, ...] | set[str]) -> None:
    found = problems(path, pushed)
    if found:
        raise SecretSetError("; ".join(found))


def gaps() -> list[tuple[str, str, str]]:
    """(path, key, reason) for every omission marked as a gap."""
    return [(p, k, o.reason) for p, rows in PATHS.items() for o in rows if o.gap for k in o.keys]

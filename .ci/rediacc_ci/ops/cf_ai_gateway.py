"""Cloudflare AI Gateway settings as code (agent/plans/PLAN-console-ai-credits.md D3).

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.cf_ai_gateway [--dry-run | --check] [--config <path>]

WHAT IT DOES. Reads `.ci/config/ai-gateway.json`: `settings_defaults` merged with each `gateways.<id>` override gives the settings of gateway `<id>`. The run lists `.../ai-gateway/gateways`, then `POST`s a missing gateway, `PUT`s a drifted one and leaves a matching one alone, so a second run against unchanged JSON writes nothing and prints `0 change(s)`. Only the keys the JSON names are compared; a field it does not name is the dashboard's.

NO FIELD IS DROPPED UNSEEN. Cloudflare's update page does not say what a `PUT` does to an optional field it leaves out, `store_id` alone excepted (https://developers.cloudflare.com/api/resources/ai_gateway/methods/update/, read 2026-12-24). So the tool reads the gateway's record first and sends the fields of `KEPT_FIELDS` back as they are, under the JSON's settings. It refuses, before any write, a record that holds a value in a field it does not know, since that field could be lost, and one with `otel` or `stripe` set, which can hold a credential the record may not show as it is stored. After the write it reads the record again and compares all of it but the fields Cloudflare sets itself (`READ_ONLY_FIELDS`): a setting that did not take, or any other field that changed, exits 1. An empty or absent value and a switch that is off count as the same.

MODES. `--dry-run` prints the settings each gateway would get and makes no request, so it reads no secret and needs no network. `--check` reads the gateways, writes nothing, and exits 1 when one is missing or a setting differs from the JSON (a hand change in the dashboard). Without either flag the run applies the JSON.

AUTH. `cf_auth.resolve_scoped("ai-gateway")`: the per-job Cloudflare token the `ai-gateway` profile binds as `CF_JOB_TOKEN` (used as supplied, never deleted), else a supplied `CF_MANAGEMENT_TOKEN`, else a token minted from the Global API Key with AI Gateway Write only (break-glass: it needs `CF_BREAK_GLASS=1`), self-destructed at the end. The credential reaches curl on its stdin (`rediacc_ci.core.curl_stdin`), never argv, and is never printed. Run it under its own Bitwarden profile:

    PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env exec --profile ai-gateway -- \\
        env PYTHONPATH=.ci python3 -m rediacc_ci.ops.cf_ai_gateway --check

BUDGETS. `budgets` of the JSON are the spending limits of each gateway, written as gateway policies (`rediacc_ci.ops.cf_ai_budgets`) in the same run. The older field `spend_limits`, which Cloudflare calls deprecated, is kept and never set.

NOT HERE. The top-up and the low-balance email are the operator's dashboard steps and sit under `dashboard_only` in the JSON.
"""

from __future__ import annotations

import argparse
import json
import pathlib
import sys
import typing

from rediacc_ci import paths
from rediacc_ci.ops import cf_ai_budgets, cf_auth

CONFIG_REL = ".ci/config/ai-gateway.json"


# The optional fields the update page accepts, sent back as the record holds them unless the JSON sets them.
KEPT_FIELDS = (
    "authentication",
    "byok_only",
    "dlp",
    "guardrails",
    "log_classification",
    "log_management",
    "log_management_strategy",
    "logpush",
    "logpush_public_key",
    "multiprovider_enabled",
    "rate_limiting_technique",
    "retry_backoff",
    "retry_delay",
    "retry_max_attempts",
    "spend_limits",
    "workers_ai_billing_mode",
    "zdr",
)
# Kept by leaving it out, as the page says.
OMITTED_FIELDS = ("store_id",)
# Never sent back: each can hold a credential.
CREDENTIAL_FIELDS = ("otel", "stripe")
# In the record and not in the update body, so Cloudflare's own to set and to change.
# `internal` and `wholesale` are on no page of theirs; seen in the records of 2026-12-24 (false and true).
READ_ONLY_FIELDS = (
    "account_id",
    "created_at",
    "fedramp_level",
    "fedramp_mode",
    "id",
    "internal",
    "internal_id",
    "is_default",
    "modified_at",
    "secret_name_format",
    "secret_name_prefix",
    "wholesale",
)


class GatewayError(Exception):
    """A step failed; the message goes to stderr and the exit status is 1."""


def load_budgets(path: pathlib.Path) -> dict[str, list[dict]]:
    """Gateway id -> the policies its `budgets` ask for, after `load_config` accepted the file."""
    config = json.loads(path.read_text(encoding="utf-8"))
    return cf_ai_budgets.load(config.get("budgets"), config["gateways"])


def load_config(path: pathlib.Path) -> dict[str, dict]:
    """Gateway id -> its full settings, after merging `settings_defaults`."""
    try:
        cfg = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise GatewayError("cannot read %s: %s" % (path, exc)) from None
    defaults = cfg.get("settings_defaults")
    gateways = cfg.get("gateways")
    if not isinstance(defaults, dict) or not isinstance(gateways, dict) or not gateways:
        raise GatewayError("%s needs a settings_defaults map and a non-empty gateways map" % path)
    out = {}
    for gid, override in gateways.items():
        if not isinstance(override, dict):
            raise GatewayError("%s: gateway %s must map to an object" % (path, gid))
        out[gid] = {**defaults, **override}
    return out


def drift(existing: dict, want: dict) -> list[str]:
    """The settings where `existing` differs from `want`, empty when it matches. A switch the record leaves out is off."""
    return [
        "%s %r -> %r" % (key, existing.get(key), value)
        for key, value in sorted(want.items())
        if existing.get(key) != value and not (value is False and existing.get(key) is None)
    ]


class Api:
    """The ai-gateway/gateways calls, authenticated with one token."""

    def __init__(self, auth: cf_auth.Auth, account_id: str):
        self.auth = auth
        self.base = "%s/accounts/%s/ai-gateway/gateways" % (cf_auth.CF_API_BASE, account_id)

    def _send(self, method: str, url: str, payload: dict | None = None) -> dict:
        data = json.dumps(payload) if payload is not None else None
        body = cf_auth.curl_json(
            method, url, self.auth.headers, data, content_type=payload is not None
        )
        if body.get("success") is not True:
            raise GatewayError(
                "%s %s failed: %s" % (method, url.rsplit("/", 1)[-1], cf_auth._errors(body))
            )
        return body

    def list(self) -> dict[str, dict]:
        gateways: dict[str, dict] = {}
        page = 1
        while True:
            url = self.base + "?per_page=100" + ("&page=%d" % page if page > 1 else "")
            body = self._send("GET", url)
            result = body.get("result")
            if not isinstance(result, list):
                raise GatewayError("listing gateways returned no result list")
            gateways.update({str(g.get("id")): g for g in result if isinstance(g, dict)})
            info = body.get("result_info")
            total = info.get("total_pages", 1) if isinstance(info, dict) else 1
            if not isinstance(total, int) or page >= total:
                return gateways
            page += 1

    def create(self, gid: str, settings: dict) -> None:
        self._send("POST", self.base, {"id": gid, **settings})

    def get(self, gid: str) -> dict:
        record = self._send("GET", "%s/%s" % (self.base, gid)).get("result")
        if not isinstance(record, dict):
            raise GatewayError("reading gateway %s returned no record" % gid)
        return record

    def update(self, gid: str, settings: dict) -> None:
        self._send("PUT", "%s/%s" % (self.base, gid), settings)

    def policies(self, gid: str) -> typing.Sequence[dict]:
        """Every policy of `gid`; a gateway takes at most 100, which is one page."""
        result = self._send("GET", "%s/%s/policies?per_page=100" % (self.base, gid)).get("result")
        if not isinstance(result, list):
            raise GatewayError("listing the policies of %s returned no list" % gid)
        return [p for p in result if isinstance(p, dict)]

    def policy_write(self, method: str, gid: str, path: str, payload: dict | None) -> dict:
        return self._send(method, "%s/%s/policies%s" % (self.base, gid, path), payload)


def create(api: Api, gid: str, settings: dict) -> None:
    """Create `gid` and read it back; GatewayError when a setting did not take."""
    api.create(gid, settings)
    _require_taken(gid, api.get(gid), settings)


def update(api: Api, gid: str, settings: dict) -> None:
    """Set `settings` on `gid` and leave every other field as it was. GatewayError before the write when the record holds a field that a write could lose, and after it when the record read back differs in anything but `settings` and READ_ONLY_FIELDS."""
    before = api.get(gid)
    _refuse_what_a_write_could_lose(gid, before, settings)
    kept = {key: before[key] for key in KEPT_FIELDS if before.get(key) is not None}
    api.update(gid, {**kept, **settings})
    after = api.get(gid)
    _require_taken(gid, after, settings)
    # The names alone: a value this tool does not manage is not its to print.
    changed = [
        key
        for key in sorted({*before, *after} - {*settings, *READ_ONLY_FIELDS})
        if (before.get(key) or None) != (after.get(key) or None)
    ]
    if changed:
        raise GatewayError(
            "updating gateway %s changed %s, which this tool does not manage; set it again in the dashboard"
            % (gid, ", ".join(changed))
        )


def _refuse_what_a_write_could_lose(gid: str, record: dict, settings: dict) -> None:
    """GatewayError, naming the fields and never their values, when `record` holds one this tool does not know or must not send back."""
    known = {
        *settings,
        *KEPT_FIELDS,
        *OMITTED_FIELDS,
        *CREDENTIAL_FIELDS,
        *READ_ONLY_FIELDS,
    }
    unknown = sorted(key for key, value in record.items() if key not in known and value is not None)
    if unknown:
        raise GatewayError(
            "gateway %s has %s set, which this tool does not know and a write could lose; nothing was "
            "written: add it to KEPT_FIELDS or READ_ONLY_FIELDS after reading Cloudflare's update page"
            % (gid, " and ".join(unknown))
        )
    held = [key for key in CREDENTIAL_FIELDS if record.get(key)]
    if held:
        raise GatewayError(
            "gateway %s has %s set, which can hold a credential this tool must not send back; "
            "nothing was written: change the settings in the dashboard" % (gid, " and ".join(held))
        )


def _require_taken(gid: str, record: dict, settings: dict) -> None:
    missed = drift(record, settings)
    if missed:
        raise GatewayError(
            "gateway %s was written, but its record still differs: %s" % (gid, "; ".join(missed))
        )


def dry_run(want: dict[str, dict], budgets: dict[str, list[dict]], out: typing.TextIO) -> int:
    for gid, settings in sorted(want.items()):
        print("WOULD SET %s %s" % (gid, json.dumps(settings, sort_keys=True)), file=out)
        for policy in budgets.get(gid, []):
            action = policy["action"]
            limit = (
                "%s USD" % action["amount"] if action["type"] == "limit" else policy["condition"]
            )
            print(
                "WOULD %s %s %s: %s" % (action["type"].upper(), gid, policy["name"], limit),
                file=out,
            )
    print("%d gateway(s) configured (dry run, no request made)" % len(want), file=out)
    return 0


def run(
    api: Api,
    want: dict[str, dict],
    check: bool,
    out: typing.TextIO | None = None,
    budgets: typing.Mapping[str, list[dict]] | None = None,
) -> int:
    """Make the account's gateways match `want` (or only report, with `check`); return the exit status."""
    out = sys.stdout if out is None else out
    existing = api.list()
    if budgets:
        # Of every gateway before the first write to any, so that a refusal leaves the account as it was.
        for gid in sorted(set(want) & set(existing)):
            cf_ai_budgets.refuse_foreign(gid, api.policies(gid))
    changes = 0
    for gid, settings in sorted(want.items()):
        have = existing.get(gid)
        if have is None:
            changes += 1
            print(("MISSING %s" if check else "CREATE %s") % gid, file=out)
            if not check:
                create(api, gid, settings)
            continue
        diffs = drift(have, settings)
        if not diffs:
            print("UNCHANGED %s" % gid, file=out)
            continue
        changes += 1
        print("%s %s: %s" % ("DRIFT" if check else "UPDATE", gid, "; ".join(diffs)), file=out)
        if not check:
            update(api, gid, settings)
    if budgets:
        for gid in sorted(want):
            # A gateway that is only missing so far has no budgets to compare.
            if not check or gid in existing:
                changes += cf_ai_budgets.sync(api, gid, budgets[gid], check, out)
    if check:
        print("%d difference(s) from %s" % (changes, CONFIG_REL), file=out)
        return 1 if changes else 0
    print("%d change(s)" % changes, file=out)
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="cf_ai_gateway", description=__doc__.split("\n\n")[0])
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true", help="print the settings, no request")
    mode.add_argument("--check", action="store_true", help="exit 1 on drift, write nothing")
    parser.add_argument("--config", type=pathlib.Path, default=None)
    parser.add_argument("--account-id", default=cf_auth.DEFAULT_ACCOUNT_ID)
    args = parser.parse_args(argv)
    config = args.config or paths.from_root(*CONFIG_REL.split("/"))
    auth: cf_auth.Auth | None = None
    try:
        want = load_config(config)
        budgets = load_budgets(config)
        if args.dry_run:
            return dry_run(want, budgets, sys.stdout)
        auth = cf_auth.resolve_scoped("ai-gateway", args.account_id)
        cf_auth.await_propagation(auth)
        return run(Api(auth, args.account_id), want, args.check, budgets=budgets)
    except (GatewayError, cf_ai_budgets.BudgetError, cf_auth.CfAuthError) as exc:
        print("cf_ai_gateway: %s" % exc, file=sys.stderr)
        return 1
    finally:
        if auth is not None and auth.created:
            cf_auth.self_destruct(auth)


if __name__ == "__main__":
    sys.exit(main())

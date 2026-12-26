"""Apply the Cloudflare rules declared in `.ci/config/cf-waf-rules.json`: the rate limits of the account Workers' zones, and the refusal of downloads in the places closed by law.

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.apply_cf_waf_rules [--dry-run]

WHY IT EXISTS. agent/plans/PLAN-free-license.md R10 and F8: `POST /account/api/v1/licenses/free` takes no credential, so the D1 counter in private/account/src/services/free-license.service.ts (8 new FREE licences per IP key per 72 h) is the real bound, and a zone rate rule stops a flood before any request reaches the Worker or D1.

WHAT IT DOES, per zone in the config:

  1. Builds one rule per config entry. Its expression names the method, the path and every account hostname; the hostnames come from the `routes` of workers/account/wrangler.*.toml (bench, the edge regions and the stable regions), so the config never keeps a second list that drifts.
  2. Reads the zone's `http_ratelimit` phase entrypoint ruleset and finds each rule by its `ref`.
  3. With `--dry-run`, prints one line per rule (`create`, `update` or `unchanged`) and the rule body, and writes nothing. Without credentials the dry run prints the planned rules alone and says that it compared nothing.
  4. Otherwise creates the entrypoint (PUT) when the zone has none, appends a missing rule (POST), and replaces a drifted one (PATCH). Rules it does not own (no matching `ref`) are left alone.

THE CLOSED PLACES. `closedPlaces` becomes one rule of the apex zone for requests to the release host from a listed country, but for the open prefixes. Its `variant` says how it refuses: `redirect` sends them to the page of the website Worker that answers 451 (any plan), `block-451` answers 451 with the text itself (Pro or higher). `block`, Cloudflare's plain 403, is refused: nobody could tell it from another 403, so a person would never learn the reason. An unknown country and Tor are not in the list and pass. It is reconciled by `ref` like the rate rules.

More than one rule carrying one `ref` is a failure, never a guess.

Auth: `CLOUDFLARE_API_TOKEN`, or `CF_GLOBAL_API_KEY` + `CF_EMAIL`, through `PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env exec --profile <p> -- ...`. The credential headers go on curl's stdin, never on argv.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import tomllib
from collections.abc import Callable
from typing import TYPE_CHECKING

from rediacc_ci import paths
from rediacc_ci.core import curl_stdin
from rediacc_ci.well_known import APEX_DOMAIN, CF_API_BASE, PRODUCT_DOMAIN, SITE_ORIGIN

if TYPE_CHECKING:
    from pathlib import Path

CONFIG_REL = ".ci/config/cf-waf-rules.json"
WRANGLER_GLOB = "wrangler.*.toml"
PHASE = "http_ratelimit"
CUSTOM_PHASE = "http_request_firewall_custom"
REDIRECT_PHASE = "http_request_dynamic_redirect"

HELP = """Apply the Cloudflare rules in .ci/config/cf-waf-rules.json.

Usage:
  apply_cf_waf_rules            create or update each rule
  apply_cf_waf_rules --dry-run  print what would change, never mutate

Auth: CLOUDFLARE_API_TOKEN, or CF_GLOBAL_API_KEY + CF_EMAIL.
"""

# (method, url, body) -> (http status, decoded JSON body)
Transport = Callable[[str, str, "dict | None"], "tuple[int, dict]"]


class ApplyError(Exception):
    """A step failed; the message goes to stderr and the exit status is 1."""


def load_config(root: Path) -> dict:
    try:
        config = json.loads((root / CONFIG_REL).read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise ApplyError("cannot read %s: %s" % (CONFIG_REL, exc)) from None
    if not config.get("zones") or not config.get("rules"):
        raise ApplyError("%s declares no zones or no rules" % CONFIG_REL)
    refs = [rule.get("ref") for rule in config["rules"]]
    if len(set(refs)) != len(refs) or not all(refs):
        raise ApplyError("%s: every rule needs a unique, non-empty ref" % CONFIG_REL)
    return config


def account_hosts(root: Path) -> list[str]:
    """Every custom-domain pattern in workers/account/wrangler.*.toml, sorted."""
    hosts: set[str] = set()
    for path in sorted((root / "workers" / "account").glob(WRANGLER_GLOB)):
        try:
            data = tomllib.loads(path.read_text(encoding="utf-8"))
        except (OSError, tomllib.TOMLDecodeError) as exc:
            raise ApplyError("cannot parse %s: %s" % (path.name, exc)) from None
        for route in data.get("routes") or []:
            pattern = route.get("pattern") if isinstance(route, dict) else route
            if isinstance(pattern, str) and pattern:
                hosts.add(pattern.split("/", 1)[0])
    if not hosts:
        raise ApplyError("no account hostnames found in workers/account/%s" % WRANGLER_GLOB)
    return sorted(hosts)


def rule_body(rule: dict, hosts: list[str], plan: str | None = None) -> dict:
    """The Cloudflare rule object for one config entry; a free zone knows the path alone in an expression."""
    host_set = " ".join('"%s"' % host for host in hosts)
    expression = (
        '(http.host in {%s} and http.request.method eq "%s" and http.request.uri.path eq "%s")'
        % (
            host_set,
            rule["method"],
            rule["path"],
        )
    )
    if plan == "free":
        expression = '(http.request.uri.path eq "%s")' % rule["path"]
    return {
        "ref": rule["ref"],
        "description": rule["description"] if plan != "free" else rule["ref"],
        "expression": expression,
        "action": rule["action"],
        "enabled": True,
        "ratelimit": {
            "characteristics": ["cf.colo.id", "ip.src"],
            "period": int(rule["periodSeconds"]),
            "requests_per_period": int(rule["requestsPerPeriod"]),
            "mitigation_timeout": int(rule["mitigationTimeoutSeconds"]),
        },
    }


def closed_places_rule(rule: dict) -> tuple[str, dict]:
    """The phase and the rule that refuse downloads from the places closed by law, by the config's `variant`."""
    host = "%s.%s" % (rule["hostLabel"], zone_name(rule["zone"]))
    countries = " ".join('"%s"' % country for country in rule["countries"])
    parts = ['http.host eq "%s"' % host, "ip.src.country in {%s}" % countries]
    parts += [
        'not starts_with(http.request.uri.path, "%s")' % prefix for prefix in rule["openPrefixes"]
    ]
    body = {
        "ref": rule["ref"],
        "description": rule["description"],
        "expression": "(%s)" % " and ".join(parts),
        "enabled": True,
    }
    variant = rule["variant"]
    if variant == "redirect":
        target = {
            "status_code": 302,
            "preserve_query_string": False,
            "target_url": {"value": SITE_ORIGIN + rule["redirectPath"]},
        }
        return REDIRECT_PHASE, {
            **body,
            "action": "redirect",
            "action_parameters": {"from_value": target},
        }
    if variant == "block":
        raise ApplyError(
            "closedPlaces: variant 'block' answers a plain 403, which rdc and the install scripts can only report as a failed download, without the law as the reason; use 'redirect'"
        )
    if variant == "block-451":
        response = {
            "status_code": int(rule["status"]),
            "content": rule["body"],
            "content_type": "text/plain",
        }
        return CUSTOM_PHASE, {
            **body,
            "action": "block",
            "action_parameters": {"response": response},
        }
    raise ApplyError("closedPlaces: unknown variant %r" % variant)


# The fields this applier owns on a rule; Cloudflare adds id, version and
# last_updated, which a comparison must ignore.
OWNED_FIELDS = (
    "ref",
    "description",
    "expression",
    "action",
    "action_parameters",
    "enabled",
    "ratelimit",
)


def drifted(current: dict, wanted: dict) -> bool:
    return any(current.get(field) != wanted[field] for field in OWNED_FIELDS if field in wanted)


def curl_transport() -> Transport:
    headers = auth_headers()

    def call(method: str, url: str, body: dict | None) -> tuple[int, dict]:
        argv = ["curl", "-sS", "-X", method, "-w", "\n%{http_code}", *headers]
        if body is not None:
            argv += ["-H", "Content-Type: application/json", "-d", json.dumps(body)]
        argv.append(url)
        argv, config = curl_stdin.stdin_headers(argv)
        proc = subprocess.run(argv, input=config, capture_output=True, text=True, check=False)
        if proc.returncode != 0:
            raise ApplyError("%s %s failed: %s" % (method, url, proc.stderr.strip()[:300]))
        text, _, status = proc.stdout.rpartition("\n")
        try:
            decoded = json.loads(text) if text.strip() else {}
        except ValueError:
            raise ApplyError("%s %s did not return JSON" % (method, url)) from None
        return int(status or 0), decoded if isinstance(decoded, dict) else {}

    return call


def auth_headers() -> list[str]:
    token = os.environ.get("CLOUDFLARE_API_TOKEN")
    key = os.environ.get("CF_GLOBAL_API_KEY")
    email = os.environ.get("CF_EMAIL")
    if token:
        return ["-H", "Authorization: Bearer %s" % token]
    if key and email:
        return ["-H", "X-Auth-Email: %s" % email, "-H", "X-Auth-Key: %s" % key]
    raise ApplyError("set CLOUDFLARE_API_TOKEN or CF_GLOBAL_API_KEY + CF_EMAIL")


def has_credentials() -> bool:
    return bool(
        os.environ.get("CLOUDFLARE_API_TOKEN")
        or (os.environ.get("CF_GLOBAL_API_KEY") and os.environ.get("CF_EMAIL"))
    )


def _checked(method: str, url: str, status: int, body: dict) -> dict:
    if 200 <= status < 300 and body.get("success") is not False:
        return body
    errors = body.get("errors") or []
    detail = "; ".join(str(e.get("message", e)) for e in errors if isinstance(e, dict))
    raise ApplyError(
        "%s %s refused by Cloudflare (HTTP %s): %s" % (method, url, status, detail or "no detail")
    )


def apply_zone(
    zone: dict,
    wanted: list[dict],
    transport: Transport | None,
    dry_run: bool,
    phase: str = PHASE,
) -> list[str]:
    """Reconcile one zone; returns the printed lines."""
    name = zone_name(zone)
    base = "%s/zones/%s/rulesets" % (CF_API_BASE, zone["zoneId"])
    lines: list[str] = []
    if transport is None:
        for rule in wanted:
            lines.append("[PLAN] %s %s (no credentials: nothing compared)" % (name, rule["ref"]))
            lines.append("       " + json.dumps(rule, sort_keys=True))
        return lines

    entry_url = "%s/phases/%s/entrypoint" % (base, phase)
    status, body = transport("GET", entry_url, None)
    if status == 404:
        ruleset = None
    else:
        ruleset = _checked("GET", entry_url, status, body).get("result") or {}

    if ruleset is None:
        lines.extend(
            "[MISS] %s %s: no %s entrypoint, would create it with this rule"
            % (name, rule["ref"], phase)
            for rule in wanted
        )
        if dry_run:
            lines.extend("       " + json.dumps(rule, sort_keys=True) for rule in wanted)
            return lines
        status, body = transport("PUT", entry_url, {"rules": wanted})
        _checked("PUT", entry_url, status, body)
        lines.extend(
            "[OK]   %s %s created (new entrypoint)" % (name, rule["ref"]) for rule in wanted
        )
        return lines

    ruleset_id = ruleset.get("id")
    existing = ruleset.get("rules") or []
    for rule in wanted:
        matches = [r for r in existing if r.get("ref") == rule["ref"]]
        if len(matches) > 1:
            raise ApplyError(
                "%s: %d rules carry ref %s; remove the extras first"
                % (name, len(matches), rule["ref"])
            )
        if not matches:
            lines.append("[MISS] %s %s: create" % (name, rule["ref"]))
            if dry_run:
                lines.append("       " + json.dumps(rule, sort_keys=True))
                continue
            url = "%s/%s/rules" % (base, ruleset_id)
            status, body = transport("POST", url, rule)
            _checked("POST", url, status, body)
            lines.append("[OK]   %s %s created" % (name, rule["ref"]))
        elif drifted(matches[0], rule):
            lines.append("[DIFF] %s %s: update (id=%s)" % (name, rule["ref"], matches[0].get("id")))
            if dry_run:
                lines.append("       " + json.dumps(rule, sort_keys=True))
                continue
            url = "%s/%s/rules/%s" % (base, ruleset_id, matches[0].get("id"))
            status, body = transport("PATCH", url, rule)
            _checked("PATCH", url, status, body)
            lines.append("[OK]   %s %s updated" % (name, rule["ref"]))
        else:
            lines.append(
                "[OK]   %s %s unchanged (id=%s)" % (name, rule["ref"], matches[0].get("id"))
            )
    return lines


# The zone's display name by domain key, so the config names no host literal (check:ci-literal-sources R1).
ZONE_DOMAINS = {"apex": APEX_DOMAIN, "product": PRODUCT_DOMAIN}


def zone_name(zone: dict) -> str:
    """The zone's apex: an explicit `name`, else the `domain` key (`apex` or `product`), else the apex domain."""
    if zone.get("name"):
        return str(zone["name"])
    domain = zone.get("domain", "apex")
    if domain not in ZONE_DOMAINS:
        raise ApplyError("zone %s names an unknown domain %r" % (zone.get("zoneId"), domain))
    return ZONE_DOMAINS[domain]


def refuse_foreign_hosts(zone: dict, hosts: list[str]) -> None:
    """Refuse a zone whose name does not cover every account host: a rate rule naming hosts outside its zone matches nothing, and on 2026-11-08 the config still named the rediacc.com zone while every account route had moved to rediacc.cloud."""
    name = zone_name(zone)
    foreign = [h for h in hosts if h != name and not h.endswith("." + name)]
    if foreign:
        raise ApplyError(
            "zone %s (%s) does not hold the account hosts %s; the rule would match nothing there"
            % (zone.get("zoneId"), name, " ".join(foreign))
        )


def run(dry_run: bool, root: Path | None = None, transport: Transport | None = None) -> int:
    root = root or paths.repo_root()
    config = load_config(root)
    hosts = account_hosts(root)
    for zone in config["zones"]:
        refuse_foreign_hosts(zone, hosts)
    # Built before the first write, so a refused variant leaves every zone as it was.
    closed = config.get("closedPlaces")
    closed_rule = closed_places_rule(closed) if closed else None
    if transport is None and (not dry_run or has_credentials()):
        transport = curl_transport()
    print("account hosts: %s" % " ".join(hosts))
    for zone in config["zones"]:
        plan = zone.get("plan")
        if plan == "free" and len(config["rules"]) > 1:
            raise ApplyError("zone %s is on the free plan: one rate rule only" % zone["zoneId"])
        wanted = [rule_body(rule, hosts, plan) for rule in config["rules"]]
        for line in apply_zone(zone, wanted, transport, dry_run):
            print(line)
    if closed and closed_rule:
        phase, rule = closed_rule
        for line in apply_zone(closed["zone"], [rule], transport, dry_run, phase):
            print(line)
    return 0


def main(argv: list[str]) -> int:
    dry_run = False
    for arg in argv:
        if arg == "--dry-run":
            dry_run = True
        elif arg in ("-h", "--help"):
            sys.stdout.write(HELP)
            return 0
        else:
            print("unknown arg: %s" % arg, file=sys.stderr)
            return 2
    try:
        return run(dry_run)
    except ApplyError as exc:
        print("ERROR: %s" % exc, file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

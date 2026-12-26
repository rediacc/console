"""Cloudflare's tag management (Zaraz) for rediacc.com, from `.ci/config/zaraz-config.json` in git.

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.zaraz_config [plan]                       show what a write would change
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.zaraz_config apply --write [--publish]    write it, and make it live
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.zaraz_config check                        exit 1 when the zone differs from git
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.zaraz_config render                       the wanted configuration, no network

Run it inside the OpenBao profile that holds the values:

    PYTHONPATH=.ci python3 -m rediacc_ci.core.bao_env exec --profile zaraz-config -- env PYTHONPATH=.ci python3 -m rediacc_ci.ops.zaraz_config

WHY GIT AND NOT THE DASHBOARD. A tool added in the dashboard has no purpose, and Zaraz runs a tool without a purpose before the visitor agrees (Cloudflare, "Purposes and tools"). Which tools are on, and for what purpose, stands in packages/www/src/config/consent-tools.json, the list the website reads too; `check` is red when a tool visitors are asked about does not run. Here a tool without a purpose is refused before anything is sent, `check` finds one that was added by hand, and git keeps every version of what visitors agreed to.

WHAT A WRITE DOES. It reads the zone's configuration, puts the blocks git names over it and sends the whole back, so the debug key, the version and every setting git does not name stay. `tools` and `triggers` are git's alone: a tool git does not name is removed, and `plan` says so first. In the workflow "Preview & Publish" a write changes the preview only and `--publish` makes it live; a zone that publishes every change at once is refused without `--publish`.

NO VALUE IS PRINTED. Values come from the environment, the token never reaches a command line, and the difference shows a secret field, and everything of a tool git does not know, as `<hidden>`.

Auth: `CLOUDFLARE_ZARAZ_TOKEN`, a token with the zone permission "Zaraz Admin" on rediacc.com. "Zaraz Edit" reads and writes and cannot publish.
"""

from __future__ import annotations

import copy
import json
import os
import re
import sys
import typing
import urllib.error

from rediacc_ci import paths
from rediacc_ci.core import https
from rediacc_ci.ops.apply_cf_redirect_rules import ZONE_ID
from rediacc_ci.well_known import CF_API_BASE

CONFIG_REL = ".ci/config/zaraz-config.json"
TOOLS_REL = "packages/www/src/config/consent-tools.json"
AUTH_ENV = "CLOUDFLARE_ZARAZ_TOKEN"
MERGED = ("settings", "consent", "analytics")
OWNED = ("tools", "triggers")
PLAIN = ("dataLayer", "historyChange")
SECRET_KEYS = frozenset({"accessToken", "debugKey"})
HIDDEN = "<hidden>"
PLACEHOLDER = re.compile(r"^\$([A-Z][A-Z0-9_]*)$")
USAGE = (__doc__ or "").split("\n\n", 2)[1]

Call = typing.Callable[..., typing.Any]


class ZarazError(Exception):
    """A refusal or a failed request; the message is what the operator sees and holds no value."""


def load() -> dict:
    return json.loads((paths.repo_root() / CONFIG_REL).read_text("utf-8"))


def load_tools() -> dict:
    """The website's list: tool -> whether it is on and what the visitor is asked for."""
    return json.loads((paths.repo_root() / TOOLS_REL).read_text("utf-8"))["tools"]


def _switched_off(node: typing.Any, env: typing.Mapping[str, str]) -> bool:
    """A tool or an action whose `$when` name has no value here."""
    return isinstance(node, dict) and "$when" in node and not env.get(node["$when"], "").strip()


def _filled(node: typing.Any, env: typing.Mapping[str, str]) -> typing.Any:
    if isinstance(node, dict):
        return {
            k: _filled(v, env)
            for k, v in node.items()
            if not k.startswith("$") and not _switched_off(v, env)
        }
    if isinstance(node, list):
        return [_filled(v, env) for v in node]
    match = PLACEHOLDER.match(node) if isinstance(node, str) else None
    if match is None:
        return node
    value = env.get(match[1], "").strip()
    if not value:
        raise ZarazError("%s is not set and a tool that is switched on needs it" % match[1])
    return value.removeprefix("AW-")


def consent_faults(config: dict) -> list[str]:
    """What would run before or without the visitor's yes."""
    faults = []
    if (config.get("settings") or {}).get("autoInjectScript") is not False:
        faults.append(
            "settings.autoInjectScript is on: Zaraz loads for everybody, before the visitor agrees"
        )
    consent = config.get("consent") or {}
    if consent.get("enabled") is not True:
        faults.append("consent management is off: every tool runs before the visitor agrees")
    purposes = consent.get("purposes") or {}
    for tool_id, tool in sorted((config.get("tools") or {}).items()):
        if tool.get("defaultPurpose") not in purposes:
            faults.append(
                "tools.%s has no purpose: Zaraz runs it before the visitor agrees" % tool_id
            )
    return faults


def _purpose_faults(doc: dict, tools: dict) -> list[str]:
    """The website asks for one purpose and the tag manager must use the same."""
    names = {key: str(p["name"]).lower() for key, p in doc["consent"]["purposes"].items()}
    configured = {t["$tool"]: names.get(t["defaultPurpose"]) for t in doc["tools"].values()}
    return [
        "%s is %s here and %s in %s"
        % (tool, configured.get(tool), (tools.get(tool) or {}).get("category"), TOOLS_REL)
        for tool in sorted(configured.keys() | tools.keys())
        if configured.get(tool) != (tools.get(tool) or {}).get("category")
    ]


def without_identifier(doc: dict, tools: dict, env: typing.Mapping[str, str]) -> list[str]:
    """Tools the website asks about and this environment has no identifier for."""
    return [
        "%s is on for visitors and %s is not set, so it cannot be written" % (t["name"], t["$when"])
        for t in doc["tools"].values()
        if tools[t["$tool"]]["on"] and _switched_off(t, env)
    ]


def missing_live(doc: dict, tools: dict, live: dict) -> list[str]:
    """Tools the website asks about that do not run in the zone."""
    running = {t.get("component") for t in (live.get("tools") or {}).values() if t.get("enabled")}
    return [
        "%s is on for visitors and does not run in the zone" % t["name"]
        for t in doc["tools"].values()
        if tools[t["$tool"]]["on"] and t["component"] not in running
    ]


def wanted(doc: dict, tools: dict, env: typing.Mapping[str, str]) -> dict:
    """The blocks git decides, with the tools that are on and have an identifier here."""
    faults = consent_faults(doc) or _purpose_faults(doc, tools)
    if faults:
        raise ZarazError("%s: %s" % (CONFIG_REL, "; ".join(faults)))
    on = {key: t for key, t in doc["tools"].items() if tools[t["$tool"]]["on"]}
    return _filled({**doc, "tools": on}, env)


def merged(live: dict, want: dict) -> dict:
    """The live configuration with git's blocks over it."""
    out = copy.deepcopy(live)
    for key in MERGED:
        out[key] = {**(live.get(key) or {}), **want[key]}
    for key in (*OWNED, *PLAIN):
        out[key] = copy.deepcopy(want[key])
    return out


def _leaves(node: typing.Any, at: str = "") -> dict[str, typing.Any]:
    if isinstance(node, dict) and node:
        out: dict[str, typing.Any] = {}
        for key, value in node.items():
            out.update(_leaves(value, "%s.%s" % (at, key) if at else key))
        return out
    return {at: node}


def differences(live: dict, target: dict) -> list[str]:
    """One line per value that a write would change."""
    old, new = _leaves(live), _leaves(target)
    known = set((target.get("tools") or {}).keys())

    def shown(path: str, side: dict) -> str:
        if path not in side:
            return "(none)"
        parts = path.split(".")
        foreign = parts[0] == "tools" and len(parts) > 1 and parts[1] not in known
        if parts[-1] in SECRET_KEYS or (foreign and parts[-1] not in ("name", "enabled")):
            return HIDDEN
        return json.dumps(side[path], ensure_ascii=False)

    return [
        "%s: %s -> %s" % (path, shown(path, old), shown(path, new))
        for path in sorted(old.keys() | new.keys())
        if old.get(path, HIDDEN) != new.get(path, HIDDEN) or (path in old) != (path in new)
    ]


def live_call(token: str) -> Call:
    """The settings endpoints of the zone. The token and the body travel in the request, never on a command line."""
    base = "%s/zones/%s/settings/zaraz/" % (CF_API_BASE, ZONE_ID)

    def call(method: str, leaf: str, body: dict | None = None) -> typing.Any:
        request = https.build_request(
            base + leaf,
            data=None if body is None else json.dumps(body).encode(),
            method=method,
            headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"},
        )
        try:
            with https.urlopen(request, timeout=30) as reply:
                answer = json.load(reply)
        except urllib.error.HTTPError as exc:
            answer = _json_or_empty(exc.read())
            raise ZarazError("%s %s: %s" % (method, leaf, _errors(answer, exc.code))) from None
        except (OSError, ValueError) as exc:
            raise ZarazError("%s %s: %s" % (method, leaf, exc)) from None
        if not answer.get("success"):
            raise ZarazError("%s %s: %s" % (method, leaf, _errors(answer, 200)))
        return answer.get("result")

    return call


def _json_or_empty(raw: bytes) -> dict:
    try:
        decoded = json.loads(raw)
    except ValueError:
        return {}
    return decoded if isinstance(decoded, dict) else {}


def _errors(answer: dict, status: int) -> str:
    texts = [str(e.get("message", "")) for e in answer.get("errors") or [] if isinstance(e, dict)]
    return "; ".join(t for t in texts if t) or "HTTP %d without a reason" % status


def _show(title: str, lines: list[str]) -> None:
    print("%s: %d" % (title, len(lines)))
    for line in lines:
        print("  " + line)


def _apply(call: Call, target: dict, publish: bool) -> None:
    preview = call("GET", "workflow") == "preview"
    if not preview and not publish:
        raise ZarazError(
            "this zone makes every change live at once: switch on Preview & Publish (Tag Management, History), or add --publish"
        )
    call("PUT", "config", target)
    print("written%s" % (" to the preview" if preview else " and live"))
    if publish and preview:
        call("POST", "publish")
        print("published")


def run(argv: list[str], env: typing.Mapping[str, str], call: Call | None = None) -> int:
    verb = argv[0] if argv and not argv[0].startswith("-") else "plan"
    flags = set(argv[1:] if argv and argv[0] == verb else argv)
    allowed = {"--write", "--publish"} if verb == "apply" else set()
    if verb not in ("plan", "apply", "check", "render") or flags - allowed:
        print("usage:\n" + USAGE, file=sys.stderr)
        return 2
    try:
        doc, tools = load(), load_tools()
        want = wanted(doc, tools, env)
        unset = without_identifier(doc, tools, env)
        if verb == "render":
            for path, value in _leaves(want).items():
                secret = path.rsplit(".", 1)[-1] in SECRET_KEYS
                print("%s: %s" % (path, HIDDEN if secret else json.dumps(value)))
            return 0
        if call is None:
            if not env.get(AUTH_ENV):
                raise ZarazError(
                    "%s is not set; run this inside the profile zaraz-config" % AUTH_ENV
                )
            call = live_call(env[AUTH_ENV])
        live = call("GET", "config")
        target = merged(live, want)
        lines = differences(live, target)
        _show("differences between the zone and git", lines)
        if verb == "check":
            faults = consent_faults(live) + missing_live(doc, tools, live) + unset
            _show("faults of the zone", faults)
            return 1 if lines or faults else 0
        if unset:
            _show("tools left out", unset)
        if "--write" not in flags:
            print("nothing was written")
        elif lines:
            _apply(call, target, "--publish" in flags)
        else:
            print("nothing to write")
    except ZarazError as exc:
        print("refused: %s" % exc, file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(run(sys.argv[1:], os.environ))

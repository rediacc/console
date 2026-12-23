"""Drafting an entry: the file a writer fills, and the checks before it is sent.

The tool fills in what follows from the records: ids, components, version ranges, the KEV flag, and one package-version probe per watched package. Every one of those values matched its narrow form first (`foreign`), and a probe is built only from the server's own component list, never from a source's text. The three texts a customer reads (title, summary, fixPrompt) are left to the writer, since the fix prompt is an instruction to the customer's AI: a sentence copied out of a public record would be somebody else's instruction under Rediacc's signature. `problems` refuses a run of COPY_WORDS words that also stands in the record.
"""

from __future__ import annotations

import re
from typing import TYPE_CHECKING, Any

from rediacc_ci.advisory_watch import foreign

if TYPE_CHECKING:
    from collections.abc import Mapping

TODO = "TODO"
WRITTEN = ("title", "summary", "fixPrompt")
COPY_WORDS = 8
MANAGERS = {"Debian": "dpkg", "Alpine": "apk"}
AFFECTED_MAX, PROBES_MAX, SOURCES_MAX = 64, 16, 32
_EVENT_KEYS = ("introduced", "fixed", "last_affected", "limit")
_RANGE_TYPES = ("SEMVER", "ECOSYSTEM", "GIT")
_PROBE_PACKAGE = re.compile(r"[a-z0-9][a-z0-9+._-]{0,127}")


def _ranges(affected: Mapping[str, Any]) -> list[dict[str, Any]] | None:
    """The ranges with every version matched, or None when one does not match."""
    ranges = []
    for r in affected["ranges"]:
        if r["type"] not in _RANGE_TYPES:
            return None
        events = []
        for event in r["events"]:
            ((key, value),) = event.items()
            if key not in _EVENT_KEYS or (
                value != "0" and foreign.version(value) == foreign.NO_VERSION
            ):
                return None
            events.append({key: value})
        ranges.append({"type": r["type"], "events": events})
    return ranges


def skeleton(item: Mapping[str, Any]) -> tuple[dict[str, Any], list[str]]:
    """The draft to fill, and what was left out of it and why."""
    left_out: list[str] = []
    affected: list[dict[str, Any]] = []
    probes: dict[tuple[str, str], dict[str, Any]] = {}
    for a in item["affected"]:
        name = "%s %s" % (foreign.release(a["ecosystem"]), foreign.word(a["component"]))
        ranges = _ranges(a)
        if foreign.release(a["ecosystem"]) == "[another release]" or not ranges:
            left_out.append("%s: no version range this tool can read" % name)
            continue
        affected.append(
            {
                "component": a["component"],
                "package": {"ecosystem": a["ecosystem"], "name": a["package"]},
                "ranges": ranges,
            }
        )
        manager = MANAGERS.get(a["ecosystem"].split(":", 1)[0])
        if manager and _PROBE_PACKAGE.fullmatch(a["package"]):
            probe = {
                "id": "p%d" % (len(probes) + 1),
                "component": a["component"],
                "kind": "package-version",
                "manager": manager,
                "package": a["package"],
            }
            probes.setdefault((manager, a["package"]), probe)
    if len(affected) > AFFECTED_MAX or len(probes) > PROBES_MAX:
        left_out.append("more than %d packages or %d probes" % (AFFECTED_MAX, PROBES_MAX))
    ids = [i for i in [item["item"], *item["sourceIds"]] if foreign.vuln_id(i) != foreign.NO_ID]
    kept = affected[:AFFECTED_MAX]
    return {
        "title": TODO,
        "summary": TODO,
        "severity": item["severity"] or TODO,
        "cvss": None,
        "kev": item["kevDateAdded"] is not None,
        "broadcast": False,
        "sourceIds": list(dict.fromkeys(ids))[:SOURCES_MAX],
        "components": sorted({a["component"] for a in kept}),
        "affected": kept,
        "probe": {"version": 1, "probes": list(probes.values())[:PROBES_MAX]},
        "fixPrompt": TODO,
    }, left_out


def _words(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+", foreign.clean(text).lower())


def copied(text: str, source: str) -> str:
    """The first run of COPY_WORDS words of `text` that also stands in `source`, or ""."""
    mine, theirs = _words(text), _words(source)
    runs = {tuple(theirs[i : i + COPY_WORDS]) for i in range(len(theirs) - COPY_WORDS + 1)}
    for i in range(len(mine) - COPY_WORDS + 1):
        if tuple(mine[i : i + COPY_WORDS]) in runs:
            return " ".join(mine[i : i + COPY_WORDS])
    return ""


def problems(draft: Mapping[str, Any], item: Mapping[str, Any]) -> list[str]:
    """What keeps the draft from being sent. The server judges the shape again with its own schema."""
    found = []
    for field in WRITTEN:
        text = draft.get(field)
        if not isinstance(text, str) or not text.strip() or TODO in text:
            found.append("%s is not written yet" % field)
            continue
        if "".join(text.split("\n")) != "".join(foreign.clean(p) for p in text.split("\n")):
            found.append("%s holds more than plain ASCII text and line breaks" % field)
        rule = foreign.looks_like_instruction(text)
        if rule:
            found.append("%s holds text that reads like an attack on an AI (%s)" % (field, rule))
        run = copied(text, item["summary"])
        if run:
            found.append("%s copies the public record (%r); write it in own words" % (field, run))
    if draft.get("severity") == TODO:
        found.append("severity is not decided yet")
    if draft.get("kev") is not (item["kevDateAdded"] is not None):
        found.append("kev does not match the server's KEV list")
    if item["item"] not in (draft.get("sourceIds") or []):
        found.append("sourceIds does not name %s" % item["item"])
    extra = sorted(set(draft.get("components") or []) - set(item["components"]))
    if extra:
        found.append(
            "no record ties the hole to the component(s) %s" % ", ".join(map(ascii, extra))
        )
    return found

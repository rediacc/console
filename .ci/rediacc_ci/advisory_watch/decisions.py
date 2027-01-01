"""The decisions file `agent/ledgers/advisory-decisions.jsonl`: one line per worked-off item and one per approved entry.

THE FILE IS PUBLIC. A line may name the vulnerability, the component and versions, and a reason; never a machine, an address, a customer or a repository. `reason_problems` refuses the shapes it can recognise; it cannot recognise a customer's name, so the writer still reads the reason once more.

A line is content, so it is written only by a tick, a draft or an approval, never by a look. Lines are only added. Two trees that each add a line merge by union (.ci/config/land-resolvers.json), so the newest `at` of an item decides, not the order in the file.
"""

from __future__ import annotations

import json
import os
import re
from typing import TYPE_CHECKING, Any

from rediacc_ci import paths
from rediacc_ci.advisory_watch import foreign

if TYPE_CHECKING:
    from collections.abc import Mapping
    from pathlib import Path

PARTS = ("agent", "ledgers", "advisory-decisions.jsonl")
REASON_MIN, REASON_MAX = 15, 300
NOT_AFFECTED, DRAFT, APPROVED = "not-affected", "draft", "approved"
KEYS = {
    NOT_AFFECTED: {"at", "by", "item", "verdict", "kev", "because"},
    DRAFT: {"at", "by", "item", "verdict", "kev", "entry"},
    APPROVED: {"at", "by", "verdict", "entry", "draft", "decided", "asked"},
}
ENTRY = re.compile(r"RDC-\d{4}-\d{4,6}")
_AT = re.compile(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z")

_PRIVATE = (
    ("an address (URL)", re.compile(r"[a-z][a-z0-9+.-]*://", re.IGNORECASE)),
    ("an e-mail address or a repository on a machine (x@y)", re.compile(r"\S@\S")),
    ("an IP address", re.compile(r"(?<![\w.:-])(?:\d{1,3}\.){3}\d{1,3}(?![\w.-])")),
    (
        "a host name",
        re.compile(
            r"\b(?:[a-z0-9-]+\.)+(?!(?:conf|cnf|ini|so|js|json|ya?ml)\b)[a-z]{2,24}\b",
            re.IGNORECASE,
        ),
    ),
    ("a path or a repository name (x/y)", re.compile(r"[\w.-]*/[\w.-]+")),
    (
        "one of our own machines",
        re.compile(
            r"\b(?:hostinger|(?:eu|us|asia)-(?:bench|remote)|bench|localhost)\b", re.IGNORECASE
        ),
    ),
    (
        "our or a customer's installation",
        re.compile(
            r"\b(?:customers?|our clients?|we (?:run|use|have|host)|our (?:own )?(?:servers?|machines?|hosts?|"
            r"production|repos?|repositor(?:y|ies)|install\w*|fleet)|in production)\b",
            re.IGNORECASE,
        ),
    ),
)

# Judged before versions are masked: `1:9.2p1` has one colon, an IPv6 address two or more.
_IPV6 = re.compile(r"(?<![\w:])[0-9a-f]{0,4}(?::[0-9a-f]{0,4}){2,7}(?![\w:])", re.IGNORECASE)


class DecisionError(RuntimeError):
    """A line that may not be written, or a file that cannot be read as decisions."""


def path_for(region: str) -> Path:
    """The committed file; a bench run keeps its test decisions in the ignored cache instead."""
    if region == "bench":
        return paths.from_root(".ci", "cache", "advisory-watch", "decisions-bench.jsonl")
    return paths.from_root(*PARTS)


def reason_problems(text: str) -> list[str]:
    """Why `text` may not stand in the public file; empty when nothing recognisable is wrong."""
    if text != foreign.clean(text):
        return ["it must be one line of plain ASCII text"]
    found = []
    if not REASON_MIN <= len(text) <= REASON_MAX:
        found.append("it must be %d to %d characters long" % (REASON_MIN, REASON_MAX))
    if _IPV6.search(text):
        found.append("an IP address")
    # A version (1.26.3-3+deb13u9, 8.4.x) is allowed content and must not read as an address or a host name. A bare four-part number stays: it is an IP address as often as a version.
    text = re.sub(
        r"(?<![\w.])v?\d+(?:\.\d+)*(?:[.+~_-][0-9a-z]+)*(?![\w.])",
        lambda m: m[0] if re.fullmatch(r"(?:\d{1,3}\.){3}\d{1,3}", m[0]) else "#",
        text,
    )
    text = re.sub(r"\b(?:HTTP/[1-3](?:\.\d)?|and/or|TCP/IP)(?![\w/])", "#", text)
    for what, pattern in _PRIVATE:
        if pattern.search(text) and what not in found:
            found.append(what)
    if foreign.looks_like_instruction(text):
        found.append("text that reads like an instruction to an AI")
    return found


def _line_problem(row: Any) -> str:
    if not isinstance(row, dict) or row.get("verdict") not in KEYS:
        return "is no decision"
    keys = KEYS[row["verdict"]]
    if set(row) != keys:
        return "has the fields %s, expected %s" % (sorted(row), sorted(keys))
    if not (isinstance(row["at"], str) and _AT.fullmatch(row["at"])):
        return "has no UTC time in 'at'"
    if "item" in keys and foreign.vuln_id(row["item"]) == foreign.NO_ID:
        return "names no vulnerability id"
    if "kev" in keys and not isinstance(row["kev"], bool):
        return "has no true or false in 'kev'"
    if "entry" in keys and not (isinstance(row["entry"], str) and ENTRY.fullmatch(row["entry"])):
        return "names no entry id"
    if "because" in keys:
        problems = reason_problems(row["because"]) if isinstance(row["because"], str) else ["none"]
        if problems:
            return "has a reason that may not be public: " + "; ".join(problems)
    return ""


def read(path: Path) -> list[dict[str, Any]]:
    """Every line, checked; an absent file holds none."""
    try:
        raw = path.read_text(encoding="utf-8")
    except FileNotFoundError:
        return []
    rows = []
    for number, line in enumerate(raw.splitlines(), start=1):
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except ValueError:
            row = None
        problem = _line_problem(row)
        if problem:
            raise DecisionError("%s line %d %s" % (path, number, problem))
        rows.append(row)
    return rows


def append(path: Path, row: dict[str, Any]) -> None:
    """Add one checked line in one write."""
    problem = _line_problem(row)
    if problem:
        raise DecisionError("the line %s" % problem)
    path.parent.mkdir(parents=True, exist_ok=True)
    data = (json.dumps(row, ensure_ascii=True, sort_keys=True) + "\n").encode("ascii")
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o644)
    try:
        os.write(fd, data)
    finally:
        os.close(fd)


def by_item(rows: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    """The newest decision of each item."""
    newest: dict[str, dict[str, Any]] = {}
    for row in rows:
        if "item" in row and row["at"] >= newest.get(row["item"], row)["at"]:
            newest[row["item"]] = row
    return newest


def holds(row: Mapping[str, Any] | None, item: Mapping[str, Any]) -> bool:
    """Whether the decision still closes the item: one taken before the hole was exploited does not once it is on the KEV list, and a draft only while the server has the entry."""
    if row is None or (item["kevDateAdded"] is not None and not row["kev"]):
        return False
    return row["verdict"] == NOT_AFFECTED or item["entry"] is not None

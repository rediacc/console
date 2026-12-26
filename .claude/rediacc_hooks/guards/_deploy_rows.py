"""What the deploy inventory (.ci/config/cloud-inventory.json, agent/plans/PLAN-cloud-inventory.md) carries, read the way the two deploy-target guards need it: the wrangler configs a target row names, the cron rows, and the Enterprise company family row against the matrix.

Shared by block_deploy_target_without_row (pre-edit) and block_deploy_target_without_row_shell (pre-bash). Self-contained on purpose: a hook call imports no `.ci` module, and every reader here answers None (judged by nothing, so the guard passes and check:ci-deploy-inventory still judges the tree) when the inventory cannot be read.

A ROW MAY NOT PRECEDE ITS SUBJECT: `cf_inventory target add` validates each row against the tree, so a cron row needs the cron already in its config and a config row needs the config on disk. The guards therefore admit a write whose own Bash command also runs the `cf_inventory target add` (or `target set`) naming it, which is the one order the validator accepts.
"""

import json
import os
import re
import tomllib

INVENTORY_REL = os.path.join(".ci", "config", "cloud-inventory.json")
PLAN = "agent/plans/PLAN-cloud-inventory.md (The hook)"
VERB = "PYTHONPATH=.ci python3 -m rediacc_ci.housekeeping.cf_inventory"
CONFIG = re.compile(
    r"\A(?:workers/[^/]+/wrangler[^/]*\.toml|private/account/wrangler[^/]*\.toml)\Z"
)
WORKFLOW = re.compile(r"\A\.github/workflows/[^/]+\.ya?ml\Z")
FAMILY_ID = "enterprise-company:control-d1"
ROW_FIELD_CAPS = frozenset({"owner", "purpose"})
# One field of a cron string: digits, `*`, `?`, `/`, `,`, `-`, and the month and weekday names a cron may spell. Prose ("balances them into 6 legs") is five words but never five of these.
_NAME = "(?:sun|mon|tue|wed|thu|fri|sat|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)"
_FIELD = r"(?:[0-9*?/,-]|%s)+" % _NAME
_CRON = r"%s(?:[ \t]+%s){4}" % (_FIELD, _FIELD)
# A quoted five-field cron string, as a wrangler config spells it.
_QUOTED_CRON = re.compile(r"""["'](%s)["']""" % _CRON, re.IGNORECASE)
# A workflow's `- cron: <expr>` entry: quoted or bare, never a comment's text.
_ENTRY_TEXT = re.compile(
    r"""-[ \t]*cron:[ \t]*(?:'(%s)'|"(%s)"|(%s)(?=[ \t]*(?:#|\\n|["']|$)))"""
    % (_CRON, _CRON, _CRON),
    re.IGNORECASE,
)
_SCHEDULE_ENTRY = re.compile(
    r"""^\s*-\s*cron:\s*(?:'([^']+)'|"([^"]+)"|([^\s'"#][^#\n]*?))\s*(?:#.*)?$"""
)


def find_root(path):
    """The nearest directory above `path` holding the inventory, or None."""
    here = os.path.dirname(os.path.abspath(path))
    while True:
        if os.path.isfile(os.path.join(here, INVENTORY_REL)):
            return here
        up = os.path.dirname(here)
        if up == here:
            return None
        here = up


def load(root):
    try:
        with open(os.path.join(root, INVENTORY_REL), encoding="utf-8") as fh:
            doc = json.load(fh)
    except (OSError, ValueError):
        return None
    return doc if isinstance(doc, dict) and isinstance(doc.get("targets"), list) else None


def subject(rel):
    """`config` for a non-template wrangler config, `workflow` for a workflow file, else None."""
    if CONFIG.match(rel):
        return None if ".template." in os.path.basename(rel) else "config"
    if WORKFLOW.match(rel):
        return "workflow"
    return None


def named_configs(doc):
    out: set[str] = set()
    for row in doc.get("targets") or []:
        if not isinstance(row, dict):
            continue
        out.update(c for c in row.get("configs") or [] if isinstance(c, str))
        ref = row.get("ref") or {}
        if row.get("kind") in ("global-service", "dev") and isinstance(ref.get("config"), str):
            out.add(ref["config"])
    return out


def cron_refs(doc):
    """{(config or workflow, cron)} of every cron row."""
    out = set()
    for row in doc.get("targets") or []:
        if isinstance(row, dict) and row.get("kind") == "cron":
            ref = row.get("ref") or {}
            where = ref.get("config") or ref.get("workflow")
            if where and ref.get("cron"):
                out.add((where, ref["cron"]))
    return out


def toml_crons(text):
    """The cron strings of a wrangler config's text (root and every env block), or None when it does not parse."""
    try:
        doc = tomllib.loads(text)
    except (tomllib.TOMLDecodeError, TypeError):
        return None
    blocks = [doc] + [e for e in (doc.get("env") or {}).values() if isinstance(e, dict)]
    found: set[str] = set()
    for block in blocks:
        raw = block.get("triggers")
        triggers: dict = raw if isinstance(raw, dict) else {}
        found.update(c for c in triggers.get("crons") or [] if isinstance(c, str))
    return found


def schedule_crons(text):
    """The `- cron:` entries under a workflow's `schedule:` key."""
    found: set[str] = set()
    depth = None
    for line in text.splitlines():
        bare = line.strip()
        if not bare or bare.startswith("#"):
            continue
        lead = len(line) - len(line.lstrip())
        if bare == "schedule:":
            depth = lead
            continue
        if depth is not None and lead <= depth:
            depth = None
        hit = _SCHEDULE_ENTRY.match(line) if depth is not None else None
        if hit:
            found.add(next(g for g in hit.groups() if g))
    return found


def crons_of(kind, text):
    return toml_crons(text) if kind == "config" else schedule_crons(text)


def _commented(prefix):
    """True only when the line before the entry is nothing but a comment start (`#` as its first non-blank character). An inline `x # - cron: ...` counts as an entry: tracking shell and YAML quoting and escapes to find a mid-line comment let `printf "a\\" # b"; ...` hide a real entry (review findings 29dddd17.1, fc514171.1), and refusing a commented example is the safe side."""
    return prefix.lstrip().startswith("#")


def _quote_open_at_line_starts(text):
    """One bool per line of TEXT: True when that line begins inside a quoted word (a `"` or `'` an earlier line opened and nothing closed), so a `#` at its start is quoted text and not a comment. A `#` at a word start outside quotes ends the line's reading, as in a shell."""
    states, quote, i, line_start = [], None, 0, True
    while i <= len(text):
        if line_start:
            states.append(quote is not None)
            line_start = False
        if i == len(text):
            break
        ch = text[i]
        if ch == "\n":
            line_start = True
        elif quote is None:
            if ch == "\\":
                line_start = (
                    text[i + 1 : i + 2] == "\n"
                )  # a backslash-newline still starts a physical line
                i += 1
            elif ch in "\"'":
                quote = ch
            elif ch == "#" and (i == 0 or text[i - 1] in " \t\n"):
                end = text.find("\n", i)
                i = len(text) if end == -1 else end - 1
        elif ch == "\\" and quote == '"':
            line_start = text[i + 1 : i + 2] == "\n"
            i += 1
        elif ch == quote:
            quote = None
        i += 1
    return states


def cron_strings(text, kind="config"):
    """The cron strings a command's text spells as a schedule: for a workflow only `- cron: <expr>` entries outside a comment, for a config every quoted five-field string whose fields are cron tokens. Free text and comments are never read; a line that starts with `#` inside a quoted word of the command is text, not a comment (review 05b350db.1)."""
    found: set[str] = set()
    lines = text.splitlines()
    inside = _quote_open_at_line_starts(text)
    for n, line in enumerate(lines):
        quoted = n < len(inside) and inside[n]
        if kind == "workflow":
            for hit in _ENTRY_TEXT.finditer(line):
                if not quoted and _commented(line[: hit.start()]):
                    continue
                found.add(next(g for g in hit.groups() if g).strip())
        elif quoted or not line.lstrip().startswith("#"):
            found.update(m.strip() for m in _QUOTED_CRON.findall(line))
    return found


def family_gaps(doc):
    """None when the company family row is missing, else the capabilities the matrix requires of the kind that the row does not declare."""
    row = next(
        (r for r in doc.get("targets") or [] if isinstance(r, dict) and r.get("id") == FAMILY_ID),
        None,
    )
    if row is None:
        return None
    declared = row.get("capabilities") or {}
    return sorted(
        cap
        for cap, spec in (doc.get("matrix") or {}).items()
        if isinstance(spec, dict)
        and "enterprise-company" in (spec.get("kinds") or ())
        and cap not in ROW_FIELD_CAPS
        and not isinstance(declared.get(cap), dict)
    )


def config_verb(rel):
    return (
        "%s target add <kind> --ref <key>=<value> --config %s --owner <path> --purpose <text>"
        % (VERB, rel)
    )


def cron_verb(rel, cron, kind):
    key = "config" if kind == "config" else "workflow"
    return "%s target add cron --ref %s=%s --ref cron='%s' --owner <path> --purpose <text>" % (
        VERB,
        key,
        rel,
        cron,
    )

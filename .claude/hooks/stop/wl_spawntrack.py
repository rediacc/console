"""Spawn tracking (bookkeeping rails, rail 1): the worklist events that track a just-spawned agent, computed from the PostToolUse payload of its Agent or Task call.

WHAT IT REPLACES. After every spawn the lead typed `worklist.py --add '... agent <id>'` and then `--lease <id> +N worker:<agent>`. Measured on 2026-12-04: 129 spawns, 72 hand-leased, and 9 UNLEASED WRITER blocks from the ones that were missed. The PostToolUse payload of a background Agent call carries `tool_response.agentId` (probed by the lead the same day), so the hook can write both itself.

THE DECISION, in order:

1. A payload with no `tool_response.agentId` is an error the caller names (`MissingAgentIdError`); nothing is written.
2. An agent id some item already names is tracked: nothing is written, so a replayed payload changes nothing. An item names the agent through its lease history (`lease_workers`), its current `worker`, or an `agent <id>` token in its text, so an item the lead added by hand with that token counts as tracking it too (`tracked_item`).
3. The `#<id>` refs are read from the CLAIMING sentences of description and prompt only (`claimed`, which runs `wl_checks.claimed_text` over the text with each sentence on its own line): an id under exclusion wording ("Excluded: #a", "do not touch #b") is never leased (the #889cb685 case), and a claim sharing a line with an unrelated exclusion word is still read (2026-12-04: a one-line brief naming "Finding #8488013f" beside "the way the repo runs gen-docs elsewhere" added a new item instead of leasing it).
4. Exactly one owned, open (or leased) item named: that item is leased to the agent for `LEASE_MIN` minutes.
5. Otherwise, for a writer type, one new item is added (description, the parsed ids, `agent <id>`, the session tag) and leased, both events in ONE `append_events` call.
6. A read-only type (`READ_ONLY_TYPES`) is never given a new item: it is tracked only when its description or prompt names exactly one owned open item.

A SendMessage to an agent id this store tracks renews that item's lease (`resend_events`); a send to anyone else writes nothing.

THE ISOLATION RECORD (#a53de37c). Every spawn also appends one row to `ISOLATED_REL` under the project root (`isolation_record`): the agent id, its `name` when the call gave one, whether it was started with `isolation: "worktree"`, and the tree it was confined to (`tool_response.worktreePath`, else the `.claude/worktrees/agent-<id>` the lease hook cuts for it). `isolated_agents` folds the rows, the latest per id and per name winning as the harness's own addressing does, and `block_isolated_resume` reads it to refuse a SendMessage that sends an isolated agent into a tree the harness will not let it touch.

PURE. Every function here takes the fold's items and the payload and returns events; the hook member (`.claude/hooks/post-tool/agent_spawn.py`) loads the store and appends them.
"""

from __future__ import annotations

import json
import pathlib
import re
from typing import Any

import wl_core as C
import wl_leasehelp as LH
import wl_planconc as PC
import wl_store as S

# How far ahead a spawn lease reaches: the store's own lease cap (wl_core.MAX_LEASE_MIN).
LEASE_MIN = C.MAX_LEASE_MIN
# The agent types that edit nothing; the brief's literal list (rails design, rail 1).
READ_ONLY_TYPES = frozenset({"Explore", "Plan", "claude-code-guide", "web-fetch"})
SPAWN_TOOLS = frozenset({"Agent", "Task"})
SEND_TOOL = "SendMessage"
CL_RE = re.compile(r"(?<![A-Za-z0-9])CL-[A-Za-z0-9]+(?![A-Za-z0-9-])")
FINDING_RE = re.compile(r"(?<![0-9a-z.])[0-9a-f]{8}\.\d+(?!\d)(?!\.\d)")
# The states an item can be leased from: open and already leased. Done, deferred and tombstoned items are left alone.
LEASABLE = (" ", ">")
NOTE_PREFIX = "spawn-track:"
# The isolation record, one JSON row per spawn, under the project root (gitignored `.ci/cache`): a lease tree resolves to the checkout that holds it, so the spawning hook and the resume guard read one file.
ISOLATED_REL = ".ci/cache/isolated-agents.jsonl"
ISOLATION_WORKTREE = "worktree"
LEASE_TREE_DIR = ".claude/worktrees"
# A `to` may carry the listing's ` [ref]` suffix; the agent is addressed by what precedes it.
REF_SUFFIX_RE = re.compile(r"\s*\[[^\]]*\]\s*$")


class MissingAgentIdError(ValueError):
    """The Agent payload carries no `tool_response.agentId`, so the spawn cannot be tracked."""


def agent_id(doc) -> str:
    """The spawned agent's id from a PostToolUse payload, or raise MissingAgentIdError naming the keys that were there."""
    resp = (doc or {}).get("tool_response")
    aid = resp.get("agentId") if isinstance(resp, dict) else None
    if not isinstance(aid, str) or not aid.strip():
        keys = sorted(resp) if isinstance(resp, dict) else type(resp).__name__
        raise MissingAgentIdError("tool_response carries no agentId (got %s)" % (keys,))
    return aid.strip()


def claimed(text: str) -> str:
    """`wl_checks.claimed_text` read sentence by sentence: each sentence of a line goes on its own line first, so exclusion wording drops only its own sentence, never a claim beside it on a one-line brief."""
    import wl_checks as K

    return K.claimed_text("\n".join(K.split_sentences(str(text or ""))))


def refs(text: str) -> dict:
    """The ids a brief names: claimed `#<item>` refs, `CL-<id>` clusters, `PLAN-x.md#<sig8>` boxes and `<sha8>.<n>` review findings, each in first-seen order."""
    claimed_lines = claimed(text)
    return {
        # A box ref's `#<sig8>` is not an item: strip box refs before reading item refs.
        "items": LH.item_refs(PC.BOX_REF_RE.sub(" ", claimed_lines)),
        "clusters": _uniq(CL_RE.findall(claimed_lines)),
        "boxes": ["%s#%s" % pair for pair in sorted(PC.brief_boxes(claimed_lines))],
        "findings": _uniq(FINDING_RE.findall(claimed_lines)),
    }


def _uniq(seq):
    out = []
    for x in seq:
        if x not in out:
            out.append(x)
    return out


def tracked_item(items, aid):
    """The id of the item whose lease history (or text) names agent `aid`, else None. The most recently leased one wins."""
    hits = [
        r
        for r in items
        if aid in (r.get("lease_workers") or ())
        or r.get("worker") == aid
        or re.search(r"\bagent %s\b" % re.escape(aid), str(r.get("text") or ""))
    ]
    if not hits:
        return None
    hits.sort(key=lambda r: str(r.get("lease_at") or r.get("upd") or ""))
    return hits[-1]["id"]


def named_open(items, owned, item_ids):
    """The owned, leasable, non-hold items the refs resolve to, without repeats."""
    by_id = {r["id"]: r for r in items}
    out = []
    for ref in item_ids:
        rid = LH.resolve(ref, by_id)
        if rid is None or rid in out:
            continue
        rec = by_id[rid]
        if rec.get("state") not in LEASABLE or not owned(rec):
            continue
        if "runner-hold:" in str(rec.get("text") or ""):
            continue
        out.append(rid)
    return out


def lease_event(item_id, by, aid, until, note):
    """The lease event, built by the store's own `lease_item` (into a list, not the store), so this module never hand-rolls a stateful event (check:ci-worklist-event-builders)."""
    out: list[Any] = []
    S.lease_item(None, by, item_id, until, aid, note=note, worker_verified=True, sink=out)
    return out[0]


def add_event(by, text):
    """The add event, built by the store's own `add_items` (into a list, not the store)."""
    out: list[Any] = []
    S.add_items(None, by, [text], sink=out)
    return out[0]


def until_stamp():
    return C.stamp_ahead(LEASE_MIN)[:16] + "Z"


def item_text(description, found, aid, me8):
    parts = [str(description or "").strip() or "spawned agent"]
    parts += ["#%s" % i for i in found["items"]]
    parts += found["clusters"] + found["boxes"] + found["findings"]
    parts.append("agent %s" % aid)
    parts.append("(%s)" % me8)
    return " ".join(p for p in parts if p)


def spawn_events(doc, items, owned, me8):
    """(events, item_id) for one spawn payload. `events` is [] when the agent is already tracked or is read-only and names no single item; `item_id` is the item it rides, or None. Raises MissingAgentIdError."""
    aid = agent_id(doc)
    prior = tracked_item(items, aid)
    if prior is not None:
        return [], prior
    tin = doc.get("tool_input") if isinstance(doc.get("tool_input"), dict) else {}
    description = str(tin.get("description") or "")
    found = refs(description + "\n" + str(tin.get("prompt") or ""))
    read_only = str(tin.get("subagent_type") or "") in READ_ONLY_TYPES
    if read_only and not found["items"]:
        return [], None
    named = named_open(items, owned, found["items"])
    note = "%s agent %s" % (NOTE_PREFIX, aid)
    if len(named) == 1:
        return [lease_event(named[0], me8, aid, until_stamp(), note)], named[0]
    if read_only:
        return [], None
    add = add_event(me8, item_text(description, found, aid, me8))
    return [add, lease_event(add["id"], me8, aid, until_stamp(), note)], add["id"]


def send_failed(doc) -> bool:
    """Whether the harness reports that a SendMessage reached nobody (`success: false`, for example an agent whose worktree is gone). An answer in another shape is no failure."""
    answer = doc.get("tool_response")
    if isinstance(answer, list):
        answer = next(
            (b.get("text") for b in answer if isinstance(b, dict) and b.get("text")), None
        )
    if isinstance(answer, str):
        try:
            answer = json.loads(answer)
        except ValueError:
            return False
    return isinstance(answer, dict) and answer.get("success") is False


def resend_events(doc, items, me8):
    """(events, item_id) for a SendMessage payload: a lease renewal of the open item tracking the recipient, or ([], None)."""
    if send_failed(doc):
        return [], None
    tin = doc.get("tool_input") if isinstance(doc.get("tool_input"), dict) else {}
    to = str(tin.get("to") or "").strip()
    if not to:
        return [], None
    rid = tracked_item(items, to)
    rec = next((r for r in items if r["id"] == rid), None)
    if rec is None or rec.get("state") not in LEASABLE:
        return [], None
    note = "%s resumed agent %s" % (NOTE_PREFIX, to)
    return [lease_event(rid, me8, to, until_stamp(), note)], rid


def isolation_record(doc) -> dict:
    """The isolation row for one spawn payload. Raises MissingAgentIdError."""
    aid = agent_id(doc)
    tin = doc.get("tool_input") if isinstance(doc.get("tool_input"), dict) else {}
    resp = doc.get("tool_response") if isinstance(doc.get("tool_response"), dict) else {}
    isolated = tin.get("isolation") == ISOLATION_WORKTREE
    tree = ""
    if isolated:
        tree = str(resp.get("worktreePath") or "") or "%s/agent-%s" % (LEASE_TREE_DIR, aid)
    return {
        "agent": aid,
        "name": str(tin.get("name") or "").strip(),
        "isolated": isolated,
        "tree": tree,
        "at": C.stamp_now(),
    }


def isolated_path(root) -> pathlib.Path:
    return pathlib.Path(root) / ISOLATED_REL


def record_isolation(root, row) -> None:
    """Append one isolation row; a single short write in append mode."""
    path = isolated_path(root)
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "a", encoding="utf-8") as fh:
        fh.write(json.dumps(row, sort_keys=True) + "\n")


def isolated_agents(root) -> dict:
    """{agent id or name: latest row} from the isolation record; {} only when the record does not exist. A record that exists and cannot be read raises its OSError, so a reader fails closed instead of reading every agent as unisolated (ba8be7ff.1). A torn or foreign line is skipped."""
    try:
        text = isolated_path(root).read_text(encoding="utf-8", errors="replace")
    except FileNotFoundError:
        return {}
    out: dict = {}
    for line in text.splitlines():
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if not isinstance(row, dict) or not isinstance(row.get("agent"), str):
            continue
        out[row["agent"]] = row
        if row.get("name"):
            out[str(row["name"])] = row
    return out


def addressee(to) -> str:
    """The agent a SendMessage `to` names, with any ` [ref]` suffix dropped."""
    return REF_SUFFIX_RE.sub("", str(to or "")).strip()

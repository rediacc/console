"""wl_reportfold: fold a finished writer's report onto the item leased to it (rail 2 of `.ci/cache/pause/d778be9d/rails-design.md`, group G2).

WHAT WAS DONE BY HAND. After every writer report the lead read the notification, typed `--update` with the lease id, the shas and the rc lines, typed `--add` once per "left for the lead" bullet, then `--lease <id> release`. Measured over one day: 63 completions against 86 releases, 151 updates and 33 `--add` calls copying findings, and 16 LEASED TO A FINISHED WORKER blocks where one of those steps was missed.

WHAT THE HOOK NOW DOES, on a non-interim, non-API-error SubagentStop only:

  1. the newest item leased to the agent (a child agent's report folds onto the item leased to its nearest ancestor, read from the `parentAgentId` metas beside the transcript) gets one `update` event: lease ids, shas verified with `git cat-file -e` (an unknown one is recorded only as `unverified:<token>`, never as evidence), and the backticked command plus rc lines;
  2. each bullet under a "left for the lead" / "for the lead" / "owed" heading becomes its own open item, deduplicated by the hash of its normalized text (`report-fold:<hash8>` in the item text);
  3. when the item was leased to the agent itself: the writer's own lease (`own_lease`: a worktree path or `lease` label, else the one lease named outside `builds on` / `Depends-On-Lease:` wording) that still holds unlanded commits moves the item to the placeholder worker `land:<lease>` (wl_leasehelp.land_worker); otherwise the item is released, and the release record says whether a lease was checked at all. A child's fold moves nothing, because its parent is still running;
  4. every older item leased to the agent itself gets a one-line pointer to the newest one and is retired or released with it (PLAN-stop-hook-retro-20261223.md section 1: the spawn-tracking row stayed leased to a finished worker and blocked the stop).

It NEVER ticks anything: the lead judges every tick. Every failure is returned as a string by `fold_safely`, which wl_report writes into the stop-log row as `fold_error`.
"""

from __future__ import annotations

import contextlib
import hashlib
import pathlib
import re
import subprocess
from typing import Any

import wl_core as C
import wl_leasehelp as LH
import wl_store as S

# A lease id: the owner's 8-hex session prefix, a dash, a counter (`d778be9d-404`).
LEASE_RE = re.compile(r"(?<![0-9A-Za-z])([0-9a-f]{8}-\d{1,6})(?![0-9A-Za-z-])")
# Where a report names a lease it only builds on: `builds on`, `depends on`, `on top of`, or the `Depends-On-Lease:` trailer, right before the id.
DEP_LEASE_RE = re.compile(
    r"(?:\bbuil(?:ds?|t)\s+on|\bdepends?\s+on|\bon\s+top\s+of|Depends-On-Lease:?)\s*(?:(?:lease|unlanded)[:\s]\s*)*`?([0-9a-f]{8}-\d{1,6})(?![0-9A-Za-z-])",
    re.IGNORECASE,
)
# Where a report names its own lease: the lease tree's path, or a `lease` label right before the id (not the `Depends-On-Lease:` trailer).
OWN_LEASE_RE = re.compile(
    r"(?:worktrees/|(?<![-\w])lease(?:\s+(?:id|path|tree))?\s*[:=]?\s*`?)([0-9a-f]{8}-\d{1,6})(?![0-9A-Za-z-])",
    re.IGNORECASE,
)
# A sha candidate: 7 to 40 hex. Not after `#` (an item id or a box sig), `/`, `:` or `-`, and not before `-<digit>` (a lease id's prefix).
SHA_RE = re.compile(r"(?<![0-9A-Za-z#/:._-])([0-9a-f]{7,40})(?![0-9A-Za-z]|-\d|\.md)")
# Tokens after these labels are ids, not shas.
NOT_SHA_LABELS = re.compile(
    r"(?:PR-TASK|Plan-Box|Fixes-Review|item|box|sig)\s*:?\s*$", re.IGNORECASE
)
# A line naming a backticked command and its exit code.
RC_RE = re.compile(r"(`[^`\n]+`)[^\n]*?\b(?:rc|exit(?:\s+code)?)\s*[=:]?\s*(-?\d+)", re.IGNORECASE)
# The heading a bullet list for the lead sits under.
HEADING_WORDS = re.compile(r"\b(?:left for the lead|for the lead|owed)\b", re.IGNORECASE)
BULLET_RE = re.compile(r"^(\s*)(?:[-*+]|\d+[.)])\s+(.*)$")
HEADING_MAX = 80
NONE_BULLETS = frozenset({"none", "nothing", "n/a", "-", "none.", "nothing."})
DEDUP_MARK = "report-fold:%s"
NOTE_MAX = 1500
ITEM_TEXT_MAX = 600
SHA_SHOWN = 12
GIT_TIMEOUT_S = 10


def _plain(line):
    """A heading line stripped of markdown marks and a trailing colon."""
    return line.strip().lstrip("#").strip().strip("*_").strip().rstrip(":").strip("*_").strip()


def _is_heading(line):
    """A short non-bullet line naming the lead's list, written as a heading: a markdown `#` heading, a line ending in `:`, or a line wholly in `**`/`__`. A prose sentence that only mentions the words ("Nothing is owed.") is not one (review e6471069.3)."""
    raw = line.strip()
    if not raw or BULLET_RE.match(line):
        return False
    plain = _plain(line)
    if len(plain) > HEADING_MAX or not HEADING_WORDS.search(plain):
        return False
    wrapped = len(raw) > 4 and raw[:2] in ("**", "__") and raw.endswith(raw[:2])
    return raw.startswith("#") or raw.rstrip("*_").rstrip().endswith(":") or wrapped


def parse_bullets(text):
    """The bullets under every "left for the lead" heading of `text`, continuation lines joined, "none" dropped."""
    out: list[str] = []
    lines = str(text or "").splitlines()
    i = 0
    while i < len(lines):
        if not _is_heading(lines[i]):
            i += 1
            continue
        i += 1
        cur = None
        seen_bullet = False
        while i < len(lines):
            line = lines[i]
            m = BULLET_RE.match(line)
            if m:
                if cur is not None:
                    out.append(cur)
                cur = m.group(2).strip()
                seen_bullet = True
            elif not line.strip():
                if seen_bullet and cur is not None:
                    out.append(cur)
                    cur = None
                # A blank line between the heading and the first bullet, or between bullets, is kept going.
                nxt = next((ln for ln in lines[i + 1 :] if ln.strip()), "")
                if not BULLET_RE.match(nxt):
                    break
            elif cur is not None and line[:1].isspace():
                cur = "%s %s" % (cur, line.strip())
            else:
                break
            i += 1
        if cur is not None:
            out.append(cur)
    return [b for b in dict.fromkeys(out) if b.strip().lower() not in NONE_BULLETS]


def _repos(root):
    """The console checkout, then each submodule checkout under `private/`, for the sha lookup."""
    root = pathlib.Path(root)
    out = [root]
    priv = root / "private"
    with contextlib.suppress(OSError):
        out.extend(p for p in sorted(priv.iterdir()) if (p / ".git").exists())
    return out


def sha_known(root, sha):
    """True when some repo of `root` holds `sha` as a commit (`git cat-file -e <sha>^{commit}`)."""
    for repo in _repos(root):
        try:
            done = subprocess.run(
                ["git", "-C", str(repo), "cat-file", "-e", sha + "^{commit}"],
                capture_output=True,
                timeout=GIT_TIMEOUT_S,
                check=False,
            )
        except (OSError, subprocess.SubprocessError):
            continue
        if done.returncode == 0:
            return True
    return False


def _sha_candidates(text):
    out = []
    for m in SHA_RE.finditer(text):
        tok = m.group(1)
        if not (re.search(r"\d", tok) and re.search(r"[a-f]", tok)):
            continue
        if NOT_SHA_LABELS.search(text[max(0, m.start() - 16) : m.start()]):
            continue
        out.append(tok)
    return list(dict.fromkeys(out))


def own_lease(text, leases):
    """The lease the report says it worked in: the first one named in a `.claude/worktrees/<id>` path or after a `lease` label, else the one lease named outside dependency wording when exactly one is; "" otherwise. A report also names leases it only builds on (`builds on`, `Depends-On-Lease:`), and those never decide the `land:` move (review e6471069.2)."""
    text = str(text or "")
    # A `lease` word inside dependency wording (`builds on lease <id>`) labels the dependency, so an id read there is never the writer's own.
    dep_spans = [m.span(1) for m in DEP_LEASE_RE.finditer(text)]
    for m in OWN_LEASE_RE.finditer(text):
        if m.group(1) in leases and m.span(1) not in dep_spans:
            return m.group(1)
    deps = set(DEP_LEASE_RE.findall(text))
    rest = [lease for lease in leases if lease not in deps]
    return rest[0] if len(rest) == 1 else ""


def extract(text, root, verify=None, agent_id=""):
    """{"leases", "own", "shas", "unverified", "rc", "bullets"} read from a report. `verify(root, sha)` defaults to `sha_known`. Neither the agent's own id nor a lease id's session prefix is taken for a sha."""
    text = str(text or "")
    verify = verify or sha_known
    leases = list(dict.fromkeys(LEASE_RE.findall(text)))
    not_shas = {x.split("-", 1)[0] for x in leases}
    aid = str(agent_id or "")
    shas: list[Any] = []
    unverified: list[Any] = []
    for tok in _sha_candidates(text):
        if tok in not_shas or (aid and (tok.startswith(aid) or aid.startswith(tok))):
            continue
        (shas if verify(root, tok) else unverified).append(tok)
    rc = list(dict.fromkeys("%s rc=%s" % (m.group(1), m.group(2)) for m in RC_RE.finditer(text)))
    return {
        "leases": leases,
        "own": own_lease(text, leases),
        "shas": shas,
        "unverified": unverified,
        "rc": rc,
        "bullets": parse_bullets(text),
    }


REPORT_ITEM_MAX = 2400


def report_item_texts(me8, agent_id, fresh):
    """The items a report's new bullets ride: each bullet numbered and cut to ITEM_TEXT_MAX, packed whole into items of at most REPORT_ITEM_MAX, and each item's dedup mark naming exactly the bullets its text carries. One item for a report that fits; a longer one spills into more items rather than cutting bullets its mark still claims (review finding 11e6e500.1)."""
    agent = str(agent_id)[:17]
    numbered = [(h, "%d) %s" % (n, b[:ITEM_TEXT_MAX])) for n, (h, b) in enumerate(fresh, 1)]
    head = "(%s) %d follow-up(s) from agent %s: " % (me8, len(fresh), agent)

    def mark(hashes):
        return "  [%s from agent %s]" % (DEDUP_MARK % ",".join(hashes), agent)

    def fits(chunk):
        body = " ".join(t for _h, t in chunk)
        return len(head) + len(body) + len(mark([h for h, _t in chunk])) <= REPORT_ITEM_MAX

    chunks: list[list[tuple[str, str]]] = []
    for entry in numbered:
        if chunks and fits([*chunks[-1], entry]):
            chunks[-1].append(entry)
        else:
            chunks.append([entry])
    return [
        head + " ".join(t for _h, t in chunk) + mark([h for h, _t in chunk]) for chunk in chunks
    ]


def bullet_hash(bullet):
    norm = re.sub(r"\s+", " ", str(bullet).strip().lower())
    return hashlib.sha1(norm.encode("utf-8")).hexdigest()[:8]


def _worker_matches(worker, aid):
    worker, aid = str(worker or ""), str(aid or "")
    if not worker or not aid or len(min(worker, aid, key=len)) < 8:
        return worker == aid and bool(aid)
    return worker.startswith(aid) or aid.startswith(worker)


def _ancestors(agent_id, transcript, errors=None):
    """The agent's `parentAgentId` chain upward, nearest first, from the metas beside its transcript. A read that raises answers [] and appends "<Type>: <message>" to `errors` (raised again when no list is given), so the caller folds under the agent itself and names what it could not read."""
    path = pathlib.Path(str(transcript or ""))
    if not (path.name.startswith("agent-") and path.name.endswith(".jsonl")):
        return []
    try:
        import wl_roster

        return wl_roster.ancestors(agent_id, wl_roster.load_metas(path.parent))
    except Exception as exc:
        # [] stays the attribution: the report still folds onto the agent's own item, and raising here would lose that fold and the bullets with it. The failure travels in `errors` to the stop-log row's `fold_error` (`fold_safely`), because with no chain a child's report cannot reach its parent's item.
        if errors is None:
            raise
        errors.append("%s: %s" % (type(exc).__name__, str(exc)[:200]))
        return []


def find_items(fold, me8, agent_id, transcript="", errors=None):
    """(item ids, own) of every item leased to `agent_id`, newest lease first, else of the ONE newest item leased to its nearest ancestor (own=False); ([], False) when none. An agent can hold its spawn-tracking row and the item leased to it later, and both are finished with it. `errors` collects an ancestor read that failed (`_ancestors`); without it that failure raises."""
    for n, aid in enumerate([agent_id, *_ancestors(agent_id, transcript, errors)]):
        hits = [
            r
            for r in fold.items
            if r.get("state") == ">"
            and C.owned_by_me(r.get("owner"), me8)
            and _worker_matches(r.get("worker"), aid)
        ]
        if hits:
            hits.sort(key=lambda r: str(r.get("lease_at") or r.get("upd") or ""), reverse=True)
            ids = [r["id"] for r in hits]
            return (ids, True) if n == 0 else (ids[:1], False)
    return [], False


def unlanded_of(root, leases):
    """{lease id: unlanded commit count} for the named leases that hold any, read by the Stop hook's own lease reader."""
    if not leases:
        return {}
    import wl_worktrees as W

    world = W.read_world(root)
    # A lease held never is retired: it will not land, so no report waits on it.
    keep = set(leases) - W.never_held(world.get("holds"))
    world = dict(
        world,
        records={k: v for k, v in world["records"].items() if k in keep},
        leases={k: v for k, v in world["leases"].items() if k in keep},
    )
    out = {}
    for lease_id, row in W.lease_commits(root, world).items():
        n = sum(len(v) for v in (row.get("commits") or {}).values())
        if n:
            out[lease_id] = n
    return out


def _note(agent_id, got, added):
    parts = ["report fold: agent %s" % str(agent_id)[:17]]
    if got["leases"]:
        parts.append("leases=" + ",".join(got["leases"]))
    if got["own"]:
        parts.append("own=" + got["own"])
    if got["shas"]:
        parts.append(" ".join("sha:%s" % s[:SHA_SHOWN] for s in got["shas"]))
    if got["unverified"]:
        parts.append(" ".join("unverified:%s" % s for s in got["unverified"]))
    if got["rc"]:
        parts.append("; ".join(got["rc"]))
    if added:
        parts.append("added " + ",".join("#" + a for a in added))
    return " | ".join(parts)[:NOTE_MAX]


def _settle(worklist, me8, rid, note, retire, why):
    """Take the finished agent's lease off `rid` and leave `note` on it: retired when its own lease was checked and holds nothing to land (`retire`), else put back to open for the reason `why`. Answers the action's name."""
    if retire:
        # A FINISHED WRITER WITH NOTHING LEFT TO LAND (PLAN-worklist-retirement.md WR4): its tracking row is retired, in a per-day batch `--unretire` can return, where putting it back to open left one stale row per writer. The note goes first, so the retired row still carries the report's evidence.
        S.update_item(worklist, me8, rid, note)
        S.retire_items(
            worklist,
            me8,
            [(rid, "retire:bookkeeping worker finished with no unlanded lease commit")],
            "fold-" + C.stamp_now()[:10].replace("-", ""),
        )
        return "retire"
    S.append_events(
        worklist,
        [
            {
                "ev": "unlease",
                "id": rid,
                "at": C.stamp_now(),
                "by": me8,
                "t": "report folded; %s" % why,
            }
        ],
    )
    S.update_item(worklist, me8, rid, note)
    return "release"


def fold_report(
    root, worklist, me8, agent_id, final, body, transcript="", unlanded=None, verify=None
):
    """Fold one report; returns {"item", "others", "own", "leases", "added", "action"}, `others` being the agent's older items. Raises on a store or git failure (`fold_safely` names it)."""
    text = str(final or "").strip() or str(body or "")
    got = extract(text, root, verify, agent_id)
    fold = S.load(worklist, sync=False)
    # New items for the lead's bullets, deduplicated by hash against every item ever recorded.
    known = {
        h
        for r in [*fold.items, *getattr(fold, "retired", ())]
        for group in re.findall(r"report-fold:([0-9a-f,]+)", r.get("text") or "")
        for h in group.split(",")
        if h
    }
    fresh = []
    for b in got["bullets"]:
        h = bullet_hash(b)
        if h in known:
            continue
        known.add(h)
        fresh.append((h, b))
    # ONE ITEM PER REPORT (PLAN-worklist-retirement.md WR5): a report's new bullets ride one item, each keeping its dedup hash in the mark, where one item per bullet filled the store with fragments nobody read (3,082 open rows on 2026-12-19).
    texts = report_item_texts(me8, agent_id, fresh) if fresh else []
    added = S.add_items(worklist, me8, texts, root=root) if texts else []
    ancestor_errors: list[Any] = []
    rids, own = find_items(fold, me8, agent_id, transcript, ancestor_errors)
    rid, others = (rids[0], rids[1:]) if rids else ("", [])
    note = _note(agent_id, got, added)
    action = "none"
    # In every branch the lease or release goes before the update, except a retirement's, because each of the three replaces `lastnote`, and the fold note is the one the guide's LATEST must show.
    if rid and own:
        lease = got["own"]
        held = (unlanded or unlanded_of)(root, [lease] if lease else [])
        waits = bool(held.get(lease))
        if waits:
            action = LH.land_worker(lease)
            S.lease_item(
                worklist,
                me8,
                rid,
                C.stamp_ahead(C.MAX_LEASE_MIN)[:16] + "Z",
                action,
                "report folded; %d unlanded commit(s) wait for `./run.sh worktree land %s`"
                % (held[lease], lease),
                worker_verified=False,
            )
            S.update_item(worklist, me8, rid, note)
        else:
            # Only a checked lease may be called empty: with no own lease named, nothing was read (review e6471069.1), so the row goes back to open.
            why = "the report named no lease of its own, so no unlanded commit was checked"
            action = _settle(worklist, me8, rid, note, bool(lease), why)
        # Every other item of the agent points at the one that carries the report. One lease move is enough: the `land:` placeholder stands on the newest item alone.
        pointer = "report fold: agent %s finished; its report is on #%s" % (
            str(agent_id)[:17],
            rid,
        )
        for other in others:
            _settle(
                worklist,
                me8,
                other,
                pointer,
                bool(lease) and not waits,
                "the agent finished and its report is on #%s" % rid,
            )
    elif rid:
        S.update_item(worklist, me8, rid, note)
    result = {
        "item": rid,
        "others": others,
        "own": own,
        "leases": got["leases"],
        "added": added,
        "action": action,
    }
    if ancestor_errors:
        result["ancestor_error"] = ancestor_errors[0]
    return result


def fold_safely(root, me8, agent_id, final, body, transcript, interim, worklist=None):
    """The SubagentStop entry: "" on success or when the stop is interim or an API-error death; else "<Type>: <message>", or the ancestor read's failure when the fold ran without the chain (`_ancestors`). Never raises."""
    try:
        import wl_report

        if interim or not agent_id or wl_report.looks_api_error(final):
            return ""
        wl = worklist if worklist is not None else C.worklist_for(C.project_start())
        result = fold_report(root, wl, me8, agent_id, final, body, transcript)
        if result.get("ancestor_error"):
            where = "item #%s" % result["item"] if result["item"] else "no item"
            return (
                "the ancestor chain could not be read (%s); the report folded onto %s without it"
                % (result["ancestor_error"], where)
            )[:300]
        return ""
    except Exception as exc:
        return ("%s: %s" % (type(exc).__name__, exc))[:300]

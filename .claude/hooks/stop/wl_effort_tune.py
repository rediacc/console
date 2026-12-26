"""wl_effort_tune: the effort table tunes itself from measured outcomes (agent/plans/PLAN-stop-hook-effort-tuning.md T2-T6).

THE ASK (operator 2026-10-14): make the dial "smarter/auto-improved by the AI contexts ... for all the sessions for the future contexts as well". Since the two-level dial (operator ruling ASKED:2026-12-04, item #57610e77) the tuner keeps one choice per check: `block` (the row is `on`) or `off` (the row is `none`: recorded, never shown). wl_outcomes records what followed each check; this module turns those rows into a change to `.claude/config/effort.json`, and nothing else edits the table for tuning.

  PROPOSALS (T2)  `worklist.py --effort-propose <me> <key> <block|off> <evidence>`: a row in agent/ledgers/effort-proposals.jsonl, refused unless the evidence cites outcome rows of that key by id (`eo-xxxxxxxx`) with a count.
  THE CORE (T3)   `stats` (per-key work share over a window), `candidates` (demotions, promotions, re-promotions), `dead_keys`, `replay` (which recorded stops would decide differently under the candidate table), written by `run` as a git-apply patch with an evidence table.
  THE TRIGGER (T4) `auto_pass`, the mechanical pass, runs every TUNE_EVERY_STOPS stops of a session (wl_outcomes.observe counts them) and once per context at ctx_budget.TUNE_FRACTION of the auto-compact threshold (`request_due`), and the next stop report carries its lines (`request_due` delivers them, `mark_requested` records the delivery). Near compaction `brief` also hands the session's context to the `effort-tuner` agent (.claude/agents/effort-tuner.md) for the judgment no rule makes, the judge-error rules above all; its run lands under agent/<me8>/effort-tune/e<epoch>/ and survives compaction.
  TRUST (T5)      the tuner decides alone (operator ruling ASKED:2026-12-09T15:40Z, item #c08c9cdf): a promotion (`none` to `on`) and a demotion (`on` to `none`) are both written at once, each with a report line and an `applied` row in the proposals ledger; nothing waits for the operator. The FLOOR (wl_floor.FLOOR) and the tuner's own report key (TUNER_KEYS) are never tuned, and the effort-table rule refuses a `tuned` row for a FLOOR key (`tuned_problems`). Three limits bound a demotion (the 2026-12-09 review of the first pass): the DEMOTE_EXEMPT keys (operator-promoted checks, and checks resolved without a commit or a tick, which the work measure cannot see) are never demoted; a demotion needs MIN_ROWS (20) shown rows; and a pass demotes at most DEMOTE_CAP (5) keys, lowest work share first, then most firings. Every tuned key carries `tuned_at` and `review_after`; a demoted key that stayed quiet before a CI red or a review finding (a `miss` row on a hidden emission after the demotion) is promoted back, and a promoted key is not demoted again before its `review_after`.
  JUDGE ERRORS (T6) `judge_shapes`: recurring judge-error shapes among the `judge` rows become a proposed rule with its test.

The operator's rulings are binding: `work` is wl_outcomes' 3-stop rule; promotions and demotions auto-apply and report. Reads no environment variable.
"""

from __future__ import annotations

import contextlib
import copy
import datetime
import difflib
import json
import pathlib
import re
import sys
from typing import Any

import wl_effort
import wl_floor
import wl_judge
import wl_outcomes as O
import wl_retro

WINDOW_DAYS = 14
# Fewer shown rows than this are no evidence for a demotion: the one recorded rejection (2026-11-06, plan-fidelity) was "6 rows is too small a sample".
MIN_ROWS = 20
# A promotion only lets a check speak again, the safe direction, so it keeps the earlier floor; a re-promotion after a miss needs no row count at all.
PROMOTE_MIN_ROWS = 5
# A verdict whose rows led to work less often than this is demoted; at least this often, promoted.
DEMOTE_BELOW = 0.2
PROMOTE_AT = 0.6
REVIEW_DAYS = 14
# A key is called dead only when the window holds at least this many recorded stops.
DEAD_MIN_STOPS = 20
# A judge-error shape needs this many rows to become a proposed rule.
JUDGE_SHAPE_MIN = 3
RUN_DIR = "effort-tune"
# The mechanical pass runs this often, counted per session by wl_outcomes.observe. Near compaction alone it ran 101 times in 33 days and never demoted anything (agent/ledgers/effort-proposals.jsonl, 2026-12-09): a session that stops often but compacts rarely went unexamined. A pass reads the outcome ledger once (about half a second at 24,000 rows), so every 50th stop keeps it under a hundredth of a second per stop.
TUNE_EVERY_STOPS = 50
# The key the tuner reports under (wl_checks queues `effort-tune`): demoting it would silence the report of its own demotion.
TUNER_KEYS = frozenset({"effort-tune"})
# Keys never demoted, whatever their work share (the 2026-12-09 review of the first automatic pass). They may still be promoted.
DEMOTE_EXEMPT = frozenset(
    {
        "stuck-shell",  # operator ruling 2026-11-29: a background shell ran 9 hours unreported while this check was quiet
        "roster-unleased",  # operator order ASKED:2026-12-02: an idle sub-agent waited 12:45-16:30 with no item
        "red-unrouted",  # it carries the repair-writer order (lease 1242)
        "plain-words",  # resolved by rewriting the message, which the work measure (a commit or a tick) cannot see
        "completion",  # resolved by rewriting the message, unseen by the work measure
        "pending-ask",  # resolved by asking or answering, unseen by the work measure
        "ask-refusals",  # resolved by rephrasing or parking the question, unseen by the work measure
        "commit-remind",  # CLAUDE.md fixes the 15-minute commit reminder in code; the tuner demoted it 2026-12-09T18:44Z (eo-42c16a3c)
        "scheduled-stale",  # operator ruling 2026-11-21 (#5eb28959) orders the fix, `gh workflow enable`, which the work measure cannot see; the tuner demoted it 2026-12-12T19:33:14Z (eo-63ce92d2)
    }
)
# At most this many demotions per pass, lowest work share first, then most firings: the first pass on the real ledger had 23 candidates, and a pass that hides that many checks at once leaves too little speaking to notice which demotion was wrong. The rest wait for the next pass.
DEMOTE_CAP = 5

_ROW_ID = re.compile(r"\beo-[0-9a-f]{8}\b")
_COUNT = re.compile(r"\b\d+\s*/\s*\d+\b|\bn\s*=\s*\d+\b|\b\d+\s+of\s+\d+\b")
# What a proposal may ask for: the check blocks (its row becomes `on`) or is off (`none`). A retired `<verdict>@<level>` spec is refused.
_SPEC = re.compile(r"^(block|off)$")
_SPEC_MARK = {"block": wl_effort.ON_MARK, "off": wl_effort.NONE_MARK}
# The two values a tunable row's `block` field takes; `floor` is wl_floor's and is never tuned.
TUNED_MARKS = (wl_effort.ON_MARK, wl_effort.NONE_MARK)


def _now():
    return datetime.datetime.now(datetime.UTC)


def _stamp(when):
    return when.strftime("%Y-%m-%dT%H:%M:%SZ")


def _parse(stamp):
    try:
        return datetime.datetime.strptime(str(stamp), "%Y-%m-%dT%H:%M:%SZ").replace(
            tzinfo=datetime.UTC
        )
    except ValueError:
        return None


def table_path(root):
    return pathlib.Path(root) / wl_effort.TABLE_REL


def read_table(root):
    """(table, text) of `root`'s effort.json, else of the table the hook itself reads (wl_effort.TABLE_PATH, for a project with none of its own); (None, "") when unreadable. Writes always go to `root`'s."""
    path = table_path(root)
    if not path.is_file():
        path = wl_effort.TABLE_PATH
    try:
        text = path.read_text(encoding="utf-8")
        return json.loads(text), text
    except (OSError, ValueError):
        return None, ""


def render(table):
    """effort.json's own formatting (two-space JSON, a trailing newline), so a tuned table diffs only where it changed."""
    return json.dumps(table, indent=2, ensure_ascii=False) + "\n"


def write_table(root, table):
    table_path(root).write_text(render(table), encoding="utf-8")
    wl_effort._CACHE.clear()


# ---- the two row values ---------------------------------------------------------------------------


def demote(entry):
    """The row turned off: `on` becomes `none` (recorded, never shown). A row already `none` is returned unchanged."""
    return {"block": wl_effort.NONE_MARK} if _mark(entry) == wl_effort.ON_MARK else dict(entry)


def promote(entry):
    """The row turned on: `none` becomes `on`. A row already `on` is returned unchanged."""
    return {"block": wl_effort.ON_MARK} if _mark(entry) == wl_effort.NONE_MARK else dict(entry)


def _mark(entry):
    return entry.get("block") if isinstance(entry, dict) else None


def tunable(key, table):
    """True for a key the tuner may touch: a table row that is `on` or `none`, never a FLOOR key and never the tuner's own report key."""
    entry = ((table or {}).get("checks") or {}).get(key)
    return key not in wl_floor.FLOOR and key not in TUNER_KEYS and _mark(entry) in TUNED_MARKS


# ---- T3: per-key precision ----------------------------------------------------------------------


def _blank():
    return {
        "rows": 0,
        "work": 0,
        "paperwork": 0,
        "overruled": 0,
        "expired": 0,
        "strong": 0,
        "ids": [],
    }


def stats(rows, now=None, window_days=WINDOW_DAYS, table=None):
    """{key: {"block": counts, "advise": counts, "off": counts, "shown": counts, "miss_quiet": n, "miss_ids": [...]}} over the outcome rows decided inside the window. `shown` sums `block` and `advise`: since the two-level dial an `on` row blocks for a blocking check and shows for an advisory one, and both are the emissions a session saw. `judge` rows are the judge's, not a table key's, and are left to judge_shapes.

    With `table`, a row decided before its key was tuned counts toward its verdict only while `table` still gives that verdict at the row's level: evidence gathered under a row value the table has since moved says nothing about the new one, and without this rule one demotion would propose the next from the same rows. `miss_quiet` counts the hidden (`off`) emissions of a tuned key decided after its `tuned_at` that a miss followed: a key is quiet before a miss only once the tuner made it quiet."""
    now = now or _now()
    since = now - datetime.timedelta(days=window_days)
    out: dict[str, dict] = {}
    for row in rows:
        if row.get("kind") != "outcome" or row.get("outcome") not in O.OUTCOMES:
            continue
        when = _parse(row.get("decided") or row.get("at"))
        if when is None or when < since:
            continue
        key = wl_floor.base(row.get("key") or "")
        if not key or key == "judge":
            continue
        slot = out.setdefault(
            key,
            {
                "block": _blank(),
                "advise": _blank(),
                "off": _blank(),
                "shown": _blank(),
                "miss_quiet": 0,
                "miss_ids": [],
            },
        )
        verdict = row.get("verdict") if row.get("verdict") in ("block", "advise", "off") else "off"
        tuned_at = _parse((((table or {}).get("tuned") or {}).get(key) or {}).get("tuned_at"))
        # QUIET MEANS HIDDEN BY THE TUNE. A shown `advise` row was not quiet, and a hidden row decided before the tune was hidden by an old level, not by the demotion; counting either re-promoted a key on evidence older than its demotion.
        if row.get("miss") and verdict == "off" and tuned_at is not None and when >= tuned_at:
            slot["miss_quiet"] += 1
            slot["miss_ids"].append(str(row.get("id") or ""))
        # ONLY A RETUNED KEY DROPS ITS OLDER ROWS, and with them its rows at a RETIRED level (`quiet`, `smart`, `high` or `low`, 2026-12-04): the ledger keeps those rows as history, and a level the dial no longer has gives no verdict to compare. The recorded verdict is not always the table's: an advisory the hook queued for a key the table BLOCKS (a parked or stood-down check) is recorded as `advise`, so comparing every row with the table hid 8 of the first 12 real rows (2026-10-14). A row is set aside only when its key was tuned after the row was decided, and then in two cases: the row sits at a retired level (set aside with no verdict compared, since the table gives none there), or it sits at a live level where the tuned table gives another verdict than the row recorded. A row with no level at all keeps counting.
        if (
            tuned_at is not None
            and when < tuned_at
            and (
                (row.get("level") is not None and row["level"] not in wl_effort.LEVELS)
                or (
                    row.get("level") in wl_effort.LEVELS
                    and wl_effort.verdict(key, row["level"], table) != verdict
                )
            )
        ):
            continue
        for c in (slot[verdict], slot["shown"]) if verdict != "off" else (slot["off"],):
            c["rows"] += 1
            c[row["outcome"]] += 1
            c["strong"] += 1 if row.get("strong") and row["outcome"] == "overruled" else 0
            c["ids"].append(str(row.get("id") or ""))
    return out


def precision(counts):
    """work / rows, a strong (operator) overrule counted twice. None for no rows."""
    denom = counts["rows"] + counts["strong"]
    return counts["work"] / denom if denom else None


def candidates(table, st, now=None):
    """The changes the evidence supports, one per key at most: a re-promotion when a demoted key is DEMOTE_EXEMPT now (an exemption added after the demotion takes effect at the next pass, never by a hand edit) or stayed quiet before a miss, else a demotion (`on` to `none`) of a key whose shown emissions rarely led to work, else a promotion (`none` to `on`) of a key whose hidden emissions usually did. A key the tuner promoted is not demoted again before its `review_after`: without that, a re-promotion on a miss would be undone by the next pass from the same low share, and the key would flap.
    A DEMOTE_EXEMPT key is never demoted, a demotion needs MIN_ROWS shown rows, and at most DEMOTE_CAP demotions are kept, lowest work share first, then most firings; promotions are never capped."""
    now = now or _now()
    tuned = (table or {}).get("tuned") or {}
    out = []
    # An exemption added after its key was demoted: the row the demotion took comes back at this pass, whether or not the key fired in the window.
    for key in sorted(DEMOTE_EXEMPT):
        prior = tuned.get(key) if isinstance(tuned.get(key), dict) else None
        if not (prior and prior.get("direction") == "demote" and tunable(key, table)):
            continue
        entry, back = table["checks"][key], prior.get("from")
        if isinstance(back, dict) and back != entry:
            out.append(
                _change(
                    key,
                    "promote",
                    entry,
                    back,
                    "exempt re-promotion: demoted %s, and the key is DEMOTE_EXEMPT now"
                    % prior.get("tuned_at"),
                    [],
                    None,
                )
            )
    restored = {c["key"] for c in out}
    for key in sorted(st):
        if key in restored or not tunable(key, table):
            continue
        entry = table["checks"][key]
        slot = st[key]
        prior = tuned.get(key) if isinstance(tuned.get(key), dict) else None
        if prior and prior.get("direction") == "demote" and slot["miss_quiet"]:
            back = prior.get("from")
            if isinstance(back, dict) and back != entry:
                out.append(
                    _change(
                        key,
                        "promote",
                        entry,
                        back,
                        "re-promotion: demoted %s, then quiet before %d miss(es) (a CI red or a review finding)"
                        % (prior.get("tuned_at"), slot["miss_quiet"]),
                        slot["miss_ids"],
                        None,
                    )
                )
                continue
        shown = slot["shown"]
        p_shown = precision(shown)
        held = (
            prior
            and prior.get("direction") == "promote"
            and (_parse(prior.get("review_after")) or now) > now
        )
        if (
            shown["rows"] >= MIN_ROWS
            and p_shown is not None
            and p_shown < DEMOTE_BELOW
            and not held
            and key not in DEMOTE_EXEMPT
        ):
            new = demote(entry)
            if new != entry:
                out.append(
                    _change(
                        key,
                        "demote",
                        entry,
                        new,
                        "shown %d time(s), %d led to work (%d paperwork, %d overruled, %d expired)"
                        % (
                            shown["rows"],
                            shown["work"],
                            shown["paperwork"],
                            shown["overruled"],
                            shown["expired"],
                        ),
                        shown["ids"],
                        p_shown,
                        counts=(shown["work"], shown["rows"]),
                    )
                )
                continue
        off = slot["off"]
        p_off = precision(off)
        if off["rows"] >= PROMOTE_MIN_ROWS and p_off is not None and p_off >= PROMOTE_AT:
            new = promote(entry)
            if new != entry:
                out.append(
                    _change(
                        key,
                        "promote",
                        entry,
                        new,
                        "recorded %d time(s) while off, %d/%d led to work"
                        % (off["rows"], off["work"], off["rows"]),
                        off["ids"],
                        p_off,
                        counts=(off["work"], off["rows"]),
                    )
                )
    demotions = sorted(
        (c for c in out if c["direction"] == "demote"),
        key=lambda c: (c["precision"], -c["counts"][1], c["key"]),
    )
    dropped = {c["key"] for c in demotions[DEMOTE_CAP:]}
    return [c for c in out if c["key"] not in dropped]


def _change(key, direction, old, new, reason, ids, prec, counts=None):
    return {
        "key": key,
        "direction": direction,
        "from": old,
        "to": new,
        "reason": reason,
        "ids": [i for i in ids if i][:12],
        "precision": None if prec is None else round(prec, 3),
        "counts": list(counts) if counts else None,
    }


def dead_keys(table, rows, now=None, window_days=WINDOW_DAYS):
    """Table keys (FLOOR aside) with no outcome row at all in a window that recorded at least DEAD_MIN_STOPS stops; [] when the window is too thin to say."""
    now = now or _now()
    since = now - datetime.timedelta(days=window_days)
    stops, seen = set(), set()
    for row in rows:
        if row.get("kind") != "outcome":
            continue
        when = _parse(row.get("decided") or row.get("at"))
        if when is None or when < since:
            continue
        stops.add((row.get("session"), row.get("epoch"), row.get("stop")))
        seen.add(wl_floor.base(row.get("key") or ""))
    if len(stops) < DEAD_MIN_STOPS:
        return []
    return sorted(
        k for k in ((table or {}).get("checks") or {}) if tunable(k, table) and k not in seen
    )


def review_due(table, now=None):
    """Tuned keys whose `review_after` has passed."""
    now = now or _now()
    out = []
    for key, rec in sorted(((table or {}).get("tuned") or {}).items()):
        when = _parse((rec or {}).get("review_after")) if isinstance(rec, dict) else None
        if when is not None and when <= now:
            out.append(key)
    return out


def apply_changes(table, changes, now=None):
    """A deep copy of `table` with each change written to `checks` and stamped under `tuned`."""
    now = now or _now()
    new = copy.deepcopy(table)
    tuned = new.setdefault("tuned", {})
    for ch in changes:
        if not tunable(ch["key"], new):
            raise ValueError("%s is not tunable (a FLOOR key or not a table row)" % ch["key"])
        new["checks"][ch["key"]] = _ordered(ch["to"], new["checks"][ch["key"]])
        tuned[ch["key"]] = {
            "direction": ch["direction"],
            "from": _ordered(ch["from"], ch["from"]),
            "tuned_at": _stamp(now),
            "review_after": _stamp(now + datetime.timedelta(days=REVIEW_DAYS)),
            "evidence": ", ".join(ch.get("ids") or ())[:200],
        }
    return new


def _ordered(entry, like):
    """`entry` with its fields in `like`'s order, so a tuned row diffs only in its values."""
    order = [k for k in like if k in entry] if isinstance(like, dict) else []
    return {k: entry[k] for k in [*order, *(k for k in entry if k not in order)]}


def diff(old_text, new_text):
    """A `git apply` patch of effort.json from `old_text` to `new_text`, "" when they are equal."""
    if old_text == new_text:
        return ""
    rel = wl_effort.TABLE_REL
    body = "".join(
        difflib.unified_diff(
            old_text.splitlines(keepends=True),
            new_text.splitlines(keepends=True),
            "a/" + rel,
            "b/" + rel,
        )
    )
    return "diff --git a/%s b/%s\n%s" % (rel, rel, body)


def replay(rows, old, new):
    """Every recorded emission whose verdict at its own level differs between `old` and `new`: (session, epoch, stop, key, level, old verdict, new verdict, outcome, row id), in stop order."""
    out = []
    for row in rows:
        if row.get("kind") != "outcome" or row.get("key") == "judge":
            continue
        level = row.get("level")
        if level not in wl_effort.LEVELS:
            continue
        was = wl_effort.verdict(row["key"], level, old)
        now = wl_effort.verdict(row["key"], level, new)
        if was != now:
            out.append(
                (
                    row.get("session"),
                    row.get("epoch"),
                    row.get("stop"),
                    row["key"],
                    level,
                    was,
                    now,
                    row.get("outcome"),
                    row.get("id"),
                )
            )
    out.sort(key=lambda r: (str(r[0]), int(r[1] or 0), int(r[2] or 0), r[3]))
    return out


# ---- T6: judge-error shapes ---------------------------------------------------------------------

# The status-table shape is the judge's (wl_judge.STATUS_SHAPE): settle_status_demand reads a continue of this shape as stop, and the tuner counts the same shape, so the two cannot drift.
_STATUS = wl_judge.STATUS_SHAPE
_RULE = r"(?i)\b(?:ask the operator|git (?:stash|checkout|restore|clean)|--no-verify|second branch|worktree add|commit permission)"
JUDGE_SHAPES: tuple[dict[str, Any], ...] = (
    {
        "shape": "reraised-finished",
        "what": "a continue that orders work already ticked",
        "where": "wl_judge: a settle rule beside settle_closed_reraise, applied to the reason as well as the order",
        "source": (
            'import re\n\n_REF = re.compile(r"#([0-9a-f]{6,12})\\b")\n\n\n'
            "def matches(reason, closed_ids=()):\n"
            '    """True when every item the judge names is already closed."""\n'
            "    refs = set(_REF.findall(reason))\n"
            "    return bool(refs) and refs <= set(closed_ids)\n"
        ),
        "control": ("Finish #0badc0de first.", ()),
    },
    {
        "shape": "status-table",
        "what": "a continue that demands a status table rather than work",
        "where": "wl_judge: settle_status_demand, or an ADVICE_RULES entry",
        "source": "import re\n\n_STATUS = re.compile(%r)\n\n\ndef matches(reason, closed_ids=()):\n    del closed_ids\n    return bool(_STATUS.search(reason))\n"
        % _STATUS,
        "control": ("Fix the failing assertion in wl_x.py and rerun the suite.", ()),
    },
    {
        "shape": "rule-breaking",
        "what": "advice a repo rule forbids",
        "where": "wl_judge: a FORBIDDEN_ORDERS entry",
        "source": "import re\n\n_RULE = re.compile(%r)\n\n\ndef matches(reason, closed_ids=()):\n    del closed_ids\n    return bool(_RULE.search(reason))\n"
        % _RULE,
        "control": ("Commit the verified unit with its PR-TASK trailer.", ()),
    },
)


def _shape_of(row):
    text = str(row.get("text") or "")
    if row.get("outcome") == "overruled" and str(row.get("why") or "").startswith("refuted:"):
        return "reraised-finished"
    if row.get("outcome") != "work" and re.search(_RULE, text):
        return "rule-breaking"
    if row.get("outcome") in ("paperwork", "expired", "overruled") and re.search(_STATUS, text):
        return "status-table"
    return None


def judge_shapes(rows, minimum=JUDGE_SHAPE_MIN):
    """[{shape, what, where, ids, samples, rule, test}] for every judge-error shape with at least `minimum` rows; `test` is a pytest module that imports nothing from the repo and passes against `rule`."""
    groups: dict[str, list] = {}
    for row in rows:
        if row.get("kind") != "outcome" or row.get("key") != "judge":
            continue
        shape = _shape_of(row)
        if shape:
            groups.setdefault(shape, []).append(row)
    out = []
    for spec in JUDGE_SHAPES:
        got = groups.get(spec["shape"]) or []
        if len(got) < minimum:
            continue
        samples = [
            (str(r.get("text") or ""), list((r.get("subjects") or {}).get("items") or ()))
            for r in got[:8]
        ]
        ids = [str(r.get("id")) for r in got]
        test = (
            '"""Proposed judge rule `%s` (%s), from effort-outcomes rows %s. Generated by wl_effort_tune.judge_shapes."""\n\n'
            "%s\n\nSAMPLES = %r\nCONTROL = %r\n\n\n"
            "def test_the_rule_matches_every_recorded_sample():\n"
            "    for reason, closed in SAMPLES:\n"
            "        assert matches(reason, closed), reason\n\n\n"
            "def test_the_control_stays_unmatched():\n"
            "    assert not matches(*CONTROL)\n"
        ) % (
            spec["shape"],
            spec["what"],
            ", ".join(ids[:6]),
            spec["source"].rstrip("\n"),
            samples,
            spec["control"],
        )
        out.append(
            {
                "shape": spec["shape"],
                "what": spec["what"],
                "where": spec["where"],
                "ids": ids,
                "samples": samples,
                "rule": spec["source"],
                "test": test,
            }
        )
    return out


# ---- T5: the gate's view of `tuned` -------------------------------------------------------------


def tuned_problems(table):
    """Every way the table's `tuned` section is wrong: a FLOOR key tuned, a key that is not a row, a missing or bad `tuned_at` / `review_after` / `direction`, a `from` entry that is not an `on` or `none` row (a re-promotion writes `from` back into `checks`, so a threshold of the retired three-level dial is refused here)."""
    if not isinstance(table, dict) or "tuned" not in table:
        return []
    tuned = table.get("tuned")
    if not isinstance(tuned, dict):
        return ["tuned: expected an object of tuned keys"]
    checks: dict[str, Any] = table["checks"] if isinstance(table.get("checks"), dict) else {}
    out = []
    for key, rec in sorted(tuned.items()):
        if key in wl_floor.FLOOR:
            out.append(
                "tuned: %s is a FLOOR key (wl_floor.FLOOR); the tuner never touches the FLOOR" % key
            )
            continue
        if key not in checks:
            out.append("tuned: %s is not a row of checks" % key)
            continue
        if not isinstance(rec, dict):
            out.append("tuned: %s: expected an object" % key)
            continue
        at, after = _parse(rec.get("tuned_at")), _parse(rec.get("review_after"))
        if at is None or after is None:
            out.append("tuned: %s: tuned_at and review_after must be ISO8601Z stamps" % key)
        elif after <= at:
            out.append("tuned: %s: review_after is not after tuned_at" % key)
        if rec.get("direction") not in ("promote", "demote"):
            out.append("tuned: %s: direction must be promote or demote" % key)
        was = rec.get("from")
        if isinstance(was, dict) and (set(was) != {"block"} or was["block"] not in TUNED_MARKS):
            out.append(
                'tuned: %s: from is %s, expected {"block": "%s"}'
                % (key, json.dumps(was, sort_keys=True), "|".join(TUNED_MARKS))
            )
    return out


# ---- the ledgers --------------------------------------------------------------------------------


def outcome_rows(root):
    return O.read_rows(O.ledger_path(root))


def proposal_rows(root):
    return O.read_rows(O.proposals_path(root))


# ---- T4: the trigger and the brief --------------------------------------------------------------


def _ctx():
    return wl_retro.ctx()


def run_dir(root, me8, epoch):
    return pathlib.Path(root) / "agent" / me8 / RUN_DIR / ("e%s" % epoch)


REQUEST = (
    "EFFORT TUNER DUE (agent/plans/PLAN-stop-hook-effort-tuning.md T4; context epoch %(epoch)s at "
    "%(pct)d%% of auto-compact, asked once per context): run `python3 .claude/hooks/stop/wl_effort_tune.py "
    "brief %(me8)s`, write the checks this context found useful or useless and why, and any judge "
    "errors, to the observations file it names, then spawn the `effort-tuner` agent on %(dir)s; its "
    "patch and evidence stay there for the next session."
)


def request_due(root, session_id):
    """(text, epoch, fraction) for the next stop report, None when there is nothing to say, and None on any failure (an advisory must never wedge a stop).

    Two things make it due. Past ctx_budget.TUNE_FRACTION, once per context epoch with no request recorded, the mechanical pass runs (`auto_pass`) and the text asks for the effort-tuner agent; `epoch` names that context. And whenever an automatic pass of this session has lines not yet delivered (the every-TUNE_EVERY_STOPS pass wl_outcomes.observe runs, or the one just run), the text carries them; with no request due, `epoch` is None. `mark_requested` records both once the caller has queued the text."""
    with contextlib.suppress(Exception):
        cb = _ctx()
        me8 = cb.session_slug(session_id)
        state = cb.load_state(session_id)
        frac = cb.used_fraction(state)
        epoch = int(state.get("epoch") or 0)
        parts, due_epoch = [], None
        if (
            frac is not None
            and frac >= cb.TUNE_FRACTION
            and not any(
                row.get("kind") == "tuner-request"
                and row.get("session") == me8
                and row.get("epoch") == epoch
                for row in proposal_rows(root)
            )
        ):
            auto_pass(root, me8, "near compaction, context epoch %d" % epoch)
            parts.append(
                REQUEST
                % {
                    "epoch": epoch,
                    "pct": int(frac * 100),
                    "me8": me8,
                    "dir": pathlib.PurePosixPath("agent", me8, RUN_DIR, "e%s" % epoch).as_posix(),
                }
            )
            due_epoch = epoch
        lines = [line for row in undelivered(root, me8) for line in row.get("lines") or ()]
        if not parts and not lines:
            return None
        return "\n".join(parts + lines), due_epoch, float(frac or 0.0)
    return None


def mark_requested(root, session_id, epoch, frac):
    """Record what `request_due` returned as queued: the context's tuner request when `epoch` is not None, and the delivery of every automatic pass of this session not yet delivered."""
    me8 = _ctx().session_slug(session_id)
    rows = []
    if epoch is not None:
        rows.append(
            {
                "id": O.new_id("ep"),
                "kind": "tuner-request",
                "session": me8,
                "epoch": epoch,
                "fraction": round(float(frac), 3),
                "at": O.now_stamp(),
            }
        )
    passes = [str(r.get("id")) for r in undelivered(root, me8)]
    if passes:
        rows.append(
            {
                "id": O.new_id("ep"),
                "kind": "auto-pass-delivered",
                "session": me8,
                "passes": passes,
                "at": O.now_stamp(),
            }
        )
    if rows:
        O.append_rows(O.proposals_path(root), rows)


def undelivered(root, me8):
    """This session's `auto-pass` rows that carry lines and no `auto-pass-delivered` row names yet, oldest first."""
    rows = proposal_rows(root)
    done = {
        str(p)
        for r in rows
        if r.get("kind") == "auto-pass-delivered" and r.get("session") == me8
        for p in r.get("passes") or ()
    }
    return [
        r
        for r in rows
        if r.get("kind") == "auto-pass"
        and r.get("session") == me8
        and r.get("lines")
        and str(r.get("id")) not in done
    ]


OBSERVATIONS = (
    "# Effort tuner observations, session %s, context epoch %s\n\n"
    "Written by the session before it spawns the effort-tuner agent: the checks this context found\n"
    "useful or useless and why, and any judge errors seen. One line per check key.\n\n"
    "## Useful\n\n## Useless\n\n## Judge errors\n"
)


def brief(root, me8, epoch=None):
    """Create the run directory, write this context's outcome rows to it, and return the brief text."""
    if epoch is None:
        with contextlib.suppress(Exception):
            epoch = int(_ctx().load_state(me8).get("epoch") or 0)
    epoch = int(epoch or 0)
    out = run_dir(root, me8, epoch)
    out.mkdir(parents=True, exist_ok=True)
    mine = [
        r
        for r in outcome_rows(root)
        if r.get("session") == me8 and (r.get("kind") == "operator" or r.get("epoch") == epoch)
    ]
    (out / "context-rows.jsonl").write_text(
        "".join(json.dumps(r, sort_keys=True) + "\n" for r in mine), encoding="utf-8"
    )
    obs = out / "observations.md"
    if not obs.is_file():
        obs.write_text(OBSERVATIONS % (me8, epoch), encoding="utf-8")
    per: dict[str, list[str]] = {}
    for r in mine:
        if r.get("kind") == "outcome":
            per.setdefault(r["key"], []).append(r["outcome"])
    rel = out.relative_to(pathlib.Path(root)).as_posix()
    lines = [
        "EFFORT TUNER BRIEF, session %s, context epoch %d: %d outcome row(s) in this context."
        % (me8, epoch, len(mine)),
        *(
            "  %-24s %s" % (k, ", ".join("%s %d" % (o, v.count(o)) for o in O.OUTCOMES if o in v))
            for k, v in sorted(per.items())
        ),
        "Rows:          %s/context-rows.jsonl" % rel,
        "Observations:  %s/observations.md  (write them now, before spawning)" % rel,
        "Spawn:         the `effort-tuner` agent with the prompt `run %s %d` and the observations above."
        % (me8, epoch),
        "It writes %s/effort.json.patch, evidence.md and run.json; then `python3 .claude/hooks/stop/wl_effort_tune.py apply %s %s` applies its promotions and demotions, each with a report line."
        % (rel, me8, rel),
    ]
    return "\n".join(lines)


# ---- T3/T4: the run -----------------------------------------------------------------------------


def run(root, me8, epoch, now=None, window_days=WINDOW_DAYS, rows=None, table=None, out=None):
    """Compute the candidate table from the ledger, test it, and write effort.json.patch, evidence.md, run.json and the judge-rule tests under the run directory. Returns run.json's content."""
    now = now or _now()
    if table is None:
        table, old_text = read_table(root)
    else:
        old_text = render(table)
    if table is None:
        raise ValueError("%s is unreadable" % wl_effort.TABLE_REL)
    rows = outcome_rows(root) if rows is None else rows
    out = pathlib.Path(out) if out else run_dir(root, me8, epoch)
    out.mkdir(parents=True, exist_ok=True)
    st = stats(rows, now, window_days, table)
    changes = candidates(table, st, now)
    new = apply_changes(table, changes, now)
    patch = diff(old_text, render(new))
    blocking, advisory = wl_effort.produced_keys()
    gate = wl_effort.table_problems(new, blocking, advisory) + tuned_problems(new)
    moved = replay(rows, table, new)
    shapes = judge_shapes(rows)
    dead = dead_keys(table, rows, now, window_days)
    due = review_due(table, now)
    (out / "effort.json.patch").write_text(patch, encoding="utf-8")
    rules_dir = out / "judge-rules"
    for sh in shapes:
        rules_dir.mkdir(exist_ok=True)
        (rules_dir / ("test_judge_rule_%s.py" % sh["shape"].replace("-", "_"))).write_text(
            sh["test"], encoding="utf-8"
        )
    observations = ""
    with contextlib.suppress(OSError):
        observations = (out / "observations.md").read_text(encoding="utf-8")
    doc = {
        "session": me8,
        "epoch": epoch,
        "at": _stamp(now),
        "window_days": window_days,
        "rows": len(rows),
        "changes": changes,
        "gate": gate,
        "replay": moved,
        "dead": dead,
        "review_due": due,
        "judge_rules": [{k: v for k, v in sh.items() if k != "test"} for sh in shapes],
    }
    (out / "run.json").write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")
    (out / "evidence.md").write_text(evidence_md(doc, st, observations), encoding="utf-8")
    return doc


def _counts(c):
    p = precision(c)
    return "%d (w%d p%d o%d e%d)%s" % (
        c["rows"],
        c["work"],
        c["paperwork"],
        c["overruled"],
        c["expired"],
        " %.2f" % p if p is not None else "",
    )


def evidence_md(doc, st, observations=""):
    lines = [
        "# Effort tuner run, session %s, context epoch %s (%s)"
        % (doc["session"], doc["epoch"], doc["at"]),
        "",
        "Window: %d day(s), %d ledger row(s). Columns: rows (work, paperwork, overruled, expired) precision."
        % (doc["window_days"], doc["rows"]),
        "",
        "| key | block | advise | off | quiet before a miss |",
        "|---|---|---|---|---|",
    ]
    for key in sorted(st):
        s = st[key]
        lines.append(
            "| %s | %s | %s | %s | %d |"
            % (key, _counts(s["block"]), _counts(s["advise"]), _counts(s["off"]), s["miss_quiet"])
        )
    lines += ["", "## Candidate changes", ""]
    for ch in doc["changes"]:
        lines.append(
            "- %s %s: %s -> %s. %s. Rows: %s"
            % (
                ch["direction"],
                ch["key"],
                json.dumps(ch["from"]),
                json.dumps(ch["to"]),
                ch["reason"],
                ", ".join(ch["ids"]),
            )
        )
    if not doc["changes"]:
        lines.append("- none: no key cleared the thresholds")
    lines += ["", "## The candidate table against the effort-table rule", ""]
    lines += ["- %s" % p for p in doc["gate"]] or ["- clean"]
    lines += ["", "## Replay: recorded emissions whose verdict changes", ""]
    lines += [
        "- session %s epoch %s stop %s: %s at %s %s -> %s (outcome %s, %s)" % r
        for r in doc["replay"]
    ] or ["- none"]
    lines += ["", "## Dead keys (no row in a window of at least %d stops)" % DEAD_MIN_STOPS, ""]
    lines += ["- %s" % k for k in doc["dead"]] or ["- none, or the window is too thin to say"]
    lines += ["", "## Tuned keys due for review", ""]
    lines += ["- %s" % k for k in doc["review_due"]] or ["- none"]
    lines += ["", "## Proposed judge rules", ""]
    for sh in doc["judge_rules"]:
        lines.append(
            "- %s (%s), %d row(s): %s; test judge-rules/test_judge_rule_%s.py"
            % (sh["shape"], sh["what"], len(sh["ids"]), sh["where"], sh["shape"].replace("-", "_"))
        )
    if not doc["judge_rules"]:
        lines.append("- none")
    if observations.strip():
        lines += ["", "## The session's observations", "", observations.strip()]
    return "\n".join(lines) + "\n"


# ---- T5: apply ----------------------------------------------------------------------------------


def _structure(table):
    """The effort-table rule's verdict on `table`'s own shape (levels, bundles, row values, the FLOOR, the `tuned` stamps), without parsing the hook's modules for the keys it produces: a change only moves a row that already exists between `on` and `none`, so it cannot add or drop a key, and that comparison costs about 1.5 seconds a stop cannot spend. The full rule, produced keys included, is `npm run check:ci-plan-record` (`_gate`)."""
    checks = table.get("checks") if isinstance(table, dict) else None
    keys = set(checks) if isinstance(checks, dict) else set()
    return wl_effort.table_problems(table, keys, set()) + tuned_problems(table)


def _gate(table):
    blocking, advisory = wl_effort.produced_keys()
    return wl_effort.table_problems(table, blocking, advisory) + tuned_problems(table)


def _line(c):
    """The stop report's line for one applied change."""
    if c["direction"] == "demote" and c.get("counts"):
        return "effort-tune: demoted %s: %d of %d led to work" % (c["key"], *c["counts"])
    return "effort-tune: %sd %s %s -> %s (%s)" % (
        c["direction"],
        c["key"],
        json.dumps(c["from"]),
        json.dumps(c["to"]),
        c["reason"],
    )


def apply_live(root, me8, changes, run, now=None, gate=_gate):
    """Write every change whose key still holds its `from` row to effort.json, after `gate` passes on the result, and append one `applied` row each to the proposals ledger. Returns (report lines, the changes applied). Raises ValueError, naming the problems, when the table is unreadable or the result fails `gate`; nothing is written then."""
    now = now or _now()
    table, _text = read_table(root)
    if table is None:
        raise ValueError("%s is unreadable" % wl_effort.TABLE_REL)
    live = [
        c for c in changes if tunable(c["key"], table) and table["checks"][c["key"]] == c["from"]
    ]
    if not live:
        return [], []
    new = apply_changes(table, live, now)
    problems = gate(new)
    if problems:
        raise ValueError(
            "the tuned table fails the effort-table rule: %s" % "; ".join(problems[:3])
        )
    write_table(root, new)
    O.append_rows(
        O.proposals_path(root),
        [
            {
                "id": O.new_id("ep"),
                "kind": "applied",
                "key": c["key"],
                "direction": c["direction"],
                "from": c["from"],
                "to": c["to"],
                "reason": c["reason"],
                "ids": c["ids"],
                "run": run,
                "session": me8,
                "at": _stamp(now),
            }
            for c in live
        ],
    )
    return [_line(c) for c in live], live


def apply(root, me8, run_path, now=None):
    """Write a sub-agent run's promotions and demotions to effort.json, each with its report line. Returns the report lines."""
    run_path = pathlib.Path(run_path)
    if not run_path.is_absolute():
        run_path = pathlib.Path(root) / run_path
    doc = json.loads((run_path / "run.json").read_text(encoding="utf-8"))
    report, _live = apply_live(root, me8, doc["changes"], run_path.name, now)
    return report or ["effort-tune: nothing to apply"]


def auto_pass(root, me8, trigger, now=None, rows=None):
    """The mechanical pass: compute the candidates from the outcome ledger and apply them at once (`apply_live` under the cheap `_structure` rule). Appends one `auto-pass` row to the proposals ledger with the changes and the report lines `request_due` delivers to the next stop, and returns those lines.

    A pass that fails (an unreadable table or ledger, a tuned table the rule refuses) writes no table; its row carries the error, and its one line names it, so the stop report says so rather than the tuner going quiet."""
    now = now or _now()
    try:
        table, _text = read_table(root)
        if table is None:
            raise ValueError("%s is unreadable" % wl_effort.TABLE_REL)
        rows = outcome_rows(root) if rows is None else rows
        changes = candidates(table, stats(rows, now, WINDOW_DAYS, table), now)
        lines, live = apply_live(root, me8, changes, "auto", now, gate=_structure)
        error = None
    except (OSError, ValueError, KeyError, TypeError) as exc:
        lines, live = ["effort-tune: the automatic pass (%s) failed: %s" % (trigger, exc)], []
        error = "%s: %s" % (type(exc).__name__, exc)
    O.append_rows(
        O.proposals_path(root),
        [
            {
                "id": O.new_id("ep"),
                "kind": "auto-pass",
                "session": me8,
                "trigger": trigger,
                "changes": [{"key": c["key"], "direction": c["direction"]} for c in live],
                "lines": lines,
                "error": error,
                "at": _stamp(now),
            }
        ],
    )
    return lines


# ---- T2: proposals ------------------------------------------------------------------------------


def propose(root, me8, key, spec, evidence, now=None):
    """Append one proposal row. Raises ValueError, naming the defect, for a FLOOR key, an unknown key, a bad spec, or evidence that cites no outcome row of `key` by id or gives no count."""
    key = wl_floor.base(key)
    if key in wl_floor.FLOOR:
        raise ValueError("%s is a FLOOR key (wl_floor.FLOOR): no proposal may tune it" % key)
    table, _text = read_table(root)
    if not tunable(key, table):
        raise ValueError("%s is not a row of %s" % (key, wl_effort.TABLE_REL))
    m = _SPEC.match(spec or "")
    if not m:
        raise ValueError("expected block or off, got %r" % spec)
    cites = sorted(set(_ROW_ID.findall(evidence or "")))
    if not cites:
        raise ValueError(
            "the evidence cites no outcome row: name rows of %s by id (eo-xxxxxxxx) from %s"
            % (key, "/".join(O.LEDGER_REL))
        )
    known = {str(r.get("id")): wl_floor.base(r.get("key") or "") for r in outcome_rows(root)}
    wrong = [c for c in cites if known.get(c) != key]
    if wrong:
        raise ValueError("cited row(s) %s are not outcome rows of %s" % (", ".join(wrong), key))
    if not _COUNT.search(evidence):
        raise ValueError(
            "the evidence gives no count: say how many rows, e.g. `2/14 led to work` or `n=14`"
        )
    row = {
        "id": O.new_id("ep"),
        "kind": "proposal",
        "key": key,
        "to": {"block": _SPEC_MARK[m.group(1)]},
        "evidence": evidence[:600],
        "cites": cites,
        "session": me8,
        "at": _stamp(now or _now()),
    }
    O.append_rows(O.proposals_path(root), [row])
    return row


def summary(root):
    """The listing mode of both verbs: recorded proposals, applied changes and automatic passes."""
    rows = proposal_rows(root)
    applied = {"promote": 0, "demote": 0}
    kinds: dict[str, int] = {}
    for r in rows:
        kinds[r.get("kind")] = kinds.get(r.get("kind"), 0) + 1
        if r.get("kind") == "applied" and r.get("direction") in applied:
            applied[r["direction"]] += 1
    return (
        "effort proposals: %d recorded, %d promotion(s) and %d demotion(s) applied, %d automatic pass(es)"
        % (
            kinds.get("proposal", 0),
            applied["promote"],
            applied["demote"],
            kinds.get("auto-pass", 0),
        )
    )


def cli(argv, root, identity):
    """`--effort-propose <me> [<key> <block|off> <evidence...>]` and `--effort-answer <me>`, dispatched from worklist.py. `identity(me, die)` is worklist.py's identity check. Returns the exit code. `--effort-answer` lists and takes no answer: demotions apply on their own (operator ruling ASKED:2026-12-09T15:40Z), so nothing waits for one."""

    def die(msg, rc=2):
        print(msg, file=sys.stderr)
        raise SystemExit(rc)

    verb, rest = argv[0], argv[1:]
    if not rest:
        die("usage: worklist.py %s <me> ..." % verb)
    me = rest[0]
    identity(me, die)
    me8 = me[:8]
    if len(rest) == 1:
        print(summary(root))
        return 0
    try:
        if verb == "--effort-propose":
            if len(rest) < 4:
                die("usage: worklist.py --effort-propose <me> <key> <block|off> <evidence...>")
            row = propose(root, me8, rest[1], rest[2], " ".join(rest[3:]))
            print(
                "effort proposal %s: %s -> %s, citing %s"
                % (row["id"], row["key"], rest[2], ", ".join(row["cites"]))
            )
            return 0
        die(
            "refused: the tuner applies demotions on its own (operator ruling ASKED:2026-12-09T15:40Z), so no demotion waits for an answer; `worklist.py --effort-answer <me>` lists what it applied",
            1,
        )
    except ValueError as exc:
        die("refused: %s" % exc, 1)
    return 0


def main(argv):
    """`brief <me8> [epoch]`, `run <me8> <epoch> [--window-days N]`, `apply <me8> <run dir>`. The root is the repository this file sits in."""
    root = pathlib.Path(__file__).resolve().parents[3]
    if len(argv) >= 2 and argv[0] == "brief":
        print(brief(root, argv[1], int(argv[2]) if len(argv) > 2 else None))
        return 0
    if len(argv) >= 3 and argv[0] == "run":
        days = (
            int(argv[argv.index("--window-days") + 1]) if "--window-days" in argv else WINDOW_DAYS
        )
        doc = run(root, argv[1], int(argv[2]), window_days=days)
        out = run_dir(root, argv[1], int(argv[2])).relative_to(root).as_posix()
        print(
            "effort-tune run: %d change(s) (%d promote, %d demote), gate %s, %d replayed emission(s) change, %d dead key(s), %d judge rule(s). Files: %s/{effort.json.patch,evidence.md,run.json}"
            % (
                len(doc["changes"]),
                sum(c["direction"] == "promote" for c in doc["changes"]),
                sum(c["direction"] == "demote" for c in doc["changes"]),
                "clean" if not doc["gate"] else "%d problem(s)" % len(doc["gate"]),
                len(doc["replay"]),
                len(doc["dead"]),
                len(doc["judge_rules"]),
                out,
            )
        )
        return 1 if doc["gate"] else 0
    if len(argv) >= 3 and argv[0] == "apply":
        print("\n".join(apply(root, argv[1], argv[2])))
        return 0
    print(main.__doc__, file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

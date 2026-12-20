#!/usr/bin/env python3
"""Controls for `worklist.py --locale-ruling`, the one writer of scripts/data/locale-only-rulings.json (review d0f97b0d.1).

    python3 .claude/hooks/stop/test-wl_localeruling.py

Auto-discovered by TAILED in .claude/rediacc_hooks/tests/test_hooks_delegates.py (glob over test-*.py under .claude/hooks/stop/).

The verb is the only place the `ASKED:` minute of a new ruling entry is checked against an operator answer; the gate in CI checks only its shape. So the controls are paired: the same `add` with the minute answered in a transcript writes the entry, and with the minute unanswered, malformed, or naming a value the locale does not hold, writes nothing. The minute is judged by the real `wl_checks._asked_in_transcript` over a transcript written here, not by a stub, so a verb that stopped consulting it would fail the unanswered control.
"""

import atexit
import datetime
import hashlib
import json
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile

import wl_checks as CK
import wl_localeruling as LR

HERE = pathlib.Path(__file__).resolve().parent
_SCRATCH = pathlib.Path(tempfile.mkdtemp(prefix="locale-ruling-"))
atexit.register(shutil.rmtree, _SCRATCH, True)
# ONE PRIVATE TMPDIR for the worklist.py child below: test_hooks_delegates fails a standalone suite that leaves an entry in the shared one.
os.environ["TMPDIR"] = str(_SCRATCH)


class Tally:
    count = 0
    fails = 0


def check(label, ok, detail=""):
    Tally.count += 1
    if ok:
        print("ok    %s" % label)
    else:
        Tally.fails += 1
        print("FAIL  %s %s" % (label, detail), file=sys.stderr)


def digest(v):
    return hashlib.sha256(v.encode("utf-8")).hexdigest()[:16]


KEY = "pages.terms.title"
WAS, NOW = "6.4 Kurumsal", "6.4 Enterprise Planı"
ANSWER_AT = datetime.datetime(2026, 12, 17, 10, 0, 20, tzinfo=datetime.UTC)
ASKED = "ASKED:2026-12-17T10:00Z"
UNANSWERED = "ASKED:2026-12-17T14:00Z"

BASE_DOC = {
    "note": "fixture",
    "rulings": [
        {
            "id": "tr-plan-names",
            "decided": "2026-12-17",
            "decision": "Turkish plan names stay in English in the Terms.",
            "source": "fixture standing in for the operator answer",
            "locale": "tr",
            "values": {"other.key": {"was": digest("a"), "now": digest("b")}},
        }
    ],
}


def world(name):
    root = _SCRATCH / name
    (root / LR.TRANSLATIONS_REL).mkdir(parents=True)
    (root / "scripts/data").mkdir(parents=True)
    (root / LR.TRANSLATIONS_REL / "tr.json").write_text(
        json.dumps({"pages": {"terms": {"title": NOW}}, "other": {"key": "b"}}), encoding="utf-8"
    )
    (root / LR.TRANSLATIONS_REL / "de.json").write_text(
        json.dumps({"pages": {"terms": {"title": "x"}}}), encoding="utf-8"
    )
    (root / LR.RULINGS_REL).write_text(json.dumps(BASE_DOC, indent=2) + "\n", encoding="utf-8")
    return root


def transcript():
    """A lead transcript holding one AskUserQuestion and its answer at ANSWER_AT."""
    path = _SCRATCH / "lead.jsonl"
    rows = [
        {
            "type": "assistant",
            "timestamp": "2026-12-17T09:59:00Z",
            "message": {
                "content": [{"type": "tool_use", "id": "toolu_ask1", "name": "AskUserQuestion"}]
            },
        },
        {
            "type": "user",
            "timestamp": ANSWER_AT.isoformat(),
            "message": {
                "content": [{"type": "tool_result", "tool_use_id": "toolu_ask1", "content": "yes"}]
            },
        },
    ]
    path.write_text("".join(json.dumps(r) + "\n" for r in rows), encoding="utf-8")
    return str(path)


TRANSCRIPT = transcript()


def asked_ok(text):
    return CK._asked_in_transcript(text, TRANSCRIPT)


def doc(root):
    return json.loads((root / LR.RULINGS_REL).read_text(encoding="utf-8"))


def args(*extra, asked=ASKED, now=None):
    return ["add", "tr", KEY, digest(WAS), now or digest(NOW), asked, *extra]


# --- 1. the instrument: the real transcript check answers both ways on this fixture
check("the transcript check admits the answered minute", asked_ok(ASKED))
check("CONTROL: the transcript check refuses an unanswered minute", not asked_ok(UNANSWERED))

# --- 2. an answered minute writes the entry, with its asked field, into the locale's one ruling
root = world("answered")
rc, text = LR.verb(root, args(), asked_ok)
got = doc(root)["rulings"][0]["values"].get(KEY)
check("an answered add exits 0", rc == 0, text)
check(
    "the entry carries was, now and the asked minute",
    got == {"was": digest(WAS), "now": digest(NOW), "asked": ASKED},
    repr(got),
)
check(
    "the entry already in the ruling is kept",
    "other.key" in doc(root)["rulings"][0]["values"],
)

# --- 3. every refusal writes nothing


def refused(label, argv, ok=asked_ok, needle=""):
    root = world("refused-%d" % Tally.count)
    before = (root / LR.RULINGS_REL).read_bytes()
    rc, text = LR.verb(root, argv, ok)
    after = (root / LR.RULINGS_REL).read_bytes()
    check(
        "CONTROL: %s is refused and writes nothing" % label,
        rc == 2 and before == after and needle in text,
        "rc=%d text=%r" % (rc, text[:200]),
    )


refused("an unanswered minute", args(asked=UNANSWERED), needle="matches no AskUserQuestion")
refused("no transcript check at all", args(), ok=None, needle="matches no AskUserQuestion")
refused("a malformed minute", args(asked="ASKED:2026-12-17"), needle="is not ASKED")
refused("a now digest the locale does not hold", args(now=digest("other")), needle="not the value")
refused("a digest of the wrong length", ["add", "tr", KEY, "abc", digest(NOW), ASKED])
refused("the same was and now", ["add", "tr", KEY, digest(NOW), digest(NOW), ASKED])
refused("a key the locale has not", ["add", "tr", "no.such", digest(WAS), digest(NOW), ASKED])
refused("a locale with no file", ["add", "xx", KEY, digest(WAS), digest("x"), ASKED])
refused(
    "a new ruling with no decision",
    args("--ruling", "tr-new-ruling-2026-12-17"),
    needle="--decision and --source",
)
refused(
    "a ruling of another locale",
    ["add", "de", KEY, digest(WAS), digest("x"), ASKED, "--ruling", "tr-plan-names"],
    needle="rules tr, not de",
)
refused("an unknown option", args("--force", "yes"), needle="unknown argument")
refused("a missing sub-verb", [], needle="usage:")

# --- 4. a locale with no ruling needs a named new one, which gets the decision date from the minute
root = world("new-ruling")
(root / LR.TRANSLATIONS_REL / "de.json").write_text(
    json.dumps({"pages": {"terms": {"title": NOW}}}), encoding="utf-8"
)
rc, text = LR.verb(root, ["add", "de", KEY, digest(WAS), digest(NOW), ASKED], asked_ok)
check("CONTROL: a locale with no ruling and no --ruling is refused", rc == 2, text)
rc, text = LR.verb(
    root,
    [
        "add",
        "de",
        KEY,
        digest(WAS),
        digest(NOW),
        ASKED,
        "--ruling",
        "de-plan-names-2026-12-17",
        "--decision",
        "German plan names stay in English in the Terms.",
        "--source",
        "operator answer of 2026-12-17T10:00Z in the lead session",
    ],
    asked_ok,
)
new = [r for r in doc(root)["rulings"] if r["id"] == "de-plan-names-2026-12-17"]
check("a named new ruling with a decision and a source is written", rc == 0 and len(new) == 1, text)
check(
    "the new ruling is dated by the answer's minute and names its locale",
    bool(new) and new[0]["decided"] == "2026-12-17" and new[0]["locale"] == "de",
)

# --- 5. a re-rule of a key replaces the entry, and says so
root = world("replace")
LR.verb(root, args(), asked_ok)
rc, text = LR.verb(root, args(), asked_ok)
check("a second ruling of the same key replaces the first", rc == 0 and "replacing" in text, text)
check(
    "the key is ruled once",
    sum(KEY in r["values"] for r in doc(root)["rulings"]) == 1,
)

# --- 6. the CLI arm: dispatched by worklist.py, and a bare verb is a usage error, never the Stop path
bare = subprocess.run(
    [sys.executable, str(HERE / "worklist.py"), "--locale-ruling"],
    capture_output=True,
    text=True,
    stdin=subprocess.DEVNULL,
    timeout=120,
    check=False,
)
check(
    "a bare --locale-ruling exits 2 with its usage",
    bare.returncode == 2 and "--locale-ruling <me> add" in bare.stderr,
    "rc=%d err=%r" % (bare.returncode, bare.stderr[:200]),
)

print("%d control(s), %d failed" % (Tally.count, Tally.fails))
sys.exit(1 if Tally.fails else 0)

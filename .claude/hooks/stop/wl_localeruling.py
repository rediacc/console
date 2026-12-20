"""wl_localeruling: the one writer of scripts/data/locale-only-rulings.json (review d0f97b0d.1).

WHY. check:ci-i18n-locale-only admits a locale-only rewrite that an operator ruled, pinned by two digests in that file. The file is part of the change the gate judges, so an entry that arrives with its own rewrite proves nothing by being there. The gate reads the committed copy at the base, and an entry the base does not hold applies only with `asked: ASKED:<minute>Z`. CI has no transcript, so it can check that field's shape only; this verb is where the minute is checked against a real operator answer, the way `--reggate-retire` and `--review-mark waived` check theirs (`wl_checks._asked_in_transcript`, handed in as `asked_ok`, never copied here). The `_write_rules` agent_store row refuses every other writer of the file, Edit/Write and shell alike.

    worklist.py --locale-ruling <me> add <locale> <key> <was-digest> <now-digest> ASKED:<YYYY-MM-DDTHH:MM>Z
                                [--ruling <id>] [--decision <text> --source <text>]

A digest is the first 16 hex characters of the SHA-256 of the UTF-8 value (`rulingDigest` in the gate). `now` must be the digest of the value the locale holds at that key in the working tree, so a typo or a stale digest is refused here rather than silently ruling nothing. The entry goes into `--ruling <id>`, or into the locale's one ruling when it has exactly one; a new ruling needs `--ruling`, `--decision` and `--source` (20 characters or more each for the last two, the gate's floor). A key already ruled for the locale is replaced, and the reply says so.
"""

import hashlib
import json
import os
import pathlib
import re
import tempfile

RULINGS_REL = "scripts/data/locale-only-rulings.json"
TRANSLATIONS_REL = "packages/www/src/i18n/translations"
USAGE = (
    "usage: worklist.py --locale-ruling <me> add <locale> <key> <was-digest> <now-digest> "
    "ASKED:<YYYY-MM-DDTHH:MM>Z [--ruling <id>] [--decision <text> --source <text>]\n"
    "  a digest is the first 16 hex characters of the SHA-256 of the UTF-8 value"
)
ASKED_RE = re.compile(r"^ASKED:(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}Z$")
DIGEST_RE = re.compile(r"^[0-9a-f]{16}$")
LOCALE_RE = re.compile(r"^[a-z]{2}$")
ID_RE = re.compile(r"^[a-z0-9][a-z0-9.-]{2,}$")
TEXT_FLOOR = 20


def digest(value):
    """The gate's `rulingDigest`: the first 16 hex characters of the SHA-256 of the UTF-8 value."""
    return hashlib.sha256(value.encode("utf-8")).hexdigest()[:16]


def flatten(node, prefix="", out=None):
    """The gate's `flatten`: dotted keys, array items by index, string leaves only."""
    out = {} if out is None else out
    if isinstance(node, list):
        for i, v in enumerate(node):
            flatten(v, "%s.%d" % (prefix, i) if prefix else str(i), out)
    elif isinstance(node, dict):
        for k, v in node.items():
            flatten(v, "%s.%s" % (prefix, k) if prefix else k, out)
    elif isinstance(node, str):
        out[prefix] = node
    return out


def _options(rest):
    """`(opts, error)` from `--ruling <id> --decision <text> --source <text>`, every flag once and with a value."""
    opts = {}
    i = 0
    while i < len(rest):
        flag = rest[i]
        if flag not in ("--ruling", "--decision", "--source"):
            return None, "locale-ruling: unknown argument %r\n\n%s" % (flag, USAGE)
        if flag in opts or i + 1 >= len(rest):
            return None, "locale-ruling: %s needs exactly one value\n\n%s" % (flag, USAGE)
        opts[flag] = rest[i + 1]
        i += 2
    return opts, None


def _write(path, doc):
    """Replace `path` with `doc` in one rename, so a reader never sees half a file."""
    text = json.dumps(doc, indent=2, ensure_ascii=False) + "\n"
    fd, tmp = tempfile.mkstemp(prefix=".locale-rulings-", dir=str(path.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write(text)
        os.replace(tmp, path)
    except BaseException:
        if os.path.exists(tmp):
            os.unlink(tmp)
        raise


def add(root, argv, asked_ok):
    """`add <locale> <key> <was> <now> ASKED:<minute>Z [options]` -> (rc, text). Writes nothing unless every check passes."""
    root = pathlib.Path(root)
    if len(argv) < 5:
        return 2, USAGE
    loc, key, was, now, asked = argv[:5]
    opts, err = _options(argv[5:])
    if err:
        return 2, err
    m = ASKED_RE.match(asked)
    if not m:
        return 2, "locale-ruling: %r is not ASKED:<YYYY-MM-DDTHH:MM>Z" % (asked,)
    if not LOCALE_RE.match(loc):
        return 2, "locale-ruling: %r is not a two-letter locale code" % (loc,)
    for name, d in (("was", was), ("now", now)):
        if not DIGEST_RE.match(d):
            return 2, "locale-ruling: the %s digest %r is not 16 lowercase hex characters" % (
                name,
                d,
            )
    if was == now:
        return (
            2,
            "locale-ruling: the was and now digests are the same, so the rewrite changes nothing",
        )
    locale_file = root / TRANSLATIONS_REL / ("%s.json" % loc)
    try:
        values = flatten(json.loads(locale_file.read_text(encoding="utf-8")))
    except (OSError, ValueError) as exc:
        return 2, "locale-ruling: cannot read %s: %s" % (locale_file.relative_to(root), exc)
    if key not in values:
        return 2, "locale-ruling: %s has no key %r" % (locale_file.relative_to(root), key)
    if digest(values[key]) != now:
        return 2, (
            "locale-ruling: the now digest %s is not the value %s holds at %s (%s); "
            "rule the value the locale holds" % (now, loc, key, digest(values[key]))
        )
    path = root / RULINGS_REL
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        return 2, "locale-ruling: cannot read %s: %s" % (RULINGS_REL, exc)
    rulings = doc.get("rulings") if isinstance(doc, dict) else None
    if not isinstance(rulings, list):
        return 2, 'locale-ruling: %s has no "rulings" array' % RULINGS_REL
    # The minute is checked last among the refusals that need no write, and before anything is written: it reads the transcript.
    if asked_ok is None or not asked_ok(asked):
        return 2, (
            "locale-ruling: %s matches no AskUserQuestion answer in this session's transcript: "
            "ask the operator first, then rule with that answer's minute" % asked
        )
    want = opts.get("--ruling")
    mine = [r for r in rulings if isinstance(r, dict) and r.get("locale") == loc]
    target = None
    if want is not None:
        named = [r for r in rulings if isinstance(r, dict) and r.get("id") == want]
        if named:
            target = named[0]
            if target.get("locale") != loc:
                return 2, "locale-ruling: ruling %s rules %s, not %s" % (
                    want,
                    target.get("locale"),
                    loc,
                )
        else:
            decision = (opts.get("--decision") or "").strip()
            source = (opts.get("--source") or "").strip()
            if len(decision) < TEXT_FLOOR or len(source) < TEXT_FLOOR:
                return 2, (
                    "locale-ruling: no ruling %s exists; a new one needs --decision and --source, "
                    "%d characters or more each (what was decided, where it is recorded)"
                    % (want, TEXT_FLOOR)
                )
            if not ID_RE.match(want):
                return (
                    2,
                    "locale-ruling: %r is not a ruling id (lowercase, digits, '.' and '-')"
                    % (want,),
                )
            target = {
                "id": want,
                "decided": m.group(1),
                "decision": decision,
                "source": source,
                "locale": loc,
                "values": {},
            }
            rulings.append(target)
    elif len(mine) == 1:
        target = mine[0]
    else:
        return 2, "locale-ruling: %s has %d rulings; name one with --ruling <id>%s" % (
            loc,
            len(mine),
            " (and --decision, --source for a new one)" if not mine else "",
        )
    replaced = []
    for r in mine:
        if r is not target and key in (r.get("values") or {}):
            del r["values"][key]
            replaced.append(r.get("id"))
            # The gate refuses a ruling that rules no value, so one emptied by the move goes with it.
            if not r["values"]:
                rulings.remove(r)
    target_values = target.setdefault("values", {})
    if key in target_values:
        replaced.append(target.get("id"))
    target_values[key] = {"was": was, "now": now, "asked": asked}
    _write(path, doc)
    note = (
        (" (replacing the entry in %s)" % ", ".join(str(x) for x in replaced)) if replaced else ""
    )
    return 0, "locale-ruling: %s %s ruled in %s on %s%s" % (loc, key, target["id"], asked, note)


def verb(root, argv, asked_ok):
    """The `--locale-ruling <me> <sub> ...` sub-verbs after `<me>`. -> (rc, text)."""
    if not argv or argv[0] != "add":
        return 2, USAGE
    return add(root, argv[1:], asked_ok)

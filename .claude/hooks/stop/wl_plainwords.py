"""The plain-words check: a final message to the operator names each piece of work by what it does (operator ruling ASKED:2026-12-04T14:1xZ, rule 7 of .claude/output-styles/standing-orders.md).

WHY. The lead's reports were hard to follow because their subjects were bare internal labels: plan box codes (A1, D3, SU7), lease numbers ("lease 378"), writer letters ("writer B", "G4"), item ids (#e23a6e81) and round ids. The operator reads the message without the plan open, so a bare code names nothing.

WHAT FIRES. A label outside every allowed place, a writer letter in either case. ALLOWED: inside parentheses that follow words ("the docs heading check (D3)"), inside backticks or a closed fenced code block (commands and paths), in a quoted tool-output line (`>`) or a double-quoted span, and in a path or link target (a slash-joined run of labels such as `D3/D4` is no path). A short list of product and standard names that share the box shape (R2, D1, S3, SHA256, I18n), an RFC number, a quarter followed by its year ("Q3 2026"), and the pronoun I or the article a after writer never count.

The detector is pure and cheap (regex over the message, no model call); `violation` returns "" for a clean message, so the Stop battery's `vadd` sits behind one truthiness test.
"""

from __future__ import annotations

import re

KEY = "plain-words"

# Plan box codes and the G<n> writer-group form share one shape: one to three capitals, one to three digits, an optional lowercase suffix.
_BOX = r"\b[A-Z]{1,3}\d{1,3}[a-z]?\b"
_LABELS = re.compile(
    r"(?P<lease>\blease (?:[0-9a-f]{8}-)?\d{2,4}\b)"
    r"|(?P<writer>\b(?:writer|runner) [A-Z]\b)"
    r"|(?P<round>\bround [0-9a-f]{8}\b)"
    r"|(?P<item>#[0-9a-f]{8}(?:[0-9a-f]{4})?\b)"
    r"|(?P<box>" + _BOX + r")",
    re.IGNORECASE,
)
_BOX_EXACT = re.compile(r"^" + _BOX + r"$")

# Names of products and standards that share the box shape. Compared upper-cased.
NOT_LABELS = frozenset(
    {
        "R2",
        "D1",
        "S3",
        "B2",
        "EC2",
        "MD5",
        "SHA1",
        "SHA224",
        "SHA256",
        "SHA384",
        "SHA512",
        "UTF8",
        "UTF16",
        "IPV4",
        "IPV6",
        "X11",
        "P2P",
        "B2B",
        "I18N",
        "L10N",
        "A11Y",
        "H1",
        "H2",
        "H3",
        "H4",
        "H5",
        "H6",
        "ARM64",
        "X64",
        "X86",
        "W3C",
        "K8S",
    }
)

# Plan box codes that are ordinary prose: a quarter followed by its year ("Q3 2026") and an RFC number ("RFC822").
_QUARTER_YEAR = re.compile(r"Q[1-4]$")
_YEAR_AFTER = re.compile(r"[ \t]+(?:19|20)\d\d\b")
# The article "a" after writer/runner is prose, and so is the first-person pronoun I behind a lowercase word (`every writer I started`); a capitalised `Writer I` is the label of the ninth writer and stays flagged.

# Only a closed fence is a code block; an unclosed one leaves the rest of the message checked.
_FENCE = re.compile(r"```.*?```", re.DOTALL)
_TICKS = re.compile(r"`[^`\n]*`")
_QUOTE_LINE = re.compile(r"^[ \t]*>.*$", re.MULTILINE)
_DQUOTES = re.compile(r"\"[^\"\n]*\"|“[^”\n]*”")
_LINK_TARGET = re.compile(r"(?<=\])\([^)\n]*\)")
_PATHISH = re.compile(r"\S*/\S*")
_SEGMENT_TRIM = ".,;:!?()[]{}'\"’”“"
_PARENS = re.compile(r"\(([^()\n]*)\)")
# Masked spans become this filler, one per character, so offsets into the masked text are offsets into the message.
_FILL = "\x00"

# The placeholder name each label kind gets in the refusal's example rewrite. `_WORD_END` reads each one as the end of a name, so the rewritten line passes the check itself.
PLACEHOLDERS = {
    "box": "<what it does>",
    "lease": "<what it does>",
    "writer": "<who>",
    "item": "<the finding>",
    "round": "<which round>",
}
# What sits right before an allowed parenthesis: the end of a word (a letter, a digit, a closing quote, the filler of a masked span), or exactly one of the PLACEHOLDERS names above; any other angle-bracketed text is not a word end.
_WORD_END = re.compile(
    r"(?:[A-Za-z0-9'’\"_"
    + _FILL
    + r"]|"
    + "|".join(re.escape(name) for name in sorted(set(PLACEHOLDERS.values())))
    + r")$"
)


def _fill(m: re.Match) -> str:
    return re.sub(r"[^\n]", _FILL, m.group(0))


def _fill_path(m: re.Match) -> str:
    """A path or link target is masked; a slash-joined run of labels (`D3/D4`) is not a path and stays checked."""
    segments = [seg.strip(_SEGMENT_TRIM) for seg in m.group(0).split("/")]
    segments = [seg for seg in segments if seg]
    if segments and all(_BOX_EXACT.match(seg) for seg in segments):
        return m.group(0)
    return _fill(m)


def _mask(text: str) -> str:
    """The message with every allowed span replaced by filler of the same length, so offsets and line breaks match the message."""
    for pattern in (_FENCE, _TICKS, _QUOTE_LINE, _DQUOTES, _LINK_TARGET):
        text = pattern.sub(_fill, text)
    return _PATHISH.sub(_fill_path, text)


def _allowed_spans(text: str) -> list[tuple[int, int]]:
    spans = []
    for m in _PARENS.finditer(text):
        before = text[: m.start()].rstrip()
        gap = text[len(before) : m.start()]
        # A parenthesis opening a new line behind a fully masked line (a quote, a link target) follows no word.
        if "\n" in gap and before.endswith(_FILL):
            continue
        if before and _WORD_END.search(before):
            spans.append(m.span())
    return spans


def _is_label(m: re.Match, kind: str) -> bool:
    token = m.group(0)
    if kind == "box":
        if not _BOX_EXACT.match(token) or token.upper() in NOT_LABELS:
            return False
        if token.upper().startswith("RFC"):
            return False
        return not (_QUARTER_YEAR.match(token) and _YEAR_AFTER.match(m.string, m.end()))
    if kind == "writer":
        letter = token[-1]
        if letter == "a":
            return False
        return not (letter == "I" and token[0].islower())
    return True


def _bare_matches(masked: str):
    """Each bare label match in an already masked text, with its kind."""
    allowed = _allowed_spans(masked)
    for m in _LABELS.finditer(masked):
        kind = m.lastgroup or "box"
        if not _is_label(m, kind):
            continue
        if any(a <= m.start() and m.end() <= b for a, b in allowed):
            continue
        yield m, kind


def rewrite_line(line: str) -> str:
    """`line` with every bare label given a placeholder name and moved into parentheses behind it; code spans, quotes and paths in `line` stay as written."""
    out, last = [], 0
    for m, kind in _bare_matches(_mask(line)):
        out.append(line[last : m.start()])
        out.append("%s (%s)" % (PLACEHOLDERS[kind], line[m.start() : m.end()]))
        last = m.end()
    out.append(line[last:])
    return "".join(out)


def found_labels(text: str) -> list[tuple[str, str]]:
    """Each bare internal label in `text` once, in order of first appearance, with the message line it sits on as written."""
    text = text or ""
    masked = _mask(text)
    return [(token, line) for token, line, _at in _found(text, masked)]


def _found(text: str, masked: str) -> list[tuple[str, str, int]]:
    """found_labels plus the offset of the first match inside the stripped line it is reported with."""
    out, seen = [], set()
    for m, _kind in _bare_matches(masked):
        token = m.group(0)
        if token in seen:
            continue
        seen.add(token)
        start = masked.rfind("\n", 0, m.start()) + 1
        end = masked.find("\n", m.end())
        raw = text[start : end if end >= 0 else len(text)]
        lead = len(raw) - len(raw.lstrip())
        out.append((token, raw.strip(), max(0, m.start() - start - lead)))
    return out


def _clip(line: str, width: int) -> str:
    return line if len(line) <= width else line[: width - 3] + "..."


def violation(text: str, limit: int = 8) -> str:
    """The refusal text for a message carrying bare labels, or "" when every label has a plain-words name beside it."""
    text = text or ""
    found = _found(text, _mask(text))
    if not found:
        return ""
    import worklist_messages as M

    tokens = [t for t, _line, _at in found]
    _first, line, at = found[0]
    # Both lines come from one window that holds the first label, so the after line rewrites exactly what the before line shows.
    if at >= 140:
        line = "..." + line[at - 60 :]
    before = _clip(line, 160)
    after = _clip(rewrite_line(before), 200)
    shown = ", ".join(tokens[:limit]) + (
        " (+%d more)" % (len(tokens) - limit) if len(tokens) > limit else ""
    )
    return M.V_PLAIN_WORDS % {"tokens": shown, "before": before, "after": after}

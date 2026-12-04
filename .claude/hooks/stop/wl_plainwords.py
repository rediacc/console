"""The plain-words check: a final message to the operator names each piece of work by what it does (operator ruling ASKED:2026-12-04T14:1xZ, rule 7 of .claude/output-styles/standing-orders.md).

WHY. The lead's reports were hard to follow because their subjects were bare internal labels: plan box codes (A1, D3, SU7), lease numbers ("lease 378"), writer letters ("writer B", "G4"), item ids (#e23a6e81) and round ids. The operator reads the message without the plan open, so a bare code names nothing.

WHAT FIRES. A label outside every allowed place. ALLOWED: inside parentheses that follow words ("the docs heading check (D3)"), inside backticks or a fenced code block (commands and paths), in a quoted tool-output line (`>`) or a double-quoted span, and in a path or link target. A short list of product and standard names that share the box shape (R2, D1, S3, SHA256, I18n) never counts.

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

_FENCE = re.compile(r"```.*?(?:```|\Z)", re.DOTALL)
_TICKS = re.compile(r"`[^`\n]*`")
_QUOTE_LINE = re.compile(r"^[ \t]*>.*$", re.MULTILINE)
_DQUOTES = re.compile(r"\"[^\"\n]*\"|“[^”\n]*”")
_LINK_TARGET = re.compile(r"\]\([^)\n]*\)")
_PATHISH = re.compile(r"\S*/\S*")
_PARENS = re.compile(r"\(([^()\n]*)\)")
# What sits right before an allowed parenthesis: the end of a word (a letter, a digit, a closing quote, the placeholder a stripped span leaves), or a whole `<name>` example placeholder; a bare `>` alone is not a word end.
_WORD_END = re.compile(r"(?:[A-Za-z0-9'’\"_]|<[^<>\n]+>)$")

# The placeholder name each label kind gets in the refusal's example rewrite. It ends in `>`, which `_WORD_END` reads as the end of a name, so the rewritten line passes the check itself.
PLACEHOLDERS = {
    "box": "<what it does>",
    "lease": "<what it does>",
    "writer": "<who>",
    "item": "<the finding>",
    "round": "<which round>",
}


def _mask(text: str) -> str:
    """The message with every allowed span replaced by a placeholder word, so offsets keep their sentence shape."""
    text = _FENCE.sub(" CODE ", text)
    text = _TICKS.sub(" CODE ", text)
    text = _QUOTE_LINE.sub("", text)
    text = _DQUOTES.sub(" QUOTE ", text)
    text = _LINK_TARGET.sub("] ", text)
    return _PATHISH.sub(" PATH ", text)


def _allowed_spans(text: str) -> list[tuple[int, int]]:
    spans = []
    for m in _PARENS.finditer(text):
        before = text[: m.start()].rstrip()
        if before and _WORD_END.search(before):
            spans.append(m.span())
    return spans


def _is_label(token: str, kind: str) -> bool:
    if kind == "box":
        return bool(_BOX_EXACT.match(token)) and token.upper() not in NOT_LABELS
    if kind == "writer":
        # The letter must be a capital even though the keyword is matched case-insensitively.
        return token[-1].isupper()
    return True


def _bare_matches(masked: str):
    """Each bare label match in an already masked text, with its kind."""
    allowed = _allowed_spans(masked)
    for m in _LABELS.finditer(masked):
        kind = m.lastgroup or "box"
        if not _is_label(m.group(0), kind):
            continue
        if any(a <= m.start() and m.end() <= b for a, b in allowed):
            continue
        yield m, kind


def rewrite_line(line: str) -> str:
    """`line` with every bare label given a placeholder name and moved into parentheses behind it."""
    out, last = [], 0
    for m, kind in _bare_matches(line):
        out.append(line[last : m.start()])
        out.append("%s (%s)" % (PLACEHOLDERS[kind], m.group(0)))
        last = m.end()
    out.append(line[last:])
    return "".join(out)


def _labels_with_lines(text: str) -> list[tuple[str, str]]:
    masked = _mask(text or "")
    out, seen = [], set()
    for m, _kind in _bare_matches(masked):
        token = m.group(0)
        if token in seen:
            continue
        seen.add(token)
        start = masked.rfind("\n", 0, m.start()) + 1
        end = masked.find("\n", m.end())
        line = masked[start : end if end >= 0 else len(masked)].strip()
        out.append((token, line))
    return out


def bare_labels(text: str) -> list[str]:
    """Every bare internal label in `text`, in order of first appearance, each once."""
    return [token for token, _line in _labels_with_lines(text)]


def violation(text: str, limit: int = 8) -> str:
    """The refusal text for a message carrying bare labels, or "" when every label has a plain-words name beside it."""
    found = _labels_with_lines(text)
    if not found:
        return ""
    import worklist_messages as M

    tokens = [t for t, _line in found]
    _first, line = found[0]
    before = line if len(line) <= 160 else line[:157] + "..."
    after = rewrite_line(before)
    shown = ", ".join(tokens[:limit]) + (
        " (+%d more)" % (len(tokens) - limit) if len(tokens) > limit else ""
    )
    return M.V_PLAIN_WORDS % {"tokens": shown, "before": before, "after": after}

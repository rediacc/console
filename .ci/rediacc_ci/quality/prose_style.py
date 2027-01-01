#!/usr/bin/env python3
"""The prose-style engine: R1-R18, "the work, not the person".

WHAT THIS ENFORCES. `.ci/config/prose-style-rules.json` is the single source of truth for the eighteen rules, their severities, their scopes, their patterns and their examples. Nothing in this module restates a rule; it loads them, extracts PROSE from a file or a message, and reports what fires. A rule added to that file is enforced here with no edit to this one, and a rule whose
patterns move here would be a rule with two definitions.

=============================================================================
THE THING THIS MODULE IS MOSTLY MADE OF: DECIDING WHAT IS PROSE
=============================================================================

Matching `\\byou\\b` is four characters. Everything hard about this gate is deciding WHERE to match it, because the tree is full of text that contains the word and is not prose addressed to a reader:

  * a fenced code block holding a shell transcript
  * an inline code span, `` `your-branch` ``
  * a URL, a link target, an identifier
  * a quoted operator message, which is somebody else's words and is not ours
    to restyle
  * a `bad:` line in a style document, which exists PRECISELY to hold the
    violation, and flagging it would make this file unable to describe itself

So the extractors are the subject of this module and the matchers are a footnote. They are deliberately CONSERVATIVE, and the reason is the asymmetry a dead-code gate has in the other direction: a false positive here blocks an edit or a commit that was fine, which teaches the next session to reach for the suppression marker, and a gate everybody suppresses is a gate that has
stopped meaning what its name says. A missed violation costs one unstyled sentence.

ANTI-VACUITY, baked in rather than remembered. `check` over ZERO extracted lines is a FAILURE, not a pass: a glob that stops matching, an extractor that starts throwing everything away, and a genuinely clean tree are indistinguishable by exit code, and only one of them is good news. The success line prints the SHAPE (files, prose lines, rules loaded, advisory rules, undetectable
examples) so a reader can see a number collapse.

=============================================================================
THE BASELINE IS SHRINK-ONLY, AND ITS COMPOSITION IS CHECKED
=============================================================================

577 markdown files already exceed the 384-character limit and hundreds of comment blocks are hard-wrapped at 100. None of that is reflowed by this change. The debt is FROZEN in `.ci/config/prose-style-baseline.json` as stable ids, and the gate fails on GROWTH.

Two halves, and the second is what keeps the set shrinking:

  * a NEW finding fails, and the message says "do not add it to the baseline"
  * a BASELINED finding that no longer fires ALSO fails, telling the author to
    drain with `--drain`

AN ID IS A HASH OF THE FINDING'S TEXT, NEVER OF ITS LINE NUMBER. A line number churns the moment a paragraph is inserted above it, and a baseline that churns gets regenerated wholesale, which silently re-absorbs every fresh finding made in the same hour. The price of hashing text is that a REWRITE re-keys the entry, and that is the right price: a rewrite is exactly when a human
should look at the line again.

`--write-baseline` DIFFS THE OLD AND NEW SETS AND REFUSES A NON-EMPTY ADDED SIDE. Comparing SIZES is a different and weaker claim: a drain that removes thirty and adds one prints a smaller number and goes green while enshrining a brand-new violation. The ADDED side has to be empty, so the only way a new finding enters the baseline is to say so on the command line.

`--drain` IS THE VERB FOR A FIXED FINDING, AND IT CAN ONLY REMOVE. `--write-baseline` freezes the WHOLE current set, so it refuses whenever any unbaselined finding exists anywhere in the tree, warnings included. On 2026-09-24 that meant 96 unrelated advisory warnings blocked the removal of two rows that had stopped firing, and the gate stayed red on a tree with no new error. `--drain` keeps
the previous baseline's rows that still fire and writes nothing else: the kept set is a filter of the old file, and before it is written it passes the same `shrink_only` add verdict the other shrink-only gates use, so a new finding cannot enter even through a broken filter. It then reports "N drained, 0 added" and runs the ordinary verdict, so a new finding still fails the same run.

---- gate ----
step: Check prose style (the work, not the person)
needs: none
selftest: true
lane: quality-content
---- end gate ----
"""

import collections
import fnmatch
import hashlib
import io
import json
import os
import pathlib
import re
import subprocess
import sys
import tempfile
import tokenize

from rediacc_ci import gitx, log, paths
from rediacc_ci.controls import Controls, git_isolated
from rediacc_ci.quality import shrink_only

RULES_FILE = ".ci/config/prose-style-rules.json"
BASELINE_FILE = ".ci/config/prose-style-baseline.json"

# Every scope a rule may name, plus the wildcard. Checked at load time rather than at match time: a typo in `scopes` would otherwise make a rule silently apply nowhere, which is the vacuity this gate is built against.
SCOPE_ALL = "all"

# Which scope a path is linted under. `.md` is prose end to end; a source file contributes only its COMMENTS, so it is linted under `comment`, which is the scope R11's imperative arm deliberately excludes.
SCOPE_BY_SUFFIX = {
    ".md": "markdown",
    ".txt": "markdown",
    ".py": "comment",
    ".ts": "comment",
    ".tsx": "comment",
    ".js": "comment",
    ".cjs": "comment",
    ".mjs": "comment",
    ".go": "comment",
    # REUSES "comment" RATHER THAN A NEW SCOPE NAMED "config". A JSON `_comment`/`why`/`reason` block is the same register, by the same authors, as a source-file comment -- and a "config" scope would silently disable R18, since R18's own `scopes` list is `["markdown", "comment", "pr", "commit"]` and does not name one.
    ".json": "comment",
}

# A line carrying one of these is exempt, the same shape `<!-- slop-ok -->` has
# in `.ci/config/content-quality-patterns.conf`. Loaded from the rules file;
# this is only the fallback for a caller with no rules loaded.
DEFAULT_MARKERS = ("<!-- style-ok -->", "# style-ok", "// style-ok")


# --------------------------------------------------------------------------- The rules ---------------------------------------------------------------------------


class Rule:
    """One loaded rule, with its patterns already compiled.

    COMPILED AT LOAD, NOT AT MATCH. A bad regex in the rules file is then a LOAD failure naming the rule and the pattern, instead of an exception thrown from inside a sweep over four thousand files where the traceback names this module and not the data that broke it.
    """

    __slots__ = (
        "description",
        "detection",
        "examples",
        "exceptions",
        "id",
        "patterns",
        "raw_patterns",
        "scopes",
        "severity",
        "title",
    )

    def __init__(self, data):
        self.id = data["id"]
        self.title = data["title"]
        self.description = data["description"]
        self.severity = data["severity"]
        self.scopes = tuple(data.get("scopes") or [SCOPE_ALL])
        self.detection = data.get("detection", "pattern")
        self.raw_patterns = tuple(data.get("patterns") or ())
        self.examples = tuple(data.get("examples") or ())
        self.patterns = tuple(_compile(self.id, p) for p in self.raw_patterns)
        self.exceptions = tuple(_compile(self.id, p) for p in (data.get("exceptions") or ()))

    def applies_to(self, scope):
        return SCOPE_ALL in self.scopes or scope in self.scopes

    @property
    def advisory(self):
        """A rule with no patterns and no measurement: documentation only.

        Counted and PRINTED rather than hidden, because "18 rules" and "9 rules that can fire" are different claims and a reader is entitled to the second one.
        """
        return not self.raw_patterns and self.detection not in ("measured", "underwrap")


class RuleError(ValueError):
    """A rules file that cannot be trusted. Never swallowed into a default."""


def _compile(rule_id, pattern):
    try:
        return re.compile(pattern)
    except re.error as exc:
        msg = "%s: pattern %r does not compile: %s" % (rule_id, pattern, exc)
        raise RuleError(msg) from exc


def load_rules(text):
    """Parse the rules document. Exported so the selftest drives it directly.

    REFUSES AN EMPTY RULE SET. A rules file that parsed to zero rules would make every `check` below exit 0 over nothing, and the output would read exactly like a clean tree.
    """
    try:
        doc = json.loads(text)
    except ValueError as exc:
        msg = "rules file is not valid JSON: %s" % exc
        raise RuleError(msg) from exc
    if not isinstance(doc, dict):
        msg = "rules file must be an object, got %s" % type(doc).__name__
        raise RuleError(msg)
    globals_ = doc.get("globals") or {}
    rules = [Rule(r) for r in (doc.get("rules") or ())]
    if not rules:
        msg = "rules file declares ZERO rules; every check would then pass over nothing"
        raise RuleError(msg)
    seen = set()
    for rule in rules:
        if rule.id in seen:
            msg = "duplicate rule id %s" % rule.id
            raise RuleError(msg)
        seen.add(rule.id)
        if rule.severity not in ("error", "warning"):
            msg = "%s: severity must be error or warning, got %r" % (rule.id, rule.severity)
            raise RuleError(msg)
        known = set(globals_.get("scopes") or ()) | {SCOPE_ALL}
        unknown = [s for s in rule.scopes if s not in known]
        if unknown:
            msg = (
                "%s: unknown scope(s) %s; a rule scoped to a name nothing produces applies "
                "nowhere and would never fire" % (rule.id, unknown)
            )
            raise RuleError(msg)
    pattern = globals_.get("locale_copy_pattern")
    if pattern is not None:
        try:
            re.compile(pattern)
        except re.error as exc:
            msg = "locale_copy_pattern does not compile: %s" % exc
            raise RuleError(msg) from exc
    return globals_, rules


# Rules that measure SHAPE rather than read English words: the only ones a translated copy is held to.
LANGUAGE_NEUTRAL_DETECTIONS = ("measured", "underwrap")
# The root of a lease tree inside the main checkout, stripped before a path is matched against repo-relative patterns.
LEASE_PREFIX = re.compile(r"^(?:.*/)?\.claude/worktrees/[^/]+/")


def rules_for_path(path, rules, globals_):
    """The rules that apply to `path`. A LOCALE COPY gets only the width rules.

    Measured 2026-09-24: R2 fired on `packages/www/src/content/docs/it/installation.md:218`, where `I comandi` opens with the Italian plural article, not the English pronoun. Every rule but R18/R19 matches English words, so on a translated copy they report the language rather than the prose; the English source under `/en/` keeps every rule, and so does everything outside `packages/www/src/content`.
    """
    pattern = globals_.get("locale_copy_pattern")
    # A lease tree (`.claude/worktrees/<id>/`) is the same repo: the guard's repo-relative path carries that prefix, and the `^`-anchored pattern would miss every locale doc edited there (measured 2026-12-15, Italian `I servizi` flagged as R2).
    fixed = LEASE_PREFIX.sub("", str(path).replace(os.sep, "/"), count=1)
    if pattern and re.search(pattern, fixed):
        return [r for r in rules if r.detection in LANGUAGE_NEUTRAL_DETECTIONS]
    return rules


def load_rules_file(root):
    path = pathlib.Path(root) / RULES_FILE
    if not path.is_file():
        msg = "rules file missing: %s" % RULES_FILE
        raise RuleError(msg)
    return load_rules(path.read_text(encoding="utf-8"))


# --------------------------------------------------------------------------- Extraction: what counts as prose ---------------------------------------------------------------------------

# An inline code span. Backtick runs of any length, matched shortest-first, so ``a `b` c`` yields one span and not the whole line.
INLINE_CODE = re.compile(r"(`+)(?:(?!\1).)*?\1", re.DOTALL)
# A markdown link or image: keep the TEXT, drop the destination. `[Read it](docs/ you-and-me.md)` must not be read as the word in its filename.
MD_LINK = re.compile(r"!?\[([^\]]*)\]\([^)]*\)")
MD_AUTOLINK = re.compile(r"<[a-zA-Z][a-zA-Z0-9+.-]*:[^>\s]*>")
BARE_URL = re.compile(r"\b[a-zA-Z][a-zA-Z0-9+.-]*://\S+")
HTML_TAG = re.compile(r"</?[a-zA-Z][^>]*>")
# A comment, which no reader sees: the HTML form, and the proof comment of an `.mdx` page (`{/* proof: a */}`, scripts/docs-proof/doc.ts).
HTML_COMMENT = re.compile(r"<!--.*?-->|\{/\*[ \t]*proof:.*?\*/\}", re.DOTALL)
FENCE = re.compile(r"^\s{0,3}(`{3,}|~{3,})")
# A `bad:` exemplar. This document, the rules file and every style doc written against them CARRY their violations on purpose, and a gate that flagged them could not describe itself. The marker has to be at the START of the content.
BAD_EXAMPLE = re.compile(
    r"^\s*(?:[-*+>]\s*)?(?:\*\*)?(?:bad|wrong|avoid|before|✗|❌)(?:\*\*)?\s*[:\uff1a]"
)
# A markdown table's alignment row, which is punctuation rather than prose.
TABLE_RULE = re.compile(r"^\s*\|?[\s:|-]+\|[\s:|-]*$")
# A markdown table HEADER or DATA row -- any line using `|` as its cell delimiter, not just the alignment row TABLE_RULE matches above. Missing until 2026-09-17: reflow_markdown had no stop for an ordinary table row, so a table with more than one row after its header (no blank line separates consecutive rows, which is how every table in this tree is written) had its entire body
# flattened into one prose paragraph and rewrapped, destroying the table. Found live: `check_prose_style.py reflow --write` merged a 5-row table in a freshly written plan into two garbled lines the moment it ran tree-wide. `TABLE_RULE` alone caught the separator between the header and the first data row, so a two-row table (header + one data row) never showed the bug -- it takes 3+
# rows in a row for the gap to be visible.
TABLE_ROW = re.compile(r"^\s{0,3}\|")
# Doc-header keys whose value is a machine-written list on ONE line.
MACHINE_LIST_KEYS = ("Touched:",)
# A line carrying an HTML comment: a gen-docs region marker (`<!-- >>> gen-docs: ... -->` / `<!-- <<< gen-docs -->`, see REGION_OPEN/
# REGION_CLOSE below) or a `<!-- style-ok -->` exemption (DEFAULT_MARKERS).
# Found live 2026-09-17, same session as TABLE_ROW: joining a marker line into an adjacent paragraph either shifted a gen-docs region boundary by a line (reported by check:ci-doc-region-parity as "closing marker with no open
# region") or widened/narrowed which physical line a style-ok exemption
# covers, surfacing hundreds of findings that were never real regressions. Every HTML comment in this tree is a directive, never prose ornamentation a reader would want re-flowed with its neighbours, so the rule is broad on
# purpose: contains `<!--` anywhere on the line, not just gen-docs/style-ok
# by name -- the next marker convention this repo invents gets the same protection for free instead of needing its own REFLOW_STOP entry. `.*` FIRST, DELIBERATELY: every other REFLOW_STOP pattern is anchored at column 0 and used with `.match()`, which only tests the START of the
# string. A `style-ok` marker is a TRAILING comment on an otherwise-ordinary
# prose line, so a bare `r"<!--"` would only catch a comment that opens the line and silently miss the far more common trailing shape -- caught by the synthetic test below before this pattern was ever wired in.
HTML_COMMENT_LINE = re.compile(r".*(?:<!--|\{/\*[ \t]*proof:)")
# A short Title-Case "Key: value" line at column zero -- `Status:`, `Owner:`, `Updated:`, `Related:`, `Full-Text-Blob:`, and every other header field this repo's plan/handoff-document convention uses (`wl_checks.py`'s own header parsers, PLAN_STATUS_RE/PLAN_OWNER_RE, read exactly this shape). Found live 2026-09-17, third instance of the same class this session: joining "Status:
# done" into the very next line "Owner: e580532b" (no blank line separates them, which is how this repo writes every one of these headers) merged two independently-parsed fields into one line neither the plan-owner reader nor the handoff-checklist grammar can read anymore -- 89 files hit before this was caught. Matched GENERALLY (any Title-Case key, not an enumerated name list) on
# purpose: enumerating specific keys is exactly how the first two REFLOW_STOP gaps (tables, HTML comments) were found -- one
# case at a time, after real damage was already committed. Matching too much
# here (a "Note: ..." aside staying on its own line) is the safe direction;
# matching too little is what broke 89 files.
DOC_HEADER_FIELD = re.compile(r"^\s{0,3}\*{0,2}[A-Z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)*\*{0,2}:\s\S")
# A real HTML BLOCK element this repo's markdown actually uses -- `<details><summary>...</summary>`/`</details>` for collapsible sections, tables, images, line breaks -- found by SEARCHING THE CLASS after the operator's stop-hook judge asked whether more REFLOW_STOP gaps existed rather than waiting for a fourth one to corrupt a fourth file. Confirmed live: joining `</details>` into
# a wrapped prose paragraph moves the closing tag off its own line, which is exactly the shape that breaks GitHub's collapsible-section rendering. `HTML_TAG` (used elsewhere in this module
# for scrubbing tags out of LINT text) is deliberately NOT reused here: its
# broad `</?[a-zA-Z][^>]*>` also matches placeholder notation this repo's own prose uses constantly (`<machine>`, `<FILL: why>`), which would silently stop far more joins than the actual bug ever touched. This is a narrow, measured allowlist of the block elements really present in this tree (`grep`, 2026-09-17: 172 real hits across 69 files, versus 2860 for the broad pattern) --
# widen it if a future element joins the corpus, the same way `HTML_COMMENT_LINE` was written broad because comments have no such placeholder-collision problem.
HTML_BLOCK_TAG = re.compile(
    r".*</?(?:details|summary|div|table|tr|td|th|br|img|sub|sup|kbd|picture|source)\b",
    re.IGNORECASE,
)
BLOCKQUOTE = re.compile(r"^\s{0,3}>")
# A `gen-docs` generated region. Everything between the two markers is MACHINE OUTPUT, and `check:ci-doc-region-parity` refuses a hand-edit to it in as many words: "the committed bytes of every gen-docs region must equal what the generator produces".
#
# LINTING TEXT NOBODY MAY EDIT IS A TRAP, and it was sprung immediately. The `prose-style` region renders one row per rule, so its own table contains the cells `No "you"` and `Hidden "you"`; the pre-edit guard refused the document carrying it, and the only ways out would have been to rename the rules or to suppress the gate. Found 2026-09-16 by the guard blocking this gate's own
# reference document at the moment it was written.
REGION_OPEN = re.compile(r"^\s*<!--\s*>>>\s*gen-docs:")
REGION_CLOSE = re.compile(r"^\s*<!--\s*<<<\s*gen-docs\s*-->")
ATX_HEADING = re.compile(r"^\s{0,3}#{1,6}\s")
# Setext underlines and thematic breaks: punctuation, and long ones would otherwise read as a very long prose line.
RULE_LINE = re.compile(r"^\s{0,3}(?:[-*_=]\s*){3,}$")
# A markdown link REFERENCE definition: `[id]: https://...`
LINK_DEF = re.compile(r"^\s{0,3}\[[^\]]+\]:\s")
# A word made of letters, at least two, with no digits or underscores. What is left after stripping is scanned as text, but only these are eligible to be a pronoun; the filter keeps `you_id` and `PROSE_STYLE` out without needing a separate identifier pass.
INDENT_CODE = re.compile(r"^(?: {4,}|\t)")


class Line:
    """One extracted prose line: where it came from, and what is left of it.

    `raw` is the untouched source line, kept because R18 measures the LINE and not the residue; `text` is what the pattern rules see, after code spans, URLs and link targets are removed.
    """

    __slots__ = ("lineno", "raw", "text")

    def __init__(self, lineno, raw, text):
        self.lineno = lineno
        self.raw = raw
        self.text = text

    def __repr__(self):
        return "Line(%d, %r)" % (self.lineno, self.text)

    def __eq__(self, other):
        return isinstance(other, Line) and (self.lineno, self.raw, self.text) == (
            other.lineno,
            other.raw,
            other.text,
        )

    def __hash__(self):
        return hash((self.lineno, self.raw, self.text))


def scrub(text):
    """Strip everything that is not prose from ONE line.

    ORDER MATTERS AND IS NOT ARBITRARY. Code spans go first, because a URL or a link inside one is already exempt and running the link stripper first would eat the backticks that proved it. Link TEXT is preserved deliberately: `[Send the file](x)` is prose a reader reads, and dropping it with its target would exempt every piece of link text in the tree.
    """
    out = HTML_COMMENT.sub(" ", text)
    out = INLINE_CODE.sub(" ", out)
    out = MD_LINK.sub(r"\1", out)
    out = MD_AUTOLINK.sub(" ", out)
    out = BARE_URL.sub(" ", out)
    return HTML_TAG.sub(" ", out)


def is_marked(line, markers):
    return any(marker in line for marker in markers)


def markdown_lines(text, markers=DEFAULT_MARKERS):
    """Every prose line of a markdown document, fences and quotations removed.

    WHAT IS DROPPED, and the reason for each, because a reader deciding whether a green means anything needs the list rather than the count:

      frontmatter      metadata, and its values are ids and dates
      fenced code      transcripts and source, where the words are not addressed
                       to anyone
      indented code    same, at the cost of also dropping deeply nested list
                       prose. Conservative on purpose; see the module header.
      blockquotes      SOMEBODY ELSE'S WORDS. This repository quotes its operator
                       verbatim in several documents, and restyling a quotation
                       would misreport what was said.
      bad: exemplars   the violation is the POINT of the line
      headings, tables, rules, link definitions, and lines carrying a marker
    """
    lines = []
    in_fence = None
    in_frontmatter = False
    in_region = False
    raw_lines = text.splitlines()
    for index, raw in enumerate(raw_lines, start=1):
        if in_region:
            if REGION_CLOSE.match(raw):
                in_region = False
            continue
        if REGION_OPEN.match(raw):
            in_region = True
            continue
        if index == 1 and raw.strip() == "---":
            in_frontmatter = True
            continue
        if in_frontmatter:
            if raw.strip() in ("---", "..."):
                in_frontmatter = False
            continue
        fence = FENCE.match(raw)
        if in_fence is not None:
            if fence and fence.group(1)[0] == in_fence[0] and len(fence.group(1)) >= len(in_fence):
                in_fence = None
            continue
        if fence:
            in_fence = fence.group(1)
            continue
        if not raw.strip():
            continue
        if is_marked(raw, markers):
            continue
        if INDENT_CODE.match(raw) or BLOCKQUOTE.match(raw):
            continue
        if ATX_HEADING.match(raw) or RULE_LINE.match(raw) or TABLE_RULE.match(raw):
            continue
        if LINK_DEF.match(raw) or BAD_EXAMPLE.match(raw):
            continue
        scrubbed = scrub(raw).strip()
        if not scrubbed:
            continue
        lines.append(Line(index, raw, scrubbed))
    return lines


class _PyChunk:
    """One COMMENT token or docstring-shaped STRING token, tokenized once.

    THE SINGLE SOURCE OF TRUTH FOR WHETHER A LINE IS A COMMENT OR A DOCSTRING. `python_comment_lines` (feeding `extract()`, R1-R18) and `_python_reflow_lines` (feeding `comment_segments()`, reflow and R19) used to run this tokenize walk independently. The reflow side never looked at a STRING token at all -- a docstring was invisible to it no matter what the lint side had already
    decided about the identical bytes. Both now read the same chunk list and cannot disagree.
    """

    __slots__ = ("col", "kind", "start", "text")

    def __init__(self, kind, start, col, text):
        self.kind = kind
        self.start = start
        self.col = col
        self.text = text


def _python_scan(text):
    """Every COMMENT token and every docstring-shaped STRING token, in source order.

    NOT A REGEX OVER `#`. `re.split("#")` reports the fragment identifier inside `"https://x/#frag"` as a comment, and a string containing the word `you` as prose. `tokenize` knows which is which because it is the same lexer the interpreter uses. `_is_docstring` (unchanged; see its own docstring for the grammar) is what keeps a list/dict/call-argument string OUT of this scan.
    `list(...)` materializes the whole token stream up front, exactly as the single walk this factors out of always did, so a file Python itself cannot lex raises HERE rather than partway through a caller's own loop, and the caller falls back and SAYS it fell back.
    """
    stream = list(tokenize.generate_tokens(io.StringIO(text).readline))
    chunks = []
    for index, token in enumerate(stream):
        if token.type == tokenize.COMMENT:
            chunks.append(_PyChunk("comment", token.start[0], token.start[1], token.string))
        elif token.type == tokenize.STRING and _is_docstring(stream, index):
            chunks.append(_PyChunk("docstring", token.start[0], token.start[1], token.string))
    return chunks


def python_comment_lines(text, markers=DEFAULT_MARKERS):
    """Comments and docstrings of a Python module, from `_python_scan`.

    `# code` IS AN INDENTED BLOCK, exactly as ` code` is in markdown, and it is how a Python comment shows a snippet. Measured 2026-09-16 at `prose_style.py:388`: the fix for the docstring case below handled STRING bodies only, and the very next run flagged the capital `I` in the COMMENT restating that same literal block. The gate found a false positive in the comment explaining
    its previous false positive, twice, which is what finally made the indent rule apply to both token kinds instead of one.

    THE DOCSTRING'S OWN INDENT is what makes an indented block inside it detectable at all. A markdown document's code block is four spaces from column zero; a docstring's is four spaces from wherever the docstring starts, and a function's docstring already starts at four. MEASURED, NOT ANTICIPATED: `prose_style.py:404` -- this file -- once carried a reStructuredText literal block
    holding the very test label that exposed the docstring bug above, and R2 flagged the capital `I` inside it before the indent rule covered docstrings too.
    """
    lines = []
    for chunk in _python_scan(text):
        if chunk.kind == "comment":
            after_hash = chunk.text.lstrip("#")
            if _indent(after_hash) >= 4:
                continue
            lineno = chunk.start
            raw = _nth_line(text, lineno)
            body = after_hash.strip()
            if is_marked(raw, markers) or BAD_EXAMPLE.match(body):
                continue
            scrubbed = scrub(_strip_quotes(body)).strip()
            if scrubbed:
                lines.append(Line(lineno, raw, scrubbed))
            continue
        base = chunk.col
        for offset, piece in enumerate(chunk.text.splitlines()):
            lineno = chunk.start + offset
            raw = _nth_line(text, lineno)
            if is_marked(raw, markers) or BAD_EXAMPLE.match(piece):
                continue
            if offset and _indent(raw) >= base + 4:
                continue
            scrubbed = scrub(_strip_quotes(piece)).strip()
            if not scrubbed:
                continue
            lines.append(Line(lineno, raw, scrubbed))
    return lines


def _indent(raw):
    """Leading whitespace width, a tab counting as four. Blank lines read as zero."""
    width = 0
    for char in raw:
        if char == " ":
            width += 1
        elif char == "\t":
            width += 4
        else:
            return width
    return 0


_LINE_OPENERS = frozenset(
    {tokenize.NEWLINE, tokenize.NL, tokenize.INDENT, tokenize.DEDENT, tokenize.ENCODING}
)
_LINE_CLOSERS = frozenset({tokenize.NEWLINE, tokenize.NL, tokenize.ENDMARKER})


def _is_docstring(stream, index):
    """A STRING token that is a whole EXPRESSION STATEMENT: a docstring, or bare prose.

    THE FIRST VERSION ASKED WHETHER THE TOKEN'S LINE STARTS WITH A QUOTE, and it was wrong in a way that only a data structure shows. Measured 2026-09-16 on `block_prose_style_edit.py:129`, a row of a test-case table::

        "an edit whose new_string says I",

    That line starts with a quote, so it read as a docstring, and R2 flagged the capital `I` inside a TEST LABEL. Every element of every multi-line list, tuple and dict in the repository was being linted as prose, which is both a false-positive source and a quiet widening of what this gate claims to scan.

    The real predicate is grammatical rather than textual: a docstring is a string that is ALONE on its logical line. So the token before it must open a line (NEWLINE / NL / INDENT / DEDENT / ENCODING) and the token after it must close one. A collection element fails the second test, because what follows it is a comma.

    A BARE MODULE-LEVEL STRING PASSES BOTH AND IS DELIBERATELY ADMITTED: it is either documentation or dead, and linting it is right in the first case and harmless in the second.

    AN IMPLICITLY CONCATENATED FRAGMENT IS NOT A WHOLE LOGICAL STRING, and treating NL as a genuine opener/closer without also looking past it missed that. Found live by review 2026-09-16, reproduced against the `PERMISSION` regex tuple in `block_secret_exposure.py`::

        PERMISSION = (
            r"can (you|I) "
            r"do something"
        )

    Both STRING tokens sit inside the parens with only an NL between them and the surrounding tokens, so the OLD before/after scan (stop at the first non-COMMENT token, treat a bare NL as an opener/closer) read EACH fragment as alone on its logical line and linted regex source as prose.

    The scan now also steps PAST an NL looking for the real neighbour: a fragment's true neighbour on one side is always another STRING token, which is not in `_LINE_OPENERS`, so the walk-past correctly disqualifies both fragments instead of stopping one token too early. A genuine standalone string is unaffected, because there is no second STRING for the walk to find.
    """
    before = None
    for i in range(index - 1, -1, -1):
        if stream[i].type in (tokenize.COMMENT, tokenize.NL):
            continue
        before = stream[i].type
        break
    if before is not None and before not in _LINE_OPENERS:
        return False
    after = None
    for i in range(index + 1, len(stream)):
        if stream[i].type in (tokenize.COMMENT, tokenize.NL):
            continue
        after = stream[i].type
        break
    return after is None or after in _LINE_CLOSERS


_QUOTES = re.compile(r"^[rRbBuUfF]{0,2}('''|\"\"\"|'|\")|('''|\"\"\"|'|\")$")


def _strip_quotes(piece):
    out = _QUOTES.sub("", piece)
    return _QUOTES.sub("", out)


def _nth_line(text, lineno):
    rows = text.splitlines()
    return rows[lineno - 1] if 1 <= lineno <= len(rows) else ""


# `//` and `/* */`, found by a scanner rather than a regex, for the same reason the Python side tokenizes: `"https://x"` contains `//` and is not a comment, and a regex that excluded it by looking for a preceding `:` would then miss
# `const a = b // c`.
def _cstyle_scan(text):
    """Every `//` line comment and `/* */` block comment, walked once.

    THE SINGLE SOURCE OF TRUTH for the same reason `_python_scan` is: `cstyle_comment_lines` (feeding `extract()`, every comment, INCLUDING a trailing one and a block's interior) and `_cstyle_reflow_lines` (feeding `comment_segments()`, whole-line `//` only, a block left entirely alone) used to run this quote/template state machine as two independently maintained copies. They
    agreed on everything except one thing neither copy's author noticed: the lint copy advanced past a backslash-escaped newline inside a string WITHOUT counting the line, so a comment after a multi-line string with a line-continuation backslash was reported at the wrong line number. Fixed here, in the one walk both consumers now share, rather than carried forward into a merge that
    kept it broken in exactly one of the two former copies.

    Yields `("line", lineno, indent, body)` for a `//` comment -- `indent` is the raw text before the `//` on its physical line, which is how the reflow side tells a whole-line comment from a trailing one. And `("block", start_lineno, raw_text)` for a `/* */` span, UNSPLIT into physical lines, because the two consumers break it apart differently (one strips a leading `*` per line
    for lint; the other never touches a block at all).
    """
    i = 0
    lineno = 1
    line_start = 0
    length = len(text)
    quote = None
    while i < length:
        char = text[i]
        if char == "\n":
            lineno += 1
            i += 1
            line_start = i
            continue
        if quote is not None:
            if char == "\\":
                if i + 1 < length and text[i + 1] == "\n":
                    lineno += 1
                    i += 2
                    line_start = i
                    continue
                i += 2
                continue
            if char == quote:
                quote = None
            i += 1
            continue
        if char in "\"'`":
            quote = char
            i += 1
            continue
        if char == "/" and i + 1 < length and text[i + 1] == "/":
            end = text.find("\n", i)
            end = length if end == -1 else end
            yield "line", lineno, text[line_start:i], text[i + 2 : end]
            i = end
            continue
        if char == "/" and i + 1 < length and text[i + 1] == "*":
            end = text.find("*/", i + 2)
            end = length if end == -1 else end
            yield "block", lineno, text[i + 2 : end]
            lineno += text.count("\n", i, end)
            i = min(end + 2, length)
            line_start = text.rfind("\n", 0, i) + 1
            continue
        i += 1


def cstyle_comment_lines(text, markers=DEFAULT_MARKERS):
    """Comments of a `//` + `/* */` language, string and template literals skipped."""
    lines = []
    for item in _cstyle_scan(text):
        if item[0] == "line":
            _, lineno, _indent_text, body = item
            _emit(lines, text, lineno, body, markers)
        else:
            _, start, block = item
            for offset, piece in enumerate(block.splitlines()):
                _emit(lines, text, start + offset, piece.lstrip().lstrip("*"), markers)
    return lines


def _emit(lines, text, lineno, piece, markers):
    raw = _nth_line(text, lineno)
    if is_marked(raw, markers) or BAD_EXAMPLE.match(piece):
        return
    scrubbed = scrub(piece).strip()
    if scrubbed:
        lines.append(Line(lineno, raw, scrubbed))


# JSON string values whose key marks them as an IDENTIFIER or a QUOTED EXAMPLE rather than prose about the work. `patterns`/`exceptions` are regex text; `text` is a rule's own bad/good exemplar (the JSON analogue of `BAD_EXAMPLE`, since a JSON example's `kind: "bad"` marker sits on a DIFFERENT physical line than its `text`, so the character-level BAD_EXAMPLE match cannot see it);
# `id`/`glob`/`schema`/`$schema`/`format`/`version` are short machine-facing tokens, never a sentence about the work.
JSON_SKIP_KEYS = frozenset(
    (
        "patterns",
        "exceptions",
        "text",
        "id",
        "glob",
        "schema",
        "$schema",
        "format",
        "version",
    )
)

# KEYS SKIPPED IN ONE FILE ONLY. `quote` in the model-invocation exception list is an operator ruling quoted VERBATIM (`ruling.quote`): somebody else's words, which the module docstring already places out of this gate's reach, and restyling them would falsify the ruling. A `quote` key anywhere else (the www translations carry testimonial `quote` strings) is prose like any other value, so the skip is keyed by the file, not global (review finding cac47d16.3).
JSON_FILE_SKIP_KEYS = {
    ".ci/config/model-invocation-exceptions.json": frozenset(("quote",)),
}

# ARRAYS WHOSE ELEMENTS ARE SKIPPED ONLY WHEN THEY ARE IDENTIFIERS (review 8a627fd3.1). `findings` in the casing gate's baseline is an array of finding ids (`ns:key title-case:Verify Your Identity`), whose token is the product copy itself and never prose about the work. Skipping the key whole exempted every element, so a sentence written into the array was never judged; each element is now skipped only when it has the id shape, and any other element is read as prose.
JSON_FILE_ID_ARRAYS = {
    ".ci/config/account-i18n-casing.json": {
        "findings": re.compile(r"[\w.\[\]-]+:[\w.\[\]-]+ [\w-]+:[\w\s()&+{}#-]+")
    },
}


def json_id_arrays_for(path):
    """The `{array key: id-shape pattern}` of `path` from `JSON_FILE_ID_ARRAYS`, matched on the repo-relative tail like `json_skip_keys_for`."""
    posix = pathlib.PurePath(path).as_posix()
    for rel, arrays in JSON_FILE_ID_ARRAYS.items():
        if posix == rel or posix.endswith("/" + rel):
            return arrays
    return {}


def json_skip_keys_for(path):
    """The keys whose values `path` keeps out of the prose scan: the global `JSON_SKIP_KEYS` plus that file's own entry in `JSON_FILE_SKIP_KEYS`, matched on the repo-relative tail whether `path` is relative or absolute."""
    posix = pathlib.PurePath(path).as_posix()
    keys = JSON_SKIP_KEYS
    for rel, extra in JSON_FILE_SKIP_KEYS.items():
        if posix == rel or posix.endswith("/" + rel):
            keys = keys | extra
    return keys


_JSON_KEYED_STRING = re.compile(r'^\s*"((?:[^"\\]|\\.)*)"\s*:\s*"((?:[^"\\]|\\.)*)"\s*,?\s*$')
_JSON_ARRAY_STRING = re.compile(r'^\s*"((?:[^"\\]|\\.)*)"\s*,?\s*$')
_JSON_ARRAY_OPEN = re.compile(r'^\s*"((?:[^"\\]|\\.)*)"\s*:\s*\[\s*$')
_JSON_ARRAY_CLOSE = re.compile(r"^\s*\],?\s*$")


def json_prose_lines(text, markers=DEFAULT_MARKERS, skip_keys=JSON_SKIP_KEYS, id_arrays=None):
    """Prose lines of a `.json` file: PHYSICAL LINE, decoded string VALUES only.

    NOT A PARSED WALK. `json.load` gives no line numbers, so a `Finding` (which is anchored to a line) could not be built from one, and a decoded-string-length measure would let a 380-char value sitting at 300 columns of indentation pass while the file is unreadable as text. R18 measures what a reader of the FILE sees, the same contract `Line.raw` already keeps for every other
    suffix.

    ONE LINE, ONE JSON TOKEN. This repository's `.json` is machine-written
    with `json.dumps(..., indent=2)` (or hand-written to match), so a
    `"key": "value"` pair and an array element each occupy exactly one physical line in practice. A minified or reformatted file degenerates to the file being unreadable as text, which is the same failure mode a minified `.js` file already has against `cstyle_comment_lines`.

    KEYS ARE NEVER PROSE, only the string VALUE beside one is -- catches a key like `"glob": "agent/pr/*.md"` before it is scanned as a sentence. An ARRAY ELEMENT has no key at all: this is the wrapped-prose shape `exempt_why`/`exclude_why`/an array-form `reason` already use, and each element is measured on its own line exactly the way a hand-wrapped paragraph in a `.md` file is.

    AN ARRAY UNDER A SKIP KEY IS SKIPPED WHOLE. The elements of an array whose opening line names a key in `skip_keys` (the global set plus a file's own `JSON_FILE_SKIP_KEYS` entry) are identifiers, so none of them is measured; the `array_key` tracked while scanning decides it. An array named in `id_arrays` (`findings` in the casing baseline) skips only the elements that match its id pattern.
    """
    lines = []
    array_key = None
    for lineno, raw in enumerate(text.splitlines(), start=1):
        opened = _JSON_ARRAY_OPEN.match(raw)
        if opened:
            array_key = opened.group(1)
            continue
        if _JSON_ARRAY_CLOSE.match(raw):
            array_key = None
            continue
        keyed = _JSON_KEYED_STRING.match(raw)
        if keyed:
            key, value = keyed.groups()
            if key in skip_keys:
                continue
        else:
            arrayed = _JSON_ARRAY_STRING.match(raw)
            if not arrayed or array_key in skip_keys:
                continue
            (value,) = arrayed.groups()
            id_shape = (id_arrays or {}).get(array_key)
            if id_shape is not None and id_shape.fullmatch(value):
                continue
        if is_marked(raw, markers) or BAD_EXAMPLE.match(value):
            continue
        try:
            decoded = json.loads('"%s"' % value)
        except ValueError:
            continue
        scrubbed = scrub(decoded).strip()
        if scrubbed:
            lines.append(Line(lineno, raw, scrubbed))
    return lines


def extract(path, text, markers=DEFAULT_MARKERS):
    """Prose lines of one file, dispatched on its suffix.

    A file whose Python will not tokenize falls back to the C-style scanner, which finds nothing, and the CALLER is told: a file that silently extracted nothing is indistinguishable from a clean one, which is the whole vacuity problem in miniature.
    """
    suffix = pathlib.Path(path).suffix
    if suffix in (".md", ".txt"):
        return markdown_lines(text, markers), None
    if suffix == ".py":
        try:
            return python_comment_lines(text, markers), None
        except (tokenize.TokenError, IndentationError, SyntaxError) as exc:
            return [], "%s did not tokenize as Python (%s), so NOTHING was extracted" % (path, exc)
    if suffix == ".json":
        return json_prose_lines(
            text, markers, json_skip_keys_for(path), json_id_arrays_for(path)
        ), None
    return cstyle_comment_lines(text, markers), None


# --------------------------------------------------------------------------- Matching ---------------------------------------------------------------------------


class Finding:
    __slots__ = ("ident", "lineno", "path", "rule", "severity", "snippet", "text")

    def __init__(self, path, lineno, rule, snippet, text, severity, ident=None):
        self.path = path
        self.lineno = lineno
        self.rule = rule
        self.snippet = snippet
        self.text = text
        self.severity = severity
        #: The path the id is keyed on, when it differs from the one a reader opens. See `identity_path`.
        self.ident = ident

    @property
    def fid(self):
        """The stable id: a hash of the PATH, the RULE and the TEXT.

        NOT the line number. See the module header; this is the half that lets a paragraph move without regenerating the whole baseline.

        NOT THE PATH EITHER, when a plan has moved and left a stub. A plan leaves a pointer at every path it moves away from (into `agent/plans/`, then into `_done/` or `_removed/`) so the citations of it keep resolving, and `identity_path` walks those stubs back to the first path. Keying frozen debt on the new spelling would have re-keyed 152 baselined findings into 122 brand-new ones in a change that did not rewrite a single sentence, which is a shrink-only
        baseline reporting a regression it invented.
        """
        digest = hashlib.sha256(
            ("%s\x1f%s\x1f%s" % (self.ident or self.path, self.rule, self.text)).encode(
                "utf-8", "surrogateescape"
            )
        )
        return digest.hexdigest()[:16]

    def render(self):
        return "%s:%d  %s  %s" % (self.path, self.lineno, self.rule, self.snippet)


# R18's abbreviations: a word run immediately before a candidate period that must NOT read as a sentence end -- Latin shorthand (`e.g.`, `i.e.`, `etc.`, `et al.`), honorifics (`Mr.`, `Dr.`, `Prof.`), and reference/unit short forms (`vs.`, `approx.`, `fig.`, `no.`, `vol.`, `p.`/`pp.`). A DECIMAL (`3.14`) or a dotted VERSION (`v1.3.12`) never reaches this list at
# all -- `_sentence_break_offset` below only considers a period a CANDIDATE when it is immediately followed by whitespace or the end of the line, and the period inside either of those is followed by a digit, never a space. The `(?<![A-Za-z0-9])` lookbehind is the word-boundary half: it keeps "no" from matching inside "piano" and "st" from matching inside "last".
_SENTENCE_ABBREVIATION = re.compile(
    r"(?i)(?<![A-Za-z0-9])(?:e\.g|i\.e|etc|et\s+al|vs|approx|fig|no|vol|ch|eq|pp|p|"
    r"inc|ltd|corp|cf|mr|mrs|ms|dr|prof|sr|jr|st)\Z"
)


def _is_genuine_sentence_period(raw, index):
    """Whether `raw[index]` (a `.`) is a genuine sentence-ending period rather than a decimal, a dotted version, an ellipsis or a known abbreviation's own dot.

    Factored out of `_sentence_break_offset` so `_iter_sentence_ends` (the reflow side's break-point walk) tests the exact same definition of "genuine" rather than a second, driftable copy of it -- the two used to disagree, which is how `reflow --write` kept mid-sentence-wrapping a line the R18 checker had already agreed needed no break at all.
    """
    if index > 0 and raw[index - 1] == ".":
        return False  # the second (or later) dot of an ellipsis
    following = raw[index + 1 : index + 2]
    if following and not following.isspace():
        return False  # "3.14", "v1.3.12": a decimal/version dot, never a candidate
    return not _SENTENCE_ABBREVIATION.search(raw[:index])  # "e.g.", "Dr.", "etc." and friends


def _ends_with_sentence_period(raw):
    """Whether `raw` (stripped of trailing whitespace) closes on a genuine sentence-ending period.

    A line that reaches its OWN natural end this way is never an R18 finding, however many interior sentence breaks it also passed up: the floor exists to stop a line being cut off mid-thought, not to force the first available break onto its own line.
    `_is_genuine_sentence_period` still rules out a trailing decimal/version/abbreviation dot, so `v1.3.12` and `etc.` at the tail do not count.
    """
    trimmed = raw.rstrip()
    if not trimmed.endswith("."):
        return False
    return _is_genuine_sentence_period(trimmed, len(trimmed) - 1)


def _sentence_break_offset(raw, limit):
    """The offset of the first GENUINE sentence-ending period in `raw` at or before `limit`, or `None` when there is none.

    R18's floor (see the module header and `.ci/config/prose-style-rules.json`): 768 is where a line is ALLOWED to break, not where it is required to stop, so a line past the limit is only a finding when it ran past a break it could have taken, AND does not itself close on a genuine sentence-ending period. A period only counts when it is immediately followed by whitespace or the end of the line -- which is what excludes a decimal and a
    dotted version number, since the period inside either is followed by a digit -- is not the second dot of an ellipsis, and is not the tail of `_SENTENCE_ABBREVIATION`.

    Scans `raw`, the same untouched line R18 measures, so an offset returned here lines up with the character count the length check already reports; `line.text` (code spans/URLs scrubbed, stripped) has no stable relationship to that count.
    """
    for match in re.finditer(r"\.", raw):
        index = match.start()
        if index > limit:
            break
        if _is_genuine_sentence_period(raw, index):
            return index
    return None


def _iter_sentence_ends(text):
    """Every offset in `text` right after a genuine sentence-ending period and the single space (or end of string) that follows it -- the only points `_wrap_at_sentences` is allowed to break a line at.

    No `limit` cutoff, unlike `_sentence_break_offset`: this walks the whole joined paragraph once, since the reflow packer below needs every break in the text, not just whether one exists before some floor.
    """
    for match in re.finditer(r"\.", text):
        index = match.start()
        if _is_genuine_sentence_period(text, index):
            following = text[index + 1 : index + 2]
            yield index + 2 if following else index + 1


def _wrap_at_sentences(text, width):
    """`text` packed into lines of at most `width` characters, breaking ONLY right after a genuine sentence-ending period -- never mid-sentence, and never at a plain word boundary.

    This is `_join_and_wrap`'s width-exceeded path, and it exists because `textwrap.wrap`'s ordinary word-boundary wrapping reintroduced exactly the defect `7a13350d5` removed from the R18 CHECK side: an "arbitrary mid-thought split on a genuinely continuous single-clause explanation with nowhere sane to break". A period-free paragraph -- one continuous clause -- is returned as ONE
    line here regardless of how far past `width` it runs, matching `_sentence_break_offset`'s own "never flagged, however long it runs" contract exactly, so the tool that FIXES a line and the rule that CHECKS it agree about where a break is allowed.

    Sentences are packed greedily: as many whole sentences as fit accumulate onto one line, and a sentence that alone exceeds `width` becomes its own over-width line rather than being split.
    """
    ends = list(_iter_sentence_ends(text))
    if not ends:
        return [text]
    segments = []
    prev = 0
    for end in ends:
        segments.append(text[prev:end].rstrip())
        prev = end
    tail = text[prev:].strip()
    if tail:
        segments.append(tail)
    lines = []
    current = ""
    for segment in segments:
        candidate = "%s %s" % (current, segment) if current else segment
        if current and len(candidate) > width:
            lines.append(current)
            current = segment
        else:
            current = candidate
    if current:
        lines.append(current)
    return lines


def lint_line(line, rules, scope, max_len):
    """Every rule that fires on ONE extracted line.

    An EXCEPTION on a rule suppresses that rule for the whole line, which is what makes `My mistake; the fix is on the way.` legal under R2 while `My branch is ready.` is not.
    """
    hits = []
    for rule in rules:
        if not rule.applies_to(scope):
            continue
        if rule.detection == "measured":
            # A table row and a record's `Touched:` list are single-line by grammar: a table cannot wrap a row and the plan-record parser reads only the first line of a `Touched:` value, so the width limit has nothing to fold.
            if TABLE_ROW.match(line.raw) or line.raw.startswith(MACHINE_LIST_KEYS):
                continue
            if (
                max_len is not None
                and len(line.raw) > max_len
                and not _ends_with_sentence_period(line.raw)
            ):
                # 768 is a FLOOR, not a ceiling (see `_sentence_break_offset`): a line past it is only a finding when a genuine sentence-ending period sat at or before the floor and the line ran past it anyway. A line with no such break -- one continuous clause with nowhere sane to stop -- is not flagged regardless of how long it runs.
                # Nor is a line that reaches ITS OWN end on a genuine period: several whole sentences merged onto one long line are exactly the shape this floor is meant to allow, not the shape it exists to catch.
                break_at = _sentence_break_offset(line.raw, max_len)
                if break_at is not None:
                    hits.append(
                        (
                            rule,
                            "line is %d characters; a sentence break was available at %d, at or before the %d floor"
                            % (len(line.raw), break_at, max_len),
                        )
                    )
            continue
        if not rule.patterns:
            continue
        if any(exc.search(line.text) for exc in rule.exceptions):
            continue
        for pattern in rule.patterns:
            found = pattern.search(line.text)
            if found:
                hits.append((rule, found.group(0)))
                break
    return hits


#: The three lines a plan stub carries, matched as a prefix so a whole plan is
#: never read to answer the question. `plan_lifecycle` owns the grammar and this
#: module does not import it: prose_style is the one gate the pre-edit hook runs
#: on every write, and an import graph that reaches git and the config loader for
#: a five-line header would be paid on every keystroke.
_STUB_HEAD_RE = re.compile(
    r"\AStatus:[ \t]*moved[ \t]*$.*?^Moved-To:[ \t]*(\S+)[ \t]*$",
    re.MULTILINE | re.DOTALL,
)
_PLAN_MOVED_RE = re.compile(r"\Aagent/plans/(_done/|_removed/)?(PLAN-[^/]+\.md)\Z")


def _stub_origins(rel):
    """Where a stub pointing at `rel` can stand, nearest first.

    Two moves exist and both leave a stub at the path they left. `check_plan_folders --move` takes `agent/plans/PLAN-x.md` into `_done/` or `_removed/` and stubs `agent/plans/PLAN-x.md`; the earlier migration took `agent/PLAN-x.md` into `agent/plans/**` and stubbed `agent/PLAN-x.md`.
    """
    match = _PLAN_MOVED_RE.match(rel)
    if not match:
        return ()
    name = match.group(2)
    if match.group(1):
        return ("agent/plans/%s" % name, "agent/%s" % name)
    return ("agent/%s" % name,)


def _stub_points_at(root, stub_rel, rel):
    try:
        with open(pathlib.Path(root) / stub_rel, "rb") as handle:
            head = handle.read(1024).decode("utf-8", "replace")
    except OSError:
        return False
    body = head.split("\n", 1)[-1] if head.startswith("#") else head
    found = _STUB_HEAD_RE.search(body)
    return found is not None and found.group(1) == rel


def identity_path(root, rel):
    """The path frozen debt about `rel` is keyed on: the path it had before it first moved, or `rel`.

    A plan leaves a stub at every path it moves away from. Nothing about the DOCUMENT changes, so nothing about its findings should: keying the baseline on the new spelling turns every frozen finding in every moved plan into an orphan and a matching brand-new violation on the same day, in a change that rewrote no prose at all.

    The chain is walked back stub by stub (`_done/PLAN-x.md` <- `plans/PLAN-x.md` <- `agent/PLAN-x.md`), so a plan that has moved twice still answers to its first path. Each stub is READ and required to point at the path it is being asked about, so a file that merely shares a basename proves nothing.
    """
    seen = {rel}
    current = rel
    while True:
        for origin in _stub_origins(current):
            if origin not in seen and _stub_points_at(root, origin, current):
                seen.add(origin)
                current = origin
                break
        else:
            return current


def lint_text(path, text, rules, globals_, scope=None, lines=None, note=None):
    """Findings for one document. Returns `(findings, note)`.

    `note` is not None when extraction could not be trusted, and the caller must treat it as UNCHECKED rather than folding it into a pass. A caller that already ran `extract` passes its `lines` and `note`, so a file is extracted once.
    """
    markers = tuple(globals_.get("ignore_markers") or DEFAULT_MARKERS)
    max_len = globals_.get("max_line_length")
    if scope is None:
        scope = SCOPE_BY_SUFFIX.get(pathlib.Path(path).suffix, "markdown")
    rules = rules_for_path(path, rules, globals_)
    if lines is None:
        lines, note = extract(path, text, markers)
    findings = []
    for line in lines:
        for rule, snippet in lint_line(line, rules, scope, max_len):
            findings.append(Finding(path, line.lineno, rule.id, snippet, line.text, rule.severity))
    # R19 (under-wrap): a CROSS-LINE check, so it cannot live in `lint_line`'s per-line loop above -- a second pass over the whole document instead.
    for rule in rules:
        if rule.detection == "underwrap" and rule.applies_to(scope) and max_len:
            findings.extend(underwrap_findings(path, text, rule, scope, max_len))
    return findings, note


def lint_message(text, rules, globals_, scope):
    """Findings for a MESSAGE rather than a file: a commit body, a PR body, an edit.

    Scoped by the caller, because a commit message and an Edit's new content are the same bytes to this function and different things to R11.
    """
    markers = tuple(globals_.get("ignore_markers") or DEFAULT_MARKERS)
    max_len = globals_.get("max_line_length")
    findings = []
    for line in markdown_lines(text, markers):
        for rule, snippet in lint_line(line, rules, scope, max_len):
            findings.append(
                Finding("<message>", line.lineno, rule.id, snippet, line.text, rule.severity)
            )
    # R19 (under-wrap): see lint_text's identical second pass. A message is always markdown-shaped text (commit/PR body), never `comment` scope.
    for rule in rules:
        if rule.detection == "underwrap" and rule.applies_to(scope) and max_len:
            findings.extend(underwrap_findings("<message>", text, rule, scope, max_len))
    return findings


# --------------------------------------------------------------------------- Discovery ---------------------------------------------------------------------------


# Submodules whose files are part of the corpus (see tracked_files).
SCANNED_SUBMODULES = ("private/ai-lab",)


def tracked_files(root):
    """Every path git TRACKS under `root`, repo-relative, present on disk.

    GIT, NOT A FILESYSTEM WALK, and the reason is the artifact this gate writes. `.ci/config/prose-style-baseline.json` is COMMITTED and SHRINK-ONLY, so every path in it must exist in a fresh checkout. A walk enumerates whatever the machine happens to hold -- a gitignored scratch directory, a file not yet added, a peer's stale worktree -- and `--write-baseline` then freezes rows CI
    is structurally incapable of satisfying. 944aa6210 is the receipt: six precompact-facts entries, ignored by a gitignore of a bare star, reded CI with "6 baselined finding(s) no longer fire".

    TRACKED, NOT MERELY NOT-IGNORED. `dead_python.py:249` adds `--others --exclude-standard` and is right to: a reachability scan that could not see a brand-new module would call it dead. Here the claim is about what the repository SHIPS, and an untracked-but-unignored file is the same contamination as an ignored one -- it is on one disk and in no checkout.

    REFUSES RATHER THAN RETURNING NOTHING, which is what `plant_proofs.py:867-877`, `python_env_registry.py:345-355` and `check_language_policy.py:235-241` all do at this exact call. An empty corpus and a clean tree are indistinguishable by exit code, and only one is good news.

    `existing=True` drops index entries whose file is gone -- gitx TRAP 1's
    second half. A file removed with `rm` rather than `git rm` would otherwise arrive here, fail to open, and land in the UNCHECKED list that `run_check` treats as a failure.
    """
    if not gitx.is_work_tree(root):
        msg = (
            "%s is not a git checkout, so the tracked corpus this gate is built on cannot be "
            "enumerated. Reporting zero files would report zero INPUTS, which reads exactly "
            "like a clean tree." % root
        )
        raise RuleError(msg)
    files = gitx.ls_files(root=root, existing=True)
    # The root's `git ls-files` stops at a gitlink, so each scanned submodule's own tracked files are listed from inside it. A submodule that is not checked out contributes nothing.
    for sub in SCANNED_SUBMODULES:
        sub_root = pathlib.Path(root) / sub
        if (sub_root / ".git").exists():
            files += [sub + "/" + f for f in gitx.ls_files(root=sub_root, existing=True)]
    return files


def unlisted_submodules(root):
    """The scanned submodules this checkout does not hold, as path prefixes. The GitHub content job skips private/ai-lab, so its 146 baselined findings read as fixed there and the job went red (2026-12-24): a row under such a prefix was not looked at, which is no verdict on it."""
    return tuple(
        sub + "/" for sub in SCANNED_SUBMODULES if not (pathlib.Path(root) / sub / ".git").exists()
    )


def under_excluded_dir(rel, skip):
    """Does any ANCESTOR directory of `rel` appear in `skip`?

    BOTH SPELLINGS, because `exclude_dirs` has always carried both and the walk this replaces honoured both: a BARE NAME prunes at every depth, a repo-relative PATH prunes once. Dropping the bare-name arm is not a tidy-up, it is a corpus change -- `build` alone admits the tracked modules under `.ci/rediacc_ci/build/`, `private` admits `.ci/rediacc_ci/private/`.

    A FILE is never matched, only its ancestors, so a tracked `docs/build.md` survives an entry of `build`.
    """
    parts = rel.split("/")
    for index in range(len(parts) - 1):
        if parts[index] in skip or "/".join(parts[: index + 1]) in skip:
            return True
    return False


def discover(root, globals_, subtrees=None):
    """Every TRACKED file the globals admit, sorted.

    EXPLICIT TARGETS DO NOT COME THROUGH HERE, and that is the distinction this
    function exists on one side of. `run_check` and `run_reflow` both spell it
    `targets or discover(...)`: a path named on the command line is scanned whatever git thinks of it, because the caller named it and a file being written for the first time is untracked by definition. Only the BROAD sweep -- the default `check`, and every `--write-baseline` -- is narrowed to what git tracks, because only the broad sweep writes the committed baseline.

    SORTED, NOT READDIR ORDER. `check_content_quality.py` records measuring the same thing on this tree: raw `find` is not lexicographic here, so an unsorted walk makes the output depend on filesystem state rather than on repository content, and two runs on two machines disagree for no reason a reader can act on. git's own order is not this order either, so the sort stays.
    """
    prefixes = tuple(str(s).rstrip("/") + "/" for s in (subtrees or ()))
    out = []
    for path in tracked_files(root):
        rel = path.replace(os.sep, "/")
        if not admitted(rel, globals_):
            continue
        if prefixes and not rel.startswith(prefixes):
            continue
        out.append(rel)
    return sorted(set(out))


def admitted(rel, globals_):
    """Is this repo-relative path inside the corpus the rules file declares (`include` minus `exclude_dirs`)?

    Asked of the broad sweep AND of every explicit target. A target skips only the git-tracked filter, never the scope: `check .ci/scripts/test/run-account-e2e.sh` once ran a `.sh` file (out of scope by the rules file's decision) through the C-style extractor and reported R19 on shell assignments the full gate never scans (#b665dbcd).
    """
    rel = rel.replace(os.sep, "/")
    patterns = tuple(globals_.get("include") or ())
    if not any(fnmatch.fnmatchcase(rel, pat) for pat in patterns):
        return False
    return not under_excluded_dir(rel, set(globals_.get("exclude_dirs") or ()))


def read_text(path):
    return pathlib.Path(path).read_text(encoding="utf-8", errors="surrogateescape")


def exemptions(globals_):
    """`[(glob, reason)]`, refusing any entry without a `BLOCKER:` reason.

    THE REFUSAL IS THE FEATURE. `docs/agent-reference/suppressions.md` requires a `BLOCKER:` on every allowlist entry in this tree, and an exemption mechanism that accepted a bare glob would be the one place that rule was not enforced by anything. A reason nobody had to type is a reason nobody will check.
    """
    out = []
    for entry in globals_.get("exempt_paths") or ():
        raw = entry.get("reason", "")
        # A REASON MAY BE AN ARRAY OF LINES, the same shape `exempt_why` and `exclude_why` already use elsewhere in this file. .json carries no R18 line-length check of its own -- it is absent from `include` -- so a reason long enough to need wrapping has nowhere else to be wrapped. Joined with a space, it reads as the one sentence it is.
        reason = " ".join(raw) if isinstance(raw, list) else raw
        if not reason.startswith("BLOCKER:"):
            msg = "exempt_paths entry %r carries no BLOCKER: reason" % entry.get("glob")
            raise RuleError(msg)
        out.append((entry["glob"], reason))
    return out


def exempt_for(rel, exempts):
    """The reason `rel` is exempt, or None.

    SEGMENT BY SEGMENT, NOT `fnmatch` OVER THE WHOLE PATH. `fnmatch`'s `*` crosses `/` -- `agent/*/STATE.md` would match `agent/archive/x/y/STATE.md` under it -- so an exemption written to cover one directory level silently covers every level below it. An exemption that is wider than its author believes is the shape this whole mechanism exists to keep visible, so the glob is
    matched the way a reader reads it: one segment at a time (`*` is exactly one segment, `**` zero or more).
    """
    parts = rel.replace(os.sep, "/").split("/")
    for glob, reason in exempts:
        if _segments_match(parts, glob.split("/")):
            return reason
    return None


def _segments_match(parts, wanted):
    """`*` and every other pattern segment match exactly ONE path segment; `**` matches zero or more.

    Measured 2026-10-08: with equal depths required, `agent/reviews/**` covered only `agent/reviews/<file>` and missed every record under `agent/reviews/<branch>/`, so a machine-written review quoting a second-person pronoun reddened the gate the exemption exists to quiet.
    """
    if not wanted:
        return not parts
    head, rest = wanted[0], wanted[1:]
    if head == "**":
        return any(_segments_match(parts[i:], rest) for i in range(len(parts) + 1))
    return bool(parts) and fnmatch.fnmatchcase(parts[0], head) and _segments_match(parts[1:], rest)


# --------------------------------------------------------------------------- Reflow ---------------------------------------------------------------------------

# A line that starts a structure reflow must not join into a paragraph. Reflow touches exactly one thing: a run of consecutive plain prose lines.
REFLOW_STOP = (
    FENCE,
    ATX_HEADING,
    RULE_LINE,
    TABLE_RULE,
    TABLE_ROW,
    LINK_DEF,
    BLOCKQUOTE,
    INDENT_CODE,
    HTML_COMMENT_LINE,
    DOC_HEADER_FIELD,
    HTML_BLOCK_TAG,
)
LIST_ITEM = re.compile(r"^\s*(?:[-*+]\s|\d+[.)]\s)")


def markdown_segments(text):
    """Yield `("raw", lineno, line)` for a structural line, or `("para", start_lineno, [lines])` for a run of joinable plain-prose lines.

    THE SINGLE SOURCE OF TRUTH FOR A MARKDOWN PARAGRAPH BOUNDARY, factored out of `reflow_markdown`'s own loop so `underwrap_findings` (R19) consumes the IDENTICAL boundary logic instead of a second, driftable copy of it. This is a mechanical extraction, not a rewrite: every branch below is the same branch `reflow_markdown` always had, just yielding instead of appending to a shared
    `out` list. `test_reflow*` (which exercises `reflow_markdown`, now a thin consumer of this generator) is what proves the extraction changed nothing.
    """
    buffer = []
    start = None
    in_fence = None
    in_frontmatter = False
    for index, raw in enumerate(text.splitlines()):
        lineno = index + 1
        if index == 0 and raw.strip() == "---":
            in_frontmatter = True
            yield "raw", lineno, raw
            continue
        if in_frontmatter:
            yield "raw", lineno, raw
            if raw.strip() in ("---", "..."):
                in_frontmatter = False
            continue
        fence = FENCE.match(raw)
        if in_fence is not None:
            yield "raw", lineno, raw
            if fence and fence.group(1)[0] == in_fence[0] and len(fence.group(1)) >= len(in_fence):
                in_fence = None
            continue
        if fence:
            if buffer:
                yield "para", start, buffer
                buffer = []
            yield "raw", lineno, raw
            in_fence = fence.group(1)
            continue
        if not raw.strip():
            if buffer:
                yield "para", start, buffer
                buffer = []
            yield "raw", lineno, raw
            continue
        # A TAG NAMED INSIDE A CODE SPAN IS PROSE ABOUT HTML, NOT HTML. `HTML_BLOCK_TAG` carries a `.*` prefix so it can catch a tag anywhere on the line, which also makes it fire on a sentence that merely MENTIONS one in backticks -- the mention-versus-target class `docs/ci-overhaul/06-progress.md` already records for six separate guards. The consequence was mild rather than
        # corrupting, since refusing to reflow is the safe direction, but it stranded such a paragraph over the length limit with no tool able to fix it. Matching against the code-span-scrubbed line costs nothing for a real `<details>` block, which carries its tag outside any backticks and still matches.
        if LIST_ITEM.match(raw) or any(
            p.match(raw) for p in REFLOW_STOP if p is not HTML_BLOCK_TAG
        ):
            if buffer:
                yield "para", start, buffer
                buffer = []
            yield "raw", lineno, raw
            continue
        if HTML_BLOCK_TAG.match(INLINE_CODE.sub(" ", raw)):
            if buffer:
                yield "para", start, buffer
                buffer = []
            yield "raw", lineno, raw
            continue
        if not buffer:
            start = lineno
        buffer.append(raw)
    if buffer:
        yield "para", start, buffer


def _join_and_wrap(buffer, width):
    """One joined-then-wrapped paragraph, as the list of output lines it becomes.

    Shared by `reflow_markdown` and `comment_segments`' caller-side wrap step (via the same join-collapse-wrap arithmetic), so a width/whitespace decision made once is made everywhere.
    """
    joined = " ".join(piece.strip() for piece in buffer)
    joined = re.sub(r"\s{2,}", " ", joined).strip()
    if len(joined) <= width:
        return [joined]
    return _wrap_at_sentences(joined, width)


# R19's own constants. Not `globals.max_line_length`-relative in the rules file, because they gate a SHAPE (uniform narrow columns), not a length -- see `_looks_hard_wrapped` for the measurement each one guards.
UNDERWRAP_MIN_LINES = 3
UNDERWRAP_BAND = 20
UNDERWRAP_MAX_RATIO = 0.4


def _looks_hard_wrapped(buffer, width):
    """Whether `buffer` (already known joinable, by construction of the segment generators) is a NARROW HARD-WRAP rather than an ordinary short paragraph -- the R19 heuristic gate from `agent/PLAN-prose-style-under- wrap.md`, measured against a naive "would `_join_and_wrap` change anything" test that fires on 99.99% of this repo's real markdown corpus and is therefore not a debt
    detector at all.

    Four conditions, ALL required:
      1. 3+ lines. A 2-line paragraph almost always just ends there -- a
         short final line is evidence of a sentence ending, not of a
         hard-wrap.
      2. Every line EXCEPT THE LAST sits within a 20-char band of the
         narrowest -- the fixed-column-wrap signature, as opposed to the
         natural variation a real sentence's line breaks have.
      3. That common width is at or under 40% of `width` -- a paragraph
         already wrapped near the limit is not under-wrapped even if one
         more word would technically fit.
      4. `_join_and_wrap` on the buffer actually produces FEWER lines than
         it started with -- the same real join-feasibility test
         `reflow_markdown` performs, so a paragraph whose next line
         genuinely would not fit is correctly excluded.
    """
    if len(buffer) < UNDERWRAP_MIN_LINES:
        return False
    body_lines = buffer[:-1]
    lengths = [len(line) for line in body_lines]
    if max(lengths) - min(lengths) > UNDERWRAP_BAND:
        return False
    if max(lengths) > width * UNDERWRAP_MAX_RATIO:
        return False
    return len(_join_and_wrap(buffer, width)) < len(buffer)


def underwrap_findings(path, text, rule, scope, max_len):
    """R19's findings for one document or message: a hard-wrapped paragraph that should have used more of the available width.

    Reuses `markdown_segments`/`comment_segments` for boundaries -- the SAME generators `reflow_markdown`/`reflow_comments` use to actually fix the paragraphs this rule flags, so detection and remedy agree by construction about what one paragraph is. `Finding.text` is the whole paragraph joined by `\\n`, not a single line, so rewriting ANY line inside it re-keys the baseline entry
    -- exactly the "a rewrite is when a human looks again" contract every other multi-line Finding in this module already uses.
    """
    findings = []
    if scope in ("markdown", "pr", "commit"):
        for kind, start, payload in markdown_segments(text):
            if kind != "para":
                continue
            if _looks_hard_wrapped(payload, max_len):
                findings.append(
                    Finding(
                        path, start, rule.id, payload[0][:80], "\n".join(payload), rule.severity
                    )
                )
    elif scope == "comment":
        # `comment` scope only ever reaches here from `lint_text` (a real file); `lint_message` never carries it, since a commit/PR body is markdown-shaped text, not source code.
        suffix = pathlib.Path(path).suffix
        for item in comment_segments(text, suffix):
            if item[0] != "para":
                continue
            _, start, indent, marker, payload, open_delim, close_delim = item
            avail = max(
                max_len
                - len(_comment_prefix(indent, marker))
                - _delimiter_reserve(open_delim, close_delim),
                20,
            )
            if _looks_hard_wrapped(payload, avail):
                findings.append(
                    Finding(
                        path, start, rule.id, payload[0][:80], "\n".join(payload), rule.severity
                    )
                )
    return findings


def reflow_markdown(text, width):
    """Join hard-wrapped prose paragraphs to one line, then wrap at `width`.

    IDEMPOTENT BY CONSTRUCTION, and that is a property rather than a hope: the output of a join-then-wrap is a paragraph whose lines are all at or under `width`, and joining those again reproduces the same string before the same wrap. `test_reflow_is_idempotent` drives it rather than trusting the argument.

    WHAT IT REFUSES TO TOUCH: fences, headings, tables, blockquotes, indented code, link definitions and LIST ITEMS. A list item's wrapped continuation lines carry indentation that is part of the structure, and a joiner that did not know the difference would flatten a nested list into a paragraph. The conservative choice loses some reflow and cannot corrupt a document.
    """
    out = []
    for kind, _start, payload in markdown_segments(text):
        if kind == "raw":
            out.append(payload)
        else:
            # A PARAGRAPH KEEPS ITS OWN LEFT MARGIN, and losing it is how the paragraph above stopped being true of the code beneath it. `_join_and_wrap` strips every piece before joining, which is right for the words and wrong for the column they start in, so an indented list CONTINUATION came back at column 0 and detached itself from the item it belongs to. Measured 2026-09-17
            # across the markdown this session had already rewritten: 95 such lines across 7 files, reported by the operator from the rendered result rather than caught here. The stop list protects the `-` line itself; nothing protected the lines beneath it. The width shrinks by the indent so the reflowed lines still end inside the limit once the margin is put back.
            indent = payload[0][: len(payload[0]) - len(payload[0].lstrip(" \t"))]
            out.extend(indent + piece for piece in _join_and_wrap(payload, width - len(indent)))
    trailing = "\n" if text.endswith("\n") else ""
    return "\n".join(out) + trailing


# --------------------------------------------------------------------------- Baseline ---------------------------------------------------------------------------


def load_baseline(root):
    """The frozen ids, as `{id: (path, rule)}`, or None when there is no baseline.

    THE FILE IS GROUPED BY PATH AND CARRIES IDS ONLY, and the reason is a measured one rather than tidiness. The first cut stored one flat record per finding
    with its text, and produced a 2.3 MB file against a repository whose largest
    data file is a 620 KB lockfile. A baseline nobody can open in a diff is a baseline that gets regenerated wholesale, which is precisely the failure the stable-id design exists to prevent. Grouped, ids only, it is an order of magnitude smaller and it READS: a reader sees which files carry debt and under which rule, which is the question anyone opening it has.
    """
    path = pathlib.Path(root) / BASELINE_FILE
    if not path.is_file():
        return None
    doc = json.loads(path.read_text(encoding="utf-8"))
    out = {}
    for rel, by_rule in (doc.get("findings") or {}).items():
        for rule, ids in by_rule.items():
            for fid in ids:
                out[fid] = (rel, rule)
    return out


def write_baseline(root, findings, previous):
    """Write the baseline, refusing a drain that ADDED anything.

    THE COMPOSITION TRAP, which a size comparison does not catch. A drain here can print `2,189 -> 2,160` and go green while the two sets differ by thirty removed and ONE added -- a fresh violation, made in the same hour, silently enshrined. So the ADDED side is diffed and must be empty. Baselining a new finding is still possible; it takes `--accept-new`, at the command line, where
    it is a decision somebody typed.
    """
    entries = {f.fid: f for f in findings}
    added = sorted(set(entries) - set(previous or {}))
    _write_rows(root, {fid: (f.path, f.rule) for fid, f in entries.items()})
    return added


def drain_baseline(root, previous, still_firing):
    """Remove the rows of `previous` that no longer fire, and add NOTHING. Returns `(drained, added)`.

    THE ADD REFUSAL IS `shrink_only`'s, NOT A SECOND COPY OF IT. The kept set is `_drain_rows`' filter of `previous`, and before anything is written it goes through the same `baseline_additions` and `write_verdict` that python_env_registry, python_types, plant_proofs and tree_shape use. A non-empty `added` means the write was REFUSED and the file is untouched, so a regression in the filter that let a current finding in is caught
    here rather than enshrined, which is the composition trap `write_baseline` exists to refuse.
    A kept row is written back with the path and rule it was stored under, so a drain never re-keys or relocates the rows it keeps.
    """
    unseen = unlisted_submodules(root)
    unread = {fid for fid, (path, _rule) in previous.items() if path.startswith(unseen)}
    kept = _drain_rows(previous, set(still_firing) | unread)
    added = shrink_only.baseline_additions(list(previous), list(kept))
    if shrink_only.write_verdict(baseline_exists=True, first_seed=False, additions=added):
        return [], added
    drained = sorted(fid for fid in previous if fid not in kept)
    _write_rows(root, kept)
    return drained, added


def _drain_rows(previous, still_firing):
    """The rows of `previous` a drain keeps: those still firing, as `{fid: (path, rule)}`. The current findings are a membership test only."""
    return {fid: row for fid, row in previous.items() if fid in still_firing}


def _write_rows(root, rows):
    """Serialize `{fid: (path, rule)}` as the grouped baseline file."""
    path = pathlib.Path(root) / BASELINE_FILE
    grouped = {}
    # DEDUPED BY fid, THE SAME WAY `entries`/`count` ARE. `fid` hashes (path, rule, text) and not the line number, so the identical template string flagged on two physical lines of one file collapses to one entry in `findings` -- and `by_rule` must collapse it the same way, or its sum drifts from `count` by exactly the number of such repeats. Measured live: 8 repeated (path, rule,
    # text) triples inflated the sum by 11 before this fix.
    by_rule = {}
    for fid, (rel, rule) in rows.items():
        grouped.setdefault(rel, {}).setdefault(rule, set()).add(fid)
        by_rule[rule] = by_rule.get(rule, 0) + 1
    doc = {
        "why": [
            "Frozen prose-style debt. SHRINK-ONLY: a new finding fails the gate and does NOT",
            "belong here. Drain with `check_prose_style.py check --drain` after fixing",
            "something, never to make a red go away. `--drain` only removes rows.",
            "",
            "Ids are a hash of (path, rule, finding text). NOT the line number: a line number",
            "churns when a paragraph moves above it, and a baseline that churns gets",
            "regenerated wholesale, which re-absorbs every fresh finding made that hour. The",
            "price is that a REWRITE re-keys an entry, and that is the right price: a rewrite",
            "is exactly when a human should look at the line again. When a re-key happens,",
            "`--drain` drops the old id and the new one fails as NEW, which is the look.",
            "",
            "`--write-baseline` REFUSES a drain whose ADDED side is non-empty, because a total",
            "that shrank by 29 can still hide one brand-new violation. Comparing sizes is not",
            "the same claim as diffing the sets.",
        ],
        "count": len(rows),
        "files": len(grouped),
        "by_rule": dict(sorted(by_rule.items())),
        "findings": {
            rel: {rule: sorted(ids) for rule, ids in sorted(rules.items())}
            for rel, rules in sorted(grouped.items())
        },
    }
    path.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")


# --------------------------------------------------------------------------- The gate ---------------------------------------------------------------------------


def _shape(globals_, rules, files, prose_lines):
    advisory = [r.id for r in rules if r.advisory]
    undetectable = sum(1 for r in rules for e in r.examples if e.get("expect") == "undetected")
    return (
        "%d file(s), %d prose line(s), %d rule(s) loaded, %d advisory (%s), "
        "%d example(s) declared beyond mechanical detection, limit %d chars"
        % (
            files,
            prose_lines,
            len(rules),
            len(advisory),
            ",".join(advisory) or "none",
            undetectable,
            globals_.get("max_line_length", 0),
        )
    )


# THE PER-FILE CACHE (PLAN-two-track-merge-dev S1). A file's findings depend only on its path, its text, the rules and globals, and this linter's own source, so a file whose text hash and context hash match its entry reuses the stored line count, note and findings. identity_path, exemptions, the per-suffix floors and the baseline comparison are recomputed every run; --write-baseline and --drain reuse no cached finding (every file is linted fresh), though a targeted run still reads the cache to merge its fresh entries into the rest.
CACHE_RELPATH = pathlib.PurePosixPath(".ci/cache/prose-style/files-v1.json")


def _rule_fingerprint(rule):
    """Every slot of a loaded rule, compiled patterns read back as their source, so two rule sets hash alike only when they lint alike."""
    out = []
    for name in sorted(Rule.__slots__):
        value = getattr(rule, name, None)
        if isinstance(value, (list, tuple)):
            value = [getattr(v, "pattern", v) for v in value]
        out.append((name, getattr(value, "pattern", value)))
    return out


def cache_context(globals_, rules):
    """The hash every entry is keyed under: the rules run_check was handed (a caller may lint with rules no file holds), the globals, and the source of this module and the check entry."""
    h = hashlib.sha256(b"prose-style-cache-v1\0")
    h.update(
        json.dumps([_rule_fingerprint(r) for r in rules], sort_keys=True, default=str).encode()
    )
    ci = pathlib.Path(__file__).resolve().parents[2]
    for rel in ("rediacc_ci/quality/prose_style.py", "scripts/quality/check_prose_style.py"):
        source = ci / rel
        h.update(rel.encode() + b"\0" + (source.read_bytes() if source.is_file() else b"missing"))
    h.update(json.dumps(globals_, sort_keys=True, default=str).encode())
    return h.hexdigest()


def load_cache(root, context):
    try:
        doc = json.loads((pathlib.Path(root) / CACHE_RELPATH).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    if (
        not isinstance(doc, dict)
        or doc.get("context") != context
        or not isinstance(doc.get("files"), dict)
    ):
        return {}
    return doc["files"]


def save_cache(root, context, files):
    target = pathlib.Path(root) / CACHE_RELPATH
    try:
        target.parent.mkdir(parents=True, exist_ok=True)
        tmp = target.with_suffix(".tmp")
        tmp.write_text(json.dumps({"context": context, "files": files}), encoding="utf-8")
        tmp.replace(target)
    except OSError as exc:
        log.info("prose-style cache not written (%s); the next run is cold" % exc)


def _cache_entry_ok(entry):
    """A stored entry is reused only when every field has the shape run_check wrote; anything else is a miss and the file is linted again."""
    if not {"lines", "note", "findings"} <= entry.keys():
        return False
    lines, note, found = entry["lines"], entry["note"], entry["findings"]
    if type(lines) is not int or lines < 0 or not (note is None or isinstance(note, str)):
        return False
    if not isinstance(found, list):
        return False
    return all(
        isinstance(f, list)
        and len(f) == 5
        and type(f[0]) is int
        and all(isinstance(v, str) for v in f[1:])
        for f in found
    )


def run_check(
    root,
    globals_,
    rules,
    targets,
    *,
    write_baseline=False,
    accept_new=False,
    as_json=False,
    drain=False,
):
    """The `check` subcommand. Returns an exit code.

    ZERO SCANNED FILES IS A FAILURE. So is zero extracted prose lines across a non-empty file set: the second one is the extractor breaking rather than the glob, and both look like a clean tree from the outside.
    """
    # TARGETS BYPASS THE GIT-TRACKED FILTER DELIBERATELY. A path named on the command line is scanned whether or not git tracks it; only the broad sweep is narrowed to tracked files. The corpus SCOPE still applies to both, and a named path outside it is reported, not scanned.
    try:
        files = discover(root, globals_) if not targets else []
    except RuleError as exc:
        log.error(str(exc))
        return 1
    if targets:
        outside = [
            t
            for t in targets
            if not admitted(os.path.relpath(t, root) if os.path.isabs(t) else t, globals_)
        ]
        files = [t for t in targets if t not in outside]
        for t in outside:
            log.info(
                "%s is outside the prose corpus (globals.include / exclude_dirs in %s); not scanned"
                % (t, RULES_FILE)
            )
        if not files:
            return 0
    if not files:
        log.error(
            "VACUOUS: zero files matched. This gate is not seeing the tree, and its green "
            "would mean nothing. Check `globals.include` in %s." % RULES_FILE
        )
        return 1

    exempts = exemptions(globals_)
    findings: list[Finding] = []
    notes = []
    exempted = {}
    prose_lines = 0
    # PER-SUFFIX, BECAUSE AN AGGREGATE FLOOR CANNOT SEE ONE EXTRACTOR DIE. Measured 2026-09-17 the corpus splits .md 98,163 / .py 57,294 / .ts 35,194 / .json 10,548 / .js 2,562 / .cjs 1,096 / .tsx 534 / .mjs 351, so the whole `.py` extractor could return nothing and the total would still read 148,000 and pass. `check-shape-duplication.ts` learned this first and fixed it the same
    # way, after a family fell to one tracked file while the gate printed a confident tick; this is that lesson reaching the gate whose own two scanners had already disagreed about docstrings once.
    per_suffix_lines = collections.Counter()
    per_suffix_files = collections.Counter()
    per_suffix_noted = collections.Counter()
    context = cache_context(globals_, rules)
    cold = write_baseline or drain
    cache = {} if cold else load_cache(root, context)
    fresh = {}
    for rel in files:
        full = pathlib.Path(root) / rel
        try:
            text = read_text(full)
        except OSError as exc:
            notes.append("%s could not be read (%s), so it went UNCHECKED" % (rel, exc))
            continue
        digest = hashlib.sha256(text.encode("utf-8", "surrogatepass")).hexdigest()
        hit = cache.get(rel)
        got = None
        if isinstance(hit, dict) and hit.get("sha") == digest and _cache_entry_ok(hit):
            n_lines, note = hit["lines"], hit["note"]
            got = [Finding(rel, *f) for f in hit["findings"]]
        if got is None:
            markers = tuple(globals_.get("ignore_markers") or DEFAULT_MARKERS)
            lines, note = extract(rel, text, markers)
            n_lines = len(lines)
            got, _ = lint_text(rel, text, rules, globals_, lines=lines, note=note)
        fresh[rel] = {
            "sha": digest,
            "lines": n_lines,
            "note": note,
            "findings": [[f.lineno, f.rule, f.snippet, f.text, f.severity] for f in got],
        }
        prose_lines += n_lines
        suffix = pathlib.Path(rel).suffix
        per_suffix_files[suffix] += 1
        per_suffix_lines[suffix] += n_lines
        if note:
            notes.append(note)
            per_suffix_noted[suffix] += 1
        stable = identity_path(root, rel)
        if stable != rel:
            for finding in got:
                finding.ident = stable
        reason = exempt_for(rel, exempts)
        if reason is not None:
            # EXEMPT, AND COUNTED. The file is still read and still linted; only the VERDICT is suppressed, so the number below is real rather than an absence. A quiet exemption is how a gate stops meaning what its name says.
            if got:
                exempted.setdefault(reason, []).append((rel, len(got)))
            continue
        findings.extend(got)

    # A full sweep saves exactly what it saw (a deleted file leaves the cache); a run on named files merges into what is there.
    save_cache(root, context, fresh if not targets else {**load_cache(root, context), **fresh})

    if prose_lines == 0:
        log.error(
            "VACUOUS: %d file(s) scanned and ZERO prose lines extracted. The extractor is "
            "throwing everything away, which is indistinguishable from a clean tree by exit "
            "code alone." % len(files)
        )
        return 1

    # THE SAME QUESTION ASKED PER SUFFIX. A suffix contributing files and no prose at all is one extractor that stopped working, and the aggregate above is far too coarse to notice.
    #
    # EXCLUDING A SUFFIX WHOSE ZERO IS ALREADY EXPLAINED, and this exclusion is what a real regression proved necessary rather than a hypothetical. A lone `.py` file that fails to tokenize legitimately extracts zero lines, and that failure already has its own more-specific report a few lines down ("N file(s) went UNCHECKED"). Without this exclusion that ALREADY-SURFACED per-file
    # failure double-fired as a false "dead extractor" for the whole suffix, and it did so FIRST, so the real UNCHECKED message never printed -- caught by `test_an_unreadable_file_is_unchecked_not_clean`, not by review.
    dead = sorted(
        sfx
        for sfx, n in per_suffix_files.items()
        if n and per_suffix_lines[sfx] == 0 and per_suffix_noted[sfx] < n
    )
    if dead:
        log.error(
            "VACUOUS PER SUFFIX: %s contributed files but ZERO prose lines. The aggregate floor "
            "passed on %d line(s) from the other suffixes, which is exactly how one dead "
            "extractor hides behind a healthy corpus."
            % (
                ", ".join("%s (%d file(s))" % (s, per_suffix_files[s]) for s in dead),
                prose_lines,
            )
        )
        return 1

    previous = load_baseline(root)

    if drain:
        if write_baseline or accept_new:
            log.error(
                "--drain only removes rows; it does not combine with --write-baseline or --accept-new."
            )
            return 1
        if previous is None:
            log.error("--drain needs an existing baseline; there is none at %s." % BASELINE_FILE)
            return 1
        # THE SAME SCOPE RULE AS THE STALE REPORT BELOW. A named-file drain may only drop rows of the named files; the rest of the tree was not scanned, so its rows' absence from `findings` says nothing about them.
        scope = set(files) if targets else None
        still_firing = {f.fid for f in findings} | {
            fid for fid, row in previous.items() if scope is not None and row[0] not in scope
        }
        before = len(previous)
        drained, added = drain_baseline(root, previous, still_firing)
        if added:
            log.error(
                "REFUSED to drain the baseline: the kept set ADDED %d row(s) the baseline did "
                "not have. A drain only removes; nothing was written:" % len(added)
            )
            for fid in added[:20]:
                print("  + %s" % fid, file=sys.stderr)
            return 1
        previous = load_baseline(root)
        log.success(
            "baseline drained: %d entries (%d before, %d drained, %d added)"
            % (len(previous), before, len(drained), len(added))
        )
        for fid in drained[:20]:
            print("  - %s" % fid, file=sys.stderr)

    if write_baseline:
        added = write_baseline_guarded(root, findings, previous, accept_new)
        if added is not None:
            log.error(
                "REFUSED to write the baseline: the drain ADDED %d finding(s). Comparing "
                "SIZES would have missed this. Fix the value instead of baselining it, or "
                "pass --accept-new if it is genuinely being frozen on purpose:" % len(added)
            )
            for fid in added[:20]:
                print("  + %s" % fid, file=sys.stderr)
            return 1
        log.success(
            "baseline written: %d finding(s) frozen. %s"
            % (len({f.fid for f in findings}), _shape(globals_, rules, len(files), prose_lines))
        )
        return 0

    if previous is None:
        new = findings
        fixed = []
    else:
        seen = {f.fid for f in findings}
        new = [f for f in findings if f.fid not in previous]
        unseen = unlisted_submodules(root)
        # A NAMED-FILE CHECK JUDGES ONLY THE NAMED FILES. Comparing the whole-tree baseline against a two-file scan reported every other file's debt as "no longer fires" and advised --write-baseline, which from that scope would have dropped them all (2026-09-24: 3,274 false stale entries for a two-file check).
        scope = set(files) if targets else None
        fixed = [
            fid
            for fid in previous
            if fid not in seen
            and (scope is None or previous[fid][0] in scope)
            and not previous[fid][0].startswith(unseen)
        ]

    if as_json:
        print(
            json.dumps(
                {
                    "files": len(files),
                    "prose_lines": prose_lines,
                    "findings": len(findings),
                    "new": [
                        {"id": f.fid, "path": f.path, "line": f.lineno, "rule": f.rule} for f in new
                    ],
                    "fixed": fixed,
                    "unchecked": notes,
                },
                indent=2,
            )
        )

    rc = 0
    errors = [f for f in new if f.severity == "error"]
    warnings = [f for f in new if f.severity == "warning"]

    # PRINTED EVERY RUN, GREEN OR RED. The landmark gate this copies prints its one vendored exemption's two offending pages on every run for the same reason: debt that is suppressed silently is debt nobody ever drains.
    for reason, rows in sorted(exempted.items()):
        total = sum(count for _, count in rows)
        log.warn(
            "EXEMPT: %d finding(s) across %d file(s) were NOT counted -- %s"
            % (total, len(rows), reason)
        )
        for rel, count in sorted(rows)[:10]:
            print("  - %s (%d)" % (rel, count), file=sys.stderr)

    if notes:
        # UNKNOWN IS A FAILURE. A file that could not be read or lexed went UNCHECKED, and folding that into "fine" is how a gate reports a green
        # for a tree it never looked at.
        log.error("%d file(s) went UNCHECKED, which is not the same as clean:" % len(notes))
        for note in notes[:20]:
            print("  ? %s" % note, file=sys.stderr)
        rc = 1

    if warnings and not as_json:
        log.warn("%d new prose-style warning(s):" % len(warnings))
        for finding in warnings[:40]:
            print("  ~ %s" % finding.render(), file=sys.stderr)

    if errors:
        log.error("%d NEW prose-style violation(s). Do not add them to the baseline:" % len(errors))
        for finding in errors[:40]:
            print("  ✗ %s" % finding.render(), file=sys.stderr)
        _rule_help(rules, {f.rule for f in errors})
        rc = 1

    if fixed:
        log.error(
            "%d baselined finding(s) no longer fire. The baseline is SHRINK-ONLY, and an "
            "entry left in it after the fix hides the next regression. Drain it (removes only):"
            % len(fixed)
        )
        print("    .ci/scripts/quality/check_prose_style.py check --drain", file=sys.stderr)
        rc = 1

    if rc == 0:
        log.success(
            "prose style: no new findings (%d baselined). %s"
            % (len(previous or {}), _shape(globals_, rules, len(files), prose_lines))
        )
    return rc


def baseline_additions(old, new):
    """Ids `new` carries that `old` did not -- the DIFF half of the shrink-only guard.

    Named the way `.ci/scripts/quality/check_language_policy.py:442` names it, and extracted from the call site rather than left inline, because the composition gate, whose cases moved to `.ci/rediacc_ci/tests/gates/test_gate_shrink_only_composition.py` when W7 P5 retired the bash twin that carried them at `test-shrink-only-composition.sh:148`, requires a writer to DEFINE the
    diff, CALL the verdict, and compute both -- a writer that reseeds without a named diff can drain thirty findings, absorb
    one brand new one, and print a smaller number while doing it.
    """
    return sorted(set(new) - set(old or {}))


def write_verdict(*, previous_exists: bool, additions, accept_new: bool):
    """The complete write decision. Returns the ADDED ids when refused, None when allowed.

    A first-ever baseline (`previous_exists` False) is always allowed to write: there is nothing yet to have shrunk relative to, so refusing it would make `--write-baseline` unusable on a fresh gate. Every later write refuses unless the addition side is empty or the caller typed `--accept-new`.
    """
    if additions and not accept_new and previous_exists:
        return additions
    return None


def write_baseline_guarded(root, findings, previous, accept_new):
    """`write_baseline`, with the added-side refusal the caller reports.

    Returns the ADDED ids when the write was refused, and None when it happened.
    """
    entries = {f.fid for f in findings}
    additions = baseline_additions(previous, entries)
    refused = write_verdict(
        previous_exists=previous is not None, additions=additions, accept_new=accept_new
    )
    if refused is not None:
        return refused
    write_baseline(root, findings, previous)
    return None


def _rule_help(rules, ids):
    by_id = {r.id: r for r in rules}
    for rule_id in sorted(ids):
        rule = by_id.get(rule_id)
        if rule is None:
            continue
        print("    %s %s -- %s" % (rule.id, rule.title, rule.description), file=sys.stderr)
        for example in rule.examples:
            if example.get("kind") == "good":
                print("      instead: %s" % example["text"], file=sys.stderr)
                break


# Directive-shaped comment bodies that must NEVER be joined with a neighbour, checked against the RAW line rather than a stripped body, to sidestep any assumption about whether a space follows the marker -- Go's own directive
# comments, `//go:build linux`, have none. An ALLOWLIST of known tool-directive
# shapes, deliberately, not a broad heuristic: after two structural bugs in `reflow_markdown` this same session (a multi-row table, an HTML-comment marker), under-reflowing here -- leaving a directive-adjacent line un-joined -- is the safe failure mode; over-reflowing -- silently absorbing a
# `noqa`/`eslint-disable`/`go:build` line into a joined paragraph, turning the
# tool it talks to off -- is not. The names are BACKTICKED, deliberately: bare, the first one reads to ruff as a malformed suppression directive on this very line (ruff warns "Invalid ... directive" on every lint run, quoting the marker back -- which is why this sentence cannot quote it either), and one well-meant edit adding a code after it would have suppressed a real finding
# here while looking like prose.
COMMENT_DIRECTIVE = re.compile(
    r"(?:^\s*#!|-\*-\s*coding|\bnoqa\b|\btype:\s|\bpragma\b|\bpylint:|\bmypy:|\bstyle-ok\b"
    r"|eslint|@ts-(?:ignore|expect-error|nocheck)|prettier-ignore|//go:(?:build|generate)"
    r"|\bnolint\b|SPDX-License-Identifier)",
    re.IGNORECASE,
)
# A body that reads as CODE rather than PROSE: an assignment, a brace, a statement/block keyword, or a TRAILING semicolon. This exists because the obvious "does the body start with a space" test alone would happily join COMMENTED-OUT CODE into one garbled line -- `# def foo():` followed by `# return 1` reads as "a space after the marker" exactly like real prose does, and joining
# them corrupts the reference the comment exists to keep. Matching commented-out code is the safe direction to err in: a missed reflow costs one narrow paragraph, a wrongly-joined one costs a broken reference nobody notices until they try to use it.
#
# THE SEMICOLON IS ANCHORED TO THE END OF THE BODY, and a bare `;` anywhere was measured to be the wrong shape. A semicolon used as ordinary English punctuation ("...LLM can; it judges...") matched the unanchored pattern and silently stopped a real paragraph from folding -- safe direction, but a real coverage gap, since prose is exactly what this reflow exists to fold. Measured
# 2026-09-17 across 400 tracked `.py` files: 650 comment-body semicolons sit MID-line, the shape a continuing clause takes, against 30 that sit at the end of the body, the shape a commented-out statement (`# x = 1;`) actually takes. `=`/`{`/`}` stay unanchored: they are rare enough in ordinary prose that matching them anywhere is still the safe direction.
CODE_SHAPED_COMMENT = re.compile(
    r"[={}]|;\s*$|^\s*(?:def|class|import|from|return|if|elif|else|for|while|try|except|"
    r"finally|with|const|let|var|function|type|interface|enum|switch|case|package|"
    r"func|struct|@\w)\b"
)
# Whole-line comment markers, by suffix. Only a line that IS a comment for its ENTIRE length (after its own leading whitespace) is ever eligible -- a
# trailing comment on a code line (`x = 1  # note`) is left alone and ends
# the current paragraph, exactly like a real code line would.
COMMENT_LINE_BY_SUFFIX = {
    ".py": "#",
    ".ts": "//",
    ".tsx": "//",
    ".js": "//",
    ".cjs": "//",
    ".mjs": "//",
    ".go": "//",
}


# A doctest prompt/continuation and a reST field list or directive, never joined into a paragraph: each one's own line structure IS its content, exactly like `LIST_ITEM`/`REFLOW_STOP` already protect for markdown.
DOCTEST_PROMPT = re.compile(r"^\s*(?:>>>|\.\.\.) ")
REST_FIELD = re.compile(r"^\s*:[^:\s][^:]*:")
REST_DIRECTIVE = re.compile(r"^\s*\.\.\s+\S")

# THE COMMENT PATH NEEDS THE SAME STOPS THE MARKDOWN PATH HAS, and the belief that it did not is what this block exists to correct. The previous note here claimed a comment "has no equivalent convention" to protect; measured across 400 tracked `.py` files on 2026-09-17, one reflow pass absorbed 793 rule-line banners across 154 files, 296 standalone all-caps section headings and 9
# list items, turning a three-line `---- / TITLE / ----` banner into one run-on line joined to the paragraph beneath it. A docstring and a `#` comment both carry section structure in this repository, so both get checked.
#
# MATCHING TOO MUCH IS THE SAFE DIRECTION HERE, which is the same trade `DOC_HEADER_FIELD` records: an over-broad stop costs a paragraph that could have been rewrapped, while a missing one costs the structure of a document nobody re-reads until it is wrong. `ALLCAPS_HEADING` therefore requires the WHOLE line to be caps, so this file's own `WHAT THIS ENFORCES. The single source ...`
# lead-in, which is caps followed by ordinary prose on one line, still joins normally. The first column at which a `#` comment's body counts as a HANGING continuation rather than ordinary prose. One space after the hash is this repository's convention and zero is the other common spelling, so two is the first depth that means something.
COMMENT_BODY_FLUSH = 2
RULE_LINE_BANNER = re.compile(r"^\s*(?:-{4,}|={4,}|_{4,}|\*{4,})\s*$")
ALLCAPS_HEADING = re.compile(r"^\s*[A-Z][A-Z0-9 ,'`/()\[\]._-]{6,}[.:]?\s*$")
COMMENT_LIST_ITEM = re.compile(r"^\s*(?:\d+\.|[-*+])\s")
# A `---- gate ----` block, whose line structure IS its content: `scripts/lib/gate-header.ts` parses it one field per line, so a join turns a declaration into prose. This is not hypothetical. `b13267223`, the commit that added the three stops above, reflowed 884 files in the same pass and folded the header of `.ci/scripts/quality/check_cli_doc_coverage.py` into `---- gate ----
# step: CLI docs stay ...` and `needs: none lane: quality-code ---- end gate ----`, and did the same to `check_format_scope.py`. Both gates stopped being DECLARED, which no gate notices: `check:ci-gate-bind` only verifies gates that parse, so the two vanished from its count while their workflow steps stayed, and `gate-bind --write` then refused repo-wide with "2 step(s) would be
# REMOVED from a region and re-emitted by nothing". Found 2026-09-20 by running that write path, three days after the fold landed.
#
# THE FIELD NAMES ARE MATCHED, not just the two markers, because folding starts at the marker and eats the NEXT line: protecting `---- gate ----` alone leaves `step:` free to absorb `needs:`. Over-matching is the safe direction here, the same trade the note above records.
GATE_HEADER_LINE = re.compile(
    r"^\s*(?:#\s*)?(?:-{4}\s*(?:end\s+)?gate\s*-{4}"
    r"|(?:step|lane|id|run|kind|needs|needs-not|selftest|slow|emit|why|when|blocker"
    r"|env-[A-Za-z0-9_]+):)"
)
COMMENT_STRUCTURE = (
    DOCTEST_PROMPT,
    REST_FIELD,
    REST_DIRECTIVE,
    RULE_LINE_BANNER,
    ALLCAPS_HEADING,
    COMMENT_LIST_ITEM,
    GATE_HEADER_LINE,
)


def _is_structural_comment_line(piece):
    """Whether `piece` carries structure that a paragraph join would destroy, for either a docstring interior line or a whole-line comment."""
    return any(pattern.match(piece) for pattern in COMMENT_STRUCTURE)


# A LEXER DECIDES WHAT A COMMENT OR A DOCSTRING IS, never `^\s*#`. Measured 2026-09-17: a regex version of this map once rewrote 52 of 1051 `.py` files in this repository into a DIFFERENT `ast.dump`, because a docstring quoting an example `# ...` line reads to a per-line regex exactly like the real comment paragraph underneath it. `_python_scan` is the fix: ONE tokenize pass,
# shared with `python_comment_lines` above, so the reflow side sees a docstring as a docstring instead of never seeing it at all -- which was the actual defect this pair of functions used to carry: the reflow map had no entry for a docstring's prose whatsoever, so R19 (fed from this same map, see `comment_segments`/`underwrap_findings`) could not see a single narrow-wrapped
# docstring paragraph in the whole tree.
_DOCSTRING_OPEN = re.compile(r"^[rRbBuUfF]{0,2}('''|\"\"\"|'|\")")


def _ends_in_odd_backslash_run(piece):
    """Whether `piece` ends in an escaping (odd-count) run of `\\`, the shape that would swallow the next character -- here, a glued-on delimiter's own first quote -- into the string instead of ending it. Measured live at `.ci/rediacc_ci/deploy/promote_r2_to_stable_hotfix.py:248`, a docstring whose opening line ends `--quiet \\` on purpose (a shown shell line continuation):
    stripped of everything but this check, this class would silently fold and then glue a delimiter onto an escaped position."""
    tail = len(piece) - len(piece.rstrip("\\"))
    return tail % 2 == 1


def _delimiter_reserve(open_delim, close_delim):
    """Width to hold back before wrapping, so gluing either delimiter back on afterward can never push a line over budget. SUMMED, not `max()`-ed: a short paragraph can collapse to ONE output line carrying BOTH delimiters at once, and `max()` under-reserves that case -- found live against `.ci/rediacc_ci/tests/test_housekeeping_cleanup_github_deployments.py:332`, a 386-char
    line against a 384 budget, before this was `+len(close)` too. The `+1` holds a defensive separating space (see `_glue_delimiters`)."""
    return len(open_delim or "") + len(close_delim or "") + (1 if close_delim else 0)


def _glue_delimiters(lines, open_delim, close_delim, quote):
    """Attach a docstring's own opening/closing delimiter to the first/last line `_join_and_wrap` produced, never into the wrapped TEXT.

    A trailing quote character or an escaping backslash run right before the glue point is not cosmetic: appending a triple-quote straight after content ending in the same quote character produces a run of FOUR quote characters, an UNTERMINATED STRING in real Python (reproduced
    with `ast.parse`; the real shape this pins is the author's own protective space at `.ci/rediacc_ci/tests/test_autopilot_post_escalation.py:335`, ending `failure."` then a space then the closing triple-quote). One inserted space breaks the run unconditionally, regardless of how
    many quote/backslash characters precede it, which is why a single check suffices.
    """
    if open_delim:
        # A first word that begins with the delimiter's own quote character would read as a longer run of quotes (`""""x`), which `ruff format` rewrites with a separating space. Writing the space here keeps the rewrite idempotent under that formatter.
        gap = " " if lines[0].startswith(open_delim[-1]) else ""
        lines = [open_delim + gap + lines[0], *lines[1:]]
    if close_delim:
        tail = lines[-1]
        if tail.endswith(quote[0]) or _ends_in_odd_backslash_run(tail):
            tail += " "
        lines = [*lines[:-1], tail + close_delim]
    return lines


def _python_reflow_lines(text):
    """1-based line number -> (indent, body, marker, (open_delim, close_delim)) for each Python line SAFE to fold into a reflowed paragraph.

    Three shapes, sharing one map so `comment_segments` need not know which kind it is looking at: a WHOLE-LINE `#` comment (`marker` is `"#"`; a comment whose physical line carries code before it is TRAILING and is absent here); a FLUSH interior line of a docstring (`marker` is `None`); or a docstring's OPENING or CLOSING physical line, also `marker=None`, tagged with the
    delimiter text (`open_delim`/`close_delim`) that must be glued back onto the reconstructed paragraph's first/last output line rather than ever entering the wrapped text itself (see `_glue_delimiters`). A comment or an ordinary interior line always carries `(None, None)` here.

    A DOCSTRING'S FIRST AND LAST PHYSICAL LINE ARE EXCLUDED ONLY WHEN THAT LINE CARRIES NO PROSE ALONGSIDE ITS DELIMITER -- e.g. a bare triple-quote alone on its own line, or (for the closing side) a one-line docstring, where shortening it would mean relocating the opening quote onto its own line, a strictly bigger transform than a fold and out of scope here. When real prose shares
    the physical line with the quote (a lead sentence opening directly against the triple-quote, this repository's own convention on every one of 7,111 measured multi-line docstrings), that prose folds and wraps exactly like an interior line, with the delimiter reattached afterward.

    AN INTERIOR LINE ONLY JOINS WHEN IT SITS FLUSH WITH THE DOCSTRING'S OWN LEFT MARGIN -- the same `base` column `python_comment_lines` already measures indentation against for its own `>= base + 4` code-block rule. A closing line keeps this same flush-margin gate (it is what protects a
    `Usage:` block's own last line, `retire-shadowed-secrets.py`'s being a real, currently-tracked example); an opening line does not need one, since prose glued directly to the quote has no margin of its own to measure and `_join_and_wrap` strips each piece regardless. A doctest prompt/continuation or a reST field/directive is excluded the same way and for the same reason on any
    of the three shapes: its line structure is its content, not a paragraph waiting to be rewrapped. A line ending in an odd backslash run (a real line-continuation escape) is excluded the same way, so a glued-on delimiter can never land on an escaped position.
    """
    found = {}
    for chunk in _python_scan(text):
        if chunk.kind == "comment":
            indent = _nth_line(text, chunk.start)[: chunk.col]
            if indent.strip():
                continue
            body = chunk.text[1:]
            if _is_structural_comment_line(body):
                continue
            # A HANGING CONTINUATION IS PART OF ITS ITEM, and stopping the item line alone would strand it: the `1.` line is held while the lines beneath it join each other, which reads as a paragraph that lost its number. This is the `#` comment's version of the rule the docstring branch below already applies by requiring a line to sit flush with its own margin. Measured over 500
            # tracked `.py` files: 8,859 comment bodies sit at the conventional one space after the hash and 218 at none, while just 51 sit two columns or deeper, so requiring a flush body costs almost no reflow and protects every hanging line.
            if len(body) - len(body.lstrip(" ")) >= COMMENT_BODY_FLUSH:
                continue
            # The same marker rule as the C-style branch below: a line the linter skips is not the reflow's to fold.
            if is_marked(_nth_line(text, chunk.start), DEFAULT_MARKERS):
                continue
            found[chunk.start] = (indent, body, "#", (None, None))
            continue
        base = chunk.col
        body_lines = chunk.text.splitlines()
        last = len(body_lines) - 1
        if last == 0:
            continue  # a one-line docstring has no second line to fold with; see the module design note on this exclusion
        m = _DOCSTRING_OPEN.match(chunk.text)
        quote, open_delim = m.group(1), m.group(0)
        for offset, piece in enumerate(body_lines):
            if offset == 0:
                open_prose = piece[len(open_delim) :]
                if not open_prose.strip():
                    continue
                if _is_structural_comment_line(open_prose) or _ends_in_odd_backslash_run(
                    open_prose
                ):
                    continue
                indent_text = _nth_line(text, chunk.start)[: chunk.col]
                found[chunk.start] = (indent_text, open_prose, None, (open_delim, None))
                continue
            if offset == last:
                close_prose = piece[: len(piece) - len(quote)]
                if _indent(close_prose) != base or not close_prose.strip():
                    continue
                if _is_structural_comment_line(close_prose) or _ends_in_odd_backslash_run(
                    close_prose
                ):
                    continue
                # A TRAILING TOKEN AFTER THE CLOSING QUOTE (a real comment, or more code on the same physical line) is not part of this string and a reconstruction gluing `close_delim` back on alone would silently drop it -- found live in this session's own test corpus, the trailing note on a docstring's own closing line vanishing on the first implementation attempt. `piece` never
                # contains it (the tokenizer's own string text ends at the quote), so only the raw source line carries it.
                raw_line = _nth_line(text, chunk.start + offset)
                if raw_line[len(piece) :].strip():
                    continue
                indent_text = close_prose[: len(close_prose) - len(close_prose.lstrip(" \t"))]
                found[chunk.start + offset] = (
                    indent_text,
                    close_prose[len(indent_text) :],
                    None,
                    (None, quote),
                )
                continue
            if _indent(piece) != base or not piece.strip():
                continue
            if _is_structural_comment_line(piece):
                continue
            indent_text = piece[: len(piece) - len(piece.lstrip(" \t"))]
            found[chunk.start + offset] = (
                indent_text,
                piece[len(indent_text) :],
                None,
                (None, None),
            )
    return found


def _cstyle_reflow_lines(text):
    """The same shape for a `//` language, from `_cstyle_scan`'s shared walk.

    Only a WHOLE-LINE `//` comment is eligible (`marker` is always `"//"` here; a C-style language has no docstring convention this module reflows). A `/* */` span is a STOP, never a paragraph: rewrapping one risks its own asterisk alignment, and there is no reader benefit that pays for that.
    """
    found = {}
    for item in _cstyle_scan(text):
        if item[0] != "line":
            continue
        _, lineno, indent, body = item
        if indent.strip():
            continue
        # THE SAME STOPS THE `#` BRANCH ABOVE APPLIES, and leaving them off here was a sibling of the very bug that added them. Fixing the Python path alone still absorbed 32 rule-line banners, 19 list items and 3 all-caps headings across the tracked `.ts`/`.js`/`.go` corpus, because a `//` comment block carries section structure exactly as a `#` block does. Found by re-running the
        # cluster sweep over the scopes that had not been rewritten yet rather than by assuming one fix covered both languages.
        if _is_structural_comment_line(body):
            continue
        if len(body) - len(body.lstrip(" ")) >= COMMENT_BODY_FLUSH:
            continue
        # A MARKED LINE IS OUT OF BOUNDS FOR BOTH SIDES. The linter skips a line carrying a style-ok marker (`_emit`), so folding it into a paragraph rewrote prose the linter never polices (2026-09-24, check-em-dash-surfaces.ts:65).
        if is_marked(_nth_line(text, lineno), DEFAULT_MARKERS):
            continue
        found[lineno] = (indent, body, "//", (None, None))
    return found


def comment_segments(text, suffix):
    """Yield `("raw", lineno, line)` or `("para", start_lineno, indent, marker, [bodies], open_delim, close_delim)` for `text`'s whole-line comments AND (Python only) its flush docstring interior lines.

    `open_delim`/`close_delim` are non-`None` only for a Python docstring paragraph that starts or ends on the physical line carrying the opening/closing quote -- see `_python_reflow_lines` -- and must be glued onto the reconstructed paragraph's first/last output line by whichever caller wraps it, never folded into the text `_join_and_wrap` sees.

    THE SINGLE SOURCE OF TRUTH FOR A COMMENT-OR-DOCSTRING PARAGRAPH BOUNDARY, factored out of `reflow_comments`'s own loop for the same reason `markdown_segments` was: `underwrap_findings` (R19) must consume the IDENTICAL boundary logic, not a second copy of it. `marker` is `"#"`/`"//"` for a real comment paragraph and `None` for a docstring paragraph, which is how
    `reflow_comments` knows not to invent a marker that was never there. Nothing yielded at all means the suffix is not a known comment language, or the lexer could not read the file -- both cases the caller must treat as "nothing to say", never as an empty result implying a clean file.
    """
    if COMMENT_LINE_BY_SUFFIX.get(suffix) is None:
        return
    try:
        eligible = _python_reflow_lines(text) if suffix == ".py" else _cstyle_reflow_lines(text)
    except (tokenize.TokenError, SyntaxError, ValueError):
        return

    buffer = []
    start = None
    buf_indent = None
    buf_marker = None
    buf_open = None
    buf_close = None

    # `split("\n")`, not `splitlines()`. The scanners above number lines the way `StringIO.readline` does, on `\n` alone, while `splitlines()` also breaks on `\f`, `\v` and U+2028 (named, not written -- a literal one here would break this very file). A single one of those anywhere in a file would slide every later line number by one against the map, and rejoining
    # with `\n` would rewrite the separator itself. Splitting on `\n` also makes
    # the round trip exact, so the trailing newline needs no special case.
    for offset, raw in enumerate(text.split("\n")):
        lineno = offset + 1
        entry = eligible.get(lineno)
        if entry is None:
            if buffer:
                yield "para", start, buf_indent, buf_marker, buffer, buf_open, buf_close
                buffer = []
            yield "raw", lineno, raw
            continue
        indent, body, marker, delim = entry
        # The "does the body start with a space" directive check (`#!shebang`, `##header`, an ASCII `#---` divider) only means something for a real comment, where a marker and its text are conventionally separated by one space. A docstring interior line carries no marker to separate from, so that check is skipped for it (`marker is not None` below);
        # `DOCTEST_PROMPT`/`REST_FIELD`/`REST_DIRECTIVE` already excluded the docstring shapes that need the same protection, one level up in `_python_reflow_lines`.
        if (
            not body.strip()
            or COMMENT_DIRECTIVE.search(raw)
            or CODE_SHAPED_COMMENT.search(body)
            or (marker is not None and body and not body[0].isspace())
        ):
            if buffer:
                yield "para", start, buf_indent, buf_marker, buffer, buf_open, buf_close
                buffer = []
            yield "raw", lineno, raw
            continue
        if buffer and (indent != buf_indent or marker != buf_marker):
            yield "para", start, buf_indent, buf_marker, buffer, buf_open, buf_close
            buffer = []
        if not buffer:
            start = lineno
            buf_indent = indent
            buf_marker = marker
            buf_open = delim[0]
        buf_close = delim[1]
        buffer.append(body)
    if buffer:
        yield "para", start, buf_indent, buf_marker, buffer, buf_open, buf_close


def _comment_prefix(indent, marker):
    """The exact text a reconstructed line starts with: `indent + marker + " "`
    for a real comment, or plain `indent` for a docstring paragraph, which has
    no marker to reproduce. One function so `reflow_comments` and `underwrap_findings` cannot compute this two different ways.
    """
    return indent + (marker + " " if marker else "")


def reflow_comments(text, suffix, width):
    """Join hard-wrapped WHOLE-LINE comment or docstring paragraphs, then wrap at `width`.

    Same join-then-wrap contract as `reflow_markdown`, over a narrower and more conservative corpus.
    A paragraph ends on: a blank line, a code line (including a line with a TRAILING comment -- `x = 1  # note` is left alone, not partially joined), an indentation change (a different nesting level, not a continuation, and -- for a docstring -- anything other than its own flush margin), a marker this suffix does not use, a `COMMENT_DIRECTIVE` line, or a `CODE_SHAPED_COMMENT` line.
    Or, for a comment only, a body whose first character is not whitespace (`#!shebang`, `##header`, `/// <reference>`, an ASCII divider `#---`). None of that is prose a reader would want rewrapped with its neighbours, and each is emitted unchanged. A docstring's own first and last physical line join and wrap like any other line WHEN they carry real prose alongside their delimiter,
    which is glued back on afterward (see `_glue_delimiters`); excluded only when the line is delimiter-only, a one-line docstring's own single line, an indented sub-block, a doctest line or a reST field or directive -- one level down, in `_python_reflow_lines`.

    A FILE THE LEXER CANNOT READ IS RETURNED UNCHANGED, which is where this contract differs from `python_comment_lines`. That function lets the error reach a caller that reports the file as UNCHECKED, because a lint result nobody produced must not read as clean. A rewriter has no equivalent honest partial answer: guessing at the shape of a file Python itself rejects is how a
    broken file becomes a differently broken file.
    """
    if COMMENT_LINE_BY_SUFFIX.get(suffix) is None:
        return text
    segments = list(comment_segments(text, suffix))
    if not segments:
        # The suffix check above already excludes the "unknown language" case, so reaching here means the lexer could not read the file -- returned UNCHANGED, per this function's own contract above.
        return text

    out = []
    for item in segments:
        if item[0] == "raw":
            _, _lineno, raw = item
            out.append(raw)
            continue
        _, _start, indent, marker, buffer, open_delim, close_delim = item
        prefix = _comment_prefix(indent, marker)
        avail = max(width - len(prefix) - _delimiter_reserve(open_delim, close_delim), 20)
        lines = _join_and_wrap(buffer, avail)
        lines = _glue_delimiters(lines, open_delim, close_delim, close_delim or open_delim)
        out.extend(prefix + piece for piece in lines)
    return "\n".join(out)


def run_reflow(root, globals_, targets, *, write=False, show_diff=False):
    """The `reflow` subcommand. DRY RUN BY DEFAULT; `--write` is the opt-in."""
    width = globals_.get("max_line_length", 768)
    try:
        files = targets or discover(root, globals_)
    except RuleError as exc:
        log.error(str(exc))
        return 1
    files = [
        f
        for f in files
        if f.endswith((".md", ".txt")) or pathlib.Path(f).suffix in COMMENT_LINE_BY_SUFFIX
    ]
    if not files:
        log.error("VACUOUS: zero reflowable file(s) matched, so reflow checked nothing.")
        return 1
    changed = []
    for rel in files:
        full = pathlib.Path(root) / rel
        before = read_text(full)
        if rel.endswith((".md", ".txt")):
            after = reflow_markdown(before, width)
        else:
            after = reflow_comments(before, pathlib.Path(rel).suffix, width)
        if after == before:
            continue
        joined = len(before.splitlines()) - len(after.splitlines())
        changed.append((rel, joined))
        if show_diff:
            print("--- %s" % rel)
            print("+++ %s (reflowed)" % rel)
            print("    %d line(s) would collapse" % joined)
        if write:
            full.write_text(after, encoding="utf-8")
    verb = "rewrote" if write else "would rewrite"
    total = sum(n for _, n in changed)
    log.info(
        "reflow: %s %d of %d file(s) at width %d, collapsing %d line(s) in total "
        "(largest single file %d)"
        % (verb, len(changed), len(files), width, total, max((n for _, n in changed), default=0))
    )
    if not write:
        log.info("DRY RUN: nothing was written. `--write` is the opt-in.")
    for rel, joined in changed[:40]:
        print("  %s  %+d line(s)" % (rel, -joined))
    if len(changed) > 40:
        print(
            "  ... and %d more file(s), %d further line(s)"
            % (len(changed) - 40, total - sum(n for _, n in changed[:40]))
        )
    return 0


def run_sync(globals_, rules):
    """The `sync` subcommand: render the rules as the markdown a document embeds.

    ONE SOURCE, RENDERED. The table below is what a `gen-docs` region would carry;
    printing it here means the rules file is the only place a rule's text is typed, and a document quoting a rule can be regenerated instead of edited.
    """
    out = [
        "Scans: %s, one row per rule." % RULES_FILE,
        "",
        "| Rule | Title | Severity | Scopes | Detection |",
        "|---|---|---|---|---|",
    ]
    for rule in rules:
        # NAME THE DETECTION RATHER THAN ENUMERATE THE KNOWN ONES. The previous form tested for `measured` by name and sent everything else to a pattern count, so R19 -- an ENFORCED error detected by a heuristic over a whole paragraph, carrying no patterns -- was published to readers as `advisory`, the one word that says a rule is not enforced. A new detection kind falling silently
        # into the wrong bucket is the same shape as the defect this gate's own two scanners had, one table further out.
        if rule.advisory:
            detection = "advisory"
        elif rule.raw_patterns:
            detection = "%d pattern(s)" % len(rule.patterns)
        else:
            detection = rule.detection or "advisory"
        out.append(
            "| %s | %s | %s | %s | %s |"
            % (rule.id, rule.title, rule.severity, ", ".join(rule.scopes), detection)
        )
    out.append("")
    out.append(
        "%d rule(s), limit %d characters. `advisory` means the rule is documented and NOT "
        "mechanically detected; see %s for why, per rule."
        % (len(rules), globals_.get("max_line_length", 0), RULES_FILE)
    )
    print("\n".join(out))
    return 0


# --------------------------------------------------------------------------- main ---------------------------------------------------------------------------


USAGE = """usage: check_prose_style.py [check|reflow|sync] [options] [files...]

  check                 lint the tree (default). Fails on a NEW finding and on a
                        baselined finding that was fixed but not drained.
    --drain             remove baselined rows that no longer fire. Adds NOTHING,
                        then runs the ordinary check, so a new finding still fails.
    --write-baseline    freeze today's findings. Refuses a write that ADDED any.
    --accept-new        allow --write-baseline to add. A typed decision.
    --scope <name>      force the scope instead of deriving it from the suffix
    --json              machine-readable summary on stdout

  reflow                join hard-wrapped prose paragraphs. DRY RUN by default.
    --check             the default: report, write nothing
    --diff              also print which files would change
    --write             actually rewrite them

  sync                  render the rules as a markdown table

  --selftest            run the controls and exit
"""


def main(argv=None):
    args = list(argv or [])
    if args and args[0] == "--selftest":
        return selftest()
    if args and args[0] in ("-h", "--help"):
        print(USAGE)
        return 0

    for stream in (sys.stdout, sys.stderr):
        reconfigure = getattr(stream, "reconfigure", None)
        if reconfigure is not None:
            reconfigure(errors="surrogateescape")

    root = paths.repo_root()

    subcommand = "check"
    if args and not args[0].startswith("-"):
        subcommand = args.pop(0)

    try:
        globals_, rules = load_rules_file(root)
    except RuleError as exc:
        log.error(str(exc))
        return 1

    off = globals_.get("env_off", "PROSE_STYLE")
    if os.environ.get(off, "").lower() in ("off", "0", "false"):
        log.warn(
            "%s=%s: the prose-style gate did NOT run. That is an UNCHECKED tree, not a clean "
            "one." % (off, os.environ.get(off))
        )
        return 0

    flags = {a for a in args if a.startswith("-")}
    targets = [a for a in args if not a.startswith("-")]
    scope = None
    if "--scope" in args:
        index = args.index("--scope")
        if index + 1 < len(args):
            scope = args[index + 1]
            targets = [t for t in targets if t != scope]

    if subcommand == "sync":
        return run_sync(globals_, rules)
    if subcommand == "reflow":
        return run_reflow(
            root, globals_, targets, write="--write" in flags, show_diff="--diff" in flags
        )
    if subcommand != "check":
        log.error("unknown subcommand %r" % subcommand)
        print(USAGE, file=sys.stderr)
        return 1
    if scope is not None and scope not in (globals_.get("scopes") or ()):
        log.error("unknown scope %r; the rules file declares %s" % (scope, globals_.get("scopes")))
        return 1
    return run_check(
        root,
        globals_,
        rules,
        targets,
        write_baseline="--write-baseline" in flags,
        accept_new="--accept-new" in flags,
        as_json="--json" in flags,
        drain="--drain" in flags,
    )


# --------------------------------------------------------------------------- selftest ---------------------------------------------------------------------------

_MINI = json.dumps(
    {
        "globals": {
            "max_line_length": 40,
            "scopes": ["markdown", "comment"],
            "ignore_markers": ["<!-- style-ok -->"],
            "include": ["*.md"],
            "exclude_dirs": [],
        },
        "rules": [
            {
                "id": "X1",
                "title": "no you",
                "description": "d",
                "severity": "error",
                "scopes": ["all"],
                "patterns": ["(?i)\\byou\\b"],
                "examples": [],
            },
            {
                "id": "X2",
                "title": "imperative",
                "description": "d",
                "severity": "warning",
                "scopes": ["markdown"],
                "patterns": ["^Send\\b"],
                "examples": [],
            },
            {
                "id": "X3",
                "title": "length",
                "description": "d",
                "severity": "error",
                "scopes": ["markdown"],
                "patterns": [],
                "detection": "measured",
                "examples": [],
            },
        ],
    }
)


def _ids(findings):
    return sorted(f.rule for f in findings)


@git_isolated
def selftest():
    """Plant each violation and prove it reds; remove it and prove it greens.

    BOTH DIRECTIONS FOR EVERY CONTROL, and the negative half is the one that matters here: a prose linter with only positive controls will happily flag the entire tree, and every one of those flags looks like the gate working.
    """
    ctl = Controls("prose-style", floor=40, verbose=True)
    globals_, rules = load_rules(_MINI)

    # ---- exemption globs: `*` is one segment, `**` is zero or more ------------
    _ex = [("agent/reviews/**", "r"), ("agent/*/STATE.md", "s")]
    ctl.check(
        "exempt: `**` covers a record one level down",
        exempt_for("agent/reviews/0000-0/x.md", _ex),
        "r",
    )
    ctl.check(
        "exempt: `**` covers a record at its own level", exempt_for("agent/reviews/x.md", _ex), "r"
    )
    ctl.check(
        "CONTROL: `*` stays one segment deep", exempt_for("agent/archive/x/STATE.md", _ex), None
    )
    ctl.check(
        "CONTROL: a sibling directory is not covered",
        exempt_for("agent/reviewsX/1008-1/x.md", _ex),
        None,
    )

    # ---- loading --------------------------------------------------------
    ctl.check("loader: three rules", [r.id for r in rules], ["X1", "X2", "X3"])
    ctl.check("loader: severity survives", rules[0].severity, "error")
    ctl.raises("loader: a rule set with no rules is refused", RuleError, load_rules, "{}")
    ctl.raises("loader: a non-object document is refused", RuleError, load_rules, "[]")
    ctl.raises("loader: unparseable JSON is refused", RuleError, load_rules, "{")
    ctl.raises(
        "loader: a bad regex is refused AT LOAD, naming the rule",
        RuleError,
        load_rules,
        json.dumps(
            {
                "globals": {"scopes": ["markdown"]},
                "rules": [
                    {
                        "id": "B",
                        "title": "t",
                        "description": "d",
                        "severity": "error",
                        "scopes": ["all"],
                        "patterns": ["("],
                    }
                ],
            }
        ),
    )
    ctl.raises(
        "loader: an unknown scope is refused (a rule scoped nowhere never fires)",
        RuleError,
        load_rules,
        json.dumps(
            {
                "globals": {"scopes": ["markdown"]},
                "rules": [
                    {
                        "id": "B",
                        "title": "t",
                        "description": "d",
                        "severity": "error",
                        "scopes": ["typo"],
                        "patterns": ["x"],
                    }
                ],
            }
        ),
    )
    ctl.raises(
        "loader: a duplicate id is refused",
        RuleError,
        load_rules,
        json.dumps(
            {
                "globals": {"scopes": ["markdown"]},
                "rules": [
                    {
                        "id": "D",
                        "title": "t",
                        "description": "d",
                        "severity": "error",
                        "scopes": ["all"],
                        "patterns": ["a"],
                    },
                    {
                        "id": "D",
                        "title": "t",
                        "description": "d",
                        "severity": "error",
                        "scopes": ["all"],
                        "patterns": ["b"],
                    },
                ],
            }
        ),
    )

    # ---- the matcher, both directions -----------------------------------
    def md(text):
        return _ids(lint_message(text, rules, globals_, "markdown"))

    ctl.check("PLANT: the word fires", md("Did you run it?"), ["X1"])
    ctl.check("MIRROR: the rewritten sentence does not", md("Have the tests been run?"), [])
    ctl.check("PLANT: the imperative fires under markdown", md("Send the file."), ["X2"])
    ctl.check(
        "MIRROR: the same line under `comment` does NOT (scopes are real)",
        _ids(lint_message("Send the file.", rules, globals_, "comment")),
        [],
    )
    ctl.check(
        "PLANT: a long line that ran past an available sentence break fires",
        md(("x" * 30) + ". " + ("y" * 30)),
        ["X3"],
    )
    ctl.check("MIRROR: a short line does not", md("x" * 10), [])
    ctl.check(
        "MIRROR: a long line with NO sentence break anywhere does not fire, however long",
        md("x" * 60),
        [],
    )
    ctl.check(
        "MIRROR: a long line whose only break sits PAST the floor does not fire",
        md(("x" * 50) + ". " + ("y" * 5)),
        [],
    )
    ctl.check(
        "MIRROR: a long line that reaches ITS OWN end on a genuine period does not fire, however early its own earlier break sat",
        md(("x" * 30) + ". " + ("y" * 30) + "."),
        [],
    )

    # ---- extraction: the part that decides whether a green means anything
    ctl.check("fence: a violation inside ``` is not prose", md("```\nDid you run it?\n```"), [])
    ctl.check(
        "fence: the same line outside the fence IS", md("Did you run it?\n```\nx\n```"), ["X1"]
    )
    ctl.check("fence: a ~~~ fence closes on ~~~", md("~~~\nyou\n~~~\nclean"), [])
    ctl.check("fence: a longer closing fence closes a shorter one", md("```\nyou\n`````"), [])
    ctl.check("inline code: a backticked pronoun is exempt", md("The flag is `you` here."), [])
    ctl.check(
        "inline code: the same word outside the span is not", md("The flag is you here."), ["X1"]
    )
    ctl.check(
        "inline code: a double-backtick span closes correctly", md("Use ``a `you` b`` here."), []
    )
    ctl.check("link: the TARGET is stripped", md("See [the doc](docs/you-and-me.md)."), [])
    ctl.check("link: the TEXT is kept and still linted", md("See [what you did](x.md)."), ["X1"])
    ctl.check("url: a bare url is stripped", md("Read https://x.test/you/here for more."), [])
    ctl.check("blockquote: a quotation is somebody else's words", md("> Did you run it?"), [])
    ctl.check(
        "bad example: a `bad:` line carries its violation on purpose",
        md("bad: Did you run it?"),
        [],
    )
    ctl.check("bad example: a list-item `- bad:` too", md("- bad: Did you run it?"), [])
    ctl.check("bad example: `good:` is NOT exempt", md("good: Did you run it?"), ["X1"])
    ctl.check(
        "marker: an explicit style-ok exempts the line", md("Did you run it? <!-- style-ok -->"), []
    )
    ctl.check(
        "marker: the line above it is not exempted",
        md("Did you run it?\nok <!-- style-ok -->"),
        ["X1"],
    )
    ctl.check("heading: a heading is not linted", md("## Did you run it?"), [])
    ctl.check("indent: a 4-space indented block is code", md("    Did you run it?"), [])
    ctl.check("frontmatter: metadata is skipped", md("---\ntitle: did you\n---\nclean"), [])
    ctl.check("html comment: stripped", md("<!-- Did you run it? --> fine"), [])
    ctl.check("mdx proof comment: stripped", md("{/* proof: did-you-run */}\nfine"), [])
    ctl.check("mdx: other braces are text", md("{/* Did you run it? */}"), ["X1"])
    ctl.check("identifier: `your_var` does not match `your`", md("The value of you_id is set."), [])

    # ---- exceptions -----------------------------------------------------
    real_globals, real_rules = load_rules(
        json.dumps(
            {
                "globals": {"scopes": ["markdown"], "max_line_length": 384, "include": ["*.md"]},
                "rules": [
                    {
                        "id": "R2",
                        "title": "no I",
                        "description": "d",
                        "severity": "error",
                        "scopes": ["all"],
                        "patterns": ["\\bI\\b", "(?i)\\bmy\\b"],
                        "exceptions": ["(?i)\\bmy (?:mistake|error)\\b", "\\bI/O\\b"],
                    }
                ],
            }
        )
    )

    def rd(text):
        return _ids(lint_message(text, real_rules, real_globals, "markdown"))

    ctl.check("PLANT: a bare pronoun fires", rd("I think this is wrong."), ["R2"])
    ctl.check(
        "MIRROR: the ownership exception suppresses it", rd("My mistake; a fix is on the way."), []
    )
    ctl.check("MIRROR: I/O is not the pronoun", rd("The I/O layer buffers writes."), [])
    ctl.check("PLANT: `my branch` is not the exception", rd("My branch is ready."), ["R2"])

    # ---- locale copies: only the width rules read a translation ----------
    # THE SHIPPED RULES FILE, not the inline one-rule set above: the pattern under test is the one in `.ci/config/prose-style-rules.json`.
    ship_globals, ship_rules = load_rules_file(pathlib.Path(__file__).resolve().parents[3])
    it_doc = "packages/www/src/content/docs/it/installation.md"
    en_doc = "packages/www/src/content/docs/en/installation.md"
    it_line = "I comandi seguenti installano il pacchetto.\n"
    ctl.check(
        "LOCALE: the Italian article `I` is not the English pronoun",
        _ids(lint_text(it_doc, it_line, ship_rules, ship_globals)[0]),
        [],
    )
    ctl.check(
        "LOCALE MIRROR: the same line in the English source still fires R2",
        _ids(lint_text(en_doc, it_line, ship_rules, ship_globals)[0]),
        ["R2"],
    )
    ctl.truthy(
        "LOCALE MIRROR: a locale copy keeps the width rules",
        {r.id for r in rules_for_path(it_doc, ship_rules, ship_globals)} >= {"R18", "R19"},
    )

    # LEASE: the same docs reached through a lease tree (`.claude/worktrees/<id>/...`), where the guard's repo-relative path carries the lease prefix.
    lease_it = ".claude/worktrees/d778be9d-1727/" + it_doc
    lease_en = ".claude/worktrees/d778be9d-1727/" + en_doc
    ctl.check(
        "LEASE: the Italian article `I` passes R2 inside a lease tree",
        _ids(lint_text(lease_it, it_line, ship_rules, ship_globals)[0]),
        [],
    )
    ctl.check(
        "LEASE MIRROR: first-person `I` in an English doc inside a lease still fires R2",
        _ids(lint_text(lease_en, "I think this works.\n", ship_rules, ship_globals)[0]),
        ["R2"],
    )

    # ---- a named-file check judges only the named files ------------------
    with tempfile.TemporaryDirectory() as _sd:
        _sroot = pathlib.Path(_sd)
        (_sroot / ".ci" / "config").mkdir(parents=True)
        (_sroot / "a.md").write_text("Clean prose.\n", encoding="utf-8")
        (_sroot / "b.md").write_text("Also clean.\n", encoding="utf-8")
        (_sroot / BASELINE_FILE).write_text(
            json.dumps({"findings": {"b.md": {"R2": ["deadbeefdeadbeef"]}}}), encoding="utf-8"
        )
        _rc = run_check(_sroot, real_globals, real_rules, ["a.md"], as_json=True)
        ctl.check(
            "SCOPE: a named-file check does not report other files' baseline as stale", _rc, 0
        )
        _rc2 = run_check(_sroot, real_globals, real_rules, ["b.md"], as_json=True)
        ctl.check("SCOPE MIRROR: the named file's own stale entry still fails", _rc2, 1)

    # ---- python and c-style extraction ----------------------------------
    py = "x = 1  # Did you run it?\ny = 'you are a string'\n"
    ctl.check(
        "python: a comment is prose",
        _ids(list(lint_text("a.py", py, rules, globals_)[0])),
        ["X1"],
    )
    ctl.check(
        "python: a STRING is not (tokenize, not a regex over #)",
        [f.lineno for f in lint_text("a.py", py, rules, globals_)[0]],
        [1],
    )
    ctl.check(
        "python: a docstring IS prose",
        _ids(lint_text("a.py", '"""Did you run it?"""\n', rules, globals_)[0]),
        ["X1"],
    )
    ctl.check(
        "python: a file that will not tokenize is reported UNCHECKED, not clean",
        lint_text("a.py", "def f(:\n", rules, globals_)[1] is not None,
        True,
    )
    ts = 'const u = "https://x/you";\n// Did you run it?\n'
    ctl.check(
        "ts: the // comment is prose", _ids(lint_text("a.ts", ts, rules, globals_)[0]), ["X1"]
    )
    ctl.check(
        "ts: the `//` inside a string literal is NOT a comment",
        [f.lineno for f in lint_text("a.ts", ts, rules, globals_)[0]],
        [2],
    )
    ctl.check(
        "ts: a /* */ block is prose",
        _ids(lint_text("a.ts", "/* Did you run it? */\n", rules, globals_)[0]),
        ["X1"],
    )
    ctl.check(
        "ts: a template literal holding // is not a comment",
        _ids(lint_text("a.ts", "const a = `x // you y`;\n", rules, globals_)[0]),
        [],
    )

    # ---- stable ids -----------------------------------------------------
    first = Finding("a.md", 3, "X1", "you", "Did you run it?", "error")
    moved = Finding("a.md", 900, "X1", "you", "Did you run it?", "error")
    rewritten = Finding("a.md", 3, "X1", "you", "Did you run them?", "error")
    ctl.check("id: a MOVE keeps the id", first.fid, moved.fid)
    ctl.check("id: a REWRITE changes it, so a human looks again", first.fid != rewritten.fid, True)
    ctl.check(
        "id: the same text in another file is a different finding",
        first.fid != Finding("b.md", 3, "X1", "you", "Did you run it?", "error").fid,
        True,
    )
    # A PLAN THAT MOVED KEEPS ITS ID, and the mirror is that nothing else does.
    stubbed = Finding(
        "agent/plans/PLAN-a.md",
        3,
        "X1",
        "you",
        "Did you run it?",
        "error",
        ident="agent/PLAN-a.md",
    )
    ctl.check(
        "id: a moved plan keeps the id its pre-move path had",
        stubbed.fid,
        Finding("agent/PLAN-a.md", 3, "X1", "you", "Did you run it?", "error").fid,
    )
    ctl.check(
        "id MIRROR: without the stub the new path is a different finding",
        Finding("agent/plans/PLAN-a.md", 3, "X1", "you", "Did you run it?", "error").fid
        != stubbed.fid,
        True,
    )
    with tempfile.TemporaryDirectory() as _td:
        _root = pathlib.Path(_td)
        (_root / "agent" / "plans").mkdir(parents=True)
        (_root / "agent" / "plans" / "PLAN-a.md").write_text("# a\n", encoding="utf-8")
        ctl.check(
            "identity MIRROR: no file at the legacy path means no re-keying",
            identity_path(_root, "agent/plans/PLAN-a.md"),
            "agent/plans/PLAN-a.md",
        )
        (_root / "agent" / "PLAN-a.md").write_text(
            "# PLAN: a (moved)\nStatus: moved\nMoved-To: agent/plans/PLAN-a.md\n\nmoved\n",
            encoding="utf-8",
        )
        ctl.check(
            "identity: a stub pointing back re-keys to the legacy path",
            identity_path(_root, "agent/plans/PLAN-a.md"),
            "agent/PLAN-a.md",
        )
        (_root / "agent" / "PLAN-a.md").write_text(
            "# PLAN: a (moved)\nStatus: moved\nMoved-To: agent/plans/PLAN-other.md\n\nmoved\n",
            encoding="utf-8",
        )
        ctl.check(
            "identity MIRROR: a stub pointing elsewhere re-keys nothing",
            identity_path(_root, "agent/plans/PLAN-a.md"),
            "agent/plans/PLAN-a.md",
        )
        # `check_plan_folders --move`: agent/plans/PLAN-b.md -> _done/, stub left at agent/plans/PLAN-b.md.
        (_root / "agent" / "plans" / "_done").mkdir()
        (_root / "agent" / "plans" / "_done" / "PLAN-b.md").write_text("# b\n", encoding="utf-8")
        ctl.check(
            "identity MIRROR: a _done/ plan with no stub behind it keeps its own path",
            identity_path(_root, "agent/plans/_done/PLAN-b.md"),
            "agent/plans/_done/PLAN-b.md",
        )
        (_root / "agent" / "plans" / "PLAN-b.md").write_text(
            "# PLAN: b (moved)\nStatus: moved\nMoved-To: agent/plans/_done/PLAN-b.md\n\nmoved\n",
            encoding="utf-8",
        )
        ctl.check(
            "identity: a plan moved into _done/ keeps the id its agent/plans/ path had",
            identity_path(_root, "agent/plans/_done/PLAN-b.md"),
            "agent/plans/PLAN-b.md",
        )
        (_root / "agent" / "PLAN-b.md").write_text(
            "# PLAN: b (moved)\nStatus: moved\nMoved-To: agent/plans/PLAN-b.md\n\nmoved\n",
            encoding="utf-8",
        )
        ctl.check(
            "identity: a plan moved twice answers to its FIRST path",
            identity_path(_root, "agent/plans/_done/PLAN-b.md"),
            "agent/PLAN-b.md",
        )

    # ---- the baseline's composition guard -------------------------------
    old = {first.fid: {"id": first.fid}}
    ctl.check(
        "baseline: a drain that only REMOVES is allowed",
        write_baseline_guarded.__doc__ is not None and _added(old, []),
        [],
    )
    ctl.check(
        "baseline: a drain that ADDS one is caught, though the total SHRANK",
        _added(old, [rewritten]),
        [rewritten.fid],
    )

    # ---- discovery is git's answer, not the walking machine's -----------
    with tempfile.TemporaryDirectory() as ctldir:
        ctlroot = pathlib.Path(ctldir)
        env = {**os.environ, "GIT_CONFIG_GLOBAL": "/dev/null", "GIT_CONFIG_SYSTEM": "/dev/null"}
        subprocess.run(["git", "init", "-q", "-b", "main", "."], cwd=ctlroot, env=env, check=True)
        (ctlroot / "kept.md").write_text("clean\n", encoding="utf-8")
        subprocess.run(["git", "add", "-A"], cwd=ctlroot, env=env, check=True)
        (ctlroot / ".gitignore").write_text("ignored/\n", encoding="utf-8")
        (ctlroot / "ignored").mkdir()
        (ctlroot / "ignored" / "dirty.md").write_text("dirty\n", encoding="utf-8")
        (ctlroot / "untracked.md").write_text("dirty\n", encoding="utf-8")
        discovered = discover(ctlroot, globals_)
        ctl.check("discovery: a tracked file is discovered (MIRROR)", "kept.md" in discovered, True)
        ctl.check(
            "discovery: a gitignored file is NOT discovered",
            "ignored/dirty.md" in discovered,
            False,
        )
        ctl.check(
            "discovery: an untracked, unignored file is NOT discovered",
            "untracked.md" in discovered,
            False,
        )
        ctl.check(
            "discovery: exclude_dirs prunes a bare name at depth",
            under_excluded_dir("a/node_modules/b.md", {"node_modules"}),
            True,
        )
        ctl.check(
            "discovery: a FILE whose stem matches an exclude_dirs entry survives (MIRROR)",
            under_excluded_dir("node_modules", {"node_modules"}),
            False,
        )
    with tempfile.TemporaryDirectory() as nongit:
        (pathlib.Path(nongit) / "a.md").write_text("dirty\n", encoding="utf-8")
        ctl.raises(
            "discovery: outside a checkout refuses rather than reporting nothing",
            RuleError,
            discover,
            nongit,
            globals_,
        )

    # ---- reflow ---------------------------------------------------------
    wrapped = "one two three\nfour five six\n\nnext para\n"
    once = reflow_markdown(wrapped, 40)
    ctl.check(
        "reflow: a hard-wrapped paragraph joins", once, "one two three four five six\n\nnext para\n"
    )
    ctl.check("reflow: IDEMPOTENT", reflow_markdown(once, 40), once)
    ctl.check(
        "reflow: a fenced block is untouched",
        reflow_markdown("```\na\nb\n```\n", 40),
        "```\na\nb\n```\n",
    )
    ctl.check(
        "reflow: a list is untouched (indentation is structure)",
        reflow_markdown("- a\n- b\n", 40),
        "- a\n- b\n",
    )
    ctl.check(
        "reflow: a table is untouched",
        reflow_markdown("| a | b |\n|---|---|\n", 40),
        "| a | b |\n|---|---|\n",
    )
    # A 2-row table (header + separator, no data) cannot expose the bug this pins: TABLE_RULE alone stops the join between header and separator, so the gap only shows once a THIRD consecutive `|`-row (a real data row) has nothing after it to stop against. Found live 2026-09-17: `reflow --write` merged a 5-data-row table into two garbled lines the first time it ran tree-wide,
    # because ordinary table rows were never in REFLOW_STOP -- only the `---` alignment row was.
    _table_3row = "| a | b |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |\n| 5 | 6 |\n"
    ctl.check(
        "reflow: a table with 3+ DATA rows is untouched, row for row",
        reflow_markdown(_table_3row, 40),
        _table_3row,
    )
    # Found the same session, same shape: a gen-docs region marker with no blank line to a neighbouring paragraph shifted the region boundary, which check:ci-doc-region-parity reported as "closing marker with no open region" the first time reflow --write ran tree-wide.
    _gendocs = "lead-in sentence.\n<!-- >>> gen-docs: x -->\nbody\n<!-- <<< gen-docs -->\ntrailing sentence.\n"
    ctl.check(
        "reflow: a gen-docs region marker does not absorb its neighbours",
        reflow_markdown(_gendocs, 40),
        _gendocs,
    )
    _mdxproof = "lead-in sentence.\n{/* proof: a, b */}\ntrailing sentence.\n"
    ctl.check(
        "reflow: an mdx proof comment does not absorb its neighbours",
        reflow_markdown(_mdxproof, 40),
        _mdxproof,
    )
    # A TRAILING marker, not a line that OPENS with one -- the shape `DEFAULT_MARKERS`/`is_marked` actually use. Caught live: the first fix (anchored at column 0) missed this and still let the marked line merge
    # with its neighbours, moving which physical line the exemption covers.
    _styleok = "first line.\nDid you check it? <!-- style-ok -->\nthird line.\n"
    ctl.check(
        "reflow: a TRAILING style-ok marker does not absorb its neighbours",
        reflow_markdown(_styleok, 40),
        _styleok,
    )
    # Found live 2026-09-17, THIRD instance of the same class this session: 89 real plan/handoff-document files had "Status: done" merged into the very next line "Owner: <id>" when this reflow ran tree-wide, because neither line matched any existing REFLOW_STOP pattern.
    _docheader = "Status: done\nOwner: e580532b\nUpdated: 2026-09-06\n"
    ctl.check(
        "reflow: doc-header key:value lines never merge into each other",
        reflow_markdown(_docheader, 40),
        _docheader,
    )
    # Found by SWEEPING THE CLASS, not by a fourth corrupted file: the operator's stop-hook judge asked whether more REFLOW_STOP gaps existed after the third one, and this repo really does use <details>/<summary> collapsible sections in a few documents.
    _htmlblock = "lead-in.\n<details><summary>x</summary>\nbody\n</details>\ntrailing.\n"
    ctl.check(
        "reflow: a <details>/<summary> block does not absorb its neighbours",
        reflow_markdown(_htmlblock, 40),
        _htmlblock,
    )
    ctl.check(
        "reflow: a heading is untouched and does not absorb the next line",
        reflow_markdown("# H\ntext\n", 40),
        "# H\ntext\n",
    )
    period_free = ("word " * 40).strip() + "\n"
    long_para = reflow_markdown(period_free, 40)
    ctl.check(
        "reflow: a period-free paragraph over the width is left on one line, unsplit",
        long_para,
        period_free,
    )
    sentence_para = " ".join("Sentence %d ends." % i for i in range(1, 10)) + "\n"
    wrapped = reflow_markdown(sentence_para, 40)
    ctl.check(
        "reflow: a paragraph over the width re-wraps UNDER the width AT A SENTENCE BREAK",
        max(len(x) for x in wrapped.splitlines()) <= 40
        and all(x.rstrip().endswith(".") for x in wrapped.splitlines()),
        True,
    )
    ctl.check(
        "reflow: and the re-wrap is still idempotent (the join reproduces it)",
        reflow_markdown(wrapped, 40),
        wrapped,
    )
    ctl.check(
        "reflow: no word was lost to the wrap",
        wrapped.split(),
        sentence_para.split(),
    )

    # ---- reflow of comments: a LEXER decides what a comment is ----------- The regex version of this joined the docstring line below into the real comment paragraph under it, which moved the closing `"""` and rewrote the string. Measured over `git ls-files '*.py'` on 2026-09-17: 52 of 1051 files came back with a DIFFERENT `ast.dump`. The docstring has to END on the `#` line for
    # the bug to show -- a `"""` on a line of its own already stops the paragraph, which is why the obvious three-line fixture passes against the broken code and proves nothing.
    _py_docstring = (
        'def f():\n    """Doc.\n\n    # an example inside the docstring"""\n'
        "    # a real comment that is\n    # hard wrapped over two lines\n    return 1\n"
    )
    ctl.check(
        "reflow: a `#` line inside a docstring is not a comment",
        reflow_comments(_py_docstring, ".py", 384),
        'def f():\n    """Doc.\n\n    # an example inside the docstring"""\n'
        "    # a real comment that is hard wrapped over two lines\n    return 1\n",
    )
    # The same shape one language over: a template literal ending on a line that OPENS with `//`. No semicolon, deliberately -- `;` would trip CODE_SHAPED_COMMENT and the broken code would pass by accident.
    _ts_template = (
        "const t = `\n// looks like a comment`\n"
        "// a real comment that is\n// hard wrapped over two lines\n"
    )
    ctl.check(
        "reflow: a `//` line inside a template literal is not a comment",
        reflow_comments(_ts_template, ".ts", 384),
        "const t = `\n// looks like a comment`\n"
        "// a real comment that is hard wrapped over two lines\n",
    )
    # A block comment CONTAINING a `//` line, not a plain one: a plain block is already left alone by a line regex, so it would pass against the broken code and pin nothing. Reflowing WITHIN a `/* */` span is out of scope -- the span is a stop, never a paragraph.
    _block = "/*\n// inside a block comment */\n// a real one that is\n// hard wrapped\n"
    ctl.check(
        "reflow: a `//` line inside a `/* */` block is not a comment line",
        reflow_comments(_block, ".ts", 384),
        "/*\n// inside a block comment */\n// a real one that is hard wrapped\n",
    )
    # The trailing-comment rule, pinned where it can actually fail: a `#` that
    # follows the docstring's own closing quotes on one physical line. `x = 1  #
    # note` alone is refused by a line regex too, so it pins nothing here.
    _trailing = (
        'def f():\n    """D\n    # example"""  # note\n'
        "    # a real comment that is\n    # hard wrapped over two lines\n    return 1\n"
    )
    ctl.check(
        "reflow: a TRAILING comment on a docstring's closing line is never joined",
        reflow_comments(_trailing, ".py", 384),
        'def f():\n    """D\n    # example"""  # note\n'
        "    # a real comment that is hard wrapped over two lines\n    return 1\n",
    )
    # A rewriter has no honest partial answer for a file the lexer rejects, so it returns the bytes it was given. The broken code joined these two.
    ctl.check(
        "reflow: a file `tokenize` cannot read is returned UNCHANGED",
        reflow_comments("def f(:\n# a comment that is\n# hard wrapped\n", ".py", 384),
        "def f(:\n# a comment that is\n# hard wrapped\n",
    )
    ctl.check(
        "reflow: comments IDEMPOTENT",
        reflow_comments(reflow_comments(_py_docstring, ".py", 384), ".py", 384),
        reflow_comments(_py_docstring, ".py", 384),
    )

    # ---- the real rules file loads and its examples are consistent -------
    try:
        real_root = paths.repo_root()
        rg, rr = load_rules_file(real_root)
        ctl.check("the real rules file loads", len(rr) >= 18, True)
        ctl.check("the real rules file declares a limit", rg.get("max_line_length"), 768)
        bad_expect = [
            (r.id, e.get("text"))
            for r in rr
            for e in r.examples
            if e.get("expect") not in ("flag", "clean", "undetected")
        ]
        ctl.check("every example declares a known expectation", bad_expect, [])
        ctl.truthy("at least one rule is advisory and SAYS so", [r for r in rr if r.advisory])
    except (RuleError, RuntimeError) as exc:
        ctl.fail("the real rules file loads", exc)

    return 0 if ctl.report() else 1


def _added(previous, findings):
    return sorted({f.fid for f in findings} - set(previous))


if __name__ == "__main__":
    from rediacc_ci.quality import gate_args

    gate_args.parse(
        "check_prose_style.py",
        sys.argv[1:],
        switches=(
            "--selftest",
            "-h",
            "--help",
            "--write",
            "--diff",
            "--write-baseline",
            "--accept-new",
            "--json",
            "--drain",
        ),
        valued=("--scope",),
        positional="<subcommand|path>",
    )
    raise SystemExit(main(sys.argv[1:]))

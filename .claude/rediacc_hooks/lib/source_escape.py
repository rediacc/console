"""The escape reading of `guards/block_worktree_add.py`, moved out to bring that guard back under its line budget: a source escape read as the character it spells (PR-TASK 9f92c43e)."""

import re
import unicodedata

SOURCE_ESCAPE = re.compile(
    r"\\(?:x([0-9a-fA-F]{2})|u([0-9a-fA-F]{4})|U([0-9a-fA-F]{8})|u\{([0-9a-fA-F]{1,6})\}|N\{[^}]*\}|([0-7]{1,3})|(.))",
    re.DOTALL,
)
# AN ESCAPE IS READ AS THE CHARACTER IT SPELLS (review a6d0a620.1). Read as a space, `"run.sh worktree \x61dd"` (JS and Python read `run.sh worktree add`) became `run.sh worktree  dd`, which OTHER_TOOL_SUBCOMMAND then dropped as a run.sh verb. A code escape (`\xNN`, `\uNNNN`, `\u{...}`, `\UNNNNNNNN`, octal) is its code point; a control-letter escape both JS and Python read as one (`\b`, `\f`, `\n`, `\r`, `\t`, `\v`) is a break; `\N{name}` is the character it names (review 8611c2f1.2: `"\N{LATIN SMALL LETTER W}orktree"` is `worktree` to Python), a break when the name is unknown or names a control character; any other escaped character is itself (`\a` is `a` to JS, which is the reading that refuses), so `\worktree` still reads `worktree`.
ESCAPE_BREAKS = "bfnrtv"


def decode_escape(m):
    """The text one SOURCE_ESCAPE match spells: its code point, the character a `\\N{name}` names, a space for a control escape, the character itself otherwise."""
    code = next((g for g in m.groups()[:5] if g is not None), None)
    if code is not None:
        value = int(code, 8 if m.group(5) is not None else 16)
        return " " if value < 32 or value > 0x10FFFF else chr(value)
    if m.group(0).startswith("\\N{"):
        try:
            named = unicodedata.lookup(m.group(0)[3:-1])
        except KeyError:
            return " "
        return " " if ord(named) < 32 else named
    other = m.group(6)
    return " " if other is None or other in ESCAPE_BREAKS or other.isspace() else other

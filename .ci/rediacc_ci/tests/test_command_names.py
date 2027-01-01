"""Every custom command starts with `r-` (operator order 2026-12-23), and nothing live names a command by an old name.

The prefix lets the operator type `/r-` and see this repository's commands and no others. A leftover old name fails in silence: a hook that waits for `/afk` in the transcript never sets away mode, and a message that names `/landing` sends its reader to nothing. Records (plans, reviews, ledgers, worklists) keep the names of their day.
"""

from __future__ import annotations

import json
import re

import pytest

from rediacc_ci import gitx, paths

ROOT = paths.repo_root()
COMMANDS = ROOT / ".claude" / "commands"
SKILLS = ROOT / ".claude" / "skills"
# The operator's own list: a command on it is renamed by the operator alone.
OPERATOR_ONLY = ROOT / ".ci" / "config" / "model-invocation-exceptions.json"
# `rdc` is generated and ships to customers under its product name.
PRODUCT_SKILLS = frozenset({"rdc"})

OLD = [
    "afk",
    "ask",
    "branch-rebase",
    "brief",
    "cve-patch",
    "deploy",
    "discovery-finish",
    "discovery-start",
    "docs-sync",
    "feedback-triage",
    "intake",
    "landing",
    "migrate",
    "pause",
    "pr-babysit",
    "pr-merge",
    "proof",
    "side-finish",
    "side-start",
    "side-status",
    "standing-orders",
    "unblock",
    "wisdom",
    "writers-now",
]
NAMES = "|".join(sorted(map(re.escape, OLD), key=len, reverse=True))
# A typed command: the slash opens the word, and no path, word or file ending follows the name.
TYPED = re.compile(r"(?<![\w./\\*})\]$~:-])/(?:" + NAMES + r")(?![\w/*-]|\.(?:[a-z]{1,5}\b|\*))")
# A command file by its path, or by its bare name where no other file could carry it (a guard message splits the path over two lines).
FILE = re.compile(
    r"\bcommands/(?:" + NAMES + r")\.md\b|\bskills/(?:deploy|migrate)/"
    r"|(?<![\w-])(?:branch-rebase|cve-patch|discovery-finish|discovery-start|docs-sync|feedback-triage"
    r"|pr-babysit|pr-merge|side-finish|side-start|side-status|writers-now)\.md\b"
)
RECORDS = re.compile(
    r"^(?:agent/|private/|packages/|docs/ci-overhaul/|\.ci/policy/record-paths\.json"
    r"|\.ci/config/(?:plan-boxes|cloud-inventory|docs-sync-state|lane-durations)\.json"
    r"|\.ci/rediacc_ci/tests/fixtures/gate_model/)"
)
# The one gate whose controls quote a plan of 2026-10 by its old path, and this file.
QUOTES = frozenset(
    {
        ".ci/rediacc_ci/quality/plan_implementation.py",
        ".ci/rediacc_ci/tests/test_command_names.py",
    }
)


def operator_only() -> set[str]:
    rows = json.loads(OPERATOR_ONLY.read_text(encoding="utf-8"))["exceptions"]
    return {row["path"] for row in rows}


def test_every_command_starts_with_the_prefix():
    files = sorted(COMMANDS.glob("*.md"))
    assert len(files) >= 20, "the command folder is not being read"
    exempt = operator_only()
    bare = [
        f.name
        for f in files
        if not f.name.startswith("r-") and ".claude/commands/%s" % f.name not in exempt
    ]
    assert bare == [], "name the command r-<name>.md"


def test_every_skill_the_operator_can_type_starts_with_the_prefix():
    typed = [
        skill.parent.name
        for skill in sorted(SKILLS.glob("*/SKILL.md"))
        if not re.search(
            r"^user-invocable: *false\b", skill.read_text(encoding="utf-8"), re.MULTILINE
        )
    ]
    assert typed, "the skill folder is not being read"
    bare = [n for n in typed if not n.startswith("r-") and n not in PRODUCT_SKILLS]
    assert bare == [], "name the skill r-<name>, or set user-invocable: false"


def leftovers(text: str) -> list[str]:
    return [m.group(0) for pat in (TYPED, FILE) for m in pat.finditer(text)]


def test_no_live_file_names_a_command_by_an_old_name():
    files = [f for f in gitx.ls_files(root=ROOT, existing=True) if not RECORDS.match(f)]
    assert len(files) > 1000, "the tree is not being read"
    found = []
    for rel in files:
        if rel in QUOTES:
            continue
        try:
            text = (ROOT / rel).read_text(encoding="utf-8")
        except (UnicodeDecodeError, IsADirectoryError, FileNotFoundError):
            continue
        found += ["%s: %s" % (rel, hit) for hit in leftovers(text)]
    assert found == []


@pytest.mark.parametrize(
    "text",
    [
        "run /afk now",
        "`/landing`",
        '"/pr-merge"',
        ".claude/commands/brief.md",
        "(/ask)",
        "see pr-merge.md",
    ],
)
def test_an_old_name_is_found(text):
    assert leftovers(text)


@pytest.mark.parametrize(
    "text",
    [
        "/r-afk",
        "worktree/landing",
        "/deploy/bench",
        "https://x.example/ask",
        "/proof.json",
        "/ask-me",
        "scripts/deploy",
    ],
)
def test_control_a_path_or_another_word_is_no_command(text):
    assert not leftovers(text)

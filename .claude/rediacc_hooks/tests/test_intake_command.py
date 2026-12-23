"""Controls for .claude/commands/r-intake.md (review findings 8b063bd8.1-.6)."""

import os
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
CMD = Path(os.environ.get("INTAKE_CMD_PATH", ROOT / ".claude/commands/r-intake.md"))


def _text():
    return CMD.read_text()


def _allowed():
    m = re.search(r"^allowed-tools: (.*)$", _text(), re.MULTILINE)
    assert m
    return m.group(1)


def test_brief_copy_is_secret_scanned_before_staging():
    t = _text()
    assert "scripts/gates/check-tracked-credentials.ts" in t
    body = t.split("\n---\n", 2)[-1]
    assert "check-tracked-credentials.ts" in body, (
        "the scan step lives in the body, not only the allowlist"
    )
    assert body.index("check-tracked-credentials.ts") < body.index("--plan-new")
    assert "refuses the copy" in t


def test_allowed_tools_cover_body_commands():
    a = _allowed()
    for need in ("worklist.py", "git add", "git commit", "mktemp", "tail", "check\\:ci-"):
        assert need in a, need


def test_no_blanket_git_branch_grant():
    assert "git branch:*" not in _allowed()
    assert "git branch --show-current" in _allowed()


def test_away_mode_plans_do_not_claim_an_ask():
    assert "DEFAULT, unanswered (" in _text()


def test_size_table_covers_13_to_30_units():
    assert "13 to about 30" in _text()


def test_prose_gate_exit_semantics_stated():
    assert "does not halt the commit" in _text()

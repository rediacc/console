"""`scripts/dev/brief_facts.py`: the read-only gatherer behind /brief, and the exactness of brief.md's allowed-tools."""

from __future__ import annotations

import importlib.util
import os
import re
import shlex
import string
import subprocess
from typing import Any, cast

import pytest

from rediacc_ci import paths

SCRIPT = paths.CI_DIR.parent / "scripts" / "dev" / "brief_facts.py"
BRIEF = paths.CI_DIR.parent / ".claude" / "commands" / "brief.md"


def _load():
    spec = importlib.util.spec_from_file_location("brief_facts", SCRIPT)
    assert spec is not None
    assert spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


@pytest.mark.parametrize(
    "bad", ["--output=x", "-p", "; rm -rf x", "1 day ago; rm", "$(id)", "a|b", "", "x" * 200, "\n"]
)
def test_window_refused(bad):
    with pytest.raises(ValueError, match="refused time window"):
        _load().validate_window(bad)


@pytest.mark.parametrize(
    ("raw", "want"),
    [
        ("24 hours ago", "24 hours ago"),
        ("since 14:00", "14:00"),
        ("2026-12-04", "2026-12-04"),
        ("last 6 hours", "6 hours ago"),
        ("  yesterday ", "yesterday"),
        ("since 3pm", "3pm"),
        ("since dec 1st", "dec 1st"),
    ],
)
def test_window_accepted(raw, want):
    assert _load().validate_window(raw) == want


def test_no_shell_string(monkeypatch):
    mod = _load()
    calls = []

    def fake(cmd, **kw):
        calls.append((cmd, kw))
        return subprocess.CompletedProcess(cmd, 0, stdout="x\n", stderr="")

    monkeypatch.setattr(subprocess, "run", fake)
    mod.gather("24 hours ago")
    assert calls
    for cmd, kw in calls:
        assert isinstance(cmd, list)
        assert all(isinstance(a, str) for a in cmd)
        assert not kw.get("shell")
    gitlogs = [c for c, _ in calls if "log" in c and "git" in c[0:3]]
    assert any(c[0:3] == ["git", "-C", "private/renet"] for c in gitlogs)
    assert all("--since=24 hours ago" in c and "--no-merges" in c for c in gitlogs)


def test_main_refuses_bad_window():
    assert _load().main(["--since", "--output=x"]) == 2


def test_allowed_tools_exact_or_gatherer():
    text = BRIEF.read_text()
    found = re.search(r"^allowed-tools: (.*)$", text, re.MULTILINE)
    assert found is not None
    line = found.group(1)
    entries = [e.strip() for e in line.split(", ")]
    assert entries == ["Bash(python3 scripts/dev/brief_facts.py:*)"]
    assert "scripts/dev/brief_facts.py" in text
    assert "git log" not in line


def test_the_gather_line_runs_with_no_argument(monkeypatch) -> None:
    """brief.md's `!` line passes no argument, so main() with none gathers the default window instead of printing usage."""
    mod = _load()
    seen: list[Any] = []
    monkeypatch.setattr(mod, "gather", lambda w: cast("Any", seen).append(w) or [("t", "b")])
    assert mod.main([]) == 0
    assert seen == [mod.DEFAULT_WINDOW]
    # Control: a stray argument is still refused.
    assert mod.main(["--until", "x"]) == 2


@pytest.mark.parametrize(
    "topic",
    [
        "backup",
        "licensing",
        "the website",
        "CI speed",
        "backup2",
        "v2",
        "2backup",
        "3x",
        "since v2",
        "the",
        "a",
        "at the",
        "last",
        "ago",
        "a ago",
    ],
)
def test_a_topic_is_refused_as_a_window(topic) -> None:
    """A plain word reads to git as no date at all, so it is refused and becomes the topic filter brief.md describes (review 86284d28.2)."""
    with pytest.raises(ValueError, match="refused time window"):
        _load().validate_window(topic)


@pytest.mark.parametrize(
    "window",
    [
        "yesterday",
        "3 days ago",
        "last week",
        "since monday",
        "since dec 1",
        "noon",
        "2026-12-01",
        "14:00",
        "since 3pm",
        "dec 1st",
    ],
)
def test_date_words_stay_accepted(window) -> None:
    """Control for the topic refusal: the date words git reads keep working."""
    _load().validate_window(window)


def test_an_uninitialised_submodule_is_not_read_as_the_parent(monkeypatch, tmp_path) -> None:
    """`git -C <empty dir> log` walks up to the superproject, so a submodule with no checkout is named, never logged (review 86284d28.3)."""
    mod = _load()
    (tmp_path / ".gitmodules").write_text(
        '[submodule "a"]\n\tpath = sub/a\n[submodule "b"]\n\tpath = sub/b\n'
    )
    (tmp_path / "sub" / "a").mkdir(parents=True)
    (tmp_path / "sub" / "a" / ".git").write_text("gitdir: x\n")
    (tmp_path / "sub" / "b").mkdir(parents=True)
    monkeypatch.setattr(mod, "ROOT", tmp_path)
    calls = []

    def fake(cmd, **_kw):
        calls.append(cmd)
        return subprocess.CompletedProcess(cmd, 0, stdout="x\n", stderr="")

    monkeypatch.setattr(subprocess, "run", fake)
    sections = dict(mod.gather("24 hours ago"))
    assert ["git", "-C", "sub/a"] in [c[0:3] for c in calls]
    assert ["git", "-C", "sub/b"] not in [c[0:3] for c in calls]
    assert sections["Submodule sub/b commits since 24 hours ago"] == "(not checked out)"


# Greedy to the last backtick on the line, so a nested backtick substitution stays inside the capture instead of ending it early.
_GATHER = re.compile(r"(?:^|\s)!`(.*)`", re.MULTILINE)


def test_the_splice_check_ignores_a_plain_gather_line() -> None:
    """Silent control: a gather line with no expansion and no nested backtick is not flagged."""
    assert not _spliced_gather_lines("!`python3 scripts/dev/brief_facts.py`\n")


def _spliced_gather_lines(text: str) -> list[str]:
    """Every `!` shell command in a command file that expands anything: a variable in any spelling, a positional, or a substitution. The command runs to the last backtick of its line, so a nested backtick substitution stays inside it (review 17833db1.1)."""
    cmds = _GATHER.findall(text)
    return [c for c in cmds if "$" in c or "`" in c]


@pytest.mark.parametrize(
    "line",
    [
        "!`python3 scripts/dev/brief_facts.py --since '$ARGUMENTS'`",
        "!`python3 scripts/dev/brief_facts.py --since '${ARGUMENTS}'`",
        '!`python3 scripts/dev/brief_facts.py --since "$1"`',
        "Facts: !`python3 scripts/dev/brief_facts.py $(cat x)`",
        "!`python3 scripts/dev/brief_facts.py `cat f``",
    ],
)
def test_the_splice_check_catches_every_spelling(line) -> None:
    """Control for the gather-line check: each spelling of a splice is caught, not only the literal $ARGUMENTS (review e1bc6c54.2)."""
    assert _spliced_gather_lines(f"# x\n\n{line}\n")


def test_no_gather_line_expands_anything() -> None:
    """brief.md's gather lines hold no `$` at all, so no spelling of the operator's text reaches the shell (review e1bc6c54.2)."""
    text = BRIEF.read_text(encoding="utf-8")
    assert _GATHER.findall(text), "no gather line found"
    assert not _spliced_gather_lines(text)


def test_the_stated_alphabet_is_the_gatherers_and_quotes_nothing() -> None:
    """The alphabet brief.md names is exactly what validate_window admits, and every admitted character survives single quoting unchanged (review fc852056.1)."""
    mod = _load()
    admitted = {c for c in map(chr, range(32, 127)) if mod._ALLOWED.match(f"a{c}a")}
    assert admitted == set(string.ascii_letters + string.digits + " :-")
    assert "nothing but letters, digits, spaces, colons and dashes" in BRIEF.read_text(
        encoding="utf-8"
    )
    every = "".join(sorted(admitted))
    assert shlex.split(f"--since '{every}'") == ["--since", every]
    for c in "'\"`$;|&\\":
        with pytest.raises(ValueError, match="refused time window"):
            mod.validate_window(f"since 14:00{c}")


def test_an_empty_state_listing_is_named_vacuous(monkeypatch) -> None:
    mod = _load()

    def fake(cmd, **_kw):
        out = "" if cmd[:2] == ["git", "ls-files"] else "x\n"
        return subprocess.CompletedProcess(cmd, 0, stdout=out, stderr="")

    monkeypatch.setattr(subprocess, "run", fake)
    sections = dict(mod.gather("24 hours ago"))
    assert sections["Session STATE.md files"].startswith("(VACUOUS:")


def test_a_state_listing_keeps_its_paths(monkeypatch) -> None:
    mod = _load()

    def fake(cmd, **_kw):
        out = (
            "agent/a/STATE.md\nagent/archive/b/STATE.md\n" if cmd[:2] == ["git", "ls-files"] else ""
        )
        return subprocess.CompletedProcess(cmd, 0, stdout=out, stderr="")

    monkeypatch.setattr(subprocess, "run", fake)
    assert dict(mod.gather("24 hours ago"))["Session STATE.md files"] == "agent/a/STATE.md"


def test_box_status_reads_the_newest_survey_of_the_branch_and_the_queue_progress(tmp_path):
    mod = _load()
    queue = tmp_path / "QUEUE.md"
    queue.write_text(
        "x\n- Plans done: 2 of 198.\n- Boxes done: 2388 of 3308 (72%).\n- Boxes open: 920.\n"
    )
    sdir = tmp_path / "surveys"
    sdir.mkdir()
    old = sdir / "1121-1-20261209T0700Z.md"
    old.write_text("## Totals\n\n| group | boxes |\n|---|---|\n| LIVE-BENCH | 1 |\n")
    new = sdir / "1121-1-20261209T0830Z.md"
    new.write_text(
        "## Staffing\n\n| target | startable |\n|---|---|\n| bench | 177 of 226 |\n\n"
        "## Totals\n\n| group | boxes |\n|---|---|\n| LIVE-BENCH | 226 |\n| total | 920 |\n\n## Next\nx\n"
    )
    (sdir / "1121-1-20261209T0830Z-ready.md").write_text("## Totals\n| decoy | 0 |\n")
    os.utime(old, (1, 1))
    out = mod.box_status("1121-1", survey_dir=sdir, queue=queue)
    assert "- Boxes done: 2388 of 3308 (72%)." in out
    assert "| LIVE-BENCH | 226 |" in out
    assert "| LIVE-BENCH | 1 |" not in out
    assert "| bench | 177 of 226 |" in out
    assert "decoy" not in out
    assert "## Next" not in out


def test_box_status_says_when_no_survey_exists(tmp_path):
    mod = _load()
    queue = tmp_path / "QUEUE.md"
    queue.write_text("- Boxes done: 1 of 2 (50%).\n")
    out = mod.box_status("1121-1", survey_dir=tmp_path / "missing", queue=queue)
    assert "- Boxes done: 1 of 2 (50%)." in out
    assert "no writers-now survey of 1121-1" in out

"""`scripts/dev/brief_facts.py`: the read-only gatherer behind /brief, and the exactness of brief.md's allowed-tools."""

from __future__ import annotations

import importlib.util
import re
import subprocess

import pytest

from rediacc_ci import paths

SCRIPT = paths.CI_DIR.parent / "scripts" / "dev" / "brief_facts.py"
BRIEF = paths.CI_DIR.parent / ".claude" / "commands" / "brief.md"


def _load():
    spec = importlib.util.spec_from_file_location("brief_facts", SCRIPT)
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
    line = re.search(r"^allowed-tools: (.*)$", text, re.MULTILINE).group(1)
    entries = [e.strip() for e in line.split(", ")]
    assert entries == ["Bash(python3 scripts/dev/brief_facts.py:*)"]
    assert "scripts/dev/brief_facts.py" in text
    assert "git log" not in line


def test_the_gather_line_runs_with_no_argument(monkeypatch) -> None:
    """brief.md's `!` line passes no argument, so main() with none gathers the default window instead of printing usage."""
    mod = _load()
    seen = []
    monkeypatch.setattr(mod, "gather", lambda w: seen.append(w) or [("t", "b")])
    assert mod.main([]) == 0
    assert seen == [mod.DEFAULT_WINDOW]
    # Control: a stray argument is still refused.
    assert mod.main(["--until", "x"]) == 2


@pytest.mark.parametrize("topic", ["backup", "licensing", "the website", "CI speed"])
def test_a_topic_is_refused_as_a_window(topic) -> None:
    """A plain word reads to git as no date at all, so it is refused and becomes the topic filter brief.md describes (review 86284d28.2)."""
    with pytest.raises(ValueError, match="refused time window"):
        _load().validate_window(topic)


@pytest.mark.parametrize(
    "window", ["yesterday", "3 days ago", "last week", "since monday", "since dec 1", "noon"]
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


def test_no_shell_gather_line_splices_the_operator_text() -> None:
    """A `!` gather line runs in a shell before any validation, so $ARGUMENTS there is a quote break-out (review 86284d28.1)."""
    lines = BRIEF.read_text(encoding="utf-8").splitlines()
    assert not [ln for ln in lines if ln.startswith("!") and "$ARGUMENTS" in ln]


def test_the_rerun_instruction_names_the_window_alphabet() -> None:
    """The model's own --since rerun admits only the gatherer's alphabet, so a quote never reaches the shell (review e1bc6c54.1)."""
    assert "nothing but letters, digits, spaces, colons and dashes" in BRIEF.read_text(
        encoding="utf-8"
    )

"""`scripts/dev/brief_facts.py`: the read-only gatherer behind /r-brief, and the exactness of brief.md's allowed-tools."""

from __future__ import annotations

import ast
import datetime
import importlib.util
import json
import os
import pathlib
import re
import shlex
import string
import subprocess
from typing import Any, cast

import pytest

from rediacc_ci import paths

SCRIPT = paths.CI_DIR.parent / "scripts" / "dev" / "brief_facts.py"
BRIEF = paths.CI_DIR.parent / ".claude" / "commands" / "r-brief.md"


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
    # The plan counter and the survey rebuild run the real plan modules, which a faked subprocess cannot serve; the bars are tested on their own below.
    monkeypatch.setattr(mod, "_done_at_ref", lambda *_: None)
    monkeypatch.setattr(mod, "fresh_survey", lambda *_: (None, "stubbed"))
    monkeypatch.setattr(mod, "HISTORY", pathlib.Path(os.devnull))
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
    # The gatherer, and since ab7cf81afd the verbs of the ticking step alone: no bare git, npm, npx or worklist.py prefix.
    assert entries == [
        "Bash(python3 scripts/dev/brief_facts.py:*)",
        "Bash(python3 .claude/hooks/stop/worklist.py --plan-investigate:*)",
        "Bash(python3 .claude/hooks/stop/worklist.py --plan-tick:*)",
        "Bash(git merge-base --is-ancestor:*)",
        "Bash(npm run check:ci-plan-boxes:*)",
        "Bash(npm run check:ci-plan-record:*)",
    ]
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
    # The plan counter and the survey rebuild run the real plan modules, which a faked subprocess cannot serve; the bars are tested on their own below.
    monkeypatch.setattr(mod, "_done_at_ref", lambda *_: None)
    monkeypatch.setattr(mod, "fresh_survey", lambda *_: (None, "stubbed"))
    monkeypatch.setattr(mod, "HISTORY", pathlib.Path(os.devnull))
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
    # The plan counter and the survey rebuild run the real plan modules, which a faked subprocess cannot serve; the bars are tested on their own below.
    monkeypatch.setattr(mod, "_done_at_ref", lambda *_: None)
    monkeypatch.setattr(mod, "fresh_survey", lambda *_: (None, "stubbed"))
    monkeypatch.setattr(mod, "HISTORY", pathlib.Path(os.devnull))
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
    # The plan counter and the survey rebuild run the real plan modules, which a faked subprocess cannot serve; the bars are tested on their own below.
    monkeypatch.setattr(mod, "_done_at_ref", lambda *_: None)
    monkeypatch.setattr(mod, "fresh_survey", lambda *_: (None, "stubbed"))
    monkeypatch.setattr(mod, "HISTORY", pathlib.Path(os.devnull))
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


# --- progress bars (operator request 2026-12-12: visual progress in /r-brief) ---

SURVEY_FIXTURE = """# survey

## Totals

| group | boxes |
|---|---|
| CODE-START | 1 |
| CODE-LEAD | 9 |
| HELD | 20 |
| IN-LEASE | 3 |
| PRESENT | 2 |
| LIVE-BENCH | 4 |
| HAND-DRILL | 6 |
| GITHUB | 5 |
| LANDED-UNTICKED | 1 |
| UNSURE | 2 |
| NEW-GROUP | 3 |
| total | 56 |

## CODE boxes clustered by shared files

### Startable now

| id | plan | boxes (sig8) | unlock | Owns (files) | accept |
|---|---|---|---|---|---|
| CL-A | PLAN-a.md | A1 `aaaaaaaa` | none | x | y |
| CL-B | PLAN-b.md | B1 `bbbbbbbb` | none | x | y |
"""


def test_the_bar_is_exactly_its_width_and_keeps_every_nonzero_part() -> None:
    mod = _load()
    out = mod.bar([(2500, "#"), (1, "+"), (0, "-"), (499, "~")], 60)
    assert len(out) == 60
    assert "+" in out, "a 1-box slice rounded to nothing"
    assert "-" not in out, "an empty slice drew a cell"
    # Control: the shares follow the counts.
    assert out.count("#") > out.count("~") > out.count("+")
    assert mod.bar([], 60) == "(no boxes)"


def test_survey_groups_read_the_totals_table_without_the_total_row() -> None:
    mod = _load()
    groups = mod.survey_groups(SURVEY_FIXTURE)
    assert groups["CODE-LEAD"] == 9
    assert groups["GITHUB"] == 5
    assert "total" not in groups
    assert "group" not in groups
    assert sum(groups.values()) == 56


def test_every_survey_group_maps_to_a_drawn_slice() -> None:
    mod = _load()
    drawn = {name for name, _ in mod.SLICES}
    assert set(mod.SLICE_OF_GROUP.values()) <= drawn
    glyphs = [g for _, g in mod.SLICES]
    assert len(set(glyphs)) == len(glyphs), "two slices share a glyph"


def test_startable_rows_list_the_startable_table_only() -> None:
    mod = _load()
    rows = mod.startable_rows(SURVEY_FIXTURE)
    assert rows == ["CL-A: PLAN-a.md, A1 `aaaaaaaa`", "CL-B: PLAN-b.md, B1 `bbbbbbbb`"]
    assert mod.startable_rows("## Totals\n| a | 1 |\n") == []


def test_progress_bars_split_done_by_tree_and_report_the_change(monkeypatch, tmp_path) -> None:
    mod = _load()
    queue = tmp_path / "QUEUE.md"
    queue.write_text("- Boxes done: 100 of 150 (66%).\n")
    survey = tmp_path / "s.md"
    survey.write_text(SURVEY_FIXTURE)
    monkeypatch.setattr(mod, "QUEUE", queue)
    monkeypatch.setattr(mod, "fresh_survey", lambda *_: (survey, "fixture"))
    monkeypatch.setattr(mod, "_done_at_ref", lambda ref, *_: {"origin/main": 60, "pr": 80}[ref])
    monkeypatch.setattr(mod, "_open_pr_head", lambda *_: ("#1 on pr", "pr"))
    monkeypatch.setattr(
        mod,
        "_queue_counts",
        lambda: {"running": 1, "pending": 2, "set aside": 3, "landed today": 4},
    )
    history = tmp_path / "h.jsonl"
    first = mod.progress_bars("b", history)

    def count(text: str, name: str) -> int:
        m = re.search(re.escape(name) + r"\s+(\d+)\s", text)
        assert m, name
        return int(m.group(1))

    assert count(first, "done, on main") == 60
    assert count(first, "done, in the open PR") == 20
    assert count(first, "done, on the development branch") == 20
    assert count(first, "codeable now") == 10
    assert count(first, "live runs") == 10
    assert count(first, "landed, not ticked") == 3
    assert count(first, "outside us (GitHub, time, operator)") == 5
    # An unknown group and the judge-pending group are unclassified, never counted as outside us.
    assert count(first, "not yet classified") == 5
    assert "since last brief" not in first
    queue.write_text("- Boxes done: 103 of 150 (68%).\n")
    second = mod.progress_bars("b", history)
    assert "(+3 since last brief)" in second, second
    # Control: an unreadable main count is said, not hidden as zero.
    monkeypatch.setattr(mod, "_done_at_ref", lambda *_: None)
    assert "main's count unreadable" in mod.progress_bars("b", history)


def test_the_pr_slice_reads_the_open_pr_of_this_branch_not_only_the_landing_tree(
    monkeypatch, tmp_path
) -> None:
    """2026-12-12: the bar showed 0 in the open PR while draft #607 on the development branch was open, because it only read the landing tree's branch."""
    mod = _load()
    monkeypatch.setattr(mod, "LANDING_TREE", tmp_path / "no-landing")
    prs = '[{"number": 7, "headRefName": "other", "headRefOid": "", "isDraft": false}, {"number": 607, "headRefName": "dev-1", "headRefOid": "", "isDraft": true}]'

    class Done:
        def __init__(self, rc, out=""):
            self.returncode, self.stdout, self.stderr = rc, out, ""

    def fake(cmd, *_a, **_k):
        if cmd[:3] == ["gh", "pr", "list"]:
            return Done(0, prs)
        return Done(1)

    monkeypatch.setattr(mod.subprocess, "run", fake)
    label, ref = mod._open_pr_head("dev-1")
    assert ref == "origin/dev-1", ref
    assert label.startswith("#607 draft"), label
    # Control: no open PR at all leaves the slice empty.
    monkeypatch.setattr(
        mod.subprocess, "run", lambda cmd, *_a, **_k: Done(0, "[]") if cmd[0] == "gh" else Done(1)
    )
    assert mod._open_pr_head("dev-1") == ("", "")


# --- the survey's facts sidecar (operator ruling ASKED:2026-12-17T07:1xZ, option A) ---

SIG = "a" * 64


def _facts(**over: Any) -> dict[str, Any]:
    facts: dict[str, Any] = {
        "version": 1,
        "dry_run": False,
        "written_at": "2026-12-17T07:00:00Z",
        "state_sig": SIG,
        "totals": {"CODE-START": 7, "LIVE-VM": 4, "LIVE-PROD": 2, "GITHUB": 1},
        "targets": [
            {"target": "vm", "startable": 3, "state": "unstaffed", "item": ""},
            {"target": "prod", "startable": 1, "state": "staffed", "item": "#abc12345"},
        ],
        # The shape `wl_survey.facts_doc` emits (dd28b82cf6): boxes are {plan, sig} objects, no cluster-level plan.
        "clusters": {
            "startable": [
                {
                    "id": "CL-S",
                    "boxes": [{"plan": "agent/plans/PLAN-side.md", "sig": "11111111"}],
                    "files": ["scripts/side.py"],
                },
                {
                    "id": "CL-M",
                    "boxes": [
                        {"plan": "agent/plans/PLAN-a.md", "sig": f"{n}" * 8} for n in range(1, 5)
                    ]
                    + [{"plan": "agent/plans/PLAN-b.md", "sig": "99999999"}],
                    "files": [],
                },
            ],
            "held": [
                {
                    "id": "CL-H",
                    "boxes": [{"plan": "agent/plans/PLAN-h.md", "sig": "hhhhhhhh"}],
                    "files": ["x"],
                }
            ],
        },
        "leverage": [
            {
                "plan": "agent/plans/PLAN-side.md",
                "sig": "22222222",
                "id": "L1",
                "target": "vm",
                "command": "live-proof vm x",
                "ticks": 3,
                "held": 2,
                "sole": True,
                "drills": [],
            }
        ],
        "small_pieces": {
            letter: [{"plan": "agent/plans/PLAN-side.md", "sig": "33333333", "why": "w"}]
            if letter == "a"
            else []
            for letter in "abcdefg"
        },
    }
    facts.update(over)
    return facts


def _write_survey(
    sdir: pathlib.Path, facts: dict[str, Any] | None, md: str = SURVEY_FIXTURE
) -> pathlib.Path:
    sdir.mkdir(exist_ok=True)
    survey = sdir / "b-20261217T0700Z.md"
    survey.write_text(md + f"\nstate_sig: {SIG}\n")
    if facts is not None:
        (sdir / "b-20261217T0700Z.facts.json").write_text(json.dumps(facts))
    return survey


def test_the_facts_sidecar_is_preferred_over_the_markdown(tmp_path) -> None:
    mod = _load()
    survey = _write_survey(tmp_path / "s", _facts())
    assert mod.facts_path(survey).name == "b-20261217T0700Z.facts.json"
    facts = mod.read_facts(survey)
    assert facts is not None
    # The markdown says CODE-LEAD 9; the sidecar has no CODE-LEAD at all, so its totals won.
    assert mod.groups_of(survey.read_text(), facts) == facts["totals"]
    # Labels come from plan and sig; a cluster over two plans names both, and more than three boxes are counted.
    assert mod.startable_of(survey.read_text(), facts) == [
        "CL-S: PLAN-side.md, `11111111`",
        "CL-M: PLAN-a.md + PLAN-b.md, 5 boxes",
    ]
    queue = tmp_path / "QUEUE.md"
    queue.write_text("- Boxes done: 1 of 20 (5%).\n")
    out = mod.box_status("b", survey_dir=tmp_path / "s", queue=queue)
    assert "| LIVE-VM | 4 |" in out, out
    assert "| CODE-LEAD | 9 |" not in out, out
    assert "| vm | 3 | unstaffed |" in out, out
    assert "facts file" in out, out
    # Control: with no sidecar the markdown parsers answer, as before.
    bare = _write_survey(tmp_path / "bare", None)
    assert mod.read_facts(bare) is None
    assert mod.groups_of(bare.read_text(), None)["CODE-LEAD"] == 9
    out = mod.box_status("b", survey_dir=tmp_path / "bare", queue=queue)
    assert "| CODE-LEAD | 9 |" in out, out


def test_a_sidecar_of_another_state_or_version_is_not_trusted(tmp_path) -> None:
    mod = _load()
    survey = _write_survey(tmp_path / "s", _facts(state_sig="b" * 64))
    assert mod.read_facts(survey) is None, "a sidecar of another state_sig was read"
    survey = _write_survey(tmp_path / "v", _facts(version=2))
    assert mod.read_facts(survey) is None, "a sidecar of an unknown version was read"
    survey = _write_survey(tmp_path / "k", {"version": 1})
    assert mod.read_facts(survey) is None, "a sidecar missing its keys was read"


def test_a_dry_run_sidecar_says_so(tmp_path) -> None:
    mod = _load()
    survey = _write_survey(tmp_path / "s", _facts(dry_run=True))
    queue = tmp_path / "QUEUE.md"
    queue.write_text("- Boxes done: 1 of 20 (5%).\n")
    assert "dry run" in mod.box_status("b", survey_dir=survey.parent, queue=queue)


def test_live_vm_and_live_prod_boxes_are_counted_as_live(monkeypatch, tmp_path) -> None:
    """The consultation of 2026-12-17 found SLICE_OF_GROUP without LIVE-VM and LIVE-PROD, so their boxes drew as not yet classified and the live-boxes-owed line left them out."""
    mod = _load()
    for group in ("LIVE-VM", "LIVE-PROD", "LIVE-BENCH", "LIVE-HOSTINGER", "CLOSED-BY-RULING"):
        assert group in mod.SLICE_OF_GROUP, group
    assert mod.SLICE_OF_GROUP["LIVE-VM"] == mod.SLICE_OF_GROUP["LIVE-PROD"] == "live runs"
    queue = tmp_path / "QUEUE.md"
    queue.write_text("- Boxes done: 6 of 20 (30%).\n")
    survey = _write_survey(tmp_path / "s", _facts())
    monkeypatch.setattr(mod, "QUEUE", queue)
    monkeypatch.setattr(mod, "fresh_survey", lambda *_a, **_k: (survey, "fixture"))
    monkeypatch.setattr(mod, "_done_at_ref", lambda *_: 6)
    monkeypatch.setattr(mod, "_open_pr_head", lambda *_: ("", ""))
    monkeypatch.setattr(
        mod,
        "_queue_counts",
        lambda: {"running": 0, "pending": 0, "set aside": 0, "landed today": 0},
    )
    out = mod.progress_bars("b", tmp_path / "h.jsonl")
    m = re.search(r"live runs\s+(\d+)\s", out)
    assert m, out
    assert int(m.group(1)) == 6, out
    assert not re.search(r"not yet classified\s+[1-9]", out), out
    owed = re.search(r"live boxes still owed: (.*)", out)
    assert owed, out
    assert "vm 4" in owed.group(1), out
    assert "prod 2" in owed.group(1), out


def test_a_stale_survey_with_a_short_budget_prints_its_age_instead_of_compiling(
    monkeypatch, tmp_path
) -> None:
    mod = _load()
    survey = _write_survey(tmp_path / "s", _facts())
    os.utime(survey, (1, 1))
    monkeypatch.setenv("CLAUDE_CODE_SESSION_ID", "d778be9d-x")
    calls: list[Any] = []

    def no_compile(*a: Any, **_k: Any) -> Any:
        calls.append(a)
        raise AssertionError("compiled with no budget left")

    monkeypatch.setattr(mod.subprocess, "run", no_compile)
    path, how = mod.fresh_survey("b", tmp_path / "s", budget_s=20)
    assert path == survey
    assert not calls
    assert "min old" in how, how
    assert "no time left to rebuild" in how, how
    # Control: with room for a compile, the rebuild runs, under a timeout that fits the budget.
    seen: dict[str, Any] = {}

    class Done:
        returncode, stdout, stderr = 1, "", "boom"

    def compile_(cmd: list[str], *_a: Any, **k: Any) -> Any:
        seen.update(cmd=cmd, timeout=k.get("timeout"))
        return Done()

    monkeypatch.setattr(mod.subprocess, "run", compile_)
    path, how = mod.fresh_survey("b", tmp_path / "s", budget_s=110)
    assert "--writers-now-survey" in seen["cmd"], seen
    assert seen["timeout"] <= 110, seen
    assert path == survey
    assert "rebuild failed" in how, how


def test_a_compile_that_runs_out_of_time_falls_back_to_the_stale_survey(
    monkeypatch, tmp_path
) -> None:
    mod = _load()
    survey = _write_survey(tmp_path / "s", _facts())
    os.utime(survey, (1, 1))
    monkeypatch.setenv("CLAUDE_CODE_SESSION_ID", "d778be9d-x")

    def slow(cmd: list[str], *_a: Any, **k: Any) -> Any:
        raise subprocess.TimeoutExpired(cmd, k.get("timeout") or 0)

    monkeypatch.setattr(mod.subprocess, "run", slow)
    path, how = mod.fresh_survey("b", tmp_path / "s", budget_s=110)
    assert path == survey
    assert "timed out" in how, how


def test_a_read_that_outruns_the_budget_is_cut_off_and_said(monkeypatch) -> None:
    """2026-12-17: `./run.sh worktree leases` took 128 s, past the whole 120 s expansion, and `_run` had no timeout."""
    mod = _load()
    seen: dict[str, Any] = {}

    def slow(cmd: list[str], *_a: Any, **k: Any) -> Any:
        seen["timeout"] = k.get("timeout")
        raise subprocess.TimeoutExpired(cmd, k.get("timeout") or 0)

    monkeypatch.setattr(mod.subprocess, "run", slow)
    out = mod._run(["./run.sh", "worktree", "leases"], 30)
    assert out.startswith("(timed out after "), out
    assert "worktree leases" in out, out
    assert seen["timeout"] is not None
    assert seen["timeout"] <= mod.EXPANSION_LIMIT_S


def test_the_status_table_is_read_for_this_session(monkeypatch) -> None:
    mod = _load()
    calls: list[list[str]] = []

    def fake(cmd: list[str], **_kw: Any) -> Any:
        calls.append(cmd)
        return subprocess.CompletedProcess(cmd, 0, stdout="x\n", stderr="")

    monkeypatch.setattr(subprocess, "run", fake)
    monkeypatch.setattr(mod, "_done_at_ref", lambda *_: None)
    monkeypatch.setattr(mod, "fresh_survey", lambda *_: (None, "stubbed"))
    monkeypatch.setattr(mod, "HISTORY", pathlib.Path(os.devnull))
    monkeypatch.setenv("CLAUDE_CODE_SESSION_ID", "d778be9d-rest")
    mod.gather("24 hours ago")
    status = [c for c in calls if "--status" in c and "worklist.py" in " ".join(c)]
    assert status == [["python3", ".claude/hooks/stop/worklist.py", "--status", "d778be9d"]]
    # Control: with no session id the section says so rather than printing the verb's usage.
    monkeypatch.delenv("CLAUDE_CODE_SESSION_ID")
    calls.clear()
    assert "no session id" in dict(mod.gather("24 hours ago"))["Status table"]
    assert not [c for c in calls if "--status" in c and "worklist.py" in " ".join(c)]


def test_brief_md_names_the_facts_file_as_the_box_status_source() -> None:
    assert ".facts.json" in BRIEF.read_text()


# ---- WR6 (agent/plans/PLAN-worklist-retirement.md): the worklist-health fact replaces the raw open listing


def test_worklist_health_counts_states_ages_origins_and_lists_the_waiting_rows():
    mod = _load()
    now = datetime.datetime(2026, 12, 19, 12, 0, tzinfo=datetime.UTC)
    items = [
        {"id": "a1", "state": " ", "text": "(d778be9d) fix x", "upd": "2026-12-19T00:00:00Z"},
        {
            "id": "a2",
            "state": " ",
            "text": "(d778be9d) note  [report-fold:aa from agent a1]",
            "upd": "2026-12-15T00:00:00Z",
        },
        {
            "id": "a3",
            "state": " ",
            "text": "(d778be9d) stale thing here",
            "upd": "2026-12-01T00:00:00Z",
        },
        {
            "id": "a4",
            "state": " ",
            "text": "(d778be9d) stale thing here too",
            "upd": "2026-12-02T00:00:00Z",
        },
        {"id": "q1", "state": "?", "text": "(d778be9d) pick a colour", "lastnote": "DEFAULT: blue"},
        {"id": "l1", "state": ">", "text": "(d778be9d) writer running"},
        {"id": "x1", "state": "x", "text": "(d778be9d) done"},
    ]
    out = mod.worklist_health(items, retired=5, now=now)
    assert out.splitlines()[0] == "open 4, waiting on the operator [?] 1, leased [>] 1, retired 5"
    assert "under 2 days 1, 2 to 7 days 1, over 7 days 2" in out
    assert "report fold 1" in out
    assert "hand-added 3" in out
    assert "stale thing here (2)" in out
    assert "[?] #q1 (d778be9d) pick a colour -- DEFAULT: blue" in out
    assert "[>] #l1" in out
    assert "#x1" not in out, "a done row is no open row"


def test_control_the_brief_no_longer_dumps_the_open_listing():
    """Review finding b406516b.3: the control reads the parsed calls, so a reordered or respaced argument list still reds."""
    text = SCRIPT.read_text(encoding="utf-8")
    strings = {
        n.value
        for n in ast.walk(ast.parse(text))
        if isinstance(n, ast.Constant) and isinstance(n.value, str)
    }
    assert not any("--open" in x for x in strings), (
        "no string of the brief passes --open to the worklist (review finding afb3d800.2)"
    )
    assert '("Worklist health", _worklist_health())' in text


def test_control_a_pile_of_leased_rows_is_capped():
    mod = _load()
    now = datetime.datetime(2026, 12, 19, 12, 0, tzinfo=datetime.UTC)
    items = [
        {
            "id": "l%02d" % n,
            "state": ">",
            "text": "lease %d" % n,
            "upd": "2026-12-%02dT00:00:00Z" % (n % 28 + 1),
        }
        for n in range(25)
    ]
    out = mod.worklist_health(items, retired=0, now=now)
    assert sum(1 for line in out.splitlines() if line.startswith("[>] #")) == mod.LEASED_SHOWN
    assert "[>] and 15 more leased row(s)" in out

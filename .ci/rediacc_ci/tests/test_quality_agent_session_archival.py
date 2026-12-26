"""`rediacc_ci.quality.agent_session_archival`, its pure core and the one mirror the gate carries.

WHAT THIS ADDS TO THE GATE'S OWN `--selftest`. Those controls plant into a TEXT roster and assert which directories a finding accuses; they exercise the judgment through one path. The cases here drive the individual functions directly, at their boundaries and with their arguments out of order, which is where a helper that happens to agree with the roster fixture stops agreeing.

THE MIRROR. `rediacc_ci.quality.agent_session_archival_gate` restates `wl_store.AGENT_RESERVED_DIRS` as `RESERVED_MIRROR`, used by its controls alone; the running gate reads the hook's own set. The copy exists so the controls still run on a checkout with no `.claude/`, and the only thing that makes that copy payable is a test comparing the two in BOTH directions, which is the first case below.
A mirror nobody compares is a second definition.

THE REST IS THE PURE CORE. `idle_hours`, `due_after_hours`, `classify_due`, `vacuity_reason`, `label_for` and `move_refusal` take data and return data: no git, no filesystem, no clock, so every case is a literal in and a literal out.
"""

import ast
import dataclasses
import importlib
import pathlib
import sys
from typing import TypedDict, Unpack

import pytest

from rediacc_ci import paths
from rediacc_ci.quality import agent_session_archival as ASA

HOOKS = paths.hooks_stop_dir()
GATE_DIR = paths.quality_dir()

NOW = 1_758_500_000.0
DAY = 86400.0
HOUR = ASA.SECONDS_PER_HOUR


def _gate_module():
    """`rediacc_ci.quality.agent_session_archival_gate` imported as a MODULE, for its mirror and its fixtures. Nothing here calls `main`."""
    return importlib.import_module("rediacc_ci.quality.agent_session_archival_gate")


def _sessions(*pairs: tuple[str, float, bool]) -> list[ASA.Session]:
    return [ASA.Session(name=n, ts=NOW - h * HOUR, dead=d) for n, h, d in pairs]


# --------------------------------------------------------------------------- The mirror.


def test_the_reserved_mirror_matches_the_hook_in_both_directions():
    """A SKIP when `.claude/` is absent, not a failure: that absence is exactly the condition the mirror exists to survive, and failing here would demand the dependency the copy is there to avoid."""
    if not HOOKS.is_dir():
        pytest.skip("%s is absent; the mirror exists precisely for that case" % HOOKS)
    paths.on_sys_path(HOOKS)
    wl_store = pytest.importorskip("wl_store")
    gate = _gate_module()
    assert set(gate.RESERVED_MIRROR) == set(wl_store.AGENT_RESERVED_DIRS)


def test_the_config_on_disk_carries_a_numeric_grace_days():
    """The gate refuses with CANNOT RUN when this key is missing, so its absence would turn every run into an exit 77 that reads as an environment problem rather than as a deleted line."""
    root = paths.repo_root()
    config = ASA.load_config(root)
    assert isinstance(config["grace_days"], (int, float))
    assert float(config["grace_days"]) > 0


# --------------------------------------------------------------------------- The clocks.


def test_idle_hours_is_the_gap_and_idle_days_is_that_over_24():
    session = _sessions(("a", 48.0, True))[0]
    assert ASA.idle_hours(session, NOW) == pytest.approx(48.0)
    assert ASA.idle_days(session, NOW) == pytest.approx(2.0)


def test_a_stamp_in_the_future_reads_as_zero_rather_than_negative():
    """Two machines writing one tree have skewed clocks, and a negative age sorts ahead of everything: the oldest directory would print as the youngest."""
    future = ASA.Session(name="skewed", ts=NOW + 10 * HOUR, dead=True)
    assert ASA.idle_hours(future, NOW) == 0.0
    assert ASA.idle_days(future, NOW) == 0.0


def test_the_due_threshold_stacks_the_grace_on_top_of_the_horizon():
    """14 in the config means 14 days ON TOP of the hook's 24 hours, not 14 in total. A reader who has to work that out from the code is a reader who will retune the wrong number."""
    assert ASA.due_after_hours(14, 24) == 360.0
    assert ASA.due_after_hours(0, 24) == 24.0
    assert ASA.due_after_hours(14, 0) == 336.0


# --------------------------------------------------------------------------- classify_due.


def test_classify_due_needs_both_the_oracle_and_the_clock():
    ancient_live = _sessions(("live", 9000.0, False))
    assert ASA.classify_due(ancient_live, grace_days=14, dead_hours=24, now=NOW) == []
    ancient_dead = _sessions(("gone", 9000.0, True))
    assert [
        s.name for s in ASA.classify_due(ancient_dead, grace_days=14, dead_hours=24, now=NOW)
    ] == ["gone"]


@pytest.mark.parametrize(
    ("hours", "due"),
    [(359.9, False), (360.0, True), (360.1, True), (0.0, False)],
)
def test_the_grace_boundary_is_inclusive_and_fires_on_the_far_side_only(hours, due):
    found = ASA.classify_due(_sessions(("x", hours, True)), grace_days=14, dead_hours=24, now=NOW)
    assert bool(found) is due


def test_the_overdue_list_is_oldest_first_whatever_order_it_arrives_in():
    """Sorted by the stamp rather than by name or by input order: a reader clears the oldest first, and the enumeration's own order is an accident of `iterdir`."""
    scrambled = _sessions(("young", 400.0, True), ("old", 9000.0, True), ("mid", 700.0, True))
    assert [s.name for s in ASA.classify_due(scrambled, grace_days=14, dead_hours=24, now=NOW)] == [
        "old",
        "mid",
        "young",
    ]


def test_an_empty_roster_produces_no_findings_rather_than_raising():
    """The floor is a separate refusal. Making `findings()` raise on empty would put the vacuity decision in two places, and the caller's version would be the one nobody reads."""
    assert ASA.findings([], grace_days=14, dead_hours=24, now=NOW) == []


def test_the_finding_names_the_directory_the_age_and_the_verb():
    found = ASA.findings(
        _sessions(("abcd1234", 400.0, True)), grace_days=14, dead_hours=24, now=NOW
    )
    assert len(found) == 1
    assert found[0].code == "S1"
    assert "agent/abcd1234/" in found[0].message
    assert "16.7 days" in found[0].message
    assert "--move abcd1234" in found[0].message


# --------------------------------------------------------------------------- The floor.


def test_vacuity_reason_is_empty_only_when_the_gate_really_looked():
    live = _sessions(("a", 1.0, False))
    assert ASA.vacuity_reason(live, archive_exists=True) == ""
    assert "below the floor" in ASA.vacuity_reason([], archive_exists=True)
    assert "nowhere to archive" in ASA.vacuity_reason(live, archive_exists=False)


def test_a_missing_archive_is_reported_ahead_of_a_thin_roster():
    """Both wrong at once names the archive, because that is the one a reader can fix: an empty `agent/` is a symptom of a checkout, a missing `agent/archive/` is a directory somebody deleted."""
    assert "nowhere to archive" in ASA.vacuity_reason([], archive_exists=False)


# --------------------------------------------------------------------------- Labels.


@pytest.mark.parametrize(
    ("branch", "label"),
    [
        ("0914-1", "0914-1"),
        ("feature/thing", "feature-thing"),
        ("release/v1.2.3", "release-v1.2.3"),
        ("2026-09-22-backfill", "2026-09-22-backfill"),
        ("", ""),
        ("///", ""),
        ("..", ""),
        (".hidden", "hidden"),
    ],
)
def test_label_for_produces_exactly_one_safe_directory_component(branch, label):
    got = ASA.label_for(branch)
    assert got == label
    assert "/" not in got
    assert not got.startswith(".")


def test_archive_rel_and_session_rel_are_the_only_spellings_of_the_two_paths():
    """Shared by the mover and by every message naming where a directory went, so a refusal cannot describe a path the move would not have used."""
    assert ASA.session_rel("abcd1234") == "agent/abcd1234"
    assert ASA.archive_rel("L", "abcd1234") == "agent/archive/L/abcd1234"
    assert ASA.archive_rel("L", "abcd1234").startswith(ASA.ARCHIVE_DIR + "/")


def test_stamp_text_round_trips_the_heading_format_the_sections_carry():
    assert ASA.stamp_text(NOW).endswith("Z")
    assert len(ASA.stamp_text(NOW)) == len("2026-09-22T00:00:00Z")


# --------------------------------------------------------------------------- move_refusal.

RESERVED = frozenset(
    {"archive", "programs", "worklist", "reggate", "plans", "ledgers", "pr", "legacy", "reviews"}
)


class MoveOverrides(TypedDict, total=False):
    """The facts a case may override on `CleanMove`."""

    session: str
    reserved: frozenset[str]
    exists: bool
    dead: bool
    forced: bool
    dirty: bool
    target_exists: bool
    label: str


@dataclasses.dataclass(frozen=True)
class CleanMove:
    """The facts of a move that is allowed; each case overrides the one it is about."""

    session: str = "abcd1234"
    reserved: frozenset[str] = RESERVED
    exists: bool = True
    dead: bool = True
    forced: bool = False
    dirty: bool = False
    target_exists: bool = False
    label: str = "2026-09-22-backfill"


def _refuse(**over: Unpack[MoveOverrides]) -> str:
    return ASA.move_refusal(**dataclasses.asdict(dataclasses.replace(CleanMove(), **over)))


def test_a_clean_move_is_allowed_so_the_refusals_below_mean_something():
    assert _refuse() == ""


@pytest.mark.parametrize(
    ("over", "needle"),
    [
        ({"session": "archive"}, "reserved directory"),
        ({"session": "a/b"}, "not a session directory name"),
        ({"session": ""}, "not a session directory name"),
        ({"label": ""}, "no archive label"),
        ({"exists": False}, "does not exist"),
        ({"dirty": True}, "race a live writer"),
        ({"dead": False}, "still LIVE"),
        ({"target_exists": True}, "already exists"),
    ],
)
def test_each_rail_refuses_for_its_own_reason(over, needle):
    assert needle in _refuse(**over)


def test_force_opens_the_live_door_and_nothing_else():
    """`--force` is the README's own same-day self-archival path. It must not also wave through a dirty tree, a reserved name or an occupied destination: those are not judgments about liveness."""
    assert _refuse(dead=False) != ""
    assert _refuse(dead=False, forced=True) == ""
    assert _refuse(dirty=True, forced=True) != ""
    assert _refuse(session="archive", forced=True) != ""
    assert _refuse(target_exists=True, forced=True) != ""


def test_a_reserved_name_is_refused_before_anything_reads_the_filesystem():
    """Order is load-bearing rather than tidy: `archive` is itself a name a careless `--move archive` would walk into, so it is refused even when every other fact says the move is fine."""
    assert "reserved directory" in _refuse(session="archive", exists=False, dirty=True, label="")


def test_every_reserved_name_is_refused_rather_than_only_the_first():
    assert all(_refuse(session=name) != "" for name in RESERVED)


def test_the_promotion_reminder_says_it_is_not_a_gate():
    """It is advisory by declaration. Nothing can verify mechanically whether a RULES.md line turned out to be true of the REPO, and a reminder that read as an obligation would be a check that cannot fire."""
    assert "RULES.md" in ASA.PROMOTION_REMINDER
    assert "TRAPS.md" in ASA.PROMOTION_REMINDER
    assert "not a gate" in ASA.PROMOTION_REMINDER


# --------------------------------------------------------------------------- The horizon comes from the hook's own variable.


def test_dead_hours_reads_the_hooks_own_environment_variable():
    assert ASA.dead_hours({}) == ASA.DEFAULT_DEAD_HOURS
    assert ASA.dead_hours({ASA.DEAD_HOURS_ENV: "6"}) == 6.0


def test_an_unparseable_horizon_falls_back_rather_than_raising():
    """A gate that crashed on a malformed env var would report an instrument failure for a value no operator set deliberately; the hook itself takes the same fallback."""
    assert ASA.dead_hours({ASA.DEAD_HOURS_ENV: "not-a-number"}) == ASA.DEFAULT_DEAD_HOURS
    assert ASA.dead_hours({ASA.DEAD_HOURS_ENV: ""}) == ASA.DEFAULT_DEAD_HOURS


def test_the_library_imports_nothing_from_the_hook_tree():
    """The pure half must stay runnable where `.claude/` is absent. The gate's entry point does the sys.path hop; the library must not, or a checkout without the hooks could not even import it to report the refusal."""
    source = pathlib.Path(ASA.__file__).read_text(encoding="utf-8")
    tree = ast.parse(source)
    imported = {
        alias.name.split(".")[0]
        for node in ast.walk(tree)
        if isinstance(node, ast.Import)
        for alias in node.names
    } | {
        (node.module or "").split(".")[0]
        for node in ast.walk(tree)
        if isinstance(node, ast.ImportFrom)
    }
    assert imported & {"wl_store", "wl_core", "wl_checks"} == set(), imported
    assert "hooks_stop_dir" not in source


def test_the_gate_entry_point_is_importable_and_its_floor_is_met():
    """A floor that is never reached is a floor that cannot fail, so the count is asserted here as well as inside the runner."""
    gate = _gate_module()
    assert gate.CONTROL_FLOOR >= 20
    assert gate.selftest() == 0
    assert sys.modules["rediacc_ci.quality.agent_session_archival_gate"] is gate


def test_a_worklist_publication_does_not_hold_a_review_directory():
    """A generated agent/pr/<branch>.md quotes item text and is rebuilt from the store; a hand-written doc naming the directory still blocks the prune."""
    texts = {
        "agent/pr/0101-8.md": ASA.PUBLISH_MARKER
        + "; edit the worklist -->\n- [ ] see agent/reviews/0101-9/clean.jsonl\n",
        "docs/notes.md": "see agent/reviews/0101-9/clean.jsonl\n",
    }
    assert ASA.citers_of(texts, ["0101-9"]) == {"docs/notes.md": ["agent/reviews/0101-9/"]}


def test_a_hand_written_doc_opening_with_the_publish_marker_still_holds_a_review_directory():
    """The exemption is for agent/pr/ only; the marker text at the top of a document elsewhere does not buy it."""
    texts = {
        "docs/forged.md": ASA.PUBLISH_MARKER + " -->\nsee agent/reviews/0101-9/clean.jsonl\n",
    }
    assert ASA.citers_of(texts, ["0101-9"]) == {"docs/forged.md": ["agent/reviews/0101-9/"]}


def _prune_setup(monkeypatch, tmp_path, files: dict[str, bytes]):
    """A prune of one due review directory (`0101-9`) over a tracked tree of `files`."""
    gate = _gate_module()
    for rel, data in files.items():
        target = tmp_path / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
    monkeypatch.setattr(gate.gitx, "ls_files", lambda *_a, **_k: sorted(files))
    monkeypatch.setattr(gate, "_review_dirs", lambda _root: [ASA.ReviewDir("0101-9", 0.0)])
    monkeypatch.setattr(gate, "_current_branch", lambda _root: "0202-1")
    monkeypatch.setattr(ASA, "retention_days", lambda _root: 1.0)
    return gate


def test_prune_refuses_when_a_ledger_or_shell_file_cites_the_directory(
    monkeypatch, tmp_path, capsys
):
    """The scan reads every tracked text file, not only a fixed extension list (review fb629e93.2)."""
    for rel in ("scripts/run.sh", "cfg/a.toml", "agent/plans/PLAN-x.md"):
        gate = _prune_setup(
            monkeypatch,
            tmp_path,
            {
                "agent/reviews/0101-9/clean.jsonl": b"{}\n",
                rel: b"see agent/reviews/0101-9/clean.jsonl\n",
            },
        )
        assert gate.prune_reviews(tmp_path, write=True) == 1
        assert (tmp_path / "agent/reviews/0101-9").exists()
        assert rel in capsys.readouterr().err


def test_an_append_only_record_or_the_pytest_trace_table_does_not_hold_the_prune(
    monkeypatch, tmp_path
):
    """A ledger, a worklist event log or a lesson queue (`*.jsonl`) is append-only and can never drop a citation, and the pytest trace table is regenerated from the tree, so neither holds the prune: git history keeps every file they cite. Before this rule the tip deadlocked on the review directory of branch 1104-1 (2026-12-16)."""
    gate = _prune_setup(
        monkeypatch,
        tmp_path,
        {
            "agent/reviews/0101-9/clean.jsonl": b"{}\n",
            "agent/ledgers/effort-outcomes.jsonl": b'{"e": "agent/reviews/0101-9/clean.jsonl"}\n',
            "agent/worklist/s.jsonl": b'{"t": "see agent/reviews/0101-9/x.md"}\n',
            ".ci/policy/pytest-impact.json": b'{"reads": {"t.py": ["agent/reviews/0101-9/x.md"]}}\n',
        },
    )
    assert gate.prune_reviews(tmp_path, write=True) == 0
    assert not (tmp_path / "agent/reviews/0101-9").exists()


def test_a_record_exemption_is_by_named_path_not_by_suffix_or_content():
    """Only the named append-only record paths and the one generated table are records (review 831ad345.2): a `.json` beside the trace table, a `.jsonl.md`, and a `.jsonl` golden or fixture outside those paths still hold."""
    cite = "agent/reviews/0101-9/x.md"
    texts = {
        ".ci/policy/other.json": cite,
        "docs/a.jsonl.md": cite,
        ".claude/rediacc_hooks/tests/goldens/g.jsonl": cite,
        "agent/ledgers/sub/a.jsonl": cite,
        "agent/ledgers/a.jsonl": cite,
        "agent/worklist/s.jsonl": cite,
        "agent/reggate/b.jsonl": cite,
        "agent/d778be9d/lessons/e20261203/pending.jsonl": cite,
        ".ci/policy/pytest-impact.json": cite,
    }
    assert sorted(ASA.citers_of(texts, ["0101-9"])) == [
        ".ci/policy/other.json",
        ".claude/rediacc_hooks/tests/goldens/g.jsonl",
        "agent/ledgers/sub/a.jsonl",
        "docs/a.jsonl.md",
    ]


def test_the_check_holds_a_code_cited_due_directory_instead_of_demanding_a_refused_prune(
    monkeypatch, tmp_path
):
    """S2 named `--prune-reviews --write` while the prune refused the same directory, so the tree could never go green. A directory still cited by code or docs is held, named with its citers; it is not a finding."""
    gate = _prune_setup(
        monkeypatch,
        tmp_path,
        {
            "agent/reviews/0101-9/clean.jsonl": b"{}\n",
            "tools/t.py": b"PATH = 'agent/reviews/0101-9/clean.jsonl'\n",
        },
    )
    monkeypatch.setattr(
        gate, "_review_dirs", lambda _root: [ASA.ReviewDir("0101-9", NOW - 2 * DAY)]
    )
    found, held = gate._s2(tmp_path, NOW)
    assert found == []
    assert len(held) == 1
    assert "agent/reviews/0101-9/" in held[0]
    assert "tools/t.py" in held[0]


def _run_world(monkeypatch, tmp_path, merged_days_ago: float):
    """`run()` over one live session and one review directory merged `merged_days_ago`, cited by a tracked code file."""
    gate = _prune_setup(
        monkeypatch,
        tmp_path,
        {
            "agent/reviews/0101-9/clean.jsonl": b"{}\n",
            "tools/t.py": b"PATH = 'agent/reviews/0101-9/clean.jsonl'\n",
        },
    )
    monkeypatch.setattr(
        gate, "_review_dirs", lambda _root: [ASA.ReviewDir("0101-9", NOW - merged_days_ago * DAY)]
    )
    monkeypatch.setattr(gate, "_gather", lambda _root: (_sessions(("a", 1.0, False)), 0))
    monkeypatch.setattr(gate, "_refuse_vacuity", lambda _root, _sessions: None)
    monkeypatch.setattr(gate, "_archive_labels", lambda _root: 0)
    monkeypatch.setattr(gate.time, "time", lambda: NOW)
    return gate


def test_run_exits_0_for_a_held_directory_inside_the_hold_grace(monkeypatch, tmp_path, capsys):
    """Retention 1 day: merged 2 days ago is due and cited, so held; the run exits 0 and names the citer and the day it reds."""
    gate = _run_world(monkeypatch, tmp_path, 2.0)
    assert gate.run(tmp_path, 14.0) == 0
    out = capsys.readouterr().out
    assert "S2-held agent/reviews/0101-9/" in out
    assert "tools/t.py" in out


def test_run_exits_1_once_the_hold_grace_has_passed(monkeypatch, tmp_path, capsys):
    """The hold is bounded (review 831ad345.1): past retention plus HOLD_GRACE_DAYS the citation no longer holds, and S2 reds naming the citer to re-point."""
    gate = _run_world(monkeypatch, tmp_path, 1.0 + ASA.HOLD_GRACE_DAYS + 0.5)
    assert gate.run(tmp_path, 14.0) == 1
    err = capsys.readouterr().err
    assert "S2 agent/reviews/0101-9/" in err
    assert "tools/t.py" in err


def test_the_check_still_reds_a_due_directory_only_records_cite(monkeypatch, tmp_path):
    """The control: with only an append-only record citing it the prune would succeed, so S2 stays a finding naming the prune."""
    gate = _prune_setup(
        monkeypatch,
        tmp_path,
        {
            "agent/reviews/0101-9/clean.jsonl": b"{}\n",
            "agent/ledgers/x.jsonl": b'{"e": "agent/reviews/0101-9/"}\n',
        },
    )
    found, held = gate._s2(tmp_path, NOW)
    assert held == []
    assert [f.code for f in found] == ["S2"]
    assert "--prune-reviews --write" in found[0].message


def test_an_unreadable_file_holds_nothing_and_the_finding_stands(monkeypatch, tmp_path):
    """A citer that cannot be read cannot prove a hold, so S2 stays red and the prune names the unreadable file."""
    gate = _prune_setup(monkeypatch, tmp_path, {"agent/reviews/0101-9/clean.jsonl": b"{}\n"})
    (tmp_path / "locked.txt").write_text("agent/reviews/0101-9/\n", encoding="utf-8")
    (tmp_path / "tools").mkdir()
    (tmp_path / "tools/t.py").write_text("'agent/reviews/0101-9/'\n", encoding="utf-8")
    monkeypatch.setattr(gate.gitx, "ls_files", lambda *_a, **_k: ["locked.txt", "tools/t.py"])
    real = pathlib.Path.read_bytes

    def refuse(self):
        if self.name == "locked.txt":
            raise PermissionError(13, "denied")
        return real(self)

    monkeypatch.setattr(pathlib.Path, "read_bytes", refuse)
    found, held = gate._s2(tmp_path, NOW)
    assert held == []
    assert [f.code for f in found] == ["S2"]


def test_prune_ignores_a_binary_file_and_deletes_an_uncited_directory(
    monkeypatch, tmp_path, capsys
):
    gate = _prune_setup(
        monkeypatch,
        tmp_path,
        {"agent/reviews/0101-9/clean.jsonl": b"{}\n", "img.bin": b"\0agent/reviews/0101-9/"},
    )
    assert gate.prune_reviews(tmp_path, write=True) == 0
    assert not (tmp_path / "agent/reviews/0101-9").exists()
    assert "deleted 1 director" in capsys.readouterr().out


def test_prune_does_not_report_a_directory_that_would_not_delete(monkeypatch, tmp_path, capsys):
    """rmtree(ignore_errors=True) hides a failed delete; the survivor is named and the run is rc 1 (review fb629e93.1)."""
    gate = _prune_setup(monkeypatch, tmp_path, {"agent/reviews/0101-9/clean.jsonl": b"{}\n"})
    monkeypatch.setattr(gate.shutil, "rmtree", lambda *_a, **_k: None)
    assert gate.prune_reviews(tmp_path, write=True) == 1
    out = capsys.readouterr()
    assert "could not delete agent/reviews/0101-9/" in out.err
    assert "deleted" not in out.out


def test_prune_refuses_when_a_tracked_file_cannot_be_read(monkeypatch, tmp_path, capsys):
    """An unreadable file may hold a citer, so it holds the prune and is named (review ac8e280b.1)."""
    gate = _prune_setup(monkeypatch, tmp_path, {"agent/reviews/0101-9/clean.jsonl": b"{}\n"})
    (tmp_path / "locked.txt").write_text("agent/reviews/0101-9/\n", encoding="utf-8")
    (tmp_path / "dir-or-link").mkdir()
    monkeypatch.setattr(gate.gitx, "ls_files", lambda *_a, **_k: ["locked.txt", "dir-or-link"])
    real = pathlib.Path.read_bytes

    def refuse(self):
        if self.name == "locked.txt":
            raise PermissionError(13, "denied")
        return real(self)

    monkeypatch.setattr(pathlib.Path, "read_bytes", refuse)
    assert gate.prune_reviews(tmp_path, write=True) == 1
    assert (tmp_path / "agent/reviews/0101-9").exists()
    err = capsys.readouterr().err
    assert "locked.txt" in err
    assert "dir-or-link" not in err


# --------------------------------------------------------------------------- `--status` names the review directories due within 48 hours (R20261117.7).


def _status_world(monkeypatch, dirs):
    gate = _gate_module()
    monkeypatch.setattr(gate, "_gather", lambda _root: (_sessions(("a", 1.0, False)), 0))
    monkeypatch.setattr(gate, "_refuse_vacuity", lambda _root, _sessions: None)
    monkeypatch.setattr(gate, "_review_dirs", lambda _root: dirs)
    monkeypatch.setattr(gate, "_current_branch", lambda _root: "work")
    monkeypatch.setattr(ASA, "retention_days", lambda _root: 14.0)
    monkeypatch.setattr(gate.time, "time", lambda: NOW)
    return gate


def test_status_prints_the_review_directory_due_in_36_hours(monkeypatch, tmp_path, capsys):
    day = ASA.SECONDS_PER_DAY
    gate = _status_world(monkeypatch, [ASA.ReviewDir("old-pr", NOW - 12.5 * day)])
    assert gate.status(tmp_path, 14.0) == 0
    out = capsys.readouterr().out
    assert "DUE SOON  agent/reviews/old-pr/ merged 12.5 days ago, due in 36.0 h" in out
    assert "1 review directory due within 48 h" in out


def test_status_names_no_directory_already_due_or_not_yet_near(monkeypatch, tmp_path, capsys):
    day = ASA.SECONDS_PER_DAY
    dirs = [ASA.ReviewDir("past", NOW - 14.1 * day), ASA.ReviewDir("young", NOW - 3 * day)]
    gate = _status_world(monkeypatch, dirs)
    assert gate.status(tmp_path, 14.0) == 0
    out = capsys.readouterr().out
    assert "DUE SOON" not in out
    assert "0 review directories due within 48 h" in out


def test_status_stays_exit_0_when_the_merge_dates_cannot_be_read(monkeypatch, tmp_path, capsys):
    gate = _status_world(monkeypatch, [])

    def refuse(_root):
        raise gate.CannotRunError("no gh")

    monkeypatch.setattr(gate, "_review_dirs", refuse)
    assert gate.status(tmp_path, 14.0) == 0
    assert "not read (no gh)" in capsys.readouterr().out

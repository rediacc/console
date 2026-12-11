"""A failed queue-signature or memory read in the writers-now round is named, not swallowed (PLAN-silent-failure-sweep SF10, operator ruling ASKED:2026-12-06T21:26Z).

Five handlers in `wl_writersnow` answered None with nothing said: the queue signature in `current_queue_sig`, `_queue_sig_now`, `capacity` and `start_round`, and the memory probe in `capacity`. Each keeps its answer (an unknown signature counts as moved, so no round is skipped on a guess; unknown memory is the documented no-cap reading), and each now names the exception type and message: on stderr, and where a durable record exists, in the facts (`sig_error`, `mem_error`) or the round row (`sig_error`), beside `ready_error`. Every firing case fails on the waived handlers.
"""

from __future__ import annotations

import json
import time

import pytest
import wl_cli
import wl_survey as SV

from rediacc_hooks.tests.test_wl_writersnow_ready import ME, NOW, WN, _survey


@pytest.fixture(autouse=True)
def said_nothing_yet(monkeypatch):
    monkeypatch.setattr(WN, "_SAID", set(), raising=False)


def _boom(kind, text):
    def raiser(*_a, **_k):
        raise kind(text)

    return raiser


def _capacity(tmp_path, **kw):
    rows = _survey(tmp_path, startable=[], rows=[("a1a1a1a1", "LIVE")])
    args = {"now": NOW, "sig_now": lambda: None, "mem_gb": lambda: None, "ready": list}
    args.update(kw)
    return WN.capacity(rows, ME, tmp_path, [], 2, set, **args)


def test_current_queue_sig_names_an_unreadable_queue_and_answers_none(
    tmp_path, monkeypatch, capsys
):
    monkeypatch.setattr(WN, "promoted_open_sigs", _boom(OSError, "QUEUE.md is a directory"))
    assert WN.current_queue_sig(tmp_path, []) is None
    err = capsys.readouterr().err
    assert (
        "wl_writersnow: the queue signature read failed (OSError: QUEUE.md is a directory)" in err
    )
    assert "counts as moved" in err


def test_control_a_readable_queue_prints_nothing(tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(WN, "promoted_open_sigs", lambda _root: ["a1a1a1a1"])
    assert WN.current_queue_sig(tmp_path, []) == WN.queue_sig(["a1a1a1a1"], [])
    assert capsys.readouterr().err == ""


def test_the_skip_judgment_names_a_reader_that_raises(tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(WN, "current_queue_sig", _boom(RuntimeError, "the queue is unreadable"))
    assert WN._queue_sig_now(tmp_path) is None
    err = capsys.readouterr().err
    assert "wl_writersnow: the skip judgment's queue signature read failed" in err
    assert "RuntimeError: the queue is unreadable" in err


def test_capacity_records_and_names_a_memory_probe_that_raises(tmp_path, capsys):
    got = _capacity(tmp_path, mem_gb=_boom(ValueError, "meminfo line malformed"))
    assert got["mem_gb"] is None
    assert got["mem_room"] is None
    assert got["mem_error"] == "ValueError: meminfo line malformed"
    assert "the memory probe failed (ValueError: meminfo line malformed)" in capsys.readouterr().err


def test_capacity_records_and_names_a_signature_read_that_raises(tmp_path, capsys):
    got = _capacity(tmp_path, sig_now=_boom(RuntimeError, "review records torn"))
    assert got["moved"] is True
    assert got["sig_error"] == "RuntimeError: review records torn"
    assert "RuntimeError: review records torn" in capsys.readouterr().err


def test_control_capacity_with_reads_that_answer_records_no_error(tmp_path, capsys):
    got = _capacity(tmp_path, mem_gb=lambda: 64.0, sig_now=lambda: "f" * 64)
    assert "mem_error" not in got
    assert "sig_error" not in got
    assert got["mem_room"] is not None
    assert capsys.readouterr().err == ""


def test_start_round_records_the_round_and_names_a_signature_read_that_raises(tmp_path, capsys):
    survey = tmp_path / "writers-now" / "1121-1-20261206T2200Z.md"
    row, _text = WN.start_round(
        tmp_path,
        ME[:8],
        str(survey),
        NOW,
        [],
        [],
        lambda _s: [],
        verdict=lambda: ([], []),
        sig_now=_boom(OSError, "reviews directory unreadable"),
    )
    assert row["open_sig"] is None
    assert row["sig_error"] == "OSError: reviews directory unreadable"
    assert WN.read_rounds(tmp_path)[-1]["sig_error"] == "OSError: reviews directory unreadable"
    assert "OSError: reviews directory unreadable" in capsys.readouterr().err
    # CONTROL: a signature that reads records no error.
    row, _text = WN.start_round(
        tmp_path,
        ME[:8],
        str(tmp_path / "writers-now" / "b.md"),
        NOW,
        [],
        [],
        lambda _s: [],
        verdict=lambda: ([], []),
        sig_now=lambda: "f" * 64,
    )
    assert "sig_error" not in row


# WC3: interface pins. Two writers of one round both took account migration 0220; each armed brief now quotes its own number.
ACCT = "private/account/drizzle"


def _migrations(tmp_path, names=("0001_a.sql", "0219_b.sql", "0220_c.sql", "meta")):
    folder = tmp_path / ACCT
    folder.mkdir(parents=True)
    for n in names:
        (folder / n).write_text("", encoding="utf-8")
    return tmp_path


def test_two_clusters_in_the_account_migrations_get_distinct_numbers(tmp_path):
    root = _migrations(tmp_path)
    pins = WN.migration_pins(
        {"CL-B": [ACCT + "/new_b.sql", "x.py"], "CL-A": ["private/account/**"]}, root
    )
    assert pins == {"CL-A": [ACCT + "/0221_*"], "CL-B": [ACCT + "/0222_*"]}


def test_control_one_cluster_gets_one_number_and_no_collision_note(tmp_path):
    root = _migrations(tmp_path)
    pins = WN.migration_pins({"CL-A": [ACCT + "/x.sql"], "CL-B": ["other/y.py"]}, root)
    assert pins == {"CL-A": [ACCT + "/0221_*"]}
    line = WN.pins_line(pins["CL-A"])
    assert "0221" in line
    assert "0222" not in line
    assert "collision" not in line
    assert "shared names" in line
    assert (
        WN.pins_line(()) == "Pins: no migration number; shared names (commands, routes, tables): -"
    )


def test_armed_drafts_quote_each_clusters_pin(tmp_path):
    root = _migrations(tmp_path / "repo")

    def cl(cid, files, blocker):
        b = SV.Blocker(ref="r", plan="PLAN-x.md", sig=blocker, id="i", cls="IN-LEASE", why="w")
        return SV.Cluster(
            id=cid, sigs=(cid,), plans=("PLAN-x.md",), files=tuple(files), blockers=(b,)
        )

    a = cl("CL-A", [ACCT + "/a.sql"], "aaaaaaaa")
    b = cl("CL-B", [ACCT + "/b.sql"], "bbbbbbbb")
    c = cl("CL-C", ["docs/x.md"], "cccccccc")

    class Model:
        rows = ()
        clusters = ()
        held = (a, b, c)

    out = tmp_path / "armed"
    assert wl_cli._survey_armed_drafts(SV, Model, out, root) == 3
    text = {
        k: (out / (k + ".md")).read_text(encoding="utf-8")
        for k in ("aaaaaaaa", "bbbbbbbb", "cccccccc")
    }
    assert "Pins: migration %s/0221_*;" % ACCT in text["aaaaaaaa"]
    assert "Pins: migration %s/0222_*;" % ACCT in text["bbbbbbbb"]
    assert "Pins: no migration number;" in text["cccccccc"]


def _snapshot(root, leases, written_at=None):
    path = root / ".ci" / "cache" / "leases-snapshot.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    doc = {"version": 1, "written_at": time.time() if written_at is None else written_at}
    doc["leases"] = leases
    path.write_text(json.dumps(doc), encoding="utf-8")


def _lease(changed=(), dirty=()):
    return {"changed": list(changed), "dirty": list(dirty), "commits": 1, "status": "idle"}


def test_an_unlanded_lease_migration_raises_the_next_pin(tmp_path):
    root = _migrations(tmp_path)
    _snapshot(root, {"l1": _lease(changed=[ACCT + "/0221_x.sql"])})
    pins = WN.migration_pins({"CL-A": [ACCT + "/a.sql"]}, root)
    assert pins == {"CL-A": [ACCT + "/0222_*"]}


def test_a_dirty_lease_migration_counts_too(tmp_path):
    root = _migrations(tmp_path)
    _snapshot(root, {"l1": _lease(dirty=[ACCT + "/0225_y.sql", "other/0999_z.sql"])})
    assert WN.migration_pins({"CL-A": [ACCT + "/a.sql"]}, root) == {"CL-A": [ACCT + "/0226_*"]}


def test_control_a_lease_without_migrations_leaves_the_disk_number(tmp_path):
    root = _migrations(tmp_path)
    _snapshot(root, {"l1": _lease(changed=["docs/x.md", ACCT + "/meta/_journal.json"])})
    assert WN.migration_pins({"CL-A": [ACCT + "/a.sql"]}, root) == {"CL-A": [ACCT + "/0221_*"]}


def test_a_stale_snapshot_falls_back_to_the_disk_and_says_so(tmp_path, capsys):
    root = _migrations(tmp_path)
    _snapshot(root, {"l1": _lease(changed=[ACCT + "/0230_x.sql"])}, written_at=1.0)
    assert WN.migration_pins({"CL-A": [ACCT + "/a.sql"]}, root) == {"CL-A": [ACCT + "/0221_*"]}
    assert "lease snapshot" in capsys.readouterr().err


@pytest.mark.parametrize(
    ("leases", "why"),
    [
        (None, "holds no `leases` map"),
        (["not", "a", "map"], "holds no `leases` map"),
        ({"l1": "not a row"}, "no usable `leases` map"),
    ],
)
def test_a_malformed_snapshot_raises_the_documented_runtime_error(tmp_path, leases, why):
    """`read_snapshot` refuses a snapshot whose `leases` is no map; only a map with a non-row value reaches the `leases` guard of `lease_migration_numbers`, so each case names the message of the check that raised."""
    root = _migrations(tmp_path)
    _snapshot(root, leases)
    with pytest.raises(RuntimeError, match=why):
        WN.lease_migration_numbers(root)


# WC3: the round's pins file, written before any writer starts.
TEXT_A = "add `rdc machine access` and the route `/api/doorbell/{id}` over table `doorbells`"
TEXT_B = "call `rdc machine access --json` and `/api/doorbell/{id}`; reads `doorbells` table"
TEXT_C = "runs `rdc repo up` and edits `docs/x.md`"


def test_two_clusters_naming_a_command_route_and_table_share_them():
    shared = WN.shared_names({"CL-A": TEXT_A, "CL-B": TEXT_B, "CL-C": TEXT_C})
    assert shared == {
        "command:rdc machine access": ["CL-A", "CL-B"],
        "route:/api/doorbell/{id}": ["CL-A", "CL-B"],
        "table:doorbells": ["CL-A", "CL-B"],
    }


def test_control_a_name_only_one_cluster_carries_is_no_pin():
    assert WN.shared_names({"CL-A": TEXT_A, "CL-C": TEXT_C}) == {}
    assert WN.shared_names({"CL-A": TEXT_A}) == {}


def test_round_pins_join_migrations_and_shared_names_and_the_file_reads_back(tmp_path):
    root = _migrations(tmp_path / "repo")
    pins = WN.round_pins(
        {"CL-A": [ACCT + "/a.sql"], "CL-B": [ACCT + "/b.sql"], "CL-C": ["docs/x.md"]},
        {"CL-A": TEXT_A, "CL-B": TEXT_B, "CL-C": TEXT_C},
        root,
        leases=dict,
    )
    assert pins["CL-A"]["migrations"] == [ACCT + "/0221_*"]
    assert pins["CL-B"]["migrations"] == [ACCT + "/0222_*"]
    assert "route:/api/doorbell/{id}" in pins["CL-B"]["shared"]
    assert "CL-C" not in pins
    out = tmp_path / "round-pins.json"
    WN.write_pins(out, pins)
    assert json.loads(out.read_text(encoding="utf-8")) == pins


def test_the_pins_line_quotes_shared_names_and_the_control_shows_a_dash():
    line = WN.pins_line([ACCT + "/0221_*"], ["table:doorbells"])
    assert line.endswith("(commands, routes, tables): table:doorbells")
    assert WN.pins_line((), ()).endswith("(commands, routes, tables): -")


def test_armed_drafts_quote_the_shared_names(tmp_path):
    def cl(cid, blocker):
        b = SV.Blocker(ref="r", plan="PLAN-x.md", sig=blocker, id="i", cls="IN-LEASE", why="w")
        return SV.Cluster(
            id=cid,
            sigs=(cid,),
            plans=("PLAN-x.md",),
            boxes=(("PLAN-x.md", cid.lower(), "B"),),
            blockers=(b,),
        )

    class Row:
        def __init__(self, sig, block):
            self.plan, self.sig, self.block = "PLAN-x.md", sig, block

    class Model:
        rows = (Row("cl-a", TEXT_A), Row("cl-b", TEXT_B))
        clusters = ()
        held = (cl("CL-A", "aaaaaaaa"), cl("CL-B", "bbbbbbbb"))

    out = tmp_path / "armed"
    assert wl_cli._survey_armed_drafts(SV, Model, out, tmp_path) == 2
    text = (out / "aaaaaaaa.md").read_text(encoding="utf-8")
    assert "table:doorbells" in text.split("Pins:")[1].splitlines()[0]

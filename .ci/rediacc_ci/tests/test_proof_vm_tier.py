"""`rediacc_ci.proof.vm_tier`: write, archive, read and the admit rule of the push guard, at schema 3.

Each case writes a real receipt file under a temporary root and judges it the way the guard does.
"""

from __future__ import annotations

import copy
import dataclasses
import json
import os
import re
import subprocess
from typing import TYPE_CHECKING, Any

import pytest

from rediacc_ci.proof import vm_tier as rc

if TYPE_CHECKING:
    import pathlib

TREE = "a" * 40
OTHER_TREE = "b" * 40
PTR = "c" * 40
DIGEST = "d" * 64
RENET = ("renet",)
ACCOUNT = ("account",)
BOTH = ("renet", "account")
APTR = "9" * 40


def make(**over: object) -> dict[str, Any]:
    base: dict[str, Any] = {
        "tier": "vm",
        "schema": 3,
        "status": rc.VERIFIED,
        "reason": None,
        "tree": TREE,
        "head": "e" * 40,
        "dirty": False,
        "inputs": DIGEST,
        "surfaces": ["cli-remote", "renet"],
        "submodules": {
            "private/renet": {"pointer": PTR, "checkout": PTR, "modified": False},
            "private/account": {"pointer": APTR, "checkout": APTR, "modified": False},
        },
        "renet": {"built": PTR, "modified": False, "sha256": "f" * 64, "deployed": PTR},
        "phases": {
            "renet": {"required": True, "ran": True},
            "account": {"required": False, "ran": False},
        },
        "gateway": {"mode": "reused", "port": 3000, "started": 1},
        "trigger": {"base": "origin/main", "via": "@{push}", "hits": ["x"], "sides": ["renet"]},
        "fleet": {"mode": "reused", "os": "ubuntu", "ips": ["1"], "landlock": {}},
        "forks": [],
        "steps": [
            {
                "id": "V1.2",
                "desc": "cross-repo",
                "rc": 0,
                "verdict": "ok",
                "ms": 5,
                "evidence": "ok",
            }
        ],
        "teardown": {"ok": True, "leftovers": []},
        "runId": "run-1",
        "startedAt": "2026-10-14T10:00:00Z",
        "finishedAt": "2026-10-14T10:01:00Z",
        "wallMs": 60000,
    }
    base.update(over)
    return base


def not_verified(**over: object) -> dict[str, Any]:
    return make(
        status=rc.NOT_VERIFIED,
        reason={"class": "fleet-unavailable", "detail": "ops up rc=1"},
        **over,
    )


# ------------------------------------------------------------------ write, archive, read


def test_write_creates_latest_and_the_tree_archive(tmp_path: pathlib.Path) -> None:
    out = rc.write(tmp_path, make())
    assert out == tmp_path / ".ci/cache/vm-check/receipt.json"
    assert json.loads(out.read_text())["tree"] == TREE
    assert rc.read_archive(tmp_path, TREE) == make()
    assert rc.read_latest(tmp_path) == make()


def test_a_later_run_on_another_tree_keeps_the_first_archive(tmp_path: pathlib.Path) -> None:
    rc.write(tmp_path, make())
    rc.write(tmp_path, not_verified(tree=OTHER_TREE))
    archived = rc.read_archive(tmp_path, TREE)
    latest = rc.read_latest(tmp_path)
    assert archived is not None
    assert latest is not None
    assert archived["status"] == rc.VERIFIED
    assert latest["status"] == rc.NOT_VERIFIED


def test_write_leaves_no_temp_files(tmp_path: pathlib.Path) -> None:
    rc.write(tmp_path, make())
    assert sorted(p.name for p in (tmp_path / ".ci/cache/vm-check").iterdir()) == [
        f"{TREE}.json",
        "receipt.json",
    ]


def test_write_refuses_a_malformed_receipt_and_writes_nothing(tmp_path: pathlib.Path) -> None:
    bad = make()
    del bad["inputs"]
    with pytest.raises(ValueError, match="missing field inputs"):
        rc.write(tmp_path, bad)
    assert not (tmp_path / ".ci/cache/vm-check").exists()


@pytest.mark.parametrize(
    "bad",
    [
        {"status": "PASSED"},
        {"schema": 1},
        {"schema": 2},
        {"schema": 4},
        {"tier": "live"},
        {"tier": None},
        {"dirty": "no"},
        {"inputs": "short"},
        {"surfaces": ["gpu"]},
        {"submodules": {}},
        {"submodules": {"private/renet": {"pointer": PTR}, "private/account": {}}},
        {"tree": "../../etc/passwd"},
        {"status": rc.NOT_VERIFIED, "reason": None},
        {"status": rc.FAILED, "reason": {"detail": "no class"}},
        {"reason": {"class": "x", "detail": "y"}},
        {"steps": "none"},
        {"steps": [{"id": "V1", "evidence": "x" * 201}]},
        {"renet": "abc"},
        {"renet": {"built": PTR}},
        {"trigger": ["x"]},
        {"fleet": "reused"},
        {"teardown": True},
        {"forks": {}},
        {"phases": "all"},
        {"gateway": "abc"},
        {"phases": {"renet": {"required": True, "ran": True}}},
        {
            "phases": {
                "renet": {"required": 1, "ran": True},
                "account": {"required": False, "ran": False},
            }
        },
        {
            "submodules": {
                "private/renet": {"pointer": PTR, "checkout": PTR, "modified": False},
                "private/account": {"pointer": APTR, "checkout": APTR, "modified": "no"},
            }
        },
        {"trigger": {"hits": [], "sides": ["gpu"]}},
        {"trigger": {"hits": []}},
    ],
)
def test_validate_rejects(bad: dict[str, Any]) -> None:
    assert rc.validate(make(**bad))


def test_a_receipt_whose_renet_is_a_string_is_refused_not_a_crash(tmp_path: pathlib.Path) -> None:
    folder = tmp_path / rc.CACHE_DIR
    folder.mkdir(parents=True)
    (folder / rc.LATEST).write_text(json.dumps(make(renet="abc")), encoding="utf-8")
    assert rc.read_latest(tmp_path) is None
    assert not rc.admit(tmp_path, TREE, DIGEST, RENET).ok


def test_validate_accepts_a_good_receipt_of_each_status() -> None:
    assert rc.validate(make()) == []
    assert rc.validate(not_verified()) == []
    assert rc.validate(make(status=rc.FAILED, reason={"class": "step", "detail": "V1.2"})) == []
    assert rc.validate("text") == ["receipt is not an object"]


def test_clip_evidence_cuts_on_a_character_boundary() -> None:
    assert rc.clip_evidence("short") == "short"
    clipped = rc.clip_evidence("é" * 150)
    assert len(clipped.encode()) <= rc.EVIDENCE_MAX
    assert clipped == "é" * 100


def test_unreadable_files_read_as_absent(tmp_path: pathlib.Path) -> None:
    folder = tmp_path / ".ci/cache/vm-check"
    folder.mkdir(parents=True)
    (folder / "receipt.json").write_text("{not json")
    (folder / f"{TREE}.json").write_text(json.dumps({"schema": 3}))
    assert rc.read_latest(tmp_path) is None
    assert rc.read_archive(tmp_path, TREE) is None
    assert rc.read_archive(tmp_path, "../x") is None


# ------------------------------------------------------------------ admit


def test_no_receipt_refuses(tmp_path: pathlib.Path) -> None:
    got = rc.admit(tmp_path, TREE, DIGEST, RENET)
    assert (got.ok, got.code) == (False, "no-receipt")


def test_tree_match_admits(tmp_path: pathlib.Path) -> None:
    rc.write(tmp_path, make(inputs="0" * 64))
    got = rc.admit(tmp_path, TREE, DIGEST, RENET)
    assert (got.ok, got.code) == (True, "ok")


def test_inputs_match_admits_another_tree(tmp_path: pathlib.Path) -> None:
    rc.write(tmp_path, make())
    got = rc.admit(tmp_path, OTHER_TREE, DIGEST, RENET)
    assert (got.ok, got.code) == (True, "ok")


def test_other_inputs_refuse_and_say_so(tmp_path: pathlib.Path) -> None:
    rc.write(tmp_path, make())
    got = rc.admit(tmp_path, OTHER_TREE, "9" * 64, RENET)
    assert (got.ok, got.code) == (False, "other-inputs")
    assert "other trigger inputs" in got.message


def test_unknown_digest_never_matches_by_inputs(tmp_path: pathlib.Path) -> None:
    rc.write(tmp_path, make())
    assert rc.admit(tmp_path, OTHER_TREE, None, RENET).code == "other-inputs"


def test_a_modified_build_refuses(tmp_path: pathlib.Path) -> None:
    receipt = make()
    receipt["renet"]["modified"] = True
    rc.write(tmp_path, receipt)
    got = rc.admit(tmp_path, TREE, DIGEST, RENET)
    assert (got.ok, got.code) == (False, "modified-build")
    assert rc.admit(tmp_path, TREE, DIGEST, ACCOUNT).code == "phase-missing"


def test_a_build_that_is_not_the_pointer_refuses(tmp_path: pathlib.Path) -> None:
    receipt = make()
    receipt["renet"]["built"] = "f" * 40
    rc.write(tmp_path, receipt)
    got = rc.admit(tmp_path, TREE, DIGEST, RENET)
    assert (got.ok, got.code) == (False, "build-mismatch")


def test_an_unknown_modified_flag_is_not_clean(tmp_path: pathlib.Path) -> None:
    receipt = make()
    receipt["renet"]["modified"] = None
    rc.write(tmp_path, receipt)
    assert rc.admit(tmp_path, TREE, DIGEST, RENET).code == "modified-build"


def test_not_verified_refuses_with_class_and_detail(tmp_path: pathlib.Path) -> None:
    rc.write(tmp_path, not_verified())
    got = rc.admit(tmp_path, TREE, DIGEST, RENET)
    assert (got.ok, got.code) == (False, "not-verified")
    assert "fleet-unavailable" in got.message
    assert "ops up rc=1" in got.message


def test_failed_names_the_failed_step_and_its_evidence(tmp_path: pathlib.Path) -> None:
    steps = [
        {"id": "V1.1", "desc": "forks", "rc": 0, "verdict": "ok", "ms": 1, "evidence": "fine"},
        {
            "id": "V1.2",
            "desc": "cross-repo chmod",
            "rc": 0,
            "verdict": "FAIL",
            "ms": 1,
            "evidence": "chmod succeeded",
        },
    ]
    rc.write(
        tmp_path,
        make(status=rc.FAILED, reason={"class": "step-failed", "detail": "V1.2"}, steps=steps),
    )
    got = rc.admit(tmp_path, TREE, DIGEST, RENET)
    assert (got.ok, got.code) == (False, "failed")
    assert "V1.2" in got.message
    assert "chmod succeeded" in got.message


def test_a_non_verified_status_never_admits_even_with_matching_keys(tmp_path: pathlib.Path) -> None:
    for status, reason in (
        (rc.FAILED, {"class": "step-failed", "detail": "d"}),
        (rc.NOT_VERIFIED, {"class": "interrupted", "detail": "d"}),
    ):
        rc.write(tmp_path, make(status=status, reason=reason))
        assert rc.admit(tmp_path, TREE, DIGEST, RENET).ok is False


def test_the_trees_own_archive_outranks_the_latest_receipt(tmp_path: pathlib.Path) -> None:
    rc.write(tmp_path, not_verified())
    rc.write(tmp_path, make(tree=OTHER_TREE, inputs="9" * 64))
    got = rc.admit(tmp_path, TREE, DIGEST, RENET)
    assert (got.ok, got.code) == (False, "not-verified")


def test_an_older_verified_archive_with_the_same_inputs_admits_after_a_failed_latest(
    tmp_path: pathlib.Path,
) -> None:
    rc.write(tmp_path, make())
    rc.write(tmp_path, not_verified(tree=OTHER_TREE, inputs="9" * 64))
    got = rc.admit(tmp_path, "1" * 40, DIGEST, RENET)
    assert (got.ok, got.code) == (True, "ok")


def test_archive_scan_is_bounded(tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch) -> None:
    folder = tmp_path / ".ci/cache/vm-check"
    rc.write(tmp_path, make(tree="2" * 40, inputs="8" * 64))
    template = json.dumps(make(inputs="8" * 64))
    for i in range(rc.ARCHIVE_SCAN_MAX + 5):
        path = folder / f"{i:040x}.json"
        path.write_text(template.replace(TREE, f"{i:040x}"))
        os.utime(path, (1000 + i, 1000 + i))
    old = folder / f"{TREE}.json"
    old.write_text(json.dumps(make()))
    os.utime(old, (1, 1))
    assert rc.admit(tmp_path, "3" * 40, DIGEST, RENET).code != "ok"
    monkeypatch.setattr(rc, "ARCHIVE_SCAN_MAX", 500)
    assert rc.admit(tmp_path, "3" * 40, DIGEST, RENET).code == "ok"


def test_verdict_carries_the_receipt(tmp_path: pathlib.Path) -> None:
    rc.write(tmp_path, make())
    got = rc.admit(tmp_path, TREE, DIGEST, RENET)
    assert got.receipt == make()
    assert copy.deepcopy(got.receipt)["runId"] == "run-1"


# ------------------------------------------------------------------ schema 3 and the phases


def phases(renet: tuple[bool, bool], account: tuple[bool, bool]) -> dict[str, Any]:
    return {
        "renet": {"required": renet[0], "ran": renet[1]},
        "account": {"required": account[0], "ran": account[1]},
    }


def account_receipt(**account: object) -> dict[str, Any]:
    receipt = make(phases=phases((False, False), (True, True)), surfaces=["account"])
    receipt["submodules"]["private/account"].update(account)
    receipt["trigger"]["sides"] = ["account"]
    return receipt


def write_raw(root: pathlib.Path, name: str, receipt: dict[str, Any]) -> None:
    folder = root / rc.CACHE_DIR
    folder.mkdir(parents=True, exist_ok=True)
    (folder / name).write_text(json.dumps(receipt), encoding="utf-8")


def test_schema_is_three_and_the_tier_is_vm() -> None:
    assert rc.SCHEMA == 3
    assert rc.TIER == "vm"
    assert make()["tier"] == "vm"


def test_a_schema_1_file_is_ignored_and_admit_reports_no_receipt(tmp_path: pathlib.Path) -> None:
    old = make(schema=1)
    write_raw(tmp_path, rc.LATEST, old)
    write_raw(tmp_path, f"{TREE}.json", old)
    assert rc.read_latest(tmp_path) is None
    assert rc.read_archive(tmp_path, TREE) is None
    got = rc.admit(tmp_path, TREE, DIGEST, RENET)
    assert (got.ok, got.code) == (False, "no-receipt")


def test_an_old_not_verified_receipt_cannot_back_an_escape(tmp_path: pathlib.Path) -> None:
    write_raw(tmp_path, rc.LATEST, not_verified(schema=1))
    assert rc.read_latest(tmp_path) is None


def test_a_schema_2_file_is_ignored_and_admit_reports_no_receipt(tmp_path: pathlib.Path) -> None:
    """A schema 2 receipt (no envelope, top-level account block) neither admits nor backs an escape."""
    old = make(schema=2)
    for key in ("tier", "dirty", "surfaces", "submodules", "gateway"):
        del old[key]
    old["account"] = {"pointer": APTR, "checkout": APTR, "modified": False, "gateway": {}}
    write_raw(tmp_path, rc.LATEST, old)
    write_raw(tmp_path, f"{TREE}.json", old)
    assert rc.read_latest(tmp_path) is None
    assert rc.read_archive(tmp_path, TREE) is None
    assert rc.admit(tmp_path, TREE, DIGEST, RENET).code == "no-receipt"
    write_raw(tmp_path, rc.LATEST, make(schema=2))
    assert rc.read_latest(tmp_path) is None


@pytest.mark.parametrize("schema", [1, 2])
def test_write_refuses_a_retired_schema(tmp_path: pathlib.Path, schema: int) -> None:
    with pytest.raises(ValueError, match=f"schema is {schema}"):
        rc.write(tmp_path, make(schema=schema))


def test_a_renet_only_receipt_is_refused_phase_missing_for_account(tmp_path: pathlib.Path) -> None:
    rc.write(tmp_path, make())
    got = rc.admit(tmp_path, TREE, DIGEST, ACCOUNT)
    assert (got.ok, got.code) == (False, "phase-missing")
    assert "account" in got.message
    assert "npm run vm:check -- --changed" in got.message


def test_a_renet_only_receipt_is_admitted_for_renet(tmp_path: pathlib.Path) -> None:
    rc.write(tmp_path, make())
    assert rc.admit(tmp_path, TREE, DIGEST, RENET).ok


def test_a_renet_only_receipt_is_refused_when_the_push_touches_both(tmp_path: pathlib.Path) -> None:
    rc.write(tmp_path, make())
    assert rc.admit(tmp_path, TREE, DIGEST, BOTH).code == "phase-missing"


def test_an_account_receipt_admits_account_and_refuses_renet(tmp_path: pathlib.Path) -> None:
    rc.write(tmp_path, account_receipt())
    assert rc.admit(tmp_path, TREE, DIGEST, ACCOUNT).ok
    got = rc.admit(tmp_path, TREE, DIGEST, RENET)
    assert (got.ok, got.code) == (False, "phase-missing")
    assert "renet" in got.message


def test_a_full_receipt_admits_every_side(tmp_path: pathlib.Path) -> None:
    rc.write(tmp_path, make(phases=phases((True, True), (True, True))))
    for sides in (RENET, ACCOUNT, BOTH):
        assert rc.admit(tmp_path, TREE, DIGEST, sides).ok


def test_an_account_checkout_that_is_not_the_pointer_refuses(tmp_path: pathlib.Path) -> None:
    rc.write(tmp_path, account_receipt(checkout="f" * 40))
    got = rc.admit(tmp_path, TREE, DIGEST, ACCOUNT)
    assert (got.ok, got.code) == (False, "checkout-mismatch")
    assert "private/account" in got.message


def test_a_null_account_pointer_is_a_mismatch_even_when_the_checkout_is_null(
    tmp_path: pathlib.Path,
) -> None:
    rc.write(tmp_path, account_receipt(pointer=None, checkout=None))
    assert rc.admit(tmp_path, TREE, DIGEST, ACCOUNT).code == "checkout-mismatch"


def test_a_modified_account_checkout_refuses(tmp_path: pathlib.Path) -> None:
    rc.write(tmp_path, account_receipt(modified=True))
    got = rc.admit(tmp_path, TREE, DIGEST, ACCOUNT)
    assert (got.ok, got.code) == (False, "modified-checkout")


def test_an_unknown_account_modified_flag_is_not_clean(tmp_path: pathlib.Path) -> None:
    rc.write(tmp_path, account_receipt(modified=None))
    assert rc.admit(tmp_path, TREE, DIGEST, ACCOUNT).code == "modified-checkout"


def test_account_state_is_not_judged_when_the_push_has_no_account_side(
    tmp_path: pathlib.Path,
) -> None:
    receipt = make()
    receipt["submodules"]["private/account"].update(checkout="f" * 40, modified=True)
    rc.write(tmp_path, receipt)
    assert rc.admit(tmp_path, TREE, DIGEST, RENET).ok


def test_renet_state_is_not_judged_when_the_push_has_no_renet_side(tmp_path: pathlib.Path) -> None:
    """The account surface needs no renet build, so a renet checkout or build off its pointer does not refuse an account push."""
    receipt = account_receipt()
    receipt["renet"]["built"] = "f" * 40
    receipt["submodules"]["private/renet"]["modified"] = True
    rc.write(tmp_path, receipt)
    assert rc.admit(tmp_path, TREE, DIGEST, ACCOUNT).ok


def test_the_phase_rule_comes_before_the_identity_rules(tmp_path: pathlib.Path) -> None:
    receipt = make()
    receipt["renet"]["built"] = "f" * 40
    rc.write(tmp_path, receipt)
    assert rc.admit(tmp_path, TREE, DIGEST, ACCOUNT).code == "phase-missing"
    assert rc.admit(tmp_path, TREE, DIGEST, RENET).code == "build-mismatch"


def test_a_dirty_console_tree_refuses(tmp_path: pathlib.Path) -> None:
    rc.write(tmp_path, make(dirty=True))
    assert rc.admit(tmp_path, TREE, DIGEST, RENET).code == "dirty-tree"
    rc.write(tmp_path, make(dirty=None))
    assert rc.admit(tmp_path, TREE, DIGEST, RENET).code == "dirty-tree"


def test_a_renet_checkout_that_is_not_the_pointer_or_is_modified_refuses(
    tmp_path: pathlib.Path,
) -> None:
    receipt = make()
    receipt["submodules"]["private/renet"]["checkout"] = "f" * 40
    rc.write(tmp_path, receipt)
    assert rc.admit(tmp_path, TREE, DIGEST, RENET).code == "checkout-mismatch"
    receipt = make()
    receipt["submodules"]["private/renet"]["modified"] = None
    rc.write(tmp_path, receipt)
    assert rc.admit(tmp_path, TREE, DIGEST, RENET).code == "modified-checkout"


def test_validate_rejects_a_verified_receipt_whose_required_phase_did_not_run(
    tmp_path: pathlib.Path,
) -> None:
    bad = make(phases=phases((True, True), (True, False)))
    assert any("account" in e and "required" in e for e in rc.validate(bad))
    with pytest.raises(ValueError, match="required phase account"):
        rc.write(tmp_path, bad)
    assert not (tmp_path / rc.CACHE_DIR).exists()


def test_validate_rejects_a_verified_receipt_where_no_phase_ran() -> None:
    bad = make(phases=phases((False, False), (False, False)))
    assert any("at least one phase" in e for e in rc.validate(bad))


def test_a_not_verified_receipt_may_leave_a_required_phase_unrun() -> None:
    assert rc.validate(not_verified(phases=phases((True, False), (True, False)))) == []
    failed = make(
        status=rc.FAILED,
        reason={"class": "step-failed", "detail": "A1.1"},
        phases=phases((False, False), (True, False)),
    )
    assert rc.validate(failed) == []


def test_a_phase_that_ran_without_being_required_is_valid() -> None:
    assert rc.validate(make(phases=phases((False, True), (False, False)))) == []


# --------------------------------------------------------------------------- the evidence fields


def test_the_evidence_fields_are_optional_and_accepted_when_well_formed() -> None:
    good = make(runDir=".ci/cache/vm-check/runs/vmc-1")
    good["steps"] = [
        {
            "id": "A2.3",
            "desc": "drill license",
            "rc": 1,
            "verdict": "ok",
            "ms": 1,
            "evidence": "",
            "log": ".ci/cache/vm-check/runs/vmc-1/A2.3-license.log",
            "failedAssertions": ["02 the machine can reach that URL"],
        }
    ]
    assert rc.validate(good) == []
    assert rc.validate(make(runDir=None)) == []
    assert rc.validate(make()) == []


@pytest.mark.parametrize(
    ("field", "value", "message"),
    [
        ("log", 3, "log is not a string"),
        ("failedAssertions", "02 x", "failedAssertions is not a list of strings"),
        ("failedAssertions", [2], "failedAssertions is not a list of strings"),
    ],
)
def test_a_malformed_evidence_field_is_refused(field: str, value: object, message: str) -> None:
    bad = make()
    bad["steps"] = [{"id": "A2.3", "evidence": "", field: value}]
    assert any(message in e for e in rc.validate(bad)), rc.validate(bad)


def test_a_non_string_run_dir_is_refused() -> None:
    assert "runDir is not a string or null" in rc.validate(make(runDir=7))


def test_receipt_files_names_only_receipts(tmp_path: pathlib.Path) -> None:
    """Review 2fa7d53d.1: A0's gateway.json sat beside the receipts and was counted as one."""
    folder = rc.receipt_dir(tmp_path)
    folder.mkdir(parents=True)
    for name in (rc.LATEST, TREE + ".json", "gateway.json", "gateway.log", "notes.json"):
        (folder / name).write_text("{}")
    (folder / "runs").mkdir()
    assert [p.name for p in rc.receipt_files(tmp_path)] == sorted([TREE + ".json", rc.LATEST])
    assert rc.receipt_files(tmp_path / "absent") == []


# ------------------------------------------------------------------ a run that lost the fleet lock


def busy(**over: object) -> dict[str, Any]:
    fields: dict[str, Any] = {
        "status": rc.NOT_VERIFIED,
        "reason": {"class": "fleet-busy", "detail": "another vm:check holds the lock"},
        "runId": "vmc-10201456-eec456",
    }
    fields.update(over)
    return make(**fields)


def test_a_lock_losers_record_leaves_the_receipts_byte_identical(tmp_path: pathlib.Path) -> None:
    rc.write(tmp_path, make())
    before = {p.name: p.read_bytes() for p in rc.receipt_files(tmp_path)}
    assert sorted(before) == sorted([rc.LATEST, f"{TREE}.json"])
    out = rc.write_run_record(tmp_path, busy())
    assert out == tmp_path / ".ci/cache/vm-check/runs/vmc-10201456-eec456/receipt.json"
    assert json.loads(out.read_text()) == busy()
    assert {p.name: p.read_bytes() for p in rc.receipt_files(tmp_path)} == before


def test_the_guard_never_reads_a_lock_losers_record(tmp_path: pathlib.Path) -> None:
    rc.write(tmp_path, make())
    rc.write_run_record(tmp_path, busy())
    got = rc.admit(tmp_path, TREE, DIGEST, RENET)
    assert (got.ok, got.code) == (True, "ok")
    # Alone, the record is no receipt at all: neither an admission nor a refusal source.
    alone = tmp_path / "alone"
    rc.write_run_record(alone, busy())
    assert rc.admit(alone, TREE, DIGEST, RENET).code == "no-receipt"
    assert rc.read_latest(alone) is None
    assert rc.read_archive(alone, TREE) is None


@pytest.mark.parametrize("run_id", ["", ".", "..", "../x", "a/b", "run 1", "vmc-1-ab\n"])
def test_write_run_record_refuses_a_run_id_that_is_no_directory_name(
    tmp_path: pathlib.Path, run_id: str
) -> None:
    with pytest.raises(ValueError, match="runId"):
        rc.write_run_record(tmp_path, busy(runId=run_id))
    assert not rc.receipt_dir(tmp_path).exists()


def test_write_run_record_refuses_a_malformed_record(tmp_path: pathlib.Path) -> None:
    bad = busy()
    del bad["inputs"]
    with pytest.raises(ValueError, match="missing field inputs"):
        rc.write_run_record(tmp_path, bad)
    assert not rc.receipt_dir(tmp_path).exists()


# ------------------------------------------------------------------ V1: the --only merge


def row(step: str, verdict: str = "ok") -> dict[str, Any]:
    return {"id": step, "desc": step, "rc": 0, "verdict": verdict, "ms": 1, "evidence": ""}


def failed_base(**over: object) -> dict[str, Any]:
    """A FAILED receipt whose V1.3 and V1.5 failed, every other row ok."""
    receipt = make(
        status=rc.FAILED,
        reason={"class": "step-failed", "detail": "V1.3: x"},
        runId="run-base",
        steps=[
            row("P0"),
            row("P1"),
            row("P5"),
            row("V1.1"),
            row("V1.2"),
            row("V1.3", "FAIL"),
            row("V1.4"),
            row("V1.5", "FAIL"),
            row("V1.5"),
            row("T"),
        ],
    )
    receipt.update(over)
    return receipt


def only_run(named: tuple[str, ...] = ("V1.3",), **over: object) -> dict[str, Any]:
    """A passing `--only` run record naming `named` at the same tree and build as `failed_base`."""
    receipt = make(
        status=rc.NOT_VERIFIED,
        reason={"class": "phase-not-run", "detail": "narrowed"},
        runId="run-only",
        only=list(named),
        steps=[row("P0"), row("P1"), row("P5"), row("V1.1"), *(row(s) for s in named), row("T")],
    )
    receipt.update(over)
    return receipt


def test_a_passing_only_of_a_failed_step_may_merge() -> None:
    assert rc.merge_refusal(failed_base(), only_run()) is None
    assert rc.merge_refusal(failed_base(), only_run(("V1.3", "V1.5"))) is None
    assert rc.validate(only_run()) == []


def _renet(**over: object) -> dict[str, Any]:
    return {**make()["renet"], **over}


def _subs(sub: str, **over: object) -> dict[str, Any]:
    subs = copy.deepcopy(make()["submodules"])
    subs[sub].update(over)
    return subs


BASE_REFUSALS: dict[str, tuple[dict[str, Any], str]] = {
    "verified": ({"status": rc.VERIFIED, "reason": None}, "only a FAILED receipt"),
    "not-verified": (
        {"status": rc.NOT_VERIFIED, "reason": {"class": "crashed", "detail": "x"}},
        "only a FAILED receipt",
    ),
    "not-step-failed": ({"reason": {"class": "other", "detail": "x"}}, "not step-failed"),
    "stopped": (
        {"steps": [row("P0"), row("V1.3", "FAIL"), row("--", "FAIL"), row("T")]},
        "stopped part-way",
    ),
    "teardown": ({"teardown": {"ok": False, "leftovers": ["fork a"]}}, "teardown left"),
    "no-failed-row": ({"steps": [row("P0"), row("V1.3")]}, "records no failed row"),
    "failed-p2": ({"steps": [row("P0"), row("P2", "FAIL"), row("V1.3", "FAIL")]}, "failed at P2"),
    "failed-p4": ({"steps": [row("P4", "FAIL")]}, "failed at P4"),
    "failed-t": ({"steps": [row("V1.3", "FAIL"), row("T", "FAIL")]}, "failed at T"),
}


@pytest.mark.parametrize("case", sorted(BASE_REFUSALS))
def test_the_merge_refuses_a_base_it_cannot_repair(case: str) -> None:
    over, needle = BASE_REFUSALS[case]
    refused = rc.merge_refusal(failed_base(**over), only_run())
    assert refused is not None
    assert needle in refused, refused


RUN_REFUSALS: dict[str, tuple[dict[str, Any], str]] = {
    "no-only": ({"only": None}, "names no --only steps"),
    "empty-only": ({"only": []}, "names no --only steps"),
    "same-run": ({"runId": "run-base"}, "already part of this receipt"),
    "names-unfailed": ({"only": ["V1.3", "V1.4"]}, "names V1.4"),
    "names-p3": ({"only": ["P3"]}, "names P3"),
    "status-failed": (
        {"status": rc.FAILED, "reason": {"class": "step-failed", "detail": "x"}},
        "has a failed row",
    ),
    "failed-dependency": (
        {"steps": [row("P0"), row("V1.1", "FAIL"), row("V1.3"), row("T")]},
        "has a failed row (V1.1)",
    ),
    "stopped": ({"steps": [row("V1.3"), row("--", "FAIL")]}, "has a failed row"),
    "stopped-ok-verdict": ({"steps": [row("V1.3"), row("--")]}, "stopped part-way"),
    "teardown": ({"teardown": {"ok": False, "leftovers": ["x"]}}, "teardown left"),
    "crashed": ({"reason": {"class": "crashed", "detail": "x"}}, "not as a narrowed pass"),
    "fleet-busy": ({"reason": {"class": "fleet-busy", "detail": "x"}}, "not as a narrowed pass"),
    "verified": ({"status": rc.VERIFIED, "reason": None}, "not as a narrowed pass"),
    "no-row": ({"steps": [row("P0"), row("T")]}, "recorded no V1.3 row"),
    "skip-row": ({"steps": [row("V1.3", "skip")]}, "V1.3 rows are not all ok"),
    "other-tree": ({"tree": OTHER_TREE}, "judged tree bbbbbbbbbbbb"),
    "other-inputs": ({"inputs": "0" * 64}, "inputs digest"),
    "dirty": ({"dirty": True}, "not clean"),
    "dirty-unknown": ({"dirty": None}, "not clean"),
    "renet-pointer": ({"submodules": _subs("private/renet", pointer="1" * 40)}, "submodule"),
    "renet-checkout-modified": ({"submodules": _subs("private/renet", modified=True)}, "submodule"),
    "account-checkout": ({"submodules": _subs("private/account", checkout="1" * 40)}, "submodule"),
    "build-revision": ({"renet": _renet(built="1" * 40)}, "renet build"),
    "build-modified": ({"renet": _renet(modified=True)}, "renet build"),
    "build-binary": ({"renet": _renet(sha256="0" * 64)}, "renet build"),
    "build-absent": ({"renet": None}, "renet build"),
}


@pytest.mark.parametrize("case", sorted(RUN_REFUSALS))
def test_the_merge_refuses_a_run_that_does_not_prove_the_failed_step(case: str) -> None:
    over, needle = RUN_REFUSALS[case]
    refused = rc.merge_refusal(failed_base(), only_run(**over))
    assert refused is not None
    assert needle in refused, refused


def test_a_run_already_merged_is_refused() -> None:
    base = failed_base(merged=[rc.merge_entry(only_run(("V1.5",)))])
    assert rc.merge_refusal(base, only_run()) is not None
    assert "already part" in str(rc.merge_refusal(base, only_run()))


def test_merge_steps_replaces_the_named_rows_in_place_and_keeps_the_rest() -> None:
    base = failed_base()["steps"]
    run = [row("P0"), row("V1.5"), row("T", "FAIL")]
    merged = rc.merge_steps(base, run, {"V1.5"})
    assert [(r["id"], r["verdict"]) for r in merged] == [
        ("P0", "ok"),
        ("P1", "ok"),
        ("P5", "ok"),
        ("V1.1", "ok"),
        ("V1.2", "ok"),
        ("V1.3", "FAIL"),
        ("V1.4", "ok"),
        ("V1.5", "ok"),
        ("T", "ok"),
    ]


def merged_receipt(status: str = rc.FAILED, **entry_over: object) -> dict[str, Any]:
    run = only_run(("V1.5",))
    entry = {**rc.merge_entry(run), **entry_over}
    steps = rc.merge_steps(failed_base()["steps"], run["steps"], {"V1.5"})
    if status == rc.VERIFIED:
        steps = [r if r["id"] != "V1.3" else row("V1.3") for r in steps]
        return failed_base(status=rc.VERIFIED, reason=None, steps=steps, merged=[entry])
    return failed_base(steps=steps, merged=[entry])


def test_a_well_formed_merged_receipt_validates() -> None:
    assert rc.validate(merged_receipt()) == []
    assert rc.validate(merged_receipt(rc.VERIFIED)) == []


@pytest.mark.parametrize(
    ("entry_over", "needle"),
    [
        ({"tree": OTHER_TREE}, "merged[0].tree"),
        ({"inputs": "0" * 64}, "merged[0].inputs"),
        ({"submodules": _subs("private/renet", checkout="1" * 40)}, "merged[0].submodules"),
        ({"renet": _renet(sha256="0" * 64)}, "merged[0].renet"),
        ({"steps": ["P2"]}, "merges P2"),
        ({"steps": ["T"]}, "merges T"),
        ({"steps": []}, "merged[0].steps"),
        ({"runId": ""}, "names no runId"),
    ],
)
def test_validate_holds_every_merged_entry_to_its_receipt(
    entry_over: dict[str, Any], needle: str
) -> None:
    errors = rc.validate(merged_receipt(**entry_over))
    assert any(needle in e for e in errors), errors


def test_a_verified_receipt_with_a_merged_step_that_failed_is_malformed() -> None:
    bad = merged_receipt(rc.VERIFIED)
    bad["steps"] = [r if r["id"] != "V1.5" else row("V1.5", "FAIL") for r in bad["steps"]]
    errors = rc.validate(bad)
    assert any("merges V1.5, which has no ok row" in e for e in errors), errors


def test_a_not_verified_receipt_carries_no_merge() -> None:
    bad = merged_receipt()
    bad.update(status=rc.NOT_VERIFIED, reason={"class": "phase-not-run", "detail": "x"})
    assert any("carries no merged steps" in e for e in rc.validate(bad))


def test_a_merged_receipt_that_fails_validation_never_admits(tmp_path: pathlib.Path) -> None:
    """A merged VERIFIED receipt whose entry names another build is unreadable, so the guard reads no receipt at all."""
    bad = merged_receipt(rc.VERIFIED, renet=_renet(sha256="0" * 64))
    folder = rc.receipt_dir(tmp_path)
    folder.mkdir(parents=True)
    (folder / f"{TREE}.json").write_text(json.dumps(bad))
    assert rc.read_archive(tmp_path, TREE) is None
    assert rc.admit(tmp_path, TREE, DIGEST, RENET).code == "no-receipt"
    assert rc.admit(tmp_path, TREE, DIGEST, RENET).ok is False


@pytest.mark.parametrize(
    "bad",
    [{"only": []}, {"only": "V1.3"}, {"only": [""]}, {"only": [3]}],
)
def test_validate_refuses_a_malformed_only(bad: dict[str, Any]) -> None:
    assert any("only is not" in e for e in rc.validate(make(**bad)))


# ------------------------------------------------------------------ V2: the VERIFIED chain

BASE_TREE = "1" * 40
BASE_HEAD = "2" * 40
TIP = "3" * 40
BASE_DIGEST = "4" * 64


def chain(
    touched: frozenset[str] = frozenset(), seen: list[tuple[str, str]] | None = None
) -> rc.Chain:
    def judge(old: str, new: str) -> frozenset[str]:
        if seen is not None:
            seen.append((old, new))
        return touched

    digests = {TREE: DIGEST, BASE_TREE: BASE_DIGEST}
    return rc.Chain(TIP, judge, digests.get)


def both_ran(**over: object) -> dict[str, Any]:
    fields: dict[str, Any] = {
        "tree": BASE_TREE,
        "head": BASE_HEAD,
        "inputs": BASE_DIGEST,
        "runId": "run-base",
        "phases": {
            "renet": {"required": True, "ran": True},
            "account": {"required": True, "ran": True},
        },
        "trigger": {"base": "origin/main", "via": "x", "hits": [], "sides": ["account", "renet"]},
    }
    fields.update(over)
    return make(**fields)


def chained_tip(**over: object) -> dict[str, Any]:
    """A renet-only VERIFIED receipt for TREE whose run diffed against BASE_HEAD."""
    trigger = {
        "base": BASE_HEAD,
        "via": "verified",
        "hits": ["x"],
        "sides": ["renet"],
        "verifiedBase": {"head": BASE_HEAD, "tree": BASE_TREE},
    }
    return make(runId="run-tip", trigger=trigger, **over)


def test_a_chained_receipt_admits_the_side_its_base_covers(tmp_path: pathlib.Path) -> None:
    rc.write(tmp_path, both_ran())
    rc.write(tmp_path, chained_tip())
    seen: list[tuple[str, str]] = []
    got = rc.admit(tmp_path, TREE, DIGEST, BOTH, chain(frozenset({"renet"}), seen))
    assert got.ok, got.message
    assert "rides its base" in got.message
    assert seen == [(BASE_HEAD, TIP)]


def test_without_a_chain_the_same_receipt_is_phase_missing(tmp_path: pathlib.Path) -> None:
    rc.write(tmp_path, both_ran())
    rc.write(tmp_path, chained_tip())
    assert rc.admit(tmp_path, TREE, DIGEST, BOTH).code == "phase-missing"


def test_a_side_changed_since_the_base_and_not_run_is_refused(tmp_path: pathlib.Path) -> None:
    rc.write(tmp_path, both_ran())
    rc.write(tmp_path, chained_tip())
    got = rc.admit(tmp_path, TREE, DIGEST, BOTH, chain(frozenset({"renet", "account"})))
    assert not got.ok
    assert got.code == "chain-touched"
    assert "account side changed" in got.message


@pytest.mark.parametrize(
    ("base", "code"),
    [
        # No base archive: the first candidate for the base tree is the tip's own receipt.json, which was taken with other inputs.
        (None, "other-inputs"),
        ({"status": rc.NOT_VERIFIED, "reason": {"class": "x", "detail": "y"}}, "not-verified"),
        ({"status": rc.FAILED, "reason": {"class": "step-failed", "detail": "y"}}, "failed"),
        (
            {
                "phases": {
                    "renet": {"required": True, "ran": True},
                    "account": {"required": False, "ran": False},
                }
            },
            "phase-missing",
        ),
        (
            {"submodules": _subs("private/account", checkout="1" * 40)},
            "checkout-mismatch",
        ),
        ({"inputs": "5" * 64, "tree": "6" * 40}, "other-inputs"),
    ],
    ids=["absent", "not-verified", "failed", "account-not-run", "account-mismatch", "other"],
)
def test_a_base_the_guard_would_refuse_breaks_the_chain(
    tmp_path: pathlib.Path, base: dict[str, Any] | None, code: str
) -> None:
    if base is not None:
        rc.write(tmp_path, both_ran(**base))
    rc.write(tmp_path, chained_tip())
    got = rc.admit(tmp_path, TREE, DIGEST, BOTH, chain(frozenset({"renet"})))
    assert not got.ok
    assert got.code == "chain-broken"
    assert "[%s]" % code in got.message, got.message


def test_the_ran_side_still_needs_its_own_identity(tmp_path: pathlib.Path) -> None:
    rc.write(tmp_path, both_ran())
    rc.write(tmp_path, chained_tip(renet=_renet(built="1" * 40)))
    got = rc.admit(tmp_path, TREE, DIGEST, BOTH, chain(frozenset({"renet"})))
    assert not got.ok
    assert got.code == "build-mismatch"


def test_a_receipt_naming_its_own_tree_as_base_is_a_loop(tmp_path: pathlib.Path) -> None:
    tip = chained_tip()
    tip["trigger"]["verifiedBase"] = {"head": BASE_HEAD, "tree": TREE}
    rc.write(tmp_path, tip)
    got = rc.admit(tmp_path, TREE, DIGEST, BOTH, chain())
    assert got.code == "chain-loop"


def test_two_receipts_naming_each_other_read_as_a_chain_loop(tmp_path: pathlib.Path) -> None:
    rc.write(tmp_path, chained_tip())
    base = make(
        tree=BASE_TREE,
        inputs=BASE_DIGEST,
        runId="run-base",
        trigger={
            "base": "x",
            "via": "verified",
            "hits": [],
            "sides": ["renet"],
            "verifiedBase": {"head": "7" * 40, "tree": TREE},
        },
    )
    rc.write(tmp_path, base)
    got = rc.admit(tmp_path, TREE, DIGEST, BOTH, chain())
    assert not got.ok
    # Review 3dd946ff.3: a cycle of any length is a chain-loop, not a run to the depth limit.
    assert "chain-loop" in got.message, got.message
    assert "chain-too-long" not in got.message, got.message


def test_a_two_link_chain_admits_when_every_link_holds(tmp_path: pathlib.Path) -> None:
    """TREE ran renet over BASE_TREE, BASE_TREE ran renet over ROOT_TREE, and ROOT_TREE ran the account side."""
    root_tree, root_head = "8" * 40, "9" * 40
    rc.write(
        tmp_path,
        make(
            tree=root_tree,
            head=root_head,
            inputs="a" * 64,
            runId="run-root",
            phases={
                "renet": {"required": False, "ran": False},
                "account": {"required": True, "ran": True},
            },
            trigger={"base": "o", "via": "x", "hits": [], "sides": ["account"]},
        ),
    )
    rc.write(
        tmp_path,
        make(
            tree=BASE_TREE,
            head=BASE_HEAD,
            inputs=BASE_DIGEST,
            runId="run-base",
            trigger={
                "base": root_head,
                "via": "verified",
                "hits": [],
                "sides": ["renet"],
                "verifiedBase": {"head": root_head, "tree": root_tree},
            },
        ),
    )
    rc.write(tmp_path, chained_tip())
    seen: list[tuple[str, str]] = []
    digests = {TREE: DIGEST, BASE_TREE: BASE_DIGEST, root_tree: "a" * 64}

    def record_link(old: str, new: str) -> frozenset[str]:
        seen.append((old, new))
        return frozenset({"renet"})

    links = rc.Chain(TIP, record_link, digests.get)
    got = rc.admit(tmp_path, TREE, DIGEST, BOTH, links)
    assert got.ok, got.message
    assert seen == [(BASE_HEAD, TIP), (root_head, BASE_HEAD)]


def test_a_base_tree_that_is_not_its_heads_tree_is_chain_broken(tmp_path: pathlib.Path) -> None:
    """Review 3dd946ff.1: the claimed verifiedBase.tree is checked against the base head's real tree."""
    rc.write(tmp_path, both_ran())
    rc.write(tmp_path, chained_tip())
    honest = dataclasses.replace(chain(), tree_of={BASE_HEAD: BASE_TREE}.get)
    lying = dataclasses.replace(chain(), tree_of={BASE_HEAD: "9" * 40}.get)
    lied = rc.admit(tmp_path, TREE, DIGEST, BOTH, lying)
    assert not lied.ok
    assert "but that commit's tree is" in lied.message, lied.message
    told = rc.admit(tmp_path, TREE, DIGEST, BOTH, honest)
    assert told.ok, told.message


def test_a_base_tree_already_in_the_chain_is_chain_loop(tmp_path: pathlib.Path) -> None:
    """Review 3dd946ff.3: a cycle longer than one link reads as chain-loop, not chain-too-long."""
    rc.write(tmp_path, chained_tip())
    looped = dataclasses.replace(chain(), seen=frozenset({BASE_TREE}))
    assert rc.admit(tmp_path, TREE, DIGEST, BOTH, looped).code == "chain-loop"


def test_chain_for_resolves_a_heads_tree(tmp_path: pathlib.Path) -> None:
    """The production chain carries the tree check, and it resolves a real commit's tree (review 2665cf79.3)."""
    # No global or system git config (review 37e7e808.1): a developer's commit signing or hooks must not reach this scratch repo. Config handed down through the environment (GIT_CONFIG_COUNT, GIT_CONFIG_KEY_*, GIT_CONFIG_VALUE_*, GIT_CONFIG_PARAMETERS) is dropped, and HOME and XDG_CONFIG_HOME point into the scratch dir so a git older than 2.32, which ignores GIT_CONFIG_GLOBAL, still finds no global file.
    env = {
        **{
            k: v
            for k, v in os.environ.items()
            if not k.startswith(("GIT_CONFIG_COUNT", "GIT_CONFIG_KEY_", "GIT_CONFIG_VALUE_"))
            and k != "GIT_CONFIG_PARAMETERS"
        },
        "HOME": str(tmp_path),
        "XDG_CONFIG_HOME": str(tmp_path / ".config"),
        "GIT_CONFIG_GLOBAL": os.devnull,
        "GIT_CONFIG_NOSYSTEM": "1",
        "GIT_AUTHOR_NAME": "t",
        "GIT_AUTHOR_EMAIL": "t@t",
        "GIT_COMMITTER_NAME": "t",
        "GIT_COMMITTER_EMAIL": "t@t",
    }
    subprocess.run(["git", "init", "-q", str(tmp_path)], check=True, env=env)
    (tmp_path / "f").write_text("x", encoding="utf-8")
    subprocess.run(["git", "-C", str(tmp_path), "add", "f"], check=True, env=env)
    subprocess.run(["git", "-C", str(tmp_path), "commit", "-q", "-m", "c"], check=True, env=env)
    head = subprocess.run(
        ["git", "-C", str(tmp_path), "rev-parse", "HEAD"],
        capture_output=True,
        text=True,
        check=True,
    ).stdout.strip()
    tree = subprocess.run(
        ["git", "-C", str(tmp_path), "rev-parse", "HEAD^{tree}"],
        capture_output=True,
        text=True,
        check=True,
    ).stdout.strip()
    resolve = rc.chain_for(tmp_path, head).tree_of
    assert resolve is not None
    assert resolve(head) == tree
    assert resolve("0" * 40) is None


def test_a_malformed_verified_base_makes_the_receipt_unreadable() -> None:
    bad = chained_tip()
    bad["trigger"]["verifiedBase"] = {"head": "HEAD", "tree": BASE_TREE}
    assert any("verifiedBase" in e for e in rc.validate(bad))


# ------------------------------------------------------------------ per-phase admission (agent/plans/PLAN-proof-tree.md D2)

R1 = "a1" * 32
R2 = "a2" * 32
A1 = "b1" * 32
A2 = "b2" * 32
MOVED_DIGEST = "9" * 64
# The receipt's own per-phase digests, and those of a tree after an account-only commit: renet kept, account moved.
BY = {"renet": R1, "account": A1}
ACCOUNT_MOVED = {"renet": R1, "account": A2}
RENET_MOVED = {"renet": R2, "account": A1}


def by_receipt(**over: object) -> dict[str, Any]:
    """A both-phase VERIFIED receipt for TREE that records `inputsBy`."""
    fields: dict[str, Any] = {
        "inputsBy": dict(BY),
        "phases": {
            "renet": {"required": True, "ran": True},
            "account": {"required": True, "ran": True},
        },
        "trigger": {"base": "origin/main", "via": "x", "hits": [], "sides": ["account", "renet"]},
    }
    fields.update(over)
    return make(**fields)


def test_validate_accepts_inputs_by_and_null_and_refuses_a_partial_one() -> None:
    assert rc.validate(by_receipt()) == []
    assert rc.validate(by_receipt(inputsBy=None)) == []
    assert any("inputsBy" in e for e in rc.validate(by_receipt(inputsBy={"renet": R1})))


def test_a_matching_renet_digest_admits_a_renet_side_after_an_account_only_commit(
    tmp_path: pathlib.Path,
) -> None:
    rc.write(tmp_path, by_receipt())
    got = rc.admit(tmp_path, OTHER_TREE, MOVED_DIGEST, RENET, inputs_by=ACCOUNT_MOVED)
    assert (got.ok, got.code) == (True, "ok"), got.message
    assert "renet phase inputs" in got.message
    # The planted control: the whole-tier digest alone (no per-phase digests) refuses the same tree.
    control = rc.admit(tmp_path, OTHER_TREE, MOVED_DIGEST, RENET)
    assert (control.ok, control.code) == (False, "other-inputs")


@pytest.mark.parametrize("sides", [ACCOUNT, BOTH], ids=["account", "both"])
def test_the_same_receipt_refuses_a_charged_account_side(
    tmp_path: pathlib.Path, sides: tuple[str, ...]
) -> None:
    rc.write(tmp_path, by_receipt())
    got = rc.admit(tmp_path, OTHER_TREE, MOVED_DIGEST, sides, inputs_by=ACCOUNT_MOVED)
    assert (got.ok, got.code) == (False, "other-inputs")
    assert "phase inputs differ too" in got.message


def test_a_renet_only_commit_refuses_the_renet_side_and_admits_the_account_side(
    tmp_path: pathlib.Path,
) -> None:
    rc.write(tmp_path, by_receipt())
    assert not rc.admit(tmp_path, OTHER_TREE, MOVED_DIGEST, RENET, inputs_by=RENET_MOVED).ok
    assert rc.admit(tmp_path, OTHER_TREE, MOVED_DIGEST, ACCOUNT, inputs_by=RENET_MOVED).ok


def test_a_receipt_without_inputs_by_is_judged_whole_tier(tmp_path: pathlib.Path) -> None:
    for receipt in (make(), by_receipt(inputsBy=None)):
        rc.write(tmp_path, receipt)
        got = rc.admit(tmp_path, OTHER_TREE, MOVED_DIGEST, RENET, inputs_by=BY)
        assert (got.ok, got.code) == (False, "other-inputs"), receipt.get("inputsBy")
        assert "phase inputs" not in got.message


def test_no_charged_side_is_judged_whole_tier(tmp_path: pathlib.Path) -> None:
    rc.write(tmp_path, by_receipt())
    assert rc.admit(tmp_path, OTHER_TREE, MOVED_DIGEST, (), inputs_by=BY).code == "other-inputs"


def test_a_per_phase_match_still_needs_the_phase_run(tmp_path: pathlib.Path) -> None:
    rc.write(tmp_path, make(inputsBy=dict(BY)))
    got = rc.admit(tmp_path, OTHER_TREE, MOVED_DIGEST, ACCOUNT, inputs_by=RENET_MOVED)
    assert got.code == "phase-missing"


def test_a_per_phase_match_still_keeps_the_identity_rules(tmp_path: pathlib.Path) -> None:
    rc.write(tmp_path, by_receipt(renet={"built": PTR, "modified": True, "sha256": "f" * 64}))
    got = rc.admit(tmp_path, OTHER_TREE, MOVED_DIGEST, RENET, inputs_by=ACCOUNT_MOVED)
    assert got.code == "modified-build"


def test_a_failed_or_not_verified_receipt_never_admits_per_phase(tmp_path: pathlib.Path) -> None:
    rc.write(tmp_path, not_verified(inputsBy=dict(BY)))
    assert rc.admit(tmp_path, OTHER_TREE, MOVED_DIGEST, RENET, inputs_by=BY).code == "not-verified"


# INSTRUMENT-STALE ADMISSION (operator ruling ASKED:2026-12-15T11:48Z): a drill-script-only edit moves `inputsBy` but not `productBy`.
PRODUCT = {"renet": "e1" * 32, "account": "e2" * 32}


def test_validate_accepts_product_by_and_refuses_a_partial_one() -> None:
    assert rc.validate(by_receipt(productBy=dict(PRODUCT))) == []
    assert any("productBy" in e for e in rc.validate(by_receipt(productBy={"renet": R1})))


def test_product_only_admits_on_equal_product_digests_as_instrument_stale(
    tmp_path: pathlib.Path,
) -> None:
    rc.write(tmp_path, by_receipt(productBy=dict(PRODUCT)))
    got = rc.admit(
        tmp_path,
        OTHER_TREE,
        MOVED_DIGEST,
        RENET,
        inputs_by=RENET_MOVED,
        product_only=True,
        product_by=PRODUCT,
    )
    assert (got.ok, got.code) == (True, rc.INSTRUMENT_STALE), got.message
    # The guards' call carries no flag, and refuses the same tree.
    plain = rc.admit(tmp_path, OTHER_TREE, MOVED_DIGEST, RENET, inputs_by=RENET_MOVED)
    assert (plain.ok, plain.code) == (False, "other-inputs")


def test_product_only_refuses_a_moved_product_digest_and_keeps_the_phase_rule(
    tmp_path: pathlib.Path,
) -> None:
    rc.write(tmp_path, by_receipt(productBy=dict(PRODUCT)))
    moved = {**PRODUCT, "renet": "f1" * 32}
    got = rc.admit(tmp_path, OTHER_TREE, MOVED_DIGEST, RENET, product_only=True, product_by=moved)
    assert not got.ok
    rc.write(tmp_path, make(inputsBy=dict(BY), productBy=dict(PRODUCT)))
    unrun = rc.admit(
        tmp_path, OTHER_TREE, MOVED_DIGEST, ACCOUNT, product_only=True, product_by=PRODUCT
    )
    assert not unrun.ok


def by_chain(touched: frozenset[str] = frozenset()) -> rc.Chain:
    digests = {TREE: DIGEST, BASE_TREE: BASE_DIGEST}
    by = {BASE_TREE: {"renet": "c1" * 32, "account": "c2" * 32}}
    return rc.Chain(TIP, lambda _old, _new: touched, digests.get, digest_by=by.get)


def test_the_chain_rescues_other_inputs_when_every_charged_phase_matches(
    tmp_path: pathlib.Path,
) -> None:
    """A renet-only receipt for TREE (chained to a both-phase base) judged for OTHER_TREE: the whole-tier digest differs, every charged phase matches, so the account side rides the base."""
    rc.write(tmp_path, both_ran())
    rc.write(tmp_path, chained_tip(inputsBy=dict(BY)))
    got = rc.admit(
        tmp_path, OTHER_TREE, MOVED_DIGEST, BOTH, by_chain(frozenset({"renet"})), inputs_by=BY
    )
    assert got.ok, got.message
    assert "rides its base" in got.message
    # The planted control: the whole-tier digest substituted (no per-phase digests) never reaches the chain.
    control = rc.admit(tmp_path, OTHER_TREE, MOVED_DIGEST, BOTH, by_chain(frozenset({"renet"})))
    assert (control.ok, control.code) == (False, "other-inputs")


def test_the_chain_does_not_rescue_other_inputs_when_a_charged_phase_moved(
    tmp_path: pathlib.Path,
) -> None:
    rc.write(tmp_path, both_ran())
    rc.write(tmp_path, chained_tip(inputsBy=dict(BY)))
    got = rc.admit(
        tmp_path,
        OTHER_TREE,
        MOVED_DIGEST,
        BOTH,
        by_chain(frozenset({"renet"})),
        inputs_by=ACCOUNT_MOVED,
    )
    assert (got.ok, got.code) == (False, "other-inputs")


def test_the_chain_judges_its_base_per_phase_through_digest_by(tmp_path: pathlib.Path) -> None:
    """The base receipt was taken at another tree; only its account digest matches what `digest_by` says of the base tree."""
    rc.write(
        tmp_path,
        both_ran(
            tree="6" * 40, inputs="5" * 64, inputsBy={"renet": "d1" * 32, "account": "c2" * 32}
        ),
    )
    rc.write(tmp_path, chained_tip())
    got = rc.admit(tmp_path, TREE, DIGEST, BOTH, by_chain(frozenset({"renet"})))
    assert got.ok, got.message
    # The control: a chain with no per-phase digests judges the base whole-tier and breaks.
    whole = rc.Chain(
        TIP, lambda _o, _n: frozenset({"renet"}), {TREE: DIGEST, BASE_TREE: BASE_DIGEST}.get
    )
    assert rc.admit(tmp_path, TREE, DIGEST, BOTH, whole).code == "chain-broken"


def test_chain_for_carries_the_per_phase_digests(tmp_path: pathlib.Path) -> None:
    assert rc.chain_for(tmp_path, "HEAD").digest_by is not None


# --------------------------------------------------------------------------- PT1: the A1 leg against the ci:quick receipts (agent/plans/PLAN-proof-tree.md D1)

A1_GATE = "check:a1-suite"
PRODUCER = "build:shared"


class GateRepo:
    """A real git repository with a gates lock, package.json scripts and the inputs of one A1-like gate that `needs` a producer. `receipt_at` writes the ci:quick receipt the runner would, with the hashes computed at that tree by the push guard's helpers (the same helpers the runner's hashes were checked against on the real receipts)."""

    def __init__(self, root: pathlib.Path) -> None:
        self.root = root
        root.mkdir()
        self.git("init", "-q")
        lock = [
            {"id": A1_GATE, "run": "npm run %s" % A1_GATE, "gate": True, "needs": [PRODUCER]},
            {"id": PRODUCER, "run": "npm run %s" % PRODUCER, "gate": False},
        ]
        self.write("scripts/ci-runner/gates.lock.json", json.dumps(lock))
        self.write(
            "package.json",
            json.dumps({"scripts": {A1_GATE: "vitest run", PRODUCER: "tsc -b shared"}}),
        )
        self.write("account/src/a.ts", "export const a = 1;\n")
        self.write("shared/s.ts", "export const s = 1;\n")
        self.write("docs/readme.md", "docs\n")
        self.commit("base")

    def git(self, *args: str) -> str:
        return subprocess.run(
            ["git", "-C", str(self.root), "-c", "user.email=t@t", "-c", "user.name=t", *args],
            check=True,
            capture_output=True,
            text=True,
        ).stdout.strip()

    def write(self, rel: str, text: str) -> None:
        path = self.root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)

    def commit(self, message: str) -> str:
        self.git("add", "-A")
        self.git("commit", "-q", "-m", message)
        return self.git("rev-parse", "HEAD^{tree}")

    def entry(self, tree: str, gid: str, globs: list[str], verdict: str) -> dict[str, Any]:
        guard = rc._push_guard()
        lock = {
            g["id"]: g for g in json.loads(guard._show_at(str(self.root), tree, guard.LOCK_REL))
        }
        scripts = json.loads(guard._show_at(str(self.root), tree, "package.json"))["scripts"]
        entries = guard.v2_ls_tree(str(self.root), tree)
        return {
            "inputHash": "1" * 64,
            "defHash": guard.v2_def_hash(lock[gid], {gid: scripts[gid]}),
            "filesHash": guard.v2_files_hash(guard.v2_input_lines(entries, globs, [])),
            "inputs": {"globs": globs, "files": [], "scripts": [gid]},
            "verdict": verdict,
        }

    def receipt_at(self, tree: str, verdict: str = "ok", latest: bool = False) -> None:
        doc = {
            "schema": 2,
            "headTree": tree,
            "whole": True,
            "gates": {
                A1_GATE: self.entry(tree, A1_GATE, ["account/**"], verdict),
                PRODUCER: self.entry(tree, PRODUCER, ["shared/**"], "ok"),
            },
        }
        if latest:
            path = self.root / rc.CI_QUICK_LATEST
        else:
            path = self.root / rc.CI_QUICK_ARCHIVE / ("%s.json" % tree)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(doc))


def test_a_receipt_at_the_same_tree_covers_the_gate(tmp_path: pathlib.Path) -> None:
    repo = GateRepo(tmp_path / "r")
    tree = repo.git("rev-parse", "HEAD^{tree}")
    repo.receipt_at(tree)
    got = rc.a1_leg(repo.root, tree, {"A1.1": A1_GATE})
    assert got["A1.1"] == rc.GateCover(A1_GATE, tree, "tree"), got


def test_equal_gate_inputs_at_another_tree_cover_the_gate(tmp_path: pathlib.Path) -> None:
    """A commit outside the gate's inputs and its producer's moves the tree, not the gate's hashes."""
    repo = GateRepo(tmp_path / "r")
    first = repo.git("rev-parse", "HEAD^{tree}")
    repo.receipt_at(first, latest=True)
    repo.write("docs/readme.md", "docs moved\n")
    second = repo.commit("docs only")
    assert second != first
    got = rc.a1_leg(repo.root, second, {"A1.1": A1_GATE})
    assert got["A1.1"] == rc.GateCover(A1_GATE, first, "inputs"), got


def test_a_changed_gate_input_covers_nothing(tmp_path: pathlib.Path) -> None:
    repo = GateRepo(tmp_path / "r")
    repo.receipt_at(repo.git("rev-parse", "HEAD^{tree}"))
    repo.write("account/src/a.ts", "export const a = 2;\n")
    moved = repo.commit("account source")
    cover = rc.a1_leg(repo.root, moved, {"A1.1": A1_GATE})["A1.1"]
    assert not cover.ok
    assert "filesHash differs" in cover.why, cover


def test_a_changed_producer_input_covers_nothing(tmp_path: pathlib.Path) -> None:
    """The gate `needs` the producer, whose artifact is part of the gate's input hash: a shared change must run the suite."""
    repo = GateRepo(tmp_path / "r")
    repo.receipt_at(repo.git("rev-parse", "HEAD^{tree}"))
    repo.write("shared/s.ts", "export const s = 2;\n")
    moved = repo.commit("shared source")
    cover = rc.a1_leg(repo.root, moved, {"A1.1": A1_GATE})["A1.1"]
    assert not cover.ok
    assert "needs %s" % PRODUCER in cover.why, cover
    assert "filesHash differs" in cover.why, cover


def test_a_changed_gate_script_covers_nothing(tmp_path: pathlib.Path) -> None:
    repo = GateRepo(tmp_path / "r")
    repo.receipt_at(repo.git("rev-parse", "HEAD^{tree}"))
    repo.write(
        "package.json",
        json.dumps({"scripts": {A1_GATE: "vitest run --changed", PRODUCER: "tsc -b shared"}}),
    )
    moved = repo.commit("script")
    cover = rc.a1_leg(repo.root, moved, {"A1.1": A1_GATE})["A1.1"]
    assert not cover.ok
    assert "defHash differs" in cover.why, cover


@pytest.mark.parametrize("verdict", ["fail", "blocked", "deferred"])
def test_a_verdict_other_than_ok_covers_nothing_even_at_the_same_tree(
    tmp_path: pathlib.Path, verdict: str
) -> None:
    repo = GateRepo(tmp_path / "r")
    tree = repo.git("rev-parse", "HEAD^{tree}")
    repo.receipt_at(tree, verdict=verdict)
    cover = rc.a1_leg(repo.root, tree, {"A1.1": A1_GATE})["A1.1"]
    assert not cover.ok
    assert "judged %s %s" % (A1_GATE, verdict) in cover.why, cover


def test_a_red_verdict_at_this_tree_is_not_outvoted_by_an_older_green(
    tmp_path: pathlib.Path,
) -> None:
    """On any doubt the suite runs: a receipt at this very tree judged the gate red, so an older receipt that judged byte-equal inputs ok does not carry it (a flaky red is still a red). CONTROL: without the same-tree receipt the older green covers the gate by its inputs."""
    repo = GateRepo(tmp_path / "r")
    first = repo.git("rev-parse", "HEAD^{tree}")
    repo.receipt_at(first, latest=True)
    repo.write("docs/readme.md", "docs moved\n")
    second = repo.commit("docs only")
    assert rc.a1_leg(repo.root, second, {"A1.1": A1_GATE})["A1.1"].how == "inputs"
    repo.receipt_at(second, verdict="fail")
    cover = rc.a1_leg(repo.root, second, {"A1.1": A1_GATE})["A1.1"]
    assert not cover.ok, cover
    assert "judged %s fail at this very tree" % A1_GATE in cover.why, cover


def test_no_receipt_and_another_schema_cover_nothing(tmp_path: pathlib.Path) -> None:
    repo = GateRepo(tmp_path / "r")
    tree = repo.git("rev-parse", "HEAD^{tree}")
    assert "no ci:quick receipt" in rc.a1_leg(repo.root, tree, {"A1.1": A1_GATE})["A1.1"].why
    repo.receipt_at(tree)
    path = repo.root / rc.CI_QUICK_ARCHIVE / ("%s.json" % tree)
    doc = json.loads(path.read_text())
    doc["schema"] = 1
    path.write_text(json.dumps(doc))
    assert not rc.a1_leg(repo.root, tree, {"A1.1": A1_GATE})["A1.1"].ok


def test_the_a1_gate_map_refuses_a_malformed_table() -> None:
    vms: list[dict[str, Any]] = [
        {},
        {"a1_gates": {}},
        {"a1_gates": {"P5": "x"}},
        {"a1_gates": {"A1.1": ""}},
    ]
    for vm in vms:
        with pytest.raises(rc.S.MapError):
            rc.a1_gates({"tiers": {"vm": vm}})
    assert rc.a1_gates({"tiers": {"vm": {"a1_gates": {"A1.1": "g"}}}}) == {"A1.1": "g"}


@pytest.mark.parametrize(
    ("legs", "message"),
    [
        ([], "legs is not an object"),
        ({"A1": {"source": "skipped"}}, "legs.A1.source is not one of"),
        ({"A1": {"source": "ci-quick", "receipt": {}}}, "legs.A1.receipt names no receipt"),
        ({"A1": {"source": "ci-quick", "receipt": {"A1.1": "HEAD"}}}, "legs.A1.receipt"),
        ({"A1": {"source": "ran"}}, "legs.A1.run names no run"),
        ({"A1": {"source": "ran", "run": "r", "carried": {}}}, "legs.A1.carried names no"),
        ({"A1": {"source": "ran", "run": "r", "carried": {"A1.1": "x"}}}, "legs.A1.carried"),
        ({"A1": {"source": "ran", "run": "r", "carried": ["A1.1"]}}, "legs.A1.carried"),
    ],
)
def test_a_malformed_legs_record_is_refused(legs: object, message: str) -> None:
    assert any(message in e for e in rc.validate(make(legs=legs))), rc.validate(make(legs=legs))


def test_a_well_formed_legs_record_is_accepted() -> None:
    assert rc.validate(make(legs={"A1": {"source": "ci-quick", "receipt": {"A1.1": TREE}}})) == []
    assert rc.validate(make(legs={"A1": {"source": "ran", "run": "run-1"}})) == []
    carried = {"source": "ran", "run": "run-1", "carried": {"A1.1": TREE}}
    assert rc.validate(make(legs={"A1": carried})) == []


# ------------------------------------------------------------------ per-leg reuse (agent/plans/PLAN-proof-tree.md D8, PT13)

RENET_SHA = "f" * 64
OTHER_RENET_SHA = "e" * 64
CLI_DIGEST = "c1" * 32
LEG_KEY = {"renetSha256": RENET_SHA, "cliRemote": CLI_DIGEST}


def renet_run(run_id: str, tree: str, key: dict[str, str] | None = None, **over: object) -> dict:
    """A VERIFIED receipt whose renet phase ran, its `legs.renet` keyed on `key` (default LEG_KEY)."""
    leg: dict[str, Any] = {"source": "ran", "run": run_id, "key": dict(key or LEG_KEY)}
    return make(runId=run_id, tree=tree, legs={"renet": leg}, **over)


def test_validate_holds_the_renet_leg_record_to_its_shape() -> None:
    reused = {"source": "reused", "receipt": {"runId": "run-1", "tree": TREE}, "key": LEG_KEY}
    assert rc.validate(make(legs={"renet": reused})) == []
    assert rc.validate(make(legs={"renet": {"source": "ran", "run": "r", "key": LEG_KEY}})) == []
    for bad, message in (
        ({**reused, "receipt": {"runId": "run-1"}}, "legs.renet.receipt names no source receipt"),
        ({**reused, "receipt": {"runId": "", "tree": TREE}}, "legs.renet.receipt names no source"),
        ({**reused, "key": None}, "legs.renet.key is not"),
        ({**reused, "key": {"renetSha256": RENET_SHA}}, "legs.renet.key is not"),
        ({"source": "ran", "run": "r", "key": {**LEG_KEY, "cliRemote": "x"}}, "legs.renet.key"),
    ):
        assert any(message in e for e in rc.validate(make(legs={"renet": bad}))), bad


def test_a_verified_renet_run_with_the_same_key_is_the_source(tmp_path: pathlib.Path) -> None:
    rc.write(tmp_path, renet_run("run-1", TREE))
    rc.write(tmp_path, not_verified(tree=OTHER_TREE))
    source, why = rc.renet_leg_source(tmp_path, LEG_KEY)
    assert source == {"runId": "run-1", "tree": TREE}, why
    assert "run-1" in why


def test_a_changed_renet_sha256_finds_no_source_and_says_which_field_moved(
    tmp_path: pathlib.Path,
) -> None:
    rc.write(tmp_path, renet_run("run-1", TREE))
    source, why = rc.renet_leg_source(tmp_path, {**LEG_KEY, "renetSha256": OTHER_RENET_SHA})
    assert source is None
    assert "renet sha256" in why, why
    assert "run-1" in why, why
    assert "cli-remote" not in why, why
    source, why = rc.renet_leg_source(tmp_path, {**LEG_KEY, "cliRemote": "c2" * 32})
    assert source is None
    assert "cli-remote digest" in why, why


def test_only_a_verified_receipt_that_ran_the_renet_phase_is_a_source(
    tmp_path: pathlib.Path,
) -> None:
    rc.write(
        tmp_path,
        renet_run(
            "run-f",
            TREE,
            status=rc.FAILED,
            reason={"class": "step-failed", "detail": "A1.1: red"},
        ),
    )
    assert rc.renet_leg_source(tmp_path, LEG_KEY)[0] is None
    rc.write(
        tmp_path,
        renet_run(
            "run-a",
            OTHER_TREE,
            phases={
                "renet": {"required": False, "ran": False},
                "account": {"required": True, "ran": True},
            },
        ),
    )
    source, why = rc.renet_leg_source(tmp_path, LEG_KEY)
    assert source is None
    assert "no VERIFIED receipt ran the renet phase" in why, why
    # A receipt with no key (written before per-leg reuse) is never a source.
    rc.write(tmp_path, make(runId="run-old", tree="7" * 40))
    assert rc.renet_leg_source(tmp_path, LEG_KEY)[0] is None


def test_a_reused_source_names_the_receipt_that_ran_the_legs(tmp_path: pathlib.Path) -> None:
    rc.write(
        tmp_path,
        make(
            runId="run-2",
            tree=OTHER_TREE,
            legs={
                "renet": {
                    "source": "reused",
                    "receipt": {"runId": "run-1", "tree": TREE},
                    "key": dict(LEG_KEY),
                }
            },
        ),
    )
    assert rc.renet_leg_source(tmp_path, LEG_KEY)[0] == {"runId": "run-1", "tree": TREE}


def test_no_key_is_no_source(tmp_path: pathlib.Path) -> None:
    rc.write(tmp_path, renet_run("run-1", TREE))
    assert rc.renet_leg_source(tmp_path, None)[0] is None


class LegRepo:
    """A real git repository holding one file of the cli-remote surface, one of the account surface (console side) and one renet-phase instrument file."""

    CLI = "packages/cli/src/remote/ssh.ts"
    ACCOUNT_FILE = "packages/shared/src/plan.ts"
    INSTRUMENT = ".ci/rediacc_ci/drills/tenant_isolation.py"

    def __init__(self, root: pathlib.Path) -> None:
        self.root = root
        root.mkdir()
        self.git("init", "-q")
        for rel in (self.CLI, self.ACCOUNT_FILE, self.INSTRUMENT):
            self.write(rel, "v1\n")
        self.commit()

    def git(self, *args: str) -> str:
        return subprocess.run(
            ["git", "-C", str(self.root), "-c", "user.email=t@t", "-c", "user.name=t", *args],
            check=True,
            capture_output=True,
            text=True,
        ).stdout.strip()

    def write(self, rel: str, text: str) -> None:
        path = self.root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)

    def commit(self) -> str:
        self.git("add", "-A")
        self.git("commit", "-q", "-m", "c")
        return self.git("rev-parse", "HEAD^{tree}")


def test_the_leg_key_keeps_through_an_account_only_commit_and_moves_with_the_client(
    tmp_path: pathlib.Path,
) -> None:
    repo = LegRepo(tmp_path / "r")
    before = rc.renet_leg_key(repo.root, RENET_SHA)
    whole_before = rc.S.inputs(repo.root)
    assert before is not None
    assert before["renetSha256"] == RENET_SHA
    repo.write(repo.ACCOUNT_FILE, "v2\n")
    repo.commit()
    assert rc.renet_leg_key(repo.root, RENET_SHA) == before
    # The control: the whole-tier digest moves with the same account-only commit, so a key on it would rerun every leg.
    assert rc.S.inputs(repo.root) != whole_before
    repo.write(repo.CLI, "v2\n")
    assert rc.renet_leg_key(repo.root, RENET_SHA) != before
    repo.write(repo.CLI, "v1\n")
    assert rc.renet_leg_key(repo.root, RENET_SHA) == before
    repo.write(repo.INSTRUMENT, "v2\n")
    assert rc.renet_leg_key(repo.root, RENET_SHA) != before
    assert rc.renet_leg_key(repo.root, OTHER_RENET_SHA) is not None
    assert rc.renet_leg_key(repo.root, "") is None
    assert rc.renet_leg_key(repo.root, "not-a-digest") is None


# --------------------------------------------------------------------------- `vm:check --sides`: a narrowed receipt


def narrowed_tip(**over: object) -> dict[str, Any]:
    """An account-only VERIFIED receipt for TREE from a `--changed --sides account` run: the change touched both sides since BASE_HEAD, and the narrowing dropped renet."""
    trigger = {
        "base": BASE_HEAD,
        "via": "verified",
        "hits": ["x"],
        "sides": ["account", "renet"],
        "verifiedBase": {"head": BASE_HEAD, "tree": BASE_TREE},
        "narrowed": {"sides": ["account"], "dropped": ["renet"], "areas": []},
    }
    fields: dict[str, Any] = {
        "runId": "run-narrowed",
        "trigger": trigger,
        "phases": {
            "renet": {"required": False, "ran": False},
            "account": {"required": True, "ran": True},
        },
    }
    fields.update(over)
    return make(**fields)


def test_a_narrowed_receipt_is_phase_missing_for_the_side_it_dropped(
    tmp_path: pathlib.Path,
) -> None:
    rc.write(tmp_path, narrowed_tip())
    assert rc.validate(narrowed_tip()) == []
    assert rc.admit(tmp_path, TREE, DIGEST, RENET).code == "phase-missing"
    assert rc.admit(tmp_path, TREE, DIGEST, ACCOUNT).ok


def test_the_chain_refuses_a_narrowed_receipt_for_the_side_it_dropped(
    tmp_path: pathlib.Path,
) -> None:
    """The base covers renet, but renet changed since it and the narrowed run dropped it: chain-touched. With the touched sides read as empty (a dirty worktree diff the push range does not see), the dropped side is still never left to the base: chain-narrowed. CONTROL: the same receipt without the narrowing rides its base when renet is untouched."""
    rc.write(tmp_path, both_ran())
    rc.write(tmp_path, narrowed_tip())
    got = rc.admit(tmp_path, TREE, DIGEST, BOTH, chain(frozenset({"renet", "account"})))
    assert got.code == "chain-touched", got
    assert "renet side changed" in got.message
    got = rc.admit(tmp_path, TREE, DIGEST, BOTH, chain(frozenset()))
    assert got.code == "chain-narrowed", got
    assert "--sides" in got.message
    plain = narrowed_tip()
    del plain["trigger"]["narrowed"]
    rc.write(tmp_path, plain)
    assert rc.admit(tmp_path, TREE, DIGEST, BOTH, chain(frozenset())).ok


def test_verified_base_admits_refuses_a_narrowed_receipt_as_a_diff_base(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A later `--changed` run must not diff against a commit whose receipt dropped a side changed since the merge base. CONTROL: the same commit with a receipt that ran both sides is a base."""

    class Changed:
        sides = frozenset({"account", "renet"})

    monkeypatch.setattr(rc.S, "changed_paths", lambda *_a, **_k: Changed())
    monkeypatch.setattr(rc.S, "inputs", lambda _root, _tree: DIGEST)
    monkeypatch.setattr(rc.S, "inputs_by", lambda _root, _tree: None)
    monkeypatch.setattr(rc, "chain_for", lambda _root, _tip: chain(frozenset({"renet"})))
    rc.write(tmp_path, both_ran())
    rc.write(tmp_path, narrowed_tip())
    assert rc.verified_base_admits(tmp_path, "m" * 40)(TIP, TREE) is False
    full = narrowed_tip(
        phases={
            "renet": {"required": True, "ran": True},
            "account": {"required": True, "ran": True},
        }
    )
    del full["trigger"]["narrowed"]
    rc.write(tmp_path, full)
    assert rc.verified_base_admits(tmp_path, "m" * 40)(TIP, TREE) is True


@pytest.mark.parametrize(
    ("narrowed", "error"),
    [
        ("account", "trigger.narrowed is not an object"),
        ({"sides": [], "dropped": ["renet"], "areas": []}, "trigger.narrowed.sides"),
        ({"sides": ["moon"], "dropped": [], "areas": []}, "trigger.narrowed.sides"),
        ({"sides": ["account"], "dropped": ["account"], "areas": []}, "trigger.narrowed.dropped"),
        ({"sides": ["account"], "dropped": ["renet"], "areas": "ceph"}, "trigger.narrowed.areas"),
    ],
    ids=["not-object", "empty-sides", "unknown-side", "dropped-a-named-side", "areas-not-list"],
)
def test_a_malformed_narrowing_is_refused(narrowed: object, error: str) -> None:
    receipt = narrowed_tip()
    receipt["trigger"]["narrowed"] = narrowed
    errors = rc.validate(receipt)
    assert any(error in e for e in errors), errors


def test_a_narrowed_run_never_replaces_a_same_tree_verified_archive_that_ran_more_sides() -> None:
    full = both_ran(tree=TREE, inputs=DIGEST, head="e" * 40)
    narrowed = narrowed_tip()
    why = rc.narrowed_replace_refusal(full, narrowed)
    assert why is not None
    assert "renet" in why
    # A narrowed FAILED run is held to the same rule.
    failed = narrowed_tip(status=rc.FAILED, reason={"class": "step-failed", "detail": "A1.1"})
    assert rc.narrowed_replace_refusal(full, failed) is not None
    # CONTROLS: no archive, another tree, an archive that is not VERIFIED, one that ran no more sides, or a run that is not narrowed.
    assert rc.narrowed_replace_refusal(None, narrowed) is None
    assert rc.narrowed_replace_refusal(both_ran(), narrowed) is None
    assert (
        rc.narrowed_replace_refusal(
            {**full, "status": rc.FAILED, "reason": {"class": "x", "detail": "y"}}, narrowed
        )
        is None
    )
    assert rc.narrowed_replace_refusal(narrowed_tip(runId="run-older"), narrowed) is None
    plain = copy.deepcopy(narrowed)
    del plain["trigger"]["narrowed"]
    assert rc.narrowed_replace_refusal(full, plain) is None


# --------------------------------------------------------------------------- the narrowed pair (operator ruling ASKED:2026-12-09T08:20Z)


def pair_account(**over: object) -> dict[str, Any]:
    """The `--sides account` run of commit `e`*40: the change touched both sides, renet dropped."""
    trigger = {
        "base": "origin/main",
        "via": "@{push}",
        "hits": ["x"],
        "sides": ["account", "renet"],
        "areas": [],
        "narrowed": {"sides": ["account"], "dropped": ["renet"], "areas": ["ceph"]},
    }
    fields: dict[str, Any] = {
        "runId": "run-account",
        "surfaces": ["account"],
        "trigger": trigger,
        "phases": {
            "renet": {"required": False, "ran": False},
            "account": {"required": True, "ran": True},
        },
        "steps": [
            {"id": "A0", "desc": "gateway", "rc": 0, "verdict": "ok", "ms": 1, "evidence": "ok"}
        ],
        "legs": {"A1": {"source": "ran", "run": "run-account"}},
        "startedAt": "2026-12-09T08:00:00Z",
        "finishedAt": "2026-12-09T08:30:00Z",
        "wallMs": 1800000,
    }
    fields.update(over)
    return make(**fields)


def pair_renet(**over: object) -> dict[str, Any]:
    """The `--sides renet` run of the same commit, account dropped."""
    trigger = {
        "base": "origin/main",
        "via": "@{push}",
        "hits": ["x"],
        "sides": ["account", "renet"],
        "areas": ["ceph"],
        "narrowed": {"sides": ["renet"], "dropped": ["account"], "areas": []},
    }
    fields: dict[str, Any] = {
        "runId": "run-renet",
        "trigger": trigger,
        "phases": {
            "renet": {"required": True, "ran": True},
            "account": {"required": False, "ran": False},
        },
        "startedAt": "2026-12-09T08:31:00Z",
        "finishedAt": "2026-12-09T09:00:00Z",
        "wallMs": 1740000,
    }
    fields.update(over)
    return make(**fields)


def test_two_narrowed_runs_of_one_commit_pair_into_one_full_proof(tmp_path: pathlib.Path) -> None:
    first, second = pair_account(), pair_renet()
    assert rc.validate(first) == []
    assert rc.validate(second) == []
    assert rc.narrowed_replace_refusal(first, second) is not None
    assert rc.pair_refusal(first, second) is None
    paired = rc.pair(first, second)
    assert rc.validate(paired) == []
    assert "narrowed" not in paired["trigger"]
    assert paired["phases"] == {
        "renet": {"required": True, "ran": True},
        "account": {"required": True, "ran": True},
    }
    assert [e["sides"] for e in paired["paired"]] == [["account"], ["renet"]]
    assert [s["id"] for s in paired["steps"]] == ["A0", "V1.2"]
    assert paired["legs"] == {"A1": {"source": "ran", "run": "run-account"}}
    assert paired["surfaces"] == ["account", "cli-remote", "renet"]
    assert paired["wallMs"] == 1800000 + 1740000
    assert rc.full_proof(paired, "e" * 40) == (
        True,
        "receipt run-renet proves eeeeeeeeeeee whole (a narrowed pair)",
    )
    # Every reader of a VERIFIED receipt goes through `admit`: the pair admits both sides, as a full run does.
    rc.write(tmp_path, paired)
    assert rc.admit(tmp_path, TREE, DIGEST, BOTH).ok
    # CONTROL: the account run alone is phase-missing for renet and no full proof.
    rc.write(tmp_path, first)
    assert rc.admit(tmp_path, TREE, DIGEST, BOTH).code == "phase-missing"
    ok, why = rc.full_proof(first, "e" * 40)
    assert not ok
    assert "dropped the renet phase" in why


def test_two_narrowed_runs_of_different_commits_are_not_one_full_proof(
    tmp_path: pathlib.Path,
) -> None:
    """The same tree reached by two commits: the ruling counts a pair only on one frozen snapshot."""
    first, second = pair_account(), pair_renet(head="7" * 40)
    why = rc.pair_refusal(first, second)
    assert why is not None
    assert "different commits" in why, why
    with pytest.raises(ValueError, match="different commits"):
        rc.pair(first, second)
    # A hand-made receipt that claims such a pair reads as no receipt at all.
    forged = rc.pair(pair_account(), pair_renet())
    forged["paired"][1]["head"] = "7" * 40
    assert "paired[1].head is not the receipt's head" in rc.validate(forged)
    receipt_dir = rc.receipt_dir(tmp_path)
    receipt_dir.mkdir(parents=True)
    (receipt_dir / ("%s.json" % TREE)).write_text(json.dumps(forged), encoding="utf-8")
    assert rc.read_archive(tmp_path, TREE) is None
    assert rc.admit(tmp_path, TREE, DIGEST, BOTH).code == "no-receipt"
    # And the full proof is judged against the snapshot's own sha.
    ok, why = rc.full_proof(rc.pair(pair_account(), pair_renet()), "7" * 40)
    assert not ok
    assert "not 777777777777" in why


@pytest.mark.parametrize(
    ("first", "second", "needle"),
    [
        (
            pair_account(status=rc.FAILED, reason={"class": "step-failed", "detail": "A1.1"}),
            pair_renet(),
            "not VERIFIED",
        ),
        (pair_account(), pair_renet(dirty=True), "clean tree"),
        (pair_account(inputs="8" * 64), pair_renet(), "differ in inputs"),
        (pair_account(tree=OTHER_TREE), pair_renet(), "differ in tree"),
        (
            pair_account(),
            pair_renet(
                renet={"built": PTR, "modified": False, "sha256": "0" * 64, "deployed": PTR}
            ),
            "renet build",
        ),
        (pair_account(), pair_account(runId="run-account-2"), "both runs ran the account phase"),
        (
            pair_account(),
            pair_renet(
                phases={
                    "renet": {"required": True, "ran": False},
                    "account": {"required": False, "ran": False},
                }
            ),
            "neither run ran the renet phase",
        ),
        (make(runId="run-full"), pair_renet(), "not a --sides run"),
    ],
    ids=[
        "failed",
        "dirty",
        "inputs",
        "tree",
        "build",
        "same-side",
        "renet-not-ran",
        "full-archive",
    ],
)
def test_a_pair_is_refused_on_any_mismatch(
    first: dict[str, Any], second: dict[str, Any], needle: str | None
) -> None:
    why = rc.pair_refusal(first, second)
    assert why is not None
    if needle is not None:
        assert needle in why, why


# ------------------------------------------------------------------ vm_legs (agent/plans/PLAN-local-load-github-feed.md R3, box LG5)

SHA = "5" * 40
LEG_CMD = "npm run vm:check -- --commit %s --only multi-machine-11" % SHA


def deferred(**over: object) -> dict[str, Any]:
    """A VERIFIED receipt that left the multi-vm area's external leg to GitHub under vm_legs=github."""
    entry = {
        "area": "multi-vm",
        "leg": "multi-machine-11",
        "ciJobs": ["e2e_workers"],
        "command": LEG_CMD,
    }
    receipt = make(vmLegs={"mode": "github", "deferred": [entry], "compared": []})
    receipt.update(over)
    return receipt


def check_run(
    name: str, conclusion: str | None, status: str = "completed", n: int = 1
) -> dict[str, Any]:
    return {"name": name, "status": status, "conclusion": conclusion, "id": n}


def test_the_reproduction_command_is_the_spelling_the_ruling_names() -> None:
    assert rc.only_command(SHA, "multi-machine-11") == LEG_CMD


def test_a_vm_legs_record_validates_and_a_malformed_one_is_refused() -> None:
    assert rc.validate(deferred()) == []
    assert rc.validate(make(vmLegs={"mode": "local", "deferred": [], "compared": []})) == []
    bad = {
        "mode": ({"mode": "remote", "deferred": []}, "vmLegs.mode"),
        "not-object": ("github", "vmLegs is not an object"),
        "deferred-under-local": (
            {"mode": "local", "deferred": deferred()["vmLegs"]["deferred"]},
            "only github defers a leg",
        ),
        "no-command": (
            {"mode": "github", "deferred": [{"area": "a", "leg": "l", "ciJobs": ["e2e_workers"]}]},
            "command is not a non-empty string",
        ),
        "no-jobs": (
            {
                "mode": "github",
                "deferred": [{"area": "a", "leg": "l", "ciJobs": [], "command": "x"}],
            },
            "ciJobs is not a non-empty list",
        ),
    }
    for name, (value, needle) in bad.items():
        errors = rc.validate(make(vmLegs=value))
        assert any(needle in e for e in errors), (name, errors)


def test_the_job_name_table_is_the_reconcilers_own() -> None:
    """CI_JOB_NAMES copies the e2e rows of skip-plan-reconcile.cjs's EXPECTED_JOB_NAMES, and every `ci_jobs` key proof-tiers.json maps an area to has a row."""
    root = rc.paths.repo_root()
    text = (root / ".ci/scripts/ci/skip-plan-reconcile.cjs").read_text(encoding="utf-8")
    table = text.split("const EXPECTED_JOB_NAMES = {", 1)[1].split("\n};", 1)[0]
    for key, names in rc.CI_JOB_NAMES.items():
        m = re.search(r"\n  %s: \[([^\]]*)\]" % re.escape(key), table)
        assert m, key
        assert tuple(re.findall(r"'([^']*)'", m.group(1))) == names, key
    mapped = {j for area in rc.S.MAP.areas.values() for j in area.ci_jobs}
    assert mapped <= set(rc.CI_JOB_NAMES), sorted(mapped - set(rc.CI_JOB_NAMES))


def test_job_states_read_each_key_from_its_newest_check_runs() -> None:
    states = rc.job_states(
        [
            check_run("Tests + Infra / E2E Workers (ubuntu-24.04)", "failure", n=1),
            check_run("Tests + Infra / E2E Workers (ubuntu-24.04)", "success", n=2),  # the re-run
            check_run("Tests + Infra / E2E Full Integration", "skipped"),
            check_run("Tests + Infra / E2E Ceph", None, status="in_progress"),
            check_run("Tests + Infra / E2E Ceph Workers", "failure"),
            check_run("Tests + Infra / E2E K8s", "skipped"),
        ]
    )
    assert states["e2e_workers"] == rc.JOB_SUCCESS
    assert states["e2e_ceph"] == rc.JOB_PENDING  # `E2E Ceph` never swallows `E2E Ceph Workers`
    assert states["e2e_ceph_workers"] == rc.JOB_RED
    assert states["e2e_k8s"] == rc.JOB_ABSENT  # skipped by change selection
    assert states["e2e_migrate"] == rc.JOB_ABSENT  # no check run at all


def test_a_green_mapped_job_stands_in_for_the_deferred_leg() -> None:
    assert rc.stand_in_refusal(deferred(), {"e2e_workers": rc.JOB_SUCCESS}) == ""
    # CONTROL: a receipt that deferred nothing needs no job at all.
    assert rc.stand_in_refusal(make(), {}) == ""


@pytest.mark.parametrize(
    ("state", "needle"),
    [
        (rc.JOB_RED, "ran red on this head"),
        (rc.JOB_PENDING, "have not finished on this head"),
    ],
)
def test_a_red_or_pending_mapped_job_refuses(state: str, needle: str) -> None:
    why = rc.stand_in_refusal(deferred(), {"e2e_workers": state})
    assert needle in why, why
    assert "multi-vm/multi-machine-11" in why
    assert LEG_CMD in why


def test_a_mapped_job_that_did_not_run_demands_the_local_leg_by_name() -> None:
    """No deadlock: change selection skipped the job, so the flip names the local leg and its command instead of waiting on a job that will never turn green."""
    for states in ({"e2e_workers": rc.JOB_ABSENT}, {}):
        why = rc.stand_in_refusal(deferred(), states)
        assert "did not run on this head" in why, why
        assert "the local leg is its proof: run `%s`" % LEG_CMD in why, why


def test_admit_judges_a_deferred_leg_only_when_a_stand_in_is_given(tmp_path: pathlib.Path) -> None:
    rc.write(tmp_path, deferred())
    # The push guard passes no stand_in: a deferred leg is judged at the ready flip, never at the push.
    assert rc.admit(tmp_path, TREE, DIGEST, RENET).ok
    refused = rc.admit(tmp_path, TREE, DIGEST, RENET, stand_in=lambda _r: "the job is red")
    assert (refused.ok, refused.code) == (False, "legs-deferred")
    assert "the job is red" in refused.message
    assert rc.admit(tmp_path, TREE, DIGEST, RENET, stand_in=lambda _r: "").ok
    # CONTROL: a receipt that deferred nothing never asks the stand-in.
    other = tmp_path / "other"
    rc.write(other, make())

    def never(_r: dict[str, Any]) -> str:
        raise AssertionError("asked about a receipt with no deferred leg")

    assert rc.admit(other, TREE, DIGEST, RENET, stand_in=never).ok


def test_compare_reports_a_red_github_job_against_a_local_pass() -> None:
    entry = {"area": "multi-vm", "leg": "multi-machine-11", "ciJobs": ["e2e_workers"]}
    receipt = make(vmLegs={"mode": "compare", "deferred": [], "compared": [entry]})
    assert rc.validate(receipt) == []
    said = rc.compare_disagreements(receipt, {"e2e_workers": rc.JOB_RED})
    assert said == [
        "leg multi-vm/multi-machine-11 passed on the local VMs, and its GitHub job(s) e2e_workers ran red on this head"
    ]
    assert rc.compare_disagreements(receipt, {"e2e_workers": rc.JOB_SUCCESS}) == []
    assert rc.compare_disagreements(receipt, {}) == []


def leg_run(**over: object) -> dict[str, Any]:
    """A passing `--only multi-machine-11` run record at the tree and build of `deferred()`."""
    return only_run(("X.multi-machine-11",), **over)


def test_a_verified_receipt_takes_an_only_run_of_a_leg_it_deferred() -> None:
    assert rc.merge_refusal(deferred(), leg_run()) is None
    assert rc.repairable_step_ids(deferred()) == ["X.multi-machine-11"]
    # CONTROL: the same run against a VERIFIED receipt that deferred nothing is refused.
    refused = rc.merge_refusal(make(), leg_run())
    assert refused is not None
    assert "only a FAILED receipt" in refused, refused
    # A run naming a step beside the deferred leg is no deferred-leg repair.
    mixed = rc.merge_refusal(deferred(), only_run(("X.multi-machine-11", "V1.2")))
    assert mixed is not None
    assert "or a VERIFIED one for the legs it deferred" in mixed, mixed


def test_merge_steps_appends_a_deferred_leg_the_base_has_no_row_of() -> None:
    base = deferred()["steps"]
    run = [row("P0"), row("X.multi-machine-11"), row("T")]
    merged = rc.merge_steps(base, run, {"X.multi-machine-11"})
    assert [r["id"] for r in merged] == ["V1.2", "X.multi-machine-11"]

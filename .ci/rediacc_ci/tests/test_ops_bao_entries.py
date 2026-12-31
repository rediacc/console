"""The logins in Bitwarden (`rediacc_ci.ops.bao_entries`), driven through an opening of a door.

The vault, the store and the door are the fakes of `test_ops_bao_door`. Every value of the fake store carries the sentinel, and `rigged` there refuses a test that leaves one in the output, the log or an argv of `bw`.
"""

from __future__ import annotations

import base64
import copy
import gc
import json
import subprocess
import sys
import time
from functools import partial
from types import SimpleNamespace
from typing import Any
from urllib.parse import urlsplit

import pytest

from rediacc_ci import paths
from rediacc_ci.core import bao_env
from rediacc_ci.ops import bao_door, bao_entries
from rediacc_ci.tests import test_ops_bao_door as door_helper
from rediacc_ci.tests.test_ops_bao_door import VALUE, WHY
from rediacc_ci.well_known import ACCOUNT_DEFAULT_ORIGIN, BENCH_ORIGIN, PRODUCT_DOMAIN


def _seed(word: str) -> str:
    return base64.b32encode(("SENTINEL" + word).encode()).decode().rstrip("=")


NAMES = {
    "ROOT_EMAIL": "ci/pr-safe/ROOT_EMAIL",
    "ROOT_PASSWORD": "ci/local/ROOT_PASSWORD",
    "ROOT_TOTP_SEED": "ci/local/ROOT_TOTP_SEED",
    **{
        name + region: "ci/local/" + name + region
        for name in ("BENCH_ROOT_PASSWORD_", "BENCH_ROOT_TOTP_SEED_", "BENCH_PERSONS_")
        for region in ("EU", "US", "ASIA")
    },
}
PERSONS = {
    "owner": {
        "address": "owner@" + VALUE,
        "password": VALUE + "-owner",
        "totp": _seed("owner"),
    },
    "member": {"address": "member@" + VALUE, "password": VALUE + "-member"},
}
HOST = str(urlsplit(BENCH_ORIGIN).hostname)
SERVING = str(urlsplit(ACCOUNT_DEFAULT_ORIGIN).hostname)
OWNER, MEMBER, ROOT = "bench-eu/owner", "bench-eu/member", "bench-eu/root"
OWNER_NAME, MEMBER_NAME, ROOT_NAME = "owner · bench-eu", "member · bench-eu", "root · bench-eu"
KEY, CHECK = "rediacc-login", "rediacc-login-check"
WRITES = ("edit", "create")
FIRST = ["status", "unlock", "get", "lock"]
COMMITTED = bao_entries.committed_regions
VERBS = {"status", "unlock", "get", "lock", "sync", "list", *WRITES}


def carries(item: dict, key: str) -> bool:
    return any(f["name"] == KEY and f["value"] == key for f in item.get("fields") or [])


class Bench:
    """The rig of the door with the names of the benches in its store."""

    def __init__(self, rig: Any) -> None:
        self.rig = rig
        doc = door_helper._map()
        holders = ["local-release", "agent-production"]
        doc["scopes"]["ci/pr-safe/"] = {"read": holders, "write": holders}
        doc["secrets"] = NAMES
        doc["grants"] = [
            {"path": path, "read": ["agent-test"]}
            for name, path in NAMES.items()
            if name.startswith("BENCH_") or name == "ROOT_EMAIL"
        ]
        rig.write_map(doc)
        self.store = rig.fake.store
        self.store.clear()
        self.store.update(
            {p: _seed(n) if "SEED" in n else VALUE + "-" + n for n, p in NAMES.items()}
        )
        self.persons(PERSONS)
        for region in ("US", "ASIA"):
            self.put("BENCH_PERSONS_" + region, "{}")
        rig.sync = partial(bao_entries.sync, bw=(sys.executable, str(rig.tmp / "bw.py")))

    def put(self, name: str, value: str) -> None:
        self.store[NAMES[name]] = value

    def persons(self, value: dict) -> None:
        self.put("BENCH_PERSONS_EU", json.dumps(value))

    def rotate(self, *persons: str) -> str:
        """New passwords in the store, for the owner alone without a name."""
        fresh = copy.deepcopy(PERSONS)
        for person in persons or ("owner",):
            fresh[person]["password"] += "-second"
        self.persons(fresh)
        return fresh["owner"]["password"]

    def open(self, *more: str, door: str = "test", rc: int = 0) -> str:
        """What the opening said; without a word it is `update`."""
        more = more or ("--entries", "update")
        self.rig.heard()
        self.check_calls()
        (self.rig.tmp / "calls.jsonl").unlink(missing_ok=True)
        why = ("--why", WHY) if door == "production" else ()
        assert self.rig.main("open", door, *why, *more) == rc
        return self.rig.heard()

    def make(self) -> str:
        return self.open("--entries", "make")

    def db(self) -> dict:
        return json.loads((self.rig.tmp / "vault.json").read_text())

    def items(self) -> list[dict]:
        return self.db()["items"]

    def plant(self, **change: Any) -> None:
        (self.rig.tmp / "vault.json").write_text(json.dumps({**self.db(), **change}))

    def entry(self, key: str) -> dict:
        (one,) = [i for i in self.items() if carries(i, key)]
        return one

    def alter(self, key: str, login: dict | None = None, **change: Any) -> dict:
        """A change by the hand of the operator."""
        items = self.items()
        for item in items:
            if carries(item, key):
                item.update(change)
                item["login"].update(login or {})
        self.plant(items=items)
        return self.entry(key)

    def writes(self) -> list[str]:
        return [v for v in self.rig.bw_verbs() if v in WRITES]

    def check_calls(self) -> None:
        """Nothing is ever deleted, and no value is in the environment of a `bw`."""
        calls = self.rig.bw_calls()
        assert {c["verb"] for c in calls} <= VERBS
        assert not any(c["leaks"] for c in calls)
        text = json.dumps([c["argv"] for c in calls])
        assert "SENTINEL" not in text
        assert base64.b32encode(b"SENTINEL").decode()[:12] not in text + self.rig.said


@pytest.fixture
def bench(tmp_path, monkeypatch, capfd):
    # The file of a tree in work can differ from its commit; the tests of that rule use the real check.
    text = paths.from_root("regions.json").read_text(encoding="utf-8")
    monkeypatch.setattr(bao_entries, "committed_regions", lambda: text)
    with door_helper.rigged(tmp_path, monkeypatch, capfd) as rig:
        one = Bench(rig)
        yield one
        rig.heard()
        one.check_calls()
        # The opener stands as it was, whatever the test did.
        (opener,) = [i for i in one.items() if i["name"] == bao_door.ENTRY]
        assert opener == {
            "id": "i-1",
            "name": bao_door.ENTRY,
            "login": {"password": door_helper.OPENER},
        }


def private(**change: Any) -> dict:
    """An entry the operator made, with the name and the address of one of ours."""
    login = {
        "username": "a",
        "password": "b",
        "totp": None,
        "uris": [{"uri": "https://%s/" % HOST, "match": 1}],
    }
    name = "Rediacc %s, owner" % HOST
    return {"id": "private-1", "type": 1, "name": name, "notes": "n", "login": login, **change}


# ------------------------------------------------------------------ which entries


def test_make_gives_one_entry_per_person_and_host(bench):
    said = bench.make()
    made = {f["value"] for i in bench.items() for f in i.get("fields", []) if f["name"] == KEY}
    assert made == {ROOT, OWNER, MEMBER, "bench-us/root", "bench-asia/root"}
    assert len(bench.items()) == 6
    owner = bench.entry(OWNER)
    assert owner["name"] == OWNER_NAME
    assert owner["type"] == 1
    assert owner["login"] == {
        "username": PERSONS["owner"]["address"],
        "password": PERSONS["owner"]["password"],
        "totp": PERSONS["owner"]["totp"],
        "uris": [{"uri": "https://%s/" % HOST, "match": 1}],
    }
    root = bench.entry(ROOT)
    assert root["name"] == ROOT_NAME
    assert root["login"]["password"] == VALUE + "-BENCH_ROOT_PASSWORD_EU"
    assert root["login"]["username"] == VALUE + "-ROOT_EMAIL"
    assert bench.entry(MEMBER)["login"]["totp"] is None
    assert "5 of 5, " in said


def test_a_second_run_writes_nothing(bench):
    bench.make()
    before = bench.items()
    said = bench.make()
    assert bench.items() == before
    assert bench.writes() == []
    assert "5 of 5 logins are in step" in said


def test_the_production_door_adds_the_regions_and_the_test_door_never_asks_for_them(bench):
    assert "root · eu" not in bench.make()
    assert ("GET", "ci/data/local/ROOT_PASSWORD") not in bench.rig.fake.calls
    bench.open("--entries", "make", door="production")
    assert bench.writes() == ["create"] * 3
    assert bench.entry("eu/root")["login"]["password"] == VALUE + "-ROOT_PASSWORD"
    assert bench.entry("us/root")["login"]["uris"] == [
        {"uri": "https://us.%s/" % PRODUCT_DOMAIN, "match": 1}
    ]


def test_a_name_the_open_door_does_not_read_is_not_asked_for(bench):
    doc = bench.rig.fake.doc
    doc["grants"] = [g for g in doc["grants"] if not g["path"].endswith("BENCH_ROOT_PASSWORD_US")]
    bench.rig.write_map(doc)
    assert "root · bench-us is left out" in bench.make()
    assert ("GET", "ci/data/local/BENCH_ROOT_PASSWORD_US") not in bench.rig.fake.calls


def test_a_value_that_is_missing_gives_no_entry_and_one_line(bench):
    # The placeholder of an entry nobody filled counts as missing.
    bench.put("BENCH_ROOT_TOTP_SEED_EU", "PLACEHOLDER-operator-fills")
    bench.put("BENCH_PERSONS_US", "")
    said = bench.make()
    assert said.count("BENCH_ROOT_TOTP_SEED_EU") == 1
    assert said.count("BENCH_PERSONS_US") == 1
    names = [i["name"] for i in bench.items()]
    assert ROOT_NAME not in names
    assert OWNER_NAME in names


@pytest.mark.parametrize(
    "value",
    ["not json " + VALUE, json.dumps({"nobody": {"a": VALUE}})],
    ids=["no JSON", "an unknown person"],
)
def test_a_value_in_another_shape_is_told_without_a_word_of_it(bench, value):
    bench.put("BENCH_PERSONS_EU", value)
    assert "BENCH_PERSONS_EU does not hold test persons" in bench.make()
    assert len(bench.items()) == 4


def test_a_person_with_an_unfinished_rotation_waits(bench):
    bench.make()
    fresh = copy.deepcopy(PERSONS)
    fresh["owner"].update(password=VALUE + "-x", password_new=VALUE + "-y")
    bench.persons(fresh)
    assert OWNER_NAME + " waits" in bench.open()
    assert bench.writes() == []


# ------------------------------------------------------------------ rules 1 and 3: whose an entry is


def test_an_entry_without_the_field_is_told_and_never_touched(bench):
    bare = {"username": "a", "password": "b"}
    hand = [
        private(),
        private(id="private-2", name="mine"),
        private(id="private-3", name="Rediacc %s, member" % HOST, login=bare),
    ]
    bench.plant(items=[*bench.items(), *hand])
    said = bench.make()
    assert "%s: 3, not touched" % HOST in said
    assert "mine" not in said
    bench.rotate()
    bench.open()
    assert bench.writes() == ["edit"]
    assert [i for i in bench.items() if i["id"].startswith("private")] == hand


def test_two_entries_with_the_same_key_are_both_left_alone(bench):
    bench.make()
    bench.plant(items=[*bench.items(), {**bench.entry(OWNER), "id": "copied"}])
    before = bench.items()
    bench.rotate()
    said = bench.make()
    assert bench.items() == before
    assert said.count(OWNER) == 1


def test_an_entry_with_two_keys_is_left_alone(bench):
    bench.make()
    second = {"name": KEY, "value": MEMBER, "type": 0}
    bench.plant(items=[i for i in bench.items() if not carries(i, MEMBER)])
    bench.alter(OWNER, fields=[*bench.entry(OWNER)["fields"], second])
    bench.rotate("owner", "member")
    bench.make()
    assert bench.writes() == []


@pytest.mark.parametrize(
    "change",
    [{"organizationId": "org"}, {"archivedDate": "2026-01-01"}, {"type": 2}],
    ids=["shared with others", "archived", "not a login"],
)
def test_an_own_entry_in_an_unsafe_place_is_left_alone(bench, change):
    bench.make()
    bench.alter(OWNER, **change)
    bench.rotate()
    assert "left alone" in bench.open()
    assert bench.writes() == []


# ------------------------------------------------------------------ rule 2: what a write changes


def test_an_update_changes_the_password_and_leaves_the_rest(bench):
    bench.make()
    made = bench.entry(OWNER)
    login = {
        "uris": [*made["login"]["uris"], {"uri": "https://example.org/", "match": None}],
        "totp": "otpauth://totp/x?secret=" + PERSONS["owner"]["totp"].lower(),
    }
    before = bench.alter(
        OWNER,
        login,
        name="renamed",
        notes="mine",
        folderId="f",
        favorite=True,
        reprompt=1,
        fields=[*made["fields"], {"name": "pin", "value": "1", "type": 1}],
    )
    fresh = bench.rotate()
    said = bench.open()
    assert "renamed" not in said
    assert "changed (password) and checked" in said
    after = bench.entry(OWNER)
    assert after["login"].pop("passwordRevisionDate")
    assert [h["password"] for h in after.pop("passwordHistory")] == [before["login"]["password"]]
    del before["passwordHistory"]
    before["login"]["password"] = fresh
    (old,), (new,) = ([f for f in i["fields"] if f["name"] == CHECK] for i in (before, after))
    assert old["value"] != new["value"]
    old["value"] = new["value"]
    assert after == before


@pytest.mark.parametrize(
    "planted",
    [
        {"notes": "lost"},
        {"folderId": "other"},
        {"favorite": True},
        {"name": "x"},
        {"fields": []},
        {"passwordHistory": None},
        {"login": {"password": "x"}},
    ],
    ids=lambda p: next(iter(p)),
)
def test_a_write_that_changes_more_stops_at_once(bench, planted):
    bench.make()
    for key in (OWNER, MEMBER):
        bench.alter(key, passwordHistory=[{"lastUsedDate": "then", "password": "first"}])
    bench.rotate("owner", "member")
    bench.plant(after=planted)
    said = bench.open(rc=3)
    assert bench.writes() == ["edit"]
    assert "not as they should be: " + next(iter(planted)) in said
    assert "not done or not checked: %s; %s" % (OWNER_NAME, MEMBER_NAME) in said
    assert bench.rig.bw_verbs()[-1] == "lock"


def test_an_entry_with_a_passkey_is_never_written_and_never_made_again(bench):
    bench.make()
    before = bench.alter(OWNER, {"fido2Credentials": [{"credentialId": "c"}]})
    bench.rotate()
    for word in ("update", "update-all", "make"):
        assert "owner · bench-eu: left alone: it holds a passkey" in bench.open("--entries", word)
        assert bench.writes() == []
    assert bench.entry(OWNER) == before


def test_an_entry_in_the_trash_is_told_and_not_made_again(bench):
    bench.make()
    bench.alter(OWNER, deletedDate="2026-12-31")
    for word in ("show", "make"):
        said = bench.open("--entries", word)
        assert "owner · bench-eu: in the trash: put it back or delete it for good" in said
        assert "owner · bench-eu: no entry yet" not in said
        assert bench.writes() == []


def test_a_full_history_may_lose_its_oldest_password(bench):
    bench.make()
    old = [{"lastUsedDate": "then", "password": "p%d" % n} for n in range(5)]
    bench.alter(OWNER, passwordHistory=old)
    bench.rotate()
    assert "changed (password) and checked" in bench.open()


def test_a_new_entry_that_is_not_what_was_asked_for_stops_the_run(bench):
    bench.plant(after={"notes": "other"})
    assert "not as they should be: notes" in bench.open("--entries", "make", rc=3)
    assert bench.writes() == ["create"]


def test_a_code_the_store_does_not_know_stays(bench):
    bench.make()
    code = _seed("by-hand")
    bench.alter(MEMBER, {"totp": code})
    assert "5 of 5 logins are in step" in bench.open()
    assert bench.writes() == []
    assert bench.entry(MEMBER)["login"]["totp"] == code


# ------------------------------------------------------------------ rule 4: the four words


def test_without_the_word_nothing_is_made_and_the_command_is_named(bench):
    before = bench.items()
    said = bench.open()
    assert bench.items() == before
    assert bench.writes() == []
    assert "5 without an entry: root · bench-eu; owner · bench-eu; " in said
    assert "bao_door open test --entries make" in said
    assert "open production --why '<purpose>' --entries make" in bench.open(door="production")


def test_show_changes_nothing_and_says_both(bench):
    bench.make()
    bench.plant(items=[i for i in bench.items() if not carries(i, ROOT)])
    bench.rotate()
    before = bench.items()
    said = bench.open("--entries", "show")
    assert bench.items() == before
    assert bench.writes() == []
    assert "%s: no entry yet, made with --entries make" % ROOT_NAME in said
    assert "%s: password differs, written with --entries update\n" % OWNER_NAME in said


@pytest.mark.parametrize("words", [("--minutes", "5"), ("--entries", "off")], ids=["none", "off"])
def test_a_normal_opening_reads_the_opener_alone(bench, words):
    said = bench.open(*words)
    assert bench.rig.bw_verbs() == FIRST
    assert "Bitwarden:" not in said
    assert not any(path.startswith("ci/data") for _m, path in bench.rig.fake.calls)


def test_the_store_is_read_and_the_door_open_while_the_vault_is_locked(bench, monkeypatch):
    seen = []
    read = bao_env.read_values

    def spy(*args):
        seen.append((bench.rig.bw_verbs(), bao_env.read_window("test") is not None))
        return read(*args)

    monkeypatch.setattr(bao_env, "read_values", spy)
    said = bench.open()
    assert seen == [(FIRST, True)]
    assert "opened a second time, for at most 60 seconds, to compare 5 logins" in said


def test_a_session_of_the_shell_does_not_spare_the_second_question(bench):
    env = {"BW_SESSION": door_helper.SESSION}
    assert bench.rig.main("open", "test", "--entries", "show", env=env) == 0
    assert bench.rig.bw_verbs()[:6] == [*FIRST, "status", "unlock"]


def test_with_nothing_to_compare_the_vault_stays_locked(bench):
    for name in NAMES:
        bench.put(name, "")
    assert "nothing to compare" in bench.make()
    assert bench.rig.bw_verbs() == FIRST


def test_the_time_of_the_open_vault_is_limited_and_a_repeat_goes_on(bench, monkeypatch):
    def clock():
        return 91 if bench.rig.bw_verbs()[-2:] == ["create", "get"] else 0

    monkeypatch.setattr(bao_entries, "time", SimpleNamespace(monotonic=clock))
    said = bench.open("--entries", "make", rc=3)
    assert bench.writes() == ["create"]
    assert "not done or not checked: %s; " % OWNER_NAME in said
    assert "open for 90 seconds; the same command goes on" in said
    assert bench.rig.bw_verbs()[-1] == "lock"
    monkeypatch.setattr(bao_entries, "time", SimpleNamespace(monotonic=lambda: 0))
    bench.make()
    assert bench.writes() == ["create"] * 4


def test_the_vault_may_be_open_for_longer_when_many_entries_are_made():
    assert [bao_entries._limit("make", n) for n in (1, 5, 30, 33)] == [66, 90, 240, 240]
    assert [bao_entries._limit("rename", n) for n in (0, 5, 33)] == [60, 90, 240]
    assert {bao_entries._limit(mode, 30) for mode in ("show", "update", "update-all")} == {60}


def test_an_entry_that_is_not_found_after_it_was_made_is_named(bench, monkeypatch):
    search = bao_entries.TimedVault.search

    def short(vault, *args, **more):
        return search(vault, *args, **more)[:-1]

    monkeypatch.setattr(bao_entries.TimedVault, "search", short)
    said = bench.open("--entries", "make", rc=3)
    assert "was written and is not found" in said
    assert "not done or not checked" in said


def test_each_child_gets_the_time_that_is_left_and_the_lock_its_own(bench, monkeypatch):
    ticks = iter(range(100))
    monkeypatch.setattr(bao_entries, "time", SimpleNamespace(monotonic=lambda: next(ticks)))
    given = []
    run = subprocess.run

    def spy(argv, **more):
        if "--nointeraction" in argv:
            given.append((argv[argv.index("--nointeraction") + 1], more["timeout"]))
        return run(argv, **more)

    monkeypatch.setattr(subprocess, "run", spy)
    bench.make()
    second = given[given.index(("lock", 180)) + 1 :]
    assert [v for v, _t in second[:5]] == ["status", "sync", "list", "list", "create"]
    assert [t for _v, t in second[1:-1]] == list(range(89, 89 - len(second[1:-1]), -1))
    assert second[-1] == ("lock", 180)


@pytest.mark.parametrize(("verb", "left"), [("sync", "not reached"), ("create", "not done or")])
def test_a_child_that_hangs_is_ended_and_the_logins_are_named(bench, monkeypatch, verb, left):
    monkeypatch.setattr(bao_entries, "LIMIT_S", 6)
    monkeypatch.setattr(bao_entries, "MAKE_S_EACH", 0)
    bench.plant(hang=verb)
    began = time.monotonic()
    said = bench.open("--entries", "make", rc=3)
    assert time.monotonic() - began < 60
    assert left in said
    assert "%s; %s; " % (ROOT_NAME, OWNER_NAME) in said
    assert "`bw %s` gave no answer" % verb in said
    assert bench.rig.bw_verbs()[-1] == "lock"


def test_other_entries_are_dropped_before_the_first_write(bench, monkeypatch):
    bench.plant(items=[*bench.items(), private(), private(id="private-2", name="Rediacc notes")])
    held = []
    write = bao_entries._write

    def spy(*args):
        gc.collect()
        ids = [o.get("id") for o in gc.get_objects() if type(o) is dict and "login" in o]
        held.append([i for i in ids if str(i).startswith("private")])
        write(*args)

    monkeypatch.setattr(bao_entries, "_write", spy)
    assert "%s: 2, not touched" % HOST in bench.make()
    assert held == [[]]
    (listed, trash, again) = [c["argv"] for c in bench.rig.bw_calls() if c["verb"] == "list"]
    assert listed[-2:] == ["--search", "rediacc"]
    assert trash[-3:] == ["--search", "rediacc", "--trash"]
    assert again == listed


# ------------------------------------------------------------------ what `update` may write by itself


@pytest.mark.parametrize("part", ["address", "totp"])
def test_a_user_name_or_a_code_needs_its_own_word(bench, part):
    bench.make()
    fresh = copy.deepcopy(PERSONS)
    fresh["owner"][part] = "new@" + VALUE if part == "address" else _seed("new")
    fresh["owner"]["password"] += "-second"
    bench.persons(fresh)
    name = "user name, password" if part == "address" else "password, code"
    for word in ("update", "make"):
        said = bench.open("--entries", word)
        assert "owner · bench-eu: %s differs, written only with --entries update-all" % name in said
        assert bench.writes() == []
    shown = bench.open("--entries", "show")
    assert "owner · bench-eu: %s differs, written with --entries update-all" % name in shown
    assert "changed (%s) and checked" % name in bench.open("--entries", "update-all")


def test_a_production_password_needs_its_own_word(bench):
    bench.open("--entries", "make", door="production")
    bench.put("ROOT_PASSWORD", VALUE + "-second")
    said = bench.open(door="production")
    assert "root · eu: password differs, written only with" in said
    assert bench.writes() == []
    bench.open("--entries", "update-all", door="production")
    assert bench.writes() == ["edit"] * 3
    assert bench.entry("eu/root")["login"]["password"] == VALUE + "-second"


# ------------------------------------------------------------------ the names

OLD_NAMES = {
    ROOT: "Rediacc " + HOST,
    OWNER: "Rediacc %s, owner" % HOST,
    MEMBER: "Rediacc %s, member" % HOST,
}


@pytest.fixture
def old(bench):
    """The vault as the first version left it: the three entries of a bench with the old names."""
    bench.make()
    bench.plant(items=[i for i in bench.items() if not i["name"].endswith(("-us", "-asia"))])
    for key, name in OLD_NAMES.items():
        bench.alter(key, name=name)
    return bench


def test_rename_changes_the_name_and_nothing_else(old):
    # A new password in the store and a login changed by hand are none of its business.
    old.rotate("owner", "member")
    old.alter(MEMBER, {"password": "own words"})
    before = {key: old.entry(key) for key in OLD_NAMES}
    said = old.open("--entries", "rename")
    assert old.writes() == ["edit"] * 3
    assert "1 of 3, %s: renamed and checked" % ROOT_NAME in said
    assert "2 of 3, %s: renamed\n" % OWNER_NAME in said
    assert "the other 2 are checked too" in said
    for key, name in ((ROOT, ROOT_NAME), (OWNER, OWNER_NAME), (MEMBER, MEMBER_NAME)):
        after = old.entry(key)
        assert after.pop("name") == name
        assert not after.pop("passwordHistory")
        was = {k: v for k, v in before[key].items() if k not in ("name", "passwordHistory")}
        assert after == was
    said = old.open("--entries", "rename")
    assert old.writes() == []
    assert "3 of 3 entries have the new name already" in said


def test_the_production_door_renames_the_regions_too(bench):
    bench.open("--entries", "make", door="production")
    bench.alter("eu/root", name="Rediacc " + SERVING)
    bench.alter(OWNER, name=OLD_NAMES[OWNER])
    bench.open("--entries", "rename")
    assert bench.writes() == ["edit"]
    assert bench.entry("eu/root")["name"] == "Rediacc " + SERVING
    bench.open("--entries", "rename", door="production")
    assert bench.writes() == ["edit"]
    assert bench.entry("eu/root")["name"] == "root · eu"


@pytest.mark.parametrize(
    ("change", "said"),
    [
        ({"name": "my words"}, "its name was changed by hand"),
        ({"name": OLD_NAMES[MEMBER]}, "its name was changed by hand"),
        ({"name": OLD_NAMES[OWNER] + " "}, "its name was changed by hand"),
        ({"organizationId": "org"}, "it belongs to an organization"),
        ({"archivedDate": "2026-01-01"}, "archive"),
    ],
    ids=["own words", "of another entry", "one more space", "shared with others", "archived"],
)
def test_an_entry_that_may_not_be_renamed_keeps_its_name(old, change, said):
    before = old.alter(OWNER, **change)
    heard = old.open("--entries", "rename")
    assert "%s: left alone" % OWNER_NAME in heard
    assert said in heard
    assert "my words" not in heard
    assert old.entry(OWNER) == before
    assert old.writes() == ["edit"] * 2


def test_an_entry_with_a_passkey_keeps_its_name(old):
    before = old.alter(OWNER, {"fido2Credentials": [{"credentialId": "c"}]})
    for word in ("rename", "show"):
        said = old.open("--entries", word)
        assert old.entry(OWNER) == before
    assert "%s: has the old name" % OWNER_NAME not in said


def test_an_entry_without_the_field_or_with_a_second_one_is_not_renamed(old):
    old.plant(items=[*old.items(), private(), {**old.entry(MEMBER), "id": "copied"}])
    old.open("--entries", "rename")
    assert old.writes() == ["edit"] * 2
    names = [i["name"] for i in old.items()]
    assert names.count(OLD_NAMES[OWNER]) == 1
    assert names.count(OLD_NAMES[MEMBER]) == 2


@pytest.mark.parametrize("word", ["show", "update", "update-all", "make"])
def test_no_other_word_touches_a_name(old, word):
    old.rotate("owner", "member")
    said = old.open("--entries", word)
    assert {key: old.entry(key)["name"] for key in OLD_NAMES} == OLD_NAMES
    listed = "%s: has the old name, changed with --entries rename" % ROOT_NAME in said
    assert listed == (word == "show")


@pytest.mark.parametrize("planted", [{"notes": "lost"}, {"favorite": True}, {"name": "x"}], ids=str)
def test_a_rename_that_changes_more_stops_after_the_first(old, planted):
    old.plant(after=planted)
    said = old.open("--entries", "rename", rc=3)
    assert old.writes() == ["edit"]
    assert "not as they should be: " + next(iter(planted)) in said
    assert "checked: %s; %s; %s" % (ROOT_NAME, OWNER_NAME, MEMBER_NAME) in said


def test_a_later_rename_that_changed_more_is_found_in_the_list(old, monkeypatch):
    search = bao_entries.TimedVault.search

    def changed(vault, *args, **more):
        found = search(vault, *args, **more)
        return [{**i, "notes": "lost"} if i["name"] == MEMBER_NAME else i for i in found]

    monkeypatch.setattr(bao_entries.TimedVault, "search", changed)
    said = old.open("--entries", "rename", rc=3)
    assert "not as they should be: notes" in said
    assert "not done or not checked: %s (" % MEMBER_NAME in said


def test_the_calls_and_the_time_of_a_rename_go_by_the_number_of_names(old, monkeypatch):
    old.alter(ROOT, name=ROOT_NAME)

    def clock():
        return 73 if old.rig.bw_verbs()[-2:] == ["edit", "get"] else 0

    monkeypatch.setattr(bao_entries, "time", SimpleNamespace(monotonic=clock))
    said = old.open("--entries", "rename", rc=3)
    assert "for at most 90 seconds" in said
    assert "open for 72 seconds; the same command goes on" in said
    monkeypatch.setattr(bao_entries, "time", SimpleNamespace(monotonic=lambda: 0))
    old.alter(OWNER, name=OLD_NAMES[OWNER])
    old.open("--entries", "rename")
    second = ["status", "unlock", "sync", "list"]
    assert old.rig.bw_verbs() == [*FIRST, *second, "edit", "get", "edit", "list", "lock"]


def test_a_new_entry_is_found_by_its_host_and_by_its_note(bench):
    bench.open("--entries", "make", door="production")
    ours = [i for i in bench.items() if i["name"] != bao_door.ENTRY]
    assert len(ours) == 8
    for item in ours:
        assert bao_entries.WORD not in item["name"].lower()
        assert bao_entries.WORD in item["notes"].lower()
        assert all(bao_entries.WORD in host for host in bao_entries._hosts(item))


@pytest.mark.parametrize("kept", ["note", "host", "nothing"])
def test_an_entry_stays_findable_after_the_rename(old, kept):
    """The search of the fake looks where the real one does."""
    change: dict = {} if kept == "note" else {"notes": "mine"}
    uris = [{"uri": "https://example.org/", "match": 1}]
    old.alter(OWNER, None if kept == "host" else {"uris": uris}, **change)
    said = old.open("--entries", "rename")
    assert (old.entry(OWNER)["name"] == OWNER_NAME) == (kept != "nothing")
    assert ("only its name holds the word rediacc" in said) == (kept == "nothing")
    assert "%s: no entry yet" % OWNER_NAME not in old.open("--entries", "show")


# ------------------------------------------------------------------ the hosts of `make`


BRANCH = "0101-1"


def _git(root: Any, *argv: str) -> None:
    who = ("-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false")
    off = ("-c", "core.hooksPath=/dev/null")
    subprocess.run(["git", "-C", str(root), *off, *who, *argv], check=True, capture_output=True)


def _edit(root: Any) -> None:
    text = (root / "regions.json").read_text().replace(SERVING, "eu.example.org")
    (root / "regions.json").write_text(text)


@pytest.fixture
def tree(bench, monkeypatch):
    """The root of the rig as a checkout whose development branch is on a scratch remote."""
    root = bench.rig.tmp / "root"
    remote = bench.rig.tmp / "remote"
    text = paths.from_root("regions.json").read_text(encoding="utf-8")
    (root / "regions.json").write_text(text)
    subprocess.run(["git", "init", "-q", "--bare", str(remote)], check=True)
    subprocess.run(["git", "init", "-q", "-b", BRANCH, str(root)], check=True)
    _git(root, "remote", "add", "origin", str(remote))
    _git(root, "add", "-A")
    _git(root, "commit", "-qm", "state")
    _git(root, "push", "-q", "origin", BRANCH)
    monkeypatch.setattr(bao_entries, "committed_regions", COMMITTED)
    monkeypatch.setattr(bao_entries.paths, "from_root", root.joinpath)
    assert COMMITTED() == text
    return root


@pytest.mark.parametrize(
    ("commit", "said"),
    [
        (False, "regions.json is not the committed one"),
        (True, "HEAD differs from origin/%s, fetched just now, in regions.json" % BRANCH),
    ],
    ids=["changed", "committed and not pushed"],
)
def test_make_refuses_regions_that_the_development_branch_does_not_hold(bench, tree, commit, said):
    _edit(tree)
    if commit:
        _git(tree, "commit", "-qam", "another host")
    assert said in bench.open("--entries", "make", rc=1)
    assert bench.rig.bw_calls() == []
    assert bao_env.read_window("test") is None


@pytest.mark.parametrize(
    "host", ["eu.example.org", "example.org/x." + PRODUCT_DOMAIN, PRODUCT_DOMAIN]
)
def test_a_serving_host_outside_the_product_domain_gets_no_entry(bench, monkeypatch, host):
    text = bao_entries.committed_regions()
    doc = json.loads(text)
    next(r for r in doc["regions"] if r["id"] == "eu")["domain"] = host
    monkeypatch.setattr(bao_entries, "committed_regions", lambda: json.dumps(doc))
    said = bench.open("--entries", "make", door="production")
    assert "eu is left out: its host is not one of the product" in said
    assert not any(carries(i, "eu/root") for i in bench.items())
    assert bench.entry("us/root")


def test_the_file_of_regions_is_looked_at_again_before_the_vault_opens(bench, monkeypatch):
    answers = iter(["", None])

    def committed():
        if next(answers) is None:
            raise bao_env.RefusalError("changed meanwhile")
        return ""

    monkeypatch.setattr(bao_entries, "committed_regions", committed)
    assert "changed meanwhile" in bench.open("--entries", "make", rc=3)
    assert bench.rig.bw_verbs() == FIRST


def test_a_bench_whose_host_is_refused_gets_no_entry(bench, monkeypatch):
    real = bao_entries.bench_persons.bench_server

    def server(region):
        if region == "eu":
            raise bao_entries.login_bench.LoginError("the bench row of eu names another host")
        return real(region)

    monkeypatch.setattr(bao_entries.bench_persons, "bench_server", server)
    assert "bench-eu is left out: the bench row of eu" in bench.make()
    assert len(bench.items()) == 3


def test_an_unknown_word_is_refused(bench):
    bench.open("--entries", "delete", rc=2)
    assert bench.rig.bw_calls() == []


# ------------------------------------------------------------------ rule 5: a change by hand


@pytest.mark.parametrize(
    "login",
    [{"password": "own words"}, {"username": "own words"}, {"totp": _seed("hand")}],
    ids=lambda x: next(iter(x)),
)
def test_a_login_changed_by_hand_is_left_alone(bench, login):
    bench.make()
    before = bench.alter(OWNER, login)
    bench.rotate()
    said = bench.open()
    assert "changed by hand" in said
    assert "own words" not in said
    assert bench.entry(OWNER) == before
    assert bench.writes() == []


@pytest.mark.parametrize("check", [None, "", "zz:1", "00:00"])
def test_without_a_readable_digest_a_different_login_is_left_alone(bench, check):
    bench.make()
    fields = bench.entry(OWNER)["fields"]
    bench.alter(OWNER, fields=[{**f, "value": check} if f["name"] == CHECK else f for f in fields])
    bench.rotate()
    assert "changed by hand" in bench.open()
    assert bench.writes() == []


def test_the_digest_is_salted_and_bound_to_its_entry(bench):
    login = ("user", "password", "")
    one, two = (bao_entries.digest(OWNER, login) for _ in range(2))
    assert one != two
    salt = bytes.fromhex(one.split(":")[0])
    assert len(salt) == 16
    assert bao_entries.digest(OWNER, login, salt) == one
    assert bao_entries.digest(MEMBER, login, salt) != one
    bench.make()
    # A hidden field that changes would push old passwords out of the history.
    assert {f["type"] for f in bench.entry(OWNER)["fields"]} == {0}


def test_a_second_rotation_is_followed_too(bench):
    bench.make()
    bench.rotate()
    bench.open()
    bench.persons(PERSONS)
    bench.open()
    assert bench.entry(OWNER)["login"]["password"] == PERSONS["owner"]["password"]


# ------------------------------------------------------------------ rules 6 to 8


@pytest.mark.parametrize("verb", ["sync", "list", "create"])
def test_a_failure_keeps_the_door_locks_the_vault_and_quotes_nothing(bench, verb):
    bench.plant(fail=[verb], quote=VALUE)
    said = bench.open("--entries", "make", rc=3)
    assert "planted" not in said
    assert "test: open until" in said
    assert "in Bitwarden" in said
    assert bench.rig.bw_verbs()[-1] == "lock"
    assert bao_env.read_window("test") is not None


def test_a_failed_write_names_every_login_that_is_left(bench):
    bench.make()
    bench.rotate("owner", "member")
    bench.plant(fail=["edit"])
    said = bench.open(rc=3)
    assert "not done or not checked: %s; %s (" % (OWNER_NAME, MEMBER_NAME) in said


def test_an_unknown_error_is_told_by_its_kind_alone(bench, monkeypatch):
    def broken(*_args):
        raise ValueError(VALUE)

    monkeypatch.setattr(bao_entries, "_plan", broken)
    assert "ValueError" in bench.open(rc=3)
    assert bench.rig.bw_verbs()[-1] == "lock"


def test_a_store_that_does_not_answer_leaves_the_vault_alone(bench):
    bench.rig.fake.down = {"ci/data/local/BENCH_PERSONS_EU"}
    assert "not brought into step" in bench.open("--entries", "make", rc=3)
    assert bench.rig.bw_verbs() == FIRST


def test_a_vault_that_stays_open_after_the_entries_is_another_failure(bench, monkeypatch):
    write = bao_entries._write

    def spy(*args):
        write(*args)
        bench.plant(fail=["lock"])

    monkeypatch.setattr(bao_entries, "_write", spy)
    said = bench.open("--entries", "make", rc=4)
    assert "could NOT be locked" in said
    assert "the entries are finished, but the vault could not be locked: run `bw lock`" in said


def test_an_interrupt_leaves_whole_entries_and_names_the_rest(bench):
    bench.plant(stop=True)
    said = bench.open("--entries", "make", rc=3)
    assert bench.writes() == ["create"]
    root = bench.entry(ROOT)
    assert root["login"]["password"] == VALUE + "-BENCH_ROOT_PASSWORD_EU"
    assert root["login"]["totp"] == _seed("BENCH_ROOT_TOTP_SEED_EU")
    assert "not done or not checked: %s; %s" % (ROOT_NAME, OWNER_NAME) in said
    assert bench.rig.bw_verbs()[-1] == "lock"
    bench.plant(stop=False)
    said = bench.make()
    assert bench.writes() == ["create"] * 4
    assert "1 of 5 logins are in step" in said


def test_the_calls_stay_few(bench):
    bench.make()
    second = ["status", "unlock", "sync", "list"]
    # The first new entry is read at once, the others in one list at the end.
    new = ["create", "get", *["create"] * 4]
    # The trash is listed only when an entry is missing.
    assert bench.rig.bw_verbs() == [*FIRST, *second, "list", *new, "list", "lock"]
    bench.rotate()
    bench.open()
    assert bench.rig.bw_verbs() == [*FIRST, *second, "edit", "get", "lock"]


def test_a_door_opened_for_real_brings_the_logins_into_step():
    assert bao_door.default_seams().sync is bao_entries.sync

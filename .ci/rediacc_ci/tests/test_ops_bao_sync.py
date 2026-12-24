"""`rediacc_ci.ops.bao_sync` and the second write behind `bws_env store-from-env` and `put` (`bao_env.second_store`): both stores hold the same value, and when OpenBao does not take one, Bitwarden keeps it and the run says how to repair it. OpenBao is a dictionary here; `test_core_bao_env.py` drives the real client."""

from __future__ import annotations

import json
import os
import re
import subprocess

import pytest

from rediacc_ci import paths
from rediacc_ci.core import bao_env, bws_env
from rediacc_ci.ops import bao_sync, bench_store
from rediacc_ci.ops.login_bench import LoginError
from rediacc_ci.testrun import onprem_license_account
from rediacc_ci.tests import test_core_bws_env_store as store_test

SECRET = "SENTINEL-SYNC-VALUE"
TABLE = {
    "A_SAME": "ci/main/A_SAME",
    "B_DIFFERS": "ci/main/B_DIFFERS",
    "C_MISSING": "ci/local/C_MISSING",
    "D_ONLY_BAO": "admin/D_ONLY_BAO",
    "E_RETIRED": "admin/bin/E_RETIRED",
}
HELD = {n: "%s-%s" % (SECRET, n) for n in ("A_SAME", "B_DIFFERS", "C_MISSING", "E_RETIRED")}


class FakeBao(bao_sync.Bao):
    def __init__(self, refuse: tuple[str, ...] = (), lose: tuple[str, ...] = ()) -> None:
        self.doc = {
            "secrets": dict(TABLE),
            "classes": {"openbao_only": ["D_ONLY_BAO"]},
        }
        self.kv = {
            TABLE["A_SAME"]: HELD["A_SAME"],
            TABLE["B_DIFFERS"]: SECRET + "-old",
            TABLE["D_ONLY_BAO"]: SECRET + "-seed",
        }
        self.refuse, self.lose = refuse, lose
        self.writes: list[str] = []

    def read(self, path):
        return self.kv.get(path)

    def write(self, path, value):
        self.writes.append(path)
        if path in self.refuse:
            raise bao_env.RefusalError("writing %s failed: HTTP 403 (credential)" % path)
        if path not in self.lose:
            self.kv[path] = value


@pytest.fixture(autouse=True)
def _no_pause(monkeypatch):
    monkeypatch.setattr(bao_sync.time, "sleep", lambda _s: None)


def _main(bao, *argv, held=HELD):
    return bao_sync.main(argv, values=lambda: dict(held), store=lambda: bao)


def test_check_names_each_difference_writes_nothing_and_prints_no_value(capsys):
    bao = FakeBao()
    assert _main(bao, "check") == 1
    out = capsys.readouterr().out
    assert out.splitlines() == [
        "B_DIFFERS ci/main/B_DIFFERS different",
        "C_MISSING ci/local/C_MISSING missing in OpenBao",
        "bao_sync: different 1, held by OpenBao alone, as the map says 1, missing in OpenBao 1, same 1, retired, not compared 1",
    ]
    assert bao.writes == []
    assert SECRET not in out


def test_check_is_green_when_the_stores_agree(capsys):
    bao = FakeBao()
    bao.kv.update({TABLE[n]: v for n, v in HELD.items()})
    assert _main(bao, "check") == 0
    assert "held by OpenBao alone, as the map says 1" in capsys.readouterr().out


@pytest.mark.parametrize(
    ("in_bitwarden", "in_openbao", "listed", "verdict"),
    [
        (False, True, True, None),
        (True, True, True, "also in Bitwarden, where it must not be"),
        (True, False, True, "also in Bitwarden, where it must not be"),
        (False, False, True, "missing in OpenBao, and no other store holds it"),
        (False, True, False, "only in OpenBao, and the map does not say so"),
    ],
)
def test_check_holds_a_name_of_openbao_alone_to_the_map(
    in_bitwarden, in_openbao, listed, verdict, capsys
):
    bao = FakeBao()
    bao.kv.update({TABLE[n]: v for n, v in HELD.items()})
    if not in_openbao:
        del bao.kv[TABLE["D_ONLY_BAO"]]
    if not listed:
        bao.doc["classes"] = {"openbao_only": []}
    held = {**HELD, **({"D_ONLY_BAO": SECRET} if in_bitwarden else {})}
    assert _main(bao, "check", held=held) == (0 if verdict is None else 1)
    said = "D_ONLY_BAO admin/D_ONLY_BAO %s" % verdict
    assert (said in capsys.readouterr().out.splitlines()) is (verdict is not None)
    # Neither writing verb touches it, whatever Bitwarden holds.
    before = bao.kv.get(TABLE["D_ONLY_BAO"])
    _main(bao, "fill", "--write", held=held)
    assert _main(bao, "repair", "D_ONLY_BAO", held=held) == 1
    assert bao.kv.get(TABLE["D_ONLY_BAO"]) == before


def test_fill_copies_only_what_is_missing_and_only_with_write(capsys):
    bao = FakeBao()
    assert _main(bao, "fill") == 1
    assert bao.writes == []
    assert _main(bao, "fill", "--write") == 0
    assert bao.writes == [TABLE["C_MISSING"]]
    assert bao.kv[TABLE["B_DIFFERS"]] == SECRET + "-old"
    assert "C_MISSING ci/local/C_MISSING match" in capsys.readouterr().out


def test_repair_writes_bitwardens_value_over_a_different_one(capsys):
    bao = FakeBao()
    assert _main(bao, "repair", "B_DIFFERS") == 0
    assert bao.kv[TABLE["B_DIFFERS"]] == HELD["B_DIFFERS"]
    assert SECRET not in "".join(capsys.readouterr())
    before = list(bao.writes)
    assert _main(bao, "repair", "B_DIFFERS", "D_ONLY_BAO", "NOT_MAPPED") == 1
    assert "nothing was written" in capsys.readouterr().err
    assert bao.writes == before


def test_a_failed_name_is_tried_twice_and_the_third_in_a_row_stops_the_run(capsys):
    names = ["N%d" % i for i in range(5)]
    bao = FakeBao(refuse=tuple("ci/main/" + n for n in names), lose=())
    table = {n: "ci/main/" + n for n in names}
    failed = bao_sync.copy(names, table, dict.fromkeys(names, SECRET), bao, overwrite=False)
    assert failed == names[:3]
    assert len(bao.writes) == 6
    assert "stopped at the third failure" in capsys.readouterr().err


class LateBao(FakeBao):
    """The first read after a write still answers the old state, as a read from a lagging copy does."""

    def __init__(self, foreign: str = "") -> None:
        super().__init__()
        self.foreign, self.late = foreign, False

    def write(self, path, value):
        super().write(path, value)
        self.late = True
        if self.foreign:
            self.kv[path] = self.foreign

    def read(self, path):
        if self.late:
            self.late = False
            return None
        return super().read(path)


def test_fill_knows_its_own_write_again_and_never_writes_over_another(capsys):
    bao = LateBao()
    assert _main(bao, "fill", "--write") == 0
    assert "C_MISSING ci/local/C_MISSING match" in capsys.readouterr().out
    bao = LateBao(foreign=SECRET + "-other")
    assert _main(bao, "fill", "--write") == 1
    assert "MISMATCH after the write" in capsys.readouterr().out
    assert bao.writes == [TABLE["C_MISSING"]]


class OvertakenBao(FakeBao):
    """Another writer stores `value` between the check and the first write, whose answer is a refusal."""

    def __init__(self, value: str) -> None:
        super().__init__()
        self.value = value

    def write(self, path, value):
        assert value == HELD["C_MISSING"]
        self.writes.append(path)
        self.kv[path] = self.value
        raise bao_env.RefusalError("writing %s failed: HTTP 503 (unavailable)" % path)


@pytest.mark.parametrize(
    ("value", "code", "said"),
    [
        (HELD["C_MISSING"], 0, "C_MISSING ci/local/C_MISSING match"),
        (SECRET + "-other", 1, "C_MISSING ci/local/C_MISSING holds a value now, left alone"),
    ],
)
def test_after_a_refused_write_a_value_found_there_is_not_called_ours(capsys, value, code, said):
    bao = OvertakenBao(value)
    assert _main(bao, "fill", "--write") == code
    assert said in capsys.readouterr().out
    assert bao.writes == [TABLE["C_MISSING"]]


def test_a_value_that_does_not_read_back_is_a_failure():
    bao = FakeBao(lose=(TABLE["C_MISSING"],))
    assert _main(bao, "fill", "--write") == 1


# ---- the second write of `bws_env` -------------------------------------------


@pytest.fixture
def second(monkeypatch):
    """`bao_env` over one dictionary; `refuse` lists the paths it does not take."""
    for name in ("BWS_SERVER_URL", "BWS_ENV_ROOT", "BAO_ADDR"):
        monkeypatch.delenv(name, raising=False)
    kv: dict[str, str] = {}
    refuse: list[str] = []

    def write(_doc, _token, path, value):
        if path in refuse:
            raise bao_env.RefusalError("writing %s failed: HTTP 503 (transient)" % path)
        kv[path] = value

    monkeypatch.setattr(
        bao_env, "load_map", lambda: {"secrets": dict(TABLE), "classes": {"openbao_only": []}}
    )
    monkeypatch.setattr(bao_env, "read_token", lambda kind: kind)
    monkeypatch.setattr(bao_env, "default_kind", lambda _doc, _path: "release")
    monkeypatch.setattr(bao_env, "write_value", write)
    monkeypatch.setattr(bao_env, "read_value", lambda _doc, _token, path: kv.get(path))
    return kv, refuse


def test_the_second_store_takes_the_value_and_reads_it_back(second, capsys):
    kv, _ = second
    assert bao_env.second_store({"A_SAME": SECRET, "BRAND_NEW": SECRET}) == []
    assert kv == {TABLE["A_SAME"]: SECRET}
    err = capsys.readouterr().err
    assert "A_SAME ci/main/A_SAME match" in err
    assert "BRAND_NEW is not in" in err
    assert SECRET not in err


def test_a_refusal_names_the_repair_and_does_not_stop_the_next_name(second, capsys):
    kv, refuse = second
    refuse.append(TABLE["A_SAME"])
    assert bao_env.second_store({"A_SAME": SECRET, "B_DIFFERS": SECRET}) == ["A_SAME"]
    assert kv == {TABLE["B_DIFFERS"]: SECRET}
    err = capsys.readouterr().err
    assert "The new value stays" in err
    assert "rediacc_ci.ops.bao_sync repair A_SAME" in err
    assert SECRET not in err


@pytest.mark.parametrize("name", ["BWS_SERVER_URL", "BWS_ENV_ROOT"])
def test_a_redirected_bitwarden_never_reaches_the_live_openbao(second, monkeypatch, capsys, name):
    """The skipped write is a failure with its repair; a name the map does not place is none here either."""
    kv, _ = second
    monkeypatch.setenv(name, "http://127.0.0.1:9")
    assert bao_env.second_store({"A_SAME": SECRET, "BRAND_NEW": SECRET}) == ["A_SAME"]
    assert kv == {}
    err = capsys.readouterr().err
    assert "set BAO_ADDR to the OpenBao that belongs to this Bitwarden" in err
    assert "rediacc_ci.ops.bao_sync repair A_SAME" in err
    assert SECRET not in err
    monkeypatch.setenv("BAO_ADDR", "http://127.0.0.1:9")
    assert bao_env.second_store({"A_SAME": SECRET}) == []
    assert kv == {TABLE["A_SAME"]: SECRET}


@pytest.mark.parametrize("argv", [("repair", "B_DIFFERS"), ("fill", "--write")])
def test_the_repair_does_not_copy_another_bitwarden_into_the_live_openbao(
    monkeypatch, capsys, argv
):
    monkeypatch.setenv("BWS_SERVER_URL", "http://127.0.0.1:9")
    monkeypatch.delenv("BAO_ADDR", raising=False)
    bao = FakeBao()
    assert _main(bao, *argv) == 1
    assert bao.writes == []
    assert "set BAO_ADDR to the OpenBao" in capsys.readouterr().err
    monkeypatch.setenv("BAO_ADDR", "http://127.0.0.1:9")
    _main(bao, *argv)
    assert bao.writes


def test_store_from_env_keeps_the_bitwarden_value_and_exits_3_when_openbao_refuses(tmp_path):
    """End to end over the fakes of `test_core_bws_env_store`: OpenBao is a closed port, so the write is refused."""
    root = store_test._fixture(tmp_path / "second")
    config = root / ".ci" / "config"
    config.mkdir(parents=True)
    (config / "bao-secret-map.json").write_text(
        json.dumps(
            {
                "secrets": {"DEMO_KEY_DEV": "ci/main/DEMO_KEY_DEV"},
                "classes": {"openbao_only": []},
                "scopes": {"ci/main/": {"read": ["local-release"], "write": ["local-release"]}},
                "local_tokens": {"release": {"policy": "local-release"}},
            }
        ),
        encoding="utf-8",
    )
    tokens = root / "xdg" / "rediacc"
    tokens.mkdir(parents=True, mode=0o700)
    token = tokens / "bao-release-token"
    token.write_text("fixture-token\n", encoding="utf-8")
    token.chmod(0o600)
    code, out, err = store_test._run(
        root,
        extra={
            "BAO_ENV_ROOT": str(root),
            "BAO_ACTION_DIR": str(store_test.REPO / ".github" / "actions" / "bao-secrets"),
            "BAO_ADDR": "http://127.0.0.1:1",
            "BAO_RETRY_DELAYS": "0",
        },
    )
    assert code == bws_env.SECOND_STORE_RC == 3, err
    assert out == "DEMO_KEY_DEV MATCH\n"
    assert "bao_sync repair DEMO_KEY_DEV" in err
    assert not store_test.carries_secret(err, store_test.VALUE)
    rows = {r["key"]: r["value"] for r in json.loads((root / "store.json").read_text())}
    assert rows["DEMO_KEY_DEV"] == store_test.VALUE


@pytest.mark.parametrize(
    ("rc", "behind"),
    [
        (0, False),
        (bws_env.SECOND_STORE_RC, True),
        (bws_env.UNREAD_RC, True),
        (bws_env.MISMATCH_RC, True),
    ],
)
def test_a_bench_code_that_only_bitwarden_took_is_not_lost(rc, behind):
    assert bench_store.write_code("eu", "code", {}, lambda _argv, _env: (rc, "")) is behind


# ---- a write that fails half-way ---------------------------------------------


class Vault:
    """Bitwarden behind `bws_env`, as rows; `refuse` names it does not take, `lands` whether a refused write lands all the same."""

    def __init__(self, monkeypatch, tmp_path) -> None:
        project = "c0ffee00-0000-4000-8000-0000000000aa"
        self.rows = {
            n: {"key": n, "id": "id-" + n, "value": "old", "projectId": project}
            for n in ("A_SAME", "B_DIFFERS", "C_MISSING")
        }
        self.refuse: list[str] = []
        self.lands = False
        self.unreadable = self.forgets = False
        self.map_rc = 0
        self.writes = 0
        script = tmp_path / "private" / "account" / bws_env.WRITER_SCRIPT_REL
        script.parent.mkdir(parents=True)
        script.write_text("", encoding="utf-8")
        monkeypatch.setattr(bws_env, "root", lambda _env=None: str(tmp_path))
        monkeypatch.setattr(bws_env, "with_token", lambda _env=None: {})
        monkeypatch.setattr(bws_env, "binary", lambda _env=None: "bws")
        monkeypatch.setattr(bws_env, "listing", self.listing)
        monkeypatch.setattr(bws_env, "write_secret", self.write)
        monkeypatch.setattr(bws_env, "refresh_map", lambda _bws, _env: self.map_rc)

    def listing(self, _bws, _env):
        if self.unreadable and self.writes:
            raise bws_env.RefusalError(["the store could not be read"])
        return [dict(r) for r in self.rows.values()]

    def write(self, _account, request, _env):
        self.writes += 1
        name = request["key"]
        if (name not in self.refuse or self.lands) and not self.forgets:
            self.rows[name]["value"] = request["value"]
        return "rc=1: the writer failed" if name in self.refuse else None


@pytest.fixture
def vault(monkeypatch, tmp_path, second):
    for name in ("A", "B", "C"):
        monkeypatch.setenv("NEW_" + name, "%s-%s" % (SECRET, name))
    value = tmp_path / "value"
    value.write_text(SECRET, encoding="utf-8")
    value.chmod(0o600)
    bank = Vault(monkeypatch, tmp_path)
    kv, refuse = second
    kv.update({TABLE[n]: "old" for n in bank.rows})
    return bank, kv, refuse, str(value)


SPECS = ("A_SAME > NEW_A", "B_DIFFERS > NEW_B", "C_MISSING > NEW_C")


def _said(capsys):
    err = capsys.readouterr().err
    assert SECRET not in err
    return err


def test_a_second_name_that_fails_leaves_the_first_in_both_stores(vault, capsys):
    bank, kv, _refuse, _value = vault
    bank.refuse = ["B_DIFFERS"]
    assert bws_env.main(["store-from-env", *SPECS]) == 1
    assert kv[TABLE["A_SAME"]] == bank.rows["A_SAME"]["value"] == SECRET + "-A"
    assert kv[TABLE["B_DIFFERS"]] == kv[TABLE["C_MISSING"]] == "old"
    err = _said(capsys)
    assert "both stores hold the new value of A_SAME" in err
    assert "Bitwarden was read back and does not hold the new value of B_DIFFERS" in err
    assert "C_MISSING untouched" in err
    bank.refuse = []
    assert bws_env.main(["store-from-env", *SPECS]) == 0
    assert {n: kv[TABLE[n]] for n in bank.rows} == {n: r["value"] for n, r in bank.rows.items()}


@pytest.mark.parametrize("verb", ["store-from-env", "put"])
@pytest.mark.parametrize("bao_takes", [True, False])
def test_a_write_whose_answer_was_lost_is_stored_when_it_reads_back(vault, capsys, verb, bao_takes):
    """Told "lost", a caller makes another value while this one is in use."""
    bank, kv, refuse, value = vault
    bank.refuse, bank.lands = ["B_DIFFERS"], True
    if not bao_takes:
        refuse.append(TABLE["B_DIFFERS"])
    argv = SPECS if verb == "store-from-env" else ("B_DIFFERS", "--from-file", value, "--update")
    assert bws_env.main([verb, *argv]) == (0 if bao_takes else bws_env.SECOND_STORE_RC)
    assert bank.rows["B_DIFFERS"]["value"].startswith(SECRET)
    assert (kv[TABLE["B_DIFFERS"]] == bank.rows["B_DIFFERS"]["value"]) is bao_takes
    if verb == "store-from-env":
        # The names after it are written as if nothing had happened.
        assert kv[TABLE["C_MISSING"]] == bank.rows["C_MISSING"]["value"] == SECRET + "-C"
    err = _said(capsys)
    assert "B_DIFFERS was written, though the answer was lost" in err
    assert ("bao_sync repair B_DIFFERS" in err) is not bao_takes


@pytest.mark.parametrize("lands", [True, False])
@pytest.mark.parametrize("verb", ["store-from-env", "put"])
def test_a_failed_write_nobody_can_read_back_is_unknown_not_lost(vault, capsys, verb, lands):
    bank, kv, _refuse, value = vault
    bank.refuse, bank.lands, bank.unreadable = ["A_SAME"], lands, True
    argv = SPECS if verb == "store-from-env" else ("A_SAME", "--from-file", value, "--update")
    assert bws_env.main([verb, *argv]) == bws_env.UNKNOWN_RC == 6
    assert set(kv.values()) == {"old"}
    err = _said(capsys)
    assert "Of A_SAME Bitwarden holds the earlier value or" in err
    assert "bao_sync repair A_SAME" in err
    # The advice is right whichever is true: the repair makes the two equal, and so does the same command.
    held = {n: r["value"] for n, r in bank.rows.items()}
    bao = FakeBao()
    bao.kv = kv
    assert _main(bao, "repair", "A_SAME", held=held) == 0
    assert kv[TABLE["A_SAME"]] == held["A_SAME"]


def test_a_failed_create_that_landed_is_stored(vault, monkeypatch, capsys):
    bank, kv, _refuse, _value = vault
    gone = bank.rows.pop("A_SAME")
    monkeypatch.setattr(bws_env, "map_path", lambda _env=None: os.devnull)
    monkeypatch.setattr(bws_env.json, "load", lambda _fh: {})
    monkeypatch.setattr(bws_env, "map_project_id", lambda _map, _name: gone["projectId"])

    def create(_account, request, _env):
        assert request["op"] == "create"
        bank.rows["A_SAME"] = {**gone, "value": request["value"]}
        return "rc=1: the writer failed"

    monkeypatch.setattr(bws_env, "write_secret", create)
    assert bws_env.main(["store-from-env", "--create", SPECS[0]]) == 0
    assert kv[TABLE["A_SAME"]] == SECRET + "-A"
    assert "was written, though the answer was lost" in _said(capsys)


@pytest.mark.parametrize("verb", ["store-from-env", "put"])
@pytest.mark.parametrize("bao_takes", [True, False])
def test_a_read_back_that_fails_finds_openbao_written(vault, capsys, verb, bao_takes):
    bank, kv, refuse, value = vault
    bank.unreadable = True
    if not bao_takes:
        refuse.append(TABLE["A_SAME"])
    argv = [SPECS[0]] if verb == "store-from-env" else ["A_SAME", "--from-file", value, "--update"]
    rc = bws_env.main([verb, *argv])
    assert rc == (bws_env.UNREAD_RC if bao_takes else bws_env.SECOND_STORE_RC)
    assert kv[TABLE["A_SAME"]] == (bank.rows["A_SAME"]["value"] if bao_takes else "old")
    err = _said(capsys)
    assert "after Bitwarden had accepted the write" in err
    assert ("both stores hold" in err) is bao_takes
    assert ("bao_sync repair A_SAME" in err) is not bao_takes


@pytest.mark.parametrize("verb", ["store-from-env", "put"])
def test_a_value_bitwarden_accepted_and_does_not_hold_is_not_repaired_backwards(
    vault, capsys, verb
):
    bank, kv, _refuse, value = vault
    bank.forgets = True
    argv = [SPECS[0]] if verb == "store-from-env" else ["A_SAME", "--from-file", value, "--update"]
    assert bws_env.main([verb, *argv]) == bws_env.MISMATCH_RC
    assert kv[TABLE["A_SAME"]].startswith(SECRET)
    err = _said(capsys)
    assert "Bitwarden does not hold the value just written for A_SAME; OpenBao does" in err
    assert "do not run `bao_sync repair` before that" in err


@pytest.mark.parametrize("bao_takes", [True, False])
def test_a_put_whose_map_cannot_be_refreshed_is_stored_all_the_same(vault, capsys, bao_takes):
    bank, kv, refuse, value = vault
    bank.map_rc = 1
    if not bao_takes:
        refuse.append(TABLE["A_SAME"])
    rc = bws_env.main(["put", "A_SAME", "--from-file", value, "--update"])
    assert rc == (bws_env.MAP_RC if bao_takes else bws_env.SECOND_STORE_RC)
    assert (kv[TABLE["A_SAME"]] == SECRET) is bao_takes
    err = _said(capsys)
    assert "bws-map-refresh.py. The value is stored" in err
    assert ("bao_sync repair A_SAME" in err) is not bao_takes


def test_a_put_that_fails_names_the_state_and_the_repair(vault, capsys):
    bank, kv, _refuse, value = vault
    bank.refuse = ["A_SAME"]
    assert bws_env.main(["put", "A_SAME", "--from-file", value, "--update"]) == 1
    assert kv[TABLE["A_SAME"]] == "old"
    err = _said(capsys)
    assert "no new value was stored. Bitwarden was read back and does not hold" in err
    assert "bao_sync repair" not in err


# ---- everybody who runs the writers ------------------------------------------

# Who runs `bws_env store-from-env` or `put` as a child. Each one must ask `stored_note` what the exit code means: 3 and 4 say that the value IS stored. A new caller is added here once it does.
WRITER_CALLERS = {
    ".ci/rediacc_ci/ops/bench_store.py",
    ".ci/rediacc_ci/ops/login_bench.py",
    ".ci/rediacc_ci/ops/root_login.py",
    ".ci/rediacc_ci/testrun/onprem_license_account.py",
    "scripts/dev/bws-put-clipboard.py",
}
# The verbs as one item of an argv list, and `bws_env.main([...])` in the same process.
WRITER_VERB = re.compile(r"""["'](?:store-from-env|put)["']""")
WRITER_MODULE = re.compile(
    r"""rediacc_ci\.core\.bws_env["']|\bbws_env\.(?:main|_put_verb|_store_verb)\("""
)


def _writers(files) -> set[str]:
    """The files that name a writing verb near the module that has it: within ten lines, comments and docstrings aside."""
    found = set()
    for rel, text in files:
        lines = text.splitlines()
        at = [i for i, line in enumerate(lines) if WRITER_MODULE.search(line)]
        if any(WRITER_VERB.search("\n".join(lines[max(0, i - 10) : i + 11])) for i in at):
            found.add(rel)
    return found


def _tracked():
    """Every tracked source of the console, and of private/account where it is checked out."""
    only = ("*.py", "*.ts", "*.mjs", "*.cjs", "*.js", "*.sh", "*.yml")
    root = paths.repo_root()
    for where in (root, root / "private" / "account"):
        if not (where / ".git").exists():
            continue
        listed = subprocess.run(
            ["git", "ls-files", "--", *only], cwd=where, capture_output=True, text=True, check=True
        ).stdout.split()
        for rel in listed:
            path = where / rel
            name = path.relative_to(root).as_posix()
            if "/tests/" in rel or "/__tests__/" in rel or name.endswith("core/bws_env.py"):
                continue
            if path.is_file():
                yield name, path.read_text(encoding="utf-8", errors="replace")


def test_every_caller_of_the_writers_is_listed_and_asks_what_the_exit_code_means():
    files = dict(_tracked())
    assert _writers(files.items()) == WRITER_CALLERS
    for rel in WRITER_CALLERS:
        assert "stored_note(" in files[rel], rel


def test_the_list_would_notice_a_new_caller():
    argv = '[sys.executable, "-m", "rediacc_ci.core.bws_env", "%s", spec]'
    for text in (
        argv % "store-from-env",
        argv % "put",
        "spawnSync('python3', ['-m', 'rediacc_ci.core.bws_env', 'put', name])",
        'bws_env.main(["store-from-env", spec])',
    ):
        assert _writers([("new.py", text)]) == {"new.py"}, text
    assert _writers([("other.py", argv % "exec")]) == set()


@pytest.mark.parametrize(
    ("rc", "stored"),
    [(0, True), (3, True), (4, True), (5, True), (1, False), (2, False), (6, False), (-9, False)],
)
def test_only_a_code_that_says_so_means_stored(rc, stored):
    note = bws_env.stored_note(rc)
    assert (note is not None) is stored
    assert (note == "") is (rc == 0)


@pytest.mark.parametrize(
    ("rc", "said"), [(1, "does not hold"), (bws_env.UNKNOWN_RC, "whether Bitwarden holds")]
)
def test_a_caller_says_unknown_for_unknown_and_lost_for_lost(rc, said):
    def capture(_argv, _env):
        return rc, ""

    with pytest.raises(LoginError, match=said):
        bench_store.write_code("eu", "code", {}, capture)
    with pytest.raises(LoginError, match=said):
        onprem_license_account.store("t", "s", {}, capture)


def test_after_an_unknown_write_the_advice_holds_whether_it_landed_or_not():
    def said(call) -> str:
        with pytest.raises(LoginError) as raised:
            call(lambda _argv, _env: (bws_env.UNKNOWN_RC, ""))
        return str(raised.value)

    store = said(lambda capture: bench_store.write_code("eu", "code", {}, capture))
    assert "Wait until Bitwarden answers" in store
    assert "Nothing else holds" not in store
    token = said(lambda capture: onprem_license_account.store("t", "s", {}, capture))
    assert "Wait until Bitwarden answers" in token
    assert "revokes" in token


@pytest.mark.parametrize("rc", [bws_env.SECOND_STORE_RC, bws_env.UNREAD_RC])
def test_a_token_that_only_bitwarden_took_must_not_be_made_again(rc):
    with pytest.raises(LoginError, match="do not run provision again"):
        onprem_license_account.store("t", "s", {}, lambda _argv, _env: (rc, ""))


@pytest.mark.parametrize("verb", ["store-from-env", "put"])
def test_bitwarden_never_takes_a_name_of_openbao_alone(verb, tmp_path):
    """Refused before `bws` or the writer runs, naming the command that stores it."""
    root = store_test._fixture(tmp_path / verb)
    config = root / ".ci" / "config"
    config.mkdir(parents=True)
    doc = {
        "secrets": {"DEMO_KEY_DEV": "admin/DEMO_KEY_DEV"},
        "classes": {"openbao_only": ["DEMO_KEY_DEV"]},
    }
    (config / "bao-secret-map.json").write_text(json.dumps(doc), encoding="utf-8")
    value = root / "value"
    value.write_text(store_test.VALUE, encoding="utf-8")
    value.chmod(0o600)
    argv = {
        "store-from-env": "store-from-env --create 'DEMO_KEY_DEV > DEMO_KEY'",
        "put": "put DEMO_KEY_DEV --from-file %s --update" % value,
    }[verb]
    code, out, err = store_test._run(root, argv=argv, extra={"BAO_ENV_ROOT": str(root)})
    assert code == 1
    assert out == ""
    assert "DEMO_KEY_DEV is held by OpenBao alone" in err
    assert "rediacc_ci.core.bao_env store-from-env" in err
    assert store_test._spawns(root) == []


@pytest.mark.parametrize("verb", ["store-from-env", "put"])
@pytest.mark.parametrize(
    "content",
    [
        None,
        "not json",
        json.dumps({"secrets": {}}),
        json.dumps({"secrets": {}, "classes": []}),
        json.dumps({"secrets": {}, "classes": {}}),
        json.dumps({"secrets": {}, "classes": {"openbao_only": "DEMO_KEY_DEV"}}),
        json.dumps({"secrets": {}, "classes": {"openbao_only": {"DEMO_KEY_DEV": ""}}}),
        json.dumps({"secrets": {}, "classes": {"openbao_only": [["DEMO_KEY_DEV"]]}}),
        json.dumps({"secrets": {}, "classes": {"openbao_only": ["DEMO_KEY_DEV "]}}),
    ],
)
def test_without_a_readable_map_bitwarden_takes_nothing(verb, content, tmp_path):
    """Nothing says then which names OpenBao holds alone, so a private key could go to Bitwarden."""
    root = store_test._fixture(tmp_path / "bare")
    if content is not None:
        (root / ".ci" / "config").mkdir(parents=True)
        (root / ".ci" / "config" / "bao-secret-map.json").write_text(content, encoding="utf-8")
    value = root / "value"
    value.write_text(store_test.VALUE, encoding="utf-8")
    value.chmod(0o600)
    argv = {
        "store-from-env": "store-from-env 'DEMO_KEY_DEV > DEMO_KEY'",
        "put": "put DEMO_KEY_DEV --from-file %s --update" % value,
    }[verb]
    code, out, err = store_test._run(root, argv=argv, extra={"BAO_ENV_ROOT": str(root)})
    assert code == 1
    assert out == ""
    assert "bao-secret-map.json" in err
    assert "nothing was written" in err
    assert store_test._spawns(root) == []


def test_the_writer_itself_refuses_a_name_of_openbao_alone(monkeypatch, tmp_path):
    monkeypatch.setattr(
        bao_env, "load_map", lambda: {"secrets": {}, "classes": {"openbao_only": ["SEED"]}}
    )
    said = bws_env.write_secret(str(tmp_path), {"op": "create", "key": "SEED", "value": SECRET}, {})
    assert "held by OpenBao alone" in str(said)

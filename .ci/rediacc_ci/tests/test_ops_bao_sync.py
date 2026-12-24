"""`rediacc_ci.ops.bao_sync` and the second write behind `bws_env store-from-env` and `put` (`bao_env.second_store`): both stores hold the same value, and when OpenBao does not take one, Bitwarden keeps it and the run says how to repair it. OpenBao is a dictionary here; `test_core_bao_env.py` drives the real client."""

from __future__ import annotations

import json

import pytest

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
        bao.doc["classes"] = {}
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

    monkeypatch.setattr(bao_env, "load_map", lambda: {"secrets": dict(TABLE)})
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


def test_a_redirected_bitwarden_never_reaches_the_live_openbao(second, monkeypatch):
    kv, _ = second
    monkeypatch.setenv("BWS_SERVER_URL", "http://127.0.0.1:9")
    assert bao_env.second_store({"A_SAME": SECRET}) == []
    assert kv == {}
    monkeypatch.setenv("BAO_ADDR", "http://127.0.0.1:9")
    assert bao_env.second_store({"A_SAME": SECRET}) == []
    assert kv == {TABLE["A_SAME"]: SECRET}


def test_store_from_env_keeps_the_bitwarden_value_and_exits_3_when_openbao_refuses(tmp_path):
    """End to end over the fakes of `test_core_bws_env_store`: OpenBao is a closed port, so the write is refused."""
    root = store_test._fixture(tmp_path / "second")
    config = root / ".ci" / "config"
    config.mkdir(parents=True)
    (config / "bao-secret-map.json").write_text(
        json.dumps(
            {
                "secrets": {"DEMO_KEY_DEV": "ci/main/DEMO_KEY_DEV"},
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


@pytest.mark.parametrize(("rc", "behind"), [(0, False), (bws_env.SECOND_STORE_RC, True)])
def test_a_bench_code_that_only_bitwarden_took_is_not_lost(rc, behind):
    assert bench_store.write_code("eu", "code", {}, lambda _argv, _env: (rc, "")) is behind


def test_a_bench_code_bitwarden_did_not_take_is_lost():
    with pytest.raises(LoginError, match="is lost"):
        bench_store.write_code("eu", "code", {}, lambda _argv, _env: (1, ""))


def test_a_token_that_only_bitwarden_took_must_not_be_made_again():
    with pytest.raises(LoginError, match="do not run provision again"):
        onprem_license_account.store(
            "t", "s", {}, lambda _argv, _env: (bws_env.SECOND_STORE_RC, "")
        )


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


def test_the_writer_itself_refuses_a_name_of_openbao_alone(monkeypatch, tmp_path):
    monkeypatch.setattr(
        bao_env, "load_map", lambda: {"secrets": {}, "classes": {"openbao_only": ["SEED"]}}
    )
    said = bws_env.write_secret(str(tmp_path), {"op": "create", "key": "SEED", "value": SECRET}, {})
    assert "held by OpenBao alone" in str(said)

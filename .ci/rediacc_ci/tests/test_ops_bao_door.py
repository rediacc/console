"""The two doors of the secret safe: `rediacc_ci.ops.bao_door` opens, closes and shows them, and `rediacc_ci.core.bao_env` reads through them.

Everything is fake. OpenBao is an in-memory stand-in behind `bao_client.request` that keeps the rules which matter here (a token role caps and shapes what it mints, a policy decides what a token reads, a revoked or expired token gets a 403), `bw` is a small program that records its calls, and every directory is a scratch one, so no real token, vault or server is touched.
"""

from __future__ import annotations

import contextlib
import json
import os
import signal
import stat
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

import pytest

from rediacc_ci.core import bao_env, bws_env
from rediacc_ci.ops import bao_door
from rediacc_ci.ops import repo_credential_escrow as escrow
from rediacc_ci.quality import bao_map

ACTION_DIR = Path(__file__).resolve().parents[3] / ".github" / "actions" / "bao-secrets"
ADDR = "http://127.0.0.1:9"
WHY = "deploy eu after the fix"
SESSION = "session-key-c04b=="
OPENER = "hvs." + "O" * 30
OLD_FILE = "hvs." + "R" * 30
VALUE = "SENTINEL-DOOR-VALUE-77aa"

SECRETS = {"BENCH_X": "ci/local/BENCH_X", "PROD_X": "ci/deploy/PROD_X", "ADM_X": "admin/ADM_X"}


def _map(enforced: bool = False) -> dict:
    holders = ["local-release", "agent-production"]
    return {
        "addr": ADDR,
        "secrets": SECRETS,
        "classes": {
            "openbao_only": sorted(SECRETS),
            "doors": {"enforced": enforced, "test_names": [], "test_profiles": ["bench"]},
        },
        "scopes": {
            "ci/local/": {"read": holders, "write": holders},
            "ci/deploy/": {"read": holders, "write": holders},
            "admin/": {"read": ["local-admin"], "write": ["local-admin"]},
        },
        "grants": [{"path": "ci/local/BENCH_X", "read": ["agent-test"]}],
        "token_roles": {k: bao_map.TOKEN_ROLES[k] for k in ("agent-test", "agent-production")},
        "local_tokens": {
            "release": {"file": "bao-release-token", "policy": "local-release"},
            "admin": {"file": "bao-admin-token", "policy": "local-admin"},
        },
    }


class FakeBao:
    def __init__(self, doc: dict) -> None:
        self.doc = doc
        self.live: dict[str, dict] = {
            OPENER: {"policies": ["door-opener"], "end": None},
            OLD_FILE: {"policies": ["default", "local-release"], "end": None},
        }
        self.store = dict.fromkeys(SECRETS.values(), VALUE)
        self.calls: list[tuple[str, str]] = []
        self.shape: dict[str, Any] = {}
        self.down: set[str] = set()
        self.minted = 0

    def request(self, method, url, *, token="", body=None, **_kw):
        bc = bao_env.client()
        base, path = url.split("/v1/", 1)
        assert base == ADDR
        self.calls.append((method, path))
        if path in self.down:
            raise bc.BaoError("%s: connection failed" % path, bc.TRANSIENT)
        who = self.live.get(token)
        if who is None or (who["end"] is not None and who["end"] <= time.time()):
            raise bc.BaoError("%s: HTTP 403 (permission denied)" % path, bc.CREDENTIAL)
        if path == "auth/token/lookup-self":
            return {"data": {"policies": who["policies"]}}
        if path == "auth/token/renew-self":
            return {}
        if path == "auth/token/revoke-self":
            del self.live[token]
            return {}
        if path.startswith("auth/token/create/"):
            return self._mint(path.rsplit("/", 1)[1], body)
        mount, _data, rest = path.split("/", 2)
        kv = "%s/%s" % (mount, rest)
        readers = bao_env.policies_reading(self.doc, kv)
        writers = {
            p for pre, s in self.doc["scopes"].items() if kv.startswith(pre) for p in s["write"]
        }
        if not set(who["policies"]) & (readers if method == "GET" else writers):
            raise bc.BaoError("%s: HTTP 403 (permission denied)" % kv, bc.CREDENTIAL)
        if method == "GET":
            return {"data": {"data": {"value": self.store[kv]}}}
        self.store[kv] = body["data"]["value"]
        return {"data": {"version": 2}}

    def _mint(self, name: str, body: dict) -> dict:
        role = self.doc["token_roles"][name]
        lease = min(int(body["ttl"].rstrip("s")), role["token_explicit_max_ttl"])
        self.minted += 1
        fresh = "hvs.WINDOW%024d" % self.minted
        auth = {
            "client_token": fresh,
            "accessor": "acc-%d" % self.minted,
            "lease_duration": lease,
            "renewable": role["renewable"],
            "policies": ["default", *role["allowed_policies"]],
            **self.shape,
        }
        self.live[fresh] = {"policies": auth["policies"], "end": time.time() + lease}
        return {"auth": auth}


FAKE_BW = r"""
import base64, json, os, pathlib, signal, sys, time
home = pathlib.Path(os.environ['FAKE_BW_DIR'])
db = json.loads((home / 'vault.json').read_text())
args = [a for a in sys.argv[1:] if not a.startswith('--')]
with open(home / 'calls.jsonl', 'a') as log:
    leaks = [k for k, v in os.environ.items() if 'SENTINEL' in v]
    log.write(json.dumps({'verb': args[0], 'argv': sys.argv[1:], 'session': os.environ.get('BW_SESSION', ''), 'leaks': leaks}) + '\n')
if args[0] in db['fail']:
    print('planted failure quoting ' + db['quote'], file=sys.stderr); sys.exit(1)
if db.get('hang') == args[0]: time.sleep(120)
opened = os.environ.get('BW_SESSION') == db['session']
if args[0] == 'status': print(json.dumps({'status': 'unlocked' if opened else 'locked'}))
elif args[0] == 'unlock': print(db['session'])
elif args[0] == 'lock': print('Your vault is locked.')
elif args[0] == 'sync' and opened: print('Syncing complete.')
elif args[0] == 'list' and opened:
    # As the real one: a search looks at the name, the user name, the hosts and the notes, not at the fields.
    trash = '--trash' in sys.argv
    def text(i):
        login = i.get('login') or {}
        return ' '.join(str(x) for x in (i['name'], i.get('notes'), login.get('username'), *(u['uri'] for u in login.get('uris') or []))).lower()
    print(json.dumps([i for i in db['items'] if bool(i.get('deletedDate')) == trash and args[2] in text(i)]))
elif args[0] in ('edit', 'create') and opened:
    # `after` is planted: what a write changes besides. `stop` interrupts the caller once the write stands.
    item = json.loads(base64.b64decode(sys.stdin.read()))
    if args[0] == 'create':
        item = {**item, 'id': 'made-%d' % len(db['items']), 'object': 'item', 'passwordHistory': None}
    else:
        old = next(i for i in db['items'] if i['id'] == args[2])
        history = old.get('passwordHistory') or []
        if old['login']['password'] != item['login']['password']:
            history = [{'lastUsedDate': 'now', 'password': old['login']['password']}, *history][:5]
            item['login']['passwordRevisionDate'] = 'now'
        item['passwordHistory'] = history
        db['items'].remove(old)
    item['revisionDate'] = 'now'
    db['items'].append({**item, **db.get('after', {})})
    (home / 'vault.json').write_text(json.dumps(db))
    if db.get('stop'): os.kill(os.getppid(), signal.SIGINT)
    print(json.dumps(item))
elif args[0] == 'get' and opened:
    found = [i for i in db['items'] if args[2] == i['id']] or [i for i in db['items'] if args[2].lower() in i['name'].lower()]
    if len(found) != 1: print('Not found.', file=sys.stderr); sys.exit(1)
    print(json.dumps(found[0]))
else: sys.exit(1)
"""


class Rig:
    def __init__(self, tmp: Path, fake: FakeBao, capfd) -> None:
        self.tmp = tmp
        self.fake = fake
        self.config = tmp / "xdg" / "rediacc"
        self.run = tmp / "run" / "rediacc"
        self.agent = False
        self.terminal = True
        self.sync: Any = None
        self.said = ""
        self._capfd = capfd

    def heard(self) -> str:
        """What was printed since the last call; everything is kept for the check at the end."""
        fresh = "".join(self._capfd.readouterr())
        self.said += fresh
        return fresh

    def vault(self, **change: Any) -> None:
        item = {"id": "i-1", "name": bao_door.ENTRY, "login": {"password": OPENER}}
        doc = {"session": SESSION, "fail": [], "items": [item], "quote": OPENER, **change}
        (self.tmp / "vault.json").write_text(json.dumps(doc))

    def bw_calls(self) -> list[dict]:
        path = self.tmp / "calls.jsonl"
        return [json.loads(x) for x in path.read_text().splitlines()] if path.exists() else []

    def bw_verbs(self) -> list[str]:
        return [c["verb"] for c in self.bw_calls()]

    def main(self, *argv: str, env: dict | None = None) -> int:
        """`main` told of an empty environment for the redirect check, so that the variables of the fakes do not refuse it."""
        seams = bao_door.Seams(
            env={**os.environ, **(env or {})},
            redirects=env or {},
            agent=lambda: self.agent,
            terminal=lambda: self.terminal,
            bw=(sys.executable, str(self.tmp / "bw.py")),
            sync=self.sync,
        )
        return bao_door.main(list(argv), seams)

    def path(self, door: str) -> Path:
        return self.run / ("bao-door-%s.json" % door)

    def window(self, door: str) -> dict:
        return json.loads(self.path(door).read_text())

    def expire(self, door: str) -> None:
        self.path(door).write_text(json.dumps({**self.window(door), "end": time.time() - 1}))

    def write_map(self, doc: dict) -> None:
        self.fake.doc = doc
        (self.tmp / "root" / ".ci" / "config" / "bao-secret-map.json").write_text(json.dumps(doc))

    def enforce(self) -> None:
        self.write_map(_map(True))


@contextlib.contextmanager
def rigged(tmp_path, monkeypatch, capfd):
    """The rig, for the tests here and in `test_ops_bao_entries`."""
    config = tmp_path / "root" / ".ci" / "config"
    config.mkdir(parents=True)
    (tmp_path / "xdg" / "rediacc").mkdir(parents=True, mode=0o700)
    (tmp_path / "run").mkdir(mode=0o700)
    (tmp_path / "bw.py").write_text(FAKE_BW)
    old = tmp_path / "xdg" / "rediacc" / "bao-release-token"
    old.write_text(OLD_FILE + "\n")
    old.chmod(0o600)
    profiles = {
        "bench": {"why": "f", "required": ["BENCH_X"], "optional": []},
        "deploy": {"why": "f", "required": ["PROD_X"], "optional": ["BENCH_X"]},
    }
    (config / "secret-supply.json").write_text(json.dumps({"consumers": profiles}))
    for name, value in {
        "XDG_CONFIG_HOME": tmp_path / "xdg",
        "XDG_RUNTIME_DIR": tmp_path / "run",
        "BAO_ENV_ROOT": tmp_path / "root",
        "BAO_ACTION_DIR": ACTION_DIR,
        "BAO_ADDR": ADDR,
        "BAO_RETRY_DELAYS": "0",
        "FAKE_BW_DIR": tmp_path,
    }.items():
        monkeypatch.setenv(name, str(value))
    monkeypatch.delenv("BW_SESSION", raising=False)
    fake = FakeBao(_map())
    monkeypatch.setattr(bao_env.client(), "request", fake.request)
    one = Rig(tmp_path, fake, capfd)
    one.write_map(_map())
    one.vault()
    yield one
    # No test may leave a token, a value or the vault's session in the output, the log or an argv.
    one.heard()
    log = one.config / "bao-door.log"
    argvs = json.dumps([c["argv"] for c in one.bw_calls()])
    text = one.said + argvs + (log.read_text() if log.is_file() else "")
    for hidden in ("hvs.", SESSION, VALUE):
        assert hidden not in text


@pytest.fixture
def rig(tmp_path, monkeypatch, capfd):
    with rigged(tmp_path, monkeypatch, capfd) as one:
        yield one


# ------------------------------------------------------------------ opening


@pytest.mark.parametrize(
    ("argv", "door", "seconds"),
    [
        (("open", "test"), "test", 43200),
        (("open", "test", "--minutes", "30"), "test", 1800),
        (("open", "production", "--why", WHY), "production", 3600),
    ],
)
def test_an_opening_keeps_a_private_window_logs_it_and_locks_the_vault(rig, argv, door, seconds):
    before = time.time()
    assert rig.main(*argv) == 0
    window = rig.window(door)
    assert window["accessor"] == "acc-1"
    assert before + seconds - 2 <= window["end"] <= time.time() + seconds
    assert stat.S_IMODE(rig.path(door).stat().st_mode) == 0o600
    assert stat.S_IMODE(rig.run.stat().st_mode) == 0o700
    log = rig.config / "bao-door.log"
    assert stat.S_IMODE(log.stat().st_mode) == 0o600
    (line,) = [json.loads(x) for x in log.read_text().splitlines()]
    assert set(line) == {"door", "why", "start", "end"}
    assert line["door"] == door
    assert rig.bw_verbs() == ["status", "unlock", "get", "lock"]


def test_the_session_key_reaches_the_environment_of_bw_alone(rig):
    assert rig.main("open", "test", env={"BW_SESSION": "an-older-session"}) == 0
    sessions = {c["verb"]: c["session"] for c in rig.bw_calls()}
    # An inherited session would skip the master password, so it is dropped.
    assert sessions == {"status": "", "unlock": "", "get": SESSION, "lock": SESSION}
    assert not any(SESSION in p.read_text() for p in rig.run.iterdir())


@pytest.mark.parametrize("argv", [("open", "production"), ("open", "production", "--why", "short")])
def test_the_production_door_wants_a_purpose(rig, argv):
    assert rig.main(*argv) == 2
    assert rig.bw_calls() == []


@pytest.mark.parametrize("minutes", ["0", "-5", "61"])
def test_a_time_outside_the_limit_of_the_door_is_refused(rig, minutes):
    assert rig.main("open", "production", "--why", WHY, "--minutes", minutes) == 2
    assert rig.bw_calls() == []


def test_an_agent_cannot_open_and_can_close_and_ask(rig):
    rig.agent = True
    assert rig.main("open", "test") == 1
    assert "a person" in rig.heard()
    assert rig.bw_calls() == []
    assert rig.fake.calls == []
    assert rig.main("status") == 0
    assert rig.main("close") == 0


def test_the_agent_check_is_the_one_of_the_escrow_tool(monkeypatch):
    monkeypatch.setenv("CLAUDECODE", "1")
    assert bao_door.default_seams().agent()


def test_without_a_terminal_nothing_opens(rig):
    rig.terminal = False
    assert rig.main("open", "test") == 1
    assert "terminal" in rig.heard()
    assert rig.bw_calls() == []


@pytest.mark.parametrize("name", ["BAO_ADDR", "BAO_ACTION_DIR", "XDG_CONFIG_HOME"])
def test_a_redirected_store_gets_no_opener_token(rig, name):
    assert rig.main("open", "test", env={k: v for k, v in os.environ.items() if k == name}) == 1
    assert name in rig.heard()
    assert rig.bw_calls() == []


def test_a_failure_after_the_unlock_still_locks_the_vault(rig):
    rig.vault(fail=["get"])
    assert rig.main("open", "test") == 1
    assert rig.bw_verbs()[-2:] == ["get", "lock"]
    assert rig.fake.calls == []
    assert "no door was opened" in rig.heard()


def test_a_vault_that_does_not_lock_again_opens_no_door(rig):
    rig.vault(fail=["lock"])
    assert rig.main("open", "test") == 1
    assert "bw lock" in rig.heard()
    assert rig.fake.minted == 0


@pytest.mark.parametrize(
    ("name", "login"),
    [
        ("Old %s copy", {"password": OPENER}),
        ("%s", {"password": "no token"}),
        ("%s", None),
    ],
    ids=["a name that only contains it", "no token in it", "no login"],
)
def test_an_entry_that_is_not_the_opener_is_refused(rig, name, login):
    rig.vault(items=[{"id": "i-1", "name": name.replace("%s", bao_door.ENTRY), "login": login}])
    assert rig.main("open", "test") == 1
    assert rig.fake.calls == []
    assert rig.bw_verbs()[-1] == "lock"


def test_an_opener_with_another_policy_is_refused(rig):
    rig.fake.live[OPENER]["policies"] = ["root"]
    assert rig.main("open", "test") == 1
    assert "door-opener" in rig.heard()
    assert rig.fake.minted == 0


@pytest.mark.parametrize(
    "shape",
    [
        {"lease_duration": 999999},
        {"lease_duration": 0},
        {"renewable": True},
        {"policies": ["default", "local-admin"]},
        {"accessor": ""},
    ],
    ids=["too long", "no end", "renewable", "another policy", "no accessor"],
)
def test_a_token_that_is_not_what_was_asked_for_is_revoked_and_not_kept(rig, shape):
    rig.fake.shape = shape
    assert rig.main("open", "test") == 1
    assert rig.fake.minted == 1
    assert ("POST", "auth/token/revoke-self") in rig.fake.calls
    assert not rig.path("test").exists()


def test_an_opening_that_cannot_be_logged_is_undone(rig):
    (rig.config / "bao-door.log").mkdir()
    assert rig.main("open", "test") == 1
    assert not rig.path("test").exists()
    assert set(rig.fake.live) == {OPENER, OLD_FILE}


def test_two_openings_at_once_leave_the_second_refused(rig):
    with bao_door.one_opening(bao_door.runtime_dir(os.environ)):
        assert rig.main("open", "test") == 1
    assert "another opening" in rig.heard()
    assert rig.bw_calls() == []
    assert rig.main("open", "test") == 0


def test_opening_again_replaces_the_window_and_revokes_the_old_token(rig):
    assert rig.main("open", "test") == 0
    first = rig.window("test")["token"]
    assert rig.main("open", "test") == 0
    assert rig.window("test")["token"] in rig.fake.live
    assert first not in rig.fake.live
    assert sorted(p.name for p in rig.run.iterdir()) == ["bao-door-test.json", "bao-door.lock"]


def test_a_wide_directory_is_refused_before_the_vault_is_asked(rig):
    rig.run.mkdir()
    rig.run.chmod(0o755)
    assert rig.main("open", "test") == 1
    assert "mode 0755" in rig.heard()
    assert rig.bw_calls() == []


def test_the_seam_is_called_with_the_vault_locked_and_only_when_asked_for(rig):
    seen = []

    def sync(_env, window, mode):
        seen.append((window["door"], mode, rig.bw_verbs()[-1]))

    rig.sync = sync
    assert rig.main("open", "test") == 0
    assert rig.main("open", "test", "--entries", "off") == 0
    assert rig.main("open", "production", "--why", WHY, "--entries", "show") == 0
    assert seen == [("production", "show", "lock")]
    assert rig.bw_verbs()[-1] == "lock"


def test_a_seam_that_fails_leaves_the_vault_locked_and_says_the_door_is_open(rig):
    def sync(_env, _window, _mode):
        raise escrow.EscrowError("planted")

    rig.sync = sync
    assert rig.main("open", "test", "--entries", "show") == 1
    assert rig.bw_verbs()[-1] == "lock"
    said = rig.heard()
    assert "test: open until" in said
    assert "no door was opened" not in said


def test_a_stop_signal_after_the_unlock_locks_the_vault(rig):
    def sync(_env, _window, _mode):
        os.kill(os.getpid(), signal.SIGTERM)
        time.sleep(5)

    rig.sync = sync
    before = signal.getsignal(signal.SIGTERM)
    assert rig.main("open", "test", "--entries", "show") == 1
    assert rig.bw_verbs()[-1] == "lock"
    assert signal.getsignal(signal.SIGTERM) == before


# ------------------------------------------------------------------ closing and asking


def test_close_revokes_at_once_and_needs_no_vault(rig):
    assert rig.main("open", "test") == 0
    assert rig.main("open", "production", "--why", WHY) == 0
    test, production = (rig.window(d)["token"] for d in ("test", "production"))
    asked = len(rig.bw_calls())
    assert rig.main("close", "production") == 0
    assert test in rig.fake.live
    assert production not in rig.fake.live
    assert rig.main("close") == 0
    assert test not in rig.fake.live
    assert len(rig.bw_calls()) == asked
    assert not list(rig.run.glob("bao-door-*"))


def test_a_close_without_an_answer_shuts_the_door_and_the_next_one_revokes(rig):
    assert rig.main("open", "test") == 0
    token = rig.window("test")["token"]
    rig.fake.down = {"auth/token/revoke-self"}
    assert rig.main("close") == 1
    assert "close" in rig.heard()
    assert bao_env.read_token("release") == OLD_FILE
    assert rig.main("status") == 0
    assert "not revoked yet" in rig.heard()
    rig.fake.down = set()
    assert rig.main("close") == 0
    assert token not in rig.fake.live


def test_a_window_whose_token_is_already_dead_closes(rig):
    assert rig.main("open", "test") == 0
    del rig.fake.live[rig.window("test")["token"]]
    assert rig.main("close") == 0
    assert not rig.path("test").exists()


def test_status_says_open_closed_and_what_the_old_file_does(rig):
    assert rig.main("open", "production", "--why", WHY) == 0
    rig.heard()
    assert rig.main("status") == 0
    said = rig.heard()
    assert "production: open until" in said
    assert "test: closed" in said
    assert "bao-release-token is read" in said
    rig.enforce()
    assert rig.main("status") == 0
    assert "bao-release-token is not read" in rig.heard()


def test_a_token_on_argv_is_refused(rig):
    assert rig.main("open", "production", "--why", OPENER) == 2
    assert rig.bw_calls() == []


# ------------------------------------------------------------------ reading through a door


def test_production_goes_before_test_and_test_before_the_old_file(rig):
    assert bao_env.read_token("release") == OLD_FILE
    assert rig.main("open", "test") == 0
    assert bao_env.read_token("release") == rig.window("test")["token"]
    assert rig.main("open", "production", "--why", WHY) == 0
    assert bao_env.read_token("release") == rig.window("production")["token"]
    rig.expire("production")
    assert bao_env.read_token("release") == rig.window("test")["token"]
    rig.expire("test")
    assert bao_env.read_token("release") == OLD_FILE


def test_the_admin_token_and_the_file_reader_know_no_door(rig):
    assert rig.main("open", "test") == 0
    assert bao_env.file_token("release") == OLD_FILE
    with pytest.raises(bao_env.RefusalError, match="bao-admin-token is missing"):
        bao_env.read_token("admin")


def test_with_the_switch_on_a_closed_door_refuses_and_names_the_command(rig):
    rig.enforce()
    assert bao_env.main(["get", "BENCH_X"]) == 1
    said = rig.heard()
    assert "test door" in said
    assert "bao_door open test" in said
    assert bao_env.main(["get", "PROD_X"]) == 1
    said = rig.heard()
    assert "production door" in said
    assert "bao_door open production --why" in said
    assert rig.fake.calls == []


def test_with_the_switch_on_a_profile_is_refused_until_a_door_opens(rig):
    rig.enforce()
    with pytest.raises(bao_env.RefusalError, match="bao_door open test"):
        bao_env.hydrate(["bench"])
    assert rig.main("open", "test") == 0
    child, _done = bao_env.hydrate(["bench"])
    assert child["BENCH_X"] == VALUE


def test_with_the_switch_on_missing_optional_names_say_how_a_door_opens(rig):
    rig.enforce()
    table = {"p": {"optional": ["BENCH_X"]}}
    child, _ = bws_env.fill(
        ["p"], dict(os.environ), table, lambda _n: bao_env.OpenBaoSource(), sys.stderr
    )
    assert "BENCH_X" not in child
    said = rig.heard()
    assert "1 optional name(s) left unset: BENCH_X" in said
    assert "open test" in said


def test_a_switch_that_is_no_yes_or_no_counts_as_on(rig):
    doc = _map()
    doc["classes"]["doors"]["enforced"] = "false"
    rig.write_map(doc)
    with pytest.raises(bao_env.RefusalError, match="closed"):
        bao_env.read_token("release")


def test_an_expired_window_counts_as_closed(rig):
    rig.enforce()
    assert rig.main("open", "test") == 0
    rig.expire("test")
    with pytest.raises(bao_env.RefusalError, match="closed"):
        bao_env.read_token("release")


@pytest.mark.parametrize("wide", ["file", "directory"])
def test_a_window_others_can_read_is_refused(rig, wide):
    assert rig.main("open", "test") == 0
    (rig.path("test") if wide == "file" else rig.run).chmod(0o755)
    with pytest.raises(bao_env.RefusalError, match="mode 0755"):
        bao_env.read_token("release")


@pytest.mark.parametrize("text", ["{", "[]", '{"token": "x"}'])
def test_a_broken_window_is_refused_and_not_passed_over(rig, text):
    assert rig.main("open", "test") == 0
    rig.path("test").write_text(text)
    with pytest.raises(bao_env.RefusalError, match="bao_door close"):
        bao_env.read_token("release")
    assert rig.main("close") == 1
    assert not rig.path("test").exists()


def test_a_window_token_goes_only_to_the_server_that_made_it(rig, monkeypatch):
    assert rig.main("open", "test") == 0
    monkeypatch.setenv("BAO_ADDR", "http://127.0.0.1:10")
    assert bao_env.read_token("release") == OLD_FILE


def test_the_test_door_says_when_a_name_needs_the_production_door(rig):
    assert rig.main("open", "test") == 0
    assert bao_env.main(["get", "BENCH_X"]) == 0
    rig.heard()
    assert bao_env.main(["get", "PROD_X"]) == 1
    said = rig.heard()
    assert "needs the production door" in said
    assert "403" not in said


def test_a_profile_beyond_the_test_door_is_refused_before_any_read(rig):
    assert rig.main("open", "test") == 0
    rig.fake.calls.clear()
    with pytest.raises(bws_env.RefusalError, match="PROD_X needs the production door"):
        bao_env.hydrate(["deploy"])
    assert rig.fake.calls == []


def test_the_test_door_writes_nothing_and_the_production_door_does(rig, monkeypatch):
    monkeypatch.setenv("NEW", "fresh-value")
    assert rig.main("open", "test") == 0
    rig.heard()
    assert bao_env.main(["store-from-env", "BENCH_X > NEW"]) == 1
    assert "needs the production door" in rig.heard()
    assert rig.fake.store["ci/local/BENCH_X"] == VALUE
    assert rig.main("open", "production", "--why", WHY) == 0
    assert bao_env.main(["store-from-env", "BENCH_X > NEW"]) == 0
    assert rig.fake.store["ci/local/BENCH_X"] == "fresh-value"


def test_a_refused_read_the_test_door_should_do_points_at_the_window(rig):
    assert rig.main("open", "test") == 0
    del rig.fake.live[rig.window("test")["token"]]
    rig.heard()
    assert bao_env.main(["get", "BENCH_X"]) == 1
    said = rig.heard()
    assert "needs the production door" not in said
    assert "bao_door open test" in said


def test_a_lookup_of_everything_through_the_test_door_is_what_that_door_reads(rig):
    assert rig.main("open", "test") == 0
    _specs, held = bao_env.lookup(None, os.environ)
    assert held == {"BENCH_X": VALUE}
    with pytest.raises(bao_env.RefusalError, match="needs the production door"):
        bao_env.lookup(["PROD_X"], os.environ)


def test_the_tool_starts_as_a_program():
    done = subprocess.run(
        [sys.executable, "-m", "rediacc_ci.ops.bao_door", "status"],
        env={**os.environ, "PYTHONPATH": str(ACTION_DIR.parents[2] / ".ci")},
        capture_output=True,
        text=True,
        check=False,
    )
    assert done.returncode == 0, done.stderr
    assert "test: closed" in done.stdout

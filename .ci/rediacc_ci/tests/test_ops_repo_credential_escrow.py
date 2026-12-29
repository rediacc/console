"""rediacc_ci.ops.repo_credential_escrow on fixtures only: who may run it, what a run may change in the Bitwarden entry, how the vault is left, and that a planted key reaches nothing but the stdin of `bw edit`. `bw` is a fake program that keeps the answers and rules of the real one (cli-v2026.8.0) which matter here."""

from __future__ import annotations

import base64
import copy
import dataclasses
import json
import os
import pty
import re
import select
import signal
import subprocess
import sys
import time
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Any

import pytest

from rediacc_ci import paths
from rediacc_ci.ops import repo_credential_escrow as escrow

if TYPE_CHECKING:
    import pathlib

# The quote and the backslash give the value a second, JSON-escaped form that has to be hidden too.
PLANT = 'planted-"credential\\-7f3a'
OTHER = "other-credential-91bc"
PASSWORD = "master-password-5d1e"
SESSION = "session-key-c04b=="
G1 = "11111111-1111-4111-8111-111111111111"
G2 = "22222222-2222-4222-8222-222222222222"
ITEM = "aaaaaaaa-0000-4000-8000-000000000001"
SECOND = "aaaaaaaa-0000-4000-8000-000000000002"
TSX = paths.repo_root() / "node_modules" / ".bin" / "tsx"

# The vault is `vault.json` in FAKE_BW_DIR; `calls.jsonl` there records argv, the BW_* names, and the session. `fail` maps a verb to the stderr of its failure, `hook` a verb to items patched after its Nth call.
FAKE_BW = r"""
import base64, copy, getpass, json, os, pathlib, sys
home = pathlib.Path(os.environ['FAKE_BW_DIR'])
db = json.loads((home / 'vault.json').read_text())
args = [a for a in sys.argv[1:] if not a.startswith('--') or a == '--search']
silent = '--nointeraction' in sys.argv
verb = args[0]
session = os.environ.get('BW_SESSION', '')
with open(home / 'calls.jsonl', 'a') as log:
    log.write(json.dumps({'argv': sys.argv[1:], 'session': session, 'env': dict(os.environ)}) + '\n')
count = db.setdefault('counts', {})
count[verb] = count.get(verb, 0) + 1
def save(): (home / 'vault.json').write_text(json.dumps(db))
def fail(text): save(); print(text, file=sys.stderr); sys.exit(1)
def out(value): save(); print(value); sys.exit(0)
opened = bool(db['session']) and session == db['session']
if verb in db.get('fail', {}): fail(db['fail'][verb])
if verb == 'status':
    state = 'unauthenticated' if not db['login'] else 'unlocked' if opened else 'locked'
    out(json.dumps({'userEmail': 'someone@example.com', 'status': state}))
if verb == 'unlock':
    save()
    typed = getpass.getpass('? Master password: ') if os.isatty(0) else db['typed'].pop(0)
    if typed != db['password']: fail('Invalid master password.')
    db['session'] = db['next_session']
    out(db['session'])
if verb == 'lock':
    db['session'] = ''
    out('Your vault is locked.')
if verb == 'sync':
    patch = db.get('hook', {}).get(str(count['sync']))
    if patch:
        for item in db['items']:
            if item['id'] == patch['id']: item.update(patch)
    out('Syncing complete.')
if not opened: fail('Vault is locked.' if silent else 'would prompt')
if verb == 'list':
    word = args[args.index('--search') + 1].lower()
    out(json.dumps([i for i in db['items'] if word in i['name'].lower()]))
found = [i for i in db['items'] if i['id'] == args[2]]
if not found: fail('Not found.')
if verb == 'get': out(json.dumps(found[0]))
assert verb == 'edit'
new = json.loads(base64.b64decode(sys.stdin.read()))
if new['revisionDate'] != found[0]['revisionDate'] or db.get('stale_server'):
    fail('The item cannot be saved because it is out of date. To edit this item, first sync your vault.')
def seen(fields): return [f for f in fields or [] if f['type'] == 1 and f.get('name') and f.get('value')]
history = list(found[0].get('passwordHistory') or [])
for old in seen(found[0].get('fields')):
    match = next((f for f in seen(new.get('fields')) if f['name'] == old['name']), None)
    if not match or match['value'] != old['value']:
        history.insert(0, {'lastUsedDate': 'now', 'password': old['name'] + ': ' + old['value']})
new['passwordHistory'] = history[:5] or None
new['revisionDate'] = found[0]['revisionDate'] + '+'
if db.get('lose'): new['fields'] = [f for f in new['fields'] if db['lose'] not in (f['name'] or '')]
if db.get('spoil'): new['notes'] = 'spoiled'
db['items'][db['items'].index(found[0])] = new
out(json.dumps(new))
"""


def entry(guid: str = G1, credential: str = PLANT) -> dict[str, str]:
    return {"repositoryGuid": guid, "credential": credential}


def own_item(**more: Any) -> dict[str, Any]:
    """An entry as a person keeps one, with a key no client knows today."""
    return {
        "object": "item",
        "id": ITEM,
        "type": 1,
        "name": "hpanel/hostinger",
        "notes": "line one\nz\u00fcrich \U0001f511 \u2028",
        "favorite": True,
        "reprompt": 0,
        "someFutureKey": {"deep": [1, 2.5, None, "x"]},
        "login": {
            "username": "someone",
            "password": "own-password",
            "totp": "JBSWY3DPEHPK3PXP",
            "uris": [{"match": None, "uri": "https://hpanel.example.com"}],
            "fido2Credentials": [{"credentialId": "abc"}],
        },
        "fields": [
            {"name": "pin", "value": "0042", "type": 1, "linkedId": None},
            {"name": "plan", "value": "vps", "type": 0, "linkedId": None, "future": 7},
            {"name": None, "value": "nameless", "type": 1},
        ],
        "passwordHistory": [{"lastUsedDate": "d%d" % n, "password": "old%d" % n} for n in range(5)],
        "revisionDate": "2026-12-01T00:00:00.000Z",
        **more,
    }


def key_field(tag: str, day: str = "2026-01-01", value: dict[str, str] | None = None) -> dict:
    kept = value or entry()
    text = "guid=%s key=%s" % (kept["repositoryGuid"], kept["credential"])
    name = "rediacc key %s (since %s)" % (tag, day)
    return {"name": name, "value": text, "type": 1, "linkedId": None}


class World:
    """A config side in memory, the fake `bw`, and a person's answers."""

    def __init__(self, root: pathlib.Path, config, items=None, bare=(), answers=("y",), **db):
        self.root = root
        self.side = escrow.ConfigSide(config, list(bare))
        self.names = sorted(config)
        self.answers = list(answers)
        self.asked: list[str] = []
        self.agent = False
        self.terminal = True
        self.read = 0
        self.home = root / "vault"
        self.home.mkdir()
        self.config_home = root / "config"
        self.state = escrow.state_path({"XDG_CONFIG_HOME": str(self.config_home)})
        (self.home / "bw.py").write_text(FAKE_BW)
        self.env = {
            "PATH": os.environ["PATH"],
            "FAKE_BW_DIR": str(self.home),
            "XDG_CONFIG_HOME": str(self.config_home),
        }
        doc = {
            "login": True,
            "session": "",
            "next_session": SESSION,
            "password": PASSWORD,
            "typed": [PASSWORD],
            "items": [own_item()] if items is None else items,
        }
        self.put({**doc, **db})

    def put(self, db: dict[str, Any]) -> None:
        (self.home / "vault.json").write_text(json.dumps(db))

    @property
    def db(self) -> dict[str, Any]:
        return json.loads((self.home / "vault.json").read_text())

    @property
    def item(self) -> dict[str, Any]:
        return next(i for i in self.db["items"] if i["id"] == ITEM)

    @property
    def calls(self) -> list[dict[str, Any]]:
        path = self.home / "calls.jsonl"
        return [json.loads(line) for line in path.read_text().splitlines()] if path.exists() else []

    @property
    def verbs(self) -> list[str]:
        return [next(a for a in c["argv"] if not a.startswith("-")) for c in self.calls]

    def added(self) -> list[dict[str, Any]]:
        return [f for f in self.item["fields"] if (f["name"] or "").startswith(escrow.PREFIX)]

    def _config(self):
        self.read += 1
        return self.side

    def _ask(self, question: str) -> str:
        self.asked.append(question)
        answer = self.answers.pop(0)
        if answer == "^C":
            raise KeyboardInterrupt
        return answer

    def seams(self) -> escrow.Seams:
        return escrow.Seams(
            env=self.env,
            agent=lambda: self.agent,
            terminal=lambda: self.terminal,
            read_config=self._config,
            read_names=lambda: self.names,
            ask=self._ask,
            now=lambda: datetime(2026, 12, 24, 11, 30, tzinfo=UTC),
            state=self.state,
            bw=(sys.executable, str(self.home / "bw.py")),
        )

    def run(self, *argv: str) -> int:
        return escrow.main(list(argv), self.seams())


@pytest.fixture(autouse=True)
def _no_terminal():
    """The fake takes the password from its own file unless its stdin is a terminal."""
    with open(os.devnull) as empty:
        saved = os.dup(0)
        os.dup2(empty.fileno(), 0)
        yield
        os.dup2(saved, 0)
        os.close(saved)


def leaks(world: World, screen: str) -> list[str]:
    """Where a key, the session or the master password got to, the fake's own vault aside."""
    values = {v["credential"] for v in world.side.entries.values()} | {SESSION, PASSWORD}
    forms = {form for v in values for form in (v, json.dumps(v)[1:-1])}
    forms |= {base64.b64encode(v.encode()).decode()[:-4] for v in values}
    places = {"screen": screen}
    for number, call in enumerate(world.calls):
        places["argv %d" % number] = "\0".join(call["argv"])
        env = {k: v for k, v in call["env"].items() if (k, v) != ("BW_SESSION", SESSION)}
        places["env %d" % number] = "\0".join(env.values())
        # The item in transit is base64, whose alignment differs, so any long argument is one.
        if any(len(argument) > 200 for argument in call["argv"]):
            places["argv %d" % number] = PLANT
    for path in world.root.rglob("*"):
        if path.is_file() and path.parent != world.home:
            places[str(path)] = path.read_text(errors="replace")
    return sorted(k for k, text in places.items() if any(form in text for form in forms))


def shown(capsys, world: World | None = None) -> str:
    out = capsys.readouterr()
    text = out.out + out.err
    for value in (PLANT, json.dumps(PLANT)[1:-1], OTHER, SESSION, PASSWORD):
        assert value not in text
    if world:
        assert leaks(world, text) == []
    return text


# Who may run it.


@pytest.mark.parametrize("argv", [(), ("--check",)])
def test_an_agent_is_refused_before_anything_is_read(argv, tmp_path, capsys):
    world = World(tmp_path, {"mail:latest": entry()})
    world.agent = True
    assert world.run(*argv) == 1
    assert (world.read, world.calls) == (0, [])
    assert escrow.AGENT_REFUSAL in shown(capsys, world)


@pytest.mark.parametrize("argv", [(), ("--check",)])
def test_a_stdin_that_is_no_terminal_is_refused_before_anything_is_read(argv, tmp_path, capsys):
    world = World(tmp_path, {"mail:latest": entry()})
    world.terminal = False
    assert world.run(*argv) == 1
    assert (world.read, world.calls) == (0, [])
    assert "not a terminal" in shown(capsys, world)


def _proc(tmp_path, chain):
    """A fake /proc: `chain` is (pid, parent, environ) rows."""
    for pid, parent, env in chain:
        base = tmp_path / str(pid)
        base.mkdir()
        (base / "environ").write_bytes(b"".join(b"%s\0" % item.encode() for item in env))
        # A command name may hold spaces and parentheses.
        (base / "stat").write_text("%d (a ) b) S %d 0 0\n" % (pid, parent))
    return str(tmp_path)


@pytest.mark.parametrize("name", [*escrow.AGENT_MARKERS, escrow.AGENT_TRACE])
def test_every_agent_marker_counts_in_the_environment(name, tmp_path):
    assert escrow.is_agent({name: "1"}, str(tmp_path), 50)


def test_a_marker_only_an_ancestor_carries_counts(tmp_path):
    root = _proc(tmp_path, [(50, 40, ["A=1"]), (40, 30, []), (30, 1, ["CLAUDECODE=1"])])
    assert escrow.is_agent({}, root, 50)


def test_a_person_s_shell_is_not_an_agent(tmp_path):
    root = _proc(tmp_path, [(50, 40, ["A=1"]), (40, 1, ["CLAUDECODE=0"])])
    assert not escrow.is_agent({"PATH": "/bin"}, root, 50)


def test_an_ancestor_with_a_closed_environment_does_not_end_the_walk(tmp_path, monkeypatch):
    monkeypatch.setattr(escrow, "_owner", lambda _process: 0)
    root = _proc(tmp_path, [(50, 40, []), (40, 30, []), (30, 1, ["CLAUDECODE=1"])])
    (tmp_path / "40" / "environ").unlink()
    assert escrow.is_agent({}, root, 50)


@pytest.mark.parametrize("owner", [1234, None])
def test_a_closed_environment_of_another_user_is_refused(tmp_path, monkeypatch, owner):
    monkeypatch.setattr(escrow, "_owner", lambda _process: owner)
    root = _proc(tmp_path, [(50, 40, []), (40, 1, [])])
    (tmp_path / "40" / "environ").unlink()
    assert escrow.is_agent({}, root, 50)


def test_a_person_below_a_root_process_is_still_a_person(tmp_path, monkeypatch):
    monkeypatch.setattr(escrow, "_owner", lambda _process: 0)
    root = _proc(tmp_path, [(50, 40, []), (40, 1, [])])
    (tmp_path / "40" / "environ").unlink()
    assert not escrow.is_agent({}, root, 50)


def _desktop(tmp_path, monkeypatch, unit, comm="systemd", argv=("systemd", "--user"), parent=1):
    """A shell in a terminal server that the user's own `systemd --user` started; nobody may read that one's environment."""
    monkeypatch.setattr(escrow, "_owner", lambda _process: 1000)
    chain = [(50, 40, ["A=1"]), (40, 30, ["B=1"]), (30, parent, [])]
    root = _proc(tmp_path, chain if parent == 1 else [*chain, (parent, 1, [])])
    (tmp_path / "30" / "environ").unlink()
    (tmp_path / "30" / "comm").write_text(comm + "\n")
    (tmp_path / "30" / "cmdline").write_bytes(b"".join(b"%s\0" % a.encode() for a in argv))
    if unit:
        (tmp_path / "40" / "cgroup").write_text("0::/user.slice/app.slice/%s\n" % unit)
    # What systemd keeps for the units made at run time: one service of `systemd-run`, and the scope of every window.
    (tmp_path / "transient").mkdir()
    for made in ("innocent-name.service", "vte-spawn-1.scope", "tmux-spawn-2.scope"):
        (tmp_path / "transient" / made).touch()
    return root, 50, tmp_path / "transient"


@pytest.mark.parametrize("unit", ["tmux.service", "vte-spawn-1.scope", "tmux-spawn-2.scope"])
def test_a_terminal_window_of_a_desktop_is_a_person(tmp_path, monkeypatch, unit):
    """The first real run was refused here: `systemd --user` stands above every window, and its environment is closed."""
    assert not escrow.is_agent({}, *_desktop(tmp_path, monkeypatch, unit))


def test_an_agent_in_a_terminal_window_is_still_an_agent(tmp_path, monkeypatch):
    window = _desktop(tmp_path, monkeypatch, "tmux.service")
    (tmp_path / "50" / "environ").write_bytes(b"CLAUDECODE=1\0")
    assert escrow.is_agent({}, *window)


@pytest.mark.parametrize(
    "odd",
    [
        {"unit": "innocent-name.service"},
        {"unit": None},
        {"unit": "tmux.service", "comm": "daemon"},
        {"unit": "tmux.service", "argv": ("systemd", "--system")},
        {"unit": "tmux.service", "parent": 20},
    ],
)
def test_what_only_looks_like_a_terminal_window_is_refused(tmp_path, monkeypatch, odd):
    """A `systemd-run` command carries nothing of the session that started it, whatever name it gave itself, and another closed process is unknown."""
    assert escrow.is_agent({}, *_desktop(tmp_path, monkeypatch, **odd))


def test_the_folder_of_units_is_the_user_s_own_unless_one_is_given(tmp_path, monkeypatch):
    root, pid, units = _desktop(tmp_path, monkeypatch, "innocent-name.service")
    monkeypatch.setattr(escrow.os, "getuid", lambda: 4321)
    assert str(escrow._units_folder()) == "/run/user/4321/systemd/transient"
    monkeypatch.setattr(escrow, "_units_folder", lambda: units)
    assert escrow.is_agent({}, root, pid)
    (tmp_path / "40" / "cgroup").write_text("0::/user.slice/app.slice/tmux.service\n")
    assert not escrow.is_agent({}, root, pid)


def test_a_folder_of_units_that_cannot_be_read_is_refused(tmp_path, monkeypatch):
    root, pid, _units = _desktop(tmp_path, monkeypatch, "tmux.service")
    assert escrow.is_agent({}, root, pid, tmp_path / "missing")


def test_an_ancestry_that_cannot_be_followed_is_refused(tmp_path):
    root = _proc(tmp_path, [(50, 40, []), (40, 1, [])])
    (tmp_path / "40" / "stat").unlink()
    assert escrow.is_agent({}, root, 50)


def test_the_markers_are_the_cli_s():
    source = (paths.repo_root() / "packages/cli/src/utils/agent-environment.ts").read_text()
    found = re.search(r"AGENT_ENV_VARS = \[([^\]]*)\]", source)
    assert found
    assert tuple(re.findall(r"'([A-Z_]+)'", found.group(1))) == escrow.AGENT_MARKERS
    assert "process.env.%s" % escrow.AGENT_TRACE in source


# A run that writes.


def test_a_first_run_adds_one_hidden_field_per_key_and_nothing_else(tmp_path, capsys):
    world = World(tmp_path, {"mail:latest": entry(), "git:latest": entry(G2, OTHER)})
    before = world.item
    assert world.run() == 0
    after = world.item
    assert after["fields"][:3] == before["fields"]
    assert after["fields"][3:] == [
        key_field("git:latest", "2026-12-24", entry(G2, OTHER)),
        key_field("mail:latest", "2026-12-24"),
    ]
    changed = ("fields", "revisionDate")
    rest = [{k: v for k, v in doc.items() if k not in changed} for doc in (before, after)]
    # As text, so the order of every key counts as well.
    assert json.dumps(rest[0]) == json.dumps(rest[1])
    text = shown(capsys, world)
    assert "keys in the config eu-bench for hostinger: 2" in text
    assert "new: 2 (git:latest, mail:latest)" in text
    assert "read back and equal" in text
    assert "own-password" not in text
    assert "0042" not in text
    assert G1 not in text
    assert world.asked == ["Write 2 new and 0 changed into this entry? [y/N] "]


def test_the_item_goes_to_edit_on_stdin_and_the_session_in_the_environment(tmp_path, capsys):
    world = World(tmp_path, {"mail:latest": entry()})
    world.env["BW_RESPONSE"] = "true"
    assert world.run() == 0
    assert world.verbs == [
        *("status", "unlock", "sync", "list", "list", "get", "sync", "get"),
        *("edit", "sync", "get", "lock"),
    ]
    by_verb = dict(zip(world.verbs, world.calls, strict=True))
    assert by_verb["edit"]["argv"] == ["--nointeraction", "edit", "item", ITEM]
    assert by_verb["unlock"]["argv"] == ["unlock", "--raw"]
    assert by_verb["edit"]["session"] == SESSION
    assert not any("BW_RESPONSE" in call["env"] for call in world.calls)
    shown(capsys, world)


def test_a_second_run_writes_nothing_and_does_not_ask(tmp_path, capsys):
    world = World(tmp_path, {"mail:latest": entry()}, typed=[PASSWORD] * 2)
    assert world.run() == 0
    assert world.run() == 0
    assert world.verbs.count("edit") == 1
    assert len(world.asked) == 1
    assert "holds every key of the config (1), all equal" in shown(capsys, world)


def test_a_changed_key_gets_a_new_field_and_the_old_one_stays(tmp_path, capsys):
    old = key_field("mail:latest", "2026-01-01", entry(G1, OTHER))
    world = World(tmp_path, {"mail:latest": entry(G2)}, [own_item(fields=[old])])
    history = world.item["passwordHistory"]
    assert world.run() == 0
    assert world.item["fields"] == [old, key_field("mail:latest", "2026-12-24", entry(G2))]
    # The rule of the real client: five entries, and a rewritten field would have pushed one out.
    assert world.item["passwordHistory"] == history
    text = shown(capsys, world)
    assert "changed: 1 (mail:latest)" in text
    assert "another app has the name now: 1 (mail:latest)" in text


def test_the_fake_pushes_a_password_out_when_a_field_is_rewritten(tmp_path):
    """The control of the test above."""
    world = World(tmp_path, {"mail:latest": entry()}, [own_item(fields=[key_field("a:b")])])
    vault = escrow.Vault({**world.env, "BW_SESSION": SESSION}, world.seams().bw)
    world.put({**world.db, "session": SESSION})
    vault.edit({**world.item, "fields": [key_field("a:b", value=entry(G1, OTHER))]})
    assert "old4" not in [row["password"] for row in world.item["passwordHistory"]]


@pytest.mark.parametrize(
    ("day", "name"),
    [("2026-12-24", "2026-12-24 no 2"), ("2027-05-01", "2027-05-01 no 2")],
    ids=["twice-on-a-day", "a-clock-that-went-back"],
)
def test_the_new_field_is_always_the_newest(tmp_path, day, name):
    fields = [key_field("mail:latest", day, entry(G1, OTHER))]
    world = World(tmp_path, {"mail:latest": entry()}, [own_item(fields=fields)])
    assert world.run() == 0
    assert world.item["fields"][1]["name"] == "rediacc key mail:latest (since %s)" % name
    assert escrow.parse_item(world.item).entries == {"mail:latest": entry()}


def test_a_key_the_config_no_longer_has_is_kept_and_named(tmp_path, capsys):
    fields = [key_field("old:latest"), key_field("mail:latest")]
    world = World(tmp_path, {"mail:latest": entry()}, [own_item(fields=fields)])
    assert world.run("--check") == 0
    assert world.item["fields"] == fields
    assert "no longer in the config, kept: 1 (old:latest)" in shown(capsys, world)


def test_a_field_with_the_prefix_that_cannot_be_read_is_left_alone(tmp_path, capsys):
    spoiled = {**key_field("mail:latest"), "value": "by hand"}
    named = {**key_field("mail:latest"), "name": "rediacc key note"}
    world = World(tmp_path, {"mail:latest": entry()}, [own_item(fields=[spoiled, named])])
    assert world.run() == 0
    assert world.item["fields"][:2] == [spoiled, named]
    assert len(world.item["fields"]) == 3
    assert "cannot be read, left alone: 2" in shown(capsys, world)


def test_an_entry_without_custom_fields_gets_them(tmp_path):
    item = own_item()
    del item["fields"]
    world = World(tmp_path, {"mail:latest": entry()}, [item])
    assert world.run() == 0
    assert world.item["fields"] == [key_field("mail:latest", "2026-12-24")]


@pytest.mark.parametrize("answer", ["", "n", "maybe"])
def test_without_a_yes_nothing_is_written(tmp_path, answer, capsys):
    world = World(tmp_path, {"mail:latest": entry()}, answers=[answer])
    assert world.run() == 1
    assert "edit" not in world.verbs
    assert "nothing was written" in shown(capsys, world)


def test_check_writes_nothing_and_asks_nothing(tmp_path, capsys):
    world = World(tmp_path, {"mail:latest": entry()})
    assert world.run("--check") == 1
    assert "edit" not in world.verbs
    assert world.asked == []
    assert "new: 1 (mail:latest)" in shown(capsys, world)


def test_an_app_without_a_key_is_named_and_counts_as_known(tmp_path, capsys):
    items = [own_item(fields=[key_field("mail:latest")])]
    twice = [PASSWORD, PASSWORD]
    world = World(tmp_path, {"mail:latest": entry()}, items, bare=["wiki:latest"], typed=twice)
    assert world.run("--check") == 0
    assert "without a key in the config: 1 (wiki:latest)" in shown(capsys, world)
    assert world.run() == 0
    world.names = ["mail:latest", "wiki:latest"]
    assert world.run("status", "--names") == 0
    world.names.append("git:latest")
    assert world.run("status", "--names") == 1
    assert "newer than that copy: 1 (git:latest)" in shown(capsys, world)


def test_a_config_without_a_key_never_opens_the_vault(tmp_path, capsys):
    world = World(tmp_path, {}, bare=["wiki:latest"])
    assert world.run() == 1
    assert world.calls == []
    assert "holds no key" in shown(capsys, world)


@pytest.mark.parametrize("credential", ["two\nlines", " space", "tab\there"])
def test_a_key_that_does_not_fit_one_line_is_refused(tmp_path, credential, capsys):
    world = World(tmp_path, {"mail:latest": entry(G1, credential)})
    assert world.run() == 1
    assert world.calls == []
    assert "not storable in one line: mail:latest" in capsys.readouterr().err


# What another device or the server does meanwhile.


def test_a_change_made_elsewhere_before_the_edit_is_not_overwritten(tmp_path, capsys):
    patch = {"id": ITEM, "notes": "from the phone", "revisionDate": "2026-12-24T11:29:00.000Z"}
    world = World(tmp_path, {"mail:latest": entry()}, hook={"2": patch})
    assert world.run() == 1
    assert "edit" not in world.verbs
    assert world.item["notes"] == "from the phone"
    assert "changed in Bitwarden meanwhile, nothing was written" in shown(capsys, world)


def test_a_change_only_the_server_knows_is_not_overwritten(tmp_path, capsys):
    world = World(tmp_path, {"mail:latest": entry()}, stale_server=True)
    assert world.run() == 1
    assert world.added() == []
    assert "changed on another device meanwhile" in shown(capsys, world)


def test_a_read_back_that_lost_a_key_fails(tmp_path, capsys):
    world = World(tmp_path, {"mail:latest": entry(), "git:latest": entry(G2)}, lose="git")
    assert world.run() == 1
    assert "read-back differs from what was written: 1 missing" in shown(capsys, world)
    assert "copied_at" not in escrow.load_state(world.state)


def test_a_read_back_with_another_part_changed_fails(tmp_path, capsys):
    world = World(tmp_path, {"mail:latest": entry()}, spoil=True)
    assert world.run() == 1
    assert "differ from before: notes" in shown(capsys, world)


@pytest.mark.parametrize("verb", ["sync", "list", "get", "edit"])
def test_a_network_failure_is_named_its_output_withheld_and_the_vault_locked(
    tmp_path, verb, capsys
):
    text = "FetchError: fetch failed ENOTFOUND %s" % PLANT
    world = World(tmp_path, {"mail:latest": entry()}, fail={verb: text})
    assert world.run() == 1
    assert world.verbs[-1] == "lock"
    assert world.db["session"] == ""
    assert "server cannot be reached" in shown(capsys, world)


def test_an_unknown_failure_is_not_quoted(tmp_path, capsys):
    world = World(tmp_path, {"mail:latest": entry()}, fail={"edit": "odd %s" % PLANT})
    assert world.run() == 1
    assert "gave no reason this tool knows" in shown(capsys, world)


# The vault.


def test_a_vault_that_was_open_stays_open(tmp_path):
    world = World(tmp_path, {"mail:latest": entry()}, session="mine")
    world.env["BW_SESSION"] = "mine"
    assert world.run() == 0
    assert not {"unlock", "lock"} & set(world.verbs)
    assert world.db["session"] == "mine"


def test_a_wrong_password_is_asked_again_and_three_are_the_end(tmp_path, capsys):
    (tmp_path / "a").mkdir()
    (tmp_path / "b").mkdir()
    world = World(tmp_path / "a", {"mail:latest": entry()}, typed=["wrong", PASSWORD])
    assert world.run() == 0
    world = World(tmp_path / "b", {"mail:latest": entry()}, typed=["wrong"] * 4)
    assert world.run() == 1
    assert world.verbs.count("unlock") == 3
    assert "stayed locked after 3 tries" in shown(capsys, world)


def test_nobody_logged_in_is_named(tmp_path, capsys):
    world = World(tmp_path, {"mail:latest": entry()}, login=False)
    assert world.run() == 1
    assert world.verbs == ["status"]
    assert "bw login" in shown(capsys, world)


def test_a_missing_bw_is_named(tmp_path, capsys):
    world = World(tmp_path, {"mail:latest": entry()})
    seams = dataclasses.replace(world.seams(), bw=(str(tmp_path / "none"),))
    assert escrow.main([], seams) == 1
    assert "`bw` cannot be started" in shown(capsys, world)


def test_ctrl_c_locks_the_vault(tmp_path, capsys):
    world = World(tmp_path, {"mail:latest": entry()}, answers=["^C"])
    handler = signal.getsignal(signal.SIGINT)
    assert world.run() == 1
    assert world.verbs[-1] == "lock"
    assert world.db["session"] == ""
    assert signal.getsignal(signal.SIGINT) is handler
    assert "stopped" in shown(capsys, world)


def test_a_vault_that_does_not_lock_fails_the_run(tmp_path, capsys):
    world = World(tmp_path, {"mail:latest": entry()}, fail={"lock": "no"})
    assert world.run() == 1
    assert "could NOT be locked" in shown(capsys, world)


# The choice of the entry.


def _two() -> list[dict[str, Any]]:
    return [own_item(), own_item(id=SECOND, name="Hostinger mail", fields=[])]


def test_several_matches_are_listed_by_name_and_the_choice_is_remembered(tmp_path, capsys):
    config = {"mail:latest": entry()}
    world = World(tmp_path, config, _two(), answers=["2", "y"], typed=[PASSWORD] * 2)
    assert world.run() == 0
    text = shown(capsys, world)
    assert "  1  Hostinger mail" in text
    assert "  2  hpanel/hostinger" in text
    assert "someone" not in text
    assert ITEM not in text
    assert world.run("--check") == 0
    assert world.verbs.count("list") == 2


def test_no_match_asks_for_a_part_of_the_name(tmp_path, capsys):
    items = [own_item(name="my server")]
    world = World(tmp_path, {"mail:latest": entry()}, items, answers=["server", "1", "y"])
    assert world.run() == 0
    text = shown(capsys, world)
    assert "No Bitwarden entry matches hpanel or hostinger." in text
    assert "  1  my server" in text


def test_no_choice_writes_nothing_and_makes_no_entry(tmp_path, capsys):
    world = World(tmp_path, {"mail:latest": entry()}, [], answers=[""])
    assert world.run() == 1
    assert world.db["items"] == []
    assert "no entry was chosen" in shown(capsys, world)


def test_a_remembered_entry_that_is_gone_is_looked_for_again(tmp_path, capsys):
    world = World(tmp_path, {"mail:latest": entry()})
    escrow.save_state(world.state, item=SECOND)
    assert world.run() == 0
    assert escrow.load_state(world.state)["item"] == ITEM
    assert "is gone from Bitwarden" in shown(capsys, world)


# Entries and sizes that are refused.


@pytest.mark.parametrize(
    ("more", "said"),
    [
        ({"deletedDate": "2026-12-01"}, "trash"),
        ({"archivedDate": "2026-12-01"}, "archive"),
        ({"fields": [{**key_field("a:b"), "value": None}]}, "may not see the hidden fields"),
        (
            {"fields": [{"name": "pin", "value": v, "type": 1} for v in ("1", "2")]},
            "same name and different values",
        ),
    ],
)
def test_an_entry_an_edit_would_harm_is_refused(tmp_path, more, said, capsys):
    world = World(tmp_path, {"mail:latest": entry()}, [own_item(**more)])
    assert world.run() == 1
    assert "edit" not in world.verbs
    assert said in shown(capsys, world)


def test_an_entry_of_an_organization_is_named_as_such(tmp_path, capsys):
    world = World(tmp_path, {"mail:latest": entry()}, [own_item(organizationId="o")])
    assert world.run() == 0
    assert "belongs to an organization" in shown(capsys, world)


@pytest.mark.parametrize(
    ("config", "notes", "said"),
    [
        ({"mail:latest": entry(G1, "x" * 3700)}, "", "5000 characters after encryption"),
        ({"m" * 700 + ":latest": entry()}, "", "1000 characters after encryption"),
        ({"mail:latest": entry()}, "n" * 400_000, "is 500000; nothing was written"),
    ],
    ids=["value", "name", "item"],
)
def test_what_the_server_would_refuse_is_refused_before_the_edit(
    tmp_path, config, notes, said, capsys
):
    world = World(tmp_path, config, [own_item(notes=notes)])
    assert world.run() == 1
    assert "edit" not in world.verbs
    assert said in capsys.readouterr().err


def test_two_hundred_apps_fit():
    config = {"app-with-a-long-name-%03d:latest" % n: entry(G1, "k" * 32) for n in range(200)}
    escrow.check_limits(
        escrow.with_keys(own_item(), config, escrow.parse_item({}), sorted(config), "2026-12-24")
    )


def test_the_length_after_encryption():
    # 16 bytes pad to 32, so 44 base64 characters; the IV is 24 and the MAC 44.
    assert escrow.cipher_length("x" * 16) - escrow.CIPHER_MARGIN == len("2.||") + 24 + 44 + 44


# No key leaves the process: the scan of `leaks` sees each way out.


@pytest.mark.parametrize("way", ["stdout", "stderr", "argv", "file"])
def test_a_planted_leak_is_found(tmp_path, way, monkeypatch, capsys):
    world = World(tmp_path, {"mail:latest": entry()})
    real = escrow.Vault.edit

    def leaking(self, item):
        if way == "argv":
            self._run("status", base64.b64encode(json.dumps(item).encode()).decode())
        elif way == "file":
            (world.config_home / "copy").write_text(json.dumps(item))
        else:
            print(PLANT, file=getattr(sys, way))
        real(self, item)

    monkeypatch.setattr(escrow.Vault, "edit", leaking)
    assert world.run() == 0
    out = capsys.readouterr()
    found = leaks(world, out.out + out.err)
    assert len(found) == 1
    assert found[0].startswith({"argv": "argv", "file": str(world.config_home)}.get(way, "screen"))


# status --names


def test_status_names_says_what_is_newer_and_touches_no_key_and_no_vault(tmp_path, capsys):
    world = World(tmp_path, {"mail:latest": entry()})
    world.agent, world.terminal = True, False
    assert world.run("status", "--names") == 1
    assert "never on this machine" in shown(capsys, world)
    world.agent, world.terminal = False, True
    assert world.run() == 0
    calls, read = len(world.calls), world.read
    world.agent, world.terminal = True, False
    assert world.run("status", "--names") == 0
    world.names = ["mail:latest", "wiki:latest"]
    assert world.run("status", "--names") == 1
    text = shown(capsys, world)
    assert "last copy to Bitwarden: 2026-12-24T11:30Z" in text
    assert "newer than that copy: 1 (wiki:latest)" in text
    assert (len(world.calls), world.read) == (calls, read)


def test_the_local_file_holds_the_id_the_names_and_the_minute_only(tmp_path):
    world = World(tmp_path, {"mail:latest": entry()})
    assert world.run() == 0
    assert json.loads(world.state.read_text()) == {
        "item": ITEM,
        "copied_at": "2026-12-24T11:30Z",
        "names": ["mail:latest"],
    }
    assert world.state.stat().st_mode & 0o777 == 0o600


@pytest.mark.parametrize("argv", [("status",), ("--check", "status", "--names"), ("write",)])
def test_another_usage_is_a_usage_error(tmp_path, argv, capsys):
    world = World(tmp_path, {"mail:latest": entry()})
    with pytest.raises(SystemExit) as caught:
        world.run(*argv)
    assert caught.value.code == 2
    shown(capsys, world)


def _rdc(tmp_path, text: str) -> tuple[str, ...]:
    path = tmp_path / "rdc.py"
    path.write_text(text)
    return (sys.executable, str(path))


def test_the_names_come_from_what_the_config_shows_without_reveal(tmp_path):
    shown_config = copy.deepcopy(CONFIG["resources"])
    answer = json.dumps({"success": True, "data": {"value": shown_config}})
    source = (
        "import os, sys\n"
        "assert '--reveal' not in sys.argv and sys.argv[1:3] == ['--config', 'eu-bench']\n"
        "assert not {'BW_SESSION', 'REDIACC_CONFIG'} & set(os.environ)\n"
        "print('stderr is not read', file=sys.stderr)\n"
        "print(%r)" % answer
    )
    env = {"PATH": os.environ["PATH"], "BW_SESSION": "s", "REDIACC_CONFIG": "other"}
    names = escrow.read_names(env, _rdc(tmp_path, source))
    assert names == ["git:latest", "mail:latest", "mail:test"]


@pytest.mark.parametrize("source", ["raise SystemExit(1)", "print('no json')", "print('{}')"])
def test_names_that_could_not_be_read_are_not_an_empty_list(tmp_path, source):
    with pytest.raises(escrow.EscrowError):
        escrow.read_names({"PATH": os.environ["PATH"]}, _rdc(tmp_path, source))


# A real terminal: the password prompt of `bw` reaches it, and Ctrl-C there locks the vault.

DRIVER = """
import dataclasses, os, sys
from rediacc_ci.ops import repo_credential_escrow as escrow
# A session leader that opens a terminal has it as its own, so Ctrl-C typed there arrives.
os.close(os.open(os.ttyname(0), os.O_RDWR))
seams = dataclasses.replace(
    escrow.default_seams(os.environ),
    agent=lambda: False,
    read_config=lambda: escrow.ConfigSide({'mail:latest': {'repositoryGuid': 'g', 'credential': 'k'}}),
    bw=(sys.executable, os.environ['FAKE_BW_DIR'] + '/bw.py'),
)
sys.exit(escrow.main([], seams))
"""


def _on_a_terminal(world: World, steps: list[tuple[str, str]]) -> tuple[int, str]:
    env = {**world.env, "PYTHONPATH": str(paths.repo_root() / ".ci"), "HOME": str(world.root)}
    terminal, inner = pty.openpty()
    argv = [sys.executable, "-c", DRIVER]
    child = subprocess.Popen(
        argv, env=env, stdin=inner, stdout=inner, stderr=inner, start_new_session=True
    )
    os.close(inner)
    screen, until, waiting = "", time.monotonic() + 240, list(steps)
    while time.monotonic() < until:
        if not select.select([terminal], [], [], 0.2)[0]:
            continue
        try:
            data = os.read(terminal, 4096)
        except OSError:
            break
        if not data:
            break
        screen += data.decode("utf-8", "replace")
        if waiting and waiting[0][0] in screen:
            os.write(terminal, waiting.pop(0)[1].encode())
    else:
        child.kill()
    code = child.wait()
    os.close(terminal)
    return code, screen


def test_a_whole_run_on_a_terminal(tmp_path):
    world = World(tmp_path, {})
    steps = [("Master password: ", PASSWORD + "\n"), ("[y/N] ", "y\n")]
    code, screen = _on_a_terminal(world, steps)
    assert code == 0, screen
    assert [f["value"] for f in world.added()] == ["guid=g key=k"]
    assert PASSWORD not in screen
    assert SESSION not in screen
    assert "Bitwarden is locked again" in screen
    assert world.db["session"] == ""


def test_ctrl_c_on_a_terminal_locks_the_vault(tmp_path):
    world = World(tmp_path, {})
    code, screen = _on_a_terminal(
        world, [("Master password: ", PASSWORD + "\n"), ("[y/N] ", "\x03\x03")]
    )
    assert code == 1, screen
    assert world.added() == []
    assert world.verbs[-1] == "lock"
    assert world.db["session"] == ""


# Asks 1500 times, each time with a stop that comes a little later than the time before, so that some land between the question and the read behind it. A stop that finds no read to break off must still end the question.
STOPPED_QUESTIONS = """
import os, signal, sys
from rediacc_ci.ops import repo_credential_escrow as escrow
os.close(os.open(os.ttyname(0), os.O_RDWR))
for step in range(1500):
    signal.signal(signal.SIGALRM, escrow._stop)
    try:
        signal.setitimer(signal.ITIMER_REAL, 2e-6 + step * 2e-7)
        escrow._ask('?')
        sys.exit('answered')
    except KeyboardInterrupt:
        pass
print('all stopped')
"""


def test_a_stop_right_after_the_question_ends_it(tmp_path):
    """2026-12-29: Ctrl-C between the question and its read was noted and then waited for an answer, with the vault open."""
    terminal, inner = pty.openpty()
    env = {**os.environ, "PYTHONPATH": str(paths.repo_root() / ".ci"), "HOME": str(tmp_path)}
    child = subprocess.Popen(
        [sys.executable, "-c", STOPPED_QUESTIONS],
        env=env,
        stdin=inner,
        stdout=inner,
        stderr=inner,
        start_new_session=True,
    )
    os.close(inner)
    screen = ""
    try:
        # Silence means a question that nothing ends: every other one is over within a millisecond.
        while select.select([terminal], [], [], 30)[0]:
            try:
                data = os.read(terminal, 4096)
            except OSError:
                break
            if not data:
                break
            screen += data.decode("utf-8", "replace")
        else:
            child.kill()
        code = child.wait()
    finally:
        os.close(terminal)
    assert code == 0, "hung or failed after %d questions: %s" % (screen.count("?"), screen[-300:])
    assert "all stopped" in screen


def test_a_question_on_a_terminal_answers_the_line_and_the_end_of_input():
    program = (
        "from rediacc_ci.ops import repo_credential_escrow as escrow\n"
        "print([escrow._ask('one? '), escrow._ask('two? '), escrow._ask('three? ')])"
    )
    terminal, inner = pty.openpty()
    env = {**os.environ, "PYTHONPATH": str(paths.repo_root() / ".ci")}
    try:
        # Two lines typed ahead, then Ctrl-D.
        os.write(terminal, b"yes\nno\n\x04")
        done = subprocess.run(
            [sys.executable, "-c", program],
            env=env,
            stdin=inner,
            stdout=subprocess.PIPE,
            text=True,
            check=False,
            timeout=60,
        )
    finally:
        os.close(inner)
        os.close(terminal)
    assert done.returncode == 0
    assert done.stdout.endswith("['yes', 'no', '']\n"), done.stdout


def test_a_second_stop_on_the_way_out_does_not_skip_the_lock(tmp_path, monkeypatch):
    """A window that closes can send two signals at once: the second one lands while the first is still leaving the run."""
    world = World(tmp_path, {"mail:latest": entry()})
    real = escrow.Vault._lock

    def second_stop(vault):
        os.kill(os.getpid(), signal.SIGTERM)
        return real(vault)

    monkeypatch.setattr(escrow.Vault, "_lock", second_stop)

    def first_stop(_question):
        os.kill(os.getpid(), signal.SIGHUP)
        return "y"

    before = [signal.getsignal(number) for number in escrow.STOP_SIGNALS]
    assert escrow.main([], dataclasses.replace(world.seams(), ask=first_stop)) == 1
    assert world.added() == []
    assert world.verbs[-1] == "lock"
    assert world.db["session"] == ""
    assert [signal.getsignal(number) for number in escrow.STOP_SIGNALS] == before


def test_a_child_started_after_a_stop_can_be_stopped(tmp_path):
    """An ignored signal stays ignored across exec, so `bw lock` could not be ended by a signal of its own."""
    world = World(tmp_path, {"mail:latest": entry()})
    noted = tmp_path / "ignored.txt"
    bw = tmp_path / "bw-noting.py"
    bw.write_text(
        "import os, runpy, signal, sys\n"
        "if 'lock' in sys.argv:\n"
        "    held = [s.name for s in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP)"
        " if signal.getsignal(s) == signal.SIG_IGN]\n"
        "    open(%r, 'w').write(repr(held))\n"
        "runpy.run_path(%r, run_name='__main__')\n" % (str(noted), str(world.home / "bw.py"))
    )

    def stop(_question):
        os.kill(os.getpid(), signal.SIGTERM)
        return "y"

    seams = dataclasses.replace(world.seams(), ask=stop, bw=(sys.executable, str(bw)))
    assert escrow.main([], seams) == 1
    assert noted.read_text() == "[]"
    assert world.db["session"] == ""


def test_a_lock_that_hangs_ends_at_the_time_limit(tmp_path, monkeypatch, capsys):
    world = World(tmp_path, {"mail:latest": entry()})
    bw = tmp_path / "bw-hanging.py"
    bw.write_text(
        "import runpy, sys, time\n"
        "if 'lock' in sys.argv:\n"
        "    time.sleep(120)\n"
        "runpy.run_path(%r, run_name='__main__')\n" % str(world.home / "bw.py")
    )
    monkeypatch.setattr(escrow, "BW_TIMEOUT", 3)
    world.answers = ["^C"]
    began = time.monotonic()
    assert escrow.main([], dataclasses.replace(world.seams(), bw=(sys.executable, str(bw)))) == 1
    assert time.monotonic() - began < 60
    assert "could NOT be locked" in capsys.readouterr().err


def test_a_stop_while_the_question_is_being_set_up_leaves_nothing_behind(monkeypatch):
    def stopped(*_args):
        raise KeyboardInterrupt

    before = sorted(os.listdir("/proc/self/fd"))
    monkeypatch.setattr(escrow.os, "set_blocking", stopped)
    with pytest.raises(KeyboardInterrupt):
        escrow._ask("? ")
    assert sorted(os.listdir("/proc/self/fd")) == before
    assert signal.set_wakeup_fd(-1) == -1


# The comparison.


def test_the_digest_key_is_fresh_per_run(monkeypatch):
    keys = []
    real = escrow.hashlib.blake2b

    def noted(body, key):
        keys.append(key)
        return real(body, key=key)

    monkeypatch.setattr(escrow.hashlib, "blake2b", noted)
    for _ in range(2):
        escrow.compare({"a:latest": entry()}, {"a:latest": entry()})
    assert len(set(keys)) == 2
    assert all(len(key) == 32 for key in keys)


# The config reader, the real script under tsx against stand-ins for the three CLI modules it loads.

CONFIG = {
    "id": "c1",
    "version": 7,
    "resources": {
        "datastores": {
            "ssd": {"backend": {"kind": "local", "machine": "hostinger"}},
            "far": {"backend": {"kind": "local", "machine": "elsewhere"}},
        },
        "repositories": {
            "mail": {
                "placement": {"machine": "hostinger"},
                "tags": {
                    "latest": {"repositoryGuid": G1, "credential": PLANT},
                    "test": {"repositoryGuid": G2},
                },
            },
            "git": {
                "placement": {"datastore": "ssd"},
                "tags": {"latest": {"repositoryGuid": G2, "credential": OTHER}},
            },
            "away": {
                "placement": {"machine": "elsewhere"},
                "tags": {"latest": {"repositoryGuid": G2, "credential": "x"}},
            },
            "far": {
                "placement": {"datastore": "far"},
                "tags": {"latest": {"repositoryGuid": G2, "credential": "x"}},
            },
            "lost": {"tags": {"latest": {"repositoryGuid": G2, "credential": "x"}}},
        },
    },
}


def _cli_tree(tmp_path, agent="false", current=None):
    src = tmp_path / "packages" / "cli" / "src"
    for rel, text in {
        "utils/agent-guard.ts": "export const isAgentEnvironment = (): boolean => %s;" % agent,
        "services/core/audit-log.ts": (
            "import { writeFileSync } from 'node:fs';\n"
            "export const auditLog = (dir: string, draft: unknown): void =>\n"
            "  writeFileSync(%s, JSON.stringify({ dir, draft }));"
            % json.dumps(str(tmp_path / "audit"))
        ),
        "services/config/config-resources.ts": (
            "export const configService = { getCurrent: async (): Promise<unknown> => { %s } };"
            % (current or "return %s;" % json.dumps(CONFIG))
        ),
    }.items():
        path = src / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)
    return tmp_path


def _reader_env(tmp_path):
    env = {k: v for k, v in escrow.os.environ.items() if k in ("PATH", "HOME", "TMPDIR")}
    return {**env, "XDG_CONFIG_HOME": str(tmp_path / "xdg")}


def test_the_reader_takes_the_machine_s_tags_and_leaves_an_audit_row(tmp_path, capsys):
    current = "console.error('stale copy', %s); if (process.env.REDIACC_CONFIG !== 'eu-bench' || process.env.REDIACC_TOKEN) throw new Error('wrong config'); return %s;"
    tree = _cli_tree(tmp_path, current=current % (json.dumps(PLANT), json.dumps(CONFIG)))
    env = {**_reader_env(tmp_path), "REDIACC_CONFIG": "rediacc", "REDIACC_TOKEN": "t"}
    side = escrow.read_config(env, tree, (str(TSX),))
    assert side.entries == {"mail:latest": entry(), "git:latest": entry(G2, OTHER)}
    assert side.bare == ["mail:test"]
    assert side.unplaced == ["lost"]
    assert "stale copy" in shown(capsys)
    audit = (tmp_path / "audit").read_text()
    row = json.loads(audit)
    assert row["dir"] == str(tmp_path / "xdg" / "rediacc")
    assert row["draft"]["outcome"] == "reveal_granted"
    assert "/resources/repositories/mail/tags/latest/credential" in row["draft"]["paths"]
    assert "planted" not in audit


def test_the_reader_stops_at_the_cli_s_own_agent_guard(tmp_path):
    tree = _cli_tree(tmp_path, agent="true", current="throw new Error('the config was read');")
    with pytest.raises(escrow.EscrowError) as caught:
        escrow.read_config(_reader_env(tmp_path), tree, (str(TSX),))
    assert str(caught.value) == escrow.AGENT_REFUSAL
    assert not (tmp_path / "audit").exists()


def test_a_reader_that_fails_shows_no_output(tmp_path, capsys):
    tree = _cli_tree(
        tmp_path,
        current="console.error(%s); throw new TypeError(%s);" % ((json.dumps(PLANT),) * 2),
    )
    with pytest.raises(escrow.EscrowError, match=r"exit 1, TypeError") as caught:
        escrow.read_config(_reader_env(tmp_path), tree, (str(TSX),))
    assert "planted" not in str(caught.value)
    assert shown(capsys) == ""

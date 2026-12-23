"""rediacc_ci.ops.repo_credential_escrow on fixtures only: who may run it, what a write may change, what verify accepts, and that a planted credential reaches nothing but the store writer's environment."""

from __future__ import annotations

import json
import re
import subprocess
from typing import Any

import pytest

from rediacc_ci import paths
from rediacc_ci.core import bws_env
from rediacc_ci.ops import repo_credential_escrow as escrow

# The quote and the backslash give the value a second, JSON-escaped form that has to be hidden too.
PLANT = 'planted-"credential\\-7f3a'
OTHER = "other-credential-91bc"
G1 = "11111111-1111-4111-8111-111111111111"
G2 = "22222222-2222-4222-8222-222222222222"
TSX = paths.repo_root() / "node_modules" / ".bin" / "tsx"


def entry(guid: str = G1, credential: str = PLANT) -> dict[str, str]:
    return {"repositoryGuid": guid, "credential": credential}


class World:
    """Both sides in memory, with every call recorded."""

    def __init__(self, config, stored, bare=(), agent=False, terminal=True, lose=None):
        self.side = escrow.ConfigSide(config, list(bare))
        self.stored = stored
        self.agent = agent
        self.terminal = terminal
        self.lose = lose
        self.calls: list[str] = []

    def run(self, *argv: str) -> int:
        return escrow.main(
            list(argv),
            escrow.Seams(
                agent=lambda: self.agent,
                terminal=lambda: self.terminal,
                read_config=self._config,
                read_escrow=self._escrow,
                store=self._store,
            ),
        )

    def _config(self):
        self.calls.append("config")
        return self.side

    def _escrow(self):
        self.calls.append("escrow")
        return dict(self.stored)

    def _store(self, entries):
        self.calls.append("store")
        self.stored = {k: v for k, v in entries.items() if k != self.lose}


def shown(capsys) -> str:
    out = capsys.readouterr()
    text = out.out + out.err
    for value in (PLANT, json.dumps(PLANT)[1:-1], OTHER):
        assert value not in text
    return text


# Who may run it.


@pytest.mark.parametrize("argv", [("status",), ("write",), ("write", "--write"), ("verify",)])
def test_an_agent_is_refused_before_anything_is_read(argv, capsys):
    world = World({"mail:latest": entry()}, {}, agent=True)
    assert world.run(*argv) == 1
    assert world.calls == []
    assert escrow.AGENT_REFUSAL in shown(capsys)


def test_a_stdin_that_is_no_terminal_is_refused_before_anything_is_read(capsys):
    world = World({"mail:latest": entry()}, {}, terminal=False)
    assert world.run("write", "--write") == 1
    assert world.calls == []
    assert "not a terminal" in shown(capsys)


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


def test_an_ancestry_that_cannot_be_followed_is_refused(tmp_path):
    root = _proc(tmp_path, [(50, 40, []), (40, 1, [])])
    (tmp_path / "40" / "stat").unlink()
    assert escrow.is_agent({}, root, 50)


def test_the_markers_are_the_cli_s():
    source = (paths.repo_root() / "packages/cli/src/utils/agent-guard.ts").read_text()
    found = re.search(r"AGENT_ENV_VARS = \[([^\]]*)\]", source)
    assert found
    assert tuple(re.findall(r"'([A-Z_]+)'", found.group(1))) == escrow.AGENT_MARKERS
    assert "process.env.%s" % escrow.AGENT_TRACE in source


# status


def test_status_names_what_is_missing_stale_and_extra(capsys):
    world = World(
        {"mail:latest": entry(), "git:latest": entry(G2)},
        {"git:latest": entry(G2, OTHER), "old:latest": entry(G2, OTHER)},
        bare=["wiki:latest"],
    )
    assert world.run("status") == 0
    text = shown(capsys)
    assert "hostinger tags in eu-bench: 3" in text
    assert "entries in the escrow: 2" in text
    assert "missing from the escrow: 1 (mail:latest)" in text
    assert "stale in the escrow: 1 (git:latest)" in text
    assert "no longer in the config: 1 (old:latest)" in text
    assert "without a credential: 1 (wiki:latest)" in text
    assert G1 not in text
    assert "store" not in world.calls


def test_a_changed_guid_alone_is_stale_and_is_named(capsys):
    world = World({"mail:latest": entry(G1)}, {"mail:latest": entry(G2)})
    assert world.run("status") == 0
    assert "another repository has the name now: 1 (mail:latest)" in shown(capsys)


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


# write


def test_write_is_dry_by_default(capsys):
    world = World({"mail:latest": entry()}, {})
    assert world.run("write") == 0
    assert world.stored == {}
    assert "store" not in world.calls
    assert "dry run" in shown(capsys)


def test_write_adds_replaces_and_keeps(capsys):
    world = World(
        {"mail:latest": entry(), "git:latest": entry(G2)},
        {"git:latest": entry(G2, OTHER), "old:latest": entry(G2, OTHER)},
    )
    assert world.run("write", "--write") == 0
    assert world.stored == {
        "mail:latest": entry(),
        "git:latest": entry(G2),
        "old:latest": entry(G2, OTHER),
    }
    assert world.calls == ["config", "escrow", "store", "escrow"]
    text = shown(capsys)
    assert "1 to add, 1 to replace, 1 kept" in text
    assert "no longer in the config: 1 (old:latest)" in text


def test_a_second_write_stores_nothing(capsys):
    world = World({"mail:latest": entry()}, {"mail:latest": entry()})
    assert world.run("write", "--write") == 0
    assert "store" not in world.calls
    assert "nothing to write" in shown(capsys)


@pytest.mark.parametrize("stored", [{}, {"old:latest": entry()}])
def test_an_empty_config_side_is_never_written(stored, capsys):
    world = World({}, stored, bare=["wiki:latest"])
    assert world.run("write", "--write") == 1
    assert "store" not in world.calls
    assert "refused" in shown(capsys)


def test_a_result_that_lost_an_entry_is_refused():
    kept = {"a:latest": entry(), "b:latest": entry(G2)}
    with pytest.raises(escrow.EscrowError, match="never shrinks"):
        escrow.check_result({"a:latest": entry()}, kept, {"a:latest": entry()})
    # The same count with another name is a lost entry as well.
    with pytest.raises(escrow.EscrowError, match="never shrinks"):
        escrow.check_result(
            {"a:latest": entry()}, kept, {"a:latest": entry(), "c:latest": entry(G2)}
        )


def test_a_read_back_that_differs_fails_the_write(capsys):
    world = World({"mail:latest": entry(), "git:latest": entry(G2)}, {}, lose="git:latest")
    assert world.run("write", "--write") == 1
    assert "read-back differs" in shown(capsys)


# verify


def test_verify_passes_only_on_agreement(capsys):
    both = {"mail:latest": entry(), "git:latest": entry(G2, OTHER)}
    assert World(both, dict(both)).run("verify") == 0
    assert "verified: 2 entries agree" in shown(capsys)


@pytest.mark.parametrize(
    ("config", "stored", "bare"),
    [
        ({"mail:latest": entry()}, {}, ()),
        ({"mail:latest": entry()}, {"mail:latest": entry(G1, OTHER)}, ()),
        ({"mail:latest": entry()}, {"mail:latest": entry(G2)}, ()),
        ({"mail:latest": entry()}, {"mail:latest": entry(), "old:latest": entry(G2)}, ()),
        ({"mail:latest": entry()}, {"mail:latest": entry()}, ("wiki:latest",)),
        ({}, {}, ()),
    ],
    ids=["missing", "stale-credential", "stale-guid", "extra", "no-credential", "both-empty"],
)
def test_verify_fails_on_any_difference(config, stored, bare, capsys):
    assert World(config, stored, bare).run("verify") == 1
    shown(capsys)


# The escrow side.


def _hydrate(value, seen=None):
    def fake(names, env, stderr):
        if seen is not None:
            seen.append((names, dict(env)))
        print("no token; 1 optional name(s) left unset", file=stderr)
        return ({**env, escrow.ENTRY: value} if value is not None else dict(env)), names

    return fake


def test_the_escrow_is_fetched_and_never_taken_from_the_environment():
    seen: list[Any] = []
    stored = {"mail:latest": entry()}
    env = {escrow.ENTRY: "{}", bws_env.PROFILES_ENV: escrow.PROFILE, "HOME": "/x"}
    assert escrow.read_escrow(env, _hydrate(json.dumps(stored), seen)) == stored
    assert seen == [([escrow.PROFILE], {"HOME": "/x"})]


def test_an_escrow_that_could_not_be_read_is_not_an_empty_one():
    with pytest.raises(escrow.EscrowError, match="could not be read"):
        escrow.read_escrow({}, _hydrate(None))


@pytest.mark.parametrize(
    "raw",
    [PLANT, json.dumps([PLANT]), json.dumps({"a:latest": {"credential": PLANT}})],
    ids=["no-json", "no-object", "no-guid"],
)
def test_an_escrow_of_another_shape_is_refused_without_quoting_it(raw):
    with pytest.raises(escrow.EscrowError) as caught:
        escrow.read_escrow({}, _hydrate(raw))
    assert "planted" not in str(caught.value)


# The store writer.


def test_the_value_reaches_the_writer_in_its_environment_only(monkeypatch, capsys):
    calls = []
    entries = {"mail:latest": entry()}

    def fake(argv, **kw):
        calls.append((argv, kw))
        return subprocess.CompletedProcess(argv, 0, "MATCH", "echo %s" % kw["env"][escrow.NEW_ENV])

    monkeypatch.setattr(escrow.subprocess, "run", fake)
    escrow.store(entries, {"HOME": "/x"})
    argv, kw = calls[0]
    assert argv[-2:] == ["store-from-env", "%s > %s" % (escrow.ENTRY, escrow.NEW_ENV)]
    assert "planted" not in " ".join(argv)
    assert json.loads(kw["env"][escrow.NEW_ENV]) == entries
    assert [k for k, v in kw["env"].items() if "planted" in v] == [escrow.NEW_ENV]
    assert "input" not in kw
    assert escrow.MASK in shown(capsys)


def test_a_failed_writer_is_a_failure(monkeypatch, capsys):
    monkeypatch.setattr(
        escrow.subprocess,
        "run",
        lambda argv, **_kw: subprocess.CompletedProcess(argv, 1, "", "refused %s" % PLANT),
    )
    with pytest.raises(escrow.EscrowError, match=r"exit 1") as caught:
        escrow.store({"mail:latest": entry()}, {})
    assert "planted" not in str(caught.value)
    shown(capsys)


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

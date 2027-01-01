"""Tests for the `orphan` on-premise suite: a stateful fake of the CLI and the daemon, the REAL `executor_orphans` tool reading a real SQLite file the fake seeds when the daemon creates a repository.

The fake keeps the records of each config home apart and refuses an edit of a record, as the CLI refuses it to an AI agent. The controls are an orphan whose audit event is absent, which the tool then does not name, and a listing that does not name the image: the suite must fail on both.
"""

from __future__ import annotations

import json
import sqlite3
import subprocess
import sys
from typing import TYPE_CHECKING

import pytest

from rediacc_ci import paths
from rediacc_ci.testrun import onprem_scenarios as scenarios
from rediacc_ci.testrun import onprem_stack, onprem_suites
from rediacc_ci.testrun.onprem_suites import orphan

if TYPE_CHECKING:
    import pathlib

GUID = "e9304ffc-0c96-47f2-a2fb-6076c1df6f52"
CALLER = "tok-caller-value"
SCHEMA = (
    "CREATE TABLE event_log (id TEXT PRIMARY KEY, type TEXT NOT NULL, source TEXT NOT NULL, "
    "org_id TEXT, data TEXT, timestamp TEXT NOT NULL)"
)
SCENARIO = "planted_orphan_is_named_by_tool_and_listing"


def done(argv: list[str], rc: int = 0, out: str = "", err: str = "") -> subprocess.CompletedProcess:
    return subprocess.CompletedProcess(argv, rc, out, err)


def answer(argv: list[str], data: object) -> subprocess.CompletedProcess:
    """What `rdc --output json` prints: the CLI's envelope around `data`."""
    return done(argv, 0, json.dumps({"success": True, "data": data, "errors": None}))


class FakeStack(onprem_stack.Runtime):
    def __init__(self, sqlite_path: pathlib.Path) -> None:
        super().__init__()
        self.sqlite_path = sqlite_path
        # The records of each config home; the home of the stack's own config is the test's directory.
        self.owner_home = str(sqlite_path.parent)
        self.homes: dict[str, dict[str, str]] = {self.owner_home: {}}
        self.commands: list[tuple[str, list[str]]] = []
        self.listing_omits_images = False
        self.images: set[str] = set()
        self.emit_event = True
        self.listing_ignores_events = False
        self.failing: list[str] = []

    @property
    def entries(self) -> dict[str, str]:
        return self.homes[self.owner_home]

    def seed_event(self, name: str) -> None:
        data = {"machineName": "onprem-1", "repoName": name, "commandPath": "repo create"}
        conn = sqlite3.connect(self.sqlite_path)
        with conn:
            conn.execute(
                "INSERT INTO event_log VALUES (?, 'cli.repo.create', 'cli', 'org12345678', ?, ?)",
                ("e-%s" % name, json.dumps(data), "2026-11-24T10:00:00Z"),
            )
        conn.close()

    def run(self, argv, env=None, cwd=None, timeout=600) -> subprocess.CompletedProcess:
        if argv[0] == sys.executable:
            # The real tool, on the real SQLite file.
            return subprocess.run(
                argv, env=env, cwd=cwd, capture_output=True, text=True, check=False, timeout=timeout
            )
        args = argv[argv.index("--config") + 2 :]
        if args[0] == "--proxy":
            args = args[2:]
        if args[0] == "--output":
            args = args[2:]
        home = (env or {})["XDG_CONFIG_HOME"]
        self.commands.append((home, args))
        if self.failing and args[: len(self.failing)] == self.failing:
            return done(argv, 1, "", "refused")
        if args[:2] == ["config", "init"]:
            self.homes[home] = {}
            return done(argv)
        if home not in self.homes:
            return done(argv, 1, "", "no config in this home")
        if args[:2] == ["machine", "add"] or args[:3] == ["config", "ssh", "set"]:
            return done(argv)
        if args[:2] == ["repo", "create"]:
            self.entries[args[2]] = GUID
            self.images.add(GUID)
            if self.emit_event:
                self.seed_event(args[2])
            return done(argv)
        if args[:2] == ["repo", "list"]:
            if "--machine" not in args:
                return done(argv, 2, "", "A target machine (-m) or cluster (--cluster) is required")
            return answer(argv, [{"name": n, "guid": g} for n, g in self.entries.items()])
        if args[:4] == ["repo", "admin", "orphan", "list"]:
            events = []
            if "--executor-events" in args and not self.listing_ignores_events:
                path = args[args.index("--executor-events") + 1]
                with open(path, encoding="utf-8") as handle:
                    events = [json.loads(line) for line in handle if line.strip()]
            rows = []
            unnamed = self.images - set(self.homes[home].values())
            for image in [] if self.listing_omits_images else sorted(unnamed):
                hit = any(e.get("guid") == image for e in events)
                reason = (
                    "Created by the hosted executor, config write discarded"
                    if hit
                    else "not in any config"
                )
                rows.append({"guid": image, "verdict": "orphaned", "reason": reason})
            return answer(argv, rows)
        if args[:2] == ["repo", "delete"]:
            self.images.discard(self.homes[home].pop(args[2].split("@")[0], ""))
            return done(argv)
        return done(argv, 2, "", "unscripted: %s" % " ".join(args))


@pytest.fixture
def stack(tmp_path: pathlib.Path) -> FakeStack:
    sqlite_path = tmp_path / "account.sqlite"
    conn = sqlite3.connect(sqlite_path)
    with conn:
        conn.execute(SCHEMA)
    conn.close()
    return FakeStack(sqlite_path)


def _ctx(stack: FakeStack, tmp_path: pathlib.Path) -> scenarios.Context:
    (tmp_path / "caller.token").write_text(CALLER + "\n", encoding="utf-8")
    env = {
        "ONPREM_DAEMON_URL": "http://127.0.0.1:8480",
        "ONPREM_DAEMON_HOME": str(tmp_path),
        "ONPREM_ACCOUNT_URL": "http://127.0.0.1:4910",
        "ONPREM_CONFIG_NAME": "onprem-stack",
        "ONPREM_MACHINE_NAME": "onprem-1",
        "ONPREM_MACHINE_IP": "192.168.111.11",
        "ONPREM_MACHINE_USER": "tester",
        "ONPREM_MACHINE_PORT": "22",
        "ONPREM_MACHINE_KEY": str(tmp_path / "machine.key"),
        "ONPREM_CALLER_TOKEN_FILE": str(tmp_path / "caller.token"),
        "ONPREM_ACCOUNT_SQLITE": str(stack.sqlite_path),
    }
    return scenarios.Context("onprem", env, paths.repo_root(), stack)


def _run(stack: FakeStack, tmp_path: pathlib.Path) -> dict:
    return scenarios.run_scenario(
        onprem_suites.load_all()["orphan"][SCENARIO], _ctx(stack, tmp_path)
    )


def test_the_suite_registers_one_onprem_only_scenario() -> None:
    suite = onprem_suites.load_all()["orphan"]
    assert set(suite) == {SCENARIO}
    assert suite[SCENARIO].targets == ("onprem",)


def test_a_planted_orphan_is_named_by_the_tool_and_the_listing(
    stack: FakeStack, tmp_path: pathlib.Path
) -> None:
    verdict = _run(stack, tmp_path)
    assert verdict["ok"] is True, verdict
    assert stack.images == set()
    assert stack.entries == {}


def test_a_planted_orphan_without_an_event_fails_the_control(
    stack: FakeStack, tmp_path: pathlib.Path
) -> None:
    stack.emit_event = False
    verdict = _run(stack, tmp_path)
    assert verdict["ok"] is False
    assert "did not name" in verdict["detail"]
    assert stack.images == set()


def test_a_listing_that_ignores_the_events_fails(stack: FakeStack, tmp_path: pathlib.Path) -> None:
    stack.listing_ignores_events = True
    verdict = _run(stack, tmp_path)
    assert verdict["ok"] is False
    assert "did not mark" in verdict["detail"]


def test_control_a_listing_that_does_not_name_the_image_fails(
    stack: FakeStack, tmp_path: pathlib.Path
) -> None:
    stack.listing_omits_images = True
    verdict = _run(stack, tmp_path)
    assert verdict["ok"] is False
    assert "did not mark" in verdict["detail"]
    assert stack.images == set()


def test_control_the_config_that_made_the_image_does_not_name_it(
    stack: FakeStack, tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Asked with the config that has the record, the listing protects the image, so the second config is what makes it an orphan."""
    monkeypatch.setattr(orphan, "stranger_home", lambda _ctx: stack.owner_home)
    verdict = _run(stack, tmp_path)
    assert verdict["ok"] is False
    assert "did not mark" in verdict["detail"]


def test_the_listing_is_asked_with_a_second_config_and_no_record_is_edited(
    stack: FakeStack, tmp_path: pathlib.Path
) -> None:
    assert _run(stack, tmp_path)["ok"] is True
    second = str(tmp_path / "stranger")
    listings = [home for home, args in stack.commands if args[2:4] == ["orphan", "list"]]
    assert listings == [second]
    assert [args[:2] for home, args in stack.commands if home == second] == [
        ["config", "init"],
        ["machine", "add"],
        ["config", "ssh"],
        ["repo", "admin"],
    ]
    assert not [args for _, args in stack.commands if args[:2] == ["config", "field"]]


def test_the_second_config_is_made_once(stack: FakeStack, tmp_path: pathlib.Path) -> None:
    assert _run(stack, tmp_path)["ok"] is True
    assert _run(stack, tmp_path)["ok"] is True
    assert len([args for _, args in stack.commands if args[:2] == ["config", "init"]]) == 1


def test_a_second_config_that_cannot_be_made_fails_before_an_app_is_made(
    stack: FakeStack, tmp_path: pathlib.Path
) -> None:
    stack.failing = ["machine", "add"]
    verdict = _run(stack, tmp_path)
    assert verdict["ok"] is False
    assert "making the second config (machine add) exited 1" in verdict["detail"]
    assert not [args for _, args in stack.commands if args[:2] == ["repo", "create"]]


def test_a_repository_without_a_guid_fails_setup_and_is_deleted(
    stack: FakeStack, tmp_path: pathlib.Path
) -> None:
    stack.failing = ["repo", "list"]
    verdict = _run(stack, tmp_path)
    assert verdict["ok"] is False
    assert "no GUID" in verdict["detail"]
    assert stack.images == set()


def test_entry_guid_reads_the_named_entry_only() -> None:
    listing = json.dumps({"data": [{"name": "a:latest", "guid": GUID}, {"name": "b"}]})
    assert orphan.entry_guid(listing, "a") == GUID
    assert orphan.entry_guid(listing, "b") is None
    assert orphan.entry_guid("not json", "a") is None


def test_entry_guid_reads_the_repository_field_not_a_neighbour() -> None:
    """Review 6bb1e3c0.3: a GUID in another field of the entry is never the one the listing is asked for."""
    other = "11111111-2222-3333-4444-555555555555"
    entry = {"name": "a", "parentGuid": other, "tags": {"latest": {"repositoryGuid": GUID}}}
    assert orphan.entry_guid(json.dumps({"data": [entry]}), "a") == GUID
    assert (
        orphan.entry_guid(json.dumps({"data": [{"name": "a", "parentGuid": other}]}), "a") is None
    )


def test_a_planted_image_that_cannot_be_removed_fails_the_scenario(
    stack: FakeStack, tmp_path: pathlib.Path
) -> None:
    """Review 6bb1e3c0.1 and .2: settle()'s failed delete reaches the verdict."""
    stack.failing = ["repo", "delete"]
    verdict = _run(stack, tmp_path)
    assert verdict["ok"] is False
    assert "cleanup: repo delete" in verdict["detail"]


def test_an_unexpected_exception_from_the_check_still_settles_the_planted_image(
    stack: FakeStack, tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Review 9fd46437.1: an OSError out of the listing check must not skip settle()."""

    def boom(*_args: object) -> None:
        raise OSError("tempfile refused")

    monkeypatch.setattr(orphan, "_check_listing", boom)
    ctx = _ctx(stack, tmp_path)
    with pytest.raises(OSError, match="tempfile refused"):
        orphan.planted_orphan_is_named_by_tool_and_listing(ctx)
    assert stack.images == set(), "the image was left on the machine"

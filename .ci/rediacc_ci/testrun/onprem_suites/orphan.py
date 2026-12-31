"""The `orphan` suite: an orphan the daemon executor leaves behind is named by the ops tool and by the CLI listing (PLAN-rmcp-orphan-recovery.md, Design 5, box OR-OP1).

The scenario creates a repository through the daemon and then asks a SECOND CONFIG of the same machine, which has never heard of that repository. For that config the machine holds an image that the daemon made and no record names, which is the state of an orphan. Two things are required. `executor_orphans list --target onprem --sqlite <the stack's account database>` prints the daemon's `repo create` event for that repo name, and `rdc repo admin orphan list <machine> --executor-events <that output>`, asked with the second config, marks the image as executor-created.

THE SECOND CONFIG is a local one in a config home of its own (`<daemon home>/stranger`), made once with `config init`, `machine add` and `config ssh set`, the commands with which the stack enrolls its own config. The home has to be its own: the listing reads every config of its home, and one that names the image protects it. No record is edited or dropped, so an AI agent can run the scenario from start to end. The config that made the repository keeps its record, and the cleanup deletes the repository through it.

THE GUID. The audit schema carries no GUID, so a real event joins the image on its repo name only after the GUID is known. The scenario reads the GUID from the entry in the config that made the repository and writes it into the events file it hands the listing, which is the step a sweep performs from a host-side image list. The tool's own output must still name the repo, so a missing event fails the scenario.

The scenario needs the machines of a `--machines vm` stack and runs against the stack only.
"""

from __future__ import annotations

import json
import pathlib
import re
import secrets
import sys
import tempfile
from typing import TYPE_CHECKING

from rediacc_ci.testrun.onprem_suites import Result, cli_data, failed, passed, said, scenario

if TYPE_CHECKING:
    import subprocess

    from rediacc_ci.testrun.onprem_scenarios import Context

REPO_SIZE = "1G"
GUID_RE = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
EXECUTOR_REASON = "executor"


def _daemon(ctx: Context) -> dict:
    return {"token": ctx.token("caller"), "proxy": ctx.value("ONPREM_DAEMON_URL")}


def stranger_home(ctx: Context) -> str:
    """The config home of the second config, which knows the machine and none of its repositories; made on first use."""
    home = pathlib.Path(ctx.value("ONPREM_DAEMON_HOME")) / "stranger"
    marker = home / ".ready"
    if marker.exists():
        return str(home)
    home.mkdir(parents=True, exist_ok=True)
    for step in (
        ("config", "init", ctx.config_name()),
        (
            "machine",
            "add",
            ctx.value("ONPREM_MACHINE_NAME"),
            "--ip",
            ctx.value("ONPREM_MACHINE_IP"),
            "--user",
            ctx.value("ONPREM_MACHINE_USER"),
            "--port",
            ctx.value("ONPREM_MACHINE_PORT"),
        ),
        ("config", "ssh", "set", "--key", ctx.value("ONPREM_MACHINE_KEY")),
    ):
        done = ctx.rdc(*step, home=str(home))
        if done.returncode != 0:
            raise RuntimeError(
                "making the second config (%s) exited %d: %s"
                % (" ".join(step[:2]), done.returncode, said(done))
            )
    marker.write_text("1\n", encoding="utf-8")
    return str(home)


def _guid_fields(entry: dict) -> list[str]:
    """The GUIDs an entry names in the fields that carry a repository's own: `guid`, then each tag's `repositoryGuid` (the `latest` tag first). A GUID in any other field (a parent, a neighbour) is not read."""
    found = [entry.get("guid")]
    tags = entry.get("tags")
    if isinstance(tags, dict):
        for tag in sorted(tags, key=lambda t: t != "latest"):
            body = tags[tag]
            found.append(body.get("repositoryGuid") if isinstance(body, dict) else None)
    return [g for g in found if isinstance(g, str) and GUID_RE.fullmatch(g)]


def entry_guid(listing: str, name: str) -> str | None:
    """The GUID of repository `name` in `rdc --output json repo list --machine <machine>`: the first one `_guid_fields` reads from its entry, None when the listing names none or is no envelope."""
    try:
        entries = cli_data(listing)
    except ValueError:
        return None
    for entry in entries if isinstance(entries, list) else []:
        if isinstance(entry, dict) and entry.get("name") in {name, "%s:latest" % name}:
            guids = _guid_fields(entry)
            return guids[0] if guids else None
    return None


def _no_guid(listed: subprocess.CompletedProcess[str], name: str) -> str:
    """Why the listing gave no GUID: a listing that is no envelope is named as that, never as a missing GUID."""
    if listed.returncode == 0:
        try:
            cli_data(listed.stdout)
        except ValueError as exc:
            return "setup: unreadable repo listing: %s" % exc
    return "setup: no GUID in the config entry of %s" % name


def tool_events(ctx: Context) -> tuple[list[dict], str]:
    """The `executor_orphans list --target onprem --json` lines read from the stack's account database, and its stderr."""
    done = ctx.exec(
        [
            sys.executable,
            "-m",
            "rediacc_ci.ops.executor_orphans",
            "list",
            "--target",
            "onprem",
            "--sqlite",
            ctx.value("ONPREM_ACCOUNT_SQLITE"),
            "--json",
        ],
        env={"PYTHONPATH": str(ctx.root / ".ci"), "PATH": "/usr/bin:/bin:/usr/local/bin"},
    )
    if done.returncode != 0:
        raise RuntimeError("executor_orphans exited %d: %s" % (done.returncode, said(done)))
    return [json.loads(line) for line in done.stdout.splitlines() if line.strip()], done.stderr


def named_by_tool(events: list[dict], name: str) -> dict | None:
    return next((e for e in events if e.get("repo") == name), None)


def listing_marks(ctx: Context, home: str, events_file: pathlib.Path, guid: str) -> str | None:
    """The reason that the listing of the config in `home` gives for `guid` when it is an executor orphan, or None; raises when the listing itself fails."""
    done = ctx.rdc(
        "--output",
        "json",
        "repo",
        "admin",
        "orphan",
        "list",
        ctx.value("ONPREM_MACHINE_NAME"),
        "--executor-events",
        str(events_file),
        home=home,
    )
    if done.returncode != 0:
        raise RuntimeError("repo admin orphan list exited %d: %s" % (done.returncode, said(done)))
    rows = cli_data(done.stdout)
    for row in rows if isinstance(rows, list) else []:
        if str(row.get("guid", "")).lower() == guid and row.get("verdict") == "orphaned":
            reason = str(row.get("reason", ""))
            return reason if EXECUTOR_REASON in reason else None
    return None


def settle(ctx: Context, name: str) -> str:
    """Delete the repository through the config that made it, its disk included. Returns "" when the delete exited 0, else the failure text the scenario puts in its verdict."""
    done = ctx.rdc(
        "repo",
        "delete",
        "%s@%s" % (name, ctx.value("ONPREM_MACHINE_NAME")),
        "--now",
        "--yes",
    )
    if done.returncode != 0:
        return "cleanup: repo delete %s exited %d: %s" % (name, done.returncode, said(done))
    return ""


@scenario("orphan", "planted_orphan_is_named_by_tool_and_listing", needs_engine=True)
def planted_orphan_is_named_by_tool_and_listing(ctx: Context) -> Result:
    name = "orph-%s" % secrets.token_hex(3)
    machine = ctx.value("ONPREM_MACHINE_NAME")
    home = stranger_home(ctx)  # before the create, so that a failure here leaves nothing behind
    made = ctx.rdc(
        "repo", "create", name, "--machine", machine, "--size", REPO_SIZE, **_daemon(ctx)
    )
    if made.returncode != 0:
        return failed(
            "setup: repo create exited %d: %s" % (made.returncode, said(made)), made.returncode
        )
    try:
        result = _judge(ctx, home, name)
    except BaseException:
        settle(ctx, name)  # whatever escapes the check, the repository must not outlive it
        raise
    leftover = settle(ctx, name)
    if leftover:
        return failed(
            "%s; %s" % (result.detail, leftover) if not result.ok else leftover, result.code
        )
    return result


def _judge(ctx: Context, home: str, name: str) -> Result:
    """Read the GUID from the config that made `name`, then require both answers for it."""
    listed = ctx.rdc(
        "--output", "json", "repo", "list", "--machine", ctx.value("ONPREM_MACHINE_NAME")
    )
    guid = entry_guid(listed.stdout, name) if listed.returncode == 0 else None
    if guid is None:
        return failed(_no_guid(listed, name), listed.returncode)
    return _check_listing(ctx, home, name, guid)


def _check_listing(ctx: Context, home: str, name: str, guid: str) -> Result:
    """The two requirements of the scenario on the image `guid`, made as `name` and unknown to the config in `home`."""
    try:
        events, _ = tool_events(ctx)
        event = named_by_tool(events, name)
        if event is None:
            return failed(
                "executor_orphans did not name %s among %d event(s)" % (name, len(events)), 0
            )
        with tempfile.TemporaryDirectory() as scratch:
            events_file = pathlib.Path(scratch) / "events.jsonl"
            events_file.write_text(json.dumps({**event, "guid": guid}) + "\n", encoding="utf-8")
            reason = listing_marks(ctx, home, events_file, guid)
        if reason is None:
            return failed("the listing did not mark %s as an executor orphan" % guid, 0)
        return passed(reason)
    except (RuntimeError, ValueError) as exc:
        return failed(str(exc), None)

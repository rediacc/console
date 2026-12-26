"""./run.sh advisory: look at the public lists of security holes, work each new one off, and draft entries.

    ./run.sh advisory look [--all] [--json]                 what is open, newest state; ends by recording that somebody looked
    ./run.sh advisory show <CVE>                            one hole in full
    ./run.sh advisory tick <CVE> --not-affected "<because>" no entry is needed, and why (a public line)
    ./run.sh advisory tick <CVE> --drafted <RDC id>         an entry on the server already covers it
    ./run.sh advisory draft <CVE>                           write the draft file to fill
    ./run.sh advisory draft <CVE> --submit                  check the file, create the draft on the server, tick the hole
    ./run.sh advisory review <RDC id> --containers <file>   write the pack a second AI judges
    ./run.sh advisory approve <RDC id> --second-ai <file>   compare its answer; record the approval when nothing differs
    ./run.sh advisory approve <RDC id> --operator ASKED:<minute>   record the operator's yes
    ./run.sh advisory status [--json]                       when somebody last looked; records no look

Every form takes `--region eu|us|asia|bench` (default eu). A bench run keeps its decisions out of the repository. Design: agent/plans/PLAN-advisory-watch.md.

A look counts as soon as it ends, also when it found something: what the check guards is that somebody looks. When a list is not read up to the last 24 hours, the look says NOT COMPLETE and names it, because a hole may be missing.

Nothing here publishes. An approval is a line in the decisions file; publishing stays an elevated step of its own.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import TYPE_CHECKING, Any

from rediacc_ci import log, paths
from rediacc_ci.advisory_watch import approve, decisions, draft, foreign, memory, server
from rediacc_ci.feedback import client, triage
from rediacc_ci.release import local_gates

if TYPE_CHECKING:
    from collections.abc import Callable, Mapping, Sequence

SELF = "rediacc_ci.advisory_watch.cli"
COMMAND = "./run.sh advisory"
ROWS = 8
# A decision the server knows and this tree's file does not is another tree's, on its way. After this long the line is not coming, and the item is open again.
ELSEWHERE = timedelta(days=7)
WRITES = ("look", "tick", "draft")


def _now() -> datetime:
    return datetime.now(UTC)


def _stamp(at: datetime) -> str:
    return at.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def _minute(at: datetime) -> str:
    return at.astimezone(UTC).strftime("%Y-%m-%d %H:%MZ")


def _hours(since: datetime, now: datetime) -> int:
    return max(0, int((now - since).total_seconds() // 3600))


def _by() -> str:
    session = (os.environ.get("CLAUDE_CODE_SESSION_ID") or "")[:8]
    return "session " + session if session.isalnum() else "a person"


def cache_file(kind: str, name: str) -> Path:
    return paths.from_root(".ci", "cache", "advisory-watch", kind, name + ".json")


def _write_json(path: Path, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2, ensure_ascii=True) + "\n", encoding="ascii")


def _read_json(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise server.WatchError(
            "%s cannot be read as JSON (%s)" % (path, type(exc).__name__), rc=2
        ) from None


# ---- the look ------------------------------------------------------------------------------------


def sort_items(
    report: Mapping[str, Any], rows: list[dict[str, Any]]
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]]]:
    """(open, decided here, decided in another tree)."""
    newest = decisions.by_item(rows)
    now = memory.instant(report["now"])
    still_open, here, elsewhere = [], [], []
    for item in report["items"]:
        settled = item["settled"]
        if decisions.holds(newest.get(item["item"]), item):
            here.append(item)
        elif (
            settled
            and (settled["kev"] or item["kevDateAdded"] is None)
            and now - memory.instant(settled["at"]) < ELSEWHERE
        ):
            elsewhere.append(item)
        else:
            still_open.append(item)
    return still_open, here, elsewhere


def fixed_text(item: Mapping[str, Any], limit: int | None = 4) -> str:
    parts = []
    for name, versions in approve.fixed_of(item["affected"]).items():
        parts.append("%s: %s" % (name, "fixed in " + ", ".join(versions) if versions else "no fix"))
    more = len(parts) - limit if limit is not None and len(parts) > limit else 0
    return "; ".join(parts[:limit]) + ("; %d more" % more if more else "")


def head_line(item: Mapping[str, Any], report: Mapping[str, Any]) -> str:
    now, last = memory.instant(report["now"]), report["lastLook"]
    marks = [foreign.vuln_id(item["item"])]
    marks.append(foreign.word(item["severity"]) if item["severity"] else "severity unknown")
    if item["kevDateAdded"]:
        marks.append("EXPLOITED (KEV since %s)" % foreign.date(item["kevDateAdded"]))
    marks.append(", ".join(foreign.word(c) for c in item["components"]))
    if last:
        shown = memory.instant(last["snapshotAt"])
        if memory.instant(item["firstSeenAt"]) > shown:
            marks.append("NEW")
        elif item["urgentSince"] and memory.instant(item["urgentSince"]) > shown:
            marks.append("NEWLY URGENT")
    entry = item["entry"]
    marks.append(
        "entry %s (%s)" % (foreign.cut(entry["id"], 20), foreign.word(entry["state"]))
        if entry
        else "no entry"
    )
    if item["urgentSince"]:
        marks.append("waits %d h" % _hours(memory.instant(item["urgentSince"]), now))
    return ("URGENT  " if item["urgent"] else "        ") + "  ".join(marks)


def list_name(source: Mapping[str, Any]) -> str:
    return "CISA KEV" if source["source"] == "kev" else "OSV " + foreign.release(source["scope"])


def list_line(source: Mapping[str, Any]) -> str:
    position = source["position"]
    text = "read up to %s" % foreign.date(position)[:16].replace("T", " ") if position else "empty"
    if source["source"] == "kev" and position:
        text = "newest entry %s" % foreign.date(position)[:10]
    behind = source["behindHours"]
    if behind is not None:
        text += ", %d h behind" % behind
    if source["lastError"]:
        text += ", last fetch FAILED"
    return "  %-12s %s%s" % (list_name(source), text, ": NOT READ YET" if source["notRead"] else "")


def look_text(
    report: Mapping[str, Any], rows: list[dict[str, Any]], show_all: bool, region: str
) -> str:
    still_open, here, elsewhere = sort_items(report, rows)
    now, last = memory.instant(report["now"]), report["lastLook"]
    unread = [s for s in report["sources"] if s["notRead"]]
    out = [
        "Advisory watch %s, %s. %s"
        % (
            region,
            _minute(now),
            "Last look %s, %d h ago."
            % (
                _minute(memory.instant(last["endedAt"])),
                _hours(memory.instant(last["endedAt"]), now),
            )
            if last
            else "Nobody has looked yet.",
        )
    ]
    if unread:
        out.append("NOT COMPLETE: a hole may be missing below, silence here is no sign of safety.")
    out += [list_line(s) for s in report["sources"]]
    if unread and report["kevUnmatched"]:
        ids = [foreign.vuln_id(i) for i in report["kevUnmatched"][:8]]
        out.append(
            "  New on the KEV list, component unknown until the lists are read: %s%s"
            % (", ".join(ids), " ..." if len(report["kevUnmatched"]) > 8 else "")
        )
    out.append("")
    urgent = sum(1 for i in still_open if i["urgent"])
    out.append(
        "%d open, %d of them urgent. Decided: %d%s. Holes published since %s."
        % (
            len(still_open),
            urgent,
            len(here),
            ", %d more in another tree" % len(elsewhere) if elsewhere else "",
            foreign.date(report["startDate"]),
        )
    )
    shown = still_open if show_all else still_open[:ROWS]
    if shown:
        out += [foreign.NOTICE, ""]
    for item in shown:
        out.append(head_line(item, report))
        out.append("        " + (fixed_text(item) or "no version range stated"))
        text = foreign.quote(item["summary"], foreign.SUMMARY_MAX, foreign.link(item["item"]))
        out.append(foreign.MARK + text)
    if len(still_open) > len(shown):
        out.append("%d more: %s look --all" % (len(still_open) - len(shown), COMMAND))
    if still_open:
        out += [
            "",
            "Work each one off: %s show <CVE>, then" % COMMAND,
            '  %s tick <CVE> --not-affected "<because>"   or   %s draft <CVE>' % (COMMAND, COMMAND),
        ]
    return "\n".join(out)


def item_json(item: Mapping[str, Any]) -> dict[str, Any]:
    """An item for a program: matched fields, and the one foreign text under a name that says so."""
    return {
        "item": foreign.vuln_id(item["item"]),
        "severity": item["severity"] and foreign.word(item["severity"]),
        "kevDateAdded": item["kevDateAdded"] and foreign.date(item["kevDateAdded"]),
        "urgent": [foreign.word(u) for u in item["urgent"]],
        "urgentSince": item["urgentSince"] and foreign.date(item["urgentSince"]),
        "components": [foreign.word(c) for c in item["components"]],
        "fixed": approve.fixed_of(item["affected"]),
        "sources": [foreign.link(s) for s in item["sourceIds"]],
        "entry": item["entry"]
        and {
            "id": foreign.cut(item["entry"]["id"], 20),
            "state": foreign.word(item["entry"]["state"]),
        },
        "foreign": foreign.quote(item["summary"], foreign.SUMMARY_MAX, foreign.link(item["item"])),
    }


def look(opts: argparse.Namespace, watch: server.Watch) -> int:
    rows = decisions.read(decisions.path_for(opts.region))
    report = watch.report()
    still_open, here, _ = sort_items(report, rows)
    unread = [list_name(s) for s in report["sources"] if s["notRead"]]
    if opts.json:
        doc = {
            "notice": foreign.NOTICE,
            "complete": not unread,
            "notRead": unread,
            "open": [item_json(i) for i in still_open],
            "decided": len(here),
        }
        print(json.dumps(doc, indent=2, ensure_ascii=True))
    else:
        print(look_text(report, rows, opts.all, opts.region))
    # A decision whose mark never reached the server (it was unreachable at the tick) is sent now, before the look ends.
    newest = decisions.by_item(rows)
    unsent = [newest[i["item"]] for i in here if _unsent(newest[i["item"]], i["settled"])]
    if unsent:
        watch.settle(unsent)
    ended = watch.end_look(
        report["now"], len(still_open), sum(1 for i in still_open if i["urgent"])
    )
    memory.remember(opts.region, str(ended["endedAt"]))
    if not opts.json:
        said = "Look recorded %s." % _minute(memory.instant(ended["endedAt"]))
        if unread:
            said += " It is NOT COMPLETE: %s not read yet." % ", ".join(unread)
        print("\n" + said)
    return 0


def _unsent(row: Mapping[str, Any], settled: Mapping[str, Any] | None) -> bool:
    return settled is None or settled["kev"] != row["kev"] or settled["verdict"] != row["verdict"]


def show(opts: argparse.Namespace, watch: server.Watch) -> int:
    item = watch.item(opts.item)
    link = foreign.link(item["item"])
    print(foreign.NOTICE)
    print(
        "%s  %s"
        % (
            foreign.vuln_id(item["item"]),
            foreign.word(item["severity"]) if item["severity"] else "severity unknown",
        )
    )
    if item["kevDateAdded"]:
        print("On the CISA list of exploited holes since %s" % foreign.date(item["kevDateAdded"]))
    print(
        "Published %s"
        % (foreign.date(item["publishedAt"])[:10] if item["publishedAt"] else "unknown")
    )
    for name, versions in approve.fixed_of(item["affected"]).items():
        print("  %-28s %s" % (name, "fixed in " + ", ".join(versions) if versions else "no fix"))
    for source in item["sourceIds"]:
        print("  source: %s" % foreign.link(source))
    if item["entry"]:
        print(
            "Entry: %s (%s)"
            % (foreign.cut(item["entry"]["id"], 20), foreign.word(item["entry"]["state"]))
        )
    print("\n".join(foreign.lines(item["summary"], foreign.DETAIL_MAX, link)))
    return 0


# ---- decisions -----------------------------------------------------------------------------------


def _record(opts: argparse.Namespace, watch: server.Watch, row: dict[str, Any]) -> None:
    path = decisions.path_for(opts.region)
    decisions.append(path, row)
    print("Written to %s; commit it with the work it belongs to." % path)
    try:
        watch.settle([row])
    except (server.WatchError, client.root_login.RootLoginError) as exc:
        log.warn(
            "The server was not told (%s). The next look sends it." % foreign.cut(str(exc), 200)
        )


def tick(opts: argparse.Namespace, watch: server.Watch) -> int:
    if opts.not_affected is not None:
        problems = decisions.reason_problems(opts.not_affected)
        if problems:
            raise server.WatchError(
                "The reason goes into a public file and holds: %s. Name only the hole, the component, "
                "versions and why." % "; ".join(problems),
                rc=2,
            )
    item = watch.item(opts.item)
    row = {
        "at": _stamp(_now()),
        "by": _by(),
        "item": item["item"],
        "kev": item["kevDateAdded"] is not None,
    }
    if opts.not_affected is not None:
        row |= {"verdict": decisions.NOT_AFFECTED, "because": opts.not_affected}
    else:
        entry = item["entry"]
        if not entry or entry["id"] != opts.drafted:
            raise server.WatchError(
                "no entry %s on the server names %s in its sourceIds" % (opts.drafted, item["item"])
            )
        row |= {"verdict": decisions.DRAFT, "entry": opts.drafted}
    _record(opts, watch, row)
    return 0


def draft_entry(opts: argparse.Namespace, watch: server.Watch) -> int:
    item = watch.item(opts.item)
    path = cache_file("drafts", item["item"])
    if not opts.submit:
        if path.exists():
            raise server.WatchError("%s exists already; fill it or remove it" % path)
        body, left_out = draft.skeleton(item)
        _write_json(path, body)
        print(foreign.NOTICE)
        print(
            "\n".join(
                foreign.lines(item["summary"], foreign.DETAIL_MAX, foreign.link(item["item"]))
            )
        )
        for line in left_out:
            print("Left out: %s" % line)
        print("Draft file: %s" % path)
        print(
            "Write title, summary and fixPrompt in own words, check severity and the probes, then"
        )
        print("  %s draft %s --submit" % (COMMAND, item["item"]))
        return 0
    if item["entry"] and item["entry"]["state"] != "withdrawn":
        raise server.WatchError(
            "%s already covers it; use tick --drafted" % foreign.cut(item["entry"]["id"], 20)
        )
    body = _read_json(path)
    problems = draft.problems(body, item) if isinstance(body, dict) else ["it is no JSON object"]
    if problems:
        raise server.WatchError("%s is not ready:\n  - %s" % (path, "\n  - ".join(problems)))
    entry = watch.create(body)
    ident = entry.get("id")
    if not isinstance(ident, str) or not decisions.ENTRY.fullmatch(ident):
        raise server.WatchError("the server created a draft and named no entry id")
    print("Draft %s created. It is not published." % ident)
    _record(
        opts,
        watch,
        {
            "at": _stamp(_now()),
            "by": _by(),
            "item": item["item"],
            "kev": item["kevDateAdded"] is not None,
            "verdict": decisions.DRAFT,
            "entry": ident,
        },
    )
    return 0


# ---- approval ------------------------------------------------------------------------------------


def _entry_and_items(
    watch: server.Watch, ident: str
) -> tuple[dict[str, Any], list[dict[str, Any]], list[str]]:
    """The draft, every hole its `sourceIds` name, and the ids no stored record ties to a hole.

    An id among the records of a hole already found is another name of it. Every other id is a hole of its own, so it is judged and not skipped (review 3f234bbb.1). CVE ids go first, since the server files a record under its CVE.
    """
    entry = watch.entry(ident)
    if entry["state"] != "draft":
        raise server.WatchError("%s is %s, not a draft" % (ident, foreign.word(entry["state"])))
    items: list[dict[str, Any]] = []
    unknown: list[str] = []
    for source in sorted(entry["body"]["sourceIds"], key=lambda i: not i.startswith("CVE-")):
        if any(source == i["item"] or source in i["sourceIds"] for i in items):
            continue
        found = watch.find(source)
        if found is None:
            unknown.append(foreign.vuln_id(source))
        else:
            items.append(found)
    return entry, items, unknown


def review(opts: argparse.Namespace, watch: server.Watch) -> int:
    containers = _read_json(Path(opts.containers))
    problems = approve.container_problems(containers)
    if problems:
        raise server.WatchError("the container test proves nothing: " + "; ".join(problems))
    _, items, _ = _entry_and_items(watch, opts.entry)
    if not items:
        raise server.WatchError("no stored record names a hole of %s" % opts.entry)
    path = cache_file("review", opts.entry)
    _write_json(path, approve.pack(items, containers))
    print("Pack for the second AI: %s" % path)
    print("Give it this file and nothing else, save its JSON answer, then")
    print("  %s approve %s --second-ai <answer file>" % (COMMAND, opts.entry))
    return 0


def approve_entry(opts: argparse.Namespace, watch: server.Watch) -> int:
    entry, items, unknown = _entry_and_items(watch, opts.entry)
    asked = None
    if opts.second_ai:
        reasons = [
            "%s is not on the KEV list" % i["item"] for i in items if i["kevDateAdded"] is None
        ]
        reasons += ["no stored record ties %s to a hole of this entry" % i for i in unknown]
        reasons += approve.differences(
            entry, _read_json(cache_file("review", opts.entry)), _read_json(Path(opts.second_ai))
        )
        if reasons:
            print("NOT approved: the operator's yes is needed for %s." % opts.entry)
            for reason in reasons:
                print("  - " + reason)
            print(
                "Ask the operator, then %s approve %s --operator ASKED:<minute>"
                % (COMMAND, opts.entry)
            )
            return 1
    else:
        asked = opts.operator
        if not local_gates.ASKED_RE.fullmatch(asked):
            raise server.WatchError("%s is no ASKED:<YYYY-MM-DDTHH:MM>Z" % ascii(asked), rc=2)
        if not local_gates.transcript_proof(os.environ.get(local_gates.TRANSCRIPT_ENV))(asked):
            raise server.WatchError(
                "%s matches no answered question in the transcript ($%s); nothing is recorded"
                % (asked, local_gates.TRANSCRIPT_ENV)
            )
    row = {
        "at": _stamp(_now()),
        "by": _by(),
        "verdict": decisions.APPROVED,
        "entry": opts.entry,
        "draft": approve.draft_hash(entry),
        "decided": "operator" if asked else "second-ai",
        "asked": asked,
    }
    path = decisions.path_for(opts.region)
    decisions.append(path, row)
    print("Approved by %s, written to %s." % ("the operator" if asked else "the second AI", path))
    print(
        "Not published. Publishing is its own elevated step, for the draft with hash %s."
        % row["draft"][:12]
    )
    return 0


def status(opts: argparse.Namespace, watch: server.Watch) -> int:
    answer = watch.status()
    last = answer["lastLook"]
    if last:
        memory.remember(opts.region, str(last["endedAt"]))
    if opts.json:
        fields = {
            "now": _stamp(memory.instant(answer["now"])),
            "startDate": foreign.date(answer["startDate"]),
            "endedAt": _stamp(memory.instant(last["endedAt"])) if last else None,
        }
        print(json.dumps(fields))
        return 0
    if last:
        ended = memory.instant(last["endedAt"])
        hours = _hours(ended, memory.instant(answer["now"]))
        print(
            "Last look %s, %d h ago: %d open, %d urgent."
            % (_minute(ended), hours, int(last["openItems"]), int(last["urgentItems"]))
        )
    else:
        print("Nobody has looked yet; the watch starts on %s." % foreign.date(answer["startDate"]))
    return 0


# ---- the command line ----------------------------------------------------------------------------


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog=COMMAND, add_help=False)
    sub = parser.add_subparsers(dest="verb", required=True)

    def verb(name: str, run: Callable[..., int]) -> argparse.ArgumentParser:
        p = sub.add_parser(name)
        p.add_argument("--region", choices=client.REGIONS, default=memory.DEFAULT_REGION)
        p.set_defaults(run=run)
        return p

    p = verb("look", look)
    p.add_argument("--all", action="store_true")
    p.add_argument("--json", action="store_true")
    verb("status", status).add_argument("--json", action="store_true")
    verb("show", show).add_argument("item")
    p = verb("tick", tick)
    p.add_argument("item")
    how = p.add_mutually_exclusive_group(required=True)
    how.add_argument("--not-affected", metavar="BECAUSE")
    how.add_argument("--drafted", metavar="RDC")
    p = verb("draft", draft_entry)
    p.add_argument("item")
    p.add_argument("--submit", action="store_true")
    p = verb("review", review)
    p.add_argument("entry")
    p.add_argument("--containers", required=True)
    p = verb("approve", approve_entry)
    p.add_argument("entry")
    who = p.add_mutually_exclusive_group(required=True)
    who.add_argument("--second-ai", metavar="FILE")
    who.add_argument("--operator", metavar="ASKED")
    return parser


def run(argv: Sequence[str], open_watch: Callable[[str, bool], server.Watch]) -> int:
    """One command against the session `open_watch(region, write)` opens."""
    opts = _parser().parse_args(list(argv))
    entry = getattr(opts, "entry", None) or getattr(opts, "drafted", None)
    try:
        if entry and not decisions.ENTRY.fullmatch(entry):
            raise server.WatchError("%s is no entry id (RDC-<year>-<number>)" % ascii(entry), rc=2)
        return opts.run(opts, open_watch(opts.region, opts.verb in WRITES))
    except (
        server.WatchError,
        decisions.DecisionError,
        client.root_login.RootLoginError,
        ValueError,
    ) as exc:
        log.error(str(exc))
        return getattr(exc, "rc", 1) or 1


def main(argv: Sequence[str] | None = None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if not args or args[0] in ("-h", "--help", "help"):
        print((__doc__ or "").strip())
        return 0
    opts = _parser().parse_args(args)
    try:
        rebound = triage.reexec_under_profile(
            args, client.profile_for(opts.region), os.environ, triage._subprocess_runner, SELF
        )
    except client.FeedbackError as exc:
        log.error(str(exc))
        return exc.rc
    return run(args, server.open_watch) if rebound is None else rebound


if __name__ == "__main__":
    sys.exit(main())

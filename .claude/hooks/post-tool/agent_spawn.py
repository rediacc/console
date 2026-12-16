#!/usr/bin/env python3
"""PostToolUse (every tool): track a spawned agent in the worklist the moment its Agent or Task call returns, and renew that lease on a SendMessage to it (bookkeeping rails, rail 1).

The decision is `wl_spawntrack` (pure); this member loads the store, appends the events in ONE `append_events` call and prints one `spawn-track: <agent> -> #<item>` context line.

CHEAP EXIT FIRST. Every tool other than Agent, Task and SendMessage leaves before any import of the Stop modules.

THE ISOLATION ROW. Every spawn also appends its `wl_spawntrack.isolation_record` row (whether it was started with `isolation: "worktree"`, and its tree) before the store is touched, so `block_isolated_resume` can judge a later SendMessage to it. A row that cannot be written does not stop the tracking: the member still tracks, then exits 1 naming the failure.

LOUD ON A MISSING ID. An Agent or Task payload without `tool_response.agentId` exits 1 with one named stderr line, which the lifecycle runner surfaces as a non-blocking error: a silent exit would put back the untracked spawns this member exists to end. The Stop hook's `roster-unleased` check stays the backstop.
"""

import importlib.util
import json
import os
import pathlib
import sys

HOOKS = pathlib.Path(__file__).resolve().parents[1]
SPAWN_TOOLS = ("Agent", "Task")
SEND_TOOL = "SendMessage"
NAME = "agent_spawn"


def _load_syspath():
    """The canonical `.claude` hop, loaded BY PATH (see commit_remind.py)."""
    hop_file = HOOKS.parent / "rediacc_hooks" / "syspath.py"
    spec = importlib.util.spec_from_file_location("rediacc_hooks_syspath", hop_file)
    if spec is None or spec.loader is None:
        raise ImportError("no loadable %s" % hop_file)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def render(text):
    return (
        json.dumps(
            {"hookSpecificOutput": {"hookEventName": "PostToolUse", "additionalContext": text}}
        )
        + "\n"
    )


def track(doc, problems=None):
    """The context line for this payload, or "". Raises wl_spawntrack.MissingAgentIdError for a spawn payload without an agent id. A failed isolation-row write is appended to `problems`."""
    syspath = _load_syspath()
    syspath.on_sys_path(syspath.STOP_DIR)
    import wl_core as C
    import wl_spawntrack as ST
    import wl_store as S

    session = str(doc.get("session_id") or "")
    me8 = session[:8]
    tool = doc.get("tool_name")
    if tool in SPAWN_TOOLS:
        # The id is read before the store, so a payload without one fails the same way with or without a store.
        aid = ST.agent_id(doc)
        try:
            ST.record_isolation(C.project_root(C.project_start(doc)), ST.isolation_record(doc))
        except OSError as exc:
            if problems is not None:
                problems.append("isolation row not written: %s: %s" % (type(exc).__name__, exc))
    worklist = C.worklist_for(C.project_start(doc))
    items = S.load(worklist, sync=False).items
    if tool in SPAWN_TOOLS:
        events, rid = ST.spawn_events(
            doc, items, lambda r: C.owned_by_me(r.get("owner"), session), me8
        )
    else:
        events, rid = ST.resend_events(doc, items, me8)
        aid = str((doc.get("tool_input") or {}).get("to") or "")
    if events:
        S.append_events(worklist, events, root=C.project_root(C.project_start(doc)))
    if rid is None:
        return ""
    verb = "" if events else " (already tracked)"
    if tool == SEND_TOOL:
        verb = " (lease renewed)"
    return "spawn-track: %s -> #%s%s" % (aid, rid, verb)


def main(stdin=None, stdout=None, stderr=None):
    if os.environ.get("COMMIT_REVIEW_CHILD") or os.environ.get("STOPHOOK_CHILD"):
        return 0
    stdin = stdin or sys.stdin
    stdout = stdout or sys.stdout
    stderr = stderr or sys.stderr
    try:
        doc = json.loads(stdin.read() or "{}")
    except ValueError:
        return 0
    if not isinstance(doc, dict) or doc.get("tool_name") not in (*SPAWN_TOOLS, SEND_TOOL):
        return 0
    problems: list[str] = []
    try:
        text = track(doc, problems)
    except Exception as exc:
        stderr.write("%s: spawn not tracked: %s: %s\n" % (NAME, type(exc).__name__, exc))
        return 1
    if text:
        stdout.write(render(text))
    for problem in problems:
        stderr.write("%s: %s\n" % (NAME, problem))
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())

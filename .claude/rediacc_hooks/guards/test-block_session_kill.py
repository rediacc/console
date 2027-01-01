#!/usr/bin/env python3
"""Control harness for block_session_kill, both directions. The first row is the command that ended the desktop on 2026-12-26."""

import json
import pathlib
import sys

import _hookpath

from rediacc_hooks.guards import _harness

DISPATCH = str(pathlib.Path(__file__).resolve().parents[1] / "dispatch.py")
GUARD_ARGV = [sys.executable, DISPATCH, "block_session_kill"]

BLOCKED = [
    "kill 2413940 2439855 2>/dev/null; L=$(ps -o ppid= -p 2509153 | tr -d ' '); kill $L 2>/dev/null",
    "for p in 11 12; do g=$(ps -o ppid= -p $p | tr -d ' '); kill $g $p; done",
    "kill $(ps -o ppid= -p 7)",
    "ps -o ppid= -p 7 | xargs kill",
    "ps --format ppid= -p 7 | xargs -r kill -9",
    "/usr/bin/kill -9 -1",
    "kill -- -1",
    "kill 1",
    'kill "$PPID"',
    "bash -c 'kill -TERM -1'",
    "pkill node",
    "pkill -9 -x claude",
    "nohup bash -c 'pkill -f systemd'",
    "timeout 5 killall python3",
    "sudo pkill -u developer",
    "killall -u developer",
    "loginctl terminate-user developer",
    "systemctl --user exit",
    "systemctl --user stop tmux.service",
    "sudo systemctl stop user@1000.service",
    "tmux kill-server",
    "kill $(ps -eo ppid= -p 7)",
    "ps h -o ppid -p 7 | xargs kill",
    "pkill -f 'systemd --user'",
    "pkill -f 'systemd.*'",
    "pkill -f 'tmux new'",
    "pkill gnome",
    r"pkill '\<tmux'",
    "pkill 'mine('",
    r"pkill -f 'systemd[[:space:]]--user'",
    "pkill -f claude.*",
    "pkill -fu developer",
    "pkill -fudeveloper",
    "pkill -9u developer",
    "systemctl --user stop tmux",
    "systemctl --user stop 'tmux*'",
    "systemctl --user stop graphical-session",
    "sudo systemctl stop user@1000",
    "sudo systemctl stop 'user@*'",
    "tmux -f /dev/null kill-server",
]
ALLOWED = [
    "kill 2413940 2439855",
    "kill -9 2413940",
    "kill -1 2413940",
    "kill -0 1",
    "kill %1",
    "sleep 5 & kill $!",
    'S=$!; kill "$S"',
    "ps -o ppid= -p 7",
    "ps -o ppid= -p 7; kill 42",
    "ps -eo pid,ppid,args | grep mine; kill $S",
    "kill $(cat server.pid)",
    "pgrep -af n.sh",
    "pkill -f /tmp/mine/n.sh",
    "pkill -P 4242",
    "pkill -u developer -f /tmp/mine/n.sh",
    "pkill -TERM -f /tmp/mine/n.sh",
    "pkill -STOP -f /tmp/mine/n.sh",
    "pkill -fu developer /tmp/mine/n.sh",
    "pkill -f 'vitest run --maxWorkers=4 mine'",
    "tmux -L test kill-server",
    "tmux -Ltest kill-server",
    "systemctl --user stop my-run",
    "systemctl --user stop 'my-*'",
    "tmux kill-session -t 3",
    "systemctl --user stop my-run.scope",
    "systemctl --user restart rediacc-gitlab-mirror.timer",
    "systemctl status user@1000.service",
    "ssh host 'kill -9 -1; tmux kill-server'",
    "git commit -m 'never kill $(ps -o ppid= -p 7), nor kill -9 -1'",
    "grep -rn 'pkill node' docs",
]


def refused(cmd):
    p = _harness.run(
        GUARD_ARGV,
        input=json.dumps({"tool_input": {"command": cmd}}),
        capture_output=True,
        text=True,
        check=False,
    )
    return p.returncode, p.stderr


fails = 0
for want, rows in ((2, BLOCKED), (0, ALLOWED)):
    for cmd in rows:
        rc, err = refused(cmd)
        ok = rc == want and (want == 0 or "BLOCKED" in err)
        fails += not ok
        print("%-5s want=%d got=%d  %s" % ("ok" if ok else "FAIL", want, rc, cmd[:90]))

print("\nFAILURES: %d" % fails)
sys.exit(1 if fails else 0)

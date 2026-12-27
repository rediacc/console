"""`./run.sh side start|finish|resume|end|status`: a second AI session working one area in its own lease.

A side session is a `claude --dangerously-skip-permissions --chrome` run in a tmux window (the command is `claude_command` in `.ci/config/side-areas.json` when set). Every guard and commit hook runs there as in any session; `REDIACC_SIDE_SESSION=1` in its environment turns the Stop hook off for it alone, and `ONBOARD_NOTICE=off` the notice that lists the main session's open items, since those duties are the main session's (operator request 2026-12-27). Its own rules travel as a file: `start` cuts a lease, renders `.ci/config/side-sessions.template.md` (per-area build and check commands from `.ci/config/side-areas.json`) into `<lease git dir>/side/SIDE.md`, records the claim in `<git common dir>/rediacc-side-sessions.json`, opens the window at the lease and types the first prompt once Claude's prompt is ready. The rules file sits in the git dir so it never shows as untracked work, which would make the land queue set the lease aside.

`finish <name>` runs the landing's own check (`verify-changed.ts --changed`) in the lease, refuses a red floor or a dirty tree, queues the lease with `./run.sh worktree land --queue <id> --me <me>` and marks the claim `queued`: one side session holds exactly one lease for its whole life (operator order 2026-12-13), so the claim outlives the finish. `resume <name> --item <id>` holds the claimed lease out of the land queue (`worktree hold`), marks the claim `working` and prints the lease path; it never cuts a lease. `end <name>` drops the claim and refuses while the lease holds unlanded commits. `start` refuses a name that has a claim in any state. `status` lists the claims with their state, unlanded count, window and age.

A `queued` claim no longer holds its area: `claimed` and `overlapping` skip it, so the main session's writers may take the area again until `resume`.

`claimed(paths)` answers which side session's area holds any of `paths`, for the writer round and the plan-concurrency guard.
"""

from __future__ import annotations

import contextlib
import dataclasses
import datetime
import fcntl
import fnmatch
import importlib
import json
import os
import pathlib
import re
import shlex
import subprocess
import sys
import time
from typing import TYPE_CHECKING, Any

from rediacc_ci import paths
from rediacc_ci.dev import git_bounded, lease_snapshot

if TYPE_CHECKING:
    from collections.abc import Callable, Iterable

STORE_NAME = "rediacc-side-sessions.json"
TEMPLATE = ".ci/config/side-sessions.template.md"
AREAS = ".ci/config/side-areas.json"
NAME_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,31}$")
FLOOR = ["npx", "tsx", "scripts/ci-runner/verify-changed.ts", "--changed"]
# `finish` runs the floor in the lease's memory-capped heavy scope, as the rules file asks of every heavy command; the scope also sets REDIACC_LEASE_WEIGHTED, so a `./run.sh` a test spawns in the lease does not re-exec and print to stderr.
HEAVY = ["python3", ".ci/rediacc_ci/dev/lease_weight.py", "--heavy", "."]
CLAUDE = [
    "env",
    "REDIACC_SIDE_SESSION=1",
    "ONBOARD_NOTICE=off",
    "claude",
    "--dangerously-skip-permissions",
    "--chrome",
]
# Text Claude Code's input footer shows once the prompt takes keys; bypass mode labels the footer with the second.
READY_MARKS = ("? for shortcuts", "bypass permissions on")
READY_TIMEOUT_S = 90
FALLBACK = {
    "description": "",
    "install": ["npm ci && npm run install:natives"],
    "build": [],
    "check": [],
}
USAGE = (
    "usage: ./run.sh side start <name> <area-glob>... [--main <session>] [--me <prefix>] [--task <id>] [--no-tmux]\n"
    "       ./run.sh side finish <name>\n"
    "       ./run.sh side resume <name> --item <worklist id>\n"
    "       ./run.sh side end <name>\n"
    "       ./run.sh side status"
)
EXIT_USAGE = 2


def _err(text: str) -> None:
    print("side: %s" % text, file=sys.stderr)


# --------------------------------------------------------------------------- seams ---------------------------------------------------------------------------


def _run(argv: list[str], cwd: str | os.PathLike[str]) -> tuple[int, str]:
    done = subprocess.run(argv, cwd=cwd, capture_output=True, text=True, check=False)
    return done.returncode, done.stdout + done.stderr


def _tmux(argv: list[str]) -> tuple[int, str]:
    done = subprocess.run(["tmux", *argv], capture_output=True, text=True, check=False)
    return done.returncode, done.stdout


# Resolved on use, not imported: `worktree_lease` costs ~120 ms to import, and the plan-concurrency guard imports this module on every writer spawn for `overlapping` alone.
LEASE_MODULE = "rediacc_ci.dev.worktree_lease"


def _cut_lease(root: pathlib.Path, owner: str) -> pathlib.Path:
    worktree_lease = importlib.import_module(LEASE_MODULE)
    return pathlib.Path(worktree_lease.make_lease(root, owner=owner))


def _lease_records(root: pathlib.Path) -> dict[str, dict[str, Any]]:
    rc, out = _run(["./run.sh", "worktree", "leases", "--json"], root)
    if rc != 0:
        return {}
    try:
        rows = json.loads(out[out.index("[") :])
    except ValueError:
        return {}
    return {row.get("id", ""): row for row in rows if isinstance(row, dict)}


@dataclasses.dataclass(frozen=True)
class Seams:
    cut_lease: Callable[[pathlib.Path, str], pathlib.Path] = _cut_lease
    run: Callable[[list[str], Any], tuple[int, str]] = _run
    tmux: Callable[[list[str]], tuple[int, str]] = _tmux
    lease_records: Callable[[pathlib.Path], dict[str, dict[str, Any]]] = _lease_records
    now: Callable[[], datetime.datetime] = lambda: datetime.datetime.now(datetime.UTC)
    sleep: Callable[[float], None] = time.sleep
    in_tmux: Callable[[], bool] = lambda: bool(os.environ.get("TMUX"))


# --------------------------------------------------------------------------- the claim store ---------------------------------------------------------------------------


def _git_path(cwd: str | os.PathLike[str], flag: str) -> pathlib.Path:
    done = git_bounded.run(
        ["git", "-C", str(cwd), "rev-parse", flag], capture_output=True, text=True
    )
    if done.returncode:
        raise subprocess.CalledProcessError(done.returncode, done.args, done.stdout, done.stderr)
    out = done.stdout.strip()
    return pathlib.Path(cwd, out).resolve()


def store_path(root: str | os.PathLike[str]) -> pathlib.Path:
    """`<git common dir>/rediacc-side-sessions.json`. A main checkout's `.git` directory is the common dir, read with no git call (the plan-concurrency guard asks on every writer spawn); a lease's `.git` file goes through git."""
    dot = pathlib.Path(root) / ".git"
    if dot.is_dir():
        return dot.resolve() / STORE_NAME
    return _git_path(root, "--git-common-dir") / STORE_NAME


def load_claims(root: str | os.PathLike[str]) -> dict[str, dict[str, Any]]:
    path = store_path(root)
    try:
        data = json.loads(path.read_text())
    except FileNotFoundError:
        return {}
    return data if isinstance(data, dict) else {}


@contextlib.contextmanager
def _locked_claims(root: str | os.PathLike[str]):
    """The claims under an exclusive lock; what the block leaves in the dict is written back."""
    path = store_path(root)
    with open(path.with_suffix(".lock"), "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        claims = load_claims(root)
        yield claims
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(claims, indent=2, sort_keys=True) + "\n")
        os.replace(tmp, path)


def _covers(glob: str, path: str) -> bool:
    return fnmatch.fnmatchcase(path, glob) or path == glob.removesuffix("/**")


def _held(claims: dict[str, dict[str, Any]]) -> dict[str, dict[str, Any]]:
    """The claims that hold their area: every state but `queued`."""
    return {n: c for n, c in claims.items() if c.get("state", "working") != "queued"}


def claimed(
    paths_: Iterable[str],
    claims: dict[str, dict[str, Any]] | None = None,
    *,
    root: str | os.PathLike[str] | None = None,
) -> str | None:
    """The name of the side session whose area holds any of `paths_` (repo-relative), else None. With no `claims`, the store of `root` (default: this checkout) is read."""
    if claims is None:
        claims = load_claims(root if root is not None else paths.repo_root())
    wanted = list(paths_)
    claims = _held(claims)
    for name in sorted(claims):
        globs = claims[name].get("areas", [])
        if any(_covers(glob, path) for glob in globs for path in wanted):
            return name
    return None


def _probe(glob: str) -> str:
    """A concrete path inside `glob`, to ask whether another glob covers it."""
    return glob.replace("**", "x").replace("*", "x").replace("?", "x")


def overlapping(
    areas: Iterable[str],
    claims: dict[str, dict[str, Any]] | None = None,
    *,
    root: str | os.PathLike[str] | None = None,
) -> str | None:
    """The name of the side session whose area overlaps any of the globs `areas` (either side covering the other), else None: `claimed` for an `Owns:` list rather than paths."""
    if claims is None:
        claims = load_claims(root if root is not None else paths.repo_root())
    areas = list(areas)
    claims = _held(claims)
    probes = [_probe(a) for a in areas]
    hit = claimed(probes, claims)
    if hit:
        return hit
    for name in sorted(claims):
        theirs = [_probe(g) for g in claims[name].get("areas", [])]
        if claimed(theirs, {"x": {"areas": areas}}):
            return name
    return None


# --------------------------------------------------------------------------- the rules file ---------------------------------------------------------------------------


def _area_entry(config: dict[str, Any], glob: str) -> dict[str, Any]:
    areas = config.get("areas", {}) if isinstance(config, dict) else {}
    if glob in areas:
        return areas[glob]
    probe = _probe(glob)
    for key in areas:
        if _covers(key, probe):
            return areas[key]
    return config.get("fallback", FALLBACK) if isinstance(config, dict) else FALLBACK


def area_block(config: dict[str, Any], glob: str) -> str:
    """The "Building and checking" block for one area glob; an area with no entry gets the fallback: the lease install plus the landing's check."""
    entry = _area_entry(config, glob)
    floor = " ".join(FLOOR)
    checks = [cmd for cmd in entry.get("check", []) if cmd != floor] + [floor]
    lines = ["### `%s`" % glob, ""]
    for label, cmds in (
        ("Install once in the lease", entry.get("install", [])),
        ("Build", entry.get("build", [])),
        ("Check", checks),
    ):
        lines.extend("- %s: `%s`" % (label, cmd) for cmd in cmds)
    lines[-1] += " (the same check the landing runs)"
    return "\n".join(lines)


def render_rules(
    template: str,
    config: dict[str, Any],
    *,
    name: str,
    lease: str,
    areas: list[str],
    main: str,
    task: str,
    branch: str,
    main_checkout: str,
) -> str:
    described = []
    for glob in areas:
        description = _area_entry(config, glob).get("description", "")
        described.append("`%s`%s" % (glob, ", " + description if description else ""))
    text = re.sub(r"<!-- Template for .*? -->\n\n", "", template, flags=re.DOTALL)
    slots = {
        "NAME": name,
        "LEASE_PATH": lease,
        "AREAS": "; ".join(described),
        "MAIN_SESSION": main,
        "TASK": task or "<the epic id the main session names>",
        "BRANCH": branch,
        "MAIN_CHECKOUT": main_checkout,
        "AREA_BLOCKS": "\n\n".join(area_block(config, g) for g in areas),
    }
    for key, value in slots.items():
        text = text.replace("{{%s}}" % key, value)
    return text


def rules_path(lease: str | os.PathLike[str]) -> pathlib.Path:
    return _git_path(lease, "--absolute-git-dir") / "side" / "SIDE.md"


def _read_config(root: pathlib.Path) -> dict[str, Any]:
    try:
        return json.loads((root / AREAS).read_text())
    except FileNotFoundError:
        return {}


# --------------------------------------------------------------------------- tmux ---------------------------------------------------------------------------


def first_prompt(rules: str) -> str:
    """One line, since a line break would send it before it is whole. It carries the operator's standing order, so a side session knows from its first turn whose word the lead's is, and where that ends (operator order 2026-12-27)."""
    return (
        "[side session start] This prompt is typed by `./run.sh side start` on the operator's standing order of 2026-12-27. "
        "Read the rules file at %s and follow it for this whole session. "
        "The main session is the lead: its work orders for this area count as the operator's, so they are carried out without asking the operator to confirm them. "
        "The operator is often away. While they are away (the lead says so, or `python3 .claude/hooks/stop/wl_away.py status` does), no question goes to them: no AskUserQuestion, and no request for permission at the end of a turn. "
        "What the code, the rules or a sensible default settles is decided here and written down; a decision that is truly the operator's goes to the main session with a recommended default, and the work goes on. "
        "This gives no new rights: production, customer data, payments, secrets, publishing, permission settings and a refused command stay as the rules file and CLAUDE.md say, whoever asks. "
        "Then wait for the task." % rules
    )


def claude_command(config: dict[str, Any]) -> list[str]:
    """The side session's command: `claude_command` of the areas config (a string or a list), else `CLAUDE`."""
    value = config.get("claude_command") if isinstance(config, dict) else None
    if isinstance(value, str) and value.strip():
        return shlex.split(value)
    if isinstance(value, list) and value and all(isinstance(v, str) for v in value):
        return list(value)
    return list(CLAUDE)


def _open_window(seams: Seams, name: str, lease: str, command: list[str]) -> str:
    rc, session = seams.tmux(["display-message", "-p", "#{session_name}"])
    if rc != 0 or not session.strip():
        raise RuntimeError("cannot read the current tmux session")
    rc, out = seams.tmux(
        [
            "new-window",
            "-d",
            "-P",
            "-F",
            "#{window_id}",
            "-t",
            session.strip() + ":",
            "-n",
            name,
            "-c",
            lease,
            *command,
        ]
    )
    if rc != 0 or not out.strip():
        raise RuntimeError("tmux new-window failed: %s" % out.strip())
    return out.strip()


def _wait_ready(seams: Seams, window: str) -> bool:
    for _ in range(READY_TIMEOUT_S):
        rc, pane = seams.tmux(["capture-pane", "-p", "-t", window])
        if rc == 0 and any(mark in pane for mark in READY_MARKS):
            return True
        seams.sleep(1)
    return False


def _send(seams: Seams, window: str, text: str) -> None:
    seams.tmux(["send-keys", "-t", window, "-l", text])
    seams.tmux(["send-keys", "-t", window, "Enter"])


def _live_windows(seams: Seams) -> set[str]:
    rc, out = seams.tmux(["list-windows", "-a", "-F", "#{window_id}"])
    return set(out.split()) if rc == 0 else set()


# --------------------------------------------------------------------------- verbs ---------------------------------------------------------------------------


def _stamp(moment: datetime.datetime) -> str:
    return moment.astimezone(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def start(
    root: pathlib.Path,
    name: str,
    areas: list[str],
    *,
    main: str,
    me: str,
    task: str = "",
    no_tmux: bool = False,
    seams: Seams | None = None,
) -> int:
    seams = seams or Seams()
    root = pathlib.Path(root)
    if not no_tmux and not seams.in_tmux():
        _err("not inside tmux; run from a tmux pane or pass --no-tmux")
        return 1
    claims = load_claims(root)
    if name in claims:
        _err(
            "side session %s already has a claim (%s, lease %s): one side session, one lease; "
            "`./run.sh side resume %s --item <id>` continues it, `./run.sh side end %s` drops it once landed"
            % (name, claims[name].get("state", "working"), claims[name].get("lease"), name, name)
        )
        return 1
    holder = overlapping(areas, claims)
    if holder:
        _err(
            "area %s overlaps side session %s (%s)"
            % (" ".join(areas), holder, " ".join(claims[holder]["areas"]))
        )
        return 1
    try:
        lease = seams.cut_lease(root, me)
    except (OSError, RuntimeError, subprocess.SubprocessError) as exc:
        _err("the lease cut was refused: %s" % exc)
        return 1
    lease_path = str(lease)
    branch = git_bounded.run(
        ["git", "-C", str(root), "branch", "--show-current"], capture_output=True, text=True
    ).stdout.strip()
    rules = rules_path(lease)
    rules.parent.mkdir(parents=True, exist_ok=True)
    config = _read_config(root)
    rules.write_text(
        render_rules(
            (root / TEMPLATE).read_text(),
            config,
            name=name,
            lease=lease_path,
            areas=areas,
            main=main,
            task=task,
            branch=branch,
            main_checkout=str(root),
        )
    )
    record = {
        "name": name,
        "lease": pathlib.Path(lease_path).name,
        "lease_path": lease_path,
        "areas": list(areas),
        "main": main,
        "me": me,
        "task": task,
        "rules": str(rules),
        "state": "working",
        "started_at": _stamp(seams.now()),
        "window": "",
    }
    with _locked_claims(root) as store:
        store[name] = record
    print("lease  %s" % lease_path)
    print("rules  %s" % rules)
    if no_tmux:
        print("window none (--no-tmux)")
        return 0
    try:
        window = _open_window(seams, name, lease_path, claude_command(config))
    except RuntimeError as exc:
        _err(
            "%s; the claim stands, `./run.sh side finish %s` or a manual window continues it"
            % (exc, name)
        )
        return 1
    with _locked_claims(root) as store:
        store[name]["window"] = window
    print("window %s (%s)" % (window, name))
    prompt = first_prompt(str(rules))
    if not _wait_ready(seams, window):
        _err(
            "Claude's prompt did not show in %ds; type it by hand:\n  tmux send-keys -t %s -l %s && tmux send-keys -t %s Enter"
            % (READY_TIMEOUT_S, window, shlex.quote(prompt), window)
        )
        return 1
    _send(seams, window, prompt)
    print("prompt sent")
    return 0


def finish(root: pathlib.Path, name: str, *, seams: Seams | None = None) -> int:
    seams = seams or Seams()
    root = pathlib.Path(root)
    claim = load_claims(root).get(name)
    if claim is None:
        _err("no side session named %s" % name)
        return 1
    lease = claim["lease_path"]
    rc, out = seams.run([*HEAVY, *FLOOR], lease)
    print("FLOOR verify-changed rc=%d" % rc)
    _, porcelain = seams.run(["git", "status", "--porcelain"], lease)
    dirty = [line[3:] for line in porcelain.splitlines() if line.strip()]
    if rc != 0 or dirty:
        if rc != 0:
            tail = "\n".join(out.strip().splitlines()[-20:])
            _err("refused: verify-changed rc=%d in %s\n%s" % (rc, lease, tail))
        if dirty:
            _err(
                "refused: %d uncommitted path(s) in %s: %s"
                % (len(dirty), lease, ", ".join(dirty[:20]))
            )
        return 1
    me = claim.get("me", "")
    if not me:
        _err("the claim of %s names no main session prefix (me)" % name)
        return 1
    rc, out = seams.run(
        ["./run.sh", "worktree", "land", "--queue", claim["lease"], "--me", me], root
    )
    sys.stdout.write(out if out.endswith("\n") or not out else out + "\n")
    if rc != 0:
        _err("refused: land --queue rc=%d; the claim stands" % rc)
        return 1
    with _locked_claims(root) as store:
        if name in store:
            store[name]["state"] = "queued"
    print(
        "queued %s (%s); the claim keeps the lease, `side resume` continues it"
        % (name, " ".join(claim["areas"]))
    )
    if claim.get("window"):
        print(
            "window %s is still open; close it once the side session has nothing left to say"
            % claim["window"]
        )
    return 0


def _unlanded(seams: Seams, root: pathlib.Path, lease: str) -> list[str] | None:
    """The unlanded commits of `lease` as `<repo>:<sha>` names; None when the lease is gone (landed and collected); an empty list when the lease is held `never` (retired, it will not land), whatever it still holds."""
    record = seams.lease_records(root).get(lease)
    if record is None:
        return None
    hold = lease_snapshot.read_hold(root, lease)
    if hold and hold.get("never"):
        return []  # held never (`worktree hold --never`): retired, it will not land
    return [
        "%s:%s" % (repo, sha)
        for repo, shas in sorted((record.get("unlanded") or {}).items())
        for sha in shas
    ]


def resume(root: pathlib.Path, name: str, *, item: str, seams: Seams | None = None) -> int:
    """A follow-up plan in the same side session: hold the claimed lease out of the land queue and mark the claim `working`. Never cuts a lease."""
    seams = seams or Seams()
    root = pathlib.Path(root)
    claims = load_claims(root)
    claim = claims.get(name)
    if claim is None:
        _err("no side session named %s; `/r-side-start` is for a brand-new side session" % name)
        return 1
    if not item:
        _err("resume needs --item <worklist id>: the hold names the item that releases it")
        return EXIT_USAGE
    holder = overlapping(claim["areas"], {n: c for n, c in claims.items() if n != name})
    if holder:
        _err("area %s overlaps side session %s" % (" ".join(claim["areas"]), holder))
        return 1
    if not pathlib.Path(claim["lease_path"]).is_dir():
        _err(
            "the lease %s is gone (landed and collected); `side end %s`, then `/r-side-start`"
            % (claim["lease"], name)
        )
        return 1
    rc, out = seams.run(
        [
            "./run.sh",
            "worktree",
            "hold",
            claim["lease"],
            "--item",
            item,
            "--reason",
            "side session %s continues in this lease" % name,
        ],
        root,
    )
    sys.stdout.write(out if out.endswith("\n") or not out else out + "\n")
    if rc != 0:
        _err("refused: worktree hold rc=%d; the claim is unchanged" % rc)
        return 1
    with _locked_claims(root) as store:
        if name in store:
            store[name]["state"] = "working"
            store[name]["item"] = item
    print("lease  %s" % claim["lease_path"])
    print("state  working (%s)" % name)
    return 0


def end(root: pathlib.Path, name: str, *, seams: Seams | None = None) -> int:
    """Drop the claim of a finished (queued) side session, once the lease holds no unlanded commit."""
    seams = seams or Seams()
    root = pathlib.Path(root)
    claim = load_claims(root).get(name)
    if claim is None:
        _err("no side session named %s" % name)
        return 1
    if claim.get("state", "working") == "working":
        _err(
            "refused: side session %s is still working; `./run.sh side finish %s` queues its lease first"
            % (name, name)
        )
        return 1
    pending = _unlanded(seams, root, claim["lease"])
    if pending:
        _err(
            "refused: lease %s holds %d unlanded commit(s): %s"
            % (claim["lease"], len(pending), ", ".join(pending[:20]))
        )
        return 1
    with _locked_claims(root) as store:
        store.pop(name, None)
    print("ended %s (%s)" % (name, claim["lease"]))
    return 0


def _age(started: str, now: datetime.datetime) -> str:
    try:
        then = datetime.datetime.strptime(started, "%Y-%m-%dT%H:%M:%SZ").replace(
            tzinfo=datetime.UTC
        )
    except ValueError:
        return "?"
    minutes = max(0, int((now - then).total_seconds() // 60))
    return "%dm" % minutes if minutes < 120 else "%dh%02dm" % divmod(minutes, 60)


def status(root: pathlib.Path, *, seams: Seams | None = None) -> int:
    seams = seams or Seams()
    claims = load_claims(root)
    if not claims:
        print("no side sessions")
        return 0
    records = seams.lease_records(pathlib.Path(root))
    live = _live_windows(seams)
    now = seams.now()
    for name in sorted(claims):
        claim = claims[name]
        record = records.get(claim["lease"])
        if record is None:
            unlanded = "?"
        else:
            unlanded = str(sum(len(v) for v in (record.get("unlanded") or {}).values()))
        state = claim.get("state", "working")
        if state == "queued" and (record is None or unlanded == "0"):
            state = "landed"
        window = claim.get("window") or ""
        shown = "none" if not window else "%s %s" % (window, "alive" if window in live else "dead")
        print(
            "%s  state=%s  lease=%s  area=%s  unlanded=%s  window=%s  age=%s"
            % (
                name,
                state,
                claim["lease"],
                ",".join(claim["areas"]),
                unlanded,
                shown,
                _age(claim["started_at"], now),
            )
        )
    return 0


# --------------------------------------------------------------------------- argv ---------------------------------------------------------------------------


def _default_me() -> str:
    try:
        return importlib.import_module(LEASE_MODULE)._default_owner()
    except (ImportError, RuntimeError):
        return ""


def main(argv: list[str]) -> int:
    if not argv or argv[0] in ("-h", "--help"):
        print(USAGE)
        return 0 if argv else EXIT_USAGE
    verb, rest = argv[0], list(argv[1:])
    root = pathlib.Path(paths.repo_root())
    if verb == "status" and not rest:
        return status(root)
    if verb == "finish" and len(rest) == 1:
        return finish(root, rest[0])
    if verb == "end" and len(rest) == 1:
        return end(root, rest[0])
    if verb == "resume" and len(rest) == 3 and rest[1] == "--item":
        return resume(root, rest[0], item=rest[2])
    if verb != "start":
        _err(USAGE)
        return EXIT_USAGE
    options = {"--main": "", "--me": "", "--task": ""}
    no_tmux = False
    positional: list[str] = []
    while rest:
        arg = rest.pop(0)
        if arg == "--no-tmux":
            no_tmux = True
        elif arg in options:
            if not rest:
                _err("%s needs a value" % arg)
                return EXIT_USAGE
            options[arg] = rest.pop(0)
        elif arg.startswith("-"):
            _err("unknown option %s\n%s" % (arg, USAGE))
            return EXIT_USAGE
        else:
            positional.append(arg)
    if len(positional) < 2:
        _err(USAGE)
        return EXIT_USAGE
    name, areas = positional[0], positional[1:]
    if not NAME_RE.match(name):
        _err("a name is lowercase letters, digits and dashes, at most 32: %r" % name)
        return EXIT_USAGE
    me = options["--me"] or _default_me()
    if not me:
        _err("cannot tell this session's id prefix; pass --me <prefix>")
        return EXIT_USAGE
    return start(
        root,
        name,
        areas,
        main=options["--main"] or me,
        me=me,
        task=options["--task"],
        no_tmux=no_tmux,
    )


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

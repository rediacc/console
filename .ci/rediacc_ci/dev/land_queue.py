"""`./run.sh worktree land --queue <lease id>... --me <session> [--then proof-cycle[:<targets>]]`: one landing queue in place of session-local chain scripts.

A chain script waited on the previous script's log, ran `land --batch <ids> --all --me <session>`, and then perhaps a proof cycle. Each session wrote its own, so two of them raced for the land lock and neither could be asked what it was waiting on. The queue is the one general form:

  * An entry (lease ids, session, then-step, enqueue time) is appended to `<git-common-dir>/rediacc-land-queue.jsonl` under `rediacc-land-queue.lock`. The file is an event log (enqueue, start, done) and the queue is its fold.
  * A drainer is started detached when none runs. It takes the entries in order, runs the existing `land --batch` under the land lock (REDIACC_LAND_LOCK_WAIT, 7200 s here unless set), writes `<git-common-dir>/rediacc-land-queue/<n>.log` ending in a `batch rc=<n>` line, runs the optional then-step into `<n>.then.log`, and exits when the queue is empty.
  * The drainer holds `rediacc-land-queue.drainer` (an flock) for its life. It lets go only while holding the queue lock with nothing pending, and an enqueue starts a drainer only when it can take that lock itself, so an entry added at the moment a drainer ends is never stranded.
  * `--status` prints the pending and running entries with their log paths.

A lease id already queued or running is refused by name. A drainer that died mid-batch leaves a `start` with no `done`; the next drainer closes it as "drainer died" instead of showing it running forever. The then-step runs after a red batch too (a batch that defers a lease exits 1 and the proof cycle still has the landed leases to prove), and its rc is recorded in the entry's done event.
"""

from __future__ import annotations

import contextlib
import datetime
import fcntl
import json
import os
import pathlib
import subprocess
import sys

from rediacc_ci import log, paths

QUEUE = "rediacc-land-queue.jsonl"
QUEUE_LOCK = "rediacc-land-queue.lock"
DRAINER_LOCK = "rediacc-land-queue.drainer"
LOG_DIR = "rediacc-land-queue"
LOCK_WAIT_DEFAULT = "7200"
THEN_TARGETS = ("vm", "bench", "hostinger")
USAGE = "land --queue <lease id>... --me <prefix> [--then proof-cycle[:vm,bench,hostinger]] | land --queue --status"


class QueueRefusedError(Exception):
    """An enqueue the queue will not take; the text names the failure."""


def _now():
    return datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def _log_dir(common):
    return pathlib.Path(common) / LOG_DIR


def log_path(common, n):
    return _log_dir(common) / ("%d.log" % n)


@contextlib.contextmanager
def _flock(path, blocking=True):
    """The lock at `path`, or None when `blocking` is False and another holder has it."""
    with open(path, "a+") as handle:
        try:
            fcntl.flock(handle, fcntl.LOCK_EX | (0 if blocking else fcntl.LOCK_NB))
        except BlockingIOError:
            yield None
            return
        yield handle


def _events(common):
    path = pathlib.Path(common) / QUEUE
    if not path.exists():
        return []
    out = []
    for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip():
            continue
        try:
            out.append(json.loads(line))
        except ValueError as exc:
            raise RuntimeError(
                "%s line %d is not JSON (%s): the queue refuses to guess" % (path, number, exc)
            ) from None
    return out


def _append(common, event):
    with open(pathlib.Path(common) / QUEUE, "a", encoding="utf-8") as out:
        out.write(json.dumps(event, sort_keys=True) + "\n")


def fold(common):
    """`{n: entry}` in enqueue order, each with `state` pending, running or done."""
    entries = {}
    for ev in _events(common):
        kind, n = ev.get("event"), ev.get("n")
        if kind == "enqueue":
            entries[n] = dict(ev, state="pending")
        elif kind == "start" and n in entries:
            entries[n]["state"] = "running"
        elif kind == "done" and n in entries:
            entries[n].update(state="done", rc=ev.get("rc"), why=ev.get("why", ""))
    return entries


def parse_then(text):
    """`(step, targets or None)` for a `--then` value, or QueueRefusedError naming what is wrong."""
    step, _, targets = text.partition(":")
    if step != "proof-cycle" or (":" in text and not targets):
        raise QueueRefusedError("--then takes proof-cycle or proof-cycle:<targets>, not %r" % text)
    if targets:
        bad = [t for t in targets.split(",") if t not in THEN_TARGETS]
        if bad:
            raise QueueRefusedError(
                "--then proof-cycle names %s, and the targets are %s"
                % (", ".join(bad), ", ".join(THEN_TARGETS))
            )
    return step, targets or None


def _drainer_alive(common):
    with _flock(pathlib.Path(common) / DRAINER_LOCK, blocking=False) as held:
        return held is None


def _spawn_drainer(common):
    """Start the detached drainer for this checkout: the module itself, with `.ci` on its path."""
    ci_dir = str(pathlib.Path(__file__).resolve().parents[2])
    env = dict(os.environ, PYTHONPATH=ci_dir + os.pathsep + os.environ.get("PYTHONPATH", ""))
    subprocess.Popen(
        [sys.executable, "-m", "rediacc_ci.dev.land_queue", "--drain", str(common)],
        cwd=str(paths.repo_root()),
        env=env,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        start_new_session=True,
    )


def enqueue(common, ids, me, then, spawn=_spawn_drainer):
    """Append one entry and start a drainer when none runs; returns its number."""
    common = pathlib.Path(common)
    if then:
        parse_then(then)
    repeated = sorted({i for i in ids if ids.count(i) > 1})
    if repeated:
        raise QueueRefusedError("a lease id is named more than once: %s" % ", ".join(repeated))
    with _flock(common / QUEUE_LOCK):
        entries = fold(common)
        for n, entry in entries.items():
            if entry["state"] == "done":
                continue
            for lease_id in ids:
                if lease_id in entry["ids"]:
                    raise QueueRefusedError(
                        "%s is already %s in entry %d (%s)"
                        % (
                            lease_id,
                            "queued" if entry["state"] == "pending" else "running",
                            n,
                            log_path(common, n),
                        )
                    )
        n = max(entries, default=0) + 1
        event = {"event": "enqueue", "n": n, "ids": list(ids), "me": me, "then": then}
        _append(common, dict(event, root=str(paths.repo_root()), enqueued_at=_now()))
        starts = not _drainer_alive(common)
    if starts:
        spawn(common)
    return n


def default_batch(entry, path):
    """The existing `land --batch <ids> --all --me <session>`, output to the entry's log."""
    env = dict(os.environ)
    env.setdefault("REDIACC_LAND_LOCK_WAIT", LOCK_WAIT_DEFAULT)
    with open(path, "a", encoding="utf-8") as out:
        proc = subprocess.run(
            [
                "./run.sh",
                "worktree",
                "land",
                "--batch",
                *entry["ids"],
                "--all",
                "--me",
                entry["me"],
            ],
            cwd=entry["root"],
            env=env,
            stdout=out,
            stderr=subprocess.STDOUT,
            stdin=subprocess.DEVNULL,
            check=False,
        )
    return proc.returncode


def default_then(entry, path):
    step, targets = parse_then(entry["then"])
    cmd = ["./run.sh", "worktree", "proof", "cycle", "--me", entry["me"]]
    if targets:
        cmd += ["--targets", targets]
    with open(path, "a", encoding="utf-8") as out:
        out.write("then %s: %s\n" % (step, " ".join(cmd)))
        out.flush()
        proc = subprocess.run(
            cmd,
            cwd=entry["root"],
            stdout=out,
            stderr=subprocess.STDOUT,
            stdin=subprocess.DEVNULL,
            check=False,
        )
        out.write("then rc=%d\n" % proc.returncode)
    return proc.returncode


def _next_entry(common):
    """The first pending entry, marked running, or None. Called holding the drainer lock, so a `running` entry is a dead drainer's."""
    with _flock(pathlib.Path(common) / QUEUE_LOCK):
        for n, entry in fold(common).items():
            if entry["state"] == "running":
                _append(
                    common,
                    {
                        "event": "done",
                        "n": n,
                        "rc": None,
                        "why": "drainer died before the batch finished",
                    },
                )
        for n, entry in fold(common).items():
            if entry["state"] == "pending":
                _append(common, {"event": "start", "n": n, "at": _now()})
                return entry
        return None


def drain(common, run_batch=default_batch, run_then=default_then):
    """Take the entries in order until the queue is empty; returns 0, or 1 when another drainer holds the lock."""
    common = pathlib.Path(common)
    _log_dir(common).mkdir(parents=True, exist_ok=True)
    with _flock(common / DRAINER_LOCK, blocking=False) as held:
        if held is None:
            log.info("land queue: another drainer is running; this one leaves the queue to it")
            return 1
        while True:
            entry = _next_entry(common)
            if entry is None:
                return 0
            n = entry["n"]
            path = log_path(common, n)
            try:
                rc = run_batch(entry, path)
            except (OSError, subprocess.SubprocessError) as exc:
                rc = 255
                with open(path, "a", encoding="utf-8") as out:
                    out.write("land queue: the batch could not run: %s\n" % exc)
            with open(path, "a", encoding="utf-8") as out:
                out.write("batch rc=%d\n" % rc)
            why = ""
            if entry.get("then"):
                then_path = _log_dir(common) / ("%d.then.log" % n)
                try:
                    then_rc = run_then(entry, then_path)
                except (OSError, subprocess.SubprocessError, QueueRefusedError) as exc:
                    then_rc = 255
                    with open(then_path, "a", encoding="utf-8") as out:
                        out.write("land queue: the then-step could not run: %s\n" % exc)
                why = "then %s rc=%d (log %s)" % (entry["then"], then_rc, then_path)
            with _flock(common / QUEUE_LOCK):
                _append(common, {"event": "done", "n": n, "rc": rc, "why": why, "at": _now()})


def status_lines(common):
    common = pathlib.Path(common)
    live = [e for e in fold(common).values() if e["state"] != "done"]
    if not live:
        return ["land queue: empty"]
    lines = [
        "land queue: %d open, drainer: %s"
        % (len(live), "running" if _drainer_alive(common) else "not running")
    ]
    for e in live:
        then = " then %s" % e["then"] if e.get("then") else ""
        lines.append(
            "  %d %s %s (%s)%s  log %s"
            % (e["n"], e["state"], " ".join(e["ids"]), e["me"], then, log_path(common, e["n"]))
        )
    return lines


def common_dir(root):
    out = subprocess.run(
        ["git", "-C", str(root), "rev-parse", "--path-format=absolute", "--git-common-dir"],
        capture_output=True,
        text=True,
        check=False,
    )
    if out.returncode != 0 or not out.stdout.strip():
        raise RuntimeError(
            "git rev-parse --git-common-dir failed in %s: %s" % (root, out.stderr.strip())
        )
    return pathlib.Path(out.stdout.strip())


def cmd_queue(args, me, common):
    """The `--queue` arm of `land`: `args` still holds `--queue` and the rest, `me` was taken out by the caller."""
    rest = [a for a in args if a != "--queue"]
    then, tail = None, []
    it = iter(rest)
    for arg in it:
        if arg == "--then":
            then = next(it, "")
            if not then or then.startswith("-"):
                log.error("--then takes proof-cycle or proof-cycle:<targets>")
                return 1
        else:
            tail.append(arg)
    flags = [a for a in tail if a.startswith("-")]
    ids = [a for a in tail if not a.startswith("-")]
    if "--status" in flags:
        if len(tail) != 1 or then or me:
            log.error("--status stands alone: %s" % USAGE)
            return 1
        sys.stdout.write("".join(line + "\n" for line in status_lines(common)))
        return 0
    if flags:
        log.error(
            "--queue takes lease ids, --me, --then and nothing else; got %s" % " ".join(flags)
        )
        return 1
    if not me:
        log.error("--queue takes --me <prefix>: %s" % USAGE)
        return 1
    if not ids:
        log.error("--queue takes one or more lease ids: %s" % USAGE)
        return 1
    try:
        n = enqueue(common, ids, me, then)
    except QueueRefusedError as exc:
        log.error("refused: %s" % exc)
        return 1
    log.info(
        "queued entry %d: %s (log %s); `land --queue --status` lists the queue"
        % (n, " ".join(ids), log_path(common, n))
    )
    return 0


def main(argv):
    if len(argv) == 3 and argv[1] == "--drain":
        return drain(argv[2])
    sys.stderr.write("usage: python3 -m rediacc_ci.dev.land_queue --drain <git-common-dir>\n")
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv))

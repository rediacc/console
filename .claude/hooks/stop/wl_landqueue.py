"""The land queue's dropped leases (worklist #ae2c208c): every finished lease with unlanded commits that no queue entry, deferral or hold accounts for.

WHY. A `land --batch` that defers a lease (a pick conflict, an open area, a held dependency) closes its queue entry, and before #ae2c208c the lease left the queue in silence: at 18:50Z on 2026-12-05 25 leases with unlanded commits were in no queue although each had been queued, and nothing named them. `land_queue` now records each deferral and lists it in `land --queue --status`; this module is the Stop hook's side, which names a lease that still slips through: unlanded, yet neither queued (an entry whose batch has not run or still runs), deferred-listed, held (a `worktree hold`) nor covered by an armed action.

The rows are the stop's own lease survey (`wl_worktrees.survey`): its `unlanded` rows already leave out the leases a live writer holds, the parked ones and the armed ones. A row in the `./run.sh worktree leases --json` shape (`unlanded` as `{repo: [sha]}` and a `hold`) is read too, so the same check runs over that listing by hand.

    python3 .claude/hooks/stop/wl_landqueue.py <leases.json|->   # names the dropped leases, exit 1 when any
"""

from __future__ import annotations

import importlib.util
import json
import pathlib
import sys

import wl_core

_SYSPATH_HOP = pathlib.Path(__file__).resolve().parents[2] / "rediacc_hooks" / "syspath.py"


def _land_queue():
    """`rediacc_ci.dev.land_queue` through the canonical `.claude` hop's scoped `.ci` loader. Raises ImportError when it cannot load."""
    spec = importlib.util.spec_from_file_location("_wl_landqueue_syspath", _SYSPATH_HOP)
    if spec is None or spec.loader is None:
        raise ImportError("no loadable %s" % _SYSPATH_HOP)
    hop = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(hop)
    return hop.import_from_ci("rediacc_ci.dev.land_queue")


def _has_commits(row):
    for key in ("commits", "unlanded"):
        value = row.get(key)
        if isinstance(value, dict) and any(value.values()):
            return True
    return False


def dropped(rows, queued, deferred, held=()):
    """The ids of `rows` with unlanded commits that are not in `queued`, `deferred` or `held`, and carry no `hold` of their own, in row order."""
    skip = set(queued) | set(deferred) | set(held)
    return [
        str(row["id"])
        for row in rows
        if row.get("id") and _has_commits(row) and not row.get("hold") and row["id"] not in skip
    ]


def queue_view(common):
    """`(queued ids, {deferred id: entry})` of the land queue under the git common dir `common`."""
    lq = _land_queue()
    return lq.queued_ids(common), lq.deferred_leases(common)


def check(got, common):
    """The dropped lease ids of a stop's survey `got` (its `unlanded` rows; `parked` and `armed` ids count as held)."""
    queued, deferred = queue_view(common)
    held = [p.get("id") for p in got.get("parked") or ()] + [
        a.get("id") for a in got.get("armed") or ()
    ]
    return dropped(got.get("unlanded") or (), queued, deferred, held)


def lines(ids, me):
    """The note naming the dropped leases with the one command that queues them all, or "" when none."""
    if not ids:
        return ""
    return (
        "LAND QUEUE DROPPED %d lease(s) with unlanded commits: neither queued, deferred-listed "
        "(`./run.sh worktree land --queue --status`) nor held: %s\n"
        "  queue them: ./run.sh worktree land --queue %s --me %s\n"
        "  or park one on purpose: ./run.sh worktree hold <id> --until <target> --reason <text>"
        % (len(ids), ", ".join(ids), " ".join(ids), me)
    )


def check_at(got, root):
    """`check` for the project at `root`; a root with no git common dir has no lease to drop, so the check stands down and returns []. The common dir comes through `wl_core.git_run`, the owned git site of the Stop hooks. A git that cannot run or times out stands down too, and says so on stderr."""
    answer = wl_core.git_run(
        root, ["rev-parse", "--path-format=absolute", "--git-common-dir"], timeout=20
    )
    if answer is None:
        sys.stderr.write("wl_landqueue: git could not run in %s; land queue check skipped\n" % root)
        return []
    code, out = answer
    text = out.decode("utf-8", "surrogateescape").strip()
    if code != 0 or not text:
        return []
    return check(got, pathlib.Path(text))


def _common_dir():
    return _land_queue().common_dir(pathlib.Path(__file__).resolve().parents[3])


def main(argv):
    if len(argv) != 2:
        sys.stderr.write(
            "usage: wl_landqueue.py <leases.json|->  (the `worktree leases --json` output)\n"
        )
        return 2
    text = sys.stdin.read() if argv[1] == "-" else pathlib.Path(argv[1]).read_text(encoding="utf-8")
    rows = json.loads(text)
    if not isinstance(rows, list):
        sys.stderr.write("wl_landqueue: %s is not a JSON list of lease rows\n" % argv[1])
        return 2
    queued, deferred = queue_view(_common_dir())
    ids = dropped(rows, queued, deferred)
    if ids:
        sys.stdout.write(lines(ids, "<me>") + "\n")
        return 1
    sys.stdout.write("land queue: every unlanded lease is queued, deferred-listed or held\n")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))

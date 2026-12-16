"""`./run.sh worktree gc --slim [--write]`: free the seeded dependencies of idle leases and keep everything else.

A lease costs about `worktree_lease.LEASE_ESTIMATE_BYTES`, nearly all of it the seed (`scripts/ci-runner/lease-seed.ts`): one `node_modules` per installed package of the console and each submodule, and the seeded build output quick-clone's `SEEDED_BUILDS` names. `gc` keeps a tree while it holds an unlanded commit or a live worklist item names it, which is right for the commits and wrong for the seed: on 2026-12-08 the disk stood at 94% with 110 leases kept, and the VM fleet's reset refused to provision.

A lease is slimmed when nothing works in it: no process has its cwd inside the tree, no live writer of the roster holds it, it is not fresh enough for a writer to be starting, no land holds the land lock for it or runs its check, no `worktree land|refresh|commit` or `lease --reseed` names it on a command line, the land queue holds it neither pending, running nor deferred-listed (`land_queue.queued_ids` and `deferred_leases`), and its trees have no uncommitted path. A live worklist item and an unlanded commit do not keep it, since only the seed goes: commits, the git trees and every tracked file stay. The record carries `slimmed` (written before the first deletion, so a deletion cut short still reads as slimmed), and `ensure_seeded` re-runs the dependency seed (`lease-seed.ts --deps`) for a slimmed lease or one whose root `node_modules` is gone. `worktree refresh` and `worktree lease --reseed <id>` call it; a writer sent back into a lease (`Works-In-Lease:`) runs `./run.sh worktree lease --reseed <id>` first. A land runs its picks in the live checkout, but the queue's floor (`land_queue.default_floor`) runs `verify-changed.ts` in the lease's own tree and needs its dependencies: on 2026-12-16 about fifteen queued leases were slimmed and then deferred on floors with no `tsx` or `vitest`. So a lease the queue still holds keeps its seed, and so does a deferred-listed one, which the drainer queues again by itself once its hold clears.

Bytes are counted per inode: an inode is freed only when every one of its hard links sits in the set being removed, so a `node_modules` hard-linked from the live install frees nothing while the live install still holds the same files.
"""

from __future__ import annotations

import datetime
import importlib
import json
import os
import pathlib
import shutil
import stat
import sys
from typing import Any, NamedTuple

from rediacc_ci.dev import land_phase, land_preflight
from rediacc_ci.dev import worktree_lease as lease
from rediacc_ci.dev import worktree_spike as spike

SLIMMED = "slimmed"
MODULES = "node_modules"
# quick-clone.ts SEEDED_BUILDS and REQUIRED_INSTALL_DIRS, the seed's other two outputs worth freeing. The copied `dist` directories (lease-seed.ts BUILT_PACKAGES) stay: they are small, and a re-seed over one would nest `dist/dist`.
SEEDED_BUILDS = ("private/renet/bin", "private/bin", "private/renet/pkg/embed/assets")
REQUIRED_INSTALL_DIRS = ("packages/mobile",)
# The verbs that work on a lease by id: a process whose argv names the id beside one of them keeps the lease.
BUSY_VERBS = ("land", "refresh", "commit", "--reseed")
LAND_LOCK = "rediacc-land.lock"
GB = 10**9


class Target(NamedTuple):
    """One seeded path of a lease: `whole` removes the directory, otherwise only its untracked entries go (a directory git tracks files in, such as the embed assets' `.gitkeep`)."""

    path: pathlib.Path
    whole: bool
    tracked: frozenset


class SlimRow(NamedTuple):
    lease_id: str
    path: str
    why: list
    targets: list


UNREADABLE = "process table unreadable, so no lease can be shown idle"


class ProcUnreadableError(OSError):
    """The process table cannot be read, so no lease can be shown idle."""


QUEUE_UNREADABLE = "land queue unreadable, so no lease can be shown unqueued"


class QueueUnreadableError(OSError):
    """The land queue cannot be read, so no lease can be shown unqueued."""


def proc_cmdlines(proc="/proc"):
    """{pid: argv} of every process. A process that exits between the listing and the read is skipped; any other failure raises ProcUnreadableError, since a table that cannot be read would show every lease as idle."""
    found = {}
    try:
        pids = [p for p in os.listdir(proc) if p.isdigit()]
    except OSError as err:
        message = "cannot list %s: %s" % (proc, err)
        raise ProcUnreadableError(message) from err
    for pid in pids:
        try:
            raw = pathlib.Path(proc, pid, "cmdline").read_bytes()
        except (FileNotFoundError, ProcessLookupError):
            continue
        except OSError as err:
            message = "cannot read %s/%s/cmdline: %s" % (proc, pid, err)
            raise ProcUnreadableError(message) from err
        found[int(pid)] = [w for w in raw.decode("utf-8", "replace").split("\0") if w]
    return found


def _read_procs(reader):
    """(cmdlines, "") or (None, reason): a failed reading is a reason every lease stays."""
    try:
        return reader(), ""
    except OSError as err:
        return None, "%s (%s)" % (UNREADABLE, err)


def queue_holds(root):
    """`{lease id: reason}` of every lease the land queue holds (pending, running or deferred-listed), read through the queue's own readers. A queue that cannot be read raises QueueUnreadableError, since an unread queue would show every queued lease as free."""
    # Imported here: land_queue reaches worktree_lease through worktree_land_run, and worktree_lease imports this module.
    land_queue = importlib.import_module("rediacc_ci.dev.land_queue")

    common = pathlib.Path(root) / ".git"
    try:
        queued = land_queue.queued_ids(common)
        deferred = land_queue.deferred_leases(common)
    except (OSError, RuntimeError) as err:
        message = "%s (%s)" % (QUEUE_UNREADABLE, err)
        raise QueueUnreadableError(message) from err
    holds = {i: "deferred-listed in the land queue (entry %s)" % deferred[i]["n"] for i in deferred}
    holds.update(dict.fromkeys(queued, "queued for landing in the land queue"))
    return holds


def _read_holds(reader, root):
    """(holds, "") or ({}, reason): a failed queue reading is a reason every lease stays."""
    try:
        return reader(root), ""
    except QueueUnreadableError as err:
        return {}, str(err)


def _busy(root, lease_id, cmdlines):
    """Why a land or a refresh works on the lease now, or ""."""
    if cmdlines is None:
        return UNREADABLE
    common = root / ".git"
    checking = land_phase.lease_in_check(common, lease_id)
    if checking is not None:
        return "a landing's check covers it (pid %d)" % checking[0]
    lock = common / LAND_LOCK
    if lock.exists():
        try:
            words = lock.read_text(encoding="utf-8").split()
        except (OSError, ValueError):
            words = []
        alive = (
            not words or not words[0].isdigit() or land_preflight.land_holder_alive(int(words[0]))
        )
        if alive and (len(words) < 2 or lease_id in land_phase.lease_ids(words[1])):
            return "a land holds %s for it (%s)" % (LAND_LOCK, " ".join(words[:2]) or "unreadable")
    for pid, argv in sorted(cmdlines.items()):
        named = lease_id in argv or any(w.endswith("/" + lease_id) for w in argv)
        verbs = [v for v in BUSY_VERBS if v in argv]
        if named and verbs and "worktree" in " ".join(argv):
            return "pid %d runs `worktree %s` naming it" % (pid, verbs[0])
    return ""


def _repos(tree, subs):
    """[(repo directory, key)] deepest first, so a path is owned by the innermost repo holding it."""
    rows = [(tree / key, key) for key in subs] + [(tree, lease.CONSOLE)]
    return sorted(rows, key=lambda row: -len(row[0].parts))


def _owner(path, repos):
    for repo, _key in repos:
        if path == repo or repo in path.parents:
            return repo
    return None


def _tracked_under(repo, rel):
    out = lease._quiet(repo, "ls-files", "-z", "--", rel)
    if out is None:
        return None
    return frozenset(p for p in out.split("\0") if p)


def targets_of(tree, subs):
    """Every seeded path that exists in the lease tree, as a Target. A symlink, a path whose real location leaves the tree, or one git cannot list is left alone."""
    tree = pathlib.Path(tree)
    repos = _repos(tree, subs)
    candidates = []
    for repo, _key in repos:
        listed = lease._quiet(repo, "ls-files", "-z", "--", "package.json", "*/package.json")
        dirs = {os.path.dirname(p) for p in (listed or "").split("\0") if p}
        if repo == tree:
            dirs |= set(REQUIRED_INSTALL_DIRS)
        candidates += [repo / d / MODULES for d in sorted(dirs)]
    candidates += [tree / rel for rel in SEEDED_BUILDS]
    real_tree = os.path.realpath(tree)
    found, seen = [], set()
    for path in candidates:
        if path in seen or path.is_symlink() or not path.is_dir():
            continue
        seen.add(path)
        if MODULES in path.relative_to(tree).parts[:-1]:
            continue
        if not os.path.realpath(path).startswith(real_tree + os.sep):
            continue
        repo = _owner(path, repos)
        if repo is None:
            continue
        rel = os.path.relpath(path, repo)
        tracked = _tracked_under(repo, rel)
        if tracked is None:
            continue
        found.append(
            Target(path, not tracked, frozenset(os.path.join(str(repo), t) for t in tracked))
        )
    return found


def _walk(target):
    """(path, lstat) of every entry the target removes, directories included for a whole one."""
    if target.whole:
        try:
            yield str(target.path), os.lstat(target.path)
        except OSError:
            return
    for top, dirs, files in os.walk(target.path, followlinks=False):
        for name in dirs + files:
            full = os.path.join(top, name)
            try:
                info = os.lstat(full)
            except OSError:
                continue
            if stat.S_ISDIR(info.st_mode):
                if target.whole:
                    yield full, info
                continue
            if target.whole or full not in target.tracked:
                yield full, info


def measure(targets, inodes=None):
    """(bytes held, inode map): the disk blocks of every entry the targets remove, each inode counted once. `inodes` is {(dev, ino): [nlink, bytes, links seen]}, extended in place so several leases add up to one set."""
    inodes = {} if inodes is None else inodes
    held = 0
    for target in targets:
        for _path, info in _walk(target):
            key = (info.st_dev, info.st_ino)
            size = info.st_blocks * 512
            row = inodes.get(key)
            if row is None:
                links = 1 if stat.S_ISDIR(info.st_mode) else info.st_nlink
                inodes[key] = [links, size, 1]
                held += size
            else:
                row[2] += 1
    return held, inodes


def merge(into, inodes):
    """Add one lease's inode map to the run's, so an inode linked from two slimmed leases counts once and is freed once both go."""
    for key, (links, size, seen) in inodes.items():
        row = into.get(key)
        if row is None:
            into[key] = [links, size, seen]
        else:
            row[2] += seen
    return into


def freed(inodes):
    """Bytes of the inodes whose every link is in the set."""
    return sum(size for links, size, seen in inodes.values() if seen >= links)


def _gb(n):
    return "%.2f GB" % (n / GB)


def judge(world, live, cmdlines, lease_id, holds=None):
    """One lease as a SlimRow: empty `why` with targets is slimmable. `holds` is `queue_holds`' map, or a string naming why the queue could not be read."""
    path = world.root / spike.HOLDER / lease_id
    record = world.records.get(lease_id)
    place = lease._place_problem(world, lease_id, path, record)
    if place:
        return SlimRow(lease_id, str(path), [place], [])
    if not path.is_dir():
        return SlimRow(lease_id, str(path), ["no tree on disk"], [])
    why = []
    busy = _busy(world.root, lease_id, cmdlines)
    if busy:
        why.append(busy)
    if isinstance(holds, str):
        why.append(holds)
    elif holds and lease_id in holds:
        why.append(holds[lease_id])
    # A live worklist item does not keep the seed (the re-seed brings it back), so rule 2 is read with no items: processes, the roster and a fresh tree still keep it.
    why += lease._in_use(world, {**live, "leases": []}, lease_id, path, record)
    facts = lease._lease_facts(world, lease_id, path, record)
    why += [p for p in facts.problems if not p.startswith(lease.RULE_LANDED + ":")]
    return SlimRow(lease_id, str(path), why, targets_of(path, facts.subs) if not why else [])


def mark(root, lease_id, value):
    """Set (or with None drop) the record's `slimmed` under the records lock, re-reading the record so a concurrent write is not lost."""
    records = root / ".git" / lease.RECORD_DIR
    with lease._locked(records):
        target = records / ("%s.json" % lease_id)
        record = json.loads(target.read_text(encoding="utf-8"))
        if value is None:
            if SLIMMED not in record:
                return
            record.pop(SLIMMED)
        else:
            record[SLIMMED] = value
        lease._write_record_in(records, record)


def remove(target):
    """Delete what the target names: the whole directory, or each untracked file and symlink under it."""
    if target.whole:
        shutil.rmtree(target.path, ignore_errors=True)
        return
    for full, info in list(_walk(target)):
        if not stat.S_ISDIR(info.st_mode):
            pathlib.Path(full).unlink(missing_ok=True)


def _note(text):
    """One progress line on stderr, so a slow run over many leases shows where it is."""
    sys.stderr.write(text + "\n")
    sys.stderr.flush()


def run_slim(
    root, *, write=False, only="", cmdlines=None, live=None, size=False, progress=_note, queue=None
):
    """(rc, lines): one SLIM, KEEP or SKIP row per lease, then the total. `write` re-judges each lease right before it deletes, with a fresh process reading and a fresh land queue reading. The walk that counts bytes (every entry of every seeded `node_modules`) runs only for `write`, which records the bytes, or for `size`; a plain listing names the directories and reads the process table once. `progress` gets one line per lease."""
    root = lease._main_checkout(root)
    total: dict[Any, Any] = {}
    lines, slim_ids, kept, skipped, stuck = [], [], 0, 0, 0
    with lease._project_env(root):
        world = lease._read_world(root)
        live = live if live is not None else lease._read_live(root, named=bool(only))
        reader = cmdlines if cmdlines is not None else proc_cmdlines
        procs, unreadable = _read_procs(reader)
        if unreadable:
            lines.append("  " + unreadable)
        queue_reader = queue if queue is not None else queue_holds
        holds, queue_why = _read_holds(queue_reader, root)
        if queue_why:
            lines.append("  " + queue_why)
        holds = queue_why or holds
        ids = sorted({*world.records, *lease._holder_entries(root)})
        if only and only not in ids:
            message = "no lease named %s" % only
            raise lease.LeaseRefusedError(message)
        todo = [i for i in ids if not only or i == only]
        for number, lease_id in enumerate(todo, 1):
            progress("[%d/%d] %s" % (number, len(todo), lease_id))
            row = judge(world, live, procs, lease_id, holds)
            if row.why:
                kept += 1
                lines.append("  %-6s  %-24s %s" % ("KEEP", lease_id, "; ".join(row.why)))
                continue
            if not row.targets:
                skipped += 1
                lines.append("  %-6s  %-24s nothing seeded is left" % ("SKIP", lease_id))
                continue
            counted = write or size
            held, own = measure(row.targets) if counted else (0, {})
            alone = freed(own)
            rels = [os.path.relpath(t.path, row.path) for t in row.targets]
            verdict = "SLIM"
            if write:
                fresh_procs, fresh_why = _read_procs(reader)
                # The queue is read again too: a lease queued while the run walked the others keeps its seed.
                fresh_holds, fresh_queue_why = _read_holds(queue_reader, root)
                fresh = judge(
                    world,
                    {**live, "cwds": lease._hook_module("wl_scratch").process_cwds()},
                    fresh_procs,
                    lease_id,
                    fresh_queue_why or fresh_holds,
                )
                if fresh_why:
                    fresh.why[:] = [w for w in fresh.why if w != UNREADABLE] + [fresh_why]
                if fresh.why:
                    kept += 1
                    lines.append("  %-6s  %-24s %s" % ("KEEP", lease_id, "; ".join(fresh.why)))
                    continue
                stamp = datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
                mark(root, lease_id, {"at": stamp, "bytes": alone, "dirs": rels})
                for target in row.targets:
                    remove(target)
                left = [t for t in row.targets if t.whole and os.path.lexists(t.path)]
                if left:
                    stuck += 1
                    verdict = "FAILED"
            merge(total, own)
            slim_ids.append(lease_id)
            sizes = (
                "%s held, %s freed by this lease alone, " % (_gb(held), _gb(alone))
                if counted
                else ""
            )
            lines.append(
                "  %-6s  %-24s %s%d dir(s): %s"
                % (
                    verdict,
                    lease_id,
                    sizes,
                    len(rels),
                    ", ".join(rels[:4]) + (" ..." if len(rels) > 4 else ""),
                )
            )
    held_total = sum(size for _links, size, _seen in total.values())
    tail = (
        "slimmed %d" % (len(slim_ids) - stuck)
        if write
        else "listing only, rerun with --write to delete"
    )
    if write or size:
        counts = (
            "their seeded dirs hold %s and free %s (each inode once, freed only when every hard link is in the set)"
            % (
                _gb(held_total),
                _gb(freed(total)),
            )
        )
    else:
        counts = "sizes not measured, add --size to walk them"
    lines.append(
        "%d lease(s) to slim, %d kept, %d already slim; %s; %s"
        % (len(slim_ids), kept, skipped, counts, tail)
    )
    return (1 if stuck else 0), lines


def lock_difference(lock_text, hidden_text):
    """quick-clone.ts `lockDifference` for a lease: the first installed package the lockfile does not hold at that version, or the first locked one (optional, peer and link entries aside) that `node_modules/.package-lock.json` lacks. "" means the install matches."""
    lock = json.loads(lock_text).get("packages") or {}
    hidden = json.loads(hidden_text).get("packages") or {}
    for key, entry in hidden.items():
        if entry.get("link") is True:
            continue
        if key not in lock:
            return "%s is installed but not locked" % key
        if lock[key].get("version") != entry.get("version"):
            return "%s is installed at %s, locked at %s" % (
                key,
                entry.get("version"),
                lock[key].get("version"),
            )
    for key, entry in lock.items():
        if (
            "node_modules/" not in key
            or entry.get("link") is True
            or entry.get("optional")
            or entry.get("peer")
        ):
            continue
        if key not in hidden:
            return "%s is locked but not installed" % key
    return ""


def stale_install(path):
    """The first seeded lockfile directory of the lease tree whose `node_modules` no longer matches its `package-lock.json`, as "<dir>: <difference>", or "". A refresh moves the trees onto a tip whose lockfile may name a package the old seed never installed (`@axe-core/playwright` in private/account/e2e, 2026-12-13), and only the lockfile says so. A directory with no hidden lockfile was never seeded and is not judged; one whose lockfile is unreadable or malformed counts as stale."""
    tree = pathlib.Path(path)
    listed = spike.out(
        tree,
        "--no-optional-locks",
        "ls-files",
        "--recurse-submodules",
        "--",
        "package-lock.json",
        "**/package-lock.json",
    )
    for rel in sorted((listed or "").split("\n")):
        if not rel:
            continue
        directory = pathlib.PurePosixPath(rel).parent
        hidden = tree / directory / MODULES / ".package-lock.json"
        lockfile = tree / rel
        if not hidden.is_file() or not lockfile.is_file():
            continue
        try:
            difference = lock_difference(
                lockfile.read_text(encoding="utf-8"), hidden.read_text(encoding="utf-8")
            )
        except (OSError, ValueError, AttributeError):
            # A lockfile that cannot be read cannot be judged, which is when a reseed repairs it.
            difference = "a lockfile is unreadable"
        if difference:
            return "%s: %s" % (directory, difference)
    return ""


def needs_seed(root, path, record):
    """Why the lease needs its dependency seed again, or "": its record says slimmed, its root `node_modules` is gone while the live checkout has one, or a seeded `node_modules` no longer matches its lockfile."""
    if (record or {}).get(SLIMMED):
        return "its record says it was slimmed"
    if (pathlib.Path(root) / MODULES).is_dir() and not (pathlib.Path(path) / MODULES).is_dir():
        return "its root node_modules is missing"
    stale = stale_install(path)
    if stale:
        return "a seeded install is stale (%s)" % stale
    return ""


def ensure_seeded(root, lease_id, *, seed=None, force=False):
    """Re-run the dependency seed of a slimmed lease (or one missing its root `node_modules`, or any with `force`) and drop `slimmed` from its record. Returns the lines to print; a lease that needs nothing returns []. Raises LeaseRefusedError when the seed fails, with the record still saying slimmed so the next run tries again."""
    root = lease._main_checkout(root)
    record = lease._read_records(root).get(lease_id)
    path = root / spike.HOLDER / lease_id
    if not record or not path.is_dir():
        message = "no lease tree %s" % lease_id
        raise lease.LeaseRefusedError(message)
    why = needs_seed(root, path, record) or ("asked for" if force else "")
    if not why:
        return []
    head = spike.out(path, "rev-parse", "HEAD")
    if not head:
        message = "the HEAD of %s cannot be read, so it is not re-seeded" % path
        raise lease.LeaseRefusedError(message)
    if seed is None:
        lease._run_seed(path, root, head, deps_only=True)
    else:
        seed(path, root, head)
    mark(root, lease_id, None)
    return ["re-seeded the dependencies of %s (%s)" % (lease_id, why)]

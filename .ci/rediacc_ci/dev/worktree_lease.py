"""`./run.sh worktree lease`: one detached tree for one writer, under `.claude/worktrees` (PLAN-worktree-lease Design 2).

The console tree is a detached linked worktree at the live tip. Each submodule is a detached linked worktree of its module store (W0's `Decision: A`), so a gitlink on a local-only commit resolves and no shared config is written. Dependencies and build output come from `scripts/ci-runner/lease-seed.ts`. No branch, no devbox, no tmux.

Only the last stdout line is data: the tree's normalized absolute path. Everything else goes to stderr. A lease that cannot be finished is removed in W0's order and the exit is 1.

`worktree_spike` is the shared base: its git wrappers, its removal path, its refusal to delete outside the holder and its signal handling are the ones W0 proved on the live tree.
"""

from __future__ import annotations

import concurrent.futures
import contextlib
import datetime
import fcntl
import functools
import hashlib
import importlib
import json
import os
import pathlib
import re
import shlex
import shutil
import signal
import stat
import subprocess
import sys
import tempfile
import time
from typing import Any, NamedTuple

from rediacc_ci import core_lease, log, paths
from rediacc_ci.core import host_slots
from rediacc_ci.dev import (
    git_bounded,
    lease_dirty,
    lease_gitlinks,
    lease_slim,
    worktree_land_run,
)
from rediacc_ci.dev import worktree_spike as spike
from rediacc_ci.release import release_notes

BASE_BRANCH = "main"
RECORD_DIR = "rediacc-worktrees"
# One JSON row per lease gc deleted (landed-claim guard, operator rulings ASKED 2026-12-08), directly under `git rev-parse --git-common-dir`: {"id", "time" (UTC), "why" (one of COLLECTED_WHY), "landed" [shas, when known]}, plus "by" (the holder) on a never-by row. The worklist tick reads it as the trace of a lease that is gone, so a hook module mirrors this one name.
COLLECTED_LEDGER = "rediacc-lease-collected.jsonl"
COLLECTED_WHY = ("landed", "never-by", "dropped", "discarded")
# The record key listing, per repo, the heads `worktree refresh` replaced by rebasing the tree.
REFRESH_REPLACED = "refresh_replaced"
REFRESH_SEEN = "refresh_replaced_seen"
SEED_ENTRY = pathlib.PurePath("scripts", "ci-runner", "lease-seed.ts")
TSX = pathlib.PurePath("node_modules", ".bin", "tsx")
# The seed's hold on the machine-wide core pool (host_slots, PR-TASK 79b7e92e). A writer wave spawns up to ten leases in one message, and ten seeds syncing dependencies and building packages at once were part of the load 134 on 24 cores of 2026-11-24. Two cores per seed lets a wave seed in parallel without taking the machine. The wait is bounded: past it the seed runs anyway and says so, because a long ci:quick holding the pool must not stall a lease for its whole run.
SEED_SLOTS = 2
SEED_SLOT_WAIT_S = 120.0
# A link is not a directory, so a `.venv/` ignore rule misses it. These stay anchored, because a linked tree reads the main checkout's info/exclude.
EXCLUDE_LINES = ("/.ci/cache/toolchain", "/.ci/cache/bin", "/.venv")
ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*$")
# `--superseded-by <lease-sha>=pending:<lease-id>`: the commit's change waits in another live lease (R20261117.6).
PENDING_PREFIX = "pending:"
GITLINK_MODE = "160000"
CONSOLE = "."
DEFAULT_OWNER = "cli"
SHOWN_ESCAPES = 5
# Decimal, the unit the refusal message prints as GB and the one LEASE_ESTIMATE_BYTES is stated in.
GB = 10**9
# Measured 2026-11-23 on the live seeded trees: `du -sk` of a second lease after a first one (hard links counted once) is 4271856 KiB, the disk one more lease adds. Rounded up.
LEASE_ESTIMATE_BYTES = 4_400_000_000
# What stays free after the new lease, besides room for one more: the 12 spawns of 2026-11-23 filled the disk and every seed failed with ENOSPC (#24f87180). Ten decimal GB: bef569ed lowered this from 10 GiB (10.74 GB) so the printed floor equals the enforced one; the lowering is deliberate, and the 4.4 GB estimate is itself rounded up.
FREE_FLOOR_BYTES = 10 * GB
# The two trees a lease is cut from (PLAN-two-track-merge-dev LT16), spelled as commit_policy's ROLE_DEVELOPMENT and ROLE_LANDING: the main checkout's live branch, or the branch the landing record binds.
TREE_DEVELOPMENT = "development"
TREE_LANDING = "landing"
TREES = (TREE_DEVELOPMENT, TREE_LANDING)

LEASE_HELP = """\
Usage: ./run.sh worktree lease [--name <slug>] [--owner <id8>] [--tree development|landing]
                                  [--at-committed-gitlinks] [--box <PLAN-file>.md#<sig8>]...
       ./run.sh worktree lease --reseed <id>

Make one detached tree under .claude/worktrees at the live branch's tip, with
each submodule at its gitlink and dependencies seeded. Uncommitted work in the
main checkout is not in it. The last stdout line is the tree's absolute path.
A submodule with no module store is refused, since no tree can hold its gitlink:
`git submodule update --init -- <path>` in the main checkout brings the store.
Run from the landing tree, the verb serves the main checkout it belongs to.

Options:
  --name <slug>   Tree id; default <owner>-<n>
  --owner <id8>   Owning session; default this session's id prefix
  --tree <tree>   development cuts at the main checkout's live branch, landing
                  at the branch the landing record binds; default the tree the
                  verb runs in. The record keeps it, so `land` picks into it.
  --at-committed-gitlinks
                  Cut although a submodule checkout is ahead of its committed
                  gitlink or its index gitlink differs; names what the lease lacks.
  --box <PLAN-file>.md#<sig8>
                  Record an open plan box the lease serves (repeatable) as a
                  `declared` row of the record's `boxes`. Refused, with nothing
                  made, for a box that is no open box. Each lease commit's
                  `Plan-Box:` trailers join the same list as `trailer` rows when
                  the post-commit hook moves the pin.
  --reseed <id>   Re-run the dependency seed of lease <id> (every node_modules
                  and the seeded build output, `lease-seed.ts --deps`) and drop
                  the `slimmed` mark `gc --slim --write` left in its record. Run
                  it before a writer goes back into a slimmed lease.
"""
BIND_HELP = """\
Usage: ./run.sh worktree bind <id> --box <PLAN-file>.md#<sig8> [--box ...]

Record the open plan boxes an existing lease serves, as `declared` rows of its
record's `boxes` (PLAN-box-lease-binding D2). `worklist.py --lease` runs it for
a harness lease, whose record the WorktreeCreate hook made from a name alone.
A box the record already names is not added twice. Refused for a lease with no
record and for a box that is no open box; nothing is written then.
"""
# Where a box row came from: `lease --box` and `bind` declare it, the pin move reads it from a commit's `Plan-Box:` trailer.
BOX_DECLARED = "declared"
BOX_TRAILER = "trailer"


class LeaseRefusedError(RuntimeError):
    """The lease was not made, and the message says why."""


@contextlib.contextmanager
def _locked(records):
    """One lease at a time through the name, so same-message spawns cannot both take one id."""
    records.mkdir(parents=True, exist_ok=True)
    with (records / ".lock").open("w", encoding="utf-8") as handle:
        fcntl.flock(handle, fcntl.LOCK_EX)
        yield


def _hook_module(name):
    paths.on_sys_path(paths.hooks_stop_dir(paths.CI_DIR.parent))
    return importlib.import_module(name)


def live_tip(root):
    """The checked-out branch's commit, or on `main` or a detached HEAD the one live branch's, or `main` between branches."""
    return spike.must(root, "rev-parse", "--verify", "refs/heads/%s^{commit}" % live_branch(root))


def live_branch(root):
    """The branch `live_tip` reads: the checked-out one, or on `main` or a detached HEAD the one live branch, or `main` between branches."""
    branch = spike.out(root, "symbolic-ref", "-q", "--short", "HEAD")
    if not branch or branch == BASE_BRANCH:
        live = spike.load_commit_policy().live_branches(str(root), gh=False)
        if len(live) > 1:
            message = "several live branches, so no single tip: %s" % ", ".join(live)
            raise LeaseRefusedError(message)
        branch = live[0] if live else BASE_BRANCH
    return branch


def _landing_main(root):
    """The main checkout whose landing record binds the tree `root` sits in, or None. The record lives in the common git dir, `<main>/.git`, so the main checkout is that directory's parent."""
    policy = spike.load_commit_policy()
    if policy.tree_role(str(root)) != policy.ROLE_LANDING:
        return None
    common = pathlib.Path(policy.common_dir(str(root)))
    return common.parent if common.name == ".git" else None


def _landing_of(root):
    """`(landing tree path, its branch)` from the landing record of the main checkout `root`, or a refusal naming why none binds."""
    policy = spike.load_commit_policy()
    record, problem = policy.read_landing_record(str(root))
    if record is None:
        why = problem or "%s names none; ./run.sh worktree landing makes it" % (
            policy.LANDING_RECORD_NAME
        )
        message = "no landing tree: %s" % why
        raise LeaseRefusedError(message)
    return pathlib.Path(record["path"]), record["branch"]


def tree_branch(root, tree):
    """The branch a lease cut from `tree` starts on, which its record keeps as `cut_from` for wl_rebase.base_branch (LT15)."""
    return _landing_of(root)[1] if tree == TREE_LANDING else live_branch(root)


def tree_tip(root, tree):
    """The commit a lease cut from `tree` starts at: the main checkout's live tip, or the landing record's branch."""
    if tree == TREE_LANDING:
        _path, branch = _landing_of(root)
        return spike.must(root, "rev-parse", "--verify", "refs/heads/%s^{commit}" % branch)
    return live_tip(root)


def _cut_tree(record):
    """The tree a lease record says it was cut from; a record written before LT16 names none and was cut from the main checkout."""
    return str((record or {}).get("tree") or TREE_DEVELOPMENT)


def _live_dir(root, record):
    """The console checkout a lease lands into: the landing tree for a lease cut from it, else the main checkout."""
    return _landing_of(root)[0] if _cut_tree(record) == TREE_LANDING else root


def _repo_tip(root, record, key):
    """The live tip one repo of a lease is judged against, in the tree the lease was cut from."""
    if key == CONSOLE:
        return tree_tip(root, _cut_tree(record))
    live = _live_dir(root, record) / key
    # From an uninitialized submodule's empty directory git walks up and answers the console's HEAD.
    return spike.out(live, "rev-parse", "HEAD") if os.path.lexists(live / ".git") else ""


def gitlinks_at(root, tip):
    """`(path, sha)` of every gitlink in `tip`."""
    found = []
    for line in spike.must(root, "ls-tree", "-r", "--full-tree", tip).splitlines():
        meta, _, rel = line.partition("\t")
        fields = meta.split()
        if fields and fields[0] == GITLINK_MODE:
            found.append((rel, fields[2]))
    return found


def trees_on_disk(holder):
    if not holder.is_dir():
        return []
    return sorted(p.name for p in holder.iterdir() if p.is_dir() and not p.is_symlink())


def _next_id(owner, trees, records):
    pattern = re.compile(r"^%s-(\d+)$" % re.escape(owner))
    names = [*trees, *(p.stem for p in records.glob("*.json"))]
    numbers = [int(m.group(1)) for m in map(pattern.match, names) if m]
    return "%s-%d" % (owner, max(numbers, default=0) + 1)


def _add_exclude_lines(git_dir):
    exclude = git_dir / "info" / "exclude"
    exclude.parent.mkdir(parents=True, exist_ok=True)
    text = exclude.read_text(encoding="utf-8") if exclude.exists() else ""
    missing = [line for line in EXCLUDE_LINES if line not in text.splitlines()]
    if missing:
        lead = "" if not text or text.endswith("\n") else "\n"
        with exclude.open("a", encoding="utf-8") as handle:
            handle.write("%s%s\n" % (lead, "\n".join(missing)))


def _free_bytes(path):
    vfs = os.statvfs(path)
    return vfs.f_bavail * vfs.f_frsize


DU_TIMEOUT = 20


def _du_bytes(path):
    """Size of `path` in bytes by `du -sk`, or None when it is absent, unreadable or measured past DU_TIMEOUT."""
    if not os.path.lexists(path):
        return None
    try:
        done = subprocess.run(
            ["du", "-sk", str(path)],
            capture_output=True,
            text=True,
            timeout=DU_TIMEOUT,
            check=False,
        )
        if done.returncode != 0:
            return None
        return int(done.stdout.split()[0]) * 1024
    except (OSError, subprocess.SubprocessError, ValueError, IndexError):
        return None


def _docker_images_size():
    """The `docker system df` Images row as `<size> (<reclaimable> reclaimable)`, or None when docker does not answer in time."""
    try:
        done = subprocess.run(
            ["docker", "system", "df", "--format", "{{.Type}}|{{.Size}}|{{.Reclaimable}}"],
            capture_output=True,
            text=True,
            timeout=DU_TIMEOUT,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    for line in done.stdout.splitlines():
        kind, _, rest = line.partition("|")
        if kind == "Images":
            size, _, reclaimable = rest.partition("|")
            return "%s (%s reclaimable)" % (size, reclaimable)
    return None


def reclaim_sources(root, du=_du_bytes, docker=_docker_images_size):
    """One line per disk source worth freeing, with its size and the safe command; a source that cannot be measured says so. `du` and `docker` are the measuring seams."""
    home = pathlib.Path(os.path.expanduser("~"))
    gocache = pathlib.Path(os.environ.get("GOCACHE") or home / ".cache" / "go-build")

    def size(path):
        found = du(path)
        return "%.1f GB" % (found / GB) if found is not None else "size not measured"

    images = docker()
    return [
        "%s: lease trees, landed ones only: `./run.sh worktree gc --write`"
        % size(root / spike.HOLDER),
        "%s: release:local clones, records and out dirs (`%s`): `PYTHONPATH=.ci python3 -m rediacc_ci.release.cache_prune`; a root-owned path it cannot delete is printed with its `sudo rm -rf` line"
        % (size(root / ".ci" / "cache" / "release"), ".ci/cache/release"),
        "%s: Go build cache (%s): `go clean -cache`, only while no writer is building"
        % (size(gocache), gocache),
        "%s: Docker images: `docker image prune -a --filter until=168h`"
        % (images or "size not measured"),
        "%s: `~/.cache/rediacc`: inspect `du -sh ~/.cache/rediacc/*` and delete what a re-run recreates"
        % size(home / ".cache" / "rediacc"),
    ]


def _check_disk(root, sources=reclaim_sources):
    """Refuse a lease that would leave less than FREE_FLOOR_BYTES plus one more lease free on the worktree filesystem. Runs before anything is created, so a refusal leaves nothing behind."""
    free = _free_bytes(root)
    needed = FREE_FLOOR_BYTES + 2 * LEASE_ESTIMATE_BYTES
    if free < needed:
        message = (
            "only %.1f GB free on the worktree filesystem; a lease costs about %.1f GB and %.1f GB must stay free after it (the %.1f GB floor plus room for one more lease). Reclaimable sources (`./run.sh worktree gc --write` alone often frees nothing):\n  - %s"
            % (
                free / GB,
                LEASE_ESTIMATE_BYTES / GB,
                (needed - LEASE_ESTIMATE_BYTES) / GB,
                FREE_FLOOR_BYTES / GB,
                "\n  - ".join(sources(root)),
            )
        )
        raise LeaseRefusedError(message)


def _reserve(root, name, owner):
    """Under the lock: the id, and the empty directory that claims it. No count of trees on disk refuses a lease (agent/plans/PLAN-unlimited-writers.md); `gc` collects the landed ones."""
    holder = root / spike.HOLDER
    git_dir = root / ".git"
    records = git_dir / RECORD_DIR
    with _locked(records):
        holder.mkdir(parents=True, exist_ok=True)
        trees = trees_on_disk(holder)
        lease_id = name or _next_id(owner, trees, records)
        path = holder / lease_id
        if os.path.lexists(path) or (records / ("%s.json" % lease_id)).exists():
            message = "lease %s already exists" % lease_id
            raise LeaseRefusedError(message)
        # The directory comes last: no `try` covers this function, and an empty one left behind holds an id `_next_id` skips.
        _add_exclude_lines(git_dir)
        path.mkdir()
    return lease_id, path


def _add_tree(store, path, sha, lease_id):
    spike.must(
        store,
        *("worktree", "add", "--detach", "--lock", "--reason", "lease:%s" % lease_id),
        *(str(path), sha),
    )


def _seed_process(argv, code, env):
    return subprocess.run(
        argv,
        cwd=str(code),
        env=env,
        stdin=subprocess.DEVNULL,
        stdout=sys.stderr,
        check=False,
        timeout=spike.GIT_TIMEOUT,
    )


def _run_seed(path, root, tip, *, deps_only=False):
    """Seed the tree at `path` from the live checkout `root` at commit `tip`. `deps_only` re-seeds only the dependencies and seeded build output a `gc --slim` deleted (`lease-seed.ts --deps`)."""
    code = paths.CI_DIR.parent
    tsx, entry = code / TSX, code / SEED_ENTRY
    for needed in (tsx, entry):
        if not needed.exists():
            message = "the seed needs %s" % needed
            raise LeaseRefusedError(message)
    env = {k: v for k, v in os.environ.items() if k not in spike.SCRUBBED_ENV}
    argv = [str(tsx), str(entry), *(["--deps"] if deps_only else []), str(path), str(root), tip]
    label = "lease %s %s" % ("re-seed" if deps_only else "seed", pathlib.Path(path).name)
    with contextlib.ExitStack() as stack:
        try:
            cores = stack.enter_context(
                host_slots.host_slot(SEED_SLOTS, label=label, timeout=SEED_SLOT_WAIT_S)
            )
            run_env = {**env, **cores.env}
        except TimeoutError:
            print(
                "worktree lease: no %d free core slot(s) within %ds; %s runs unthrottled"
                % (SEED_SLOTS, SEED_SLOT_WAIT_S, label),
                file=sys.stderr,
                flush=True,
            )
            run_env = env
        done = _seed_process(argv, code, run_env)
    if done.returncode != 0:
        message = "lease-seed.ts exited %d" % done.returncode
        raise LeaseRefusedError(message)


def _packages(modules):
    """Top-level package names in a `node_modules`: `name` and `@scope/name`, never a dot entry."""
    found = []
    for entry in sorted(modules.iterdir()):
        if entry.name.startswith("."):
            continue
        if entry.name.startswith("@") and entry.is_dir():
            found += ["%s/%s" % (entry.name, child.name) for child in sorted(entry.iterdir())]
        else:
            found.append(entry.name)
    return found


def upward_escapes(root, path):
    """What a lease would read from the live tree: Node's upward walk from `<main>/.claude/worktrees/<id>` passes three outer `node_modules`, and only the live root's is expected to exist."""
    found = [
        str(outer)
        for outer in (
            root / ".claude" / "node_modules",
            root / spike.HOLDER / "node_modules",
        )
        if os.path.lexists(outer)
    ]
    live = root / "node_modules"
    if live.is_dir():
        inside = path / "node_modules"
        found += [p for p in _packages(live) if not os.path.lexists(inside / p)]
    return found


def _verify(path, root, tip, shas):
    """What the writer is promised, read back from the finished tree."""
    trees = [(path, tip), *((path / sub, sha) for sub, sha in shas.items())]
    for tree, sha in trees:
        head = spike.out(tree, "rev-parse", "HEAD")
        if head != sha or spike.git(tree, "symbolic-ref", "-q", "HEAD").returncode == 0:
            message = "%s is not detached at %s (HEAD %s)" % (tree, sha, head or "unreadable")
            raise LeaseRefusedError(message)
    status = spike.must(path, "--no-optional-locks", "status", "--porcelain")
    if status:
        message = "the tree is not clean after the seed: %s" % " | ".join(status.splitlines()[:3])
        raise LeaseRefusedError(message)
    escapes = upward_escapes(root, path)
    if escapes:
        shown = ", ".join(escapes[:SHOWN_ESCAPES])
        message = (
            "%d name(s) would resolve upward to the live tree, because the seed left them out of the lease: %s. An `npm install` in the main checkout brings the live install back to the lockfile"
            % (len(escapes), shown)
        )
        raise LeaseRefusedError(message)


def _write_record(root, record):
    _write_record_in(root / ".git" / RECORD_DIR, record)


def _write_record_in(records, record):
    target = records / ("%s.json" % record["id"])
    partial = records / (".%s.partial" % record["id"])
    partial.write_text(json.dumps(record, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    partial.replace(target)


def _rollback(repo, path):
    """Whatever state the lease reached. Locks go first, because a locked tree refuses removal. The signals are held for the rollback and restored after, so an ignored SIGTERM never outlives it."""
    before = _signal_handlers()
    try:
        spike.hold_signals()
        return _rollback_held(repo, path)
    finally:
        _restore_signal_handlers(before)


def _rollback_held(repo, path):
    for store, tree in (
        *((repo.store(sub), path / sub) for sub in repo.submodules),
        (repo.root / ".git", path),
    ):
        spike.git(store, "worktree", "unlock", str(tree))
    survived = spike.remove_lease(repo, path)
    for suffix in (".deps.json", ".builds.json"):
        path.with_name(path.name + suffix).unlink(missing_ok=True)
    return survived


def _holding_checkout(root):
    """The main checkout whose holder contains the lease tree `root` sits in, or None. `lease_root` answers only for a linked tree of that checkout's own stores."""
    lease = spike.load_commit_policy().lease_root(str(root))
    return pathlib.Path(lease).parents[len(spike.HOLDER.parts)] if lease else None


def _main_checkout(root):
    """`root` normalized, or a refusal when it is no main checkout or its holder is a symlink. The landing tree the record binds answers its main checkout, found through the common git dir."""
    root = pathlib.Path(os.path.realpath(root))
    if not (root / ".git").is_dir():
        main = _landing_main(root)
        if main is not None and (main / ".git").is_dir():
            return _main_checkout(main)
        message = "%s is not a main checkout" % root
        main = _holding_checkout(root)
        if main is not None:
            message += ": it is a lease tree, so run this in the main checkout %s" % main
        raise LeaseRefusedError(message)
    for link in (root / ".claude", root / spike.HOLDER):
        if link.is_symlink():
            message = "%s is a symlink, which the harness refuses" % link
            raise LeaseRefusedError(message)
    return root


def _store_of(root, sub):
    """The module store of `sub`, or None. `Repo.store` asks git from inside the directory, and from an uninitialized submodule's empty one git walks up and answers the console's own store."""
    store = pathlib.Path(os.path.realpath(spike.Repo(root, []).store(sub)))
    return store if store.is_dir() and store != root / ".git" else None


def lease_tmp_base():
    """The directory holding every lease's own temp dir: `/var/tmp/r<uid>`, on disk and short enough for runtmp's DEEP_TMPDIR budget. `REDIACC_LEASE_TMP_BASE` replaces it (the tests; `bash_env.sh` reads the same variable)."""
    return pathlib.Path(os.environ.get("REDIACC_LEASE_TMP_BASE") or "/var/tmp/r%d" % os.getuid())


def lease_tmpdir(lease_id):
    """The temp dir of a lease: the first 8 characters of its id without the `agent-` prefix, which is the name `bash_env.sh` derives from the cwd."""
    return lease_tmp_base() / lease_id.removeprefix("agent-")[:8]


def _private_dir(path):
    """Create `path` 0700 unless it exists, then refuse it unless it is a real directory owned by this uid with no group or other bits. Returns True when this call created it. `/var/tmp` is world-writable and sticky, so another local user can plant the name first, as a symlink or as a directory of theirs; `lstat` never follows the link and no chmod ever runs on what was found."""
    try:
        os.mkdir(path, 0o700)
        created = True
    except FileExistsError:
        created = False
    info = os.lstat(path)
    if stat.S_ISLNK(info.st_mode):
        problem = "is a symlink"
    elif not stat.S_ISDIR(info.st_mode):
        problem = "is not a directory"
    elif info.st_uid != os.getuid():
        problem = "is owned by uid %d, not %d" % (info.st_uid, os.getuid())
    elif info.st_mode & 0o077:
        problem = "has mode %o, which lets group or other in" % stat.S_IMODE(info.st_mode)
    else:
        return created
    message = "lease temp dir %s %s, so it is refused" % (path, problem)
    raise LeaseRefusedError(message)


def _make_tmpdir(lease_id):
    """Create the lease's temp dir and its base 0700, each refused by `_private_dir` when it is not this uid's own, and return `(path, created)`: `created` is False when the dir was there already (a lease whose id shares its first 8 characters), so a rollback leaves it alone."""
    path = lease_tmpdir(lease_id)
    path.parent.parent.mkdir(parents=True, exist_ok=True)
    _private_dir(path.parent)
    return str(path), _private_dir(path)


def _tmpdir_shared(root, tmpdir, lease_id):
    """True when a record other than `lease_id`'s names `tmpdir`: two ids sharing their first 8 characters (every `<owner>-<n>` lease of one session) share one temp dir, which goes only with the last of them."""
    return any(
        record is None or record.get("tmpdir") == tmpdir
        for stem, record in _read_records(root).items()
        if stem != lease_id
    )


def _remove_satellites(root, record, path):
    """Delete the temp a lease owns outside its tree: its temp dir unless another lease's record names it too, its typecheck cache dir and its gen-docs pre-commit scratch (PLAN-host-temp-disposal D9). `record` is the lease record and `path` the tree, both read before the tree went."""
    doomed = []
    if record.get("tmpdir") and not _tmpdir_shared(root, record["tmpdir"], record.get("id", "")):
        doomed.append(record["tmpdir"])
    munged = str(path).lstrip("/").replace("/", "-")
    doomed.append(os.path.join(os.path.expanduser("~"), ".cache", "rediacc-typecheck", munged))
    git_dir = record.get("git_dir", "")
    if git_dir:
        key = hashlib.sha1(git_dir.encode("utf-8")).hexdigest()[:12]
        bases = dict.fromkeys((tempfile.gettempdir(), "/tmp"))
        doomed.extend(os.path.join(base, "gen-docs-precommit-%s" % key) for base in bases)
    for entry in doomed:
        shutil.rmtree(entry, ignore_errors=True)


def _moved_gitlinks(root, held):
    """`(path, committed sha, checkout sha, index sha)` for each held submodule whose checkout sits strictly ahead of the tip's gitlink, or whose index gitlink differs from it (PLAN-landing-all D4). Behind, diverged and absent checkouts are not judged."""
    moved = []
    for sub, sha in held:
        staged = spike.out(root, "ls-files", "-s", "--", sub).split()
        index = staged[1] if len(staged) > 1 and staged[0] == GITLINK_MODE else sha
        head = spike.out(root / sub, "rev-parse", "--verify", "-q", "HEAD^{commit}")
        ahead = (
            bool(head)
            and head != sha
            and (spike.git(root / sub, "merge-base", "--is-ancestor", sha, head).returncode == 0)
        )
        if index != sha or ahead:
            moved.append((sub, sha, head or sha, index))
    return moved


def _moved_message(moved):
    """The refusal for held submodules the cut cannot take whole. A row whose checkout still sits at the committed gitlink differs only in the index, so it is worded as a staged gitlink; any other row is ahead."""
    lines, staged_only = [], True
    for sub, sha, head, index in moved:
        if head == sha:
            lines.append(
                "%s: staged gitlink %s differs from committed gitlink %s" % (sub, index, sha)
            )
        else:
            staged_only = False
            lines.append(
                "%s: committed gitlink %s, checkout %s, index %s" % (sub, sha, head, index)
            )
    subs = " ".join(sub for sub, *_ in moved)
    state = (
        "a submodule gitlink is staged but not committed"
        if staged_only
        else "a submodule is ahead of its committed gitlink"
    )
    return (
        "%s, so a lease would lack that work:\n  %s\n"
        "commit the gitlink first: git commit -F <msg-file> -- %s\n"
        "or cut at the committed gitlinks with --at-committed-gitlinks"
    ) % (state, "\n  ".join(lines), subs)


def make_lease(root, *, name="", owner="", agent="", tree="", at_committed=False, boxes=()):
    """Make one tree and return its normalized absolute path. Raises `LeaseRefusedError`, with nothing left behind, when it cannot. `tree` names where it is cut (TREES); "" means the tree `root` sits in. `boxes` are `<PLAN-file>.md#<sig8>` specs, each an open box, recorded as `declared` rows."""
    origin = os.path.realpath(root)
    if tree and tree not in TREES:
        message = "unknown tree %r: one of %s" % (tree, ", ".join(TREES))
        raise LeaseRefusedError(message)
    root = _main_checkout(root)
    # `_main_checkout` answers another path only for the landing tree the record binds.
    if not tree:
        tree = TREE_DEVELOPMENT if os.path.realpath(root) == origin else TREE_LANDING
    box_rows = declared_boxes(root, boxes)
    tip = tree_tip(root, tree)
    held = gitlinks_at(root, tip)
    # Design 2 step 4 names no exception, and an empty directory would pass `_verify` while the writer reads no code there.
    absent = sorted(sub for sub, _ in held if _store_of(root, sub) is None)
    if absent:
        message = (
            "no module store for %s, so no tree can hold the gitlink: git submodule update --init -- %s"
            % (", ".join(absent), " ".join(absent))
        )
        raise LeaseRefusedError(message)
    if tree != TREE_LANDING:
        moved = _moved_gitlinks(root, held)
        if moved and not at_committed:
            # Working-tree design 2: a clean submodule strictly ahead gets the gitlink commit the refusal used to print, under the land lock, and the cut reads the new tip.
            healed = lease_gitlinks.heal(root, moved, emit=log.info)
            if isinstance(healed, str):
                raise LeaseRefusedError(
                    _moved_message(moved) + "\nthe cut could not commit it: " + healed
                )
            if healed:
                tip = tree_tip(root, tree)
                held = gitlinks_at(root, tip)
                moved = _moved_gitlinks(root, held)
            if moved:
                raise LeaseRefusedError(_moved_message(moved))
        if moved:
            lacks = ", ".join(
                "%s (checkout %s, lease %s)" % (sub, head, sha) for sub, sha, head, _ in moved
            )
            log.warn("lease cut at the committed gitlinks; it lacks: %s" % lacks)
    _check_disk(root)
    repo = spike.Repo(root, [sub for sub, _ in held])
    lease_id, path = _reserve(root, name, owner)
    # The lease's own handler for the build, then each signal goes back to what the caller had (as _remove_row does): left armed, a caller's later SIGINT raised the lease's InterruptedRunError long after the lease was made.
    before = _signal_handlers()
    try:
        spike.arm_signals()
        return _make_lease_armed(
            root, repo, held, tip, path, lease_id, owner, agent, tree, box_rows
        )
    finally:
        _restore_signal_handlers(before)


def _signal_handlers():
    """The current SIGINT, SIGTERM and SIGHUP dispositions, for `_restore_signal_handlers`."""
    return {s: signal.getsignal(s) for s in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP)}


def _restore_signal_handlers(before):
    """Each signal goes back to what `_signal_handlers` found. A handler installed outside Python reads as None, which `signal.signal` refuses; SIG_DFL is the nearest disposition, and a failure on one signal never leaves the later ones unrestored."""
    failure = None
    for signum, handler in before.items():
        try:
            signal.signal(signum, signal.SIG_DFL if handler is None else handler)
        except (TypeError, ValueError, OSError) as exc:
            failure = failure or exc
    if failure is not None:
        raise failure


def _make_lease_armed(root, repo, held, tip, path, lease_id, owner, agent, tree, box_rows=()):
    tmpdir, made_tmpdir = "", False
    try:
        _add_tree(root, path, tip, lease_id)
        for sub, sha in held:
            _add_tree(repo.store(sub), path / sub, sha, lease_id)
        _run_seed(path, root, tip)
        _verify(path, root, tip, dict(held))
        tmpdir, made_tmpdir = _make_tmpdir(lease_id)
        _write_record(
            root,
            {
                "id": lease_id,
                "path": str(path),
                "owner": owner,
                "agent": agent,
                "base": {CONSOLE: tip, **dict(held)},
                "tree": tree,
                "tmpdir": tmpdir,
                "cut_from": tree_branch(root, tree),
                "boxes": list(box_rows),
                "created_at": datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
            },
        )
    except (OSError, RuntimeError, subprocess.SubprocessError, spike.InterruptedRunError) as exc:
        survived = _rollback(repo, path)
        if made_tmpdir:
            shutil.rmtree(tmpdir, ignore_errors=True)
        left = "; left behind: %s" % ", ".join(survived) if survived else ""
        message = "lease %s not made: %s%s" % (lease_id, exc, left)
        raise LeaseRefusedError(message) from exc
    return str(path)


def _default_owner():
    """This session's id prefix. It becomes a path component through `_next_id`, so it passes the rule `--owner` passes."""
    owner = _hook_module("wl_core").resolve_session_id()[:8]
    if owner and (not ID_RE.match(owner) or owner.startswith(spike.PREFIX)):
        message = "the session id prefix %r is no path component, so name one with --owner" % owner
        raise LeaseRefusedError(message)
    return owner or DEFAULT_OWNER


def _parse(args):
    """`{"name": ..., "owner": ..., "tree": ...}`, or None after an error line (D4: anything else is refused)."""
    values: dict[str, Any] = {
        "name": "",
        "owner": "",
        "tree": "",
        "at_committed": False,
        "boxes": [],
    }
    rest = list(args)
    while rest:
        arg = rest.pop(0)
        if arg == "--box":
            if not rest or rest[0].startswith("-"):
                log.error("--box needs a value: <PLAN-file>.md#<sig8>")
                return None
            values["boxes"].append(rest.pop(0))
            continue
        if arg == "--at-committed-gitlinks":
            values["at_committed"] = True
            continue
        if arg == "--tree":
            if not rest or rest[0] not in TREES:
                log.error("--tree needs one of %s" % ", ".join(TREES))
                return None
            values["tree"] = rest.pop(0)
            continue
        key = arg[2:] if arg in ("--name", "--owner") else ""
        if not key:
            log.error("Unknown option: %s" % arg)
            return None
        if not rest:
            log.error("%s needs a value" % arg)
            return None
        value = rest.pop(0)
        if not ID_RE.match(value) or value.startswith(spike.PREFIX):
            log.error("Invalid %s: %s (one path component, never %s*)" % (key, value, spike.PREFIX))
            return None
        values[key] = value
    return values


def _cmd_reseed(args):
    """`lease --reseed <id>`: bring back the dependencies `gc --slim` deleted, for a writer sent back into the lease."""
    if len(args) != 2 or not ID_RE.match(args[1]):
        log.error("Usage: ./run.sh worktree lease --reseed <id>")
        return 1
    try:
        lines = lease_slim.ensure_seeded(paths.repo_root(), args[1], force=True)
    except (OSError, RuntimeError, ValueError, subprocess.SubprocessError) as exc:
        log.error("refused: %s" % exc)
        return 1
    sys.stdout.write("".join(line + "\n" for line in lines))
    sys.stdout.flush()
    return 0


def cmd_lease(args):
    if args[:1] == ["--reseed"]:
        return _cmd_reseed(args)
    values = _parse(args)
    if values is None:
        return 1
    try:
        path = make_lease(
            paths.repo_root(),
            name=values["name"],
            owner=values["owner"] or _default_owner(),
            tree=values["tree"],
            at_committed=values["at_committed"],
            boxes=values["boxes"],
        )
    except (OSError, RuntimeError, subprocess.SubprocessError) as exc:
        log.error("refused: %s" % exc)
        return 1
    sys.stdout.write(path + "\n")
    sys.stdout.flush()
    return 0


def declared_boxes(root, specs):
    """One `declared` row per `<PLAN-file>.md#<sig8>` spec, each judged against the plans of the main checkout `root` by the reader the lease commit-msg hook and `land` run. Raises LeaseRefusedError naming the first spec that is no open box."""
    if not specs:
        return []
    pb = _hook_module("wl_planbox")
    progress = pb.read_progress(root)
    at = _stamp()
    rows = []
    for spec in specs:
        parsed = pb.parse_plan_box("box\n\n%s: %s clauses=all\n" % (pb.TRAILER_KEY, spec))
        problems = list(parsed.errors)
        if not problems and not parsed.boxes:
            problems = ["%r names no box; a box is <PLAN-file>.md#<sig8>" % spec]
        for box in parsed.boxes:
            problems += pb.box_problems(root, box, progress)
        if problems:
            message = "--box %s: %s" % (spec, "; ".join(problems))
            raise LeaseRefusedError(message)
        box = parsed.boxes[0]
        rows.append({"plan": box.plan, "sig": box.sig, "source": BOX_DECLARED, "at": at})
    return _union_boxes([], rows)[0]


def _box_key(row):
    return (str(row.get("plan") or ""), str(row.get("sig") or ""), str(row.get("source") or ""))


def _union_boxes(existing, rows):
    """`(merged, added)`: `existing` with each row of `rows` whose (plan, sig, source) it lacks appended."""
    merged = [row for row in existing if isinstance(row, dict)]
    seen = {_box_key(row) for row in merged}
    added = []
    for row in rows:
        if _box_key(row) not in seen:
            seen.add(_box_key(row))
            merged.append(row)
            added.append(row)
    return merged, added


def _load_record(records, lease_id):
    """The record of `lease_id` under `records`, or None when it has none. An unreadable record raises ValueError, a record that is no object TypeError."""
    path = records / ("%s.json" % lease_id)
    if not path.is_file():
        return None
    record = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(record, dict):
        message = "the record %s is no JSON object" % path
        raise TypeError(message)
    return record


def _merge_boxes(records, lease_id, rows):
    """Union `rows` into the record's `boxes` under the lease lock and return the rows added. Raises LeaseRefusedError when the lease has no record."""
    with _locked(records):
        record = _load_record(records, lease_id)
        if record is None:
            message = "no lease named %s" % lease_id
            raise LeaseRefusedError(message)
        merged, added = _union_boxes(record.get("boxes") or [], rows)
        if added or "boxes" not in record:
            record["boxes"] = merged
            _write_record_in(records, record)
    return added


def run_bind(root, lease_id, specs):
    """Add `declared` rows for `specs` to the record of `lease_id`. Returns the lines to print; raises LeaseRefusedError with nothing written."""
    root = pathlib.Path(os.path.realpath(root))
    root = _main_checkout(_holding_checkout(root) or root)
    records = root / ".git" / RECORD_DIR
    if not ID_RE.match(lease_id) or _load_record(records, lease_id) is None:
        message = "no lease named %s" % lease_id
        raise LeaseRefusedError(message)
    rows = declared_boxes(root, specs)
    added = {_box_key(row) for row in _merge_boxes(records, lease_id, rows)}
    return [
        "%s %s %s#%s"
        % (
            lease_id,
            "binds" if _box_key(row) in added else "already binds",
            row["plan"],
            row["sig"],
        )
        for row in rows
    ]


def _parse_bind(args):
    """`(id, specs)`, or None after an error line."""
    rest, lease_id, specs = list(args), "", []
    while rest:
        arg = rest.pop(0)
        if arg == "--box" and rest and not rest[0].startswith("-"):
            specs.append(rest.pop(0))
        elif not arg.startswith("-") and not lease_id:
            lease_id = arg
        else:
            log.error("Unknown or incomplete option: %s" % arg)
            return None
    if not lease_id or not specs:
        log.error("bind needs <id> --box <PLAN-file>.md#<sig8>")
        return None
    return lease_id, specs


def cmd_bind(args):
    parsed = _parse_bind(args)
    if parsed is None:
        return 1
    try:
        lines = run_bind(paths.repo_root(), *parsed)
    except (OSError, RuntimeError, ValueError, TypeError, subprocess.SubprocessError) as exc:
        log.error("refused: %s" % exc)
        return 1
    sys.stdout.write("".join(line + "\n" for line in lines))
    sys.stdout.flush()
    return 0


PIN_HELP = """\
Usage: ./run.sh worktree pin

Move this lease tree's pin, refs/worktrees/<id>, forward to its HEAD. The
post-commit hook runs this after every commit in a lease; a HEAD the pin is not
an ancestor of leaves the pin in place.
"""


def move_pin(directory):
    """Move the pin of the lease tree `directory` sits in to that tree's HEAD, and return the ref's value afterwards.

    The ref lands in the store of the repository `directory` belongs to: the console's refs for the console tree, the module store for a submodule tree, since each is a linked tree of that store (W0's `Decision: A`).

    FORWARD ONLY. A HEAD the pin is not an ancestor of leaves the pin in place, so the commits it holds stay reachable, and the HEAD is a second tip for GC to judge. The old value is passed to `update-ref`, so a concurrent move fails instead of being overwritten.
    """
    lease_tree = spike.load_commit_policy().lease_root(str(directory))
    if not lease_tree:
        message = "%s is in no lease tree, so it holds no pin" % directory
        raise LeaseRefusedError(message)
    ref = spike.PIN_SPACE + os.path.basename(lease_tree)
    head = spike.must(directory, "rev-parse", "--verify", "HEAD^{commit}")
    old = spike.out(directory, "rev-parse", "--verify", "-q", "%s^{commit}" % ref)
    if old == head:
        return head
    if old and spike.git(directory, "merge-base", "--is-ancestor", old, head).returncode != 0:
        log.warn("%s stays at %s: HEAD %s does not descend from it" % (ref, old, head))
        _record_trailer_boxes(directory, lease_tree, head, old)
        return old
    spike.must(directory, "update-ref", ref, head, old)
    _record_trailer_boxes(directory, lease_tree, head, old)
    return head


def _record_trailer_boxes(directory, lease_tree, head, old):
    """Union the `Plan-Box:` boxes of the commits this pin move passes over (reachable from `head`, not from the old pin nor the lease's base) into the lease record as `trailer` rows (PLAN-box-lease-binding D2). The pin has already moved, so a failure here is a warning, never a refusal."""
    lease_id = os.path.basename(lease_tree)
    main = pathlib.Path(lease_tree).parents[len(spike.HOLDER.parts)]
    records = main / ".git" / RECORD_DIR
    try:
        record = _load_record(records, lease_id)
        if record is None:
            return
        top = spike.must(directory, "rev-parse", "--show-toplevel")
        key = os.path.relpath(os.path.realpath(top), os.path.realpath(lease_tree))
        base = str((record.get("base") or {}).get(key) or "")
        rows = _trailer_rows(directory, head, [sha for sha in (old, base) if sha])
        if rows:
            _merge_boxes(records, lease_id, rows)
    except (OSError, ValueError, TypeError, RuntimeError, subprocess.SubprocessError) as exc:
        log.warn("lease %s: the Plan-Box boxes of %s were not recorded: %s" % (lease_id, head, exc))


def _trailer_rows(directory, head, exclude):
    """One `trailer` row per box the `Plan-Box:` trailers of `head`'s new commits name, oldest commit first. The whole range is read, however long the pin lagged: a bound would drop the older trailers for good, since the next move excludes this pin."""
    listed = spike.must(
        directory,
        "log",
        "--reverse",
        "--format=%B%x1e",
        head,
        "--not",
        *exclude,
    )
    pb = _hook_module("wl_planbox")
    at = _stamp()
    return [
        {"plan": box.plan, "sig": box.sig, "source": BOX_TRAILER, "at": at}
        for message in listed.split("\x1e")
        for box in pb.parse_plan_box(message).boxes
    ]


def cmd_pin(args):
    if args:
        log.error("Unknown option: %s" % args[0])
        return 1
    try:
        move_pin(os.getcwd())
    except (OSError, RuntimeError, subprocess.SubprocessError) as exc:
        log.error("refused: %s" % exc)
        return 1
    return 0


LAND_HELP = """\
Usage: ./run.sh worktree land <id> [--all --me <prefix> | --run [--me <prefix>] | --ticks [--run]]
       ./run.sh worktree land --batch <id> <id>... --all --me <prefix>
       ./run.sh worktree land --batch-all --all --me <prefix>
       ./run.sh worktree land --queue <id>... --me <prefix> [--repair <area>|all] [--then proof-cycle[:<targets>]]
       ./run.sh worktree land --queue --status

--queue appends the leases as one entry to the landing queue and starts a
detached drainer when none runs; the drainer lands the entries in order
(`--batch ... --all --me <prefix>` under the land lock, REDIACC_LAND_LOCK_WAIT
7200 s unless set), logs each to <git-common-dir>/rediacc-land-queue/<n>.log
ending in a `batch rc=` line, runs the optional then-step, and exits on an empty
queue. A lease already queued or running is refused. It replaces a session-local
chain script, which block_land_scripts refuses.

A repair entry goes first: an entry whose lease commits carry `Land-Repair:
<area>` for an area the green marker holds open (or `all` while any is open)
starts ahead of every pending entry, repairs in the order they were queued;
every other entry keeps its queue order. --repair <area>|all marks the entry's
leases as that repair without a commit, and the batch reads the mark exactly
like the trailer; an area the marker does not hold open is refused with the
list of open areas. After each batch, a lease deferred because it touched an
open area is queued again by the drainer once that area is closed, as a new
entry of the same session (one automatic retry per enqueue); `--status` lists
every lease still deferred with its reason.

--batch lands several leases as one run, and --batch-all takes the leases of
session <prefix> that are finished, clean, unheld and hold unlanded commits,
oldest first, naming each one it leaves out. The run, in order:
  preflight   before anything runs, one `stop:` line per cause: an index.lock
              (a stale one, 0 bytes or old with no live git in the checkout,
              is removed once with a note; a held one stops the batch), an
              uncommitted generator input, and a dirty overlap between the
              checkout and a lease's paths, which defers that lease alone
  red limit   a lease whose paths touch an area still open in the green
              marker is deferred with the area and its repair brief; a lease
              carrying `Land-Repair: <area>` (or `all`) lands into that area
              and takes the leases waiting on it along
  links       two commit trailers a lease may carry. `Depends-On-Lease: <id>`
              (repeatable): the lease is deferred, unpicked, while lease <id>
              is deferred in this batch or still holds an unlanded commit
              outside it, with a line naming it; a dependency in the batch
              is picked first. `Land-Group: <name>`: the leases carrying one
              name land whole or not at all, picked side by side; one member
              deferred, or one still unlanded outside the batch, defers them
              all, and a member already picked is taken back
  base        <git-common-dir>/rediacc-land-green.json caches the gate
              statuses of the last green commit; only the touched gates it
              holds no valid status for run over the pre-pick tree
  picks       every lease in order; a lease whose pick conflicts is deferred
              (pick aborted, a pick left applied and uncommitted unstaged,
              its own commits rolled back with `reset --keep`, the
              `refresh <id> --resolve` that settles it named); a pick that
              applies to nothing is skipped as superseded; a pick whose
              lease commit a test fixture identity (`*.invalid`) authored
              lands under the checkout's own identity, with a note line in
              its body
  generate    once for the batch, then new tests are placed on their shards
              and the moved manifests are committed; an uncommitted output
              its own generator reads back (agent/plans/QUEUE.md) defers no
              lease and is rewritten and committed here
  cycle       each lease's Accept and Land-Check commands, once per distinct
              command and each in its package directory (a `cwd:` line), then
              ONE `npm run ci -- --only <touched gates> --json --report-file`
              run. Only a gate red now and not red on the base is new, and
              there is no bisect: a new red belongs to the leases whose paths
              select that gate. A killed run (or one with no readable report)
              is UNJUDGED, never red; the gates it left run once more. No
              gate runs under the land lock, and a gate another land's
              commits touched meanwhile goes to the next batch
  tail        ticks, review-commit and gc for each green lease, around ONE
              after-picks for the batch; a red or unjudged lease is named and
              kept, its picks landed and its tail withheld
  red delta   one repair brief per area (gates, finding keys, leases,
              commits, files, the rerun command), printed and written under
              <git-common-dir>/rediacc-land-briefs/
  marker      the green marker moves to the judged commit only when no area
              is open and no lease is red, unjudged or held by the red limit
The run exits 0 only when every lease landed green; its last line counts the
landed, deferred, ticked, red and unjudged leases and the gate runs made.

--all --me <prefix> is the landing routine: the whole landing as one run in
the main checkout, one `step <name> rc=<n>` line per step, stopping at the
first red one:
  picks          the --run picks below, every conflict settled by the
                 resolver table (.ci/config/land-resolvers.json) and a
                 migration number HEAD holds renumbered to the next free one
  generate       each registry artifact (.ci/config/generated-artifacts.json)
                 whose inputs the picks changed runs its generator; moved
                 outputs are committed once; an uncommitted input stops first
  check          each served box's backticked Accept commands followed by
                 `rc 0` and each `Land-Check: <command>` trailer, else
                 `npm run ci -- --narrow`; the migration-journal test when a
                 migration landed; a red one stops with the lease kept
  ticks          land <id> --ticks --run
  after-picks    shard placement and worklist.py --apply-ticks; a refused
                 row of another lease's writer does not fail the step
  review-commit  worklist.py --review-commit <prefix>
  gc             gc --write of this lease only
The tick writes are not committed: the run ends with the one combined
`git add` and `git commit -F <msg> -- <paths>` to run. Refused inside a
lease, with a staged change, with a pick, merge or rebase in progress, and
with uncommitted work in the lease. <git-common-dir>/rediacc-land.lock covers
the writes only: this pid holds it for picks and generate, releases it while
check runs, and takes it again for ticks, after-picks, review-commit and gc,
so another land picks during a long check. A land that finds the lock held
queues for it (REDIACC_LAND_LOCK_WAIT seconds, 900 by default), prints a
`waiting:` line, and is refused only when the wait runs out. A lock whose
pid is gone, a zombie or no running land is stale and is taken with a note.
While check runs, <git-common-dir>/rediacc-land.check.<pid> names the leases
being landed: `worktree refresh` leaves those where they are and moves any
other.
A check command past REDIACC_LAND_CHECK_TIMEOUT seconds (5400 by default) is
stopped and reported as rc 124. --bench-unapplied <tag> (repeatable) is the
typed decision that bench has not applied a migration tag the renumber would
otherwise refuse to move.

Without a flag: the dry reading. Check that every unlanded commit of the lease carries a PR-TASK
trailer and a valid Plan-Box trailer and touches no gitlink and no agent/**
path, then print the commands that land them, submodules first: the
cherry-picks (-x, so the source sha is read as landed after a conflict), the
gitlink commit, then the console's own cherry-picks. Nothing is run. A
refusal prints nothing to stdout and exits 1.

A Plan-Box trailer names the plan box the commit serves, one per box:
  Plan-Box: <PLAN-file>.md#<sig8> clauses=<C1,C2,...|all>
  Plan-Box: none -- <reason, at least 12 characters>
The plan must exist under agent/plans/, the sig must name an open box, and a
named clause must exist in the box's clause map (agent/ledgers/
plan-box-progress.jsonl). The boxes each admitted commit names go to stderr.

--ticks, after the picks: map each lease commit to its landed commit by the
-x line, read the landed commit's Plan-Box trailers, and print per box the
clause-progress rows, a post-landing --plan-investigate line when the box has
no investigation row, and a ready --plan-tick line when every clause is landed
or proved and a row recorded before the work exists. --run writes the
progress rows and runs only the printed --plan-tick lines; it never writes an
investigation row. No tick line ever names a lease sha.

--run, without --ticks: execute the printed steps in the main checkout, one
line per step with its rc. Refused inside a lease and with a staged change.
Submodule picks, then the gitlink commit (the message names the landed
submodule shas and the lease, with the PR-TASK and Plan-Box trailers of the
picked commits), then the console picks one at a time. A conflicted pick is
settled from the index stages: a file whose hunks all sit in gen-docs
regions takes HEAD's side and `npx tsx scripts/gen/gen-docs.ts --write`
runs; any other path takes the first matching resolver-table rule, and a
`generated` rule runs its registry generator. A path no rule settles (a code
file, a JSON key set two ways) prints an `unresolved:` line with the reason,
and the pick stops with every conflicted path named and left as git marked
it. A submodule commit adding a drizzle migration lands through
land_migrations, renumbered when HEAD holds its number. After the picks, a lane the shard coverage
gate names is placed with `npm run shard:place` and the gate runs again; a
lane the gate sends to another verb (`--rebalance`, `gate-bind`) is a stop
for the lead, printed with the gate's own line. With --me <prefix>, each
`Fixes-Review: <id>` trailer of a landed commit runs `worklist.py
--review-mark <prefix> <id> fixed <landed sha>` after the picks, and
`worklist.py --apply-ticks <prefix> --write` runs; a REFUSED row queued by
another lease's writer is named and does not fail the step.
"""
AGENT_PREFIX = "agent/"
TRAILER_KEY = "PR-TASK"


def unlanded(tree, head, pin, tip, base, rewritten=False):
    """The commits of `head` and `pin` the live `tip` does not hold, by the Stop hook's own reader (patch-id, then the `-x` line), or None when git could not say. Land, the listing and gc all read it through `repo_commits`; `rewritten` is set for the older heads a reflog keeps."""
    return _hook_module("wl_worktrees").unlanded_commits(
        tree, head, pin, tip, base, rewritten=rewritten
    )


def _ordered(tree, shas, tip):
    """`shas` oldest first, in the order a pick must run."""
    if not shas:
        return []
    listed = spike.must(tree, "rev-list", "--reverse", "--topo-order", *shas, "--not", tip)
    return [sha for sha in listed.splitlines() if sha in shas]


def _ticked_box(root, box):
    """True when `box` (a parsed `PlanBox`) names a box that EXISTS in its plan and is already ticked. A missing plan, a missing sig and an open box are False."""
    pb = _hook_module("wl_planbox")
    try:
        resolved = pb.resolve_plan(root, box.plan)
    except pb.PlanBoxError:
        return False
    if resolved is None:
        return False
    rec = _hook_module("wl_planrec")
    return box.sig in {b[3] for b in rec.done_boxes(resolved[1])}


def _plan_box_problems(root, message):
    """The Plan-Box refusals of one commit message against the main checkout `root` (PLAN-tick-tracking T2), by the reader the lease commit-msg hook also runs, except that a box already ticked after the lease was cut is admitted as a follow-up (`_follow_ups` names it); a box that does not exist stays refused. The commit-msg hook keeps its rule for new commits."""
    pb = _hook_module("wl_planbox")
    parsed = pb.parse_plan_box(message)
    if not parsed.ok:
        return list(parsed.errors)
    rows = pb.read_progress(root)
    out = []
    for box in parsed.boxes:
        if not _ticked_box(root, box):
            out += pb.box_problems(root, box, rows)
    return out


def _follow_ups(root, message):
    """One `note:` line per `Plan-Box:` of `message` naming an already ticked box: the commit lands as a follow-up and no tick follows."""
    parsed = _hook_module("wl_planbox").parse_plan_box(message)
    return [
        "note: Plan-Box %s#%s is already ticked, so the commit lands as a follow-up and no tick follows"
        % (box.plan, box.sig)
        for box in parsed.boxes
        if _ticked_box(root, box)
    ]


def _boxes_named(message):
    """The `Plan-Box:` values of an admitted commit, for the stderr listing."""
    parsed = _hook_module("wl_planbox").parse_plan_box(message)
    if parsed.none_reason is not None:
        return ["none -- %s" % parsed.none_reason]
    return [
        "%s#%s clauses=%s"
        % (b.plan, b.sig, b.clauses if b.clauses == "all" else ",".join(b.clauses))
        for b in parsed.boxes
    ]


def _problems(tree, sha, root, key="."):
    """What makes `sha` refused for landing, one phrase each. `root` is the main checkout whose plans the Plan-Box trailer is judged against; `key` is the repo of the lease the commit sits in (`.` for the console, else the submodule path), which the Release-Note trailer is judged against (PLAN-release-notes RN3)."""
    found = []
    trailers = spike.must(tree, "show", "-s", "--format=%B", sha)
    done = git_bounded.run(
        ["git", "-C", str(tree), "interpret-trailers", "--parse"],
        input=trailers,
        capture_output=True,
        text=True,
    )
    if done.returncode != 0:
        found.append(
            "its trailers cannot be read: %s"
            % (git_bounded.stderr_text(done) or "git interpret-trailers rc %d" % done.returncode)
        )
    parsed = done.stdout
    if done.returncode == 0 and not any(
        line.startswith(TRAILER_KEY + ":") for line in parsed.splitlines()
    ):
        found.append("no %s trailer" % TRAILER_KEY)
    found += _plan_box_problems(root, trailers)
    raw = spike.must(tree, "diff-tree", "-r", "--root", "-m", "--no-commit-id", "--raw", "-z", sha)
    fields = raw.split("\0")
    changed = []
    for meta, rel in zip(fields[0::2], fields[1::2], strict=False):
        modes = meta.lstrip(":").split()[:2]
        changed.append(rel)
        if GITLINK_MODE in modes:
            found.append("touches the gitlink %s" % rel)
        if rel.startswith(AGENT_PREFIX):
            found.append("touches %s" % rel)
    note = release_notes.refusal(trailers, changed, release_notes.CONSOLE if key == "." else key)
    if note:
        found.append(note)
    return found


def _merges(tree, tip, key, lease_id):
    """A merge in the lease, refused by name. `git cherry` omits merges, so the landed reader never lists one, and picking the commits around it would silently lose whatever the merge resolved."""
    tips = [spike.out(tree, "rev-parse", "HEAD")]
    pin = spike.out(
        tree, "rev-parse", "--verify", "-q", "%s%s^{commit}" % (spike.PIN_SPACE, lease_id)
    )
    tips += [pin] if pin else []
    listed = spike.must(tree, "rev-list", "--merges", *tips, "--not", tip)
    return ["%s %s: is a merge" % (key, sha[:12]) for sha in listed.splitlines()]


def _repo_plan(root, record, key, stranded=None):
    """`(lease tree, live tip, shas oldest first)` for one repo of a lease, or None when the lease holds none there. The shas are `repo_commits`' `unlanded`, the reading `leases` and `gc` list; `stranded`, when a list, gains `(key, sha)` for each commit only the reflog keeps, which land never picks."""
    tree = pathlib.Path(record["path"]) if key == "." else pathlib.Path(record["path"]) / key
    console = _live_dir(root, record)
    live = console if key == "." else console / key
    if not tree.is_dir() or not live.is_dir():
        return None
    tip = _repo_tip(root, record, key)
    head = spike.out(tree, "rev-parse", "HEAD")
    if not tip:
        if head and head != record.get("base", {}).get(key):
            message = "%s is not checked out in %s, so the commits of %s have nowhere to land" % (
                key,
                console,
                tree,
            )
            raise LeaseRefusedError(message)
        return None
    pin = spike.out(
        tree, "rev-parse", "--verify", "-q", "%s%s^{commit}" % (spike.PIN_SPACE, record["id"])
    )
    reading = repo_commits(
        tree,
        key,
        head,
        pin,
        tip,
        record.get("base", {}).get(key, ""),
        refresh_replaced(record, key),
        reflog=stranded is not None,
    )
    if reading is None:
        message = "git could not say what %s holds that %s lacks" % (tree, tip[:12])
        raise LeaseRefusedError(message)
    if stranded is not None:
        stranded.extend((key, sha) for sha in reading.stranded)
    return tree, tip, _ordered(tree, reading.unlanded, tip)


def _stranded_notes(lease_id, stranded):
    """One `note:` line per repo naming the commits only the reflog keeps: the dry reading names what `leases` and `gc` name, and says why land leaves them."""
    by_key: dict = {}
    for key, sha in stranded:
        by_key.setdefault(key, []).append(sha)
    return [
        "note: %s holds %d %s commit(s) land does not pick: %s; gc keeps the tree until each "
        "lands or `./run.sh worktree gc --write --id %s` names it with --superseded-by or --drop"
        % (key, len(shas), STRANDED_WORD, " ".join(sha[:SHA_SHOWN] for sha in shas), lease_id)
        for key, shas in sorted(by_key.items())
    ]


def land_plan(root, lease_id, notes=None):
    """The lines to run, or raises `LeaseRefusedError` naming every refused commit. Nothing is written. `notes`, when a list, gains one line per admitted commit naming the boxes its Plan-Box trailers serve."""
    root = _main_checkout(root)
    path = root / ".git" / RECORD_DIR / ("%s.json" % lease_id)
    if not ID_RE.match(lease_id) or not path.is_file():
        message = "no lease record %s" % lease_id
        raise LeaseRefusedError(message)
    record = json.loads(path.read_text(encoding="utf-8"))
    keys = [*sorted(k for k in record.get("base", {}) if k != "."), "."]
    plans = {}
    refused = []
    stranded: list | None = [] if notes is not None else None
    for key in keys:
        plan = _repo_plan(root, record, key, stranded)
        if plan is None:
            continue
        plans[key] = plan
        refused += _merges(plan[0], plan[1], key, record["id"])
        refused += [
            "%s %s: %s" % (key, sha[:12], ", ".join(why))
            for sha in plan[2]
            if (why := _problems(plan[0], sha, root, key))
        ]
    if refused:
        raise LeaseRefusedError("; ".join(refused))
    if notes is not None:
        for key in keys:
            for sha in plans.get(key, (None, None, []))[2]:
                message = spike.must(plans[key][0], "show", "-s", "--format=%B", sha)
                notes.append("%s %s serves %s" % (key, sha[:12], "; ".join(_boxes_named(message))))
                notes += _follow_ups(root, message)
        notes += _stranded_notes(lease_id, stranded or [])
    lines = []
    # A lease cut from the landing tree lands there, so every line names that tree; one cut from the main checkout keeps the lines the lead runs where it stands.
    live = _live_dir(root, record)
    console_git = "git" if live == root else "git -C %s" % shlex.quote(str(live))
    for key in keys:
        if key not in plans or not plans[key][2]:
            continue
        shas = " ".join(plans[key][2])
        if key == ".":
            lines.append("%s cherry-pick -x %s" % (console_git, shas))
        else:
            sub = key if live == root else shlex.quote(str(live / key))
            # A pick on a detached checkout moves no branch, so the submodule takes the console's name first, which `_judge_local` admits (Design 3).
            if not spike.out(live / key, "symbolic-ref", "-q", "HEAD"):
                branch = spike.must(live, "symbolic-ref", "--short", "HEAD")
                lines.append("git -C %s switch -c %s" % (sub, branch))
            lines += [
                "git -C %s cherry-pick -x %s" % (sub, shas),
                "%s add -- %s" % (console_git, key),
                "%s commit -F <msg> -- %s" % (console_git, key),
            ]
            if notes is not None:
                notes.append(
                    "%s: the gitlink commit below its picks needs a message naming the bumped short sha"
                    % key
                )
    return lines


TICKS_NOTE = (
    "post-landing: %s#%s landed in %s from lease %s, clauses %s; the box text was read "
    "against that diff"
)
WORKLIST_REL = pathlib.PurePath(".claude", "hooks", "stop", "worklist.py")


class BoxLanding(NamedTuple):
    """One box `land --ticks` speaks for: the landed commits its trailers name, in lease order."""

    plan: str
    sig: str
    picks: list  # [(key, lease sha, landed sha, clauses)]


def _lease_commits(root, record, key):
    """`(live repo, live tip, lease shas oldest first)` of one repo of a lease, landed or not: what HEAD and the pin hold past the lease's base. The tree may be gone; the pin outlives it."""
    console = _live_dir(root, record)
    live = console if key == "." else console / key
    if not live.is_dir() or not os.path.lexists(live / ".git"):
        return None
    tree = pathlib.Path(record["path"]) if key == "." else pathlib.Path(record["path"]) / key
    tips = []
    if tree.is_dir():
        head = spike.out(tree, "rev-parse", "HEAD")
        tips += [head] if head else []
    pin = spike.out(
        live, "rev-parse", "--verify", "-q", "%s%s^{commit}" % (spike.PIN_SPACE, record["id"])
    )
    tips += [pin] if pin else []
    base = record.get("base", {}).get(key, "")
    tip = _repo_tip(root, record, key)
    if not tips or not base:
        return live, tip, []
    listed = spike.out(
        live, "rev-list", "--reverse", "--topo-order", "--no-merges", *tips, "--not", base
    )
    return live, tip, [s for s in listed.splitlines() if s]


def landed_boxes(root, lease_id):
    """[BoxLanding] for every box a LANDED commit of the lease names, mapped lease sha -> landed sha by the `-x` line. Commits not yet landed are left out; a lease sha never stands in for a landed one."""
    root = _main_checkout(root)
    path = root / ".git" / RECORD_DIR / ("%s.json" % lease_id)
    if not ID_RE.match(lease_id) or not path.is_file():
        message = "no lease record %s" % lease_id
        raise LeaseRefusedError(message)
    record = json.loads(path.read_text(encoding="utf-8"))
    pb = _hook_module("wl_planbox")
    keys = [*sorted(k for k in record.get("base", {}) if k != "."), "."]
    boxes: dict[tuple[str, str], BoxLanding] = {}
    for key in keys:
        found = _lease_commits(root, record, key)
        if found is None or not found[2]:
            continue
        live, tip, shas = found
        mapping = pb.landed_map(live, shas, rev=tip)
        if mapping is None:
            message = "git could not map the lease commits of %s to landed ones" % key
            raise LeaseRefusedError(message)
        for sha in shas:
            landed = mapping.get(sha)
            if not landed:
                continue
            message = spike.must(live, "show", "-s", "--format=%B", landed)
            for box in pb.parse_plan_box(message).boxes:
                entry = boxes.setdefault((box.plan, box.sig), BoxLanding(box.plan, box.sig, []))
                entry.picks.append((key, sha, landed, box.clauses))
    return list(boxes.values())


def _first_path(root, key, landed):
    """A `fileline:` token for the first file the landed commit adds or changes, or "" when it only deletes."""
    live = root if key == "." else root / key
    out = spike.out(
        live, "diff-tree", "--no-commit-id", "--name-only", "--diff-filter=AM", "-r", landed
    )
    first = next((x for x in out.splitlines() if x), "")
    if not first:
        return ""
    return "fileline:%s:1" % (first if key == "." else "%s/%s" % (key, first))


def tick_report(root, lease_id, me):
    """`(lines, progress rows, ticks)` for `land <id> --ticks` (PLAN-tick-tracking Design 2). Nothing is written. `ticks` is [(rel, sig, evidence)], printed only where every clause is covered and an investigation row recorded before the work exists."""
    root = _main_checkout(root)
    pb = _hook_module("wl_planbox")
    rec = _hook_module("wl_planrec")
    rows = pb.read_progress(root)
    lines, progress, ticks = [], [], []
    for box in landed_boxes(root, lease_id):
        if _ticked_box(root, box):
            lines.append(
                "note: Plan-Box %s#%s is already ticked, so its commits are follow-ups and no tick follows"
                % (box.plan, box.sig)
            )
            continue
        resolved = pb.resolve_plan(root, box.plan)
        rel = resolved[0] if resolved else pb.plan_rel_of(box.plan)
        cmap = pb.clause_map(root, box.plan, box.sig, rows)
        ids = [c["id"] for c in cmap] if cmap else []
        covered, every = set(), False
        for *_pick, clauses in box.picks:
            if clauses == "all":
                every = True
            else:
                covered.update(clauses)
        for r in rows:
            if (
                r.get("kind") == "progress"
                and r.get("sig") == box.sig
                and pb.same_plan(r.get("plan"), box.plan)
                and r.get("state") in ("landed", "proved")
            ):
                covered.add(r.get("clause"))
        done = every or "all" in covered or bool(ids and set(ids) <= covered)
        last = box.picks[-1][2]
        named = ",".join(
            "all" if c == "all" else ",".join(c) for c in dict.fromkeys(p[3] for p in box.picks)
        )
        lines.append(
            "BOX %s#%s landed %s clauses=%s"
            % (box.plan, box.sig, " ".join(p[2][:12] for p in box.picks), named)
        )
        for _key, _sha, landed, clauses in box.picks:
            for clause in ("all",) if clauses == "all" else clauses:
                row = {
                    "kind": "progress",
                    "by": me,
                    "plan": rel,
                    "sig": box.sig,
                    "clause": clause,
                    "state": "landed",
                    "ref": landed,
                }
                progress.append(row)
                lines.append("  progress %s %s landed %s" % (box.sig, clause, landed[:12]))
        inv = rec.investigation_for(root, rel, box.sig)
        if inv is None:
            pointers = " ".join(
                shlex.quote(x)
                for x in ("commit:%s" % last[:12], _first_path(root, box.picks[-1][0], last))
                if x
            )
            note = TICKS_NOTE % (box.plan, box.sig, last[:12], lease_id, named)
            lines.append(
                "  worklist.py --plan-investigate %s %s %s %s %s -- %s --write"
                % (
                    shlex.quote(me),
                    shlex.quote(rel),
                    box.sig,
                    "present" if done else "partial",
                    pointers,
                    shlex.quote(note),
                )
            )
            if not done:
                lines.append(_owed_line(ids, covered))
            continue
        if not done:
            lines.append(_owed_line(ids, covered))
            continue
        evidence = "commit:%s landed from lease %s" % (last[:12], lease_id)
        if inv.get("retro") or rec.clause1_ordering(root, inv, evidence):
            lines.append(
                "  no tick: the investigation row of %s is not recorded before %s; write a fresh "
                "--plan-investigate first" % (box.sig, last[:12])
            )
            continue
        ticks.append((rel, box.sig, evidence))
        lines.append(
            "  worklist.py --plan-tick %s %s %s %s --write"
            % (me, rel, box.sig, shlex.quote(evidence))
        )
    return lines, progress, ticks


def _owed_line(ids, covered):
    """The `owed:` line of a box with an uncovered clause."""
    owed = [i for i in ids if i not in covered]
    return "  owed: %s (no tick until every clause is landed or proved)" % ",".join(owed)


def _run_tick(root, me, rel, sig, evidence):
    """One `--plan-tick ... --write` as a process, the verb's own refusals intact, bounded by `worktree_land_run.step_run` (item #12c0af81). Returns its exit code."""
    done = worktree_land_run.step_run(
        [
            sys.executable,
            str(root / WORKLIST_REL),
            "--plan-tick",
            me,
            rel,
            sig,
            evidence,
            "--write",
        ],
        root,
        "plan-tick %s#%s" % (rel, sig),
        capture=False,
    )
    return done.returncode


def land_ticks(root, lease_id, *, run=False, me=None, tick=None):
    """`(lines, exit code)` for `land <id> --ticks [--run]`. With `run`, the progress rows are appended and `--plan-tick` runs only where a tick line was printed; an investigation row is never written."""
    root = _main_checkout(root)
    me = me or _default_owner()
    lines, progress, ticks = tick_report(root, lease_id, me)
    if not run:
        return lines, 0
    pb = _hook_module("wl_planbox")
    for row in progress:
        _stored, written = pb.append_progress(root, row)
        lines.append(
            "%s progress %s %s %s"
            % ("wrote" if written else "kept", row["sig"], row["clause"], row["ref"][:12])
        )
    tick = tick or _run_tick
    rc = 0
    for rel, sig, evidence in ticks:
        code = tick(root, me, rel, sig, evidence)
        lines.append("ticked %s %s rc=%d" % (rel, sig, code))
        rc = rc or (1 if code else 0)
    return lines, rc


def _cmd_ticks(lease_id, flags):
    try:
        lines, rc = land_ticks(paths.repo_root(), lease_id, run="--run" in flags)
    except (OSError, RuntimeError, ValueError, subprocess.SubprocessError) as exc:
        log.error("refused: %s" % exc)
        return 1
    if not lines:
        log.info("no landed commit of %s names a plan box" % lease_id)
    sys.stdout.write("".join(line + "\n" for line in lines))
    sys.stdout.flush()
    return rc


def _land_run_plan(root, lease_id):
    """The `LandPlan` for `--run`, after `land_plan` has refused whatever it refuses."""
    notes: list[str] = []
    land_plan(root, lease_id, notes)
    for note in notes:
        if note.startswith("note: "):
            log.info(note)
    root = _main_checkout(root)
    path = root / ".git" / RECORD_DIR / ("%s.json" % lease_id)
    record = json.loads(path.read_text(encoding="utf-8"))
    live = _live_dir(root, record)
    subs, console, messages = [], [], {}
    for key in [*sorted(k for k in record.get("base", {}) if k != "."), "."]:
        plan = _repo_plan(root, record, key)
        if plan is None or not plan[2]:
            continue
        for sha in plan[2]:
            messages[sha] = spike.must(plan[0], "show", "-s", "--format=%B", sha)
        if key == ".":
            console = plan[2]
        else:
            subs.append((key, live / key, plan[2]))
    return worktree_land_run.LandPlan(live, lease_id, subs, console, messages)


def _say(line):
    print(line, flush=True)


def _cmd_run(lease_id, me):
    try:
        plan = _land_run_plan(paths.repo_root(), lease_id)
        agent = str(_record_of(_main_checkout(paths.repo_root()), lease_id).get("agent") or "")
        rc = worktree_land_run.execute(plan, emit=_say, me=me)
        if rc == 0:
            rc = worktree_land_run.after_picks(plan.live, me, emit=_say, agent=agent)
    except (OSError, RuntimeError, ValueError, subprocess.SubprocessError) as exc:
        log.error("refused: %s" % exc)
        return 1
    return rc


def _record_of(root, lease_id):
    path = root / ".git" / RECORD_DIR / ("%s.json" % lease_id)
    return json.loads(path.read_text(encoding="utf-8"))


def _row_path(row):
    """The path a `git status --porcelain=v2` row names (the last field of an ordinary row, the rest of an untracked one)."""
    if row.startswith("? "):
        return row[2:]
    return row.split(" ", 8)[-1]


def _lease_dirty(root, record, emit=_say):
    """The uncommitted rows of the lease's console tree and each submodule tree it holds; a tree already gone holds none. A row whose content the live tip holds at its path (`lease_dirty.unwaived`, the reading `leases` and gc use) is waived and named in one `waived:` line; a row whose content differs from the tip's stays, one equal only to an older version of the path included, since landing without it loses the edit (#0231fb7f)."""
    rows = []
    base = pathlib.Path(record["path"])
    for key in [CONSOLE, *sorted(k for k in record.get("base", {}) if k != CONSOLE)]:
        tree = base if key == CONSOLE else base / key
        if not tree.is_dir():
            continue
        found = _dirty_rows(tree)
        if found is None:
            rows.append("%s: git could not read its status" % key)
            continue
        tip = _repo_tip(root, record, key)
        kept = lease_dirty.unwaived(tree, found, tip)
        for row in found:
            if row not in kept:
                shown = _row_path(row) if key == CONSOLE else "%s/%s" % (key, _row_path(row))
                emit("waived: %s %s (content equals the live branch)" % (record["id"], shown))
        found = kept
        if worktree_land_run._in_progress([tree]):
            # A lease stopped mid-rebase (`worktree refresh --resolve`) holds no landable tip, conflicted or not.
            found = ["a cherry-pick, merge or rebase in progress", *found]
        rows += [row if key == CONSOLE else "%s: %s" % (key, row) for row in found]
    return rows


def _box_text(root, plan, sig):
    """The text of the OPEN box `sig` of the plan a `Plan-Box:` trailer names: its line and the indented lines under it, without the tick record lines. None when the plan or the open box is not found."""
    resolved = _hook_module("wl_planbox").resolve_plan(root, plan)
    if not resolved:
        return None
    lines = resolved[1].splitlines()
    for index, raw, _body, found in _hook_module("wl_planrec").open_boxes(resolved[1]):
        if found != sig:
            continue
        text = [raw]
        for line in lines[index + 1 :]:
            if not line.startswith((" ", "\t")) or not line.strip():
                break
            if line.strip().startswith("- ["):
                break
            if line.strip().startswith("(ticked)"):
                continue
            text.append(line)
        return "\n".join(text)
    return None


def _review_commit(root, me):
    """`worklist.py --review-commit <me>` as a process, bounded by `worktree_land_run.step_run` (item #12c0af81): (rc, its output)."""
    done = worktree_land_run.step_run(
        [sys.executable, str(root / WORKLIST_REL), "--review-commit", me], root, "review-commit"
    )
    return done.returncode, (done.stdout or "") + (done.stderr or "")


LAND_WORKER = "land:%s"
CLOSE_SHA = 12


def _same_agent(worker, agent):
    """True when an item's worker names the lease's writer: equal, or one id ends with the other (a lease records the full agent id, an item may carry its tail)."""
    if not worker or not agent:
        return False
    short, full = sorted((worker, agent), key=len)
    return len(short) >= 8 and full.endswith(short)


def items_to_close(items, lease_id, agent):
    """The ids of the open items a landing of `lease_id` closes (operator ruling ASKED:2026-12-04T17:57Z): each leased to the placeholder worker `land:<lease id>`, and each whose text names the lease id as a whole word and is leased to the lease's writer `agent`."""
    named = re.compile(r"(?<![\w-])%s(?![\w-])" % re.escape(lease_id))
    found = []
    for item in items or ():
        if item.get("state") in ("x", "~"):
            continue
        worker = str(item.get("worker") or "")
        if worker == LAND_WORKER % lease_id or (
            named.search(str(item.get("text") or "")) and _same_agent(worker, agent)
        ):
            found.append(str(item["id"]))
    return found


def superseded_landed(root, lease_id):
    """The landed shas the superseded ledger names for `lease_id`, in ledger order and each once: the commits that already held the changes of its skipped picks. A dropped row, a `pending:` row and a row with no landed sha name none."""
    found = []
    for row in _ledger_rows(root):
        landed = str(row.get("landed") or "")
        if (
            row.get("lease") != lease_id
            or row.get("dropped")
            or not landed
            or landed.startswith(PENDING_PREFIX)
        ):
            continue
        if landed not in found:
            found.append(landed)
    return found


def close_items(root, me, lease_id, agent, landed_shas, *, items=None):
    """Tick every item `items_to_close` names with `landed <lease> as commit:<sha> ...` through `worklist.py --tick`. `(rc, lines)`; rc 1 when the worklist cannot be read or a tick is refused, each named."""
    if items is None:
        with _project_env(root):
            items = _read_items(root)
    if items is None:
        return 1, [
            "close-items: the worklist could not be read, so no item of lease %s is closed"
            % lease_id
        ]
    ids = items_to_close(items, lease_id, agent)
    if not ids:
        return 0, ["close-items: no open item names lease %s" % lease_id]
    if not landed_shas:
        # Every pick applied to nothing and was skipped as superseded: the run landed no commit, and the superseded ledger names the commits that already held each change.
        landed_shas = superseded_landed(root, lease_id)
    if not landed_shas:
        return 1, [
            "close-items: #%s not ticked: lease %s has no landed commit in the run nor in the superseded ledger, so no evidence names one"
            % (item_id, lease_id)
            for item_id in ids
        ]
    # Each sha as `commit:<sha>`: the tick verb refuses evidence that names no commit, so a bare sha list left every landed item open (2026-12-07, entries 615 and 607).
    evidence = "landed %s as %s" % (
        lease_id,
        " ".join("commit:" + s[:CLOSE_SHA] for s in landed_shas),
    )
    rc, lines = 0, []
    for item_id in ids:
        done = worktree_land_run.step_run(
            [
                sys.executable,
                str(pathlib.Path(root) / WORKLIST_REL),
                "--tick",
                me,
                item_id,
                evidence,
            ],
            root,
            "close-items #%s" % item_id,
        )
        if done.returncode:
            rc = 1
            tail = ((done.stdout or "") + (done.stderr or "")).strip()[-400:]
            lines.append(
                "close-items: #%s not ticked (rc=%d): %s" % (item_id, done.returncode, tail)
            )
        else:
            lines.append("close-items: ticked #%s: %s" % (item_id, evidence))
    return rc, lines


def _box_judge(root, me, lease_id, accepts):
    """`(lines, rc)` of the landing's `judge` step (PLAN-box-lease-binding D4): `worklist.py --box-judge <me> --lease <lease_id> --accepts <file> --write` over the accept results this landing ran, `accepts` being `run.accepts` rows. The verb ticks only a box the judge calls `tick`; an `unjudged` box is a line with rc 0 and the box stays open. Every way the step cannot run is rc 1 with a line naming it: the accept results unwritable, the verb not started, or the verb red."""
    try:
        fd, name = tempfile.mkstemp(prefix="land-accepts-", suffix=".json")
    except OSError as exc:
        return ["judge: the accept results could not be written for the judge: %s" % exc], 1
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump(accepts, handle)
    except (OSError, TypeError, ValueError) as exc:
        os.unlink(name)
        return ["judge: the accept results could not be written for the judge: %s" % exc], 1
    try:
        done = worktree_land_run.step_run(
            [
                sys.executable,
                str(root / WORKLIST_REL),
                "--box-judge",
                me,
                "--lease",
                lease_id,
                "--accepts",
                name,
                "--write",
            ],
            root,
            "judge",
        )
    except OSError as exc:
        return ["judge: worklist.py --box-judge could not start: %s" % exc], 1
    finally:
        os.unlink(name)
    lines = ((done.stdout or "") + (done.stderr or "")).splitlines()
    if done.returncode:
        lines.append("judge: worklist.py --box-judge exited %d" % done.returncode)
    return lines, done.returncode


def _batch_item(root, lease_id, me):
    """The `worktree_land_run.BatchLease` of one lease: its plan (`land_plan` refuses first), the steps that read its record and the worklist, its writer and its dirty rows."""
    plan = _land_run_plan(root, lease_id)
    record = _record_of(root, lease_id)
    agent = str(record.get("agent") or "")
    steps = worktree_land_run.AllSteps(
        judge=lambda accepts: _box_judge(root, me, lease_id, accepts),
        review_commit=lambda: _review_commit(root, me),
        gc=lambda: run_gc(root, write=True, only=lease_id),
        box_text=lambda plan_name, sig: _box_text(root, plan_name, sig),
        close_items=lambda shas: close_items(root, me, lease_id, agent, shas),
    )
    return worktree_land_run.BatchLease(plan, steps, agent, tuple(_lease_dirty(root, record)))


def _batch_item_or_refused(root, lease_id, me):
    """`_batch_item`, except a lease `land_plan` refuses (a closed Plan-Box, a missing trailer) becomes a `refused_lease`, so `land_batch` defers it alone with the refusal text and the rest of the batch lands. So does a lease with no record (batch 2900 lost 8 leases to `no lease record agent-aedec30c08b300216`): its plan names the main checkout, and `land_batch` judges the batch's checkout from the leases it may land. A single-lease `land <id>` does not come through here and still refuses."""
    try:
        return _batch_item(root, lease_id, me)
    except LeaseRefusedError as exc:
        main = _main_checkout(root)
        record = main / ".git" / RECORD_DIR / ("%s.json" % lease_id)
        if not record.is_file():
            return worktree_land_run.refused_lease(
                main, lease_id, "%s (no file %s)" % (exc, record)
            )
        live = _live_dir(root, _record_of(root, lease_id))
        return worktree_land_run.refused_lease(live, lease_id, exc)


def _cmd_all(lease_id, me, bench_unapplied):
    """`land <id> --all --me <me>` (PLAN-landing-all D1): the whole landing as one run, `worktree_land_run.land_all` over this lease."""
    try:
        root = _main_checkout(paths.repo_root())
        item = _batch_item(root, lease_id, me)
        return worktree_land_run.land_all(
            item.plan,
            me,
            item.steps,
            emit=_say,
            agent=item.agent,
            lease_dirty=item.lease_dirty,
            bench_unapplied=bench_unapplied,
            holds=lambda landed, emit: _release_holds_in(root, me, emit, landed),
        )
    except (OSError, RuntimeError, ValueError, subprocess.SubprocessError) as exc:
        log.error("refused: %s" % exc)
        return 1


def _release_holds_in(root, me, emit, landed):
    with _project_env(root):
        return release_holds(root, me, emit, landed=landed)


def batch_all_ids(root, me):
    """`(ids, skipped)` for `land --batch-all`: the finished, clean, unheld leases of session `me` with unlanded commits, oldest first, by `worktree_land_run.select_batch`. A writer is finished by the same proof gc asks for (`_unproven_idle`: the harness's finished mark, or no sign of a writer)."""
    root = _main_checkout(root)
    with _project_env(root):
        world = _read_world(root)
        live = _read_live(root)

        def unfinished(row):
            path = root / spike.HOLDER / row["id"]
            return _unproven_idle(world, live, path, world.records.get(row["id"]))

        return worktree_land_run.select_batch(lease_rows(root), me, unfinished)


def _record_deferrals(root, lines):
    """Write what this batch deferred into the land queue's event log (`land_queue.record_batch_deferrals`), so the Stop hook reads a hand-started batch's deferrals (an open area, a pick conflict) as it reads a queue entry's. A queue that cannot be written is named on stderr and never changes the batch's result."""
    try:
        land_queue = importlib.import_module("rediacc_ci.dev.land_queue")
        land_queue.record_batch_deferrals(land_queue.common_dir(root), "\n".join(lines))
    except (OSError, RuntimeError, ValueError, subprocess.SubprocessError) as exc:
        log.error("the batch's deferrals could not be recorded in the land queue: %s" % exc)


def _cmd_batch(ids, me, bench_unapplied):
    """`land --batch <id>... --all --me <me>` and `land --batch-all --all --me <me>` (finding #401d5201): `worktree_land_run.land_batch` over the leases in order. Every lease's plan is read before anything lands; a lease whose commits are refused is deferred alone with the refusal text."""
    try:
        root = _main_checkout(paths.repo_root())
        if ids is None:
            ids, skipped = batch_all_ids(root, me)
            for lease_id, why in skipped:
                _say("skipped: lease %s: %s" % (lease_id, why))
            if not ids:
                log.error("refused: --batch-all found no finished lease of %s to land" % me)
                return 1
            # A hand batch beside the land-queue drainer voids its readings (operator ruling ASKED:2026-12-09T13:53Z).
            # land_queue imports worktree_land_run, which reaches this module through branch_sync and landing_promote, so it is read at call time.
            land_queue = importlib.import_module("rediacc_ci.dev.land_queue")
            refusal = land_queue.batch_all_refusal(root, ids, me)
            if refusal:
                log.error("refused: %s" % refusal)
                return 1
            _say("batch: %d lease(s) of %s: %s" % (len(ids), me, " ".join(ids)))
        items = [_batch_item_or_refused(root, lease_id, me) for lease_id in ids]
        seen = []

        def say(line):
            seen.append(str(line))
            _say(line)

        try:
            return worktree_land_run.land_batch(
                items,
                me,
                emit=say,
                bench_unapplied=bench_unapplied,
                holds=lambda landed, emit: _release_holds_in(root, me, emit, landed),
            )
        finally:
            _record_deferrals(root, seen)
    except (OSError, RuntimeError, ValueError, subprocess.SubprocessError) as exc:
        log.error("refused: %s" % exc)
        return 1


def _parse_batch(args):
    """`(ids or None for --batch-all, rest)` when the args name a batch, `(False, args)` when they do not, or `(None, None)` after an error line."""
    batch, every = "--batch" in args, "--batch-all" in args
    if not batch and not every:
        return False, args
    if batch and every:
        log.error("--batch <id>... and --batch-all are two spellings of one run; give one")
        return None, None
    rest = [a for a in args if a not in ("--batch", "--batch-all")]
    if rest.count("--all") != 1 or [a for a in rest if a.startswith("-") and a != "--all"]:
        log.error("--batch and --batch-all take --all --me <prefix> and no other flag")
        return None, None
    ids = [a for a in rest if a != "--all"]
    if every:
        if ids:
            log.error("--batch-all picks the leases itself and takes no id")
            return None, None
        return None, []
    if not ids:
        log.error("--batch takes one or more lease ids")
        return None, None
    repeated = sorted({i for i in ids if ids.count(i) > 1})
    if repeated:
        log.error("--batch names %s more than once" % ", ".join(repeated))
        return None, None
    return ids, []


def _take_values(args, flag):
    """`(values, rest)`: every value given after `flag`, and the args without them; None for the values when one is missing."""
    values, rest = [], []
    it = iter(args)
    for arg in it:
        if arg != flag:
            rest.append(arg)
            continue
        value = next(it, "")
        if not value or value.startswith("-"):
            return None, rest
        values.append(value)
    return values, rest


def cmd_land(args):
    me = ""
    if "--me" in args:
        at = args.index("--me")
        me = args[at + 1] if at + 1 < len(args) else ""
        args = args[:at] + args[at + 2 :]
        if not me or me.startswith("-"):
            log.error("--me takes a session id prefix")
            return 1
    if "--queue" in args:
        try:
            land_queue = importlib.import_module("rediacc_ci.dev.land_queue")
            return land_queue.cmd_queue(args, me, land_queue.common_dir(paths.repo_root()))
        except (OSError, RuntimeError) as exc:
            log.error("refused: land --queue: %s" % exc)
            return 1
    bench, args = _take_values(args, "--bench-unapplied")
    if bench is None:
        log.error("--bench-unapplied takes a migration tag")
        return 1
    batch, rest = _parse_batch(args)
    if rest is None:
        return 1
    if batch is not False:
        if not me:
            log.error("--batch and --batch-all take --all --me <prefix>")
            return 1
        return _cmd_batch(batch, me, bench)
    ids = [a for a in args if not a.startswith("-")]
    flags = [a for a in args if a.startswith("-")]
    if len(ids) != 1 or any(f not in ("--ticks", "--run", "--all") for f in flags):
        log.error(
            "land takes one lease id, then --all --me <prefix>, --run [--me <prefix>] or --ticks [--run]"
        )
        return 1
    if "--all" in flags:
        if len(flags) != 1 or not me:
            log.error("--all stands alone and takes --me <prefix>")
            return 1
        return _cmd_all(ids[0], me, bench)
    if bench:
        log.error("--bench-unapplied belongs to --all")
        return 1
    if "--run" in flags and "--ticks" not in flags:
        return _cmd_run(ids[0], me)
    if me:
        log.error("--me belongs to --run and --all")
        return 1
    if "--ticks" in flags:
        return _cmd_ticks(ids[0], flags)
    args = ids
    notes: list[str] = []
    try:
        lines = land_plan(paths.repo_root(), args[0], notes)
    except (OSError, RuntimeError, ValueError, subprocess.SubprocessError) as exc:
        log.error("refused: %s" % exc)
        return 1
    if not lines:
        log.info("nothing to land in %s" % args[0])
    for note in notes:
        log.info(note)
    sys.stdout.write("".join(line + "\n" for line in lines))
    sys.stdout.flush()
    return 0


LEASES_HELP = """\
Usage: ./run.sh worktree leases [--json]

Read-only. List every lease with its owner, base, dirty count, unlanded
commits per repo and the plan boxes its record names (`declared` by
`lease --box` or `bind`, `trailer` from a commit's `Plan-Box:` at the pin move).
The unlanded commits are the ones `land <id>` picks; a commit only the reflog
keeps is listed apart as reflog-only, as the dry reading and gc name it.
"""
GC_HELP = """\
Usage: ./run.sh worktree gc [--write] [--id <id>]
       ./run.sh worktree gc --slim [--write] [--id <id>]

List every lease tree and pin as DELETE or KEEP with the rule that keeps it.
Nothing changes without --write, which deletes what passes every rule:

  1. the tree is a direct child of .claude/worktrees and a linked tree of this
     checkout's store, its record names that path, and it is no symlink;
  2. no live writer, live worklist item or process holds it, and a sweep of every
     tree also keeps one made in the last 10 minutes with no finished writer, and
     one whose unfinished writer's transcript moved in that window: naming a tree
     with --id drops these two, since a writer starting leaves no other trace;
  3. the tree and each submodule have no uncommitted or untracked path, a moved
     gitlink row (SC..) excepted, since the submodule is judged on its own;
  4. every commit of HEAD and of the pin, in each repo, is landed on the live tip,
     and so is every reflog-only commit (one an aborted rebase made is not work).

Ignored files do not keep a tree and die with it, so a result worth keeping goes
in a report or a commit. A pin of a removed tree goes with its record once its
commits are landed. `--write --id <id>` exits 1 when that lease was kept.

  --discard-dirty '<reason>'  with --write --id only: waive rule 3's uncommitted
     paths for that one tree, after the lead has shown they are already on the
     live tip or superseded there (the reason, at least 20 characters, is printed
     with the deletion). Every other rule still applies, unlanded commits included.
  --superseded-by <lease-sha>=pending:<lease-id> --reason '<why>'  with --write --id only:
     name an unlanded commit whose change waits in a second lease that is still live (the
     id of another lease of this store). The Stop hook reads the commit as landed only
     while that lease has a holder or unlanded commits, so collecting it makes the commit
     unlanded again.
  --superseded-by <lease-sha>=<landed-sha> --reason '<why>'  with --write --id only:
     name an unlanded commit of that lease whose change already landed through
     another commit (a duplicate fix whose pick conflicts). One flag per commit, or a
     bare <landed-sha> when the lease holds exactly one. Each landed sha must be an
     ancestor of the live tip and change every path its lease commit changes, every
     unlanded commit must be named, and the reason
     needs at least 20 characters. The waiver is recorded in
     .git/rediacc-worktrees/superseded.jsonl, which the Stop hook reads as landed.
     A lease sha may be a full sha or any unambiguous prefix of one.
  --drop <lease-sha> --reason '<why>'  with --write --id only: give up an unlanded
     commit that a different design replaced or nobody wants any more, so no landed
     twin exists (a landed fix of the same finding that lacks one of the commit's
     files, such as a test written for the replaced design, is such a case, and
     --superseded-by refuses it naming this flag). Repeatable, mixable with --superseded-by (every unlanded commit
     must be named by one of the two), and the reason needs at least 20 characters.
     The drop (sha, subject, reason, UTC time) is recorded in the same ledger.
  --slim  delete only the seeded dependencies (every node_modules and the seeded
     build output) of each lease nothing works in: no process inside it, no live
     writer, not fresh, no land or refresh on it, no uncommitted path. Unlanded
     commits and live worklist items do not keep it; commits, git trees and
     tracked files stay. Prints the bytes held and freed per lease and in total
     (each inode once). --write deletes and marks the record `slimmed`;
     `worktree refresh` and `worktree lease --reseed <id>` seed it again.
"""
RULE_PLACE = "rule 1"
RULE_LIVE = "rule 2"
RULE_CLEAN = "rule 3"
RULE_LANDED = "rule 4"
PER_TREE_REFS = ("refs/worktree", "refs/bisect", "refs/rewritten")
SHA_SHOWN = 12
# The word every reader names a commit only the reflog keeps by (`repo_commits`).
STRANDED_WORD = "reflog-only"
ROSTER_ERRORS = (OSError, ValueError, RuntimeError, AttributeError, TypeError, KeyError)
# How long a sweep believes a writer may be on a tree with nothing else to show for it. The harness writes an agent's meta 1 to 3 seconds after the record (measured 2026-11-05), and a lead hands a `./run.sh worktree lease` tree to a writer it has yet to spawn.
WRITER_DOUBT_S = 600
IGNORED_NOTE = "ignored files do not keep a tree and are deleted with it"


class World(NamedTuple):
    """The one reading of git's lease facts a listing rests on."""

    root: pathlib.Path
    tip: str
    stores: dict
    pins: dict
    listed: dict
    records: dict
    policy: object
    holds: dict
    items: list | None


class Facts(NamedTuple):
    """One lease read across its repos: `repos` is {key: {"dirty", "commits", "stranded"}} (`repo_commits`' unlanded and reflog-only commits), `problems` the phrases that keep it, `subs` the submodule trees it holds."""

    repos: dict
    problems: list
    subs: list


class GcRow(NamedTuple):
    lease_id: str
    path: str
    why: list
    subs: list
    # "tree" on disk, "gone" for a pin or record whose tree is removed, "outside" for what this verb never touches, "landing" for the landing record's tree (never touched either).
    kind: str


@contextlib.contextmanager
def _project_env(root):
    """The hook modules find the worklist and the transcripts from this variable, so a listing of `root` reads the worklist of `root`."""
    # The whole environment is saved and put back, so this module never reads the variable by name: the root conftest pops it for every test, and a reader outside `.claude/` would see it vanish.
    saved = dict(os.environ)
    os.environ["CLAUDE_PROJECT_DIR"] = str(root)
    try:
        yield
    finally:
        os.environ.clear()
        os.environ.update(saved)


def _quiet(cwd, *args):
    """stdout, or None when git failed. `--no-optional-locks` keeps a listing from rewriting a tree's index, which the Stop hook's signature reads."""
    done = spike.git(cwd, "--no-optional-locks", *args)
    return done.stdout if done.returncode == 0 else None


def _under(path, parent):
    return path == parent or path.startswith(parent + os.sep)


def _read_records(root):
    """{file stem: record}. An unreadable record stays as None, because it is still a claim on a tree."""
    found = {}
    for path in sorted((root / ".git" / RECORD_DIR).glob("*.json")):
        try:
            record = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            record = None
        found[path.stem] = record if isinstance(record, dict) else None
    return found


def _read_world(root):
    """Stores, pins, linked trees and records. A store git cannot read refuses the whole run, since a pin not seen is a pin not judged."""
    watch = _hook_module("wl_worktrees")
    holds = watch.read_holds(root / ".git")
    stores = dict(watch.stores(root / ".git"))
    pins: dict = {}
    listed = {}
    for key, store in stores.items():
        refs = _quiet(store, "for-each-ref", "--format=%(objectname) %(refname)", spike.PIN_SPACE)
        trees = _quiet(store, "worktree", "list", "--porcelain")
        if refs is None or trees is None:
            message = "git could not read the store %s" % store
            raise LeaseRefusedError(message)
        for line in refs.splitlines():
            sha, _, ref = line.partition(" ")
            pins.setdefault(ref[len(spike.PIN_SPACE) :], {})[key] = sha
        listed[key] = watch.parse_list(trees)[1:]
    return World(
        root=root,
        tip=live_tip(root),
        stores=stores,
        pins=pins,
        listed=listed,
        records=_read_records(root),
        policy=spike.load_commit_policy(),
        holds=holds,
        items=_read_items(root) if holds else [],
    )


def _read_items(root):
    """The worklist's folded items, or None when they cannot be read (a hold then keeps its tree, since its reason cannot be checked)."""
    core = _hook_module("wl_core")
    try:
        worklist = core.worklist_for(core.project_start({"cwd": str(root)}))
        return list(_hook_module("wl_store").load(worklist, sync=False).items)
    except ROSTER_ERRORS:
        return None


def superseder_commit(root, lease_id):
    """The newest commit on the live branch carrying a `Supersedes-Lease: <lease_id>` trailer line, or "" for none or when git cannot say (PLAN-lease-backlog.md LB7). Such a commit names the never-held copy's superseder as `--by` would: on 2026-12-20 nine superseded leases were held never with no `--by`, and gc kept every one of them while the disk filled. One `git log` per tree and HEAD answers every lease (`_superseders`, review f02bda22.3)."""
    head = (_quiet(root, "rev-parse", "HEAD") or "").strip()
    return _superseders(str(root), head).get(lease_id, "") if head else ""


@functools.lru_cache(maxsize=8)
def _superseders(root, head):
    """{lease id: newest sha} of every `Supersedes-Lease:` trailer reachable from `head` in the tree at `root`; empty when git cannot say."""
    found = _quiet(
        root,
        "log",
        "--format=%H%x00%(trailers:key=Supersedes-Lease,valueonly,separator=%x01)",
        "--extended-regexp",
        "--grep=^Supersedes-Lease: ",
        head,
    )
    out = {}
    for line in (found or "").splitlines():
        sha, _, ids = line.partition("\0")
        for raw in ids.split("\x01"):
            lease_id = raw.strip()
            if lease_id and lease_id not in out:
                out[lease_id] = sha.strip()
    return out


def _never_superseded(world, lease_id, hold):
    """True for a `never` hold whose superseder is named: by its own `--by`, or by a landed `Supersedes-Lease:` commit (`superseder_commit`)."""
    return bool(hold.get("never")) and bool(
        hold.get("by") or superseder_commit(world.root, lease_id)
    )


def _hold_problem(world, lease_id):
    """The phrase a hold keeps its tree by, or "" for no hold, a hold whose target landed (a hold cannot outlive its reason), a `never` hold whose superseder is named (gc collects that copy), and a hold the Stop hook does not honour either (`hold_check`: not the full item id, not the owner's). A `needs-decision` hold keeps the tree and says so (rail 5 (c))."""
    hold = world.holds.get(lease_id)
    if hold is None:
        return ""
    if hold.get("broken"):
        return "its hold record could not be read"
    watch = _hook_module("wl_worktrees")
    if hold.get("never"):
        return (
            ""
            if _never_superseded(world, lease_id, hold)
            else "held never (a superseded copy; name its superseder with --by)"
        )
    if world.items is None:
        return "held for %s: %s (the worklist could not be read)" % (
            watch.hold_target(hold),
            hold["reason"],
        )
    found, why = watch.hold_check(hold, world.items, world.records.get(lease_id) or {})
    if found:
        state = found.get("state") if isinstance(found, dict) else ""
        decide = (
            " [needs-decision: %s]" % (hold.get("state_why") or "?")
            if state == watch.HOLD_STATE_DECIDE
            else ""
        )
        return "held for %s: %s%s" % (watch.hold_target(hold), hold["reason"], decide)
    if why.startswith(watch.HOLD_STATE_DECIDE):
        return "held for %s: %s [%s]" % (watch.hold_target(hold), hold["reason"], why)
    return ""


def _is_moved_gitlink(row):
    """A `--porcelain=v2` row of a gitlink whose commit moved and nothing else: unstaged, and `SC..` says the submodule holds no modified and no untracked path."""
    fields = row.split(" ", 8)
    return (
        len(fields) == 9
        and fields[:3] == ["1", ".M", _hook_module("wl_worktrees").GITLINK_MOVED]
        and fields[3:6] == [GITLINK_MODE] * 3
    )


def _dirty_rows(tree):
    """The status rows that keep `tree`, or None when git could not say. Both flags are spelled out, because `status.showUntrackedFiles` and a `.gitmodules` `ignore` line would otherwise hide rows."""
    text = _quiet(
        tree, "status", "--porcelain=v2", "--untracked-files=all", "--ignore-submodules=none"
    )
    flags = _quiet(tree, "ls-files", "-v", "-z")
    if text is None or flags is None:
        return None
    rows = [row for row in text.splitlines() if row and not _is_moved_gitlink(row)]
    # `status` skips a modified file flagged skip-worktree (`S`) or assume-unchanged (lowercase), so the flag itself keeps the tree.
    rows += [
        "flag %s" % entry[2:]
        for entry in flags.split("\0")
        if entry[:1] and (entry[0] == "S" or entry[0].islower())
    ]
    return rows


def refresh_replaced(record, key):
    """{sha: times the reflog named it when the refresh finished} for the heads `./run.sh worktree refresh` replaced in repo `key` of this lease: each refresh that rebased the tree writes the head it had before under `REFRESH_REPLACED`, and the count under `REFRESH_SEEN` (None for a record that has none)."""
    listed = ((record or {}).get(REFRESH_REPLACED) or {}).get(key) or []
    seen = ((record or {}).get(REFRESH_SEEN) or {}).get(key) or {}
    return {sha: seen.get(sha) for sha in listed if isinstance(sha, str) and sha}


def _hidden_tips(tree, known, replaced=()):
    """Commits only this tree's reflog or per-worktree refs hold, which die with its admin directory: a second rewrite leaves its first attempt in neither HEAD nor the pin. None when git could not say.

    A head a refresh's rebase replaced is no hidden tip: the rebase carried its commits into HEAD, where they are judged, or dropped the ones its base already held, and an old patch whose conflict the refresh settled can never land as it was. `replaced` maps those heads to how often the reflog named them as the refresh recorded them (`refresh_replaced`), so a rebase by hand, onto any commit, leaves its replaced head judged."""
    logged = _quiet(tree, "log", "-g", "--format=%H", "HEAD")
    refs = _quiet(tree, "for-each-ref", "--format=%(objectname)", *PER_TREE_REFS)
    if logged is None or refs is None:
        return None
    # A replaced head the reflog names more often than the refresh left it was checked out again (a reset by hand), so it is judged.
    named = logged.split()
    gone = {
        sha for sha, times in dict(replaced).items() if times is None or named.count(sha) <= times
    }
    thrown = _aborted_rebase_copies(tree)
    tips = [sha for sha in dict.fromkeys((logged + refs).split()) if sha not in gone | thrown]
    if not tips:
        return []
    # The replaced heads stand with the known ones: their older reflog ancestors are carried into HEAD too, so they are no hidden tips either.
    alone = _quiet(tree, "rev-list", *tips, "--not", *known, *gone)
    if alone is None:
        return None
    reached = set(alone.split())
    return [sha for sha in tips if sha in reached]


REBASE_START = re.compile(r"^rebase(?: -i)? \(start\)")
REBASE_ABORT = re.compile(r"^rebase(?: -i)? \(abort\)")
REBASE_FINISH = re.compile(r"^rebase(?: -i)? \(finish\)")
REBASE_STEP = re.compile(r"^(?:rebase(?: -i)? \(|commit)")
RESET_TO = "reset: moving to "


# What a rebase pick, an amend and a commit that ends a conflicted pick all carry over from the commit they copy.
AUTHORSHIP = "%H%x00%an%x00%ae%x00%at%x00%s"


def _originals(tree, start, onto, made):
    """The members of `made` that copy a commit the rebase of `start` onto `onto` replayed, by AUTHORSHIP. A read git could not make answers none, so every member stays judged."""
    if not made:
        return set()
    own = _quiet(tree, "log", "--no-walk", "--format=" + AUTHORSHIP, *sorted(made))
    held = _quiet(tree, "log", "--format=" + AUTHORSHIP, start, "--not", onto)
    if own is None or held is None:
        return set()
    keys = {ln.split("\0", 1)[1] for ln in held.splitlines() if "\0" in ln}
    rows = [ln.split("\0", 1) for ln in own.splitlines() if "\0" in ln]
    return {sha for sha, key in rows if key in keys}


def _aborted_rebase_copies(tree):
    """The commits a rebase made and then gave up: every head a rebase entry (or a commit at one of its stops) wrote between its `rebase (start)` and a `rebase (abort)`, or a `reset: moving to` back onto the head the rebase started from.
    HEAD went back to that head, which still holds the originals of the copies, so a copy is no work of its own (worklist #d7a6b276: the copies an aborted `worktree refresh --resolve` left read as unlanded in leases 893 and 909, which land never picks).
    A rebase that finishes, or that the reflog leaves any other way, keeps every head it made judged.
    A head whose author, author date and subject match no commit the rebase replayed (`_originals`) is new work written at a stop, which nothing else holds, so it stays judged too. An unreadable reflog gives up nothing."""
    logged = _quiet(tree, "log", "-g", "--format=%H%x00%gs", "HEAD")
    if logged is None:
        return set()
    # Oldest first: an entry's old head is the new head of the entry before it.
    entries = [ln.split("\0", 1) for ln in reversed(logged.splitlines()) if "\0" in ln]
    thrown: set[str] = set()
    start: str | None = None
    onto = ""
    made: set[str] = set()
    for i, (new, subject) in enumerate(entries):
        old = entries[i - 1][0] if i else ""
        if REBASE_START.match(subject):
            start, onto, made = old, new, set()
        elif start is None:
            continue
        elif REBASE_ABORT.match(subject) or (subject.startswith(RESET_TO) and new == start):
            if new == start:
                thrown |= _originals(tree, start, onto, made)
            start, made = None, set()
        elif REBASE_FINISH.match(subject) or not REBASE_STEP.match(subject):
            start, made = None, set()
        else:
            made.add(new)
    return thrown - {entries[-1][0]} if entries else thrown


# A reflog entry that rewrote the head before it in place: an amend, or a step inside a rebase already under way. `rebase (start)` (a rebase by hand begins), `rebase (finish)` (it ends, replacing nothing) and a plain `commit` (HEAD moved on, keeping the head as a parent) replace nothing in place.
REWRITE_IN_PLACE = re.compile(r"^(?:commit \(amend\)|rebase \((?!start\)|finish\)))")


def _rewritten_in_place(tree, hidden):
    """The members of `hidden` that every reflog entry moving HEAD off them rewrote in place (`REWRITE_IN_PLACE`): only those are read through a rewritten twin. A head a rebase by hand started from, or one a later commit built on, stays judged by patch-id and `-x` alone, so neither a hand rebase's replaced head nor a same-subject commit it dropped reads as landed (d18586354b). An unreadable reflog reads as no rewrite."""
    if not hidden:
        return set()
    logged = _quiet(tree, "log", "-g", "--format=%H%x00%gs", "HEAD")
    if logged is None:
        return set()
    entries = [ln.split("\0", 1) for ln in logged.splitlines() if "\0" in ln]
    moves: dict[str, list[str]] = {}
    # Newest first: the entry before index i in this list is the one that moved HEAD off entry i.
    for i in range(1, len(entries)):
        moves.setdefault(entries[i][0], []).append(entries[i - 1][1])
    return {
        sha
        for sha in hidden
        if moves.get(sha) and all(REWRITE_IN_PLACE.match(m) for m in moves[sha])
    }


class Reading(NamedTuple):
    """What one repo of a lease holds that the live tip lacks. `unlanded` is what land picks (HEAD's and the pin's commits); `stranded` is the commits only the reflog or a per-tree ref keeps, which land never picks and gc never loses; `problems` are gc's rule 4 phrases for both and for a merge."""

    unlanded: list
    stranded: list
    problems: list


def repo_commits(tree, key, head, pin, tip, base, replaced=(), reflog=True):
    """THE ONE READING of what a lease repo holds that the live `tip` lacks: `land` (`_repo_plan`), `leases` and `gc` (`_repo_facts`, `_store_facts`) all read through it, so they give one answer (worklist #d7a6b276: the dry reading said "nothing to land" while the listing and gc counted reflog heads as unlanded commits). A patch-equivalent commit, or one a `-x` line, a `Lease-Landed-As:` row or a superseded-ledger row stands for, is in neither list. `reflog` False reads HEAD and the pin alone, for a repo with no tree on disk. None when git could not say what HEAD and the pin hold."""
    found = unlanded(tree, head, pin, tip, base)
    if found is None:
        return None
    problems, stranded, hidden = [], [], []
    if reflog and head:
        got = _hidden_tips(tree, [head, *([pin] if pin else []), tip], replaced)
        if got is None:
            problems.append("%s: git could not read the reflog of %s" % (RULE_LANDED, key))
        else:
            hidden = got
    rewritten = _rewritten_in_place(tree, hidden)
    for sha in hidden:
        shas = unlanded(tree, sha, "", tip, base, rewritten=sha in rewritten)
        if shas is None:
            problems.append("%s: %s: git could not say what is landed" % (RULE_LANDED, key))
            break
        stranded += [s for s in shas if s not in found and s not in stranded]
    if found:
        shown = " ".join(sha[:SHA_SHOWN] for sha in found)
        problems.insert(
            0, "%s: %s holds %d unlanded commit(s): %s" % (RULE_LANDED, key, len(found), shown)
        )
    if stranded:
        shown = " ".join(sha[:SHA_SHOWN] for sha in stranded)
        problems.append(
            "%s: %s holds %d %s commit(s) land does not pick: %s"
            % (RULE_LANDED, key, len(stranded), STRANDED_WORD, shown)
        )
    named = [ref for ref in (head, pin, *hidden) if ref]
    merges = _quiet(tree, "rev-list", "--merges", *named, "--not", tip) if named else ""
    if merges is None:
        problems.append("%s: %s: git could not list its merges" % (RULE_LANDED, key))
    elif merges.strip():
        problems.append(
            "%s: %s holds the merge %s" % (RULE_LANDED, key, merges.split()[0][:SHA_SHOWN])
        )
    return Reading(found, stranded, problems)


def _reading_or_problem(reading, key):
    if reading is None:
        return Reading([], [], ["%s: %s: git could not say what is landed" % (RULE_LANDED, key)])
    return reading


def _repo_facts(tree, key, tip, pin, base, replaced=()):
    """(entry, problems) for one repo with a tree on disk. HEAD and the pin are both judged: after a rewrite HEAD no longer descends from the pin, and either can hold the only copy. `replaced` are the heads a refresh replaced in this repo (`refresh_replaced`)."""
    if not tip:
        return {"dirty": 0, "commits": []}, ["%s: %s has no live tip" % (RULE_LANDED, key)]
    problems = []
    rows = _dirty_rows(tree)
    if rows:
        # A path whose content the live tip holds keeps nothing a removal could lose (working-tree design 1); one equal only to an older version of the path is an edit the tip lacks and keeps the tree (#0231fb7f). `_lease_dirty` applies the same reading to the land's refusal.
        rows = lease_dirty.unwaived(tree, rows, tip)
    dirty = len(rows or ())
    if rows is None:
        problems.append("%s: git status failed in %s" % (RULE_CLEAN, key))
    elif rows:
        problems.append(
            "%s: %s has %d uncommitted path(s), first %s"
            % (RULE_CLEAN, key, dirty, rows[0].rsplit(" ", 1)[-1])
        )
    head = (_quiet(tree, "rev-parse", "--verify", "HEAD^{commit}") or "").strip()
    if not head:
        problems.append("%s: %s has no readable HEAD" % (RULE_LANDED, key))
        return {"dirty": dirty, "commits": []}, problems
    reading = _reading_or_problem(repo_commits(tree, key, head, pin, tip, base, replaced), key)
    problems += reading.problems
    commits = reading.unlanded
    apart = pin and spike.git(tree, "merge-base", "--is-ancestor", pin, head).returncode != 0
    if apart and commits:
        problems.append(
            "%s: %s HEAD %s does not descend from its pin %s, so both tips stay"
            % (RULE_LANDED, key, head[:SHA_SHOWN], pin[:SHA_SHOWN])
        )
    return {"dirty": dirty, "commits": commits, "stranded": reading.stranded}, problems


def _base_of(record):
    base = (record or {}).get("base")
    return base if isinstance(base, dict) else {}


def _sub_keys(world, path, record):
    """(submodule keys, problems): what the record, the tree's index and the stores' lists each say lives in this tree."""
    keys = {key for key in _base_of(record) if key != CONSOLE}
    problems = []
    stage = _quiet(path, "ls-files", "--stage")
    if stage is None:
        problems.append("%s: git could not read the index of %s" % (RULE_CLEAN, path))
    else:
        keys |= {
            row.split("\t", 1)[1]
            for row in stage.splitlines()
            if row.startswith(GITLINK_MODE + " ")
        }
    for key, rows in world.listed.items():
        for row in rows:
            tree = row.get("worktree", "")
            if not tree.startswith(str(path) + os.sep):
                continue
            if key == CONSOLE:
                problems.append("%s: %s nests the console tree %s" % (RULE_PLACE, path, tree))
            else:
                keys.add(os.path.relpath(tree, path))
    for key in sorted(keys):
        rel = pathlib.PurePath(key)
        if rel.is_absolute() or ".." in rel.parts:
            problems.append("%s: the submodule key %s leaves the tree" % (RULE_PLACE, key))
            keys.discard(key)
    return sorted(keys), problems


def _is_linked_to_store(world, tree, key):
    common = _quiet(tree, "rev-parse", "--path-format=absolute", "--git-common-dir")
    own = _quiet(tree, "rev-parse", "--absolute-git-dir")
    store = _store_of(world.root, key)
    if not common or not own or store is None:
        return False
    return os.path.realpath(common.strip()) == str(store) and common.strip() != own.strip()


def _sub_tree_problem(world, tree, key):
    """Why the submodule directory `tree` holds no repo to judge, or "". Git reports nothing about files in a gitlink directory with no `.git`, so a phrase here is the only thing that sees them."""
    if tree.is_symlink():
        return "%s: %s is a symlink" % (RULE_CLEAN, key)
    if not tree.is_dir():
        return ""
    if not os.path.lexists(tree / ".git"):
        if any(tree.iterdir()):
            return "%s: %s holds files in a gitlink directory with no .git" % (RULE_CLEAN, key)
        return ""
    if not _is_linked_to_store(world, tree, key):
        return "%s: %s is no linked tree of its module store" % (RULE_CLEAN, key)
    return ""


def _store_facts(world, key, pin, head, base, tip=None):
    """(entry, problems) for a repo with no tree on disk: its pin and the HEAD git still lists, read in its store. `tip`, when given, is the live tip of the tree the lease was cut from."""
    store = world.stores[key]
    if tip is None:
        tip = world.tip if key == CONSOLE else spike.out(store, "rev-parse", "HEAD")
    if not tip:
        return {"dirty": 0, "commits": []}, ["%s: %s has no live tip" % (RULE_LANDED, key)]
    reading = _reading_or_problem(repo_commits(store, key, head, pin, tip, base, reflog=False), key)
    return {"dirty": 0, "commits": reading.unlanded, "stranded": []}, reading.problems


def _lease_facts(world, lease_id, path, record):
    """Every repo of one lease. A tree on disk is read in the tree, and whatever pin or listed HEAD no tree answered for is read in its store."""
    pins = world.pins.get(lease_id, {})
    base = _base_of(record)
    repos, problems, subs = {}, [], []
    # A lease cut from the landing tree is landed once the landing branch holds its commits, so its tips are read there.
    landing = _cut_tree(record) == TREE_LANDING
    try:
        console_tip = tree_tip(world.root, TREE_LANDING) if landing else world.tip
        live = _live_dir(world.root, record)
    except LeaseRefusedError as exc:
        why = "%s: cut from the landing tree, %s" % (RULE_LANDED, exc)
        return Facts(repos={}, problems=[why], subs=[])
    if path.is_dir() and not path.is_symlink():
        keys, problems = _sub_keys(world, path, record)
        repos[CONSOLE], more = _repo_facts(
            path,
            CONSOLE,
            console_tip,
            pins.get(CONSOLE, ""),
            base.get(CONSOLE, ""),
            refresh_replaced(record, CONSOLE),
        )
        problems += more
        for key in keys:
            tree = path / key
            why = _sub_tree_problem(world, tree, key)
            if why:
                problems.append(why)
            elif os.path.lexists(tree / ".git"):
                subs.append(key)
                if landing:
                    tip = _repo_tip(world.root, record, key)
                else:
                    tip = spike.out(live / key, "rev-parse", "HEAD")
                repos[key], more = _repo_facts(
                    tree,
                    key,
                    tip,
                    pins.get(key, ""),
                    base.get(key, ""),
                    refresh_replaced(record, key),
                )
                problems += more
    heads = {
        key: row.get("HEAD", "")
        for key, rows in world.listed.items()
        for row in rows
        if _under(row.get("worktree", ""), str(path))
    }
    for key in sorted(set(pins) | set(heads)):
        if key not in repos:
            tip = None
            if landing:
                tip = console_tip if key == CONSOLE else _repo_tip(world.root, record, key)
            repos[key], more = _store_facts(
                world, key, pins.get(key, ""), heads.get(key, ""), base.get(key, ""), tip
            )
            problems += more
    return Facts(repos=repos, problems=problems, subs=subs)


def _place_problem(world, lease_id, path, record):
    """Why rule 1 keeps this id, or "". No git runs in a path this answers for, since it is no lease."""
    if not ID_RE.match(lease_id):
        return "%s: %s is no lease id" % (RULE_PLACE, lease_id)
    if any(pin.startswith(lease_id + "/") for pin in world.pins):
        return "%s: a pin sits below refs/worktrees/%s" % (RULE_PLACE, lease_id)
    if record is not None:
        if str(record.get("id") or lease_id) != lease_id:
            return "%s: its record names the id %s" % (RULE_PLACE, record.get("id"))
        named = os.path.realpath(str(record.get("path") or ""))
        if named != str(path):
            return "%s: its record names %s, outside %s" % (RULE_PLACE, named, spike.HOLDER)
    if not os.path.lexists(path):
        return ""
    if path.is_symlink():
        return "%s: a symlink in the holder" % RULE_PLACE
    if not path.is_dir():
        return "%s: not a directory" % RULE_PLACE
    if os.path.realpath(path) != str(path):
        return "%s: its realpath leaves %s" % (RULE_PLACE, spike.HOLDER)
    if lease_id not in world.records:
        return "%s: no record, so it may be a lease still being made" % RULE_LIVE
    if record is None:
        return "%s: its record cannot be read, and is still a claim on the tree" % RULE_LIVE
    if world.policy.lease_root(str(path)) != str(path):
        return "%s: no linked tree of this checkout's store" % RULE_PLACE
    return ""


def _spawned_nothing(root, owner):
    """Whether `owner` is a session with a transcript and no agent directory: an honest zero, which an unknown or ambiguous prefix is not."""
    report = _hook_module("wl_report")
    core = _hook_module("wl_core")
    projects = [pathlib.Path(d) for d in core.projects_dirs(root, base=report._projects_dir())]
    if any(p.is_dir() for project in projects for p in project.glob(owner + "*")):
        return False
    return any(next(project.glob(owner + "*.jsonl"), None) for project in projects)


def _roster_of(root, owner):
    """[{"id", "tree", "prompt"}] of the session's live agents, or None when nothing can say, which keeps the tree."""
    if owner == DEFAULT_OWNER:
        return []
    if not owner or not ID_RE.match(owner):
        return None
    roster = _hook_module("wl_roster")
    try:
        if roster.session_subagents_dir(str(root), owner) is None:
            return [] if _spawned_nothing(root, owner) else None
        rows, metas = roster.live_estimate(str(root), owner)
    except ROSTER_ERRORS:
        return None
    if rows is None:
        return None
    first_prompt = _hook_module("wl_leasehelp").first_prompt
    return [
        {
            "id": row["id"],
            "tree": (metas.get(row["id"]) or {}).get("worktree") or "",
            "prompt": first_prompt((metas.get(row["id"]) or {}).get("jsonl")),
        }
        for row in rows
    ]


def _read_live(root, *, named=False):
    """What rule 2 reads once per run. A worklist that cannot be read is None, which keeps every tree. `named` is a run about one tree someone named, which `_unproven_idle` leaves alone."""
    scratch = _hook_module("wl_scratch")
    core = _hook_module("wl_core")
    try:
        worklist = core.worklist_for(core.project_start({"cwd": str(root)}))
        leases = scratch.lease_texts(_hook_module("wl_store").load(worklist, sync=False).items)
    except ROSTER_ERRORS:
        leases = None
    return {
        "leases": leases,
        "cwds": scratch.process_cwds(),
        "me": core.resolve_session_id(),
        "rosters": {},
        "named": named,
        "metas": {},
    }


def _agent_holding(rows, lease_id, path, record):
    """The live agent on this tree: by the record, by the harness's own meta, or by a first prompt naming it, the way a lead hands a lease to a writer."""
    scratch = _hook_module("wl_scratch")
    agent = str(record.get("agent") or "")
    for row in rows:
        on_tree = row["tree"] and os.path.realpath(row["tree"]) == path
        named = scratch.lease_holder(lease_id, path, [(row["id"], row["prompt"])])
        if row["id"] == agent or on_tree or named:
            return row["id"]
    return ""


def _metas_of(root, live, owner):
    """{agent id: meta} from the harness's files, read once per owner. No readable owner is {}: the roster has already spoken about that doubt."""
    if owner not in live["metas"]:
        metas = {}
        if owner and owner != DEFAULT_OWNER and ID_RE.match(owner):
            roster = _hook_module("wl_roster")
            try:
                metas = roster.load_metas(roster.session_subagents_dir(str(root), owner))
            except ROSTER_ERRORS:
                metas = {}
        live["metas"][owner] = metas
    return live["metas"][owner]


def _made_at(record):
    """The record's `created_at` as an epoch, or None when it does not read as one."""
    try:
        made = datetime.datetime.strptime(str(record.get("created_at")), "%Y-%m-%dT%H:%M:%S%z")
    except ValueError:
        return None
    return made.timestamp()


def _unproven_idle(world, live, path, record):
    """Rule 2's phrase for a tree nothing proves idle yet, or "". The roster only ESTIMATES who runs, and a clean tree with no agent on file passed every rule, so a sweep needs the harness's own `finished` mark or the time for a writer to have shown up."""
    if live["named"] or record is None or not os.path.lexists(path):
        return ""
    now = time.time()
    agent = str(record.get("agent") or "")
    mine = [
        (aid, meta)
        for aid, meta in _metas_of(world.root, live, str(record.get("owner") or "")).items()
        if aid == agent or (meta["worktree"] and os.path.realpath(meta["worktree"]) == str(path))
    ]
    for aid, meta in mine:
        if meta["finished"]:
            continue
        try:
            quiet = now - meta["jsonl"].stat().st_mtime
        except OSError:
            continue
        if quiet < WRITER_DOUBT_S:
            return "%s: the writer %s has no finished mark and its transcript moved %ds ago" % (
                RULE_LIVE,
                aid,
                quiet,
            )
    if mine and all(meta["finished"] for _, meta in mine):
        return ""
    made = _made_at(record)
    if made is None:
        return "%s: its record names no time it was made" % RULE_LIVE
    if now - made < WRITER_DOUBT_S:
        return "%s: made %ds ago, so its writer may still be starting" % (RULE_LIVE, now - made)
    return ""


def _in_use(world, live, lease_id, path, record):
    """Rule 2's phrases. A subagent's shell does not live between tool calls, so the roster and the worklist speak beside the process list."""
    scratch = _hook_module("wl_scratch")
    text = str(path)
    found = []
    if live["leases"] is None:
        found.append("%s: the worklist cannot be read" % RULE_LIVE)
    else:
        item = scratch.lease_holder(lease_id, text, live["leases"])
        if item:
            found.append("%s: live worklist item #%s names it" % (RULE_LIVE, item))
    inside = [cwd for cwd in live["cwds"] if _under(cwd, text)]
    if inside:
        found.append("%s: %d process(es) work inside it" % (RULE_LIVE, len(inside)))
    owner = str((record or {}).get("owner") or "")
    me = live["me"]
    for session in [owner, *([me] if me and not (owner and me.startswith(owner)) else [])]:
        if session not in live["rosters"]:
            live["rosters"][session] = _roster_of(world.root, session)
        rows = live["rosters"][session]
        if rows is None:
            # An unknown owner is a doubt about this lease; an unknown running session says nothing about it.
            if session == owner and record is not None:
                found.append(
                    "%s: the roster of session %s cannot say" % (RULE_LIVE, owner or "(none)")
                )
            continue
        holder = _agent_holding(rows, lease_id, text, record or {})
        if holder:
            found.append("%s: the live writer %s holds it" % (RULE_LIVE, holder))
    unproven = _unproven_idle(world, live, path, record)
    if unproven and not found:
        found.append(unproven)
    return found


def _judge(world, live, lease_id):
    """One lease tree or leftover pin. An empty `why` passes every rule."""
    path = world.root / spike.HOLDER / lease_id
    record = world.records.get(lease_id)
    place = _place_problem(world, lease_id, path, record)
    if place:
        return GcRow(lease_id, str(path), [place], [], "outside")
    facts = _lease_facts(world, lease_id, path, record)
    why = _in_use(world, live, lease_id, path, record)
    held = _hold_problem(world, lease_id)
    if held:
        why = [held, *why]
    problems = facts.problems
    hold = world.holds.get(lease_id) or {}
    if _never_superseded(world, lease_id, hold):
        # Rail 5 (d): a superseded copy whose superseder is named (its `--by`, or a landed `Supersedes-Lease:` commit) holds nothing to land; its unlanded commits do not keep it.
        problems = [p for p in problems if not _is_unlanded_problem(p)]
    kind = "tree" if os.path.lexists(path) else "gone"
    return GcRow(lease_id, str(path), [*why, *problems], facts.subs if kind == "tree" else [], kind)


def _holder_entries(root):
    holder = root / spike.HOLDER
    return sorted(p.name for p in holder.iterdir()) if holder.is_dir() else []


def _outside_rows(world):
    """Console trees git lists elsewhere, such as an operator's `.worktrees/<MMDD-N>`, each kept by rule 1 and never read. The tree the landing record binds is labelled `landing`, since it is the open PR's checkout rather than debris."""
    holder = str(world.root / spike.HOLDER)
    bound = world.policy.landing_record(str(world.root)) or {}
    claimed = {
        os.path.realpath(str(record.get("path") or ""))
        for record in world.records.values()
        if record
    }
    rows = []
    for row in world.listed.get(CONSOLE, []):
        tree = row.get("worktree", "")
        if os.path.dirname(tree) != holder and tree not in claimed:
            if os.path.realpath(tree) == bound.get("path"):
                why = "%s: %s is the landing tree on %s, which gc never touches" % (
                    TREE_LANDING,
                    tree,
                    bound.get("branch"),
                )
                rows.append(GcRow(os.path.basename(tree), tree, [why], [], TREE_LANDING))
                continue
            why = "%s: %s is no direct child of %s" % (RULE_PLACE, tree, spike.HOLDER)
            rows.append(GcRow(os.path.basename(tree), tree, [why], [], "outside"))
    return rows


def _remove_row(world, row):
    """Unlock, submodule trees, console tree, pins, then the record, only when nothing else survived. Returns what survived. The predicate is the only guard: `--force` is unavoidable, because git refuses any tree with a submodule without it.

    The signals are held for the removal and each goes back to the handler it had before (not forced to the lease's `interrupted`, which would change the disposition for every caller). Left ignored, SIGTERM stayed ignored for the rest of the process and for every child it started afterwards, because an ignored disposition survives exec: a pytest worker that ran a gc test then spawned servers that no `terminate()` could stop.
    """
    before = _signal_handlers()
    try:
        spike.hold_signals()
        return _remove_row_held(world, row)
    finally:
        _restore_signal_handlers(before)


def _remove_row_held(world, row):
    path = pathlib.Path(row.path)
    holder = world.root / spike.HOLDER
    record = dict(world.records.get(row.lease_id) or {})
    if row.kind == "tree":
        record["git_dir"] = spike.out(path, "rev-parse", "--absolute-git-dir").strip()
        _rollback(spike.Repo(world.root, row.subs), path)
    else:
        for key, rows in world.listed.items():
            for listed in rows:
                tree = listed.get("worktree", "")
                if _under(tree, row.path):
                    spike.git(world.stores[key], "worktree", "unlock", tree)
                    spike.unregister(world.stores[key], tree, holder)
    ref = spike.PIN_SPACE + row.lease_id
    survived = [row.path] if os.path.lexists(path) else []
    for store in world.stores.values():
        survived += [tree for tree in spike.listed_trees(store) if _under(tree, row.path)]
    if survived:
        # A pin is the only ref protecting the HEAD of a tree that is still there.
        return survived
    for store in world.stores.values():
        spike.drop_pins(store, ref)
        survived += spike.out(store, "for-each-ref", "--format=%(refname)", ref).splitlines()
    if not survived:
        (world.root / ".git" / RECORD_DIR / ("%s.json" % row.lease_id)).unlink(missing_ok=True)
        _remove_satellites(world.root, record, path)
    return survived


def _gc_rows(world, live, only):
    """Rows in id order, judged lazily so `--write` judges each tree immediately before removing it."""
    rows = _outside_rows(world)
    ids = {*world.records, *world.pins, *_holder_entries(world.root)}
    if only and only not in ids and only not in {row.lease_id for row in rows}:
        message = "no lease, tree or pin named %s" % only
        raise LeaseRefusedError(message)
    merged = [(row.lease_id, row) for row in rows] + [(lease_id, None) for lease_id in ids]
    for lease_id, row in sorted(merged, key=lambda pair: pair[0]):
        if not only or lease_id == only:
            yield row or _judge(world, live, lease_id)


DISCARD_REASON_MIN = 20


def _is_dirty_problem(why):
    """Rule 3's uncommitted-path phrase: the one problem `--discard-dirty` waives (a failed status or a broken tree still keeps it)."""
    return why.startswith(RULE_CLEAN + ":") and "uncommitted path(s)" in why


def _is_unlanded_problem(why):
    """Rule 4's phrase for commits no landed commit stands for: HEAD's and the pin's, or the reflog's alone."""
    return why.startswith(RULE_LANDED + ":") and (
        "unlanded commit(s)" in why or "%s commit(s)" % STRANDED_WORD in why
    )


def _rules_of(whys):
    """The distinct rule names ("rule 2", "rule 4", ...) leading each problem line, in order."""
    return list(dict.fromkeys(w.split(":", 1)[0] for w in whys))


def _unlanded_of(world, lease_id):
    """{repo key: [unlanded shas]} of one lease: what land picks, then what only the reflog keeps, so `gc --superseded-by` and `--drop` can name either."""
    path = world.root / spike.HOLDER / lease_id
    facts = _lease_facts(world, lease_id, path, world.records.get(lease_id))
    found = {}
    for key, row in facts.repos.items():
        shas = [*row["commits"], *(s for s in row.get("stranded") or () if s not in row["commits"])]
        if shas:
            found[key] = shas
    return found


def _pending_alive(world, waiting):
    """ "" when lease `waiting` is live, as the Stop hook's `pending_alive` reads it (a holder or unlanded commits of its own), else why it is not."""
    if _unlanded_of(world, waiting):
        return ""
    path = world.root / spike.HOLDER / waiting
    record = world.records.get(waiting)
    if not path.is_dir():
        return "it has no tree"
    if _in_use(world, _read_live(world.root), waiting, path, record):
        return ""
    return "it has no holder and no unlanded commit"


def _touched(repo, sha):
    """The set of paths a commit changes, read verbatim from `-z` output; None when git cannot say, so an empty diff stays distinct from an unreadable one (97b56dda.2)."""
    done = _quiet(repo, "diff-tree", "--no-commit-id", "--name-only", "-z", "-r", "--root", sha)
    if done is None:
        return None
    return {path for path in done.split("\0") if path}


def _pick_unlanded(flat, given, lease_id):
    """((repo key, full sha), problem): the one unlanded commit `given` names, as the full sha or any prefix of it (a bare sha names the only one). An ambiguous prefix is refused with the commits it matches."""
    given = given.strip().lower()
    hits = [(k, s) for k, s in flat if not given or s.startswith(given)]
    if len(hits) == 1:
        return hits[0], ""
    if hits:
        shown = ", ".join(s[:SHA_SHOWN] for _k, s in hits)
        return None, "%r is ambiguous, it matches %d unlanded commits of %s: %s" % (
            given,
            len(hits),
            lease_id,
            shown,
        )
    return None, "%r names no unlanded commit of %s (a full sha or a prefix of one is accepted)" % (
        given,
        lease_id,
    )


def _resolve_superseded(world, lease_id, pairs, reason, drops=()):
    """([ledger rows], problems) for the named commits of `lease_id`: every unlanded commit named once, each landed sha an ancestor of its repo's live tip. `drops` are lease shas (or prefixes) deliberately given up with no landed twin; each is recorded with its subject and the reason."""
    unlanded = _unlanded_of(world, lease_id)
    flat = [(key, sha) for key, shas in sorted(unlanded.items()) for sha in shas]
    if not flat:
        return [], ["%s holds no unlanded commit, so nothing is superseded" % lease_id]
    problems, rows, named, refused = [], [], set(), set()
    if len(pairs) == 1 and not pairs[0][0] and len(flat) > 1 and not drops:
        return [], ["a bare landed sha names one commit, but %s holds %d" % (lease_id, len(flat))]
    for given in drops:
        hit, why = _pick_unlanded(flat, given, lease_id)
        if not given.strip():
            hit, why = None, "--drop needs a lease sha"
        if hit is None:
            problems.append(why)
            continue
        key, sha = hit
        if sha in named:
            problems.append("unlanded commit %s is named twice" % sha[:SHA_SHOWN])
            continue
        named.add(sha)
        shown = _quiet(world.root / key, "log", "-1", "--format=%s", sha)
        if shown is None:
            problems.append(
                "git log could not read commit %s, so its subject is unknown" % sha[:SHA_SHOWN]
            )
            continue
        subject = shown.strip()
        rows.append(
            {
                "sha": sha,
                "landed": "",
                "dropped": True,
                "subject": subject,
                "lease": lease_id,
                "reason": reason,
                "at": datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
            }
        )
    for given, landed in pairs:
        hit, why = _pick_unlanded(flat, given, lease_id)
        if hit is None:
            problems.append(why)
            continue
        key, sha = hit
        if sha in named:
            problems.append("unlanded commit %s is named twice" % sha[:SHA_SHOWN])
            continue
        if landed.startswith(PENDING_PREFIX):
            # R20261117.6: the change waits in a second lease that is still live. The Stop hook waives this commit only while that lease has a holder or unlanded commits, so collecting it makes this commit unlanded again.
            waiting = landed[len(PENDING_PREFIX) :]
            if not ID_RE.match(waiting) or waiting == lease_id or waiting not in world.records:
                problems.append(
                    "%s names no other lease: %s needs the id of another lease of this store"
                    % (landed, PENDING_PREFIX)
                )
                continue
            alive = _pending_alive(world, waiting)
            if alive:
                problems.append(
                    "%s is not live (%s), so the Stop hook would not waive %s: land its work or name a landed commit"
                    % (waiting, alive, sha[:SHA_SHOWN])
                )
                continue
            named.add(sha)
            rows.append(
                {
                    "sha": sha,
                    "landed": "",
                    "pending": waiting,
                    "lease": lease_id,
                    "reason": reason,
                    "at": datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
                }
            )
            continue
        refused.add(sha)
        repo = world.root / key
        record = world.records.get(lease_id)
        if _cut_tree(record) == TREE_LANDING:
            tip = _repo_tip(world.root, record, key)
        else:
            tip = world.tip if key == CONSOLE else spike.out(repo, "rev-parse", "HEAD")
        # A change can land split across several commits (one conflicting half through a duplicate fix, the rest through a re-apply), so `landed` may join shas with "+"; their changed paths are united.
        parts = [p for p in landed.split("+") if p]
        fulls = [_quiet(repo, "rev-parse", "--verify", p + "^{commit}") for p in parts]
        if not parts or not tip or not all(fulls):
            problems.append("%s is no commit of %s" % (landed, key))
            continue
        fulls = [f.strip() for f in fulls]
        shown = "+".join(p[:SHA_SHOWN] for p in parts)
        if bad := [
            p
            for p, f in zip(parts, fulls, strict=True)
            if spike.git(repo, "merge-base", "--is-ancestor", f, tip).returncode != 0
        ]:
            problems.append(
                "%s is not an ancestor of the live tip of %s"
                % (", ".join(b[:SHA_SHOWN] for b in bad), key)
            )
            continue
        lease_paths = _touched(repo, sha)
        landed_sets = [_touched(repo, f) for f in fulls]
        if lease_paths is None or any(x is None for x in landed_sets):
            problems.append(
                "the changed paths of %s or %s could not be read" % (sha[:SHA_SHOWN], shown)
            )
            continue
        landed_paths = set().union(*landed_sets)
        full = "+".join(fulls)
        if not lease_paths:
            problems.append(
                "%s changes no path, so no landed commit can stand for it; collect the tree"
                " without --superseded-by once it holds nothing else" % sha[:SHA_SHOWN]
            )
        elif uncovered := sorted(lease_paths - landed_paths):
            # 747e14b4.3: one shared path (a lockfile, a changelog) is too weak a proof, so the landed commit(s) must change EVERY path the lease commit changes. The content may differ, because a duplicate whose pick conflicts is the case this waiver exists for. A commit a different design replaced (an extra file the landed design never needed) is no duplicate, and --drop is its exit, so the refusal names it (#935242e0).
            problems.append(
                "%s does not change %s, which %s changes, so it is not a duplicate of it;"
                " a commit another design replaced is given up with `--drop %s --reason '<why>'`"
                % (shown, ", ".join(uncovered), sha[:SHA_SHOWN], sha[:SHA_SHOWN])
            )
        else:
            named.add(sha)
            rows.append(
                {
                    "sha": sha,
                    "landed": full,
                    "lease": lease_id,
                    "reason": reason,
                    "at": datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
                }
            )
    for _key, sha in flat:
        # A commit whose pair was refused above already has its own problem line.
        if sha not in named and sha not in refused:
            problems.append("unlanded commit %s is not named" % sha[:SHA_SHOWN])
    return ([] if problems else rows), problems


def _ledger_file(root):
    return root / ".git" / RECORD_DIR / _hook_module("wl_worktrees").SUPERSEDED_LEDGER


def _ledger_write(root, rows):
    """Append `rows`, each on a fresh line: a torn fragment a failed retract left without its newline would otherwise glue onto the first row, which then neither parses nor retracts (97b56dda.1)."""
    if not rows:
        return
    path = _ledger_file(root)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a+b") as handle:
        handle.seek(0, os.SEEK_END)
        lead = b""
        if handle.tell():
            handle.seek(-1, os.SEEK_END)
            lead = b"" if handle.read(1) == b"\n" else b"\n"
        body = "".join(json.dumps(row, sort_keys=True) + "\n" for row in rows)
        handle.write(lead + body.encode("utf-8"))


def _ledger_retract(root, rows):
    """Drop `rows` from the ledger, and a torn line a failed `_ledger_write` left (a non-empty prefix of one of them, 747e14b4.1)."""
    path = _ledger_file(root)
    drop = {json.dumps(row, sort_keys=True) for row in rows}
    try:
        kept = [
            ln
            for ln in path.read_text(encoding="utf-8").splitlines()
            if not (ln and any(whole.startswith(ln) for whole in drop))
        ]
        path.write_text("".join(ln + "\n" for ln in kept), encoding="utf-8")
    except OSError as err:
        log.error(
            "could not retract the superseded waiver from %s (%s); remove those rows by hand"
            " or the Stop hook reads their commits as landed" % (path, err)
        )


def _collected_landed(world, lease_id):
    """The landed shas of a lease about to be collected, when known: each of its commits mapped by the `-x` line on its live tip, then each commit the superseded ledger names for it, each once. A repo git cannot read names none."""
    found = []
    record = world.records.get(lease_id)
    if isinstance(record, dict):
        pb = _hook_module("wl_planbox")
        for key in [*sorted(k for k in record.get("base", {}) if k != "."), "."]:
            try:
                got = _lease_commits(world.root, record, key)
            except (LeaseRefusedError, KeyError, TypeError, OSError):
                continue
            if got is None or not got[2]:
                continue
            live, tip, shas = got
            mapping = pb.landed_map(live, shas, rev=tip or "HEAD") or {}
            found += [mapping[sha] for sha in shas if mapping.get(sha)]
    found += superseded_landed(world.root, lease_id)
    return list(dict.fromkeys(found))


def _collected_row(world, lease_id, recorded, discarded):
    """The `COLLECTED_LEDGER` row of a lease gc is about to delete; read before the removal, while its record and tree still answer."""
    hold = world.holds.get(lease_id) or {}
    if _never_superseded(world, lease_id, hold):
        why = "never-by"
    elif any(r.get("dropped") for r in recorded):
        why = "dropped"
    elif discarded:
        why = "discarded"
    else:
        why = "landed"
    row = {
        "id": lease_id,
        "time": datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "why": why,
        "landed": _collected_landed(world, lease_id),
    }
    if why == "never-by":
        # A superseder named by a landed `Supersedes-Lease:` commit is recorded as that commit (review f02bda22.1).
        row["by"] = str(hold.get("by") or "commit:%s" % superseder_commit(world.root, lease_id))
    return row


def _collected_write(root, row):
    """Append one row to `COLLECTED_LEDGER` on a fresh line. A row that cannot be written is logged and the deletion stands."""
    path = root / ".git" / COLLECTED_LEDGER
    try:
        with path.open("a+b") as handle:
            handle.seek(0, os.SEEK_END)
            lead = b""
            if handle.tell():
                handle.seek(-1, os.SEEK_END)
                lead = b"" if handle.read(1) == b"\n" else b"\n"
            handle.write(lead + (json.dumps(row, sort_keys=True) + "\n").encode("utf-8"))
    except OSError as err:
        log.error("could not record the collection of %s in %s (%s)" % (row["id"], path, err))


def run_gc(root, *, write=False, only="", discard_dirty="", superseded=(), reason="", drop=()):
    """(rc, lines): the listing, and with `write` the deletion. `discard_dirty` waives the uncommitted paths of the one tree `only` names. `superseded` is [(lease sha or "", landed sha)] naming an unlanded commit of that tree as already landed through another, and `drop` is [lease sha] naming one deliberately given up; together they name every unlanded commit of the tree."""
    root = _main_checkout(root)
    lines = []
    deletable, kept, failed = 0, 0, 0
    with _project_env(root):
        world = _read_world(root)
        live = _read_live(root, named=bool(only))
        recorded = []
        flag = (
            "/".join(f for f, given in (("--superseded-by", superseded), ("--drop", drop)) if given)
            or "--drop"
        )
        if (superseded or drop) and not write:
            log.error("%s records a waiver, so it needs --write" % flag)
            return 1, []
        if superseded or drop:
            recorded, bad = _resolve_superseded(world, only, list(superseded), reason, list(drop))
            if bad:
                for problem in bad:
                    log.error("%s refused: %s" % (flag, problem))
                return 1, []
        try:
            # Inside the try (747e14b4.1): a write that fails partway is retracted like a failed removal, so no torn waiver stays active.
            if recorded:
                _ledger_write(root, recorded)
            for judged in _gc_rows(world, live, only):
                row = judged
                waive_line = ""
                if discard_dirty and judged.lease_id == only:
                    waived = [w for w in judged.why if _is_dirty_problem(w)]
                    if waived:
                        row = judged._replace(
                            why=[w for w in judged.why if not _is_dirty_problem(w)]
                        )
                        # Printed only when the waiver lets the tree go: another problem (an unlanded commit, a failed status) keeps it, and a discard that did not happen is not audited as one.
                        waive_line = "  %-6s  %-24s %s; discarded by the lead: %s" % (
                            "WAIVE",
                            row.lease_id,
                            "; ".join(waived),
                            discard_dirty,
                        )
                if recorded and judged.lease_id == only:
                    # Every unlanded commit of the tree is named by now (`_resolve_superseded` refuses a partial naming), so those commits are lifted off rule 4 here, whether each is landed elsewhere, pending in a live lease or dropped.
                    row = row._replace(why=[w for w in row.why if not _is_unlanded_problem(w)])
                if row.why:
                    # A tree kept ONLY because a live worklist item names it (rule 2) keeps the waiver: that item closes only once the superseded rows are recorded, and retracting them here left the tick and gc each waiting on the other (worklist #28379990). Any other keeping rule (a dirty path, an unlanded commit) still retracts it.
                    if recorded and _rules_of(row.why) != [RULE_LIVE]:
                        _ledger_retract(root, recorded)
                        recorded = []
                    kept += 1
                    lines.append("  %-6s  %-24s %s" % ("KEEP", row.lease_id, "; ".join(row.why)))
                    if discard_dirty and judged.lease_id == only:
                        # The waiver covers the uncommitted-path problem of rule 3 and nothing else, so a tree kept under it is kept by the rules named here.
                        lines.append(
                            "  %-6s  %-24s --discard-dirty waives only rule 3's uncommitted paths;"
                            " kept by %s" % ("NOTE", row.lease_id, ", ".join(_rules_of(row.why)))
                        )
                    continue
                collected = (
                    _collected_row(world, row.lease_id, recorded, bool(waive_line))
                    if write
                    else None
                )
                survived = _remove_row(world, row) if write else []
                if collected is not None and not survived:
                    _collected_write(root, collected)
                if survived and recorded:
                    _ledger_retract(root, recorded)
                    recorded = []
                # A removal that left survivors may still have removed part of the dirty work, so it is audited too, marked incomplete.
                if waive_line:
                    lines.append(
                        waive_line
                        + ("; removal incomplete, part of the tree may be gone" if survived else "")
                    )
                lines.extend(
                    "  %-6s  %-24s dropped %s %r: %s"
                    % ("DROP", row.lease_id, done["sha"][:SHA_SHOWN], done["subject"], reason)
                    for done in recorded
                    if done.get("dropped")
                )
                kept_up = [r for r in recorded if not r.get("dropped")]
                if kept_up:
                    lines.append(
                        "  %-6s  %-24s %d commit(s) superseded: %s"
                        % (
                            "WAIVE",
                            row.lease_id,
                            len(kept_up),
                            "; ".join(
                                "%s by %s"
                                % (
                                    r["sha"][:SHA_SHOWN],
                                    r["landed"][:SHA_SHOWN]
                                    if r["landed"]
                                    else PENDING_PREFIX + r["pending"],
                                )
                                for r in kept_up
                            )
                            + "; "
                            + reason,
                        )
                    )
                lines.append("  %-6s  %-24s every rule holds" % ("DELETE", row.lease_id))
                if survived:
                    failed += 1
                    log.error("%s not fully removed: %s" % (row.lease_id, ", ".join(survived)))
                else:
                    deletable += 1
        except BaseException:
            # A waiver whose tree was not removed must not stay active: the Stop hook would read the commit as landed.
            if recorded:
                _ledger_retract(root, recorded)
            raise
        if write:
            lines.extend(_remove_orphan_holds(root))
    tail = "deleted %d" % deletable if write else "listing only, rerun with --write to delete"
    stuck = ", %d not fully removed" % failed if failed else ""
    lines.append(
        "%d row(s): %d deletable, %d kept%s; %s; %s"
        % (deletable + kept + failed, deletable, kept, stuck, IGNORED_NOTE, tail)
    )
    return (1 if failed or (write and only and kept) else 0), lines


def _remove_orphan_holds(root):
    """Rail 5 (f): delete each `.hold` whose lease (no record, no tree) and item (none named, or not an open one) are both gone. One `UNHOLD` line each. A worklist that cannot be read removes nothing."""
    watch = _hook_module("wl_worktrees")
    records = _read_records(root)
    trees = set(trees_on_disk(root / spike.HOLDER))
    items = _read_items(root)
    if items is None:
        return []
    open_ids = {str(r.get("id") or "") for r in items if r.get("state") in watch.HOLD_OPEN_STATES}
    lines = []
    for lease_id, hold in sorted(watch.read_holds(root / ".git").items()):
        if lease_id in records or lease_id in trees:
            continue
        if not hold.get("broken") and hold.get("item") in open_ids:
            continue
        _hold_file(root, lease_id).unlink(missing_ok=True)
        lines.append("  %-6s  %-24s its lease and its item are both gone" % ("UNHOLD", lease_id))
    return lines


def _parse_gc(args):
    """`(write, id, discard_reason, superseded, reason, drop)`, or None after an error line."""
    write, only, discard = False, "", None
    superseded, reason, drop = [], None, []
    rest = list(args)
    while rest:
        arg = rest.pop(0)
        if arg == "--write":
            write = True
        elif arg == "--id" and rest and ID_RE.match(rest[0]):
            only = rest.pop(0)
        elif arg == "--discard-dirty" and rest:
            discard = rest.pop(0).strip()
        elif arg == "--superseded-by" and rest:
            given, _, landed = rest.pop(0).strip().rpartition("=")
            if not landed:
                log.error("--superseded-by needs <lease-sha>=<landed-sha> or a bare <landed-sha>")
                return None
            superseded.append((given, landed))
        elif arg == "--drop" and rest:
            drop.append(rest.pop(0).strip())
        elif arg == "--reason" and rest:
            reason = rest.pop(0).strip()
        else:
            log.error("Unknown or incomplete option: %s" % arg)
            return None
    if discard is not None and not (write and only):
        log.error(
            "--discard-dirty needs --write and --id <id>: it waives one named tree, never a sweep"
        )
        return None
    if discard is not None and len(discard) < DISCARD_REASON_MIN:
        log.error(
            "--discard-dirty needs a reason of at least %d characters naming where the work already is"
            % DISCARD_REASON_MIN
        )
        return None
    if reason is not None and not (superseded or drop):
        log.error("--reason belongs to --superseded-by and --drop")
        return None
    flag = "--superseded-by" if superseded else "--drop"
    if (superseded or drop) and not (write and only):
        log.error("%s needs --write and --id <id>: it waives one named tree, never a sweep" % flag)
        return None
    if (superseded or drop) and len(reason or "") < DISCARD_REASON_MIN:
        what = "naming the landed commit" if superseded else "saying why the commit is given up"
        log.error(
            "%s needs --reason of at least %d characters %s" % (flag, DISCARD_REASON_MIN, what)
        )
        return None
    if any(not d for d in drop):
        log.error("--drop needs a lease sha")
        return None
    return write, only, discard or "", superseded, reason or "", drop


def _hook_input():
    """The hook's JSON object on stdin. Valid JSON of another shape is a refusal like any other bad input."""
    data = json.loads(sys.stdin.read() or "{}")
    if not isinstance(data, dict):
        message = "the hook input is %s, not a JSON object" % type(data).__name__
        raise LeaseRefusedError(message)
    return data


def cmd_lease_hook(args):
    """`WorktreeCreate`: make the tree the harness asked for and print its path as the last stdout line. Any non-zero exit fails the creation, so a refusal reaches the spawn."""
    if args:
        log.error("Unknown option: %s" % args[0])
        return 1
    root = pathlib.Path(paths.repo_root())
    try:
        data = _hook_input()
        name = str(data.get("name") or "")
        agent = name[len("agent-") :] if name.startswith("agent-") else ""
        path = make_lease(
            root,
            name=name,
            owner=str(data.get("session_id") or "")[:8] or _default_owner(),
            agent=agent,
        )
    except (OSError, RuntimeError, ValueError, subprocess.SubprocessError) as exc:
        log.error("refused: %s" % exc)
        return 1
    sys.stdout.write(path + "\n")
    sys.stdout.flush()
    return 0


def cmd_gc_hook(args):
    """`WorktreeRemove`: exit 0 counts as removed whether or not anything was deleted, so anything `gc` keeps exits non-zero with the tree in place."""
    if args:
        log.error("Unknown option: %s" % args[0])
        return 1
    root = pathlib.Path(paths.repo_root())
    try:
        data = _hook_input()
        path = pathlib.Path(str(data.get("worktree_path") or ""))
        main = _main_checkout(root)
        if path.parent != pathlib.Path(main) / spike.HOLDER or not ID_RE.match(path.name):
            log.error("refused: %s is no lease tree of %s" % (path, main))
            return 1
        code, lines = run_gc(root, write=True, only=path.name)
    except (OSError, RuntimeError, ValueError, subprocess.SubprocessError) as exc:
        log.error("refused: %s" % exc)
        return 1
    sys.stderr.write("".join(line + "\n" for line in lines))
    return code


def _cmd_slim(args):
    """`gc --slim [--write] [--id <id>]` (`lease_slim.run_slim`)."""
    rest = [a for a in args if a != "--slim"]
    write, only = "--write" in rest, ""
    rest = [a for a in rest if a != "--write"]
    if rest[:1] == ["--id"] and len(rest) >= 2 and ID_RE.match(rest[1]):
        only, rest = rest[1], rest[2:]
    if rest:
        log.error("--slim takes only --write and --id <id>: %s" % " ".join(rest))
        return 1
    try:
        code, lines = lease_slim.run_slim(paths.repo_root(), write=write, only=only)
    except (OSError, RuntimeError, ValueError, subprocess.SubprocessError) as exc:
        log.error("refused: %s" % exc)
        return 1
    sys.stdout.write("".join(line + "\n" for line in lines))
    sys.stdout.flush()
    return code


def cmd_gc(args):
    if "--slim" in args:
        return _cmd_slim(args)
    parsed = _parse_gc(args)
    if parsed is None:
        return 1
    try:
        code, lines = run_gc(
            paths.repo_root(),
            write=parsed[0],
            only=parsed[1],
            discard_dirty=parsed[2],
            superseded=parsed[3],
            reason=parsed[4],
            drop=parsed[5],
        )
    except (OSError, RuntimeError, ValueError, subprocess.SubprocessError) as exc:
        log.error("refused: %s" % exc)
        return 1
    sys.stdout.write("".join(line + "\n" for line in lines))
    sys.stdout.flush()
    return code


def lease_row_workers(environ=None):
    """The thread count that reads lease rows: the granted cores (core_lease.granted_cores), at least 2. Each row is local git work, not a remote request limit, so the width follows the grant (the fixed-width policy of check:ci-record-paths); it is read when rows are read, not at import."""
    return max(2, core_lease.granted_cores(environ))


def lease_rows(root):
    """One dict per lease: what `leases --json` prints."""
    root = pathlib.Path(os.path.realpath(root))
    root = _main_checkout(_holding_checkout(root) or root)
    world = _read_world(root)
    rows = []
    ids = sorted({*world.records, *world.pins, *_holder_entries(root)})

    def facts_of(lease_id):
        record = world.records.get(lease_id) or {}
        path = root / spike.HOLDER / lease_id
        # The same rule 1 gate as `gc`: a path it refuses is no lease, and no git runs in it.
        place = _place_problem(world, lease_id, path, world.records.get(lease_id))
        if place:
            return Facts(repos={}, problems=[place], subs=[])
        return _lease_facts(world, lease_id, path, record)

    # Each lease costs about half a second of independent read-only git calls, so 153 leases read one after another took over 90 seconds on a loaded host and the STATE.md generator timed out (#3d5853a6). The reads run in a thread pool; the rows keep their sorted order.
    with concurrent.futures.ThreadPoolExecutor(max_workers=lease_row_workers()) as pool:
        all_facts = list(pool.map(facts_of, ids))
    for lease_id, facts in zip(ids, all_facts, strict=True):
        record = world.records.get(lease_id) or {}
        path = root / spike.HOLDER / lease_id
        named = str(path)
        rows.append(
            {
                "id": lease_id,
                "path": named,
                "exists": path.is_dir() and not path.is_symlink(),
                "owner": str(record.get("owner") or ""),
                "agent": str(record.get("agent") or ""),
                "created_at": str(record.get("created_at") or ""),
                "base": _base_of(record),
                "dirty": sum(entry["dirty"] for entry in facts.repos.values()),
                "unlanded": {
                    key: entry["commits"] for key, entry in facts.repos.items() if entry["commits"]
                },
                "stranded": {
                    key: entry["stranded"]
                    for key, entry in facts.repos.items()
                    if entry.get("stranded")
                },
                "problems": facts.problems,
                "hold": _hold_row(world, lease_id),
                "boxes": [row for row in record.get("boxes") or [] if isinstance(row, dict)],
            }
        )
    return rows


def _hold_row(world, lease_id):
    """{"item", "reason", "open", "note"} for a lease with a hold, else None. `open` is whether the hold still parks the lease (a `never` hold always does, so `--batch-all` skips it, and so does a `needs-decision` hold), and `note` says why not or what state it stands in ("" for an ordinary park). An unreadable hold has an empty item and stays open with the note 'gc keeps the tree', since a record that cannot be read cannot be shown closed; a worklist that cannot be read leaves a readable hold open for the same reason."""
    hold = world.holds.get(lease_id)
    if hold is None:
        return None
    if hold.get("broken"):
        return {
            "item": "",
            "reason": "hold record unreadable",
            "open": True,
            "note": "gc keeps the tree",
        }
    watch = _hook_module("wl_worktrees")
    target = watch.hold_target(hold)
    if hold.get("never"):
        return {
            "item": hold["item"],
            "reason": hold["reason"],
            "open": True,
            "note": target,
            "target": target,
        }
    if world.items is None:
        return {
            "item": hold["item"],
            "reason": hold["reason"],
            "open": True,
            "note": "",
            "target": target,
        }
    found, why = watch.hold_check(hold, world.items, world.records.get(lease_id) or {})
    state = found.get("state") if isinstance(found, dict) else ""
    if state == watch.HOLD_STATE_DECIDE:
        note = "needs-decision: %s" % (hold.get("state_why") or "?")
    elif why.startswith(watch.HOLD_STATE_DECIDE):
        note = why
    elif found:
        note = ""
    else:
        note = why or (
            "target landed, no longer held"
            if hold.get("until") not in ("", "item:%s" % hold["item"])
            else "item closed, no longer held"
        )
    is_open = bool(found) or why.startswith(watch.HOLD_STATE_DECIDE)
    return {
        "item": hold["item"],
        "reason": hold["reason"],
        "open": is_open,
        "note": note,
        "target": target,
    }


def _lease_line(row):
    commits = ", ".join(
        "%s %d (%s)" % (key, len(shas), " ".join(sha[:SHA_SHOWN] for sha in shas))
        for key, shas in sorted(row["unlanded"].items())
    )
    stranded = ", ".join(
        "%s %d (%s)" % (key, len(shas), " ".join(sha[:SHA_SHOWN] for sha in shas))
        for key, shas in sorted((row.get("stranded") or {}).items())
    )
    if stranded:
        commits = "%s  %s: %s" % (commits or "none", STRANDED_WORD, stranded)
    base = str(row["base"].get(CONSOLE) or "unknown")[:SHA_SHOWN]
    tree = "" if row["exists"] else "  (no tree on disk)"
    hold = row.get("hold")
    if hold:
        note = " (%s)" % hold["note"] if hold["note"] else ""
        target = hold.get("target") or ("#%s" % hold["item"] if hold["item"] else "")
        if target:
            tree += "  held for %s: %s%s" % (target, hold["reason"], note)
        else:
            tree += "  %s%s" % (hold["reason"], note)
    return "  %-24s owner %-10s base %-12s dirty %d  unlanded: %s%s%s" % (
        row["id"],
        row["owner"] or "unknown",
        base,
        row["dirty"],
        commits or "none",
        tree,
        _boxes_column(row.get("boxes") or []),
    )


def _boxes_column(rows):
    """`  boxes: <plan>#<sig> (<sources>), ...`, or "" for a lease that names no box."""
    sources: dict = {}
    for row in rows:
        key = "%s#%s" % (row.get("plan") or "?", row.get("sig") or "?")
        sources.setdefault(key, [])
        if (row.get("source") or "?") not in sources[key]:
            sources[key].append(row.get("source") or "?")
    if not sources:
        return ""
    return "  boxes: " + ", ".join("%s (%s)" % (k, ", ".join(v)) for k, v in sources.items())


def cmd_leases(args):
    if args not in ([], ["--json"]):
        log.error("Unknown option: %s" % " ".join(args))
        return 1
    try:
        rows = lease_rows(paths.repo_root())
    except (OSError, RuntimeError, ValueError, subprocess.SubprocessError) as exc:
        log.error("refused: %s" % exc)
        return 1
    if args:
        sys.stdout.write(json.dumps(rows, indent=2, sort_keys=True) + "\n")
    else:
        sys.stdout.write("".join(_lease_line(row) + "\n" for row in rows) or "no leases\n")
    sys.stdout.flush()
    return 0


HOLD_HELP = """\
Usage: ./run.sh worktree hold <id> --until <target>[,<target>...] [--item <worklist id>] --reason <text>
       ./run.sh worktree hold <id> --item <worklist id> --reason <text>
       ./run.sh worktree hold <id> --never [--by <lease id|ASKED:...>] --reason <text>
       ./run.sh worktree hold <id> --answer ASKED:<YYYY-MM-DDTHH:MM>Z

Park a finished lease on purpose until its target lands (rail 5, operator
rulings ASKED:2026-12-04T18:10Z). A target is lease:<id>, box:<plan>#<sig8>,
item:<id>, commit:<sha of 10+ hex> or operator; the clauses are AND-combined,
and --item <id> adds item:<id>. A hold that names no target is refused, and so
is one whose lease clauses lead back to its own lease. The Stop hook reports a
held lease as one advisory line instead of blocking, `gc` keeps the tree and
`land --batch-all` skips it.

The land tail, under the land lock, releases a hold once every clause holds or
24 h after it was placed, whichever comes first, and prints
`hold released: <id> (<why>)`; the lease joins the NEXT batch. An `operator`
clause lifts only with a recorded answer (--answer), never by age. A target
that was dropped (`gc --drop`), is superseded-pending, was reverted (its paths
gone at the tip) or an item removed with `~` does not release, by target or by
age: the hold turns needs-decision and is reported.

--never marks a superseded copy that never lands: never released, skipped by
--batch-all, and collected by gc once --by names the superseding lease (a
lease this checkout still records) or the ruling. A landed commit carrying
`Supersedes-Lease: <id>` puts <id> in that state. `gc --write` removes a hold
whose lease and item are both gone.
The session must own the lease (an --answer too), and an --item must carry the
session's tag.
`./run.sh worktree unhold <id>` removes a hold.
"""
UNHOLD_HELP = """\
Usage: ./run.sh worktree unhold <id>

Remove the hold of a lease, so the Stop hook blocks on its unlanded commits
again and `gc` judges the tree by its rules.
"""

HOLD_MAX_HOURS = 24
HOLD_OPERATOR = "operator"
HOLD_COMMIT_RE = re.compile(r"[0-9a-f]{10,40}")
ASKED_ID_RE = re.compile(r"^ASKED:\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$")
# `--by commit:<sha>`: the landed commit that carries a superseder, read by the Stop hook's never-land admission (wl_landclaim) with the same rule.
BY_COMMIT_RE = re.compile(r"^commit:([0-9a-fA-F]{10,40})$")
# What marks a landed commit as a pick or a land batch: a cherry-pick record, a `Lease:` trailer, the batch subject, or the gitlink commit worktree_land_run.py writes: its subject (`chore(<sub>): land lease <id> commits`) followed by the body line `Submodule <path> landed <shas> from lease <id>.` naming the same lease. `wl_landclaim` holds a copy; a test keeps the two equal.
LANDED_MARK_RE = re.compile(
    r"\(cherry picked from commit [0-9a-f]{7,40}\)|^Lease: |after lease batch|\A[a-z]+\([^)\n]*\): land lease (\S+) commits[ \t]*\n\nSubmodule \S+ landed [0-9a-f]{7,40}(?:, [0-9a-f]{7,40})* from lease \1\.[ \t]*$",
    re.MULTILINE,
)
SUPERSEDES_RE = re.compile(r"^Supersedes-Lease:\s*(\S+)\s*$", re.MULTILINE)


def _hold_file(root, lease_id):
    """The hold record path of `lease_id`; every hold read and write passes here, so an id outside ID_RE (a `/` or a leading `.`) is refused before it names a path."""
    if not ID_RE.match(str(lease_id)):
        raise ValueError("not a lease id: %r" % (lease_id,))
    return root / ".git" / RECORD_DIR / (lease_id + _hook_module("wl_worktrees").HOLD_SUFFIX)


def _known_lease(root, world, lease_id):
    return bool(ID_RE.match(lease_id)) and lease_id in {*world.records, *_holder_entries(root)}


def _collected_as_landed(root, lease_id):
    """True when `COLLECTED_LEDGER` holds a row of gc for `lease_id` that records it landed."""
    try:
        text = (root / ".git" / COLLECTED_LEDGER).read_text(encoding="utf-8")
    except OSError:
        return False
    for line in text.splitlines():
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if isinstance(row, dict) and row.get("id") == lease_id and row.get("why") == "landed":
            return True
    return False


def _by_commit_problem(root, by):
    """ "" when `by` (`commit:<sha>`) is an ancestor of the live HEAD and carries a pick record or a land batch mark, else the refusal."""
    matched = BY_COMMIT_RE.match(by)
    if matched is None:
        return "%s is not a commit:<sha> reference" % by
    sha = matched.group(1)
    full = _git_out(root, "rev-parse", "--verify", "--quiet", sha + "^{commit}")
    if not full:
        return "--by %s names no commit of this checkout" % by
    if _git_out(root, "merge-base", full, "HEAD") != full:
        return "--by %s is not an ancestor of the live branch tip" % by
    message = _git_out(root, "show", "-s", "--format=%B", full)
    if not LANDED_MARK_RE.search(message):
        return (
            "--by %s carries no `cherry picked from` record, `Lease:` trailer or land-batch subject, so it is no landing"
            % by
        )
    return ""


def _git_out(root, *args):
    done = git_bounded.run(["git", "-C", str(root), *args], capture_output=True, text=True)
    return done.stdout.strip() if done.returncode == 0 else ""


def _stamp(now=None):
    return (now or datetime.datetime.now(datetime.UTC)).strftime("%Y-%m-%dT%H:%M:%SZ")


def _write_hold(root, lease_id, record):
    target = _hold_file(root, lease_id)
    with _locked(target.parent):
        partial = target.with_name(".%s.partial" % target.name)
        partial.write_text(json.dumps(record, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        partial.replace(target)


def _read_hold_raw(root, lease_id):
    try:
        found = json.loads(_hold_file(root, lease_id).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return found if isinstance(found, dict) else None


def split_until(spec):
    """`([(kind, ref)], operator, refused)` of an `--until` spec: the `lease`, `box`, `item` and `commit` clauses as `wl_writersnow.parse_until` reads them (a lease id this module's ids allow is read too), whether `operator` is named, and the clauses refused as written (an unknown kind, a commit sha under 10 hex)."""
    grammar = _hook_module("wl_writersnow")
    clauses, operator, refused = [], False, []
    for raw in [part.strip() for part in str(spec or "").split(",") if part.strip()]:
        if raw == HOLD_OPERATOR:
            operator = True
            continue
        kind, _sep, ref = raw.partition(":")
        if kind == "lease" and ID_RE.match(ref):
            clauses.append(("lease", ref))
            continue
        if kind == "commit" and not HOLD_COMMIT_RE.fullmatch(ref):
            refused.append(raw)
            continue
        parsed = grammar.parse_until(raw)
        if not parsed or parsed[0][0] == grammar.UNTIL_UNKNOWN:
            refused.append(raw)
        else:
            clauses.extend(parsed)
    return clauses, operator, refused


def _lease_ref(ref, session):
    return ref if "-" in ref else "%s-%s" % (str(session or "")[:8], ref)


def _lease_target(ref, session):
    """The lease id a `lease:<ref>` clause names: a bare number is the writing session's `<session8>-<n>`."""
    return _lease_ref(ref, session) if not ID_RE.match(ref) or ref.isdigit() else ref


def _cycle(holds, lease_id, clauses, session):
    """The chain of lease clauses that leads back to `lease_id`, or []. A clause at every depth is read as its hold's writer wrote it, so a bare number names that writer's lease."""
    seen, stack = (
        set(),
        [[_lease_target(ref, session)] for kind, ref in clauses if kind == "lease"],
    )
    while stack:
        chain = stack.pop()
        here = chain[-1]
        if here == lease_id:
            return chain
        if here in seen:
            continue
        seen.add(here)
        hold = holds.get(here) or {}
        nexts, _op, _bad = split_until(hold.get("until") or "")
        writer = hold.get("session") or session
        stack.extend([*chain, _lease_target(ref, writer)] for kind, ref in nexts if kind == "lease")
    return []


def run_hold(root, lease_id, item, reason, *, until="", never=False, by="", answer=""):
    """Write `<id>.hold` beside the lease records. Returns the line to print; raises LeaseRefusedError."""
    root = pathlib.Path(os.path.realpath(root))
    root = _main_checkout(_holding_checkout(root) or root)
    if answer:
        if not ASKED_ID_RE.match(answer):
            message = (
                "--answer takes the operator's answer id, ASKED:<YYYY-MM-DDTHH:MM>Z, not %r"
                % answer
            )
            raise LeaseRefusedError(message)
        record = _read_hold_raw(root, lease_id)
        if record is None or not split_until(record.get("until"))[1]:
            message = "%s has no hold with an operator target to answer" % lease_id
            raise LeaseRefusedError(message)
        with _project_env(root):
            world = _read_world(root)
        session = _hook_module("wl_core").resolve_session_id()[:8]
        owner = str(
            (world.records.get(lease_id) or {}).get("owner") or record.get("session") or ""
        )[:8]
        if not _hook_module("wl_worktrees")._tags_agree(owner, session):
            message = "answer written by session %s, not the lease owner %s" % (
                session or "(none recorded)",
                owner or "(none recorded)",
            )
            raise LeaseRefusedError(message)
        record["answer"] = answer
        _write_hold(root, lease_id, record)
        return "%s: the operator target is answered by %s; the next land tail releases it" % (
            lease_id,
            answer,
        )
    reason = (reason or "").strip()
    if not reason:
        message = "hold needs a non-empty --reason"
        raise LeaseRefusedError(message)
    by = (by or "").strip()
    if (
        by
        and not ASKED_ID_RE.match(by)
        and not BY_COMMIT_RE.match(by)
        and (not ID_RE.match(by) or by == lease_id)
    ):
        message = (
            "--by takes the superseding lease id, a landed commit:<sha> or the ruling ASKED:<YYYY-MM-DDTHH:MM>Z, not %r"
            % by
        )
        raise LeaseRefusedError(message)
    if not never and not until and item is None:
        message = "the hold names no target: give --until <lease:<id>|box:<plan>#<sig8>|item:<id>|commit:<sha>|operator>, --item <id> or --never (a prose-only hold is refused)"
        raise LeaseRefusedError(message)
    clauses, operator, refused = split_until(until)
    if refused:
        message = (
            "not a hold target: %s (lease:<id>, box:<plan>#<sig8>, item:<id>, commit:<10+ hex>, operator)"
            % ", ".join(refused)
        )
        raise LeaseRefusedError(message)
    with _project_env(root):
        world = _read_world(root)
        if not _known_lease(root, world, lease_id):
            message = "no lease named %s" % lease_id
            raise LeaseRefusedError(message)
        if by and BY_COMMIT_RE.match(by):
            problem = _by_commit_problem(root, by)
            if problem:
                raise LeaseRefusedError(problem)
        elif (
            by
            and not ASKED_ID_RE.match(by)
            and not _known_lease(root, world, by)
            and not _collected_as_landed(root, by)
        ):
            message = (
                "--by %s names no lease of this checkout and no collected lease that landed; name the landed commit with --by commit:<sha> or the ruling with --by ASKED:<YYYY-MM-DDTHH:MM>Z"
                % by
            )
            raise LeaseRefusedError(message)
        items = _read_items(root) if item is not None else []
        holds = _hook_module("wl_worktrees").read_holds(root / ".git")
    session = _hook_module("wl_core").resolve_session_id()[:8]
    if not session:
        message = "no session id in the environment, so the hold cannot name its writer"
        raise LeaseRefusedError(message)
    owner = str((world.records.get(lease_id) or {}).get("owner") or "")[:8]
    watch = _hook_module("wl_worktrees")
    full_item = ""
    if item is not None:
        if items is None:
            message = "the worklist could not be read, so the item cannot be checked"
            raise LeaseRefusedError(message)
        found, why = watch.resolve_open_item(items, item)
        if not found:
            raise LeaseRefusedError(why)
        problem = watch.owner_problem(session, found, owner)
        if problem:
            raise LeaseRefusedError(problem)
        full_item = str(found["id"])
        clauses.append(("item", full_item))
    elif not watch._tags_agree(owner, session):
        message = "hold written by session %s, not the lease owner %s" % (
            session,
            owner or "(none recorded)",
        )
        raise LeaseRefusedError(message)
    chain = _cycle(holds, lease_id, clauses, session)
    if chain:
        message = "the hold leads back to its own lease: %s" % " -> ".join([lease_id, *chain])
        raise LeaseRefusedError(message)
    record = {"session": session, "reason": reason, "held_at": _stamp()}
    if full_item:
        record["item"] = full_item
    if never:
        record.update(never=True, by=by)
        _write_hold(root, lease_id, record)
        return "%s held never: %s%s" % (
            lease_id,
            reason,
            " (superseded by %s)" % record["by"] if record["by"] else "",
        )
    spec = ",".join(
        ["%s:%s" % c for c in dict.fromkeys(clauses)] + ([HOLD_OPERATOR] if operator else [])
    )
    record.update(until=spec, state=watch.HOLD_STATE_HELD)
    _write_hold(root, lease_id, record)
    if full_item and spec == "item:%s" % full_item:
        return "%s held for #%s: %s" % (lease_id, full_item, reason)
    return "%s held until %s: %s" % (lease_id, spec, reason)


def _removed_item_ids(root):
    """The ids of worklist items removed with `~`, which the fold's live items leave out; None when the store cannot be read."""
    core, store = _hook_module("wl_core"), _hook_module("wl_store")
    try:
        worklist = core.worklist_for(core.project_start({"cwd": str(root)}))
        records = store._fold_events(store._read_events(worklist))[0]
    except ROSTER_ERRORS:
        return None
    return {str(rec.get("id") or key) for key, rec in records.items() if rec.get("state") == "~"}


def _ledger_rows(root):
    try:
        text = _ledger_file(root).read_text(encoding="utf-8")
    except OSError:
        return []
    rows = []
    for line in text.splitlines():
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if isinstance(row, dict):
            rows.append(row)
    return rows


def _reverted(root, sha):
    """True when every path the commit `sha` added or changed is gone at HEAD of `root` (its change was reverted away)."""
    listed = _quiet(root, "diff-tree", "--no-commit-id", "--name-status", "-r", "--no-renames", sha)
    if not listed:
        return False
    kept = [
        line.split("\t", 1)[1]
        for line in listed.splitlines()
        if "\t" in line and not line.startswith("D")
    ]
    return bool(kept) and all(
        spike.git(root, "cat-file", "-e", "HEAD:%s" % path).returncode != 0 for path in kept
    )


def _needs_decision(root, clauses, holds, removed, ledger, session):
    """Why a clause's target can no longer land (rail 5 (c)), or ""."""
    for kind, ref in clauses:
        if kind == "lease":
            target = _lease_target(ref, session)
            for row in ledger:
                if row.get("lease") == target and row.get("dropped"):
                    return "lease %s was dropped (gc --drop)" % target
                if row.get("lease") == target and row.get("pending"):
                    return "lease %s is superseded-pending by %s" % (target, row["pending"])
            if (holds.get(target) or {}).get("never"):
                return "lease %s is a superseded copy that never lands" % target
        elif kind == "item" and removed and ref.lstrip("#") in removed:
            return "item #%s was removed with ~" % ref.lstrip("#")
        elif kind == "commit":
            full = _quiet(root, "rev-parse", "--verify", "-q", "%s^{commit}" % ref)
            if (
                full
                and spike.git(root, "merge-base", "--is-ancestor", full.strip(), "HEAD").returncode
                == 0
                and _reverted(root, full.strip())
            ):
                return "commit %s was reverted (its paths are gone at the tip)" % ref
    return ""


def release_holds(root, me, emit, *, landed=(), now=None):
    """The rail 5 step of the land tail, under the land lock. `landed` is `[(lease id, [messages])]`: a `Supersedes-Lease: <id>` trailer puts <id> in the `never` state, superseded by that lease. Then each held hold is judged: a target that can no longer land turns it `needs-decision` (printed, kept); every clause holding, or 24 h since it was placed with no `operator` clause, releases it (`hold released: <id> (<why>)`), and the lease joins the next batch. Returns 1 when a `Supersedes-Lease:` value is not a lease id (no hold is written for it), or when the worklist or a record cannot be read, else 0."""
    root = pathlib.Path(root)
    now = now or datetime.datetime.now(datetime.UTC)
    watch = _hook_module("wl_worktrees")
    rc = 0
    for lease_by, messages in landed:
        for message in messages:
            for target in SUPERSEDES_RE.findall(message or ""):
                if not ID_RE.match(target):
                    emit(
                        "hold never refused: %r is not a lease id (Supersedes-Lease trailer of %s)"
                        % (target, lease_by)
                    )
                    rc = 1
                    continue
                record = _read_hold_raw(root, target) or {}
                record.update(
                    never=True,
                    by=lease_by,
                    reason=record.get("reason")
                    or "superseded by lease %s (Supersedes-Lease trailer)" % lease_by,
                    session=record.get("session") or str(me)[:8],
                    held_at=record.get("held_at") or _stamp(now),
                )
                _write_hold(root, target, record)
                emit("hold never: %s (superseded by lease %s)" % (target, lease_by))
    holds = watch.read_holds(root / ".git")
    pending = {
        k: h
        for k, h in holds.items()
        if not h.get("broken")
        and not h.get("never")
        and h.get("until")
        and (h.get("state") or watch.HOLD_STATE_HELD) == watch.HOLD_STATE_HELD
    }
    if not pending:
        return rc
    items = _read_items(root)
    removed = _removed_item_ids(root)
    if items is None or removed is None:
        emit("holds: the worklist could not be read, so no hold is judged")
        return 1
    ledger = _ledger_rows(root)
    resolve = _hook_module("wl_writersnow").hold_resolver(root, items, session=str(me)[:8])
    grammar = _hook_module("wl_writersnow")
    for lease_id, hold in sorted(pending.items()):
        record = _read_hold_raw(root, lease_id)
        if record is None:
            emit("holds: the hold of %s could not be read" % lease_id)
            rc = 1
            continue
        clauses, operator, _bad = split_until(hold["until"])
        session = hold.get("session") or str(me)[:8]
        why = _needs_decision(root, clauses, holds, removed, ledger, session)
        if why:
            record.update(state=watch.HOLD_STATE_DECIDE, state_why=why, state_at=_stamp(now))
            _write_hold(root, lease_id, record)
            emit("hold needs-decision: %s (%s)" % (lease_id, why))
            continue
        verdict, text = grammar.judge_until(clauses, resolve) if clauses else (True, "")
        answered = bool(ASKED_ID_RE.match(str(record.get("answer") or "")))
        if operator:
            text = ", ".join(
                t
                for t in (
                    text,
                    "operator %s"
                    % ("answered %s" % record["answer"] if answered else "not answered"),
                )
                if t
            )
        landed_all = verdict is True and (answered or not operator)
        try:
            placed = datetime.datetime.strptime(
                hold.get("held_at") or "", "%Y-%m-%dT%H:%M:%SZ"
            ).replace(tzinfo=datetime.UTC)
        except ValueError:
            placed = None
        aged = (
            placed is not None
            and now - placed >= datetime.timedelta(hours=HOLD_MAX_HOURS)
            and not operator
        )
        if landed_all or aged:
            because = (
                text
                if landed_all
                else "%d h since %s; %s" % (HOLD_MAX_HOURS, hold["held_at"], text)
            )
            record.update(state=watch.HOLD_STATE_RELEASED, state_why=because, state_at=_stamp(now))
            _write_hold(root, lease_id, record)
            emit("hold released: %s (%s)" % (lease_id, because))
    return rc


def run_unhold(root, lease_id):
    root = pathlib.Path(os.path.realpath(root))
    root = _main_checkout(_holding_checkout(root) or root)
    target = _hold_file(root, lease_id) if ID_RE.match(lease_id) else None
    if target is None or not target.is_file():
        message = "%s has no hold" % lease_id
        raise LeaseRefusedError(message)
    target.unlink()
    return "%s released; the Stop hook blocks on its unlanded commits again" % lease_id


def _parse_hold(args):
    """`{id, item, reason, until, never, by, answer}`, or None after an error line."""
    rest = list(args)
    got = {
        "lease_id": "",
        "item": None,
        "reason": None,
        "until": "",
        "never": False,
        "by": "",
        "answer": "",
    }
    takes = {
        "--item": "item",
        "--reason": "reason",
        "--until": "until",
        "--by": "by",
        "--answer": "answer",
    }
    while rest:
        arg = rest.pop(0)
        if arg in takes and rest:
            got[takes[arg]] = rest.pop(0)
        elif arg == "--never":
            got["never"] = True
        elif not arg.startswith("-") and not got["lease_id"]:
            got["lease_id"] = arg
        else:
            log.error("Unknown or incomplete option: %s" % arg)
            return None
    if not got["lease_id"]:
        log.error("hold needs <id>")
        return None
    if got["answer"]:
        if any(got[k] for k in ("item", "reason", "until", "never", "by")):
            log.error("--answer takes no other option")
            return None
        return got
    if got["reason"] is None:
        log.error("hold needs --reason <text>")
        return None
    if got["by"] and not got["never"]:
        log.error("--by belongs to --never")
        return None
    if got["never"] and (got["until"] or got["item"] is not None):
        log.error("--never takes no target: a superseded copy never lands")
        return None
    return got


def cmd_hold(args):
    parsed = _parse_hold(args)
    if parsed is None:
        return 1
    try:
        line = run_hold(
            paths.repo_root(),
            parsed["lease_id"],
            parsed["item"],
            parsed["reason"] or "",
            until=parsed["until"],
            never=parsed["never"],
            by=parsed["by"],
            answer=parsed["answer"],
        )
    except (OSError, RuntimeError, ValueError, subprocess.SubprocessError) as exc:
        log.refused(str(exc))
        return 1
    sys.stdout.write(line + "\n")
    return 0


def cmd_unhold(args):
    if len(args) != 1 or args[0].startswith("-"):
        log.error("unhold needs exactly <id>")
        return 1
    try:
        line = run_unhold(paths.repo_root(), args[0])
    except (OSError, RuntimeError, ValueError, subprocess.SubprocessError) as exc:
        log.refused(str(exc))
        return 1
    sys.stdout.write(line + "\n")
    return 0


def main(argv):
    """The hook's way in, since a hook loaded by file has no package to import this from."""
    if argv[:1] == ["pin"]:
        return cmd_pin(argv[1:])
    if argv[:1] == ["land"]:
        return cmd_land(argv[1:])
    log.error("Unknown command: %s" % " ".join(argv))
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

"""Land-queue batches grouped by area: leases that change the same package, submodule or top-level directory land together, so a combination red in one area cannot hold the leases of another."""

from __future__ import annotations

import json
import pathlib
import sys

from rediacc_ci.dev import land_delta

GROUP_CAP = 4

# Mixed batches (agent/plans/PLAN-land-queue-speed-2.md QS5, operator ruling ASKED:2026-12-19T17:56Z "Raise to 8, mixed, now"): a batch joins pending leases of any area, up to a limit pinned at MIXED_CAP (under the 12-lease BATCH_LEASE_CAP of ASKED:2026-12-09T13:53Z). Only a batch whose red after the picks was not pinned on one lease (two or more `red: lease` lines, `land_queue.size_outcome`) halves it; one pinned red keeps the limit (2026-12-21: single-lease reds took 8 to 4 to 2 in two batches), down to MIXED_FLOOR, and the next clean batch puts it back at MIXED_CAP. The first form grew by 2 after a clean batch and halved on any non-zero exit after a pick, a mere deferral included, so it sat at 2 for days (2026-12-21: about 2.6 leases an hour). The 2026-12-11 same-area grouping (GROUP_CAP) was set because blaming one lease of a red batch took about an hour; blame by halving now takes about a minute.
MIXED_CAP = 8
MIXED_FLOOR = 2
SIZE_FILE = "rediacc-land-queue-batch-size.json"
# A record written by the first form (no `v`, or another one) was halved by deferrals and stops, so it is not read: the limit starts at MIXED_CAP again.
SIZE_VERSION = 2


def batch_limit(common) -> int:
    """The batch limit under the git common dir `common`: MIXED_CAP when nothing is recorded, the record cannot be read or it is not of SIZE_VERSION, else the recorded limit clamped to [MIXED_FLOOR, MIXED_CAP]."""
    try:
        raw = json.loads((pathlib.Path(common) / SIZE_FILE).read_text(encoding="utf-8"))
        if raw.get("v") != SIZE_VERSION:
            return MIXED_CAP
        limit = int(raw.get("limit", MIXED_CAP))
    except (OSError, ValueError, TypeError, AttributeError):
        return MIXED_CAP
    return max(MIXED_FLOOR, min(MIXED_CAP, limit))


def next_limit(limit: int, clean: bool) -> int:
    """The limit after one batch: MIXED_CAP after a clean batch, halved (never under MIXED_FLOOR) after one whose post-pick red stayed with the batch."""
    return MIXED_CAP if clean else max(MIXED_FLOOR, min(MIXED_CAP, limit // 2))


def record_batch(common, clean: bool) -> int:
    """Move the stored limit by one batch outcome (`next_limit`) and return the new limit; a write that fails is named on stderr, leaves the old record and returns the computed limit."""
    limit = next_limit(batch_limit(common), clean)
    try:
        (pathlib.Path(common) / SIZE_FILE).write_text(
            json.dumps({"limit": limit, "v": SIZE_VERSION}) + "\n", encoding="utf-8"
        )
    except OSError as exc:
        print("land_groups: batch size not recorded: %s" % exc, file=sys.stderr)
    return limit


def area_keys(paths) -> frozenset:
    """The areas a lease's changed `paths` sit in: `private/<name>` or `packages/<name>` (`land_delta.package_of`), else the top-level directory, else `.` for a file at the root."""
    keys = set()
    for path in paths or ():
        pkg = land_delta.package_of(path)
        if pkg:
            keys.add(pkg)
        else:
            keys.add(path.split("/", 1)[0] if "/" in path else ".")
    return frozenset(keys)


class _Sets:
    def __init__(self, items):
        self.parent = {i: i for i in items}

    def find(self, x):
        while self.parent[x] != x:
            self.parent[x] = self.parent[self.parent[x]]
            x = self.parent[x]
        return x

    def union(self, a, b):
        ra, rb = self.find(a), self.find(b)
        if ra != rb:
            self.parent[rb] = ra


def groups(ids, paths_of, links, cap=GROUP_CAP, by_area=True):
    """`ids` split into lists of at most `cap` leases (more only for one linked set that alone exceeds it), each lease keeping its place in `ids`: leases sharing an area (`area_keys`) are one component, and a component larger than `cap` is chunked. A `Depends-On-Lease` pair and the members of one `Land-Group` (`links`: `{id: land_delta.Link}`) are never split, even across areas. A lease with no known paths is its own area-less component, chunked together with the rest of them. The groups come in the order of their first lease in `ids`."""
    ids = list(dict.fromkeys(ids))
    place = {i: n for n, i in enumerate(ids)}
    area_sets, link_sets = _Sets(ids), _Sets(ids)
    owner: dict[str, str] = {}
    for lease_id in ids:
        for key in area_keys(paths_of.get(lease_id)):
            if key in owner:
                area_sets.union(owner[key], lease_id)
            else:
                owner[key] = lease_id
    by_group: dict[str, str] = {}
    for lease_id in ids:
        link = links.get(lease_id)
        if link is None:
            continue
        for dep in link.depends:
            if dep in place:
                link_sets.union(lease_id, dep)
                area_sets.union(lease_id, dep)
        if link.group:
            if link.group in by_group:
                link_sets.union(lease_id, by_group[link.group])
                area_sets.union(lease_id, by_group[link.group])
            else:
                by_group[link.group] = lease_id
    unknown = [i for i in ids if not area_keys(paths_of.get(i))]
    for lease_id in unknown[1:]:
        area_sets.union(unknown[0], lease_id)
    components: dict[str, list[str]] = {}
    for lease_id in ids:
        # Mixed batches (QS5) pack every lease into one pool: only links keep leases together.
        key = area_sets.find(lease_id) if by_area else ""
        components.setdefault(key, []).append(lease_id)
    out = []
    for members in components.values():
        atoms: dict[str, list[str]] = {}
        for lease_id in members:
            atoms.setdefault(link_sets.find(lease_id), []).append(lease_id)
        chunk: list[str] = []
        for atom in atoms.values():
            if chunk and len(chunk) + len(atom) > cap:
                out.append(chunk)
                chunk = []
            chunk = [*chunk, *atom]
        if chunk:
            out.append(chunk)
    return sorted(
        (sorted(chunk, key=place.__getitem__) for chunk in out), key=lambda c: place[c[0]]
    )

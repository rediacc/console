"""Land-queue batches grouped by area: leases that change the same package, submodule or top-level directory land together, so a combination red in one area cannot hold the leases of another."""

from __future__ import annotations

from rediacc_ci.dev import land_delta

GROUP_CAP = 4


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


def groups(ids, paths_of, links, cap=GROUP_CAP):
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
        components.setdefault(area_sets.find(lease_id), []).append(lease_id)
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

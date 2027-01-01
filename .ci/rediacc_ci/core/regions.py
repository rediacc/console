"""The one reader of regions.json for the CI tooling (PLAN-cloud-inventory DI5).

Every list of regions the tooling needs is read here, so a region added to regions.json reaches every call site and no module keeps its own copy of the id list. The TypeScript twin of the shared set is `packages/shared/src/regions`; the SQL CHECK in `control_db.py` is the one literal left, with its own BLOCKER exemption.

`text` is regions.json's content when a caller reads another tree's copy (a receipt row's own tree, a fixture); None reads the checkout's.
"""

from __future__ import annotations

import json
from collections.abc import Callable, Iterator, Sequence
from typing import Any

from rediacc_ci import paths

REGIONS_REL = "regions.json"
BENCH_TARGET_PREFIX = "bench-"


def _rows(text: str | None = None) -> list[dict[str, Any]]:
    if text is None:
        text = paths.from_root(REGIONS_REL).read_text(encoding="utf-8")
    rows = json.loads(text)["regions"]
    return [r for r in rows if isinstance(r, dict)]


def rows(text: str | None = None) -> list[dict[str, Any]]:
    """Every region object, in file order."""
    return _rows(text)


def region_ids(text: str | None = None) -> list[str]:
    """The id of every shared region, in file order."""
    return [str(r["id"]) for r in _rows(text)]


def deployable(text: str | None = None) -> list[str]:
    """The regions whose bench is deployable (`bench.deployable`): a bench whose objects do not exist has no control database and cannot take a company yet."""
    return [
        str(r["id"])
        for r in _rows(text)
        if isinstance(r.get("bench"), dict) and r["bench"].get("deployable")
    ]


def bench_region_ids(text: str | None = None) -> list[str]:
    """The regions that carry a bench object, deployable or not."""
    return [str(r["id"]) for r in _rows(text) if isinstance(r.get("bench"), dict)]


def database_names(text: str | None = None) -> list[str]:
    """The live shared D1 of each region (`d1.name`)."""
    return [str(r["d1"]["name"]) for r in _rows(text)]


def proxy_target_keys(text: str | None = None) -> tuple[str, ...]:
    """The proxy config targets: each region, each bench region, then `dev`."""
    ids = region_ids(text)
    return (*ids, *(BENCH_TARGET_PREFIX + r for r in bench_region_ids(text)), "dev")


class Lazy(Sequence):
    """A module constant that reads regions.json when it is used, never at import: a tool run under a fixture root (`REDIACC_CI_ROOT`) imports its modules before any regions.json exists there, and the value must follow the root it is read under."""

    def __init__(self, read: Callable[[], Sequence[str]]):
        self._read = read

    def __getitem__(self, index):
        return tuple(self._read())[index]

    def __len__(self) -> int:
        return len(self._read())

    def __iter__(self) -> Iterator[str]:
        return iter(tuple(self._read()))

    def __eq__(self, other: object) -> bool:
        return isinstance(other, Sequence) and tuple(self) == tuple(other)

    def __hash__(self) -> int:
        return hash(tuple(self))

    def __repr__(self) -> str:
        return repr(tuple(self))

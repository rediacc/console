"""The enterprise registry: every region's control database, read together.

Each region holds only its own companies (private/account/control/migrations/0001_control.sql), so the full picture needs every region, and a region that cannot be read is named rather than skipped: `enterprise add` must refuse when it cannot prove a name is free everywhere, and `enterprise list` must say which region is missing.

The transport is injected: `Query(database, sql, params) -> rows`, which raises OSError, RuntimeError, ValueError, LookupError or sqlite3.Error on an unreachable database (any other exception is a defect and propagates). The production transport is the Cloudflare D1 query API; tests pass a recording fake or an in-memory sqlite.
"""

from __future__ import annotations

import sqlite3
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path

from rediacc_ci import paths
from rediacc_ci.core import regions as region_reader

Query = Callable[[str, str, list], list[dict]]

MIGRATION_REL = "private/account/control/migrations/0001_control.sql"
# The follow-up to 0001: the company's contact and alerts recipients on `companies`. `control_db.ensure` applies it to a database whose companies table lacks MAIL_COLUMNS.
MAIL_MIGRATION_REL = "private/account/control/migrations/9001_company_mail.sql"
MAIL_COLUMNS = ("contact_email", "alerts_email")


class RegistryUnreachableError(RuntimeError):
    """One or more regions could not be read; `regions` names them."""

    def __init__(self, regions: list[str], causes: dict[str, str]):
        self.regions = regions
        self.causes = causes
        super().__init__(
            "control database unreachable for: %s"
            % ", ".join("%s (%s)" % (r, causes[r]) for r in regions)
        )


def control_database(region: str, bench: bool = False) -> str:
    return "control-bench-%s" % region if bench else "control-%s" % region


def region_ids() -> list[str]:
    return region_reader.region_ids()


def bench_region_ids() -> list[str]:
    """The regions whose bench is deployable (regions.json `bench.deployable`): a bench whose objects do not exist has no control database to read or create, so a company cannot be placed there yet."""
    return region_reader.deployable()


def databases(bench: bool = False) -> dict[str, str]:
    """Region id -> control database name. Bench has one control database per deployable bench region."""
    if bench:
        return {r: control_database(r, True) for r in bench_region_ids()}
    return {r: control_database(r) for r in region_ids()}


def migration_sql() -> str:
    """The full current schema: 0001, then the recipient columns."""
    root = Path(paths.repo_root())
    return "%s\n%s" % ((root / MIGRATION_REL).read_text(), (root / MAIL_MIGRATION_REL).read_text())


@dataclass
class Registry:
    query: Query
    bench: bool = False
    _dbs: dict[str, str] = field(init=False)

    def __post_init__(self) -> None:
        self._dbs = databases(self.bench)

    def read_all(self, sql: str, params: list | None = None) -> dict[str, list[dict]]:
        """The rows of `sql` per region. Raises RegistryUnreachableError naming every region that failed."""
        rows: dict[str, list[dict]] = {}
        failed: dict[str, str] = {}
        for region, database in self._dbs.items():
            try:
                rows[region] = list(self.query(database, sql, list(params or [])))
            except (
                OSError,
                RuntimeError,
                ValueError,
                LookupError,
                sqlite3.Error,
            ) as exc:  # transport, HTTP, decode and sqlite failures; the region is what matters
                failed[region] = "%s: %s" % (type(exc).__name__, exc)
        if failed:
            raise RegistryUnreachableError(sorted(failed), failed)
        return rows

    def companies(self) -> list[dict]:
        """Every company across all regions, each row tagged with its region."""
        out: list[dict] = []
        for region, rows in self.read_all(
            "SELECT id, name, region, state, unlisted FROM companies ORDER BY name"
        ).items():
            out.extend({**row, "region": row.get("region") or region} for row in rows)
        return out

    def find(self, name: str) -> dict | None:
        for row in self.companies():
            if row["name"] == name and row.get("state") != "removed":
                return row
        return None

    def name_free(self, name: str) -> bool:
        """True only when every region was read and none holds the name; an unreachable region raises."""
        return self.find(name) is None

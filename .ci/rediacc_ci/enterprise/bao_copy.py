"""Copy the Bitwarden projects into OpenBao (operator ruling ASKED:2026-12-10T09:39Z, full migration; agent/plans/PLAN-openbao-migration.md OB5).

Three targets, one per Bitwarden project. `enterprise` (the default) copies the enterprise project's company secrets to `enterprise/<id>/<KEY>`. `map` copies the release project by `.ci/config/bao-secret-map.json` (`ci/release/`, `ci/pr-safe/`, `enterprise/_shared/`); a name the map does not place is reported by name and never given an invented path. `admin` copies the admin project to `admin/<KEY>`, the path `bao_env.hydrate` reads an admin name from.

The source is one `bws secret list` read; each row of the named project whose key is an opaque store name (`<id>_<KEY>`) is written through `secrets.BaoStore` and read back. Nothing is deleted from Bitwarden, which the operator does by hand.

NO VALUE LEAVES THE PROCESS. Values travel from the bws listing to the OpenBao request body; the output names counts, store names and statuses only, and a refusal names the store name, never a value.

DRY BY DEFAULT. Without `--write` the run reads both stores and prints what it would do. A path OpenBao already holds with a different value is left alone and reported, unless `--overwrite` says Bitwarden wins: a value written by the OpenBao-side tooling since the move is newer than the Bitwarden copy.

    PYTHONPATH=.ci python3 -m rediacc_ci.enterprise.bao_copy --project <bws project id> [--target enterprise|map|admin] [--write] [--overwrite]

The `enterprise` target lists Bitwarden under the release token; `map` and `admin` under the admin token, the one account that reads the admin project. OpenBao is written under the admin bao token.
"""

from __future__ import annotations

import argparse
import collections
import sys
from dataclasses import dataclass, field
from typing import TYPE_CHECKING

from rediacc_ci.core import bao_env, bws_env
from rediacc_ci.enterprise import secrets

if TYPE_CHECKING:
    from collections.abc import Callable, Mapping, Sequence

ABSENT = "absent"
SAME = "same"
DIFFERS = "differs"
WRITTEN = "written"
OVERWRITTEN = "overwritten"


def differs_note(overwrite: bool) -> str:
    """What a differing key's report line says: replaced by a --write run, or left alone."""
    if overwrite:
        return "will be replaced by --write (--overwrite)"
    return "left alone (pass --overwrite to replace)"


class CopyError(RuntimeError):
    """A value-free refusal."""


@dataclass
class Result:
    statuses: dict[str, str] = field(default_factory=dict)
    skipped_names: list[str] = field(default_factory=list)
    empty: list[str] = field(default_factory=list)
    overwrite: bool = False

    def counts(self) -> dict[str, int]:
        return dict(collections.Counter(self.statuses.values()))

    def companies(self) -> dict[str, int]:
        return dict(collections.Counter(name.partition("_")[0] for name in self.statuses))

    def lines(self, write: bool) -> list[str]:
        out = [
            "bao_copy: %s; %d compan(ies), %d key(s)"
            % ("written" if write else "dry run", len(self.companies()), len(self.statuses))
        ]
        for company, n in sorted(self.companies().items()):
            out.append("  company %s: %d key(s)" % (company, n))
        for status, n in sorted(self.counts().items()):
            out.append("  %s: %d" % (status, n))
        out.extend(
            "  differs, %s: %s" % (differs_note(self.overwrite), name)
            for name in sorted(n for n, s in self.statuses.items() if s == DIFFERS)
        )
        if self.empty:
            out.append("  empty in Bitwarden, not copied: %d" % len(self.empty))
        if self.skipped_names:
            out.append(
                "  non-opaque names in the project, not copied: %d" % len(self.skipped_names)
            )
        return out


def source_rows(
    rows: Sequence[Mapping[str, object]], project_id: str
) -> tuple[dict[str, str], Result]:
    """The project's opaque store names and their values; a name listed twice is refused."""
    if not project_id:
        raise CopyError("no bws project id")
    result = Result()
    picked: dict[str, str] = {}
    seen: set[str] = set()
    for row in rows:
        if row.get("projectId") != project_id:
            continue
        key = str(row.get("key") or "")
        if not secrets.STORE_NAME.fullmatch(key):
            result.skipped_names.append(key)
            continue
        if key in seen:
            raise CopyError(
                "the project lists %s more than once; resolve the duplicate in Bitwarden first"
                % key
            )
        seen.add(key)
        value = str(row.get("value") or "")
        if not value:
            result.empty.append(key)
            continue
        picked[key] = value
    return picked, result


def copy(
    rows: Sequence[Mapping[str, object]],
    project_id: str,
    store: secrets.BaoStore,
    *,
    write: bool,
    overwrite: bool = False,
) -> Result:
    """Plan, and with `write` perform, the copy; every written path is read back and compared."""
    picked, result = source_rows(rows, project_id)
    result.overwrite = overwrite
    held = store.read(list(picked))
    to_write: list[str] = []
    for name, value in picked.items():
        if name not in held:
            result.statuses[name] = ABSENT
            to_write.append(name)
        elif held[name] == value:
            result.statuses[name] = SAME
        elif overwrite:
            result.statuses[name] = DIFFERS
            to_write.append(name)
        else:
            result.statuses[name] = DIFFERS
    if not write:
        return result
    for name in to_write:
        try:
            store.put(name, picked[name])
        except secrets.SecretsError as exc:
            raise CopyError(str(exc)) from None
    back = store.read(to_write)
    wrong = sorted(n for n in to_write if back.get(n) != picked[n])
    if wrong:
        raise CopyError("read-back mismatch after the write: %s" % ", ".join(wrong))
    for name in to_write:
        result.statuses[name] = OVERWRITTEN if result.statuses[name] == DIFFERS else WRITTEN
    return result


@dataclass
class PathResult:
    """The outcome of a copy by path: status per name, and the names no path was found for."""

    paths: dict[str, str] = field(default_factory=dict)
    statuses: dict[str, str] = field(default_factory=dict)
    unmapped: list[str] = field(default_factory=list)
    parked: list[str] = field(default_factory=list)
    empty: list[str] = field(default_factory=list)
    overwrite: bool = False

    def counts(self) -> dict[str, int]:
        return dict(collections.Counter(self.statuses.values()))

    def classes(self) -> dict[str, int]:
        return dict(collections.Counter(p.rsplit("/", 1)[0] for p in self.paths.values()))

    def lines(self, write: bool, target: str) -> list[str]:
        out = [
            "bao_copy %s: %s; %d mapped name(s), %d unmapped, %d parked"
            % (
                target,
                "written" if write else "dry run",
                len(self.paths),
                len(self.unmapped),
                len(self.parked),
            )
        ]
        out.extend("  %s/: %d" % (cls, n) for cls, n in sorted(self.classes().items()))
        out.extend("  %s: %d" % (status, n) for status, n in sorted(self.counts().items()))
        out.extend(
            "  differs, %s: %s" % (differs_note(self.overwrite), self.paths[name])
            for name in sorted(n for n, s in self.statuses.items() if s == DIFFERS)
        )
        if self.unmapped:
            out.append("  unmapped, not copied: %s" % ", ".join(sorted(self.unmapped)))
        if self.parked:
            out.append("  parked (__), not copied: %d" % len(self.parked))
        if self.empty:
            out.append("  empty in Bitwarden, not copied: %s" % ", ".join(sorted(self.empty)))
        return out


def copy_paths(
    rows: Sequence[Mapping[str, object]],
    project_id: str,
    path_of: Callable[[str], str | None],
    read: Callable[[str], str | None],
    put: Callable[[str, str], None],
    *,
    write: bool,
    overwrite: bool = False,
) -> PathResult:
    """Copy each named row of the project to `path_of(name)`; every written path is read back and compared."""
    if not project_id:
        raise CopyError("no bws project id")
    result = PathResult(overwrite=overwrite)
    picked: dict[str, str] = {}
    seen: set[str] = set()
    owner_of_path: dict[str, str] = {}
    for row in rows:
        if row.get("projectId") != project_id:
            continue
        key = str(row.get("key") or "")
        if key:
            if key in seen:
                raise CopyError(
                    "the project lists %s more than once; resolve the duplicate in Bitwarden first"
                    % key
                )
            seen.add(key)
        if key.startswith(bws_env.PARKED_PREFIX):
            result.parked.append(key)
            continue
        path = path_of(key)
        if not path:
            result.unmapped.append(key)
            continue
        value = str(row.get("value") or "")
        if not value:
            result.empty.append(key)
            continue
        if path in owner_of_path:
            raise CopyError(
                "%s and %s map to the same path %s; nothing was written"
                % (owner_of_path[path], key, path)
            )
        owner_of_path[path] = key
        result.paths[key] = path
        picked[key] = value
    to_write: list[str] = []
    for name, value in picked.items():
        held = read(result.paths[name])
        if held is None:
            result.statuses[name] = ABSENT
            to_write.append(name)
        elif held == value:
            result.statuses[name] = SAME
        else:
            result.statuses[name] = DIFFERS
            if overwrite:
                to_write.append(name)
    if not write:
        return result
    for name in to_write:
        put(result.paths[name], picked[name])
    wrong = sorted(n for n in to_write if read(result.paths[n]) != picked[n])
    if wrong:
        raise CopyError("read-back mismatch after the write: %s" % ", ".join(wrong))
    for name in to_write:
        result.statuses[name] = OVERWRITTEN if result.statuses[name] == DIFFERS else WRITTEN
    return result


def map_path_of(doc: Mapping[str, object]) -> Callable[[str], str | None]:
    """The bao map's path for a name, None for a name the map does not place."""
    table = doc.get("secrets")
    if not isinstance(table, dict):
        raise CopyError("the bao map has no `secrets` table")
    return lambda name: table.get(name) or None


def admin_path_of(name: str) -> str | None:
    """`admin/<NAME>`, the path `bao_env.hydrate` reads an admin-token name from."""
    return "admin/%s" % name if bws_env.IDENT_RE.match(name) else None


def live_bao() -> tuple[dict, Callable[[str], str | None], Callable[[str, str], None]]:
    """`(map document, read, put)` over OpenBao under the admin bao token; a failure is value-free."""
    doc, token = secrets.bao_session()

    def read(path: str) -> str | None:
        try:
            return bao_env.read_value(doc, token, path)
        except bao_env.RefusalError as exc:
            raise CopyError(
                "reading %s failed: %s" % (path, str(exc).splitlines()[0][:120])
            ) from None

    def put(path: str, value: str) -> None:
        try:
            bao_env.write_value(doc, token, path, value)
        except bao_env.RefusalError as exc:
            raise CopyError(str(exc).splitlines()[0][:160]) from None

    return doc, read, put


def live_rows(admin: bool = False) -> list[dict]:
    """`bws secret list` under the release token (it reads the enterprise project) or the admin token (it reads the release and admin projects)."""
    try:
        env = bws_env.with_admin_token() if admin else bws_env.with_token()
        binary = bws_env.binary(env)
        if not binary:
            raise CopyError("no bws binary")
        return bws_env.listing(binary, env)
    except bws_env.RefusalError:
        raise CopyError("bws secret list failed") from None


def main(
    argv: Sequence[str] | None = None,
    *,
    rows: Callable[[bool], list[dict]] = live_rows,
    store_for: Callable[[str], secrets.BaoStore] = secrets.BaoStore.from_env,
    bao: Callable[
        [], tuple[dict, Callable[[str], str | None], Callable[[str, str], None]]
    ] = live_bao,
) -> int:
    parser = argparse.ArgumentParser(
        prog="PYTHONPATH=.ci python3 -m rediacc_ci.enterprise.bao_copy",
        description="copy a Bitwarden project into OpenBao",
    )
    parser.add_argument("--project", required=True, help="the Bitwarden project id")
    parser.add_argument(
        "--target",
        choices=("enterprise", "map", "admin"),
        default="enterprise",
        help="enterprise: company secrets; map: by the bao map; admin: to admin/<NAME>",
    )
    parser.add_argument("--write", action="store_true", help="write; without it the run is dry")
    parser.add_argument(
        "--overwrite", action="store_true", help="replace an OpenBao value that differs"
    )
    args = parser.parse_args(argv)
    try:
        if args.target == "enterprise":
            store = store_for("enterprise")
            result = copy(
                rows(False), args.project, store, write=args.write, overwrite=args.overwrite
            )
            print("\n".join(result.lines(args.write)))
            return 0
        doc, read, put = bao()
        path_of = map_path_of(doc) if args.target == "map" else admin_path_of
        got = copy_paths(
            rows(True), args.project, path_of, read, put, write=args.write, overwrite=args.overwrite
        )
    except (CopyError, secrets.SecretsError) as exc:
        print("bao_copy: %s" % exc, file=sys.stderr)
        return 1
    print("\n".join(got.lines(args.write, args.target)))
    return 0


if __name__ == "__main__":
    sys.exit(main())

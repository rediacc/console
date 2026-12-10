"""Copy every enterprise company secret from the Bitwarden enterprise project into OpenBao at `enterprise/<id>/<KEY>` (operator ruling ASKED:2026-12-10T09:39Z, full migration).

The source is one `bws secret list` read; each row of the named project whose key is an opaque store name (`<id>_<KEY>`) is written through `secrets.BaoStore` and read back. Nothing is deleted from Bitwarden, which the operator does by hand.

NO VALUE LEAVES THE PROCESS. Values travel from the bws listing to the OpenBao request body; the output names counts, store names and statuses only, and a refusal names the store name, never a value.

DRY BY DEFAULT. Without `--write` the run reads both stores and prints what it would do. A path OpenBao already holds with a different value is left alone and reported, unless `--overwrite` says Bitwarden wins: a value written by the OpenBao-side tooling since the move is newer than the Bitwarden copy.

    PYTHONPATH=.ci python3 -m rediacc_ci.enterprise.bao_copy --project <bws project id> [--write] [--overwrite]
"""

from __future__ import annotations

import argparse
import collections
import sys
from dataclasses import dataclass, field
from typing import TYPE_CHECKING

from rediacc_ci.core import bws_env
from rediacc_ci.enterprise import secrets

if TYPE_CHECKING:
    from collections.abc import Callable, Mapping, Sequence

ABSENT = "absent"
SAME = "same"
DIFFERS = "differs"
WRITTEN = "written"
OVERWRITTEN = "overwritten"


class CopyError(RuntimeError):
    """A value-free refusal."""


@dataclass
class Result:
    statuses: dict[str, str] = field(default_factory=dict)
    skipped_names: list[str] = field(default_factory=list)
    empty: list[str] = field(default_factory=list)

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
            "  differs, left alone (pass --overwrite to replace): %s" % name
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


def live_rows() -> list[dict]:
    """`bws secret list` under the release token, the account that reads the enterprise project."""
    try:
        env = bws_env.with_token()
        binary = bws_env.binary(env)
        if not binary:
            raise CopyError("no bws binary")
        return bws_env.listing(binary, env)
    except bws_env.RefusalError:
        raise CopyError("bws secret list failed") from None


def main(
    argv: Sequence[str] | None = None,
    *,
    rows: Callable[[], list[dict]] = live_rows,
    store_for: Callable[[str], secrets.BaoStore] = secrets.BaoStore.from_env,
) -> int:
    parser = argparse.ArgumentParser(
        prog="python3 -m rediacc_ci.enterprise.bao_copy",
        description="copy enterprise company secrets from a Bitwarden project into OpenBao",
    )
    parser.add_argument("--project", required=True, help="the Bitwarden enterprise project id")
    parser.add_argument("--write", action="store_true", help="write; without it the run is dry")
    parser.add_argument(
        "--overwrite", action="store_true", help="replace an OpenBao value that differs"
    )
    args = parser.parse_args(argv)
    try:
        store = store_for("enterprise")
        result = copy(rows(), args.project, store, write=args.write, overwrite=args.overwrite)
    except (CopyError, secrets.SecretsError) as exc:
        print("bao_copy: %s" % exc, file=sys.stderr)
        return 1
    print("\n".join(result.lines(args.write)))
    return 0


if __name__ == "__main__":
    sys.exit(main())

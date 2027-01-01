"""Keep OpenBao equal to Bitwarden while both hold our secrets (agent/plans/PLAN-openbao-migration.md OB5), until Bitwarden retires.

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_sync check
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_sync fill [--write]
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_sync repair NAME [NAME ...]

EVERY WRITER WRITES BOTH: the rotation tool and `bws_env store-from-env`/`put` write Bitwarden first and OpenBao second, and end red when OpenBao did not take the value, naming `repair`. This module is the check and the repair behind them.

HELD BY OPENBAO ALONE. The names of the map's `classes.openbao_only` (private keys; operator, 2026-12-24) never get a copy in Bitwarden: every Bitwarden writer refuses them, and `fill` and `repair` do too. OpenBao's own backup is the only net under them.

CHECK compares each name of `.ci/config/bao-secret-map.json` in both stores and names the ones that differ, that OpenBao lacks, that only OpenBao holds without the map saying so, or that Bitwarden holds against the map. The `bin` class (retired names) is counted and not compared. Exit 1 on a difference or a missing value. It is run by hand: no CI job holds a token for both stores.

FILL copies the names OpenBao lacks; without `--write` it only says which. A path that holds a value is never overwritten. Each failed name is tried once more, and the third failure in a row ends the run.

REPAIR writes Bitwarden's value of the named names over OpenBao's and reads it back. Bitwarden is the side that is right, because every writer writes it first and never takes a value back.

NO VALUE IS PRINTED. Values travel from the `bws` listing to the request body in this process; the output is names, paths and verdicts. Bitwarden is read with the `admin` account's token, the one that sees the release and the admin project, and OpenBao with the token the map gives each path.
"""

from __future__ import annotations

import argparse
import collections
import os
import sys
import time
from typing import TYPE_CHECKING

from rediacc_ci.core import bao_env, bws_env

if TYPE_CHECKING:
    from collections.abc import Callable, Mapping, Sequence

TAG = "bao_sync: "
RETIRED = "admin/bin/"
SAME, ALONE = "same", "held by OpenBao alone, as the map says"
GREEN = (SAME, ALONE)
DIFFERENT, MISSING = "different", "missing in OpenBao"
UNLISTED = "only in OpenBao, and the map does not say so"
COPIED = "also in Bitwarden, where it must not be"
LOST = "missing in OpenBao, and no other store holds it"
NOWHERE, UNREADABLE = "in neither store", "not readable"
MAX_FAILURES_IN_A_ROW = 3
PAUSE_S = 0.3


class SyncError(RuntimeError):
    """A value-free refusal."""


class Bao:
    """OpenBao by path, each path with the token kind the map gives it."""

    def __init__(self) -> None:
        self.doc = bao_env.load_map()
        self.tokens: dict[str, str] = {}

    def _token(self, kind: str) -> str:
        if kind not in self.tokens:
            self.tokens[kind] = bao_env.read_token(kind)
        return self.tokens[kind]

    def read(self, path: str) -> str | None:
        kind = bao_env.default_kind(self.doc, path)
        return bao_env.read_value(self.doc, self._token(kind), path)

    def write(self, path: str, value: str) -> None:
        kind = bao_env.write_kind(self.doc, path)
        bao_env.write_value(self.doc, self._token(kind), path, value)


def bitwarden_values() -> dict[str, str]:
    """Every entry the `admin` account lists, by name; a name listed twice with two values is refused."""
    try:
        env = bws_env.with_admin_token()
        binary = bws_env.binary(env)
        if not binary:
            raise SyncError("no bws binary")
        rows = bws_env.listing(binary, env)
    except bws_env.RefusalError as exc:
        raise SyncError(exc.lines[0]) from None
    out: dict[str, str] = {}
    for row in rows:
        name, value = str(row.get("key") or ""), str(row.get("value") or "")
        if out.setdefault(name, value) != value:
            raise SyncError("Bitwarden lists %s twice with two values" % name)
    return out


def _verdict(ours: str, theirs: str, alone: bool) -> str:
    """One name's state from Bitwarden's value, OpenBao's, and whether the map lists it as held by OpenBao alone."""
    if alone:
        if ours:
            return COPIED
        return ALONE if theirs else LOST
    if ours and theirs:
        return SAME if ours == theirs else DIFFERENT
    if ours:
        return MISSING
    return UNLISTED if theirs else NOWHERE


def compare(
    table: Mapping[str, str],
    alone: set[str],
    held: Mapping[str, str],
    read: Callable[[str], str | None],
) -> dict[str, str]:
    """{name: verdict} of every mapped name but the retired ones."""
    out: dict[str, str] = {}
    for name in sorted(table):
        if table[name].startswith(RETIRED):
            continue
        ours = held.get(name) or ""
        try:
            theirs = read(table[name]) or ""
        except bao_env.RefusalError:
            out[name] = UNREADABLE
            continue
        out[name] = _verdict(ours, theirs, name in alone)
    return out


def report(table: Mapping[str, str], verdicts: Mapping[str, str]) -> None:
    for name, verdict in verdicts.items():
        if verdict not in GREEN:
            print("%s %s %s" % (name, table[name], verdict))
    counts = collections.Counter(verdicts.values())
    retired = sum(1 for path in table.values() if path.startswith(RETIRED))
    parts = ["%s %d" % kv for kv in sorted(counts.items())] + ["retired, not compared %d" % retired]
    print(TAG + ", ".join(parts))


def copy(
    names: Sequence[str],
    table: Mapping[str, str],
    held: Mapping[str, str],
    bao: Bao,
    *,
    overwrite: bool,
    sleep: Callable[[float], None] = time.sleep,
) -> list[str]:
    """Write each name's Bitwarden value and read it back; the names that failed."""
    failed: list[str] = []
    in_a_row = 0
    for name in names:
        path = table[name]
        verdict = ""
        wrote = False
        for _attempt in range(2):
            try:
                if not overwrite and (found := bao.read(path)):
                    # The second attempt can meet the write of the first.
                    if found == held[name]:
                        verdict = "match"
                    elif wrote:
                        verdict = "MISMATCH after the write"
                    else:
                        verdict = "holds a value now, left alone"
                    break
                bao.write(path, held[name])
                # Only now: after a refused write, a value found there is another writer's.
                wrote = True
                verdict = "match" if bao.read(path) == held[name] else "MISMATCH after the write"
            except bao_env.RefusalError as exc:
                verdict = str(exc).splitlines()[0]
            if verdict == "match":
                break
            sleep(PAUSE_S)
        print("%s %s %s" % (name, path, verdict), flush=True)
        if verdict == "match":
            in_a_row = 0
            continue
        failed.append(name)
        in_a_row += 1
        if in_a_row == MAX_FAILURES_IN_A_ROW:
            print(TAG + "stopped at the third failure in a row", file=sys.stderr)
            break
        sleep(PAUSE_S)
    return failed


def main(
    argv: Sequence[str] | None = None,
    *,
    values: Callable[[], dict[str, str]] = bitwarden_values,
    store: Callable[[], Bao] = Bao,
) -> int:
    parser = argparse.ArgumentParser(
        prog="PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_sync",
        description="compare OpenBao with Bitwarden, and copy what it lacks",
    )
    verbs = parser.add_subparsers(dest="verb", required=True)
    verbs.add_parser("check", help="name every difference; writes nothing")
    fill = verbs.add_parser("fill", help="copy the names OpenBao lacks")
    fill.add_argument("--write", action="store_true", help="write; without it only say what")
    repair = verbs.add_parser(
        "repair", help="write Bitwarden's value of these names over OpenBao's"
    )
    repair.add_argument("names", nargs="+", metavar="NAME")
    args = parser.parse_args(argv)
    try:
        writes = args.verb == "repair" or (args.verb == "fill" and args.write)
        if writes and bao_env.redirected(os.environ):
            raise SyncError(
                "nothing was written: %s, so set BAO_ADDR to the OpenBao that belongs to this Bitwarden"
                % bao_env.REDIRECTED
            )
        bao, held = store(), values()
        table, alone = bao.doc["secrets"], bao_env.openbao_only(bao.doc)
        if args.verb == "repair":
            unknown = [n for n in args.names if n not in table or n in alone or not held.get(n)]
            if unknown:
                raise SyncError(
                    "nothing was written: not in %s, listed there as held by OpenBao alone, or without a value in Bitwarden: %s"
                    % (bao_env.MAP_REL, ", ".join(unknown))
                )
            return 1 if copy(args.names, table, held, bao, overwrite=True) else 0
        verdicts = compare(table, alone, held, bao.read)
        report(table, verdicts)
        if args.verb == "fill" and args.write:
            lacking = [n for n, v in verdicts.items() if v == MISSING]
            return 1 if copy(lacking, table, held, bao, overwrite=False) else 0
        return 0 if all(v in GREEN for v in verdicts.values()) else 1
    except (SyncError, bao_env.RefusalError) as exc:
        print(TAG + str(exc), file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())

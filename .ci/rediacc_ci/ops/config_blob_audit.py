"""Read-only: does every object an account D1 names still exist in that region's config bucket?

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.config_blob_audit --region <eu|us|asia> [--bench]

WHY (2026-11-27, PR-TASK a43284ad). A `reset_bench --yes` run under `timeout 100 ... | tail -4` wiped the bench D1, began deleting configs-bench one key at a time, and was killed mid-loop with its output thrown away. A D1 Time Travel restore an hour later brought back the rows; R2 has no time travel, so 585 rows named objects the killed loop had already deleted, and nothing compared the two for 23 days (findings: configs-loss.md of that task). This module is the comparison, and every printed D1 restore hint in deploy_bench names it as the next command.

WHAT IS READ. Three kinds of reference, each with the store it belongs to: `config_entries.r2_key` (a config's current blob), `config_versions.r2_key` (an archived version's blob) and `config_versions.envelope_key` (that version's envelope object, NULL on rows archived before migration 0056). The store comes from the ROW (`config_entries.config_store_id`, LEFT JOINed for a version so an orphaned version row is still checked), never parsed from the key: the account server reads the key the row recorded and never rebuilds it (private/account src/services/config-blob-keys.ts), so a legacy key outside `s/<store>/` is still checked and still attributed. Then every page of the bucket listing. A reference whose key the listing does not hold is DANGLING.

FIRST REPORT, THE VERDICT: per store, the dangling count by kind and one shortened sample key, and exit 1 when any reference dangles.
SECOND REPORT, NOT A VERDICT: objects under `s/` that no row names, per store prefix, with whether that store's row still exists. Row-less ciphertext is cleanup debt (store_cleanup.py declares it NOT COVERED) or an envelope inside its put-then-insert grace window (config.service.ts `sweepOrphanEnvelopes`), never a lost config, so it never changes the exit code. Keys outside `s/` (`ai/`, `invoices/`) belong to other tables: counted, not judged.

UNKNOWN IS A FAILURE, never a pass: a D1 read that fails, or answers rows without the columns asked for, and a listing page that fails, exit 3 (UNCHECKED). An EMPTY D1 is a real answer, not an unread one (a finished reset, a region with no stores): it exits 0, and the summary prints the database, the bucket and both counts so a reader sees what was compared. With no reference to check the verdict needs no listing, so a caller may pass none (reset_bench's `--d1-only` holds no R2 credential).

THE PARTIAL-WIPE MARKER. reset_bench writes `bench-<region>-partial-wipe.json` before it wipes anything and removes it only after the whole wipe and this audit pass, so a run killed at any point (SIGKILL included) leaves it behind. deploy_bench and its D1 restore hint refuse while it exists (`marker_refusal`). It lives under the MAIN checkout's `.ci/cache/live-deploys/` (found through the common git dir), not the current tree's, because the proof tree, the landing tree and every lease share one bench: a marker only the wiping tree could see would not stop a deploy or a restore started from another. `REDIACC_CI_ROOT` pins it to that root instead, as it pins every other path. A `--bench` run that exits 0 removes the region's marker and says so: every row's object exists, so the bench is consistent again.

CREDENTIALS. `cf_auth.resolve_scoped("mirror-config-store")`: the profile's stored `CF_JOB_TOKEN` (D1 Write and Workers R2 Storage Write, which serves the REST object listing; measured 2026-12-20 by the configs-loss investigation), destroyed after the run only when minted here. With no credential bound the run re-executes under `bws_env exec --profile mirror-config-store`. The run sends SELECTs and GET listings only: nothing is written to Cloudflare.

Exit codes: 0 every reference present, 1 at least one dangling reference, 2 bad arguments, 3 unchecked (a read failed).
"""

from __future__ import annotations

import dataclasses
import datetime
import json
import os
import pathlib
import subprocess
import sys
import urllib.parse
from typing import TYPE_CHECKING

from rediacc_ci import log, paths
from rediacc_ci.core import regions
from rediacc_ci.ops import bench_preflight, cf_auth

if TYPE_CHECKING:
    from collections.abc import Callable, Iterable

SELF = "rediacc_ci.ops.config_blob_audit"
PURPOSE = "mirror-config-store"
PROFILE = "mirror-config-store"
REGIONS = tuple(regions.region_ids())
EXIT_OK = 0
EXIT_DANGLING = 1
EXIT_USAGE = 2
EXIT_UNCHECKED = 3
PAGE_ROWS = 5000
LIST_PAGE = 1000
STORE_ROOT = "s/"
SAMPLE_SEGMENT = 8
KINDS = ("entry", "version", "envelope")

ENTRIES_SQL = "SELECT config_store_id AS store, r2_key AS key FROM config_entries ORDER BY rowid"
VERSIONS_SQL = (
    "SELECT COALESCE(e.config_store_id, '') AS store, v.r2_key AS key, v.envelope_key AS envelope "
    "FROM config_versions v LEFT JOIN config_entries e ON e.id = v.config_entry_id ORDER BY v.rowid"
)
STORES_SQL = "SELECT id AS store FROM config_stores ORDER BY rowid"

MARKER_DIR = (".ci", "cache", "live-deploys")
MARKER_NAME = "bench-%s-partial-wipe.json"

HELP = """Check that every object an account D1 names exists in its config bucket (read-only).

Usage:
  config_blob_audit --region <eu|us|asia> [--bench]

  --region   the region (eu, us, asia)
  --bench    the region's bench (wrangler.bench-<region>.toml) instead of production
             (wrangler.<region>.toml); exit 0 also removes bench-<region>-partial-wipe.json

Exit: 0 every reference present, 1 dangling references, 2 bad arguments, 3 unchecked.
"""


class AuditError(Exception):
    """A read failed or answered an unexpected shape: the audit is UNCHECKED."""


@dataclasses.dataclass(frozen=True)
class Ref:
    """One object key a row names: its store, its kind (entry, version, envelope) and the key."""

    store: str
    kind: str
    key: str


@dataclasses.dataclass
class Report:
    """What one audit found. `listed` is None when no listing was read (nothing to check, and no lister)."""

    refs: list[Ref]
    listed: list[str] | None
    stores: set[str] | None
    dangling: list[Ref] = dataclasses.field(default_factory=list)

    @property
    def rc(self) -> int:
        return EXIT_DANGLING if self.dangling else EXIT_OK


# --------------------------------------------------------------------------- the marker


def marker_root() -> pathlib.Path:
    """The checkout whose cache holds the partial-wipe markers: `REDIACC_CI_ROOT` when set, else the main checkout of this repository (the common git dir's parent), else this tree."""
    root = paths.repo_root()
    if os.environ.get(paths.ROOT_ENV):
        return root
    try:
        proc = subprocess.run(
            ["git", "rev-parse", "--path-format=absolute", "--git-common-dir"],
            cwd=str(root),
            capture_output=True,
            text=True,
            check=False,
            timeout=10,
        )
    except (OSError, subprocess.TimeoutExpired):
        return root
    common = proc.stdout.strip()
    if proc.returncode != 0 or not common:
        return root
    main = pathlib.Path(common).parent
    return main if main.is_dir() else root


def marker_path(region: str) -> pathlib.Path:
    return marker_root().joinpath(*MARKER_DIR, MARKER_NAME % region)


def read_marker(region: str) -> dict | None:
    """The region's marker, or None when there is none. An unreadable marker is still a marker: its existence is the signal."""
    path = marker_path(region)
    try:
        text = path.read_text(encoding="utf-8")
    except FileNotFoundError:
        return None
    except OSError as exc:
        return {"unreadable": str(exc)}
    try:
        doc = json.loads(text)
    except ValueError:
        return {"unreadable": "not JSON"}
    return doc if isinstance(doc, dict) else {"unreadable": "not a JSON object"}


def write_marker(region: str, record: dict) -> pathlib.Path:
    """Write the region's marker through a temporary sibling and a rename, so a reader never sees half of one."""
    path = marker_path(region)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(".%s.%d.tmp" % (path.name, os.getpid()))
    tmp.write_text(json.dumps(record, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    os.replace(tmp, path)
    return path


def clear_marker(region: str) -> bool:
    """Remove the region's marker; True when one was removed."""
    try:
        marker_path(region).unlink()
    except FileNotFoundError:
        return False
    return True


def audit_command(region: str, bench: bool = True) -> str:
    return "PYTHONPATH=.ci python3 -m %s --region %s%s" % (
        SELF,
        region,
        " --bench" if bench else "",
    )


def _marker_summary(doc: dict) -> str:
    if "unreadable" in doc:
        return "unreadable: %s" % doc["unreadable"]
    parts = ["started %s" % doc.get("started_at", "?"), "state %s" % doc.get("state", "?")]
    for bucket, counts in sorted((doc.get("buckets") or {}).items()):
        if isinstance(counts, dict):
            parts.append(
                "%s %s of %s deleted" % (bucket, counts.get("deleted", "?"), counts.get("of", "?"))
            )
    if doc.get("reason"):
        parts.append(str(doc["reason"]))
    return "; ".join(parts)


def marker_refusal(region: str, what: str) -> str | None:
    """Why WHAT must not run on REGION's bench while a partial-wipe marker exists, or None when there is none."""
    doc = read_marker(region)
    if doc is None:
        return None
    return (
        "%s refuses: %s records a bench %s wipe that did not finish (%s). The D1 and the config "
        "bucket may disagree, and a D1 Time Travel restore now would re-attach rows to objects the "
        "wipe already deleted (R2 keeps no history). Run `%s`: it removes the marker when every "
        "row's object exists. Or finish the wipe with `PYTHONPATH=.ci python3 -m "
        "rediacc_ci.ops.reset_bench --region %s`."
        % (what, marker_path(region), region, _marker_summary(doc), audit_command(region), region)
    )


# --------------------------------------------------------------------------- the audit (pure)


def _column(row: object, name: str, what: str) -> object:
    if not isinstance(row, dict) or name not in row:
        raise AuditError("%s answered a row without the `%s` column: %r" % (what, name, row))
    return row[name]


def references(entries: list[dict], versions: list[dict]) -> list[Ref]:
    """Every object key the rows name. AuditError on a row that lacks a column or names no key: a reference this cannot read is not a checked one."""
    refs: list[Ref] = []
    for row in entries:
        store, key = _column(row, "store", "config_entries"), _column(row, "key", "config_entries")
        if not isinstance(key, str) or not key:
            raise AuditError("config_entries answered a row with no r2_key: %r" % (row,))
        refs.append(Ref(str(store or ""), "entry", key))
    for row in versions:
        store = _column(row, "store", "config_versions")
        key = _column(row, "key", "config_versions")
        envelope = _column(row, "envelope", "config_versions")
        if not isinstance(key, str) or not key:
            raise AuditError("config_versions answered a row with no r2_key: %r" % (row,))
        refs.append(Ref(str(store or ""), "version", key))
        if envelope is not None:
            if not isinstance(envelope, str) or not envelope:
                raise AuditError("config_versions answered an unreadable envelope_key: %r" % (row,))
            refs.append(Ref(str(store or ""), "envelope", envelope))
    return refs


def judge(refs: list[Ref], listed: Iterable[str] | None, stores: set[str] | None = None) -> Report:
    """The report of REFS against LISTED. A listing is required whenever there is a reference to check."""
    keys = None if listed is None else list(listed)
    if refs and keys is None:
        raise AuditError("%d reference(s) to check and no bucket listing" % len(refs))
    present = set(keys or ())
    return Report(refs, keys, stores, [r for r in refs if r.key not in present])


def store_of(key: str) -> str | None:
    """The store segment of an `s/<store>/...` key, else None."""
    if not key.startswith(STORE_ROOT):
        return None
    store = key[len(STORE_ROOT) :].split("/", 1)[0]
    return store or None


def short(value: str) -> str:
    return value if len(value) <= SAMPLE_SEGMENT else value[:SAMPLE_SEGMENT] + "..."


def short_key(key: str) -> str:
    """A key with every segment cut to 8 characters, so a sample names its shape and no full id."""
    return "/".join(short(part) for part in key.split("/"))


def render(report: Report, label: str) -> list[str]:
    """The printed report: the summary, the verdict per store, then the row-less objects."""
    by_kind = {k: sum(1 for r in report.refs if r.kind == k) for k in KINDS}
    stores_named = {r.store for r in report.refs}
    lines = [
        "config_blob_audit: %s" % label,
        "  %d reference(s) (%d entries, %d versions, %d envelopes) in %d store(s); %s"
        % (
            len(report.refs),
            by_kind["entry"],
            by_kind["version"],
            by_kind["envelope"],
            len(stores_named),
            "%d object(s) listed" % len(report.listed)
            if report.listed is not None
            else "bucket not listed (no reference to check)",
        ),
    ]
    if report.dangling:
        per: dict[str, list[Ref]] = {}
        for ref in report.dangling:
            per.setdefault(ref.store, []).append(ref)
        lines.append(
            "DANGLING %d reference(s) name an object the bucket does not hold, in %d store(s):"
            % (len(report.dangling), len(per))
        )
        for store, refs in sorted(per.items(), key=lambda kv: (-len(kv[1]), kv[0])):
            kinds = {k: sum(1 for r in refs if r.kind == k) for k in KINDS}
            lines.append(
                "  store %s  %d missing (%d entries, %d versions, %d envelopes)  e.g. %s"
                % (
                    short(store) or "(none)",
                    len(refs),
                    kinds["entry"],
                    kinds["version"],
                    kinds["envelope"],
                    short_key(min(r.key for r in refs)),
                )
            )
    else:
        lines.append("OK every reference names an object the bucket holds")
    if report.listed is not None:
        named = {r.key for r in report.refs}
        rowless: dict[str, int] = {}
        other = 0
        for key in report.listed:
            if key in named:
                continue
            prefix = store_of(key)
            if prefix is None:
                other += 1
            else:
                rowless[prefix] = rowless.get(prefix, 0) + 1
        if rowless:
            lines.append(
                "ROW-LESS (not a failure): %d object(s) under s/ that no row names, in %d store prefix(es):"
                % (sum(rowless.values()), len(rowless))
            )
            for store, count in sorted(rowless.items(), key=lambda kv: (-kv[1], kv[0])):
                state = (
                    "unknown"
                    if report.stores is None
                    else ("live" if store in report.stores else "deleted")
                )
                lines.append("  s/%s  %d object(s), store row: %s" % (short(store), count, state))
        if other:
            lines.append("OTHER: %d object(s) outside s/, not judged" % other)
    return lines


def audit(
    query: Callable[[str], list[dict]],
    list_keys: Callable[[], list[str]] | None,
    label: str,
    with_stores: bool = True,
    out: Callable[[str], object] | None = None,
    list_when: Callable[[list[Ref]], bool] | None = None,
) -> Report:
    """Read the references through QUERY (one SELECT, its rows), list the bucket through LIST_KEYS when there is one (and LIST_WHEN, given the references, agrees), and judge; every report line goes to OUT (stdout by default). AuditError when a read fails or answers an unexpected shape."""
    entries = _paged(query, ENTRIES_SQL)
    versions = _paged(query, VERSIONS_SQL)
    refs = references(entries, versions)
    stores = None
    if with_stores:
        stores = {str(_column(r, "store", "config_stores")) for r in _paged(query, STORES_SQL)}
    listed = None
    if list_keys is not None and (list_when is None or list_when(refs)):
        listed = list_keys()
    report = judge(refs, listed, stores)
    for line in render(report, label):
        if out is None:
            print(line, flush=True)
        else:
            out(line)
    return report


def _paged(query: Callable[[str], list[dict]], sql: str) -> list[dict]:
    """Every row of SQL, read PAGE_ROWS at a time so no single answer grows with the table."""
    rows: list[dict] = []
    offset = 0
    while True:
        page = query("%s LIMIT %d OFFSET %d" % (sql, PAGE_ROWS, offset))
        if not isinstance(page, list):
            raise AuditError("the D1 read answered %r, not a list of rows" % (page,))
        rows += page
        if len(page) < PAGE_ROWS:
            return rows
        offset += PAGE_ROWS


# --------------------------------------------------------------------------- the Cloudflare reads


def _errors(answer: dict) -> str:
    """Cloudflare's own error text from an answer, or a placeholder when it sent none."""
    errors = answer.get("errors")
    if isinstance(errors, list) and errors:
        return "; ".join(
            str(e.get("message", e)) if isinstance(e, dict) else str(e) for e in errors
        )
    return "no error detail in the answer"


def _d1_reader(auth: cf_auth.Auth, database_id: str) -> Callable[[str], list[dict]]:
    url = "%s/accounts/%s/d1/database/%s/query" % (
        cf_auth.CF_API_BASE,
        cf_auth.DEFAULT_ACCOUNT_ID,
        database_id,
    )

    def query(sql: str) -> list[dict]:
        if not sql.lstrip().upper().startswith("SELECT"):
            raise AuditError("refusing a statement that is not a SELECT")
        try:
            answer = cf_auth.curl_json("POST", url, auth.headers, json.dumps({"sql": sql}), "-sS")
        except cf_auth.CfAuthError as exc:
            raise AuditError(str(exc)) from None
        if answer.get("success") is not True:
            raise AuditError("D1 query failed: %s" % _errors(answer))
        try:
            return list(answer["result"][0]["results"])
        except (KeyError, IndexError, TypeError):
            raise AuditError("D1 query answered an unexpected shape") from None

    return query


def _r2_lister(auth: cf_auth.Auth, bucket: str, jurisdiction: str) -> Callable[[], list[str]]:
    """Every key of BUCKET through the REST object listing, following the cursor; a failed page raises."""

    def list_keys() -> list[str]:
        headers = list(auth.headers)
        if jurisdiction:
            headers += ["-H", "cf-r2-jurisdiction: %s" % jurisdiction]
        keys: list[str] = []
        cursor = ""
        while True:
            query = {"per_page": str(LIST_PAGE)}
            if cursor:
                query["cursor"] = cursor
            url = "%s/accounts/%s/r2/buckets/%s/objects?%s" % (
                cf_auth.CF_API_BASE,
                cf_auth.DEFAULT_ACCOUNT_ID,
                bucket,
                urllib.parse.urlencode(query),
            )
            try:
                answer = cf_auth.curl_json("GET", url, headers, flags="-sS")
            except cf_auth.CfAuthError as exc:
                raise AuditError("listing %s failed: %s" % (bucket, exc)) from None
            if answer.get("success") is not True or not isinstance(answer.get("result"), list):
                raise AuditError("listing %s failed: %s" % (bucket, _errors(answer)))
            for obj in answer["result"]:
                key = obj.get("key") if isinstance(obj, dict) else None
                if not isinstance(key, str) or not key:
                    raise AuditError("listing %s answered an object with no key" % bucket)
                keys.append(key)
            info = answer.get("result_info") or {}
            cursor = str(info.get("cursor") or "")
            if not info.get("is_truncated"):
                return keys
            if not cursor:
                raise AuditError("listing %s is truncated and carries no cursor" % bucket)

    return list_keys


def names_for(region: str, bench: bool) -> tuple[bench_preflight.BenchNames, str]:
    """The database and config bucket of REGION's bench or production account config, and the config's name."""
    if bench:
        config = bench_preflight.config_name(region)
        return bench_preflight.bench_names(region=region), config
    config = "wrangler.%s.toml" % region
    path = paths.repo_root().joinpath(*bench_preflight.BENCH_CONFIG_DIR, config)
    return bench_preflight.bench_names(path), config


# --------------------------------------------------------------------------- the entry


def _parse(argv: list[str]) -> tuple[str, bool] | str:
    region, bench, rest = None, False, list(argv)
    while rest:
        arg = rest.pop(0)
        if arg == "--bench":
            bench = True
        elif arg == "--region" and rest:
            region = rest.pop(0)
        elif arg.startswith("--region="):
            region = arg.split("=", 1)[1]
        else:
            return "unknown argument: %s" % arg
    if region not in REGIONS:
        return "--region must be one of %s (got %r)" % (", ".join(REGIONS), region)
    return region, bench


def _reexec(argv: list[str]) -> int | None:
    """This run under the mirror-config-store profile, unless a credential is already bound; None when it should run here."""
    if os.environ.get("CF_JOB_TOKEN") or os.environ.get("CF_MANAGEMENT_TOKEN"):
        return None
    if PROFILE in (os.environ.get("REDIACC_BWS_PROFILES") or "").split(","):
        return None
    env = dict(os.environ)
    ci = str(paths.repo_root() / ".ci")
    env["PYTHONPATH"] = ci + (os.pathsep + env["PYTHONPATH"] if env.get("PYTHONPATH") else "")
    argv_exec = [
        sys.executable, "-m", "rediacc_ci.core.bws_env", "exec", "--profile", PROFILE,
        "--", sys.executable, "-m", SELF, *argv,
    ]  # fmt: skip
    return subprocess.run(argv_exec, env=env, check=False).returncode


def main(argv: list[str]) -> int:
    if argv and argv[0] in ("-h", "--help"):
        sys.stdout.write(HELP)
        return EXIT_OK
    parsed = _parse(argv)
    if isinstance(parsed, str):
        log.error(parsed)
        log.error("Run with --help for usage.")
        return EXIT_USAGE
    region, bench = parsed
    try:
        names, config = names_for(region, bench)
    except (OSError, ValueError) as exc:
        log.error("cannot read the account config of %s: %s" % (region, exc))
        return EXIT_UNCHECKED
    if not names.database_id or not names.config_bucket:
        log.error(
            "%s names no DB database_id or no CONFIG_BUCKET; nothing can be compared" % config
        )
        return EXIT_UNCHECKED
    rebound = _reexec(argv)
    if rebound is not None:
        return rebound
    label = "%s %s: %s (%s) against %s" % (
        "bench" if bench else "production",
        region,
        names.database_name,
        names.database_id[:8],
        names.config_bucket,
    )
    auth = None
    try:
        auth = cf_auth.resolve_scoped(PURPOSE, cf_auth.DEFAULT_ACCOUNT_ID)
        cf_auth.await_propagation(auth)
        report = audit(
            _d1_reader(auth, names.database_id),
            _r2_lister(auth, names.config_bucket, names.config_jurisdiction),
            label,
        )
    except (AuditError, cf_auth.CfAuthError) as exc:
        log.error("UNCHECKED %s: %s" % (label, exc))
        return EXIT_UNCHECKED
    finally:
        if auth is not None and auth.created:
            cf_auth.self_destruct(auth)
    if report.rc == EXIT_OK and bench and clear_marker(region):
        log.info(
            "removed %s: every row's object exists (%s)"
            % (
                marker_path(region),
                datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
            )
        )
    return report.rc


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

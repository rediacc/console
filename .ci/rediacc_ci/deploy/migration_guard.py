"""The release-side half of the destructive-migration guard: a pending account D1 migration whose `-- requires:` box is still open is refused before `wrangler d1 migrations apply` runs.

WHY IT EXISTS. Migration 0095 (`private/account/drizzle/0095_key_slot_methods.sql`) deleted every password key slot in production while its operator prerequisite, K-M1 of `agent/plans/PLAN-rmcp-policy-record.md`, was still open. The prerequisite lived only in the migration's prose comment, which nothing reads at deploy time (operator ruling ASKED:2026-12-03T11:05Z).

THE HEADER GRAMMAR, shared with `scripts/gates/check-destructive-migrations.ts` (which checks the two parsers agree on the real tree on every run). The leading comment block of a migration (the lines before its first statement) may carry:

    -- requires: PLAN-<slug>.md#<sig8 or box id>
    -- destructive-ok: <reason, 12+ characters>

`requires:` names a plan box that must be ticked before the migration may run anywhere; the box is read through the Stop hook's plan-box tooling (`wl_planbox.resolve_plan`, `wl_planrec.open_boxes` / `done_boxes`), never a second parser. A selector is an 8-hex box signature, or a box id matched EXACTLY against the first word of the box (so `K-M1` never matches `SK-M1`).

WHAT THE DEPLOY STEP DOES (`judge`). Every migration in the config's `migrations_dir` is read; one whose `requires:` box is not ticked (open, missing from its plan, or malformed) is GUARDED. With no guarded migration nothing is asked of Cloudflare and nothing is printed, so a deploy of a tree with no open prerequisite is byte-identical to what it was. With one, the target's applied set is read (`SELECT name FROM d1_migrations` through `wrangler d1 execute --json`): a guarded migration already applied is admitted with a note, a PENDING one is refused naming its box, and an applied set that cannot be read is UNCHECKED, which refuses too (an unknown is not a pass). `bench=True` turns every refusal into a printed warning (bench data is disposable) unless `strict`. `fresh_ok=True` (the onboarding `migrate` step of a new company database) admits every guarded migration when the applied set is EMPTY: a database with nothing applied holds no data a destructive migration could take.

THE HELD DIRECTORY (worklist #55dfdeff). A guarded migration pending in `migrations_dir` deadlocks a box whose own close needs a release: PLAN-d1-scaling LD1 waits on the LE1 release, while every release refused on the pending 0218 that names LD1. So a guarded migration waits in the sibling `<migrations_dir>-held/` (`private/account/drizzle-held/`) with no journal entry, where neither wrangler nor the node migrator applies it, until its box closes. A pending guarded migration is refused with the move it needs; a held migration whose box has closed is reported READY to move back (under the next free number, with a journal entry newer than the newest, since the node migrator skips an entry older than the last one it applied). `check <migrations dir>` prints both lists and exits 1 while a guarded migration sits in the applied directory.
"""

from __future__ import annotations

import dataclasses
import importlib
import json
import pathlib
import re
import subprocess
import sys
import tomllib
import typing

from rediacc_ci import paths

# The two header keys and the shape of each value. Kept byte-equal with HEADER_RE / REQUIRES_RE in scripts/gates/check-destructive-migrations.ts.
HEADER_RE = re.compile(r"^--\s*(requires|destructive-ok):\s*(.*?)\s*$")
REQUIRES_RE = re.compile(r"^(PLAN-[A-Za-z0-9._-]+\.md)#([0-9a-f]{8}|[A-Za-z0-9][A-Za-z0-9._-]*)$")
DESTRUCTIVE_OK_MIN = 12
SIG_RE = re.compile(r"^[0-9a-f]{8}$")

# wrangler's defaults when a `[[d1_databases]]` block names neither.
DEFAULT_MIGRATIONS_DIR = "migrations"
DEFAULT_MIGRATIONS_TABLE = "d1_migrations"


@dataclasses.dataclass(frozen=True)
class Requires:
    plan: str
    selector: str


@dataclasses.dataclass(frozen=True)
class Header:
    requires: tuple[Requires, ...]
    destructive_ok: str | None
    malformed: tuple[str, ...]


def header_of(text: str) -> Header:
    """The header lines of one migration. A `requires:` or `destructive-ok:` line outside the leading comment block, or one whose value does not parse, is MALFORMED rather than ignored: a header the reader skips silently is a guard that does not run."""
    requires: list[Requires] = []
    ok: str | None = None
    bad: list[str] = []
    leading = True
    for n, raw in enumerate(text.splitlines(), 1):
        line = raw.strip()
        is_comment = line.startswith("--") and not line.startswith("-->")
        if leading and line and not is_comment:
            leading = False
        m = HEADER_RE.match(line) if is_comment else None
        if not m:
            continue
        key, value = m.group(1), m.group(2)
        if not leading:
            bad.append(
                "line %d: `-- %s:` sits below the first statement; a header line belongs in the leading comment block"
                % (n, key)
            )
            continue
        if key == "requires":
            r = REQUIRES_RE.match(value)
            if not r:
                bad.append(
                    "line %d: `-- requires: %s` is not `PLAN-<slug>.md#<sig8 or box id>`"
                    % (n, value)
                )
                continue
            requires.append(Requires(r.group(1), r.group(2)))
        else:
            if len(value) < DESTRUCTIVE_OK_MIN:
                bad.append(
                    "line %d: `-- destructive-ok:` needs a reason of %d+ characters, got %r"
                    % (n, DESTRUCTIVE_OK_MIN, value)
                )
                continue
            ok = value
    return Header(tuple(requires), ok, tuple(bad))


@dataclasses.dataclass(frozen=True)
class BoxState:
    """`state` is `open`, `done` or `missing`; `sig` and `label` are empty when missing, `why` says why."""

    state: str
    sig: str = ""
    label: str = ""
    why: str = ""


# The checkout this module lives in: the plan-box tooling is imported from here, while the plans are read under the `root` a caller passes (a fixture root in the tests).
HERE = pathlib.Path(__file__).resolve().parents[3]
paths.on_sys_path(paths.hooks_stop_dir(HERE))

try:
    wl_planbox: typing.Any = importlib.import_module("wl_planbox")
    wl_planrec: typing.Any = importlib.import_module("wl_planrec")
except ImportError as _exc:  # reported per box as unresolvable, never passed
    wl_planbox = wl_planrec = None
    IMPORT_ERROR = str(_exc)
else:
    IMPORT_ERROR = ""


def box_state(root: pathlib.Path, req: Requires) -> BoxState:
    """Where the box `req` names stands, read through the plan-box tooling."""
    if wl_planbox is None or wl_planrec is None:
        return BoxState(
            "missing", why="the plan-box tooling cannot be imported (%s)" % IMPORT_ERROR
        )
    try:
        resolved = wl_planbox.resolve_plan(str(root), req.plan)
    except wl_planbox.PlanBoxError as exc:
        return BoxState("missing", why=str(exc))
    if resolved is None:
        return BoxState("missing", why="%s is no plan under agent/plans/" % req.plan)
    _rel, text = resolved
    hits = []
    for state, boxes in (
        ("open", wl_planrec.open_boxes(text)),
        ("done", wl_planrec.done_boxes(text)),
    ):
        for _i, _line, body, sig in boxes:
            first = body.split(None, 1)[0] if body.split() else ""
            if (SIG_RE.match(req.selector) and sig == req.selector) or first == req.selector:
                hits.append(BoxState(state, sig, first))
    if not hits:
        return BoxState("missing", why="%s holds no box %s" % (req.plan, req.selector))
    if len(hits) > 1:
        return BoxState(
            "missing",
            why="%s#%s names %d boxes (%s); name one by its signature"
            % (req.plan, req.selector, len(hits), ", ".join(h.sig for h in hits)),
        )
    return hits[0]


def migration_files(directory: pathlib.Path) -> list[pathlib.Path]:
    """The `.sql` files wrangler applies from `directory`, in its order (by name)."""
    if not directory.is_dir():
        return []
    return sorted(
        (p for p in directory.iterdir() if p.suffix == ".sql" and p.is_file()), key=lambda p: p.name
    )


def scan(root: pathlib.Path, directory: pathlib.Path, *, boxes: bool = True) -> dict[str, dict]:
    """{file name: {requires: [{plan, selector, state, sig, label, why}], destructive_ok, malformed}} for every migration in `directory`. `boxes=False` reads no plan (the gate's header cross-check, which must stay a scoped, non-record-reading gate) and leaves the box fields empty."""
    out: dict[str, dict] = {}
    for path in migration_files(directory):
        head = header_of(path.read_text(encoding="utf-8", errors="replace"))
        out[path.name] = {
            "requires": [
                {
                    "plan": r.plan,
                    "selector": r.selector,
                    **dataclasses.asdict(box_state(root, r) if boxes else BoxState("")),
                }
                for r in head.requires
            ],
            "destructive_ok": head.destructive_ok,
            "malformed": list(head.malformed),
        }
    return out


@dataclasses.dataclass(frozen=True)
class Guarded:
    """One migration whose prerequisite is not ticked: `reason` names the box, or the malformed header."""

    name: str
    reason: str


def guarded(root: pathlib.Path, directory: pathlib.Path) -> list[Guarded]:
    out = []
    for name, row in scan(root, directory).items():
        reasons = list(row["malformed"])
        for r in row["requires"]:
            ref = "%s#%s" % (r["plan"], r["selector"])
            if r["state"] == "open":
                reasons.append(
                    "requires %s (box %s, sig %s), which is still OPEN"
                    % (ref, r["label"], r["sig"])
                )
            elif r["state"] != "done":
                reasons.append("requires %s, which does not resolve: %s" % (ref, r["why"]))
        if reasons:
            out.append(Guarded(name, "; ".join(reasons)))
    return out


HELD_SUFFIX = "-held"


def held_dir(directory: pathlib.Path) -> pathlib.Path:
    """The held directory beside `directory`: `drizzle` -> `drizzle-held`."""
    return directory.with_name(directory.name + HELD_SUFFIX)


def boxes_of(row: dict) -> str:
    """The open or unresolved boxes of one scan row, as `PLAN-x.md#<id> (sig ...)`."""
    return (
        ", ".join(
            "%s#%s%s"
            % (r["plan"], r["label"] or r["selector"], " (sig %s)" % r["sig"] if r["sig"] else "")
            for r in row["requires"]
            if r["state"] != "done"
        )
        or "its malformed header"
    )


def ready_to_return(root: pathlib.Path, directory: pathlib.Path) -> list[str]:
    """The held migrations (in `held_dir(directory)`) every `requires:` box of which is ticked and whose header is well formed: each may move back into `directory`."""
    held = held_dir(directory)
    return [
        name
        for name, row in scan(root, held).items()
        if not row["malformed"] and all(r["state"] == "done" for r in row["requires"])
    ]


class AppliedUnknownError(Exception):
    """The target's applied-migration set could not be read."""


def d1_block(config: pathlib.Path) -> tuple[pathlib.Path, str]:
    """(migrations dir, migrations table) of the config's first `[[d1_databases]]` block, the one `database_name`'s grep/head/sed pipeline reads. Raises AppliedUnknownError on an unreadable config."""
    try:
        doc = tomllib.loads(config.read_text(encoding="utf-8"))
    except (OSError, tomllib.TOMLDecodeError) as exc:
        raise AppliedUnknownError("cannot read %s: %s" % (config.name, exc)) from None
    blocks = doc.get("d1_databases") or [{}]
    first = blocks[0] if isinstance(blocks, list) and blocks else {}
    rel = str(first.get("migrations_dir") or DEFAULT_MIGRATIONS_DIR)
    table = str(first.get("migrations_table") or DEFAULT_MIGRATIONS_TABLE)
    return (config.parent / rel).resolve(), table


TABLE_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
APPLIED_QUERY_HEAD = "SELECT name FROM "


def applied_argv(
    wrangler_argv: typing.Sequence[str], db: str, config: str, table: str
) -> list[str]:
    """The read-only query of the applied set. The table name comes from the config and is refused unless it is a bare identifier."""
    if not TABLE_RE.match(table):
        raise AppliedUnknownError("migrations_table %r is not a bare identifier" % table)
    query = APPLIED_QUERY_HEAD + table
    return [
        *wrangler_argv,
        "d1",
        "execute",
        db,
        "--remote",
        "--config",
        config,
        "--json",
        "--command",
        query,
    ]


def parse_applied(rc: int, stdout: str, stderr: str) -> set[str]:
    """The applied names from `wrangler d1 execute --json`. A missing migrations table is a fresh database (nothing applied); anything else that is not a clean JSON answer raises AppliedUnknownError."""
    if rc != 0:
        if "no such table" in (stdout + stderr):
            return set()
        tail = (stderr or stdout).strip().splitlines()[-1:] or ["no output"]
        raise AppliedUnknownError("wrangler d1 execute exited %d: %s" % (rc, tail[0][:200]))
    try:
        doc = json.loads(stdout)
    except json.JSONDecodeError:
        raise AppliedUnknownError(
            "wrangler d1 execute printed no JSON: %r" % stdout[:200]
        ) from None
    batches = doc if isinstance(doc, list) else [doc]
    names: set[str] = set()
    for batch in batches:
        if not isinstance(batch, dict) or batch.get("success") is False or "results" not in batch:
            raise AppliedUnknownError(
                "wrangler d1 execute answered without results: %r" % stdout[:200]
            )
        for row in batch["results"] or []:
            if isinstance(row, dict) and row.get("name"):
                names.add(str(row["name"]))
    return names


def read_applied(argv: list[str], cwd: pathlib.Path) -> set[str]:
    try:
        proc = subprocess.run(argv, cwd=str(cwd), capture_output=True, text=True, check=False)
    except OSError as exc:
        raise AppliedUnknownError("cannot run %s: %s" % (argv[0], exc)) from None
    return parse_applied(proc.returncode, proc.stdout, proc.stderr)


def _applied(name: str, applied: set[str]) -> bool:
    return name in applied or name.removesuffix(".sql") in applied


@dataclasses.dataclass
class Verdict:
    refuse: bool = False
    lines: list[str] = dataclasses.field(default_factory=list)


def judge(
    root: pathlib.Path,
    directory: pathlib.Path,
    applied: typing.Callable[[], set[str]],
    *,
    target: str,
    bench: bool = False,
    strict: bool = False,
    fresh_ok: bool = False,
) -> Verdict:
    """The deploy step's verdict. `applied` is called only when a guarded migration exists. Lines starting with `x ` are refusals (or, on a non-strict bench, warnings prefixed `! `); a held migration whose box has closed adds a `  ` note naming the move back."""
    pending = guarded(root, directory)
    v = Verdict()
    for name in ready_to_return(root, directory):
        v.lines.append(
            "  migration guard: held %s/%s has its box closed; move it back into %s/ under the next free number with a journal entry newer than the newest"
            % (directory.name + HELD_SUFFIX, name, directory.name)
        )
    if not pending:
        return v
    warn_only = bench and not strict
    try:
        done = applied()
    except AppliedUnknownError as exc:
        mark = "!" if warn_only else "x"
        v.lines.append(
            "%s migration guard UNCHECKED on %s: the applied migrations could not be read (%s), so %d guarded migration(s) cannot be judged: %s"
            % (mark, target, exc, len(pending), ", ".join(g.name for g in pending))
        )
        v.refuse = not warn_only
        return v
    if fresh_ok and not done:
        v.lines.append(
            "  migration guard: %s has no migration applied (a fresh database), so %d guarded migration(s) take no data and are admitted: %s"
            % (target, len(pending), ", ".join(g.name for g in pending))
        )
        return v
    for g in pending:
        if _applied(g.name, done):
            v.lines.append(
                "  migration guard: %s is already applied on %s; admitted (%s)"
                % (g.name, target, g.reason)
            )
            continue
        if warn_only:
            v.lines.append(
                "! migration guard (bench, warning only; --strict refuses): pending %s %s"
                % (g.name, g.reason)
            )
        else:
            v.refuse = True
            v.lines.append(
                "x migration guard: pending %s %s. Move it to %s/ and drop its journal entry until the box closes, then rerun; nothing was migrated."
                % (g.name, g.reason, directory.name + HELD_SUFFIX)
            )
    return v


def check(root: pathlib.Path, directory: pathlib.Path) -> tuple[int, list[str]]:
    """The tree's own reading, with no database: rc 1 and an `x ` line per guarded migration in `directory` (the applied set), a `  held` line per migration waiting in the held directory, and a `  ready` line per held one whose box has closed."""
    lines = [
        "x %s/%s: %s; move it to %s/ and drop its journal entry until the box closes"
        % (directory.name, g.name, g.reason, directory.name + HELD_SUFFIX)
        for g in guarded(root, directory)
    ]
    ready = set(ready_to_return(root, directory))
    held = held_dir(directory)
    for name, row in scan(root, held).items():
        if name in ready:
            lines.append(
                "  ready %s/%s: its box has closed; move it back into %s/ under the next free number with a journal entry newer than the newest"
                % (held.name, name, directory.name)
            )
        else:
            lines.append("  held %s/%s until %s closes" % (held.name, name, boxes_of(row)))
    rc = 1 if any(line.startswith("x ") for line in lines) else 0
    if rc == 0:
        lines.insert(0, "migration guard: no guarded migration in %s/" % directory.name)
    return rc, lines


USAGE = "usage: PYTHONPATH=.ci python3 -m rediacc_ci.deploy.migration_guard scan [--headers-only] <migrations dir> | check <migrations dir>"


# ---------------------------------------------------------------- the export half (PLAN-d1-recovery-readiness Design 5, box DR2)

SHA256_RE = re.compile(r"^[0-9a-f]{64}$")
EXPORT_MIN_RECIPIENTS = 2


def destructive_pending(directory: pathlib.Path, applied: set[str]) -> list[str]:
    """The migrations in `directory` carrying `-- destructive-ok:` that are not in the applied set."""
    out = []
    for path in migration_files(directory):
        head = header_of(path.read_text(encoding="utf-8", errors="replace"))
        if head.destructive_ok is not None and not _applied(path.name, applied):
            out.append(path.name)
    return out


def has_destructive(directory: pathlib.Path) -> bool:
    return any(
        header_of(p.read_text(encoding="utf-8", errors="replace")).destructive_ok is not None
        for p in migration_files(directory)
    )


def export_problems(
    record: typing.Mapping[str, object], *, database: str, bookmark: str
) -> list[str]:
    """Why a recorded export does not cover a destructive migration of `database` after `bookmark`; empty means it does."""
    problems = []
    if record.get("database") != database:
        problems.append("the export is of another database (%s)" % record.get("database"))
    if record.get("bookmark") != bookmark:
        problems.append(
            "the export names bookmark %s, not this run's bookmark" % record.get("bookmark")
        )
    if record.get("uploaded") is not True:
        problems.append("the export was not uploaded")
    if not record.get("object_key"):
        problems.append("the export has no object key")
    if not SHA256_RE.match(str(record.get("sha256") or "")):
        problems.append("the export has no sha256 of its sealed file")
    fps = record.get("recipients")
    if not isinstance(fps, list) or len(set(fps)) < EXPORT_MIN_RECIPIENTS:
        problems.append("the export names fewer than %d recipients" % EXPORT_MIN_RECIPIENTS)
    return problems


def judge_export(
    directory: pathlib.Path,
    applied: typing.Callable[[], set[str]],
    *,
    target: str,
    database: str,
    bookmark: str | None,
    record: typing.Mapping[str, object] | None,
    bench: bool = False,
    strict: bool = False,
) -> Verdict:
    """A pending `-- destructive-ok:` migration is admitted only with a sealed, uploaded export of `database` taken in this run after `bookmark` (operator ruling R1). Silent, and reads nothing, when no migration in the directory is destructive. `bench` warns instead of refusing unless `strict`."""
    v = Verdict()
    if not has_destructive(directory):
        return v
    mark = "!" if bench and not strict else "x"
    try:
        pending = destructive_pending(directory, applied())
    except AppliedUnknownError as exc:
        v.lines.append(
            "%s export guard UNCHECKED on %s: the applied migrations could not be read (%s)"
            % (mark, target, exc)
        )
        v.refuse = mark == "x"
        return v
    if not pending:
        return v
    names = ", ".join(pending)
    if record is None:
        problems = ["no export of %s was taken in this run" % database]
    elif bookmark is None:
        problems = ["no bookmark was taken before the export"]
    else:
        problems = export_problems(record, database=database, bookmark=bookmark)
    if record is not None and not problems:
        v.lines.append(
            "  export guard: destructive %s admitted on %s with export %s (sha256 %s)"
            % (names, target, record["object_key"], str(record["sha256"])[:16])
        )
        return v
    v.lines.append(
        "%s export guard: destructive pending %s on %s needs a sealed, uploaded export: %s"
        % (mark, names, target, "; ".join(problems))
    )
    v.refuse = mark == "x"
    return v


def main(argv: list[str]) -> int:
    """`scan [--headers-only] <migrations dir>`: the JSON `scan` returns. The gate passes `--headers-only` for its two-parser cross-check; without it every `requires:` box is resolved (test_deploy_migration_guard asserts each one on the real tree does). `check <migrations dir>`: the `check` lines, rc 1 while a guarded migration sits in the applied directory."""
    headers_only = "--headers-only" in argv
    rest = [a for a in argv if a != "--headers-only"]
    if len(rest) != 2 or rest[0] not in ("scan", "check") or (headers_only and rest[0] != "scan"):
        print(USAGE, file=sys.stderr)
        return 2
    root = paths.repo_root()
    directory = pathlib.Path(rest[1])
    if not directory.is_absolute():
        directory = root / directory
    if not directory.is_dir():
        print("x %s is not a directory" % directory, file=sys.stderr)
        return 1
    if rest[0] == "check":
        rc, lines = check(root, directory)
        for line in lines:
            print(line)
        return rc
    print(json.dumps(scan(root, directory, boxes=not headers_only), sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

"""The ephemeral production-shaped preview of one release and region (agent/plans/PLAN-preprod-simulation.md D-preview, boxes P1 to P4).

    PYTHONPATH=.ci python3 -m rediacc_ci.deploy.release_preview stage    --region eu --sha <sha> [--record PATH]
    PYTHONPATH=.ci python3 -m rediacc_ci.deploy.release_preview create   --region eu --sha <sha> [--record PATH]
    PYTHONPATH=.ci python3 -m rediacc_ci.deploy.release_preview smoke    --region eu --sha <sha>
    PYTHONPATH=.ci python3 -m rediacc_ci.deploy.release_preview teardown --region eu --sha <sha> [--record PATH]

WHAT IT MAKES. Per release and region, three Cloudflare objects named from the release sha: the Worker `rel-<sha8>-<region>`, the D1 copy `rel-<sha8>-<region>-db` of the region's production database, and the preview signer `rel-<sha8>-<region>-signer` with its delegated key pair as secrets. The Worker's config is rendered from `workers/account/wrangler.<region>.toml`: every [vars] key and value copied (`ENVIRONMENT` becomes `preview` and `EMAIL_CAPTURE_D1` becomes `false`, the account Worker's env parse refusing capture outside bench), no route, one D1 binding to the copy, the assets of the release build, the preview signer as `LICENSE_SIGNER`. No other production binding (R2, queues, durable objects) is carried, so the preview reaches nothing but its own copy.

THE VERBS. `create` registers each object in the inventory registry (class `preview`, a two-hour TTL) and then makes it, so a crash leaves a registered row the reaper expires; it copies the database with `d1 export` and `d1 execute --file`, deploys the signer, deploys the Worker, pushes its secrets and waits for readiness. `smoke` is PLAN-account-api-health.md S1 (`account_api_smoke`) against the preview origin. `teardown` deletes the Worker, the signer and the D1 copy, reads each back as gone, and retires the registry row only on that read-back, so a failed delete leaves exactly that row. `stage` runs create, smoke and teardown with teardown in a `finally`: a create that fails halfway tears down what it made.

THE RECORD. Every create and every delete is one row, `{op, kind, name, ok, detail}`, printed as JSON and written to `--record` (the release record's preview section). The detail never carries a secret value.

THE D1 COPY HOLDS CUSTOMER ROWS. The preview has no route, never outlives the run, and the export file lives in a temporary directory removed afterwards.

THE EXPORT HOLDS THE SOURCE DATABASE. Cloudflare's import/export page (developers.cloudflare.com/d1/best-practices/import-export-data/, read 2026-12-03 and again 2026-12-20) says: "A running export will block other database requests." So every second the export job runs is a second the region's production account API cannot read or write its database. `create` times the export, writes the measured hold into the D1 row's detail (`export held <source> for <s>s`), and fails the create when the hold passed EXPORT_BUDGET_S, so a database grown past the budget reds the preview stage (and with it that region's production deploy) instead of silently lengthening the hold release after release. The same page refuses an export of a database holding a virtual table; that surfaces as a failed `d1 export` row. The first bench figure is box L1's.

WHAT THE HOLD IS, AND WHAT IT IS NOT (bench 2026-12-20, `export held account-bench for 35.1s, past the 30s budget` on a 147 MB database that had passed the same day). `wrangler d1 export` (4.173.1, src/d1/export.ts `exportRemotely`) looks the database up, starts the export job and polls it, and only after the job reports complete downloads the dump from a signed URL. The database is blocked while the job runs, so start-up, the lookups and the download are no hold at all; the figure the budget judged was the whole process, which grows with the dump's size on the machine's own link as well as with the job. `marked_export` therefore reads the two lines wrangler prints on the job's edges (`Executing on remote database`, then `You can also download your export`) and the hold is the time between them; the whole-process time is recorded beside it. A run whose output carries no such pair (a wrangler whose lines changed) is judged by the whole process, so a format change can only tighten the budget. The budget itself stays 30 s for every target: it is the longest a region's users may be blocked, which a bigger database does not change, so scaling it with the size would turn the tripwire into a ratchet.

Not options, with the evidence: a Time Travel bookmark yields no copy (`wrangler d1 export --help` lists --local, --remote, --output, --table, --no-schema, --no-data and --compatibility, no bookmark, and agent/plans/PLAN-d1-recovery-readiness.md records that a bookmark only rewinds the live database in place), and the import/export page names no read-replica export. A smaller staged dataset needs the table that holds the bulk, which no record names (the 147 MB figure is the database's `size_after`); if a run with the corrected measure still reads a hold past the budget, the next lever is that table, with `--table` naming the rest.

Exit codes: 0 done (stage: smoke green and every delete read back as gone), 1 the smoke is red or a create failed, 3 a teardown failed (named on stderr, the surviving resource stays registered), 2 a bad argument.
"""

from __future__ import annotations

import argparse
import contextlib
import dataclasses
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import tomllib
from collections.abc import Callable
from typing import TYPE_CHECKING

from rediacc_ci import paths
from rediacc_ci.core import regions as region_reader
from rediacc_ci.core import wrangler
from rediacc_ci.deploy import (
    account_api_smoke,
    clone_d1,
    deploy_signer,
    preview_signer,
    set_preview_worker_secrets,
)
from rediacc_ci.enterprise import control_db
from rediacc_ci.housekeeping import cf_inventory

if TYPE_CHECKING:
    from collections.abc import Mapping, Sequence

SELF = "rediacc_ci.deploy.release_preview"
PREFIX = "rel-"
SIGNER_SUFFIX = "-signer"
DB_SUFFIX = "-db"
HOST_FMT = "%s.rediacc.workers.dev"
OWNER = ".ci/rediacc_ci/deploy/release_preview.py"
TTL_HOURS = 2
ACCOUNT_REL = ("workers", "account")
ACCOUNT_CONFIG_FMT = "wrangler.%s.toml"
BENCH_ACCOUNT_CONFIG_FMT = "wrangler.bench-%s.toml"
# The regions that carry a bench object in regions.json, read on use and never at import (the Lazy's own promise), so a region added there reaches the bench slot lookup.
BENCH_REGIONS = region_reader.Lazy(region_reader.bench_region_ids)
GENERATED_DIR = ".generated"
SHA8_RE = re.compile(r"[0-9a-f]{8}")
REGION_RE = re.compile(r"[a-z][a-z0-9]*(-[a-z0-9]+)?")
EXIT_RED = 1
EXIT_USAGE = 2
EXIT_TEARDOWN = 3
# Keys a preview Worker's [vars] always carries, whatever production says. The account Worker's env parse (private/account/src/types/env.ts envSchema) refuses EMAIL_CAPTURE_D1 outside bench, and a bench company's config sets it: copied under ENVIRONMENT = "preview" it answered 500 "Server misconfiguration" on every route (bench 2026-12-16). SIGNERLESS_PREVIEW is not among the overrides: the preview binds its own LICENSE_SIGNER, and the parse refuses a signerless preview that binds one. A source config carrying it is copied like any other key, and config_refusals then refuses the render before anything deploys.
PREVIEW_OVERRIDES = {"ENVIRONMENT": "preview", "EMAIL_CAPTURE_D1": "false"}
READY_STREAK = 3
READY_ATTEMPTS = 60
READY_INTERVAL_S = 2.0
# The hold the D1 export may take, judged after the fact: `d1 export` runs to completion (nothing interrupts it), and a measured hold above this fails the create so the next release does not repeat it. While it runs it blocks every other request to the region's production database.
EXPORT_BUDGET_S = 30.0
# The two lines `wrangler d1 export` prints on the edges of the export job (4.173.1, src/d1/export.ts `exportRemotely`): the first just before the job is started and polled, the second as soon as it reports complete and before the dump is downloaded. The database is blocked between them.
EXPORT_START_MARK = "Executing on remote database"
EXPORT_DONE_MARK = "You can also download your export"

Runner = deploy_signer.Runner
Result = deploy_signer.Result


@dataclasses.dataclass(frozen=True)
class Export:
    """One `d1 export` run: wrangler's answer, the seconds the export job held the database, and the seconds the whole process took. `measured` is False when `held_s` is only the whole process, because wrangler's two job lines were not both read."""

    result: Result
    held_s: float
    process_s: float
    measured: bool


# (argv, cwd, clock) -> Export. `create` takes one so a test swaps the process for a fake; with none given the export runs through `run` and is timed whole.
ExportRunner = Callable[[list[str], pathlib.Path, Callable[[], float]], Export]


def whole_process_export(run: Runner) -> ExportRunner:
    """The export through `run`, timed as one piece: the hold is the whole process, the figure before the job lines were read."""

    def export(argv: list[str], cwd: pathlib.Path, clock: Callable[[], float]) -> Export:
        started = clock()
        result = run(argv, cwd, None)
        took = clock() - started
        return Export(result, took, took, False)

    return export


def marked_export(
    argv: list[str], cwd: pathlib.Path, clock: Callable[[], float] = time.monotonic
) -> Export:
    """Run `argv` (the wrangler export) with its output read line by line, so the clock is read as the job's start line and its done line arrive. The hold is the interval between them when both were read in that order, else the whole process. stderr is drained on a thread so a full pipe never stalls the child; wrangler writes its progress lines to stdout, which a pipe delivers as they are printed."""
    started = clock()
    out: list[str] = []
    err: list[str] = []
    job_start: float | None = None
    job_done: float | None = None
    with subprocess.Popen(
        argv,
        cwd=cwd,
        env=control_db.wrangler_env(),
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    ) as proc:
        stdout, stderr = proc.stdout, proc.stderr
        if stdout is None or stderr is None:
            raise PreviewError("%s: the export process opened no output pipes" % SELF)
        drain = threading.Thread(target=lambda: err.append(stderr.read()), daemon=True)
        drain.start()
        for line in stdout:
            out.append(line)
            if job_start is None:
                if EXPORT_START_MARK in line:
                    job_start = clock()
            elif job_done is None and EXPORT_DONE_MARK in line:
                job_done = clock()
        rc = proc.wait()
        drain.join()
    took = clock() - started
    result = Result(rc, "".join(out), "".join(err))
    if job_start is not None and job_done is not None:
        return Export(result, job_done - job_start, took, True)
    return Export(result, took, took, False)


class PreviewError(Exception):
    """A refusal or a failed step; the message never carries a secret value."""


class CreateFailedError(PreviewError):
    """A create that stopped halfway; `state` holds what was made, for teardown."""

    def __init__(self, message: str, state: State) -> None:
        super().__init__(message)
        self.state = state


@dataclasses.dataclass
class Resource:
    kind: str  # worker | signer | d1
    name: str
    ident: str = ""


@dataclasses.dataclass
class State:
    region: str
    sha8: str
    resources: list[Resource] = dataclasses.field(default_factory=list)
    rows: list[dict] = dataclasses.field(default_factory=list)

    def record(self, op: str, kind: str, name: str, ok: bool, detail: str = "") -> None:
        self.rows.append({"op": op, "kind": kind, "name": name, "ok": ok, "detail": detail})


# ---- names -------------------------------------------------------------------


def account_config_name(region: str) -> str:
    """The production account config file of a slot: `bench` and `bench-<r>` read `wrangler.bench-<r>.toml` (bare `bench` is the eu bench), any other slot its leading region's `wrangler.<region>.toml`."""
    parts = region.split("-")
    if parts[0] == "bench":
        home = parts[1] if len(parts) > 1 and parts[1] in BENCH_REGIONS else "eu"
        return BENCH_ACCOUNT_CONFIG_FMT % home
    return ACCOUNT_CONFIG_FMT % parts[0]


def check_inputs(region: str, sha: str) -> str:
    """The sha8 of `sha`; refuses a region or a sha that would shape a bad Worker name."""
    if not REGION_RE.fullmatch(region):
        raise PreviewError("%s: %r is not a region id" % (SELF, region))
    sha8 = sha.lower()[:8]
    if not SHA8_RE.fullmatch(sha8):
        raise PreviewError("%s: the release sha does not start with 8 hex digits" % SELF)
    return sha8


def worker_name(sha8: str, region: str) -> str:
    return "%s%s-%s" % (PREFIX, sha8, region)


def signer_name(sha8: str, region: str) -> str:
    return worker_name(sha8, region) + SIGNER_SUFFIX


def db_name(sha8: str, region: str) -> str:
    return worker_name(sha8, region) + DB_SUFFIX


def origin(sha8: str, region: str) -> str:
    return "https://" + HOST_FMT % worker_name(sha8, region)


# How much of a failed probe's body a create error carries: enough for the account Worker's EnvConfigError line or an error code.
READY_BODY_EXCERPT = 240


@dataclasses.dataclass(frozen=True)
class ReadyProbe:
    """One readiness probe's answer: ready or not, and the URL, status and body of the request that decided it (status 0 is a transport failure, the body then names it)."""

    ok: bool
    url: str = ""
    status: int = 0
    body: str = ""

    def __bool__(self) -> bool:
        return self.ok

    def describe(self) -> str:
        excerpt = " ".join(self.body.split())[:READY_BODY_EXCERPT]
        return "%s answered %d: %s" % (
            self.url or "(no url)",
            self.status,
            excerpt or "(empty body)",
        )


def ready_probe(url: str, fetch: account_api_smoke.Fetch | None = None) -> ReadyProbe:
    """One readiness probe: health and server-info both answer, and server-info names the public key (the PR preview's own test). The answer keeps the deciding request's status and body."""
    fetch = fetch or account_api_smoke.http_fetch
    health_url = url + "/account/api/v1/health"
    health, body = fetch(health_url)
    if health != 200:
        return ReadyProbe(False, health_url, health, body)
    info_url = url + "/account/api/v1/.well-known/server-info"
    info, body = fetch(info_url)
    return ReadyProbe(info == 200 and '"publicKeySpki"' in body, info_url, info, body)


# ---- the rendered configs ----------------------------------------------------


def _toml_string(value: object) -> str:
    return json.dumps(str(value))


def render_worker_config(
    production_text: str, *, name: str, signer: str, db: str, db_id: str, region: str
) -> str:
    """The preview Worker's config: every production [vars] key and value, the two preview keys, no route, one D1 binding to the copy, and a signer binding whose props name `region`."""
    try:
        doc = tomllib.loads(production_text)
    except tomllib.TOMLDecodeError as exc:
        raise PreviewError(
            "%s: the production account config does not parse: %s" % (SELF, exc)
        ) from None
    variables = {**{k: str(v) for k, v in (doc.get("vars") or {}).items()}, **PREVIEW_OVERRIDES}
    flags = ", ".join(_toml_string(f) for f in doc.get("compatibility_flags", ["nodejs_compat"]))
    lines = [
        "name = %s" % _toml_string(name),
        'main = "../src/index.ts"',
        "compatibility_date = %s" % _toml_string(doc.get("compatibility_date", "2026-01-20")),
        "compatibility_flags = [%s]" % flags,
        "workers_dev = true",
        "",
        "[vars]",
        *("%s = %s" % (k, _toml_string(v)) for k, v in variables.items()),
        "",
        "[observability]",
        "enabled = false",
        "",
        "[assets]",
        'directory = "../dist"',
        'binding = "ASSETS"',
        'not_found_handling = "404-page"',
        'run_worker_first = ["/*"]',
        "",
        "[[d1_databases]]",
        'binding = "DB"',
        "database_name = %s" % _toml_string(db),
        "database_id = %s" % _toml_string(db_id),
        'migrations_dir = "../../../private/account/drizzle"',
        "",
        "[[services]]",
        'binding = "LICENSE_SIGNER"',
        "service = %s" % _toml_string(signer),
        'entrypoint = "LicenseSigner"',
        'props = { tier = "shared", region = %s }' % _toml_string(region),
        "",
    ]
    return "\n".join(lines)


PRODUCTION_BINDINGS = (
    "r2_buckets",
    "queues",
    "durable_objects",
    "kv_namespaces",
    "analytics_engine_datasets",
)


def _truthy(value: object) -> bool:
    return str(value).strip().lower() in ("true", "1")


def _env_refusals(doc: Mapping[str, object]) -> list[str]:
    """The account Worker's own cross-field env rules a rendered [vars] can break (private/account/src/types/env.ts envSchema): each one is a Worker that deploys and then answers 500 on every route."""
    raw = doc.get("vars")
    variables: Mapping[str, object] = raw if isinstance(raw, dict) else {}
    environment = str(variables.get("ENVIRONMENT", ""))
    services = doc.get("services")
    signer_bound = isinstance(services, list) and any(
        isinstance(s, dict) and s.get("binding") == "LICENSE_SIGNER" for s in services
    )
    out: list[str] = []
    if _truthy(variables.get("EMAIL_CAPTURE_D1", "")) and environment != "bench":
        out.append(
            "EMAIL_CAPTURE_D1 is on under ENVIRONMENT %r: the account Worker admits it on bench only"
            % environment
        )
    if _truthy(variables.get("SIGNERLESS_PREVIEW", "")) and signer_bound:
        out.append(
            "SIGNERLESS_PREVIEW is on beside the LICENSE_SIGNER binding: the account Worker refuses a signerless preview that binds a signer"
        )
    return out


def config_refusals(text: str, production_text: str, *, name: str, db: str) -> list[str]:
    """Why a rendered preview config may not deploy: a production [vars] key dropped, a route, a second binding, a production resource."""
    try:
        doc = tomllib.loads(text)
        prod = tomllib.loads(production_text)
    except tomllib.TOMLDecodeError as exc:
        return ["does not parse: %s" % exc]
    out: list[str] = []
    out.extend(
        "[vars] key %s of production is missing" % key
        for key in (prod.get("vars") or {})
        if key not in (doc.get("vars") or {})
    )
    out.extend("has `%s`: a preview has no route" % k for k in ("route", "routes") if k in doc)
    if doc.get("name") != name:
        out.append("name is not %s" % name)
    bindings = [(d.get("binding"), d.get("database_name")) for d in doc.get("d1_databases", [])]
    if bindings != [("DB", db)]:
        out.append("the D1 bindings are not exactly DB on the copy")
    out.extend("binds production %s" % key for key in PRODUCTION_BINDINGS if key in doc)
    out.extend(_env_refusals(doc))
    return out


# ---- the steps ---------------------------------------------------------------


def _register(kind: str, name: str, purpose: str, inventory: pathlib.Path | None) -> None:
    claim = cf_inventory.Claim(owner=OWNER, purpose=purpose, ttl_hours=TTL_HOURS, cls="preview")
    cf_inventory.claim_for(kind, name, claim, path=inventory)


def _retire(kind: str, name: str, inventory: pathlib.Path | None) -> None:
    with contextlib.suppress(cf_inventory.InventoryError):
        cf_inventory.forget(kind, name, path=inventory)


def secrets_document(env: Mapping[str, str]) -> str:
    """The preview Worker's secret bulk document, from the same names and guards the PR preview uses."""
    for key in set_preview_worker_secrets.REQUIRED_NONEMPTY:
        if not env.get(key, ""):
            raise PreviewError("%s: %s is empty; the preview would serve without it" % (SELF, key))
    return json.dumps({key: env.get(key, "") for key, _var in set_preview_worker_secrets.KEYS})


# How many trailing lines of a failed child's stderr an error carries: wrangler prints its error last.
STDERR_TAIL = 8


def _must(res: Result, what: str) -> Result:
    if res.rc != 0:
        tail = [ln for ln in (res.stderr or "").splitlines() if ln.strip()][-STDERR_TAIL:]
        said = ("; stderr: " + " | ".join(ln.strip() for ln in tail)) if tail else ""
        raise PreviewError("%s: %s failed (rc %d)%s" % (SELF, what, res.rc, said))
    return res


def _write(path: pathlib.Path, text: str) -> pathlib.Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    return path


def _wait_ready(url: str, ready: Callable[[str], object], sleep: Callable[[float], None]) -> None:
    """Probe until READY_STREAK consecutive ready answers; a miss raises with the last failed answer, so the error names its own cause."""
    streak = 0
    last_miss: object = None
    for _ in range(READY_ATTEMPTS):
        answer = ready(url)
        if answer:
            streak += 1
        else:
            streak, last_miss = 0, answer
        if streak >= READY_STREAK:
            return
        sleep(READY_INTERVAL_S)
    said = ""
    if isinstance(last_miss, ReadyProbe):
        said = "; last failed probe: %s" % last_miss.describe()
    raise PreviewError(
        "%s: the preview Worker never held %d consecutive ready probes in %d attempts%s"
        % (SELF, READY_STREAK, READY_ATTEMPTS, said)
    )


def _took(exported: Export) -> str:
    """The note beside the hold: the whole process, when the hold is the job alone."""
    return (
        " (the job alone; the wrangler process took %.1fs)" % exported.process_s
        if exported.measured
        else ""
    )


def create(
    repo_root: pathlib.Path,
    *,
    region: str,
    sha: str,
    env: Mapping[str, str],
    run: Runner,
    keygen: Callable[[], tuple[str, str]] = preview_signer.generate_keys,
    ready: Callable[[str], object] = ready_probe,
    sleep: Callable[[float], None] = time.sleep,
    inventory: pathlib.Path | None = None,
    state: State | None = None,
    config: pathlib.Path | None = None,
    clock: Callable[[], float] = time.monotonic,
    export: ExportRunner | None = None,
) -> State:
    """Make the preview of `region` (a slot name: a region id, or `<region>-<tag>` for a company), rendered from `config` when given, else the region's production account config. A failure raises CreateFailedError carrying what was made."""
    sha8 = check_inputs(region, sha)
    state = state or State(region, sha8)
    worker, signer, db = (
        worker_name(sha8, region),
        signer_name(sha8, region),
        db_name(sha8, region),
    )
    account_dir = repo_root.joinpath(*ACCOUNT_REL)
    signer_dir = repo_root.joinpath(*deploy_signer.SIGNER_REL)
    production_path = config or account_dir / account_config_name(region)
    production_rel = production_path.name
    try:
        production_text = production_path.read_text(encoding="utf-8")
        source_db, _id, _hosts = deploy_signer.shared_binding(production_text, production_rel)
        document = secrets_document(env)
        if not env.get("CLOUDFLARE_API_TOKEN"):
            raise PreviewError("%s: CLOUDFLARE_API_TOKEN is not set" % SELF)

        # The D1 copy: registered first, created, filled from the region's database.
        _register("d1", db, "the D1 copy of release %s in %s" % (sha8, region), inventory)
        state.resources.append(Resource("d1", db))
        _must(run(cf_inventory.create_argv("d1", db), account_dir, None), "creating the D1 copy")
        db_id = deploy_signer.control_db_id(run, account_dir, db)
        state.resources[-1].ident = db_id
        tmp = tempfile.mkdtemp(prefix="release-preview-")
        try:
            dump = os.path.join(tmp, "export.sql")
            exported = (export or whole_process_export(run))(
                clone_d1.export_argv(source_db, dump), account_dir, clock
            )
            _must(exported.result, "d1 export")
            held = exported.held_s
            took = _took(exported)
            if held > EXPORT_BUDGET_S:
                raise PreviewError(
                    "%s: d1 export held %s for %.1fs%s, past the %.0fs budget"
                    % (SELF, source_db, held, took, EXPORT_BUDGET_S)
                )
            # The raw export is alphabetical and carries a transaction: imported bare, a child row lands before its parent table (bench 2026-12-15, `no such table: main.organizations`). clone_d1 wraps it: the strip, the FK pragmas and the DROP list.
            try:
                clone_d1.build_import_sql(tmp)
            except clone_d1.BashExitError as exc:
                raise PreviewError(
                    "%s: preparing the import of the D1 copy failed (rc %d)" % (SELF, exc.code)
                ) from None
            _must(
                run(
                    clone_d1.execute_file_argv(db, [], os.path.join(tmp, "import.sql")),
                    account_dir,
                    None,
                ),
                "d1 import into the copy",
            )
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
        state.record(
            "create", "d1", db, True, "copied; export held %s for %.1fs%s" % (source_db, held, took)
        )

        # The preview signer, with its own delegated key pair.
        _register(
            "script", signer, "the preview signer of release %s in %s" % (sha8, region), inventory
        )
        state.resources.append(Resource("signer", signer))
        template = (signer_dir / preview_signer.TEMPLATE).read_text(encoding="utf-8")
        signer_text = deploy_signer.render(
            template,
            {
                "WORKER": signer,
                "PREVIEW_NAME": worker,
                "REGION": preview_signer.REGION,
                "PREVIEW_HOST": HOST_FMT % worker,
                "SHARED_DB": db,
                "SHARED_DB_ID": db_id,
                "CENTRAL_SIGNER": preview_signer.CENTRAL_SIGNER,
            },
        )
        leftover = sorted(set(deploy_signer.TOKEN_RE.findall(signer_text)))
        if leftover or deploy_signer.PRIVATE_KEY in signer_text:
            raise PreviewError(
                "%s: the preview signer config is refused (%d unrendered token(s)%s)"
                % (
                    SELF,
                    len(leftover),
                    ", names %s" % deploy_signer.PRIVATE_KEY
                    if deploy_signer.PRIVATE_KEY in signer_text
                    else "",
                )
            )
        signer_config = _write(
            signer_dir / GENERATED_DIR / ("wrangler.%s.toml" % signer), signer_text
        )
        private_key, public_key = keygen()
        keys = json.dumps(
            {preview_signer.PRIVATE_KEY: private_key, preview_signer.PUBLIC_KEY: public_key}
        )
        _must(
            run(deploy_signer.deploy_argv(signer_config, dry_run=False), signer_dir, None),
            "signer deploy",
        )
        _must(
            run(deploy_signer.secret_bulk_argv(signer_config), signer_dir, keys),
            "signer secret push",
        )
        state.record("create", "signer", signer, True, "fresh delegated key; secrets pushed")

        # The Worker.
        _register(
            "script", worker, "the preview Worker of release %s in %s" % (sha8, region), inventory
        )
        state.resources.append(Resource("worker", worker))
        text = render_worker_config(
            production_text, name=worker, signer=signer, db=db, db_id=db_id, region=region
        )
        reasons = config_refusals(text, production_text, name=worker, db=db)
        if reasons:
            raise PreviewError("%s: the preview config is refused: %s" % (SELF, "; ".join(reasons)))
        config = _write(account_dir / GENERATED_DIR / ("wrangler.%s.toml" % worker), text)
        _must(
            run(deploy_signer.deploy_argv(config, dry_run=False), account_dir, None),
            "worker deploy",
        )
        _must(
            run(deploy_signer.secret_bulk_argv(config), account_dir, document), "worker secret push"
        )
        state.record("create", "worker", worker, True, "deployed; secrets pushed")
        _wait_ready(origin(sha8, region), ready, sleep)
    except (PreviewError, cf_inventory.InventoryError, deploy_signer.RefusedError, OSError) as exc:
        lines = getattr(exc, "lines", None)
        message = "; ".join(lines) if lines else str(exc)
        last = state.resources[-1] if state.resources else Resource("-", "-")
        state.record("create", last.kind, last.name, False, message[:600])
        raise CreateFailedError(message, state) from None
    return state


def smoke(
    sha8: str,
    region: str,
    *,
    attempts: int = account_api_smoke.DEFAULT_ATTEMPTS,
    fetch: account_api_smoke.Fetch = account_api_smoke.http_fetch,
    sleep: Callable[[float], None] = time.sleep,
) -> list[account_api_smoke.Outcome]:
    """The account API smoke against the preview origin."""
    return account_api_smoke.run(origin(sha8, region), attempts=attempts, fetch=fetch, sleep=sleep)


def _delete_argv(resource: Resource) -> list[str]:
    if resource.kind == "d1":
        return [*wrangler.ARGV, "d1", "delete", resource.name, "--skip-confirmation"]
    return [*wrangler.ARGV, "delete", "--name", resource.name, "--force"]


# What `wrangler deployments list` says for a Worker the account does not hold (Cloudflare error 10007); any other failure (auth, network, rate limit) says nothing about the Worker.
WORKER_ABSENT_RE = re.compile(r"does not exist|not found|\b10007\b", re.IGNORECASE)


def _gone(resource: Resource, run: Runner, cwd: pathlib.Path) -> tuple[bool, str]:
    """Read the resource back: (gone, why not). A D1 is gone when `d1 list` omits it, a Worker when `deployments list` answers that it does not exist; a failed read of any other kind is not gone, and the reason names it."""
    if resource.kind == "d1":
        res = run([*wrangler.ARGV, "d1", "list", "--json"], cwd, None)
        if res.rc != 0:
            return False, "d1 list read failed (rc %d)" % res.rc
        try:
            if all(row.get("name") != resource.name for row in json.loads(res.stdout)):
                return True, ""
        except (ValueError, AttributeError, TypeError):
            return False, "d1 list answered something unreadable"
        return False, "still listed by d1 list"
    res = run([*wrangler.ARGV, "deployments", "list", "--name", resource.name, "--json"], cwd, None)
    if res.rc == 0:
        return False, "still has deployments"
    if WORKER_ABSENT_RE.search("%s\n%s" % (res.stdout, res.stderr)):
        return True, ""
    return False, "deployments list failed (rc %d) without saying the Worker is absent" % res.rc


def teardown(
    repo_root: pathlib.Path,
    state: State,
    *,
    run: Runner,
    inventory: pathlib.Path | None = None,
) -> list[Resource]:
    """Delete everything `state` made, newest first, read each back, retire its registry row on that read-back. Returns the survivors."""
    account_dir = repo_root.joinpath(*ACCOUNT_REL)
    survivors: list[Resource] = []
    for resource in reversed(state.resources):
        done = run(_delete_argv(resource), account_dir, None)
        gone, why = (
            (False, "delete rc %d" % done.rc) if done.rc else _gone(resource, run, account_dir)
        )
        state.record(
            "delete",
            resource.kind,
            resource.name,
            gone,
            "read back as gone" if gone else "%s; not retired" % why,
        )
        if gone:
            _retire("d1" if resource.kind == "d1" else "script", resource.name, inventory)
        else:
            survivors.append(resource)
    return survivors


def stage(
    repo_root: pathlib.Path,
    *,
    region: str,
    sha: str,
    env: Mapping[str, str],
    run: Runner,
    fetch: account_api_smoke.Fetch = account_api_smoke.http_fetch,
    sleep: Callable[[float], None] = time.sleep,
    ready: Callable[[str], object] = ready_probe,
    keygen: Callable[[], tuple[str, str]] = preview_signer.generate_keys,
    inventory: pathlib.Path | None = None,
    config: pathlib.Path | None = None,
    export: ExportRunner | None = None,
) -> tuple[int, State]:
    """Create, smoke, teardown (always). The exit code and the state with every record row."""
    sha8 = check_inputs(region, sha)
    state = State(region, sha8)
    code = 0
    try:
        create(
            repo_root,
            region=region,
            sha=sha,
            env=env,
            run=run,
            keygen=keygen,
            ready=ready,
            sleep=sleep,
            inventory=inventory,
            state=state,
            config=config,
            export=export,
        )
        failed = account_api_smoke.failures(smoke(sha8, region, fetch=fetch, sleep=sleep))
        if failed:
            print("%s: the preview smoke is red: %s" % (SELF, "; ".join(failed)), file=sys.stderr)
            code = EXIT_RED
    except CreateFailedError as exc:
        print("%s: create failed: %s" % (SELF, exc), file=sys.stderr)
        code = EXIT_RED
    finally:
        survivors = teardown(repo_root, state, run=run, inventory=inventory)
    for resource in survivors:
        print("%s: teardown left %s %s" % (SELF, resource.kind, resource.name), file=sys.stderr)
    return (EXIT_TEARDOWN if survivors else code), state


# ---- the command line --------------------------------------------------------


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog=SELF, description=__doc__.splitlines()[0])
    parser.add_argument("verb", choices=("create", "smoke", "teardown", "stage"))
    parser.add_argument("--region", required=True)
    parser.add_argument("--sha", required=True)
    parser.add_argument(
        "--account-config",
        type=pathlib.Path,
        help="a company's generated account config, the source in place of the region's production toml",
    )
    parser.add_argument(
        "--tag",
        default="",
        help="a name suffix for the objects (a company's masked key), so two previews of one region never collide",
    )
    parser.add_argument("--record", type=pathlib.Path)
    return parser


def _emit(state: State, record: pathlib.Path | None) -> None:
    document = json.dumps(
        {"region": state.region, "sha8": state.sha8, "rows": state.rows}, indent=2
    )
    print(document)
    if record is not None:
        record.write_text(document + "\n", encoding="utf-8")


def _state_for(region: str, sha: str) -> State:
    """The state of a preview already made: its three objects by name, for `teardown` run on its own."""
    sha8 = check_inputs(region, sha)
    state = State(region, sha8)
    state.resources = [
        Resource("d1", db_name(sha8, region)),
        Resource("signer", signer_name(sha8, region)),
        Resource("worker", worker_name(sha8, region)),
    ]
    return state


def main(argv: Sequence[str] | None = None, *, run: Runner | None = None) -> int:
    try:
        args = _parser().parse_args(list(argv) if argv is not None else None)
    except SystemExit as exc:
        return EXIT_USAGE if exc.code else 0
    runner = run or deploy_signer.run_process
    # The job timing needs the wrangler process's own output as it is printed, so only the real runner has it; an injected runner is timed whole.
    export = marked_export if run is None else None
    root = paths.repo_root()
    slot = "%s-%s" % (args.region, args.tag) if args.tag else args.region
    try:
        if args.verb == "stage":
            code, state = stage(
                root,
                region=slot,
                sha=args.sha,
                env=os.environ,
                run=runner,
                config=args.account_config,
                export=export,
            )
            _emit(state, args.record)
            return code
        if args.verb == "create":
            state = create(
                root,
                region=slot,
                sha=args.sha,
                env=os.environ,
                run=runner,
                config=args.account_config,
                export=export,
            )
            _emit(state, args.record)
            return 0
        if args.verb == "smoke":
            sha8 = check_inputs(slot, args.sha)
            outcomes = smoke(sha8, slot)
            for line in account_api_smoke.failures(outcomes):
                print("%s: %s" % (SELF, line), file=sys.stderr)
            return 0 if all(o.ok for o in outcomes) else EXIT_RED
        state = _state_for(slot, args.sha)
        survivors = teardown(root, state, run=runner)
        _emit(state, args.record)
        for resource in survivors:
            print("%s: teardown left %s %s" % (SELF, resource.kind, resource.name), file=sys.stderr)
        return EXIT_TEARDOWN if survivors else 0
    except CreateFailedError as exc:
        print("%s: create failed: %s" % (SELF, exc), file=sys.stderr)
        _emit(exc.state, args.record)
        return EXIT_RED
    except PreviewError as exc:
        print(str(exc), file=sys.stderr)
        return EXIT_USAGE


if __name__ == "__main__":
    raise SystemExit(main())

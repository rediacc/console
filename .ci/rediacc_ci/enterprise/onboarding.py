"""`enterprise add`, resumable from the control database's `onboarding` table (agent/plans/PLAN-enterprise-isolation.md box C1, *Company lifecycle*).

THE STEPS, in order: `control-row` (the `companies` row in the company's own region), `d1` (create `account-<company>`), `configs` (the two gitignored tomls, which need the D1 id), `migrate` (the account schema through the company's own config), `buckets` (both buckets and the backup queue pair the template binds), `secrets` (box D2's provisioner, then a fresh company executor key: its private half the proxy's EXECUTOR_IDENTITY_KEY, its public half the account Worker's EXECUTOR_PUBLIC_KEY and the step's recorded detail, so every run of the step, a converging reapply included, rotates it), `deploy` (box D1's `--company` deploy of the proxy, then the account Worker, the proxy smoke, and the console executor switched on for the company's account Worker), `route` (the shared wildcard record through `dns.ensure`, then both hosts routed to the company's Workers), `bootstrap` (the org and an active ENTERPRISE subscription with limits: one POST to the company Worker under ACCOUNT_SERVER_API_KEY, a 200 rerun counting as success), `smoke` (both hosts answer), `lookup` (the www lookup entry through `ops.enterprise_lookup`, skipped and recorded for an unlisted company), `invite` (the owner invitation, sent by the company Worker through box A1) `audit` (state `active` and one audit row) and `report` (ops-health is told that the company is active, so that it misses one that never reports; a bench company is not watched and told nowhere). The Design lists `configs` after `buckets` and `secrets`; it runs straight after `d1` here because `migrate` reads the generated account config.

VALIDATION RUNS EVERY TIME, before any step: the name (`names.check`), the region of the environment, the owner address, the storage, the allowlist (`proxy_configs.allow_ips_refusal`) and, unless unlisted, the lookup domain against the free-mail list (`enterprise_lookup.refuse_free_mail`). Then every region's control database is read through the registry; an unreachable region refuses the add by name, and a name held in another region is refused.

RESUMABLE. A company already registered under the name is resumed under its own opaque id: each step recorded `done` is skipped, a `failed` step runs again, and the details recorded by earlier steps (the D1 id) reach the later ones. A rerun of a finished add runs nothing and reports nothing changed. `stop_after` ends the run after the named step with rc 1, which is how the proof's killed run is made; a `stop_after` that names no step, or a step the company already finished, is refused, since a run that skips the step does not stop there.

CONFIGS CONVERGE. The `configs` step records a digest of the two config texts it wrote. When the actions carry `CONFIGS_DIGEST` (`live_actions` does), every resume of a company whose `configs` step is done renders both texts again and compares the digest. One that differs (a template, a config rule or this module changed since, the request's `--allow-ips` differs from the first add's, or the company was added before the digest was recorded) runs `configs`, `secrets` and `deploy` again, so the deployed Workers carry what a fresh add would deploy; the rerun after that changes nothing.

BENCH. `--bench` selects `control-bench-<region>` (each deployable bench region of regions.json), the signer `signer-bench-<region>` and `ENVIRONMENT = "bench"` in the account config, so the bench mail capture applies.

NAMES STAY LOCAL. Progress lines and step errors carry the opaque id; a step error that quotes the label is masked by `console_executor.mask_label` before it is returned.

EVERY EXTERNAL CALL IS A SEAM. `run` takes the registry `Query` and one action per step; `live_actions` builds the production actions over injected runners, and a step whose owning box has not landed is a `not_built` action that refuses naming the box.
"""

from __future__ import annotations

import dataclasses
import datetime
import hashlib
import http.client
import importlib
import json
import os
import pathlib
import re
import subprocess
import sys
import tempfile
import urllib.error
import uuid
from collections import deque
from collections.abc import Callable, Mapping
from typing import Any, NamedTuple

from rediacc_ci import paths
from rediacc_ci.core import https, wrangler
from rediacc_ci.deploy import console_executor, migration_guard
from rediacc_ci.deploy import proxy_configs as pc
from rediacc_ci.enterprise import (
    billing_country,
    company_report,
    configs,
    control_db,
    dns,
    names,
    proof,
    registry,
    secrets,
)
from rediacc_ci.housekeeping import cf_inventory
from rediacc_ci.ops import cf_auth, enterprise_lookup
from rediacc_ci.well_known import PRODUCT_DOMAIN

STEPS: tuple[str, ...] = (
    "control-row",
    "d1",
    "configs",
    "migrate",
    "buckets",
    "secrets",
    "deploy",
    "route",
    "bootstrap",
    "smoke",
    "lookup",
    "invite",
    "audit",
    "report",
)
ACTOR = "enterprise add"
# The key of `run`'s actions whose action returns the digest the `configs` step would record now (`live_actions` carries it); without it a resume never checks the configs for drift.
CONFIGS_DIGEST = "configs-digest"
# What a drifted config runs again, in step order: the files, the secrets push (it carries the derived OPS_HEALTH_INGEST_TOKEN, and `provision` reuses the stored entries), then the Workers that carry them.
CONVERGE_STEPS: tuple[str, ...] = ("configs", "secrets", "deploy")
BENCH_ENVIRONMENT = "bench"
# The owner a lab company's registry rows name (.ci/config/cloud-inventory.json).
INVENTORY_OWNER = ".ci/rediacc_ci/enterprise/onboarding.py"
OWNER_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
HTTP_SERVER_ERROR = 500
# The twin of MACHINES_PER_LICENSE in packages/shared/src/subscription/constants.ts; test_enterprise_add.py compares the two.
MACHINES_PER_LICENSE = 5
CF_ACCOUNT_ID = "fa51e4a18d553c30e1633288e9733d04"  # ops.cf_auth.DEFAULT_ACCOUNT_ID
MAX_DETAIL = 500
VERSION_NEEDED = "the deploy of a production company needs --version, the release its console image is built from; run it in a checkout of that release, since the account Worker is built from the tree"
# The module that switches a target's console executor on (`--enable` puts EXECUTOR_MODE=proxy and reads it back).
EXECUTOR_SWITCH = "rediacc_ci.deploy.console_executor"
# A released version. A `-branch.<sha>` one, which `deploy_proxy` takes too, is no release a company may run.
RELEASE_RE = re.compile(r"\d+\.\d+\.\d+")


class OnboardingError(RuntimeError):
    """A refusal or a failed step; the message names the opaque id, never the label."""


class NotBuiltError(OnboardingError):
    """A step whose owning box has not landed."""


# What a step may raise and still be recorded as failed. Anything else is a defect and propagates.
STEP_ERRORS: tuple[type[Exception], ...] = (
    OnboardingError,
    registry.RegistryUnreachableError,
    control_db.ControlDbError,
    secrets.SecretsError,
    configs.ConfigError,
    enterprise_lookup.LookupRefusedError,
    console_executor.RefusedError,
    company_report.ReportError,
    OSError,
    subprocess.SubprocessError,
)


@dataclasses.dataclass(frozen=True)
class Request:
    name: str
    region: str
    owner: str
    storage_gb: int
    allow_ips: tuple[str, ...] = ()
    unlisted: bool = False
    lookup_domain: str = ""
    bench: bool = False
    # The company's scope limits. No default: `check_request` refuses a request that leaves either unset, so no seed value decides a company's machine count or per-repository size cap.
    max_machines: int | None = None
    max_storage_gb: int | None = None
    # The country of the company's billing address; its server refuses Rediacc AI without one. No default either.
    country: str | None = None
    # The company's contact and alerts recipients (`secrets.Company`); "" mails ROOT_EMAIL.
    contact_email: str = ""
    alerts_email: str = ""

    @property
    def lookup(self) -> str:
        """The lookup domain, defaulting to the owner's mail domain, lowercased without a trailing dot."""
        raw = self.lookup_domain or self.owner.rpartition("@")[2]
        return raw.strip().lower().removesuffix(".")


@dataclasses.dataclass(frozen=True)
class Plan:
    request: Request
    company_id: str
    database: str
    signer: str
    environment: str
    hosts: tuple[str, str]

    @property
    def name(self) -> str:
        return self.request.name

    @property
    def region(self) -> str:
        return self.request.region


@dataclasses.dataclass
class Context:
    plan: Plan
    query: registry.Query
    details: dict[str, str]
    now: str


Action = Callable[[Context], str]


class Outcome(NamedTuple):
    rc: int
    company_id: str
    changed: tuple[str, ...]
    error: str = ""


def utc_now() -> str:
    return datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def plan_for(req: Request, company_id: str) -> Plan:
    region = req.region
    return Plan(
        request=req,
        company_id=company_id,
        database=registry.control_database(region, req.bench),
        signer=("signer-bench-%s" if req.bench else "signer-%s") % region,
        environment=BENCH_ENVIRONMENT if req.bench else pc.COMPANY_ENVIRONMENT,
        hosts=names.hosts(req.name, PRODUCT_DOMAIN),
    )


def check_request(req: Request) -> None:
    """Raise OnboardingError naming the first rule the request breaks."""
    try:
        names.check(req.name)
    except names.CompanyNameError as exc:
        raise OnboardingError(str(exc)) from None
    regions = list(registry.databases(req.bench))
    if req.region not in regions:
        raise OnboardingError(
            "--region %s is not a region of %s (%s)"
            % (req.region, "bench" if req.bench else "production", ", ".join(regions))
        )
    if not OWNER_RE.fullmatch(req.owner or ""):
        raise OnboardingError("--owner %r is not a mail address" % (req.owner,))
    for flag, address in (
        ("--contact-email", req.contact_email),
        ("--alerts-email", req.alerts_email),
    ):
        # The secrets step's own rule, checked here so a bad address is refused before any resource exists.
        if address and not secrets.MAIL_ADDRESS.fullmatch(address):
            raise OnboardingError("%s %r is not a mail address" % (flag, address))
    if (
        isinstance(req.storage_gb, bool)
        or not isinstance(req.storage_gb, int)
        or req.storage_gb < 1
    ):
        raise OnboardingError("--storage-gb must be a positive whole number of GB")
    for flag, value in (
        ("--max-machines", req.max_machines),
        ("--max-storage-gb", req.max_storage_gb),
    ):
        if value is None:
            raise OnboardingError("%s is required: the company's scope limit has no default" % flag)
        if isinstance(value, bool) or not isinstance(value, int) or value < 1:
            raise OnboardingError("%s must be a positive whole number" % flag)
    if req.country is None:
        raise OnboardingError("--country is required: the country of the company's billing address")
    try:
        billing_country.check(req.country)
    except billing_country.CountryError as exc:
        raise OnboardingError(str(exc)) from None
    if req.allow_ips:
        reason = pc.allow_ips_refusal(",".join(req.allow_ips))
        if reason:
            raise OnboardingError("--allow-ip refused: %s" % reason)
    if not req.unlisted:
        try:
            enterprise_lookup.refuse_free_mail(enterprise_lookup.normalize_domain(req.lookup))
        except enterprise_lookup.LookupRefusedError as exc:
            raise OnboardingError(str(exc)) from None


# --- the ledger ------------------------------------------------------------------


class Ledger:
    """The `onboarding` rows of one control database."""

    def __init__(self, query: registry.Query, database: str):
        self.query = query
        self.database = database

    def steps(self, company_id: str) -> dict[str, tuple[str, str]]:
        rows = self.query(
            self.database,
            "SELECT step, status, detail FROM onboarding WHERE company_id = ?",
            [company_id],
        )
        return {str(r["step"]): (str(r["status"]), str(r.get("detail") or "")) for r in rows}

    def mark(self, company_id: str, step: str, status: str, detail: str, now: str) -> None:
        self.query(
            self.database,
            "INSERT INTO onboarding (company_id, step, status, detail, updated_at) VALUES (?, ?, ?, ?, ?) "
            "ON CONFLICT(company_id, step) DO UPDATE SET status = excluded.status, "
            "detail = excluded.detail, updated_at = excluded.updated_at",
            [company_id, step, status, detail, now],
        )


def write_control_row(ctx: Context) -> str:
    plan = ctx.plan
    # The recipients live on the row too (`control_db` adds the columns at `ensure`, which `add` runs first), so `enterprise reapply` pushes them again rather than ROOT_EMAIL.
    ctx.query(
        plan.database,
        "INSERT INTO companies (id, name, region, state, unlisted, created_at, updated_at, contact_email, alerts_email) "
        "VALUES (?, ?, ?, 'onboarding', ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING",
        [
            plan.company_id,
            plan.name,
            plan.region,
            int(plan.request.unlisted),
            ctx.now,
            ctx.now,
            plan.request.contact_email,
            plan.request.alerts_email,
        ],
    )
    # `scope.allow_ips` carries the add's `--allow-ip` list, so the control row is the one record of it: `enterprise update` changes it there and `enterprise reapply` renders the configs from it.
    # The regional signer reads `scope` (JOIN companies) before it signs anything for the company, and the company Worker signs the subscription's blob inside the bootstrap call itself. The row is therefore written here, with the subscription id the bootstrap call is told to create under (`scope_limits`); a rerun keeps the row it finds.
    ctx.query(
        plan.database,
        "INSERT INTO scope (company_id, subscription_id, renewal_host, max_plan, max_machines, max_storage_gb, max_expiry_days, allow_ips) "
        "VALUES (?, ?, ?, 'ENTERPRISE', ?, ?, ?, ?) ON CONFLICT(company_id) DO NOTHING",
        [
            plan.company_id,
            str(uuid.uuid4()),
            plan.hosts[0],
            plan.request.max_machines,
            plan.request.max_storage_gb,
            SCOPE_MAX_EXPIRY_DAYS,
            json.dumps(list(plan.request.allow_ips)),
        ],
    )
    return ""


def scope_limits(ctx: Context) -> dict:
    """The bootstrap fields the company's control scope row dictates: its subscription id, machine limit and per-repository size cap. The row is the one source; the Worker creates its subscription from these, so the first blob it signs stays inside the scope."""
    rows = ctx.query(
        ctx.plan.database,
        "SELECT subscription_id, max_machines, max_storage_gb FROM scope WHERE company_id = ?",
        [ctx.plan.company_id],
    )
    if not rows:
        raise OnboardingError(
            "company %s: the control row has no scope; the control-row step has not run"
            % ctx.plan.company_id
        )
    row = rows[0]
    # The contract names machines, not licenses: without `orderMachines` the Worker would cover five times as many.
    machines = int(row["max_machines"])
    return {
        "subscriptionId": str(row["subscription_id"]),
        "maxActivations": max(1, -(-machines // MACHINES_PER_LICENSE)),
        "orderMachines": machines,
        "maxRepositorySizeGb": int(row["max_storage_gb"]),
    }


def write_audit(ctx: Context) -> str:
    plan = ctx.plan
    ctx.query(
        plan.database,
        "UPDATE companies SET state = 'active', updated_at = ? WHERE id = ?",
        [ctx.now, plan.company_id],
    )
    detail = json.dumps(
        {
            "region": plan.region,
            "bench": plan.request.bench,
            "unlisted": plan.request.unlisted,
            "storage_gb": plan.request.storage_gb,
            "signer": plan.signer,
        },
        sort_keys=True,
    )
    ctx.query(
        plan.database,
        "INSERT INTO audit (at, company_id, actor, action, detail) VALUES (?, ?, ?, 'add', ?)",
        [ctx.now, plan.company_id, ACTOR, detail],
    )
    return ""


def report_step(teller: company_report.Teller) -> Action:
    """The `report` action. It runs after `audit`, whose change of state it tells; when it fails the company is added and unseen, so the add fails, and either the same add or the command the error names repeats it."""

    def report(ctx: Context) -> str:
        plan = ctx.plan
        if plan.request.bench:
            return "bench: not watched"
        return company_report.tell(
            ctx.query, plan.database, plan.company_id, teller=teller, now=ctx.now, actor=ACTOR
        )

    return report


def not_built(box: str, what: str) -> Action:
    """An action for a step whose owning box has not landed: it refuses naming the box."""

    def refuse(ctx: Context) -> str:
        del ctx
        raise NotBuiltError("not built yet: %s (%s)" % (box, what))

    return refuse


# --- the run ---------------------------------------------------------------------


def run(
    req: Request,
    *,
    query: registry.Query,
    actions: Mapping[str, Action],
    new_id: Callable[[], str] = secrets.new_company_id,
    now: Callable[[], str] = utc_now,
    stop_after: str = "",
    out: Callable[[str], None] = print,
) -> Outcome:
    """Validate, find or mint the company id, and run every step not yet done (with `configs` and `deploy` again when the configs drifted)."""
    if stop_after and stop_after not in STEPS:
        error = "refused: stop_after %r is not a step (%s)" % (stop_after, ", ".join(STEPS))
        return Outcome(1, "", (), error)
    try:
        check_request(req)
        row = registry.Registry(query, bench=req.bench).find(req.name)
    except (OnboardingError, registry.RegistryUnreachableError) as exc:
        return Outcome(1, "", (), "refused: %s" % exc)
    if row is not None and row.get("region") != req.region:
        return Outcome(
            1,
            "",
            (),
            "refused: the name is already registered in %s (company %s)"
            % (row.get("region"), row.get("id")),
        )
    cid = str(row["id"]) if row is not None else new_id()
    plan = plan_for(req, cid)
    ledger = Ledger(query, plan.database)

    def masked(text: str) -> str:
        return console_executor.mask_label(text, req.name, cid)

    try:
        recorded = ledger.steps(cid) if row is not None else {}
    except STEP_ERRORS as exc:
        error = "company %s: the onboarding table cannot be read: %s" % (cid, exc)
        return Outcome(1, cid, (), masked(error))
    done = {s for s, (status, _d) in recorded.items() if status == "done"}
    details = {s: d for s, (status, d) in recorded.items() if status == "done"}
    digest = actions.get(CONFIGS_DIGEST)
    drifted = False
    if digest is not None and "configs" in done:
        try:
            want = digest(Context(plan=plan, query=query, details=details, now=now()))
        except STEP_ERRORS as exc:
            error = "company %s: the configs drift check failed: %s" % (cid, exc)
            return Outcome(1, cid, (), masked(error))
        if want != details.get("configs", ""):
            done.difference_update(CONVERGE_STEPS)
            drifted = True
    if stop_after in done:
        error = (
            "refused: company %s already finished step %s, so a run told to stop after it would not stop"
            % (cid, stop_after)
        )
        return Outcome(1, cid, (), error)
    if drifted:
        out(
            "company %s: its configs differ from the ones last written; %s run again"
            % (cid, ", ".join(CONVERGE_STEPS))
        )
    changed: list[str] = []
    for step in STEPS:
        if step in done:
            continue
        stamp = now()
        ctx = Context(plan=plan, query=query, details=details, now=stamp)
        try:
            detail = "unlisted" if step == "lookup" and req.unlisted else actions[step](ctx) or ""
            ledger.mark(cid, step, "done", detail, stamp)
        except STEP_ERRORS as exc:
            error = masked("company %s: step %s failed: %s" % (cid, step, exc))
            if "control-row" in done:
                try:
                    ledger.mark(cid, step, "failed", error[:MAX_DETAIL], stamp)
                except STEP_ERRORS as mark_exc:
                    error += "; recording the failure also failed (%s)" % type(mark_exc).__name__
            return Outcome(1, cid, tuple(changed), error)
        done.add(step)
        details[step] = detail
        changed.append(step)
        out("company %s: %s done" % (cid, step))
        if step == stop_after:
            stopped = "company %s: stopped after %s as asked" % (cid, step)
            return Outcome(1, cid, tuple(changed), stopped)
    if changed:
        out("company %s: onboarded, %d step(s) run" % (cid, len(changed)))
    else:
        out("company %s: already onboarded, nothing changed" % cid)
    return Outcome(0, cid, tuple(changed))


# --- the live steps ----------------------------------------------------------------


class Proc(NamedTuple):
    returncode: int
    stdout: str
    stderr: str


def release_refusal(version: str, root: pathlib.Path | None = None) -> str:
    """Why a production company may not be deployed from this checkout as release VERSION; empty when it may. The proxy image takes its CLI and renet from the release and both Workers are built from the tree, so the tree must be that release: HEAD is the tag `v<version>`, no file or submodule differs from it, and there is no new file either: a stray migration would be applied. What a deploy writes itself is ignored by git (the company configs, dist, stage), so a second run does not refuse itself."""
    if not version:
        return VERSION_NEEDED
    if not RELEASE_RE.fullmatch(version):
        return "--version %r is not a release (X.Y.Z)" % version
    tree = root if root is not None else paths.repo_root()

    def git(*args: str) -> str | None:
        done = run_captured(["git", *args], cwd=tree)
        return done.stdout.strip() if done.returncode == 0 else None

    tag = "v" + version
    released = git("rev-parse", "--verify", "--quiet", "refs/tags/%s^{commit}" % tag)
    if not released:
        return "this checkout does not know the tag %s; fetch it first" % tag
    if git("rev-parse", "HEAD") != released:
        return "this checkout is not at %s; check that tag out, with its submodules" % tag
    changed = git("status", "--porcelain")
    if changed is None or changed:
        return "this checkout of %s has changed or new files, or submodules at another commit" % tag
    return ""


def run_captured(argv: list[str], *, cwd: pathlib.Path | str | None = None) -> Proc:
    """The production runner for wrangler steps: both streams captured, never echoed (they can name the company)."""
    if cwd is None:
        with tempfile.TemporaryDirectory(prefix="enterprise-add-") as tmp:
            proc = subprocess.run(argv, cwd=tmp, capture_output=True, text=True, check=False)
    else:
        proc = subprocess.run(argv, cwd=str(cwd), capture_output=True, text=True, check=False)
    return Proc(proc.returncode, proc.stdout, proc.stderr)


class Ran(NamedTuple):
    """A deploy module's exit code and, when it failed, its stated cause: the last lines of its stderr (`control_db.failure_tail`)."""

    rc: int
    cause: str = ""


# The deploy seam answers a bare exit code (the test fakes) or a `Ran` (`run_module`, which keeps the child's stderr tail).
DeployRun = Callable[[str, list[str]], "int | Ran"]
# The child's stderr lines `run_module` keeps for the cause; `failure_tail` quotes the last few that hold text.
STDERR_KEEP = 40


def ran(done: int | Ran) -> Ran:
    """The seam's answer as a `Ran`; a bare exit code states no cause."""
    return done if isinstance(done, Ran) else Ran(done)


def run_module(module: str, argv: list[str]) -> Ran:
    """A deploy module in a child, with this package on the path. Its stdout is inherited and its stderr is passed through line by line as it arrives (the deploy modules mask the label themselves), and the last lines are kept: a failed child's `Ran.cause` is that tail, so the refusal names why it exited (the 2026-11-16 `proof proxy` said only `deploy_account exited 1`).

    THE CHILD'S STDERR IS A PIPE, NOT A TERMINAL, and that is acceptable for every module this runs (`deploy_proxy`, `deploy_account`, the executor switch): stdin and stdout stay inherited, and wrangler beneath them decides it is interactive from those two alone (`isTtyInteractive`: `process.stdin.isTTY && process.stdout.isTTY`), so a prompt behaves as it did before the pipe. What a stderr-only terminal check loses is colour on the echoed lines, which the kept tail would otherwise carry as escape codes into the refusal. Each line is echoed as it arrives, never at the exit."""
    env = dict(os.environ)
    ci = str(paths.repo_root() / ".ci")
    env["PYTHONPATH"] = ci + (os.pathsep + env["PYTHONPATH"] if env.get("PYTHONPATH") else "")
    kept: deque[str] = deque(maxlen=STDERR_KEEP)
    with subprocess.Popen(
        [sys.executable, "-m", module, *argv],
        cwd=str(paths.repo_root()),
        env=env,
        stderr=subprocess.PIPE,
        text=True,
        errors="replace",
    ) as child:
        if child.stderr is not None:
            for line in child.stderr:
                sys.stderr.write(line)
                sys.stderr.flush()
                kept.append(line)
        rc = child.wait()
    return Ran(rc, control_db.failure_tail("", "".join(kept)) if rc else "")


PORTAL_STEP = "account-portal"
SITEKEY_ENV = "TURNSTILE_SITE_KEY"


def build_portal(tree: pathlib.Path, env: Mapping[str, str]) -> int:
    """Build the account portal into `workers/account/dist/account` with the Turnstile sitekey, as the release path does, before `deploy_account` checks the dist for it.

    The command, its env and its sitekey binding are the `account-portal` row of `rediacc_ci.release.local.STEPS`, read here so the build command has one copy. A missing sitekey is refused by name before the build runs.
    """
    if not (env.get(SITEKEY_ENV) or "").strip():
        raise OnboardingError(
            "the portal build needs %s, which is not bound (bound by --profile enterprise-mint)"
            % SITEKEY_ENV
        )
    # Imported here: `release.local` is a large module the other verbs never need.
    local = importlib.import_module("rediacc_ci.release.local")
    step = next(s for s in local.STEPS if s.id == PORTAL_STEP)
    child = dict(env)
    for bind in step.binds:
        source, _, target = bind.partition(" > ")
        # Only the sitekey is stripped (the guard above reads it stripped); any other bound value passes as it is.
        child[target] = env[source].strip() if source == SITEKEY_ENV else env[source]
    child.update(step.env)
    return subprocess.call(
        list(step.argv), cwd=str(tree / step.cwd.removeprefix("clone:")), env=child
    )


def roll_back_proxy(
    plan: Plan,
    proxy_target: console_executor.CompanyTarget,
    record: pathlib.Path,
    deploy_run: DeployRun,
) -> None:
    """Put the proxy back on the version recorded before its deferred deploy; a first deploy has none, and the run says so."""
    try:
        previous = json.loads(record.read_text(encoding="utf-8")).get("previous_version_id")
    except (OSError, ValueError, AttributeError):
        # An unreadable record is not "no earlier version": a previous one may exist and the unsmoked version stays live.
        print(
            "company %s: the proxy record cannot be read, so the unsmoked proxy version stays live and needs a manual rollback"
            % plan.company_id,
            file=sys.stderr,
            flush=True,
        )
        return
    if not previous:
        print(
            "company %s: no earlier proxy version to roll back to" % plan.company_id,
            file=sys.stderr,
            flush=True,
        )
        return
    done = ran(
        deploy_run(
            "rediacc_ci.deploy.deploy_proxy",
            [
                *console_executor.company_argv(proxy_target),
                "--rollback",
                str(previous),
                "--record",
                str(record),
            ],
        )
    )
    if done.rc != 0:
        print(
            "company %s: the proxy rollback to %s exited %d%s"
            % (plan.company_id, previous, done.rc, _ran_cause(plan, done)),
            file=sys.stderr,
            flush=True,
        )


def _ran_cause(plan: Plan, done: Ran) -> str:
    """`: <the child's stderr tail>` with the label masked to the opaque id, empty when the child stated none."""
    if not done.cause:
        return ""
    return ": " + console_executor.mask_label(done.cause, plan.name, plan.company_id)


def http_status(url: str) -> int:
    """The status of an HTTPS GET through `core.https`, 0 when nothing answered."""
    try:
        with https.urlopen(https.build_request(url, method="GET"), timeout=20) as reply:
            return int(reply.status)
    except urllib.error.HTTPError as exc:
        with exc:
            return int(exc.code)
    except OSError:
        return 0


ACCOUNT_KEY_ENV = "ACCOUNT_SERVER_API_KEY"
SUBSCRIPTIONS_PATH = "/account/api/v1/subscriptions/enterprise/"
HTTP_OK = 200
HTTP_CREATED = 201
AccountPost = Callable[[str, str, dict], tuple[int, dict]]


def account_post(url: str, api_key: str, body: dict) -> tuple[int, dict]:
    """(status, JSON body) of an authenticated POST to the company's account Worker through `core.https`; (0, {}) when nothing answered, and the real status with {} when the answer's body was cut off."""
    request = https.build_request(
        url,
        data=json.dumps(body).encode(),
        headers={"X-API-Key": api_key, "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with https.urlopen(request, timeout=60) as reply:
            status = int(reply.status)
            try:
                return status, _json_body(reply.read())
            except (OSError, http.client.HTTPException):
                # The server answered and the body was cut off: the status is real, so the call is not "no answer" (review 9bfbbb2f.1).
                return status, {}
    except urllib.error.HTTPError as exc:
        # An HTTPError owns the response socket and temp file; closing it here is what stops a ResourceWarning at collection.
        with exc:
            try:
                raw = exc.read()
            except (OSError, http.client.HTTPException):
                raw = b""
            return int(exc.code), _json_body(raw)
    except (OSError, http.client.HTTPException):
        return 0, {}


# The expiry bound of a new company's control row: past the 365-day default the Worker's first blob carries, since the signer refuses a blob that ends after `now + max_expiry_days`. It is a constant, not a per-company input, because it exists only to outlast that first licence; `enterprise update --max-expiry-days` moves it afterwards. The machine and per-repository GB limits have no seed: `enterprise add` requires `--max-machines` and `--max-storage-gb`.
SCOPE_MAX_EXPIRY_DAYS = 400

BODY_TEXT_KEY = "_text"
BODY_LIMIT = 500


def _json_body(raw: bytes) -> dict:
    """The JSON object of a reply body; a non-empty body that is not one comes back as `{BODY_TEXT_KEY: <its text>}`, so a Worker's plain-text or HTML 500 reaches the error message instead of being dropped, and an empty or whitespace-only body comes back as `{}`."""
    try:
        data = json.loads(raw or b"{}")
    except ValueError:
        data = None
    if isinstance(data, dict):
        return data
    text = raw.decode("utf-8", "replace").strip()
    return {BODY_TEXT_KEY: text} if text else {}


def _body_tail(payload: dict, secrets_in_reply: tuple[str, ...]) -> str:
    """`: <reply body>` cut to BODY_LIMIT characters, with the API key masked as written and as JSON escapes it; empty when the reply had no body. A payload whose only field is a string `BODY_TEXT_KEY` is the plain text `_json_body` wrapped; a JSON object with other fields is always printed whole."""
    if not payload:
        return ""
    plain = len(payload) == 1 and isinstance(payload.get(BODY_TEXT_KEY), str)
    text = (
        str(payload[BODY_TEXT_KEY])
        if plain
        else json.dumps(payload, sort_keys=True, ensure_ascii=False)
    )
    for secret in secrets_in_reply:
        if secret:
            # A JSON-rendered body escapes a quote, a backslash or a control character, so the escaped spelling is masked too.
            escaped = (json.dumps(secret, ensure_ascii=False)[1:-1], json.dumps(secret)[1:-1])
            for form in (secret, *escaped):
                text = text.replace(form, "<redacted>")
    return ": " + text[:BODY_LIMIT]


def region_entry(region: str, root: pathlib.Path | None = None) -> dict:
    path = (root or paths.repo_root()) / "regions.json"
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        for entry in data["regions"]:
            if str(entry["id"]) == region:
                return dict(entry)
    except (ValueError, KeyError, TypeError) as exc:
        raise OnboardingError("regions.json is malformed (%s)" % type(exc).__name__) from None
    raise OnboardingError("no region %r in regions.json" % region)


CfRows = Callable[[str], list]
"""One GET of an account-scoped Cloudflare path (`/containers/applications`), answering the `result` rows."""


def orphan_container_app(name: str, rows: CfRows) -> str | None:
    """The id of a container application named for the company's proxy Worker whose Durable Object namespace is none of that Worker's, else None. Such an application outlived a removed company (its Worker and namespace are gone), and wrangler deploy would adopt it by name and fail half-applied. Only the application of exactly this company's name is looked at."""
    wanted = names.proxy_container_app(name)
    apps = [
        a
        for a in rows("/containers/applications")
        if isinstance(a, dict) and a.get("name") == wanted
    ]
    if not apps:
        return None
    owned = {
        str(n.get("id", ""))
        for n in rows("/workers/durable_objects/namespaces")
        if isinstance(n, dict)
        and n.get("script") == names.proxy_worker(name)
        and n.get("class") == pc.DURABLE_CLASS
    }
    for app in apps:
        if str((app.get("durable_objects") or {}).get("namespace_id", "")) not in owned:
            return str(app.get("id", ""))
    return None


CF_PAGE_SIZE = 100
CF_MAX_PAGES = 1000


def _cf_page(path: str, page: int, token: str, account: str) -> dict:
    """One page of a read-only account-scoped GET, the decoded body; a refusal or a non-list `result` is an OnboardingError naming the path."""
    url = "%s/accounts/%s%s?per_page=%d&page=%d" % (
        cf_auth.CF_API_BASE,
        account,
        path,
        CF_PAGE_SIZE,
        page,
    )
    try:
        answer = cf_auth.curl_json("GET", url, ["-H", "Authorization: Bearer %s" % token])
    except cf_auth.CfAuthError:
        raise OnboardingError("the Cloudflare read of %s failed" % path) from None
    if answer.get("success") is not True or not isinstance(answer.get("result"), list):
        errors = answer.get("errors")
        text = (
            "; ".join(str(e.get("message")) for e in errors if isinstance(e, dict))
            if isinstance(errors, list)
            else ""
        )
        raise OnboardingError(
            "Cloudflare refused the read of %s (%s)" % (path, text or "no message")
        )
    return answer


def live_cf_rows(path: str) -> list:
    """The live `CfRows`, read-only, under CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID; every page of the listing (the answer's `total_pages`, else until a short page), so an application or namespace past the first page is seen."""
    token = os.environ.get("CLOUDFLARE_API_TOKEN", "")
    account = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "") or CF_ACCOUNT_ID
    if not token:
        raise OnboardingError("the container application check needs CLOUDFLARE_API_TOKEN")
    rows: list = []
    page = 1
    while True:
        answer = _cf_page(path, page, token, account)
        batch = answer["result"]
        rows.extend(batch)
        info = answer.get("result_info")
        total = info.get("total_pages") if isinstance(info, dict) else None
        pages = total if isinstance(total, int) else 0
        done = page >= pages if pages > 0 else len(batch) < CF_PAGE_SIZE
        if done:
            return rows
        if page >= CF_MAX_PAGES:
            raise OnboardingError("the Cloudflare listing of %s did not end" % path)
        page += 1


def _listed(listing: Any, name: str) -> bool:
    """Whether `name` stands as a whole token in a `wrangler ... list` output, so `backup-replicate-acme` never matches `backup-replicate-acme-dlq`."""
    return re.search(r"(?<![\w-])%s(?![\w-])" % re.escape(name), listing.stdout or "") is not None


def config_digest(proxy: str, account: str) -> str:
    """The sha256 of both company config texts, the `configs` step's recorded detail."""
    return hashlib.sha256(("%s\0%s" % (proxy, account)).encode("utf-8")).hexdigest()


def _cause(done: Any, label: str) -> str:
    """`: <wrangler's stated cause>` for an error message, with the company label masked as a whole token (`control_db.mask_names`) because wrangler echoes the resource name."""
    tail = control_db.failure_tail(done.stdout or "", done.stderr or "")
    tail = control_db.mask_names(tail, [label])
    return ": " + tail if tail else ""


def inventory_registry(root: pathlib.Path | None = None) -> pathlib.Path:
    """The cloud registry a live run writes: the main checkout's, found through ROOT's git common dir (ROOT defaults to the tree this code is in).

    A live run starts from the proof tree or a lease, and a write into that tree's tracked `.ci/config/cloud-inventory.json` leaves it dirty: on 2026-12-10 an acme reapply from the proof tree renewed three `created_at` stamps there and the proof cycle's freeze step refused the dirty tree (#334e33f9). The main checkout is where registry rows are committed. A ROOT that is not a git tree keeps its own registry; any other git failure (a safe.directory refusal, a timeout, a common dir that is not `.git`) raises, because a silent fallback would write the dirty tree this function exists to prevent.
    """
    tree = root if root is not None else cf_inventory.CODE_ROOT
    try:
        got = subprocess.run(
            ["git", "-C", str(tree), "rev-parse", "--path-format=absolute", "--git-common-dir"],
            capture_output=True,
            text=True,
            check=False,
            timeout=30,
            env={**os.environ, "LC_ALL": "C"},  # the fallback below reads git's English stderr
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise OnboardingError(
            "cannot find the main checkout's cloud registry from %s: git did not run (%s)"
            % (tree, type(exc).__name__)
        ) from None
    if got.returncode != 0:
        if "not a git repository" in (got.stderr or ""):
            return cf_inventory.inventory_path(tree)
        raise OnboardingError(
            "cannot find the main checkout's cloud registry from %s: git rev-parse exited %d: %s"
            % (tree, got.returncode, " ".join((got.stderr or "").strip().splitlines()[:1]))
        )
    common = pathlib.Path(got.stdout.strip())
    if common.name != ".git":
        raise OnboardingError(
            "cannot find the main checkout's cloud registry from %s: the git common dir %s is not a `.git`"
            % (tree, common)
        )
    return cf_inventory.inventory_path(common.parent)


def live_actions(
    *,
    runner: Callable[..., Any] | None = None,
    control_runner: control_db.Runner | None = None,
    out_root: pathlib.Path | None = None,
    root: pathlib.Path | None = None,
    deploy: DeployRun | None = None,
    portal: Callable[[pathlib.Path, Mapping[str, str]], int] | None = None,
    fetch: Callable[[str], int] | None = None,
    ensure_dns: Callable[[bool], str] | None = None,
    route_of: Callable[[str], str] | None = None,
    provision: Callable[[secrets.Company], Any] | None = None,
    lookup_put: Callable[[str, str, str], int] | None = None,
    lookup_namespace: str = enterprise_lookup.NAMESPACE_ID,
    post: AccountPost | None = None,
    env: Mapping[str, str] | None = None,
    api_key_of: Callable[[str], str] | None = None,
    cf_rows: CfRows | None = None,
    version: str = "",
) -> dict[str, Action]:
    """The production action of every step, each external call through the seam its argument names. `version` is the release whose executor artifacts the proxy image of a production company is built from; a bench company's is built from the tree."""
    run_cmd = runner or run_captured
    control = control_runner or control_db.run_wrangler
    deploy_run = deploy or run_module
    portal_build = portal or build_portal
    get = fetch or http_status
    wildcard = ensure_dns or dns.ensure
    put = lookup_put or enterprise_lookup.put
    send = post or account_post
    read_cf = cf_rows or live_cf_rows

    def account_call(ctx: Context, route: str, body: dict) -> tuple[int, dict]:
        """One authenticated call to the company's account host under the company's own key: the one the `secrets` step generated and pushed to that Worker, never the shared ACCOUNT_SERVER_API_KEY of the caller's environment, which the company Worker answers with 401. The key is read here, so a step that never runs needs none."""
        plan = ctx.plan
        key = api_key_of(plan.company_id) if api_key_of is not None else ""
        if not key:
            raise OnboardingError(
                "company %s: the %s step needs the company's own %s from OpenBao (--bao-path)"
                % (plan.company_id, route, ACCOUNT_KEY_ENV)
            )
        url = "https://%s%s%s" % (plan.hosts[0], SUBSCRIPTIONS_PATH, route)
        status, payload = send(url, key, {"companyId": plan.company_id, **body})
        if status == 0:
            raise OnboardingError(
                "company %s: the %s call got no answer" % (plan.company_id, route)
            )
        if not HTTP_OK <= status < HTTP_OK + 100:
            code = str(payload.get("code") or "")
            raise OnboardingError(
                "company %s: the %s call was refused with HTTP %d%s on POST %s%s"
                % (
                    plan.company_id,
                    route,
                    status,
                    " (%s)" % code if code else "",
                    SUBSCRIPTIONS_PATH + route,
                    _body_tail(payload, (key,)),
                )
            )
        return status, payload

    def bootstrap(ctx: Context) -> str:
        status, _payload = account_call(
            ctx,
            "bootstrap",
            {
                "ownerEmail": ctx.plan.request.owner,
                "billingCountry": ctx.plan.request.country,
                "storageGb": ctx.plan.request.storage_gb,
                **scope_limits(ctx),
            },
        )
        return "created" if status == HTTP_CREATED else "already bootstrapped"

    def invite(ctx: Context) -> str:
        account_call(ctx, "owner-mail", {"ownerEmail": ctx.plan.request.owner})
        return ""

    def base() -> pathlib.Path:
        return out_root if out_root is not None else paths.repo_root()

    def files(plan: Plan) -> tuple[pathlib.Path, pathlib.Path]:
        leaf = "enterprise.%s.toml" % plan.name
        return (
            base().joinpath(*pc.PROXY_REL) / leaf,
            base().joinpath(*pc.ACCOUNT_REL) / leaf,
        )

    def claim(plan: Plan, purpose: str) -> cf_inventory.Claim:
        """The registry claim of a company resource: a lab row for a lab company (bench, `proof-*` or `acme`), else carried by the control database, so a company name never reaches the tracked registry."""
        return cf_inventory.company_claim(plan.name, plan.request.bench, INVENTORY_OWNER, purpose)

    def d1(ctx: Context) -> str:
        name = "account-%s" % ctx.plan.name
        # Claimed here, before `ensure_database` creates it (which then registers nothing more).
        try:
            cf_inventory.claim_for(
                "d1",
                name,
                claim(ctx.plan, "Enterprise lab company account database"),
                path=inventory_registry(root),
            )
        except cf_inventory.InventoryError as exc:
            raise OnboardingError(
                "company %s: the account database cannot be registered: %s"
                % (ctx.plan.company_id, control_db.mask_names(str(exc), [ctx.plan.name]))
            ) from None
        uuid, _created = control_db.ensure_database(
            name, ctx.plan.region, runner=control, claim=control_db.PRECLAIMED_CLAIM
        )
        return uuid

    def rendered(ctx: Context) -> tuple[str, str]:
        """The proxy and account config texts the `configs` step writes, with the bench edit applied; nothing is written."""
        plan = ctx.plan
        uuid = ctx.details.get("d1", "")
        if not uuid:
            raise OnboardingError("company %s: the d1 step left no database id" % plan.company_id)
        out = configs.generate(
            plan.name,
            plan.region,
            uuid,
            company_id=plan.company_id,
            bench=plan.request.bench,
            allow_ips=plan.request.allow_ips,
        )
        if plan.environment == pc.COMPANY_ENVIRONMENT:
            return out.proxy, out.account
        text = out.account
        line = 'ENVIRONMENT = "%s"' % pc.COMPANY_ENVIRONMENT
        if text.count(line) != 1:
            raise OnboardingError(
                "company %s: the account config has no single ENVIRONMENT line" % plan.company_id
            )
        # A bench Worker captures mail only with ENVIRONMENT "bench" AND EMAIL_CAPTURE_D1 "true" (email-capture.service.ts).
        text = text.replace(
            line, 'ENVIRONMENT = "%s"\nEMAIL_CAPTURE_D1 = "true"' % plan.environment
        )
        reasons = configs.account_refusals(
            plan.name,
            plan.region,
            text,
            company_id=plan.company_id,
            bench=plan.request.bench,
        )
        if reasons:
            raise OnboardingError("company %s: %s" % (plan.company_id, "; ".join(reasons)))
        return out.proxy, text

    def configs_digest(ctx: Context) -> str:
        """The digest the `configs` step records: both texts it would write now, so a resume tells a drifted config from the deployed one."""
        return config_digest(*rendered(ctx))

    def write_configs(ctx: Context) -> str:
        texts = rendered(ctx)
        for path, text in zip(files(ctx.plan), texts, strict=True):
            path.write_text(text, encoding="utf-8")
        return config_digest(*texts)

    def guard_migrations(plan: Plan, cwd: pathlib.Path, config: str) -> None:
        """The destructive-migration guard (`migration_guard.judge`) before the apply, as deploy_account runs it: a pending migration whose `-- requires:` box is open refuses, an unreadable applied set refuses, and a fresh database (nothing applied) admits, since it holds no data to take. A bench company only warns about an open box, and an unreadable config or table name still refuses whatever the target. With no company config there is nothing to judge, and wrangler refuses the same missing file."""
        if not (cwd / config).is_file():
            return
        target = "the account database of company %s" % plan.company_id
        try:
            directory, table = migration_guard.d1_block(cwd / config)
            argv = migration_guard.applied_argv(
                wrangler.ARGV, "account-%s" % plan.name, config, table
            )
        except migration_guard.AppliedUnknownError as exc:
            raise OnboardingError(
                "company %s: the migration guard cannot read %s: %s; nothing was migrated"
                % (plan.company_id, config.replace(plan.name, "<name>"), exc)
            ) from None

        def applied() -> set[str]:
            done = run_cmd(argv, cwd=cwd)
            return migration_guard.parse_applied(
                done.returncode, done.stdout or "", done.stderr or ""
            )

        verdict = migration_guard.judge(
            tree(), directory, applied, target=target, bench=plan.request.bench, fresh_ok=True
        )
        for line in verdict.lines:
            print(control_db.mask_names(line, [plan.name]), flush=True)
        if verdict.refuse:
            refused = [line[2:] for line in verdict.lines if line.startswith("x ")]
            raise OnboardingError(
                "company %s: the migration guard refused: %s"
                % (plan.company_id, control_db.mask_names(" | ".join(refused), [plan.name]))
            )

    def tree() -> pathlib.Path:
        return root if root is not None else paths.repo_root()

    def migrate(ctx: Context) -> str:
        plan = ctx.plan
        config = "enterprise.%s.toml" % plan.name
        argv = [
            *wrangler.ARGV, "d1", "migrations", "apply", "account-%s" % plan.name,
            "--remote", "--config", config,
        ]  # fmt: skip
        cwd = base().joinpath(*pc.ACCOUNT_REL)
        guard_migrations(plan, cwd, config)
        done = run_cmd(argv, cwd=cwd)
        if done.returncode != 0:
            raise OnboardingError(
                "company %s: the account migrations exited %d%s"
                % (plan.company_id, done.returncode, _cause(done, plan.name))
            )
        return ""

    def buckets(ctx: Context) -> str:
        plan = ctx.plan
        jurisdiction = region_entry(plan.region).get("r2Jurisdiction")
        flag = ["--jurisdiction", str(jurisdiction)] if jurisdiction else []
        # Each resource is looked up in its list first, so one the company already owns (left by an earlier run) is reused; `create` is never run to find out. The create goes through `cf_inventory.create`, which registers a lab company's resource first.
        work: tuple[tuple[str, str, list[str], str, list[str]], ...] = (
            ("configs bucket", "bucket", ["r2", "bucket"], "configs-%s" % plan.name, flag),
            ("backups bucket", "bucket", ["r2", "bucket"], "backups-%s" % plan.name, flag),
            ("audit bucket", "bucket", ["r2", "bucket"], "audit-%s" % plan.name, flag),
            ("backup queue", "queue", ["queues"], "backup-replicate-%s" % plan.name, []),
            ("dead-letter queue", "queue", ["queues"], "backup-replicate-%s-dlq" % plan.name, []),
            ("forensics queue", "queue", ["queues"], "forensics-compact-%s" % plan.name, []),
        )
        # From the account worker directory, never `cwd=None`: `run_captured` turns None into an empty temporary directory, where `npx --no-install` finds no pinned wrangler ("npx canceled due to missing packages", finding e69747ea). That directory holds no default wrangler.toml, and these calls name no config.
        cwd = base().joinpath(*pc.ACCOUNT_REL)
        for what, kind, noun, name, extra in work:
            listing = run_cmd([*wrangler.ARGV, *noun, "list", *extra], cwd=cwd)
            if listing.returncode != 0:
                raise OnboardingError(
                    "company %s: listing for the %s failed (wrangler exited %d)%s"
                    % (plan.company_id, what, listing.returncode, _cause(listing, plan.name))
                )
            if _listed(listing, name):
                continue
            try:
                done = cf_inventory.create(
                    kind,
                    name,
                    claim(plan, "Enterprise lab company %s" % what),
                    run=lambda argv: run_cmd(argv, cwd=cwd),
                    extra=extra,
                    path=inventory_registry(root),
                )
            except cf_inventory.InventoryError as exc:
                raise OnboardingError(
                    "company %s: the %s cannot be registered: %s"
                    % (plan.company_id, what, control_db.mask_names(str(exc), [plan.name]))
                ) from None
            if done.returncode != 0:
                raise OnboardingError(
                    "company %s: creating the %s failed (wrangler exited %d)%s"
                    % (plan.company_id, what, done.returncode, _cause(done, plan.name))
                )
        return ""

    def provision_secrets(ctx: Context) -> str:
        plan = ctx.plan
        if provision is None:
            raise OnboardingError(
                "company %s: the secrets step needs --bao-path (the OpenBao path company secrets live under)"
                % plan.company_id
            )
        company = secrets.Company(
            id=plan.company_id,
            name=plan.name,
            region=plan.region,
            cf_account_id=CF_ACCOUNT_ID,
            r2_jurisdiction=region_entry(plan.region).get("r2Jurisdiction"),
            bench=plan.request.bench,
            contact_email=plan.request.contact_email,
            alerts_email=plan.request.alerts_email,
        )
        report = provision(company)
        executor_key = getattr(report, "executor_public_key", "")
        return "%d created, %d reused, %d pushed%s" % (
            len(report.created),
            len(report.reused),
            len(report.pushed),
            "; executor key %s" % executor_key if executor_key else "",
        )

    def claim_wildcard(plan: Plan) -> None:
        try:
            wildcard(False)
        except dns.DnsClaimError as exc:
            raise OnboardingError("company %s: %s" % (plan.company_id, exc)) from None

    def deploy_both(ctx: Context) -> str:
        plan = ctx.plan
        # The proxy deploy smoke-tests the company's proxy host, so its DNS record must exist before the deploy, not after the `route` step.
        claim_wildcard(plan)
        orphan = orphan_container_app(plan.name, read_cf)
        if orphan:
            raise OnboardingError(
                "company %s: container application %s is an orphan, left by a removed company: it belongs to no Durable Object namespace of this company's proxy Worker, and the proxy deploy would adopt it by name and fail half-applied; delete it with DELETE /accounts/<account>/containers/applications/%s, then rerun"
                % (plan.company_id, orphan, orphan)
            )
        proxy_path, account_path = files(plan)
        tree = root if root is not None else paths.repo_root()
        # A lab company's Workers and container application are registered before the deploy creates them, so the reaper can take them once expired (agent/plans/PLAN-cloud-inventory.md, INV1); every other company's are carried by the control database.
        for kind, made in (
            ("script", "account-%s" % plan.name),
            ("script", names.proxy_worker(plan.name)),
            ("container", names.proxy_container_app(plan.name)),
        ):
            try:
                cf_inventory.claim_for(
                    kind,
                    made,
                    claim(plan, "Enterprise lab company %s" % kind),
                    path=inventory_registry(root),
                )
            except cf_inventory.InventoryError as exc:
                raise OnboardingError(
                    "company %s: the %s cannot be registered: %s"
                    % (plan.company_id, kind, control_db.mask_names(str(exc), [plan.name]))
                ) from None

        def target(**config: pathlib.Path) -> console_executor.CompanyTarget:
            return console_executor.company_target(
                tree,
                name=plan.name,
                company_id=plan.company_id,
                region=plan.region,
                domain=PRODUCT_DOMAIN,
                bench=plan.request.bench,
                **config,
            )

        proxy_target = target(proxy_config=proxy_path)
        # `deploy_account` refuses a dist built without the sitekey, so the portal is built with it before the account deploy.
        rc = portal_build(tree, os.environ if env is None else env)
        if rc != 0:
            raise OnboardingError("company %s: the portal build exited %d" % (plan.company_id, rc))
        # The proxy's /v1/ready asks the account Worker's ExecutorIssuer, which a first deploy has not shipped yet, and the account deploy needs the proxy (its EXECUTOR binding): deploy the proxy, then the account, then smoke the proxy.
        # Then the console executor is switched on for the company's account Worker (its EXECUTOR_MODE secret), only once the proxy smoke has passed, as the ring release's `executor-enable` step does (release/rings_run.py): without it every console leg answers the coded 503 CONSOLE_EXECUTION_UNAVAILABLE (2026-11-16 `proof proxy`). The secret survives later deploys, and a put of the value it holds changes nothing.
        account_target = target(account_config=account_path)
        with tempfile.TemporaryDirectory(prefix="enterprise-proxy-") as scratch:
            record = pathlib.Path(scratch) / "proxy-record.json"
            proxy_extra = ["--record", str(record)]
            steps: tuple[tuple[str, Any, list[str]], ...] = (
                (
                    "rediacc_ci.deploy.deploy_proxy",
                    proxy_target,
                    ["--defer-smoke", *(["--version", version] if version else []), *proxy_extra],
                ),
                ("rediacc_ci.deploy.deploy_account", account_target, []),
                ("rediacc_ci.deploy.deploy_proxy", proxy_target, ["--smoke-only", *proxy_extra]),
                (EXECUTOR_SWITCH, account_target, ["--enable"]),
            )
            for module, company, extra in steps:
                done = ran(deploy_run(module, [*console_executor.company_argv(company), *extra]))
                if done.rc != 0:
                    # The deferred proxy deploy left the new version at 100% unsmoked, so a later failure puts the previous one back.
                    # A failed executor switch leaves the smoked proxy serving and the console closed, which is the safe side: nothing is rolled back.
                    if module.endswith("deploy_account") or "--smoke-only" in extra:
                        roll_back_proxy(plan, proxy_target, record, deploy_run)
                    raise OnboardingError(
                        "company %s: %s exited %d%s"
                        % (
                            plan.company_id,
                            module.rsplit(".", 1)[1],
                            done.rc,
                            _ran_cause(plan, done),
                        )
                    )
        return ""

    def route(ctx: Context) -> str:
        plan = ctx.plan
        claim_wildcard(plan)
        # `lab` imports this module, so the one shared route matcher is bound on first use.
        worker_of = route_of or importlib.import_module("rediacc_ci.enterprise.lab").routed_worker
        bad = []
        for host, script in zip(plan.hosts, ("account-%s", "proxy-%s"), strict=True):
            want = script % plan.name
            try:
                got = worker_of(host)
            except proof.LabError as exc:
                raise OnboardingError("company %s: %s" % (plan.company_id, exc)) from None
            if got != want:
                bad.append("%s routes to %s, not %s" % (host, got or "no Worker", want))
        if bad:
            raise OnboardingError("company %s: %s" % (plan.company_id, "; ".join(bad)))
        return ""

    def smoke(ctx: Context) -> str:
        plan = ctx.plan
        bad = []
        for role, host in zip(("account host", "proxy host"), plan.hosts, strict=True):
            status = get("https://%s/" % host)
            if not status or status >= HTTP_SERVER_ERROR:
                bad.append("the %s answered %s" % (role, status or "nothing"))
        if bad:
            raise OnboardingError("company %s: %s" % (plan.company_id, "; ".join(bad)))
        return ""

    def lookup(ctx: Context) -> str:
        plan = ctx.plan
        try:
            rc = put(plan.request.lookup, plan.hosts[0], lookup_namespace)
        except enterprise_lookup.LookupRefusedError as exc:
            raise OnboardingError("company %s: %s" % (plan.company_id, exc)) from None
        if rc != 0:
            raise OnboardingError("company %s: the lookup writer exited %d" % (plan.company_id, rc))
        return ""

    return {
        "control-row": write_control_row,
        "d1": d1,
        "configs": write_configs,
        CONFIGS_DIGEST: configs_digest,
        "migrate": migrate,
        "buckets": buckets,
        "secrets": provision_secrets,
        "deploy": deploy_both,
        "route": route,
        "bootstrap": bootstrap,
        "smoke": smoke,
        "lookup": lookup,
        "invite": invite,
        "audit": write_audit,
        "report": report_step(company_report.Teller(os.environ)),
    }


class Minters:
    """D2's `Minter` from its two production halves: the IAM minter mints the SES user, the Cloudflare minter the bucket token."""

    def __init__(self, cloudflare: secrets.CloudflareMinter, iam: secrets.IamMinter):
        self.cloudflare = cloudflare
        self.iam = iam

    def ses_user(self, user_name: str) -> tuple[str, str]:
        return self.iam.ses_user(user_name)

    def r2_bucket_token(self, token_name: str, resource: str) -> tuple[str, str]:
        return self.cloudflare.r2_bucket_token(token_name, resource)


def live_api_key(path: str) -> Callable[[str], str]:
    """The company's own ACCOUNT_SERVER_API_KEY, read from the OpenBao path the `secrets` step wrote it to; "" when absent."""

    def read(company_id: str) -> str:
        name = secrets.store_name(company_id, ACCOUNT_KEY_ENV)
        try:
            found = secrets.BaoStore.from_env(path).read([name])
        except secrets.SecretsError as exc:
            raise OnboardingError("company %s: %s" % (company_id, exc)) from None
        return found.get(name, "")

    return read


def live_provision(
    path: str, env: Mapping[str, str] | None = None
) -> Callable[[secrets.Company], Any]:
    """Box D2's provisioner over its production adapters: OpenBao, a Cloudflare management token (`CF_MANAGEMENT_TOKEN`), the AWS CLI, and the shared values of the company's region from the environment."""
    environ = dict(os.environ if env is None else env)

    def provision(company: secrets.Company) -> Any:
        entry = region_entry(company.region)
        try:
            secrets.preflight(environ, str(entry["secretSuffix"]))
        except secrets.SecretsError as exc:
            raise OnboardingError("company %s: %s" % (company.id, exc)) from None
        token = environ["CF_MANAGEMENT_TOKEN"]
        from_domain = environ["AWS_SES_FROM"].rpartition("@")[2].strip("> ")
        if not from_domain:
            raise OnboardingError("company %s: the secrets step needs AWS_SES_FROM" % company.id)

        def aws(argv: list[str]) -> tuple[int, str]:
            proc = secrets.awscli.run(argv, capture_output=True, text=True)
            return proc.returncode, proc.stdout

        minter = Minters(
            secrets.CloudflareMinter.from_headers(["-H", "Authorization: Bearer %s" % token]),
            secrets.IamMinter(aws=aws, ses_region=str(entry["sesRegion"]), from_domain=from_domain),
        )
        store = secrets.BaoStore.from_env(path)
        report = secrets.provision(
            company,
            secrets.shared_from_env(environ, str(entry["secretSuffix"])),
            store=store,
            minter=minter,
            push=secrets.wrangler_push,
        )
        # Every run of the step draws a fresh executor key, so a reapply that runs it rotates the key (Design E9).
        report.executor_public_key = secrets.rotate_executor_key(
            company, store=store, push=secrets.wrangler_push
        )
        return report

    return provision

"""The live `Lab` that `./run.sh enterprise proof <verb>` drives (agent/plans/PLAN-enterprise-isolation.md, the bench boxes V1-V11 and X1). `proof.load_lab` imports this module and calls `build(bench=...)`.

WHAT IS BOUND. The company half is real: `add` and `ensure_company` run box C1's resumable `onboarding.run` over the live steps, and a company's caller Worker, hosts and words come from its control row. `export`, `remove` and a ring placement run box C2's `lifecycle` verbs over the context `cli.lifecycle_context` builds.

WHAT IS A SEAM. Every other method belongs to a box whose code has not landed. `OWNERS` names that box per method, and `SEAMS` names the module the box will add. A call resolves the module when it is called, so a box that lands with a function of the method's name is bound without an edit here; until then the call raises `NotBuiltError("not built yet: <box> (...)")`. That is a `proof.LabError`, so the proof records it as a broken claim and exits 1 rather than claiming anything, and nothing live is touched first. The signer group (box S2) includes `account_workers` and `secret_names`: until the signers exist every account Worker holds the key by design, so reading the secret lists would only restate the known state.

The readers the proof needs that no writer box owns (the caller-side signer probe, the captured mail and the lookup, routing, tokens, the proxy and executor, cost, the fleet renet, the GitHub run, what a removed company leaves) are this module's own functions, one section per live box below `build`, each taking its live calls through the shared transports of the first section; their SEAMS name this module. A reader whose driver does not exist yet raises `not built yet: <box> (...)` from inside its section. `release` is bound by `LiveLab` rather than by name, because the ring runner's own `release(args, world)` is its CLI entry: the lab calls `rings_run.lab_release`.
"""

from __future__ import annotations

import dataclasses
import datetime
import importlib
import itertools
import json
import os
import pathlib
import re
import socket
import ssl
import subprocess
import sys
import tempfile
import time
import tomllib
import urllib.error
import urllib.parse
import uuid
from collections.abc import Callable, Mapping, Sequence
from typing import TYPE_CHECKING, Any

from rediacc_ci import paths
from rediacc_ci.core import gh_retry, https, terms_notice, wrangler
from rediacc_ci.deploy import console_executor, deploy_proxy
from rediacc_ci.enterprise import (
    cli,
    control_db,
    lifecycle,
    lifecycle_adapters,
    names,
    onboarding,
    proof,
    registry,
    secrets,
)
from rediacc_ci.housekeeping import cf_leftovers
from rediacc_ci.ops import bench_access, cf_usage_report, enterprise_lookup, login_bench, totp
from rediacc_ci.ops import observability_volume as ov
from rediacc_ci.release import local
from rediacc_ci.well_known import CF_API_BASE, PRODUCT_DOMAIN

if TYPE_CHECKING:
    import types

ADD_REGION = "eu"
PROOF_COMPANY_PREFIX = "proof-"  # every company the lab creates is labelled `proof-<what>` (proof.py `ensure_company` calls)
PROOF_STORAGE_GB = 10
# The contract limits a proof company is added with (`onboarding.Request.max_machines` and `max_storage_gb`).
PROOF_MAX_MACHINES = 50
PROOF_MAX_STORAGE_GB = 1024
PROOF_COUNTRY = "DE"
RING_REASON = "placed by enterprise proof"


class NotBuiltError(proof.LabError):
    """A lab method whose owning box has not landed."""


@dataclasses.dataclass(frozen=True)
class Seam:
    module: str | None
    what: str


SEAMS: dict[str, Seam] = {
    "S2": Seam("rediacc_ci.deploy.deploy_signer", "the regional signers and their binding"),
    "V1": Seam(__name__, "the caller-side signer probe"),
    "K2": Seam("rediacc_ci.release.rings_run", "the ring runner"),
    "V5": Seam(__name__, "the release rehearsal reset"),
    "C2": Seam("rediacc_ci.enterprise.lifecycle", "list, update, suspend, export and remove"),
    "A1": Seam(__name__, "the owner mail a bench company captured"),
    "V3": Seam(__name__, "the www lookup entry reader"),
    "V4": Seam(__name__, "the routing, certificate and Turnstile reader"),
    "V6": Seam(__name__, "the token minter and presenter"),
    "V7": Seam(__name__, "the proxy and executor reader"),
    "V8": Seam(__name__, "the deploy record, usage and limits reader"),
    "V9": Seam(__name__, "the fleet renet driver"),
    "V10": Seam(__name__, "the GitHub dispatch and run reader"),
    "V11": Seam(__name__, "the leftovers reader"),
}

_GROUPS: dict[str, tuple[str, ...]] = {
    "S2": (
        "account_workers", "signers", "bench_company_regions", "secret_names", "callers",
        "unscoped_callers", "gone_callers",
        "signer_of",
        "expected_props", "certificate_audited",
        "stop_refusal", "stop_signer", "start_signer", "cut_region", "restore_region",
    ),
    "V1": ("signer_props", "issue", "renew", "current_licence_works"),
    "C1": ("ensure_company", "caller_of", "company_hosts", "company_words", "add"),
    "A1": ("captured_mail",),
    "V3": ("lookup",),
    "C2": ("export", "remove", "discard_company"),
    "V11": ("leftovers",),
    "V4": (
        "fetch", "expected_worker", "region_hosts", "specific_hosts", "cert_log_names",
        "turnstile_domains",
    ),
    "K2": (
        "target_version", "versions", "caller_version", "caller_uploaded_at", "caller_build_commit",
        "commit_contains", "commit_time", "release",
    ),
    "V5": ("reset_release",),
    "V6": ("mint", "present"),
    "V7": (
        "container_app", "durable_object", "console_command", "egress_ips", "set_allowlist",
        "request_from",
    ),
    "V8": ("deploy_records", "usage_rows", "image_rebuild_seconds", "read_limits"),
    "V9": (
        "fleet_machine", "renet_version", "released_renet", "run_verb", "executor_upload",
        "renew_with",
    ),
    "V10": ("dispatch_release", "run_surfaces"),
}  # fmt: skip
# Method -> the box that owns it.
OWNERS: dict[str, str] = {m: box for box, methods in _GROUPS.items() for m in methods}


def _import(name: str) -> types.ModuleType | None:
    try:
        return importlib.import_module(name)
    except ModuleNotFoundError as exc:
        if exc.name != name:
            raise
        return None


def _seam_module(box: str) -> types.ModuleType:
    seam = SEAMS[box]
    if seam.module is None:
        raise NotBuiltError("not built yet: %s (%s)" % (box, seam.what))
    module = _import(seam.module)
    if module is None:
        raise NotBuiltError("not built yet: %s (%s, %s)" % (box, seam.module, seam.what))
    return module


def _delegate(method: str) -> Callable[..., Any]:
    """The seam for one protocol method: its owner's module resolved at call time, refused by name while the box has not landed."""
    box = OWNERS[method]

    def call(*args: Any, **kwargs: Any) -> Any:
        module = _seam_module(box)
        fn = getattr(module, method, None)
        if not callable(fn):
            raise NotBuiltError(
                "not built yet: %s (%s has no %s)" % (box, SEAMS[box].module, method)
            )
        return fn(*args, **kwargs)

    call.__name__ = method
    call.__doc__ = "Box %s: %s." % (box, SEAMS[box].what)
    return call


Adder = Callable[..., onboarding.Outcome]
Finder = Callable[[str], dict | None]
# A registry row -> whether its control database holds the company's `scope` row.
Scoped = Callable[[dict], bool]


class LiveLab:
    """The live world on bench (or production for `keys`)."""

    def __init__(
        self,
        *,
        bench: bool,
        adder: Adder | None = None,
        finder: Finder | None = None,
        resolver: Finder | None = None,
        lifecycle_ctx: Callable[..., Any] | None = None,
        scoped: Scoped | None = None,
        owner_of: Callable[[dict], str] | None = None,
        bootstrapped: Scoped | None = None,
    ):
        self.bench = bench
        reset_sessions()
        reset_licences()
        self._adder = adder or self._live_add
        self._finder = finder or self._live_find
        self._resolver = resolver or self._live_resolve
        self._lifecycle_ctx = lifecycle_ctx or cli.lifecycle_context
        self._scoped = scoped or self._live_scoped
        self._owner_of = owner_of or self._live_owner
        self._bootstrapped = bootstrapped or self._live_bootstrapped

    def __getattr__(self, attr: str) -> Callable[..., Any]:
        """Every protocol method this class does not define is a seam bound to its owner's module (OWNERS)."""
        if attr in OWNERS:
            return _delegate(attr)
        raise AttributeError(attr)

    # -- production bindings -------------------------------------------------------

    def _registry(self) -> registry.Registry:
        return registry.Registry(control_db.transport(), bench=self.bench)

    def _provision(self) -> Callable[..., Any] | None:
        """The secrets-step provisioner over `bao_path()` (`ENTERPRISE_PROOF_BAO_PATH`, else `enterprise`; the path `store_api_key` reads)."""
        return onboarding.live_provision(bao_path())

    def _api_key_of(self) -> Callable[[str], str] | None:
        """The company's own ACCOUNT_SERVER_API_KEY reader over the same path."""
        return onboarding.live_api_key(bao_path())

    def _live_add(self, req: onboarding.Request, stop_after: str = "") -> onboarding.Outcome:
        try:
            control_db.ensure_all(bench=req.bench)
        except control_db.ControlDbError as exc:
            return onboarding.Outcome(1, "", (), "refused: %s" % exc)
        return onboarding.run(
            req,
            query=control_db.transport(),
            actions=onboarding.live_actions(
                provision=self._provision(), api_key_of=self._api_key_of()
            ),
            stop_after=stop_after,
            out=lambda _line: None,
        )

    def _companies(self) -> list[dict]:
        try:
            return self._registry().companies()
        except registry.RegistryUnreachableError as exc:
            raise proof.LabError(str(exc)) from None

    def _live_find(self, name: str) -> dict | None:
        return next(
            (r for r in self._companies() if r["name"] == name and r.get("state") != "removed"),
            None,
        )

    def _live_resolve(self, company: str) -> dict | None:
        return next((r for r in self._companies() if r["id"] == company), None)

    def _live_scoped(self, row: dict) -> bool:
        database = registry.databases(self.bench).get(str(row.get("region")), "")
        if not database:
            raise proof.LabError(
                "company %s sits in region %r, which has no control database"
                % (row.get("id"), row.get("region"))
            )
        try:
            return bool(control_db.transport()(database, SUBSCRIPTION_SQL, [str(row["id"])]))
        except onboarding.STEP_ERRORS as exc:
            raise proof.LabError(
                "the scope row of company %s cannot be read: %s" % (row.get("id"), exc)
            ) from None

    def _live_bootstrapped(self, row: dict) -> bool:
        """True when the control database records the company's `bootstrap` step as done, so its org and owner exist whatever its state."""
        database = registry.databases(self.bench).get(str(row.get("region")), "")
        if not database:
            raise proof.LabError(
                "company %s sits in region %r, which has no control database"
                % (row.get("id"), row.get("region"))
            )
        try:
            steps = onboarding.Ledger(control_db.transport(), database).steps(str(row["id"]))
        except onboarding.STEP_ERRORS as exc:
            raise proof.LabError(
                "the onboarding steps of company %s cannot be read: %s" % (row.get("id"), exc)
            ) from None
        return steps.get("bootstrap", ("", ""))[0] == "done"

    def _row(self, company: str) -> dict:
        row = self._resolver(company)
        if row is None:
            raise proof.LabError("no company %s in the control databases" % company)
        return row

    def _lifecycle(self) -> types.ModuleType:
        return _seam_module("C2")

    def _context(
        self,
        lifecycle: types.ModuleType,
        *,
        github_actions: bool = False,
        lookup_domains: Sequence[str] = (),
    ) -> Any:
        # None lets the context inherit os.environ, as the CLI path does; the CI simulation sets only its variable.
        env = {"GITHUB_ACTIONS": "true"} if github_actions else None
        # The OpenBao path the proof lab's other steps read, so export, remove and update open the store `--bao-path` would.
        project = bao_path()
        return self._lifecycle_ctx(
            lifecycle,
            bench=self.bench,
            env=env,
            bao_path=project,
            lookup_domains=tuple(lookup_domains),
        )

    # -- companies (C1, C2) ------------------------------------------------------------

    def add(
        self, label: str, *, owner: str, unlisted: bool, lookup_domain: str, kill_after: str = ""
    ) -> proof.AddResult:
        req = onboarding.Request(
            name=label,
            region=ADD_REGION,
            owner=owner,
            storage_gb=PROOF_STORAGE_GB,
            max_machines=PROOF_MAX_MACHINES,
            max_storage_gb=PROOF_MAX_STORAGE_GB,
            country=PROOF_COUNTRY,
            unlisted=unlisted,
            lookup_domain=lookup_domain,
            bench=self.bench,
        )
        out = self._adder(req, stop_after=kill_after)
        return proof.AddResult(
            rc=out.rc, company=out.company_id, changed=tuple(out.changed), error=out.error
        )

    def _lost_buckets(self, row: dict) -> tuple[str, ...]:
        """The buckets of a lab proof company that answer 404, which its recreating export may accept as recorded gaps (an earlier partial remove deleted them, and the company is the lab's own throwaway). Any company not named `proof-*` gets none, so the safety default holds for it."""
        name = str(row.get("name", ""))
        if not name.startswith(PROOF_COMPANY_PREFIX):
            return ()
        lifecycle = self._lifecycle()
        try:
            return tuple(lifecycle.missing_buckets(self._context(lifecycle), name))
        except lifecycle.LifecycleError as exc:
            raise proof.LabError("company %s: %s" % (name, str(exc))) from None

    def _discard(self, row: dict, why: str) -> None:
        """Take out the proof company of `row` so the next add starts it afresh: export it (remove needs a verified export), then remove it with its data. `why` names the reason in every error. Only a `proof-*` company is taken out (its data is deleted, so a company the lab did not create is refused, as it never gets the accept flag either). A step that fails is a LabError naming the company, never a silent test of the broken one."""
        cid = str(row["id"])
        if not str(row.get("name", "")).startswith(PROOF_COMPANY_PREFIX):
            raise proof.LabError(
                "company %s %s and is not a proof company (%s*), so the lab never removes its data; "
                "take it out by hand" % (cid, why, PROOF_COMPANY_PREFIX)
            )
        if self.export(cid, accept_missing=self._lost_buckets(row)) != 0:
            raise proof.LabError(
                "company %s %s and its export failed, so it is not recreated; "
                "take it out by hand (./run.sh enterprise export %s --bench, then ./run.sh enterprise remove %s --bench --delete-data --confirm %s)"
                % (cid, why, row.get("name"), row.get("name"), row.get("name"))
            )
        if self.remove(cid, delete_data=True, github_actions=False) != 0:
            raise proof.LabError(
                "company %s %s and its remove failed, so it is not recreated" % (cid, why)
            )

    def discard_company(self, label: str) -> None:
        """Take out the live proof company `label`, if there is one (`_discard`), so the proof that follows starts from no company: a killed add then stops where it is told, and remove meets a company with no export."""
        row = self._finder(label)
        if row is not None:
            self._discard(row, "is left by an earlier proof run")

    def _live_owner(self, row: dict) -> str:
        """The mail address of the owner the company Worker holds, read from the company's own database."""
        database = "account-%s" % row["name"]
        try:
            rows = d1_query(database, OWNER_SQL, [str(row["id"])])
        except proof.LabError as exc:
            raise proof.LabError(
                "the owner of company %s cannot be read: %s" % (row.get("id"), exc)
            ) from None
        return _one(rows, "email", "the owner of company %s" % row.get("id"))

    def ensure_company(self, label: str, region: str, *, ring: str | None = None) -> str:
        """The id of the live proof company `label`. It is recreated (`_discard`, then added) when its control database holds no `scope` row, or when it is active, or has finished `bootstrap`, with an owner other than `proof.proof_owner(label)`, whose mail the bench Worker cannot capture. The add always runs: it adds a missing company, resumes an unfinished one, and on a finished one runs `configs` and `deploy` again only when its configs drifted (`onboarding.run`), so the Workers carry what a fresh add would deploy."""
        lifecycle = self._lifecycle() if ring is not None else None
        owner = proof.proof_owner(label)
        row = self._finder(label)
        if row is not None and not self._scoped(row):
            self._discard(row, "has no control scope row")
        elif row is not None and (row.get("state") == "active" or self._bootstrapped(row)):
            held = self._owner_of(row)
            if held != owner:
                self._discard(row, "has the owner %s, not %s" % (held, owner))
        domain = "%s.example" % label
        req = onboarding.Request(
            name=label,
            region=region,
            owner=owner,
            storage_gb=PROOF_STORAGE_GB,
            max_machines=PROOF_MAX_MACHINES,
            max_storage_gb=PROOF_MAX_STORAGE_GB,
            country=PROOF_COUNTRY,
            unlisted=True,
            lookup_domain=domain,
            bench=self.bench,
        )
        out = self._adder(req)
        if out.rc != 0:
            raise proof.LabError(out.error or "enterprise add exited %d" % out.rc)
        cid = out.company_id
        if lifecycle is not None:
            try:
                lifecycle.update(
                    self._context(lifecycle), label, ring=ring, ring_reason=RING_REASON
                )
            except lifecycle.LifecycleError as exc:
                raise proof.LabError(str(exc)) from None
        return cid

    def caller_version(self, caller: str) -> str:
        """The version a company Worker last rolled out (the upgrade proof's source, `versions`), or "" when its company has no deployed rollout row or `caller` is no company's Worker."""
        name = caller.removeprefix("account-")
        row = self._live_find(name)
        if row is None:
            return ""
        return str(self.versions([str(row["id"])]).get(str(row["id"]), ""))

    def caller_uploaded_at(self, caller: str) -> str:
        """When the newest deployment of the caller's company Worker was created (an upload or a rollback), or "" when it is no company's Worker."""
        name = caller.removeprefix("account-")
        if self._live_find(name) is None:
            return ""
        return worker_uploaded_at(caller)

    def caller_build_commit(self, caller: str) -> str:
        """The commit the company Worker was built from (the `build:<sha>` message its newest deployment was uploaded with), or "" when it is no company's Worker or its deployment records none."""
        name = caller.removeprefix("account-")
        if self._live_find(name) is None:
            return ""
        return worker_build_commit(caller)

    def commit_contains(self, repo: str, ancestor: str, commit: str) -> bool:
        return commit_is_ancestor(repo, ancestor, commit)

    def commit_time(self, repo: str, commit: str) -> str:
        return commit_time(repo, commit)

    def caller_of(self, company: str) -> str:
        return "account-%s" % self._row(company)["name"]

    def company_hosts(self, company: str) -> tuple[str, str]:
        return names.hosts(str(self._row(company)["name"]), PRODUCT_DOMAIN)

    def company_words(self, company: str) -> list[str]:
        name = str(self._row(company)["name"])
        return [name, *names.hosts(name, PRODUCT_DOMAIN)]

    # -- releases (K2) ---------------------------------------------------------------

    def release(
        self,
        *,
        skip_pauses: bool = False,
        order: str = "",
        plant_failure: str = "",
        resume: str = "",
    ) -> proof.ReleaseResult:
        module = _seam_module("K2")
        fn = getattr(module, "lab_release", None)
        if not callable(fn):
            raise NotBuiltError("not built yet: K2 (%s has no lab_release)" % SEAMS["K2"].module)
        result: proof.ReleaseResult = fn(
            skip_pauses=skip_pauses, order=order, plant_failure=plant_failure, resume=resume
        )
        return result

    def export(self, company: str, *, accept_missing: Sequence[str] = ()) -> int:
        lifecycle = self._lifecycle()
        name = str(self._row(company)["name"])
        if bao_path_unset():
            print(DESTRUCTIVE_BAO_REFUSAL % "export", file=sys.stderr)
            return 1
        extra = {"accept_missing_buckets": tuple(accept_missing)} if accept_missing else {}
        try:
            lifecycle.export(self._context(lifecycle), name, **extra)
        except lifecycle.LifecycleError as exc:
            # The lifecycle names the company by the label it was handed; the proof's output carries the id only.
            text = console_executor.mask_label(str(exc), name, company)
            print("enterprise export: %s" % text, file=sys.stderr)
            return 1
        return 0

    def remove(self, company: str, *, delete_data: bool, github_actions: bool) -> int:
        """Remove `company` through the lifecycle. A `proof-*` company's lookup domain is named (`proof.proof_lookup_domain`, the domain every lab add writes), as `--lookup-domain` names it on the CLI: the control row does not hold it, and a listed company's remove refuses to drop an entry it cannot name. Any other company gets none."""
        lifecycle = self._lifecycle()
        name = str(self._row(company)["name"])
        if delete_data and bao_path_unset():
            print(DESTRUCTIVE_BAO_REFUSAL % "remove --delete-data", file=sys.stderr)
            return 1
        domains = (
            (proof.proof_lookup_domain(name),) if name.startswith(PROOF_COMPANY_PREFIX) else ()
        )
        ctx = self._context(lifecycle, github_actions=github_actions, lookup_domains=domains)
        try:
            lifecycle.remove(ctx, name, delete_data=delete_data, confirm=name)
        except lifecycle.LifecycleError as exc:
            text = console_executor.mask_label(str(exc), name, company)
            print("enterprise remove: %s" % text, file=sys.stderr)
            return 1
        return 0


def build(*, bench: bool, **seams: Any) -> LiveLab:
    """The live lab `proof.load_lab` asks for. `seams` replaces the add, finder, resolver or lifecycle context (tests)."""
    return LiveLab(bench=bench, **seams)


# ---- the live readers the V boxes drive, bound through SEAMS by name ----------------


# ==== the transports every reader shares
#
# The transports the live lab readers share (agent/plans/PLAN-enterprise-isolation.md, the bench boxes V3-V11, read through `rediacc_ci.enterprise.lab`).
#
# Each reader below takes its live calls through keyword-only seams whose defaults are the transports in this section, the way `rediacc_ci.deploy.deploy_signer`'s lab group does: a test swaps the seam for a fake and no test reaches the network.
#
# EVERY FAILURE IS A `proof.LabError`. A Cloudflare read, a D1 query, a child process or a fetch that fails raises `LabError` naming what was asked, never a traceback, so `enterprise proof` records a broken claim and still restores what it changed. No value read from a secret is ever put into an error.
#
# THE FAKE-COMPANY VERBS RUN ON BENCH ONLY (`proof.PRODUCTION_VERBS`), so a reader that is handed only a company id reads the bench registry (`BENCH`).


BENCH = True
PROFILE = "enterprise"
CHILD_TIMEOUT_S = 1800
R2_JURISDICTION_HEADER = "cf-r2-jurisdiction"


@dataclasses.dataclass(frozen=True)
class Proc:
    rc: int
    stdout: str = ""
    stderr: str = ""


def _cause(done: Proc, *names: str) -> str:
    """`: <the child's stated cause>` for an error message (wrangler's `--json` stdout error, then the last stderr lines, `control_db.failure_tail`), empty when the child stated none; each of `names` (the Worker, key, domain, machine, repo, image tag or credential the call was given) is masked as a whole token (`control_db.mask_names`), because a child echoes what it was asked about and a Worker or host name can carry a company name. Every `LabError` raised on a child's exit code quotes it, so a failed run names its cause rather than only its rc (the 2026-11-15 `proof cost --bench` said only `docker build ... exited 1`)."""
    # Longest first: a name that contains another (a `repo@machine` ref, a host with the company label) is masked whole before the shorter one rewrites part of it.
    ordered = sorted(names, key=len, reverse=True)
    tail = control_db.mask_names(control_db.failure_tail(done.stdout, done.stderr), ordered)
    return ": " + tail if tail else ""


# (argv, cwd, extra env) -> Proc. Streams are captured and never echoed whole: they can carry a company name, so an error quotes only `_cause`, which masks the names the call was given.
Runner = Callable[[Sequence[str], "pathlib.Path | None", "dict[str, str] | None"], Proc]
# (absolute API path, starting with `/`) -> the decoded `result`.
Api = Callable[[str], Any]
# (absolute API path) -> every `result` item of a paginated listing.
Listing = Callable[[str], list]
Companies = Callable[[bool], list[dict]]
Query = Callable[[str, str, Sequence[object]], list[dict]]
# (url) -> (status, body text). Fetches the public origin or a docs page; no credential.
Fetch = Callable[[str], tuple[int, str]]


def root() -> pathlib.Path:
    return pathlib.Path(paths.repo_root())


def run_process(
    argv: Sequence[str], cwd: pathlib.Path | None = None, env: dict[str, str] | None = None
) -> Proc:
    full = dict(os.environ)
    full.update(env or {})
    try:
        done = subprocess.run(
            list(argv),
            cwd=str(cwd or root()),
            env=full,
            capture_output=True,
            text=True,
            check=False,
            timeout=CHILD_TIMEOUT_S,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise proof.LabError("%s could not run: %s" % (argv[0], type(exc).__name__)) from None
    return Proc(done.returncode, done.stdout, done.stderr)


def _credentials() -> tuple[str, str]:
    token = os.environ.get("CLOUDFLARE_API_TOKEN", "")
    account = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "")
    if not token or not account:
        raise proof.LabError(
            "CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are required (bws_env exec --profile %s)"
            % PROFILE
        )
    return token, account


def account_path(rest: str) -> str:
    """`/accounts/<id><rest>`, the account id read from the environment."""
    return "/accounts/%s%s" % (_credentials()[1], rest)


def cf_get(path: str) -> Any:
    token, _account = _credentials()
    try:
        return cf_leftovers.fetch(path, token).get("result")
    except cf_leftovers.CfError as exc:
        raise proof.LabError(str(exc)) from None


def cf_get_with(path: str, headers: dict[str, str]) -> Any:
    """`cf_get` with extra request headers (the R2 jurisdiction header): one GET, the decoded `result`."""
    token, _account = _credentials()
    sent = {"Authorization": "Bearer " + token, **headers}
    try:
        req = https.build_request(CF_API_BASE + path, headers=sent, method="GET")
        with https.urlopen(req, timeout=60) as resp:
            body = json.loads(resp.read())
    except urllib.error.HTTPError as exc:
        exc.close()
        raise proof.LabError("GET %s: HTTP %d" % (path, exc.code)) from None
    except (OSError, ValueError) as exc:
        raise proof.LabError("GET %s: %s" % (path, type(exc).__name__)) from None
    if not isinstance(body, dict) or body.get("success") is not True:
        raise proof.LabError("GET %s: Cloudflare answered no success" % path)
    return body.get("result")


def r2_bucket_names(jurisdiction: str | None) -> set[str]:
    """Every R2 bucket name of the account in `jurisdiction` (None: the default one). Buckets in a jurisdiction are listed only under its header."""
    headers = {R2_JURISDICTION_HEADER: jurisdiction} if jurisdiction else {}
    result = cf_get_with(account_path("/r2/buckets?per_page=1000"), headers)
    rows = result.get("buckets") if isinstance(result, dict) else None
    if not isinstance(rows, list):
        raise proof.LabError("the R2 bucket listing has no bucket list")
    return {str(r.get("name", "")) for r in rows if isinstance(r, dict)}


def region_jurisdiction(region: str, base: pathlib.Path | None = None) -> str | None:
    doc = json.loads(((base or root()) / "regions.json").read_text(encoding="utf-8"))
    for r in doc["regions"]:
        if r["id"] == region:
            return r.get("r2Jurisdiction") or None
    return None


def cf_list(path: str) -> list:
    token, _account = _credentials()
    try:
        return cf_leftovers.listing(path, token)
    except cf_leftovers.CfError as exc:
        raise proof.LabError(str(exc)) from None


MANAGEMENT_ENV = "CF_MANAGEMENT_TOKEN"
# The token listing is paged at 50 rows, as `secrets.CloudflareMinter` and `lifecycle_adapters` page it; `cf_leftovers.listing` would ask for 100.
USER_TOKENS_PAGE = 50
USER_TOKENS_MAX_PAGES = 100


def cf_user_tokens(
    *,
    environ: Mapping[str, str] | None = None,
    fetch: Callable[[str, str], dict] = cf_leftovers.fetch,
) -> list:
    """Every user-level API token `CF_MANAGEMENT_TOKEN` can see (`GET /user/tokens`). The company tokens are minted under that token (`secrets.CloudflareMinter`), and Cloudflare refuses the account-scoped `CLOUDFLARE_API_TOKEN` there (code 9109, "Valid user-level authentication not found"), so the listing never falls back to it: an unset management token is a `LabError` naming the profile that binds it."""
    token = (os.environ if environ is None else environ).get(MANAGEMENT_ENV, "")
    if not token:
        raise proof.LabError(
            "%s is not set (bws_env exec --profile %s): the company tokens are user-level, and only that token lists them"
            % (MANAGEMENT_ENV, secrets.MINT_PROFILE)
        )
    rows: list = []
    for page in range(1, USER_TOKENS_MAX_PAGES + 1):
        path = "/user/tokens?page=%d&per_page=%d" % (page, USER_TOKENS_PAGE)
        try:
            body = fetch(path, token)
        except cf_leftovers.CfError as exc:
            raise proof.LabError(str(exc)) from None
        chunk = body.get("result")
        if not isinstance(chunk, list):
            raise proof.LabError("GET %s: the token listing has no result list" % path)
        rows.extend(chunk)
        info = body.get("result_info")
        total = info.get("total_pages") if isinstance(info, dict) else None
        if (page >= total) if isinstance(total, int) else len(chunk) < USER_TOKENS_PAGE:
            return rows
    raise proof.LabError("the token listing did not end after %d pages" % USER_TOKENS_MAX_PAGES)


def d1_query(database: str, sql: str, params: Sequence[object]) -> list[dict]:
    try:
        return control_db.query(database, sql, params, runner=control_db.run_wrangler)
    except control_db.ControlDbError as exc:
        raise proof.LabError(str(exc)) from None


def all_companies(bench: bool) -> list[dict]:
    """Every company row of the region control databases, removed ones included."""
    try:
        return registry.Registry(control_db.transport(), bench=bench).companies()
    except registry.RegistryUnreachableError as exc:
        raise proof.LabError(str(exc)) from None


def live_companies(bench: bool, *, companies: Companies = all_companies) -> list[dict]:
    return [r for r in companies(bench) if r.get("state") != "removed"]


def company_row(company: str, *, companies: Companies = all_companies) -> dict:
    """The bench control row of an opaque company id, removed or not."""
    for row in companies(BENCH):
        if str(row.get("id")) == company:
            return row
    raise proof.LabError("no company %s in the bench control databases" % company)


def http_get(url: str) -> tuple[int, str]:
    try:
        req = https.build_request(url, method="GET")
        with https.urlopen(req, timeout=60) as resp:
            return int(resp.status), resp.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as exc:
        try:
            return int(exc.code), exc.read().decode("utf-8", "replace")
        finally:
            exc.close()
    except OSError as exc:
        raise proof.LabError("GET %s: %s" % (url, type(exc).__name__)) from None


def edge_version(*, fetch: Fetch = http_get, base: pathlib.Path | None = None) -> str:
    """The version `cli/edge/latest.json` names over the public releases origin: what edge, and so the fast tier, runs."""
    origin = local.well_known(base or root()).get("WK_RELEASES_ORIGIN", "")
    if not origin:
        raise proof.LabError("well-known has no WK_RELEASES_ORIGIN")
    url = "%s/cli/edge/latest.json" % origin
    status, body = fetch(url)
    if status != 200:
        raise proof.LabError("GET %s answered %d" % (url, status))
    try:
        version = json.loads(body).get("version")
    except (ValueError, AttributeError):
        raise proof.LabError("%s is not a JSON object" % url) from None
    if not isinstance(version, str) or not version:
        raise proof.LabError("%s names no version" % url)
    return version


# ==== boxes A1 and V3: the captured owner mail and the lookup entry (`proof add`)
#
# The `enterprise proof add` readers (agent/plans/PLAN-enterprise-isolation.md, box V3): the owner mail a bench company captured (box A1's group) and the www lookup entry (box V3's group). SEAMS binds both by name.
#
# `captured_mail(owner)` reads `captured_emails` (private/account/src/services/email-capture.service.ts), the bench-only copy of every outgoing mail, in each live bench company's own D1 `account-<name>`: `enterprise add --bench` writes `ENVIRONMENT = "bench"` and `EMAIL_CAPTURE_D1 = "true"` (the capture store needs both) into the company config, so the invitation box A1 sends lands there. It answers the subjects of the mails sent to `owner`, never a body, because a body carries the invitation token.
#
# `lookup(domain)` reads the entry the lookup writer (`rediacc_ci.ops.enterprise_lookup.put`) stored: the KV key is the HMAC of the normalized domain under `ENTERPRISE_LOOKUP_PEPPER`, looked up with `wrangler kv key list --prefix` and read with `wrangler kv key get --remote` from `workers/www`. It answers the host, or None for a miss, and None without a read for a malformed or free-mail domain, the same answers the www Worker gives (`workers/www/src/enterprise-lookup.ts`). The public route needs a Turnstile token the proof cannot solve, so the store the route reads is read instead.


CAPTURED_SQL = "SELECT subject FROM captured_emails WHERE recipient = ? ORDER BY created_at"
WWW_REL = ("workers", "www")
# The directory a `deployments list` / `rollback` call starts in: `npx --no-install` finds only a `node_modules/.bin/wrangler` at or above its cwd, and the repository root (run_process's default) has none (finding e69747ea). `--name` selects the Worker, and `workers/account` holds no default wrangler config.
WRANGLER_REL = ("workers", "account")


def captured_mail(
    owner: str,
    *,
    companies: Companies = all_companies,
    query: Query = d1_query,
) -> list[str]:
    """The subjects of every captured mail sent to `owner`, across the live bench companies' databases."""
    rows = live_companies(BENCH, companies=companies)
    if not rows:
        raise proof.LabError("no live bench company to read captured mail from")
    subjects: list[str] = []
    for row in rows:
        found = query("account-%s" % row["name"], CAPTURED_SQL, [owner])
        subjects.extend(str(r.get("subject", "")) for r in found)
    return subjects


def _pepper() -> str:
    value = os.environ.get(enterprise_lookup.PEPPER_ENV, "")
    if not value:
        raise proof.LabError(
            "set %s (the www Worker's secret of the same name)" % enterprise_lookup.PEPPER_ENV
        )
    return value


def lookup(
    domain: str,
    *,
    run: Runner = run_process,
    namespace_id: str = enterprise_lookup.NAMESPACE_ID,
    pepper: str | None = None,
) -> str | None:
    try:
        d = enterprise_lookup.normalize_domain(domain)
        enterprise_lookup.refuse_free_mail(d)
    except enterprise_lookup.LookupRefusedError:
        return None
    key = enterprise_lookup.lookup_key(pepper if pepper is not None else _pepper(), d)
    cwd = root().joinpath(*WWW_REL)
    # `kv key get` reports a missing key as an exit-1 "Failed to fetch ... 404" (wrangler 4.162), which a real fault also exits with, so absence is read from the key list: an empty list is a miss, a nonzero exit is a fault.
    listed = run(
        [
            *wrangler.ARGV,
            "kv",
            "key",
            "list",
            "--namespace-id",
            namespace_id,
            "--remote",
            "--prefix",
            key,
        ],
        cwd,
        None,
    )
    if listed.rc != 0:
        raise proof.LabError(
            "wrangler kv key list exited %d%s" % (listed.rc, _cause(listed, key, d, namespace_id))
        )
    try:
        entries = json.loads(listed.stdout)
    except ValueError:
        raise proof.LabError("wrangler kv key list printed no JSON list") from None
    if not isinstance(entries, list):
        raise proof.LabError("wrangler kv key list printed no JSON list")
    if not entries:
        return None
    argv = [*wrangler.ARGV, "kv", "key", "get", key, "--namespace-id", namespace_id, "--remote"]
    done = run(argv, cwd, None)
    if done.rc != 0:
        raise proof.LabError(
            "wrangler kv key get exited %d%s" % (done.rc, _cause(done, key, d, namespace_id))
        )
    return done.stdout.strip() or None


# ==== box V4: routing, certificates and Turnstile (`proof routing`)
#
# The `enterprise proof routing` readers (agent/plans/PLAN-enterprise-isolation.md, box V4). SEAMS binds them by name.
#
# WHO ANSWERED A HOST. No Worker names itself in a response, so `fetch(host)` takes the answer in two parts: a live HTTPS GET of `https://<host>/` gives the status and the certificate actually served (its subjectAltName DNS names, read from the TLS handshake), and the Worker is the one Cloudflare's live configuration sends the host to: a Workers Custom Domain naming the host exactly wins, then the most specific matching Worker Route of the product zone (an exact host before a `*.` wildcard, as Cloudflare orders them). A route with no script answers no Worker (`""`).
#
# WHO SHOULD ANSWER. `expected_worker(host)` is the intent, read from the repository, never from Cloudflare: a company host (`<name>.<domain>`, `<name>-proxy.<domain>`, per `names.hosts`) belongs to `account-<name>` / `proxy-<name>`, and every other host to the Worker whose tracked `workers/*/wrangler*.toml` declares it in `routes`. A host neither names is a `LabError`, so an unknown host is never compared against nothing.
#
# THE OTHER READS. `region_hosts(bench)` are the hosts the shared Workers declare (bench: `account-bench` and `proxy-bench`; production: each region's `workerName` and `proxyWorkerName` from regions.json). `specific_hosts()` are the other declared hosts under the product domain, the specific records that must win over the wildcard. `cert_log_names()` are the DNS names of every certificate Certificate Transparency logged under the product domain (crt.sh, queried by the domain only, never by a company name). `turnstile_domains()` are the domains of the one Turnstile widget the Workers share (`rediacc-console`, as `deploy.turnstile_drift` picks it).


WORKERS_REL = "workers"
# The proxy template renders a company config; its tokens are not TOML until rendered.
TEMPLATE = "wrangler.template.toml"


def bench_objects(*, deployable_only: bool = False) -> list[dict]:
    """The regions.json `bench` object of every region that has one (only the deployable benches with `deployable_only`): the benches whose Workers and hosts exist."""
    doc = json.loads((root() / "regions.json").read_text(encoding="utf-8"))
    return [
        r["bench"]
        for r in doc["regions"]
        if isinstance(r.get("bench"), dict)
        and (r["bench"].get("deployable") or not deployable_only)
    ]


def bench_workers(*, deployable_only: bool = False) -> set[str]:
    """The shared bench Workers, `account-bench[-<r>]` and `proxy-bench[-<r>]`, of the declared (or deployable) benches."""
    return {
        str(b[k])
        for b in bench_objects(deployable_only=deployable_only)
        for k in ("workerName", "proxyWorkerName")
    }


TURNSTILE_WIDGET = "rediacc-console"
CRT_SH = "https://crt.sh/?q=%s&output=json"
# crt.sh answers 200 [] for domains that do have certificates, so a second log reader backs it up; it needs no key at this volume.
CERTSPOTTER = (
    "https://api.certspotter.com/v1/issuances?domain=%s&include_subdomains=true&expand=dns_names"
)
CERTSPOTTER_PAGE = 100
CERTSPOTTER_MAX_PAGES = 5
TLS_TIMEOUT_S = 30

# host -> (status, certificate DNS names).
Probe = Callable[[str], tuple[int, tuple[str, ...]]]


def _tls_names(host: str) -> tuple[str, ...]:
    ctx = ssl.create_default_context()
    try:
        with (
            socket.create_connection((host, 443), timeout=TLS_TIMEOUT_S) as sock,
            ctx.wrap_socket(sock, server_hostname=host) as tls,
        ):
            cert = tls.getpeercert() or {}
    except (OSError, ssl.SSLError) as exc:
        raise proof.LabError("TLS to %s: %s" % (host, type(exc).__name__)) from None
    names = cert.get("subjectAltName", ())
    pairs = names if isinstance(names, tuple) else ()
    return tuple(str(v) for k, v in pairs if k == "DNS")


def live_probe(host: str) -> tuple[int, tuple[str, ...]]:
    cert = _tls_names(host)
    status, _body = http_get("https://%s/" % host)
    return status, cert


def _zone_id(api: Api) -> str:
    zones = api("/zones?name=%s" % urllib.parse.quote(PRODUCT_DOMAIN))
    if not isinstance(zones, list) or len(zones) != 1:
        raise proof.LabError("the zone %s was not found exactly once" % PRODUCT_DOMAIN)
    return str(zones[0]["id"])


def _pattern_host(pattern: str) -> str:
    return pattern.split("/", 1)[0].lower()


def _matches(pattern_host: str, host: str) -> bool:
    if pattern_host == host:
        return True
    if pattern_host.startswith("*."):
        return host.endswith(pattern_host[1:]) and host != pattern_host[2:]
    if pattern_host.startswith("*"):
        return host.endswith(pattern_host[1:])
    return False


def routed_worker(host: str, *, api: Api = cf_get, listing: Listing = cf_list) -> str:
    """The Worker Cloudflare's live configuration sends `host` to: a Custom Domain first, then the most specific route; `""` when none or a scriptless route matches."""
    host = host.lower()
    for d in listing(account_path("/workers/domains")):
        if isinstance(d, dict) and str(d.get("hostname", "")).lower() == host:
            return str(d.get("service", ""))
    routes = api("/zones/%s/workers/routes" % _zone_id(api)) or []
    hits = [
        r
        for r in routes
        if isinstance(r, dict) and _matches(_pattern_host(str(r.get("pattern", ""))), host)
    ]
    if not hits:
        return ""
    # An exact host, then the longest pattern: what Cloudflare treats as more specific.
    best = max(hits, key=lambda r: ("*" not in str(r["pattern"]), len(str(r["pattern"]))))
    return str(best.get("script") or "")


def fetch(
    host: str,
    *,
    probe: Probe = live_probe,
    worker_of: Callable[[str], str] = routed_worker,
) -> proof.Reply:
    status, cert = probe(host)
    return proof.Reply(status=status, worker=worker_of(host), cert_names=cert)


def declared_hosts(base: Any = None) -> dict[str, str]:
    """host -> Worker for every host a tracked `workers/*/wrangler*.toml` declares in `routes` (the template skipped, a config that does not parse a `LabError`)."""
    out: dict[str, str] = {}
    top = (base or root()) / WORKERS_REL
    for path in sorted(top.glob("*/wrangler*.toml")):
        if path.name == TEMPLATE:
            continue
        try:
            doc = tomllib.loads(path.read_text(encoding="utf-8"))
        except (OSError, tomllib.TOMLDecodeError) as exc:
            raise proof.LabError(
                "%s cannot be read: %s" % (path.name, type(exc).__name__)
            ) from None
        name = str(doc.get("name", ""))
        if not name:
            continue
        for route in doc.get("routes", []) or []:
            pattern = route.get("pattern", "") if isinstance(route, dict) else str(route)
            host = _pattern_host(str(pattern))
            if host and "*" not in host:
                out[host] = name
    return out


def _company_worker(host: str, companies: list[dict]) -> str | None:
    for row in companies:
        account, proxy_host = names.hosts(str(row["name"]), PRODUCT_DOMAIN)
        if host == account:
            return "account-%s" % row["name"]
        if host == proxy_host:
            return "proxy-%s" % row["name"]
    return None


def expected_worker(
    host: str,
    *,
    companies: Companies = all_companies,
    declared: Callable[[], dict[str, str]] = declared_hosts,
) -> str:
    host = host.lower()
    known = declared()
    if host in known:
        return known[host]
    worker = _company_worker(host, live_companies(BENCH, companies=companies))
    if worker is None:
        raise proof.LabError("no tracked config or live company names the host %s" % host)
    return worker


def _shared_workers(bench: bool, *, deployable_only: bool = True) -> set[str]:
    if bench:
        return bench_workers(deployable_only=deployable_only)
    doc = json.loads((root() / "regions.json").read_text(encoding="utf-8"))
    return {str(r[k]) for r in doc["regions"] for k in ("workerName", "proxyWorkerName")}


def region_hosts(
    *, bench: bool, declared: Callable[[], dict[str, str]] = declared_hosts
) -> list[str]:
    shared = _shared_workers(bench)
    return sorted(h for h, w in declared().items() if w in shared)


def specific_hosts(*, declared: Callable[[], dict[str, str]] = declared_hosts) -> list[str]:
    shared = _shared_workers(True, deployable_only=False) | _shared_workers(False)
    return sorted(
        h
        for h, w in declared().items()
        if w not in shared and (h == PRODUCT_DOMAIN or h.endswith("." + PRODUCT_DOMAIN))
    )


CRT_SH_ATTEMPTS = 4
CRT_SH_BACKOFF_S = 5.0
CRT_SH_EMPTY = "answered an empty list"
# crt.sh answered 404 for a query a plain request got 200 [] for minutes later, so a 404 is transient; any other 4xx is not.
CRT_SH_NOT_FOUND = 404


def _cert_log_rows(fetch_url: Fetch, url: str) -> tuple[list[Any] | None, str]:
    """One crt.sh read: its rows, or None and the outcome that makes it worth another try (404, 5xx, timeout, empty list)."""
    try:
        status, body = fetch_url(url)
    except proof.LabError as exc:
        return None, "failed (%s)" % exc
    if status >= 500 or status == CRT_SH_NOT_FOUND:
        return None, "answered %d" % status
    if status != 200:
        raise proof.LabError("crt.sh answered %d" % status)
    try:
        rows = json.loads(body)
    except ValueError:
        raise proof.LabError("crt.sh answered no JSON") from None
    if not isinstance(rows, list):
        raise proof.LabError("crt.sh answered a JSON value that is not a list")
    if not rows:
        return None, CRT_SH_EMPTY
    return rows, ""


def _certspotter_names(fetch_url: Fetch) -> tuple[list[str], str]:
    """Every DNS name certspotter lists for the product domain, and the outcome when it gave none (a failure or an empty list)."""
    found: set[str] = set()
    after = ""
    for _page in range(CERTSPOTTER_MAX_PAGES):
        url = CERTSPOTTER % urllib.parse.quote(PRODUCT_DOMAIN)
        if after:
            url += "&after=" + urllib.parse.quote(after)
        try:
            status, body = fetch_url(url)
        except proof.LabError as exc:
            return [], "failed (%s)" % exc
        if status != 200:
            return [], "answered %d" % status
        try:
            rows = json.loads(body)
        except ValueError:
            return [], "answered no JSON"
        if not isinstance(rows, list):
            return [], "answered a JSON value that is not a list"
        for row in rows:
            if isinstance(row, dict):
                names = row.get("dns_names")
                if isinstance(names, list):
                    found.update(str(n).strip().lower() for n in names)
        last = rows[-1] if rows else None
        if len(rows) < CERTSPOTTER_PAGE or not isinstance(last, dict) or not last.get("id"):
            break
        after = str(last["id"])
    else:
        # The last allowed page was still full: the list is incomplete, so no absence claim may rest on it.
        return [], "still had more pages after %d" % CERTSPOTTER_MAX_PAGES
    names_out = sorted(n for n in found if n)
    return names_out, "" if names_out else "answered an empty list"


def cert_log_names(
    *,
    fetch_url: Fetch = http_get,
    sleep: Callable[[float], None] = time.sleep,
    attempts: int = CRT_SH_ATTEMPTS,
    backoff_s: float = CRT_SH_BACKOFF_S,
) -> list[str]:
    """crt.sh is flaky (200 [] then 502 in one minute), so a 404, a 5xx, a timeout or an empty list is retried with a growing pause; once crt.sh has failed, certspotter is asked, and its names are the answer. Both sources empty or failing is still a LabError naming each outcome, never an empty list."""
    if attempts < 1:
        raise ValueError("attempts must be at least 1, got %d" % attempts)
    url = CRT_SH % urllib.parse.quote("%." + PRODUCT_DOMAIN)
    outcomes: list[str] = []
    rows: list[Any] | None = None
    refusal = ""
    for attempt in range(1, attempts + 1):
        try:
            rows, outcome = _cert_log_rows(fetch_url, url)
        except proof.LabError as exc:
            # A 4xx or unreadable body is final for crt.sh, but certspotter may still answer.
            refusal = str(exc)
            outcomes.append("attempt %d failed (%s)" % (attempt, refusal))
            break
        if rows is not None:
            break
        outcomes.append("attempt %d %s" % (attempt, outcome))
        if attempt < attempts:
            sleep(backoff_s * attempt)
    found: set[str] = set()
    for row in rows or []:
        if isinstance(row, dict):
            found.update(n.strip().lower() for n in str(row.get("name_value", "")).splitlines())
    if rows is None:
        spotted, spot_outcome = _certspotter_names(fetch_url)
        if spotted:
            return spotted
        answered = not refusal and all(o.endswith(CRT_SH_EMPTY) for o in outcomes)
        lead = (
            "crt.sh logged no certificate for the product domain"
            if answered
            else "crt.sh gave no usable answer"
        )
        raise proof.LabError("%s: %s; certspotter %s" % (lead, "; ".join(outcomes), spot_outcome))
    return sorted(n for n in found if n)


def turnstile_domains(*, listing: Listing = cf_list) -> list[str]:
    widgets = [
        w
        for w in listing(account_path("/challenges/widgets"))
        if isinstance(w, dict) and w.get("name") == TURNSTILE_WIDGET
    ]
    if len(widgets) != 1:
        raise proof.LabError(
            "%d Turnstile widgets are named %s, not 1" % (len(widgets), TURNSTILE_WIDGET)
        )
    return [str(d).lower() for d in widgets[0].get("domains") or []]


# ==== box V6: the token minter and presenter (`proof replay`, and the proxy token of `proof proxy`)
#
# The `enterprise proof replay` and `proof proxy` token readers (agent/plans/PLAN-enterprise-isolation.md, box V6's group, which V7's proxy token rides). SEAMS binds them by name.
#
# SIGNING IN AS A FAKE OWNER. `owner_session(company)` is the owner's first sign-in, the one company mode designs: the owner account is passwordless (private/account/src/services/enterprise-bootstrap.service.ts `ensureOwner`), and `POST /account/api/v1/subscriptions/enterprise/owner-mail` under the company's own `ACCOUNT_SERVER_API_KEY` mails it a magic link (`authService.sendCompanyOwnerMail`). That route carries no captcha, unlike the public `POST /auth/magic-link`. A bench company captures every mail in its own D1 (`captured_emails`, `kind = 'magic-link'`), so the link is read back from `account-<name>`, the one mail body the owner did not hold before the request (a set difference, so neither clock nor row order is read; two new bodies mean another sign-in raced this one and are a `LabError`), and `POST /account/api/v1/auth/magic-link/verify` answers a step-up (a server-minted link has no browser binding), which the confirmation `POST /account/api/v1/auth/magic-link/step-up` completes from the same address and answers the session as its `access_token` cookie. The owner has no TOTP; a verify answering `requiresTwoFactor` is a `LabError`. The owner address is read from the company D1 (`company_orgs` -> `organizations.owner_user_id` -> `users.email`) and the key from OpenBao (`secrets.store_name(<id>, "ACCOUNT_SERVER_API_KEY")`, path in `ENTERPRISE_PROOF_BAO_PATH`). The link's token is never put into an error.
#
# `mint(company, kind)`: a `session` is that cookie; an `api-token` (scope `license:read`) and a `proxy-token` (scope `proxy:exec`) are `POST /account/api/v1/api-tokens` under the session for the subscription the company's control row names (`scope.subscription_id`).
#
# A `config-token` is a rotating token of the company's config store (`X-Config-Token`, private/account/src/middleware/config-token.ts). `ensure_store` opens the store the portal set up. The lab cannot set one up: `POST /configs/setup` demands a passkey slot with a verified WebAuthn registration (a recovery code alone is refused, private/account/src/routes/configs.ts), and password slots no longer exist, so a company without a store is a `LabError` that names the portal step. The store is opened through `POST /configs/bootstrap-session` with method `recovery`, which sits behind `requireTwoFactor`, so the owner is elevated through the reauth mail (`POST /auth/reauth`, the link read back from `captured_emails` kind `reauth` by the same set difference as the magic link, then `POST /auth/reauth/verify`) and a second factor is enrolled for the length of the bootstrap only (`/auth/2fa/setup` and `/enable`, the code from `ops.totp`) and disabled again with a later code, because the owner's magic-link sign-in has no second factor to answer. The answer carries a fresh config token, and that token is the artifact. The recovery code is the operator's: the kit the portal showed at the store's setup, supplied in `ENTERPRISE_PROOF_RECOVERY_CODE` (`store_recovery_code`), never stored by the lab.
#
# An `e2e-envelope` is a request sealed to the company's X25519 key, as the CLI's tunnel seals every request (packages/cli/src/services/account/account-client.ts). The key is the one `GET /account/api/v1/.well-known/server-info` publishes, and the sealed request is `GET /account/api/v1/licenses/status` under a fresh `license:read` token of the same company.
#
# THE CRYPTOGRAPHY IS THE PRODUCT'S OWN. The slot wrap, the CEK unwrap, the config push payload, the CEK handoff to an executor and the request seal are the TypeScript functions of `@rediacc/shared` (`config-crypto`, `config-schema`, `e2e`, `cli-contract`), imported from packages/shared/src by `ts_crypto` and run through the repository's `tsx`, one JSON request on stdin and one JSON answer on stdout. Nothing is ported to Python, a recovery code or a CEK never reaches argv, and the helper's stderr is never put into an error.
#
# `present(company, kind, artifact)` sends one artifact to the company's own account host and maps the answer: 2xx is admitted, 401 or 403 is refused with the status, anything else is a `LabError` (a 5xx or a 404 says the probe is wrong, not that the artifact was refused). Each kind has one probe: a `session` is the `access_token` cookie on `GET /account/api/v1/portal/me` (private/account/src/middleware/session.ts); an `api-token` is the bearer of `GET /account/api/v1/licenses/status` (scope `license:read`, private/account/src/routes/license.ts); a `proxy-token` is the bearer of `POST /account/api/v1/proxy/introspect` with `{"token": "self", "self": true}` (scope `proxy:exec`, private/account/src/routes/proxy.ts), the lookup the company's proxy makes through its own account Worker's `ExecutorIssuer`, over the same D1. The api-token middleware binds a first-use token to the presenting address, which is this machine for both companies, so a refusal by the other company is never an address mismatch. A `config-token` is the `X-Config-Token` of `POST /configs/session`; the token rotates on use but stays good for three, so the other company refuses a live token. An `e2e-envelope` is posted to `POST /account/api/v1/tunnel`: the company that holds the key opens it and answers 200 with the inner status in the clear (`E2eResponseEnvelope.status`), which is then the verdict, and a company that does not answers 400 `Decryption failed`, the refusal.


ME_PATH = "/account/api/v1/portal/me"
STATUS_PATH = "/account/api/v1/licenses/status"
INTROSPECT_PATH = "/account/api/v1/proxy/introspect"
VERIFY_PATH = "/account/api/v1/auth/magic-link/verify"
STEP_UP_PATH = "/account/api/v1/auth/magic-link/step-up"
TOKENS_PATH = "/account/api/v1/api-tokens"
TERMS_PATH = "/account/api/v1/portal/terms"
TERMS_ACCEPT_PATH = TERMS_PATH + "/accept"
REFUSED = (401, 403)
BAO_PATH_ENV = "ENTERPRISE_PROOF_BAO_PATH"
# The OpenBao path company secrets live under when the variable is unset: `enterprise` (every company), the `--bao-path` the proof-tiers argv names and `secrets.bao_base` accepts.
DEFAULT_BAO_PATH = "enterprise"


# A verb that writes an export or deletes a company's data never falls back to the shared `enterprise` store: a run that forgot the variable would act on the wrong store.
DESTRUCTIVE_BAO_REFUSAL = (
    "enterprise %s: refused, "
    + BAO_PATH_ENV
    + " is not set; name the OpenBao path the company's secrets live under (the read-only steps fall back to `enterprise`, this one does not)"
)


def bao_path(environ: Mapping[str, str] | None = None) -> str:
    """The OpenBao path the proof lab's steps read and write: `ENTERPRISE_PROOF_BAO_PATH`, else `enterprise`, so a run needs no variable for the one path company secrets live under."""
    source = os.environ if environ is None else environ
    return (source.get(BAO_PATH_ENV) or "").strip() or DEFAULT_BAO_PATH


def bao_path_unset(environ: Mapping[str, str] | None = None) -> bool:
    """Whether `ENTERPRISE_PROOF_BAO_PATH` names no path (unset, empty or blank), so `bao_path` would fall back to the shared store."""
    source = os.environ if environ is None else environ
    return not (source.get(BAO_PATH_ENV) or "").strip()


API_KEY_ENTRY = "ACCOUNT_SERVER_API_KEY"
MAIL_TRIES = 10
MAIL_POLL_S = 3.0
LABEL_PREFIX = "enterprise-proof"
# kind -> the scope its token carries.
TOKEN_SCOPES: dict[str, str] = {"api-token": "license:read", "proxy-token": "proxy:exec"}
OWNER_SQL = (
    "SELECT u.email AS email FROM company_orgs c JOIN organizations o ON o.id = c.org_id "
    "JOIN users u ON u.id = o.owner_user_id WHERE c.company_id = ?"
)
# The newest rows only (review 12d04dd4.5): the table grows with every sign-in, and a link this request adds is
# among the newest however the clocks lie; which of them is new is still decided by the set difference below.
LINK_ROWS = 50  # the LIMIT of LINK_SQL, pinned equal by the lab test
LINK_SQL = (
    "SELECT text_body, created_at FROM captured_emails WHERE recipient = ? AND kind = 'magic-link' "
    "ORDER BY created_at DESC LIMIT 50"
)
# A captured link older than the owner-mail request by more than this is not this request's, whatever the
# before-snapshot held (review 12d04dd4.6); the allowance covers the clock skew between this host and the D1 writer.
MAIL_SKEW_S = 30.0
SUBSCRIPTION_SQL = "SELECT subscription_id FROM scope WHERE company_id = ?"
MAGIC_TOKEN = re.compile(r"/account/magic-link/verify\?token=([^&\s\"'<>]+)")
ACCESS_COOKIE = re.compile(r"(?:^|[;,]\s*)access_token=([^;,\s]+)")
# Every kind `mint` and `present` handle.
MINTED_KINDS = ("session", "api-token", "proxy-token", "config-token", "e2e-envelope")
CONFIGS_PATH = "/account/api/v1/configs"
STORE_INFO_PATH = CONFIGS_PATH + "/store-info"
SETUP_PATH = CONFIGS_PATH + "/setup"
BOOTSTRAP_PATH = CONFIGS_PATH + "/bootstrap-session"
CONFIG_SESSION_PATH = CONFIGS_PATH + "/session"
AUTH_PATH = "/account/api/v1/auth"
REAUTH_PATH = AUTH_PATH + "/reauth"
REAUTH_VERIFY_PATH = AUTH_PATH + "/reauth/verify"
TFA_STATUS_PATH = AUTH_PATH + "/2fa/status"
TFA_SETUP_PATH = AUTH_PATH + "/2fa/setup"
TFA_ENABLE_PATH = AUTH_PATH + "/2fa/enable"
TFA_DISABLE_PATH = AUTH_PATH + "/2fa/disable"
SERVER_INFO_PATH = "/account/api/v1/.well-known/server-info"
TUNNEL_PATH = "/account/api/v1/tunnel"
# private/account/src/app.ts, the tunnel's answer to an envelope its key does not open.
TUNNEL_SEALED_FAILURE = "Decryption failed"
REAUTH_SQL = (
    "SELECT text_body, created_at FROM captured_emails WHERE recipient = ? AND kind = 'reauth' "
    "ORDER BY created_at DESC LIMIT 50"
)
REAUTH_TOKEN = login_bench.REAUTH_TOKEN
RECOVERY_CODE_ENV = "ENTERPRISE_PROOF_RECOVERY_CODE"
CRYPTO_TIMEOUT_S = 120
# The crypto helper `ts_crypto` runs: `@rediacc/shared` imported from packages/shared/src (argv[2], a file URL), one
# JSON request on stdin, one JSON answer on stdout. Every operation is a call into the shared package.
CRYPTO_TS = r"""
const shared = process.argv[2];
const cc = await import(`${shared}/config-crypto/index.ts`);
const cs = await import(`${shared}/config-schema/index.ts`);
const e2e = await import(`${shared}/e2e/index.ts`);
const contract = await import(`${shared}/cli-contract/index.ts`);
const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const req = JSON.parse(Buffer.concat(chunks).toString('utf8'));
const b64 = cc.toBase64;
const rawCek = async (key) => b64(await cc.exportAesKey(key));
const x25519 = (spki) =>
  crypto.subtle.importKey('spki', cc.fromBase64(spki), { name: 'X25519' }, false, []);
let out;
if (req.op === 'setup') {
  // The key material of a new store: the CEK wrapped under a fresh recovery slot and under a fresh machine secret.
  const cek = await cc.generateCek();
  const serverSecret = cc.generateServerSecret();
  const recoveryCode = cc.generateRecoveryCode();
  const recoveryParams = cc.newRecoverySlotParams();
  const recoverySecret = await cc.deriveRecoverySlotSecret(recoveryCode, recoveryParams);
  const machineSecret = cc.generateMachineSecret();
  const machineParams = cc.newMachineSecretParams();
  const machineSlotSecret = await cc.deriveMachineSecretSlotSecret(machineSecret, machineParams);
  const pair = await crypto.subtle.generateKey({ name: 'X25519' }, true, ['deriveBits']);
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey));
  out = {
    cek: await rawCek(cek),
    recoveryCode,
    machineSecret,
    machineSecretKdfParams: machineParams,
    machineSecretWrappedCek: await cc.wrapCekForSlot(cek, machineSlotSecret, serverSecret),
    body: {
      orgId: '',
      sdkMaster: b64(cc.generateSdkMaster()),
      serverSecret: b64(serverSecret),
      orgPassphrase: b64(cc.randomBytes(32)),
      slots: [
        {
          method: 'recovery',
          kdfParams: recoveryParams,
          wrappedCek: await cc.wrapCekForSlot(cek, recoverySecret, serverSecret),
        },
      ],
      requirePasskey: false,
      x25519PublicKey: b64(spki),
    },
  };
} else if (req.op === 'unwrap') {
  // A recovery code opens a recovery slot, a machine secret a machine-secret wrap; exactly one is given.
  if ((req.recoveryCode === undefined) === (req.machineSecret === undefined)) {
    throw new Error('unwrap takes a recoveryCode or a machineSecret');
  }
  const secret =
    req.recoveryCode === undefined
      ? await cc.deriveMachineSecretSlotSecret(req.machineSecret, req.kdfParams)
      : await cc.deriveRecoverySlotSecret(req.recoveryCode, req.kdfParams);
  const cek = await cc.unwrapCekForSlot(req.wrappedCek, secret, cc.fromBase64(req.serverSecret));
  out = { cek: await rawCek(cek) };
} else if (req.op === 'push') {
  const config = cs.RdcConfigSchema.parse(req.config);
  const payload = await cs.buildConfigPushPayload(config, {
    version: req.version,
    sdkEpoch: req.sdkEpoch,
    sdkDerived: await cc.importAesKey(cc.fromBase64(req.sdkDerived)),
    cek: await cc.importAesKey(cc.fromBase64(req.cek)),
    storeId: req.storeId,
    cekGeneration: req.cekGeneration,
  });
  out = { encryptedBlob: payload.encryptedBlob, envelope: payload.envelope };
} else if (req.op === 'seal-cek') {
  out = await cc.cekHandoffEncrypt(cc.fromBase64(req.cek), await x25519(req.publicKey));
} else if (req.op === 'seal-request') {
  const key = await x25519(req.publicKey);
  const sealed = await e2e.sealRequest(key, req.keyId, req.method, req.path, req.headers, req.body ?? null);
  out = sealed.envelope;
} else if (req.op === 'contract') {
  const command = contract.CLI_CONTRACT.commands.find((c) => c.pathKey === req.pathKey);
  out = { version: contract.CLI_CONTRACT_VERSION, proxyCapable: command?.proxyCapable === true };
} else {
  throw new Error('unknown operation');
}
process.stdout.write(JSON.stringify(out));
"""


@dataclasses.dataclass(frozen=True)
class HttpAnswer:
    status: int
    headers: tuple[tuple[str, str], ...] = ()
    body: bytes = b""

    def header_values(self, name: str) -> list[str]:
        return [v for k, v in self.headers if k.lower() == name.lower()]

    def json(self) -> dict:
        try:
            doc = json.loads(self.body or b"{}")
        except ValueError:
            return {}
        return doc if isinstance(doc, dict) else {}


# (url, headers) -> status.
Send = Callable[[str, dict[str, str]], int]
# (method, url, headers, body) -> the answer. A 4xx or 5xx is an answer; no answer at all is a LabError.
Call = Callable[[str, str, dict[str, str], "bytes | None"], HttpAnswer]
Minter = Callable[[str, str], str]
ApiKey = Callable[[str], str]
# One request to the shared package's crypto (`CRYPTO_TS`) -> its JSON answer.
Crypto = Callable[[dict], dict]


def ts_crypto(request: dict, *, base: pathlib.Path | None = None) -> dict:
    """Run one `CRYPTO_TS` operation through the repository's `tsx`; the request rides stdin, and the helper's stderr is withheld because a parse error can quote its input."""
    top = base or root()
    op = str(request.get("op", ""))
    with tempfile.TemporaryDirectory(prefix="enterprise-lab-") as tmp:
        script = pathlib.Path(tmp) / "crypto.mts"
        script.write_text(CRYPTO_TS, encoding="utf-8")
        argv = [
            str(top / "node_modules" / ".bin" / "tsx"),
            str(script),
            (top / "packages" / "shared" / "src").as_uri(),
        ]
        try:
            done = subprocess.run(
                argv,
                cwd=str(top),
                input=json.dumps(request),
                capture_output=True,
                text=True,
                check=False,
                timeout=CRYPTO_TIMEOUT_S,
            )
        except (OSError, subprocess.TimeoutExpired) as exc:
            raise proof.LabError(
                "the crypto helper (%s) could not run: %s" % (op, type(exc).__name__)
            ) from None
    if done.returncode != 0:
        raise proof.LabError("the crypto helper (%s) exited %d" % (op, done.returncode))
    try:
        answer = json.loads(done.stdout)
    except ValueError:
        answer = None
    if not isinstance(answer, dict):
        raise proof.LabError("the crypto helper (%s) printed no JSON object" % op)
    return answer


def _send(url: str, headers: dict[str, str]) -> int:
    try:
        req = https.build_request(url, headers=headers, method="GET")
        with https.urlopen(req, timeout=60) as resp:
            return int(resp.status)
    except urllib.error.HTTPError as exc:
        exc.close()
        return int(exc.code)
    except OSError as exc:
        raise proof.LabError(
            "GET %s: %s" % (urllib.parse.urlsplit(url).path, type(exc).__name__)
        ) from None


def http_call(method: str, url: str, headers: dict[str, str], body: bytes | None) -> HttpAnswer:
    """One HTTPS request through `core.https`; the path, never the host, names a failure."""
    path = urllib.parse.urlsplit(url).path
    try:
        req = https.build_request(url, data=body, headers=headers, method=method)
        with https.urlopen(req, timeout=60) as resp:
            return HttpAnswer(int(resp.status), tuple(resp.headers.items()), resp.read())
    except urllib.error.HTTPError as exc:
        try:
            return HttpAnswer(int(exc.code), tuple(exc.headers.items()), exc.read())
        finally:
            exc.close()
    except OSError as exc:
        raise proof.LabError("%s %s: %s" % (method, path, type(exc).__name__)) from None


def _host(company: str, companies: Companies) -> str:
    return names.hosts(str(company_row(company, companies=companies)["name"]), PRODUCT_DOMAIN)[0]


def store_api_key(company: str, *, env: Mapping[str, str] | None = None) -> str:
    """The company's ACCOUNT_SERVER_API_KEY from the OpenBao path `ENTERPRISE_PROOF_BAO_PATH` names."""
    environ = os.environ if env is None else env
    project = bao_path(environ)
    try:
        name = secrets.store_name(company, API_KEY_ENTRY)
        found = secrets.BaoStore.from_env(project).read([name])
    except secrets.SecretsError as exc:
        raise proof.LabError("company %s: %s" % (company, exc)) from None
    value = found.get(name, "")
    if not value:
        raise proof.LabError("company %s: no %s in OpenBao" % (company, API_KEY_ENTRY))
    return value


def _one(rows: list[dict], key: str, what: str) -> str:
    values = [str(r.get(key) or "") for r in rows]
    if len(values) != 1 or not values[0]:
        raise proof.LabError("%s: %d answers, not 1" % (what, len(values)))
    return values[0]


def _links(rows: list[dict], since: float | None = None) -> set[str]:
    """The distinct mail bodies of one owner's captured magic links, only those captured at or after `since` (epoch s)."""
    return {
        str(r["text_body"])
        for r in rows
        if r.get("text_body") and (since is None or _captured_at(r) >= since)
    }


def _captured_at(row: dict) -> float:
    """The capture instant of a row, or -inf when it is missing or unreadable: such a row is never taken as new."""
    try:
        stamp = datetime.datetime.fromisoformat(str(row.get("created_at")))
    except ValueError:
        return float("-inf")
    if stamp.tzinfo is None:
        stamp = stamp.replace(tzinfo=datetime.UTC)
    return stamp.timestamp()


@dataclasses.dataclass(frozen=True)
class Mailbox:
    """One kind of captured mail for one owner: where it is read, how its token is cut out, and what it is called in an error."""

    database: str
    owner: str
    sql: str
    pattern: re.Pattern[str]
    what: str


def _await_token(
    company: str,
    box: Mailbox,
    *,
    before: set[str],
    asked: float,
    query: Query,
    sleep: Callable[[float], None],
) -> str:
    """The token of the one mail of `box` captured after `asked` that was not in `before`, polled up to `MAIL_TRIES` times."""
    for attempt in range(MAIL_TRIES):
        # A mail this request added is a body the owner did not hold before it and that was captured after it was asked.
        fresh = sorted(_links(query(box.database, box.sql, [box.owner]), asked) - before)
        tokens = {m.group(1) for m in (box.pattern.search(t) for t in fresh) if m}
        if len(tokens) > 1:
            # Another request captured a mail in the same window: which one is this request's cannot be told.
            raise proof.LabError(
                "company %s: %d new %ss were captured for its owner, not 1; "
                "another sign-in raced this one" % (company, len(tokens), box.what)
            )
        if tokens:
            (token,) = tokens
            return token
        if attempt + 1 < MAIL_TRIES:
            sleep(MAIL_POLL_S)
    raise proof.LabError("company %s: no %s was captured for its owner" % (company, box.what))


def owner_session(
    company: str,
    *,
    companies: Companies = all_companies,
    query: Query = d1_query,
    post: onboarding.AccountPost = onboarding.account_post,
    api_key: ApiKey = store_api_key,
    call: Call = http_call,
    sleep: Callable[[float], None] = time.sleep,
    clock: Callable[[], float] = time.time,
) -> str:
    """The `access_token` of the company owner's magic-link sign-in."""
    row = company_row(company, companies=companies)
    name = str(row["name"])
    host = names.hosts(name, PRODUCT_DOMAIN)[0]
    database = "account-%s" % name
    owner = _one(
        query(database, OWNER_SQL, [company]), "email", "the owner of company %s" % company
    )
    before = _links(query(database, LINK_SQL, [owner]))
    url = "https://%s%sowner-mail" % (host, onboarding.SUBSCRIPTIONS_PATH)
    asked = clock() - MAIL_SKEW_S
    status, _payload = post(url, api_key(company), {"companyId": company, "ownerEmail": owner})
    if not 200 <= status < 300:
        raise proof.LabError("company %s: the owner-mail call answered HTTP %d" % (company, status))
    token = _await_token(
        company,
        Mailbox(database, owner, LINK_SQL, MAGIC_TOKEN, "magic link"),
        before=before,
        asked=asked,
        query=query,
        sleep=sleep,
    )
    answer = call(
        "POST",
        "https://%s%s" % (host, VERIFY_PATH),
        {"Content-Type": "application/json"},
        json.dumps({"token": token}).encode(),
    )
    if answer.status != 200:
        raise proof.LabError(
            "company %s: the magic-link verify answered HTTP %d" % (company, answer.status)
        )
    if answer.json().get("requiresTwoFactor"):
        raise proof.LabError("company %s: the owner sign-in asks for a second factor" % company)
    if answer.json().get("requiresStepUp"):
        # A server-minted link carries no browser binding, so the verify answers `requiresStepUp` for it (private/account/src/services/auth.service.ts); a verify that answers none is taken as signed in. The owner is passwordless without a factor, so the one answerable step is the confirmation; any other method is refused rather than answered, since the lab holds no password, code or passkey for the owner.
        answer = _confirm_step_up(company, host, answer.json(), call)
    for cookie in answer.header_values("Set-Cookie"):
        got = ACCESS_COOKIE.search(cookie)
        if got:
            accept_terms(company, host, got.group(1), owner, call=call)
            return got.group(1)
    raise proof.LabError("company %s: the magic-link verify set no access_token" % company)


def _confirm_step_up(company: str, host: str, challenge: dict, call: Call) -> HttpAnswer:
    """Answer the `confirm` step-up of the owner's magic-link verify from the same address, as the portal's confirm button does; any other method, or a missing token, is a `LabError`. The token is never put into an error."""
    method = challenge.get("method")
    token = challenge.get("stepUpToken")
    if method != "confirm" or not isinstance(token, str) or not token:
        raise proof.LabError(
            "company %s: the owner sign-in asks for a step-up the lab cannot answer (method %s)"
            % (company, method)
        )
    answer = call(
        "POST",
        "https://%s%s" % (host, STEP_UP_PATH),
        {"Content-Type": "application/json"},
        json.dumps({"stepUpToken": token, "confirm": True}).encode(),
    )
    if answer.status != 200:
        raise proof.LabError(
            "company %s: the magic-link step-up answered HTTP %d" % (company, answer.status)
        )
    return answer


def accept_terms(
    company: str, host: str, cookie: str, owner: str, *, call: Call = http_call
) -> bool:
    """Accept the Terms in force for the signed-in owner, as the portal checkbox does; True when it accepted, False when the owner already satisfied them. The account answers every gated route, `POST /api-tokens` and `/configs` among them, with 403 TERMS_ACCEPTANCE_REQUIRED until then (private/account/src/middleware/terms.ts `requireCurrentTerms`), and the owner `ensureOwner` creates has never seen them. A status or acceptance that is not the documented shape is a `LabError` naming the status.

    Only for an owner a proof made (`proof.is_proof_owner`): anybody else reads the Terms and accepts them in the portal, so an open acceptance of theirs is a `LabError` and nothing is posted."""
    jar = {"Cookie": "access_token=%s" % cookie}
    read = call("GET", "https://%s%s" % (host, TERMS_PATH), jar, None)
    status = read.json()
    if read.status != 200 or not isinstance(status.get("satisfied"), bool):
        raise proof.LabError(
            "company %s: the Terms status read answered HTTP %d" % (company, read.status)
        )
    if status["satisfied"]:
        return False
    if not proof.is_proof_owner(owner):
        raise proof.LabError(
            "company %s: its owner has not accepted the Terms in force, and is not one of our proof addresses, so no script accepts them: the owner signs in to the portal and accepts them, or the proof runs on a company added with the owner proof.proof_owner(<company>)"
            % company
        )
    try:
        body = terms_notice.accept_body(status)
    except ValueError as exc:
        raise proof.LabError("company %s: %s" % (company, exc)) from None
    answer = call(
        "POST",
        "https://%s%s" % (host, TERMS_ACCEPT_PATH),
        {**jar, "Content-Type": "application/json"},
        json.dumps(body).encode(),
    )
    if answer.status != 201 or answer.json().get("accepted") is not True:
        raise proof.LabError(
            "company %s: accepting the Terms answered HTTP %d%s"
            % (company, answer.status, _code(answer))
        )
    return True


def _code(answer: HttpAnswer) -> str:
    """` (<code>)` for an error answer that carries the account's error code, else empty; the code is a fixed identifier, never a value the request carried."""
    code = answer.json().get("code")
    return " (%s)" % code if isinstance(code, str) and code else ""


def _subscription(company: str, *, companies: Companies, query: Query) -> str:
    row = company_row(company, companies=companies)
    database = registry.control_database(str(row.get("region", "")), BENCH)
    return _one(
        query(database, SUBSCRIPTION_SQL, [company]),
        "subscription_id",
        "the subscription of company %s" % company,
    )


# company -> its owner's session, for the length of one proof run: `LiveLab()` is a run, and empties it.
_SESSIONS: dict[str, str] = {}


def reset_sessions(sessions: dict[str, str] = _SESSIONS) -> None:
    sessions.clear()


def live_minter(
    company: str,
    kind: str,
    *,
    session: Callable[[str], str] | None = None,
    companies: Companies = all_companies,
    query: Query = d1_query,
    call: Call = http_call,
    sessions: dict[str, str] = _SESSIONS,
    crypto: Crypto = ts_crypto,
    api_key: ApiKey = store_api_key,
    sleep: Callable[[float], None] = time.sleep,
    clock: Callable[[], float] = time.time,
) -> str:
    """One artifact of `kind`, minted under the owner's session; the session is signed in once per company and shared by every kind (`sessions`)."""
    if kind not in MINTED_KINDS:
        raise proof.LabError("no minter for a %s" % kind)
    cookie = _session_for(
        company, session=session, sessions=sessions, companies=companies, query=query, call=call
    )
    if kind == "session":
        return cookie
    if kind == "config-token":
        world = Owner(company, cookie, companies, query, call, crypto, api_key, sleep, clock)
        return ensure_store(world).token
    if kind == "e2e-envelope":
        bearer = _api_token(
            company, "api-token", cookie, companies=companies, query=query, call=call
        )
        return e2e_envelope(company, bearer, companies=companies, call=call, crypto=crypto)
    return _api_token(company, kind, cookie, companies=companies, query=query, call=call)


def _session_for(
    company: str,
    *,
    session: Callable[[str], str] | None,
    sessions: dict[str, str],
    companies: Companies,
    query: Query,
    call: Call,
) -> str:
    if session is not None:
        return session(company)
    if company not in sessions:
        sessions[company] = owner_session(company, companies=companies, query=query, call=call)
    return sessions[company]


def _api_token(
    company: str, kind: str, cookie: str, *, companies: Companies, query: Query, call: Call
) -> str:
    body = {
        "subscriptionId": _subscription(company, companies=companies, query=query),
        "name": "%s-%s" % (LABEL_PREFIX, kind),
        "scopes": [TOKEN_SCOPES[kind]],
    }
    answer = call(
        "POST",
        "https://%s%s" % (_host(company, companies), TOKENS_PATH),
        {"Content-Type": "application/json", "Cookie": "access_token=%s" % cookie},
        json.dumps(body).encode(),
    )
    token = answer.json().get("token")
    if answer.status != 201 or not isinstance(token, str) or not token:
        raise proof.LabError(
            "company %s: creating a %s answered HTTP %d%s"
            % (company, kind, answer.status, _code(answer))
        )
    return token


def mint(company: str, kind: str, *, minter: Minter = live_minter) -> str:
    return minter(company, kind)


def _verdict(kind: str, status: int) -> proof.Answer:
    if 200 <= status < 300:
        return proof.Answer(True)
    if status in REFUSED:
        return proof.Answer(False, "HTTP %d" % status)
    raise proof.LabError("the %s probe answered HTTP %d" % (kind, status))


def present(
    company: str,
    kind: str,
    artifact: str,
    *,
    send: Send = _send,
    call: Call = http_call,
    companies: Companies = all_companies,
) -> proof.Answer:
    if kind not in MINTED_KINDS:
        raise proof.LabError("no probe presents a %s" % kind)
    host = _host(company, companies)
    if kind == "session":
        return _verdict(
            kind, send("https://%s%s" % (host, ME_PATH), {"Cookie": "access_token=%s" % artifact})
        )
    if kind == "config-token":
        answer = call(
            "POST",
            "https://%s%s" % (host, CONFIG_SESSION_PATH),
            {"X-Config-Token": artifact, "Content-Type": "application/json"},
            b"{}",
        )
        return _verdict(kind, answer.status)
    if kind == "e2e-envelope":
        answer = call(
            "POST",
            "https://%s%s" % (host, TUNNEL_PATH),
            {"Content-Type": "application/json"},
            artifact.encode(),
        )
        return _tunnel_verdict(answer)
    bearer = {"Authorization": "Bearer %s" % artifact}
    if kind == "api-token":
        return _verdict(kind, send("https://%s%s" % (host, STATUS_PATH), bearer))
    answer = call(
        "POST",
        "https://%s%s" % (host, INTROSPECT_PATH),
        {**bearer, "Content-Type": "application/json"},
        json.dumps({"token": "self", "self": True}).encode(),
    )
    return _verdict(kind, answer.status)


def _tunnel_verdict(answer: HttpAnswer) -> proof.Answer:
    """An envelope the company opened is judged by its inner status; one it could not open is refused."""
    if answer.status == 200:
        inner = answer.json().get("status")
        if not isinstance(inner, int) or isinstance(inner, bool):
            raise proof.LabError("the tunnel answered 200 with no inner status")
        return _verdict("e2e-envelope (inner)", inner)
    if answer.status == 400 and answer.json().get("error") == TUNNEL_SEALED_FAILURE:
        return proof.Answer(False, "HTTP 400 (%s)" % TUNNEL_SEALED_FAILURE)
    raise proof.LabError("the e2e-envelope probe answered HTTP %d" % answer.status)


# ---- the config store and the sealed request (`config-token`, `e2e-envelope`, and V7's console command)


@dataclasses.dataclass(frozen=True)
class Owner:
    """A company owner's signed-in world: the session cookie and the seams every store call takes."""

    company: str
    cookie: str
    companies: Companies
    query: Query
    call: Call
    crypto: Crypto
    api_key: ApiKey
    sleep: Callable[[float], None]
    clock: Callable[[], float]

    def host(self) -> str:
        return _host(self.company, self.companies)

    def send(
        self, method: str, path: str, doc: object = None, headers: dict[str, str] | None = None
    ) -> HttpAnswer:
        """One request to the company's account host under the owner's session cookie."""
        sent = {"Cookie": "access_token=%s" % self.cookie, **(headers or {})}
        body = None
        if doc is not None:
            sent["Content-Type"] = "application/json"
            body = json.dumps(doc).encode()
        return self.call(method, "https://%s%s" % (self.host(), path), sent, body)


@dataclasses.dataclass(frozen=True)
class StoreKeys:
    store_id: str
    cek: str  # base64, held in memory for one proof run
    token: str  # a fresh config token
    configs: int


def store_recovery_code(*, env: Mapping[str, str] | None = None) -> str:
    """The recovery code that opens the store's recovery slot: the operator's kit from the portal, read from `ENTERPRISE_PROOF_RECOVERY_CODE` and never stored by the lab."""
    value = (os.environ if env is None else env).get(RECOVERY_CODE_ENV, "").strip()
    if not value:
        raise proof.LabError(
            "%s is not set (the recovery code the portal showed when the store was set up)"
            % RECOVERY_CODE_ENV
        )
    return value


# The account's coded 503 for a console leg no executor can serve (private/account/src/routes/console.ts `consoleUnavailable`).
CONSOLE_UNAVAILABLE = "CONSOLE_EXECUTION_UNAVAILABLE"
REFUSAL_HINTS = {
    CONSOLE_UNAVAILABLE: "the company's account Worker holds no EXECUTOR_MODE=proxy secret; the onboarding "
    "`deploy` step switches it on after the proxy smoke (rediacc_ci.deploy.console_executor --enable)",
}


def _refusal(answer: HttpAnswer) -> str:
    """`: <error> (<code>, reason <reason>)` for a refused answer: the account's error message, its code (a relayed executor code rides at the top level too) and its `reason`, plus what the code means when the lab knows it. Only those fields are quoted, never the raw body, because an error answer on a config route can carry a rotated config token. A body that names nothing says so, so a gateway page (a cold container's HTML) never reads as a coded refusal."""
    doc = answer.json()
    message = " ".join(str(doc.get("error") or "").split())[:BODY_START]
    code, reason = doc.get("code"), doc.get("reason")
    tags = [str(t) for t in (code, reason and "reason %s" % reason) if isinstance(t, str) and t]
    if not message and not tags:
        kind = (answer.header_values("content-type") or ["no content type"])[0]
        return ": the body names no error (%s, %d bytes)" % (kind, len(answer.body))
    out = ": " + (message or "no message") + (" (%s)" % ", ".join(tags) if tags else "")
    hint = REFUSAL_HINTS.get(code) if isinstance(code, str) else None
    return out + ("; " + hint if hint else "")


def _expect(answer: HttpAnswer, statuses: tuple[int, ...], company: str, what: str) -> dict:
    if answer.status not in statuses:
        raise proof.LabError(
            "company %s: %s answered HTTP %d%s" % (company, what, answer.status, _refusal(answer))
        )
    return answer.json()


def _owner_address(world: Owner) -> tuple[str, str]:
    name = str(company_row(world.company, companies=world.companies)["name"])
    database = "account-%s" % name
    owner = _one(
        world.query(database, OWNER_SQL, [world.company]),
        "email",
        "the owner of company %s" % world.company,
    )
    return database, owner


def elevate(world: Owner) -> None:
    """Elevate the owner's session through the reauth mail, the one headless step-up (ops/login_bench.py `reenrol`)."""
    database, owner = _owner_address(world)
    box = Mailbox(database, owner, REAUTH_SQL, REAUTH_TOKEN, "reauth link")
    before = _links(world.query(database, REAUTH_SQL, [owner]))
    asked = world.clock() - MAIL_SKEW_S
    _expect(world.send("POST", REAUTH_PATH, {}), (200,), world.company, "the reauth mail call")
    token = _await_token(
        world.company, box, before=before, asked=asked, query=world.query, sleep=world.sleep
    )
    done = _expect(
        world.send("POST", REAUTH_VERIFY_PATH, {"token": token}),
        (200,),
        world.company,
        "the reauth verify",
    )
    if done.get("elevated") is not True:
        raise proof.LabError("company %s: the reauth verify did not elevate" % world.company)


def _enrol_second_factor(world: Owner) -> tuple[str, str]:
    """Turn TOTP on for the owner; returns (seed, the code `enable` spent)."""
    status = _expect(world.send("GET", TFA_STATUS_PATH), (200,), world.company, "the 2FA status")
    if status.get("enabled"):
        raise proof.LabError(
            "company %s: its owner already has a second factor the proof does not hold"
            % world.company
        )
    seed = _expect(world.send("POST", TFA_SETUP_PATH, {}), (200,), world.company, "the 2FA setup")
    secret = seed.get("secret")
    try:
        totp.decode_seed(secret if isinstance(secret, str) else "")
    except totp.TotpError:
        raise proof.LabError(
            "company %s: the 2FA setup answered no usable seed" % world.company
        ) from None
    code = login_bench.fresh_code(str(secret), world.clock, world.sleep)
    _expect(
        world.send("POST", TFA_ENABLE_PATH, {"code": code}), (200,), world.company, "the 2FA enable"
    )
    return str(secret), code


def _drop_second_factor(world: Owner, seed: str, spent: str) -> None:
    code = login_bench.distinct_code(seed, spent, world.clock, world.sleep)
    _expect(
        world.send("POST", TFA_DISABLE_PATH, {"code": code}),
        (200,),
        world.company,
        "the 2FA disable",
    )


def _under_second_factor[T](world: Owner, action: Callable[[], T]) -> T:
    """Run `action` while the owner holds a TOTP factor, and drop the factor again whatever `action` did, an interrupt or exit included: `requireTwoFactor` gates the store setup and the store bootstrap (private/account/src/routes/configs.ts), and the owner's magic-link sign-in has no second factor to answer. The session is elevated first, since `/auth/2fa/setup`, `/enable` and `/disable` sit behind `requireElevated`. When `action` raised, a failing drop is named in a note on `action`'s error, which is the one re-raised."""
    elevate(world)
    seed, spent = _enrol_second_factor(world)
    try:
        result = action()
    except BaseException as exc:  # KeyboardInterrupt and SystemExit too (review 4e605596.1)
        try:
            _restore(
                lambda: _drop_second_factor(world, seed, spent),
                "disabling the owner's second factor of company %s failed (its magic-link sign-in now asks "
                "for one)" % world.company,
            )
        except _RestoreError as back:
            exc.add_note(str(back))
        raise
    _drop_second_factor(world, seed, spent)
    return result


def _open_store(world: Owner, store_id: str, configs: int, recovery_code: str) -> StoreKeys:
    """Open an existing store through its recovery slot: a fresh config token and the CEK. The bootstrap runs under the same short-lived second factor as the setup, since `POST /configs/bootstrap-session` is `requireTwoFactor` gated too."""
    slot = _under_second_factor(
        world,
        lambda: _expect(
            world.send("POST", BOOTSTRAP_PATH, {"storeId": store_id, "method": "recovery"}),
            (200,),
            world.company,
            "the store bootstrap",
        ),
    )
    token = slot.get("token")
    if not isinstance(token, str) or not token:
        raise proof.LabError("company %s: the store bootstrap answered no token" % world.company)
    opened = world.crypto(
        {
            "op": "unwrap",
            "recoveryCode": recovery_code,
            "kdfParams": slot.get("kdfParams"),
            "wrappedCek": slot.get("wrappedCek"),
            "serverSecret": slot.get("serverSecret"),
        }
    )
    return StoreKeys(store_id, str(opened.get("cek") or ""), token, configs)


def ensure_store(world: Owner) -> StoreKeys:
    """The company's config store, opened through its recovery slot. A company without a store is refused: setup needs a passkey registration the lab cannot make."""
    info = _expect(world.send("GET", STORE_INFO_PATH), (200,), world.company, "the store info")
    if info.get("configured") is not True:
        raise proof.LabError(
            "company %s has no config store: setup needs a passkey slot with a verified WebAuthn "
            "registration, so the owner sets it up in the portal first and saves the recovery kit"
            % world.company
        )
    store_id = str(info.get("storeId") or "")
    if not store_id:
        raise proof.LabError("company %s: a configured store names no id" % world.company)
    return _open_store(world, store_id, int(info.get("configCount") or 0), store_recovery_code())


def e2e_envelope(
    company: str,
    bearer: str,
    *,
    companies: Companies = all_companies,
    call: Call = http_call,
    crypto: Crypto = ts_crypto,
) -> str:
    """`GET /licenses/status` under `bearer`, sealed to the X25519 key the company's server-info publishes."""
    host = _host(company, companies)
    info = _expect(
        call("GET", "https://%s%s" % (host, SERVER_INFO_PATH), {}, None),
        (200,),
        company,
        "the server-info read",
    )
    keys = (info.get("e2e") or {}).get("keys") if isinstance(info.get("e2e"), dict) else None
    usable = [
        k for k in keys or [] if isinstance(k, dict) and k.get("keyId") and k.get("publicKeySpki")
    ]
    if len(usable) != 1:
        raise proof.LabError("company %s publishes %d E2E keys, not 1" % (company, len(usable)))
    envelope = crypto(
        {
            "op": "seal-request",
            "publicKey": usable[0]["publicKeySpki"],
            "keyId": usable[0]["keyId"],
            "method": "GET",
            "path": STATUS_PATH,
            "headers": {"Authorization": "Bearer %s" % bearer},
            "body": None,
        }
    )
    return json.dumps(envelope, sort_keys=True)


# ==== box V1: the caller-side signer probe (`proof signer`)
#
# A signer Worker has no route, so the proof asks a caller to ask it: `POST /account/api/v1/subscriptions/signer-probe` on the caller's own host (private/account/src/services/signer-probe.service.ts) makes one canned request through that Worker's `LICENSE_SIGNER` binding and answers `{ok, body, props}` or `{ok: false, error: <code>}`. The route answers on bench alone (404 elsewhere, before any key is read) and under the answering Worker's own `ACCOUNT_SERVER_API_KEY`.
#
# TWO KINDS OF CALLER. A bench region's account Worker (`account-bench`, `account-bench-<r>`) answers on that region's bench host (regions.json `bench.host`) under the shared key, which the `enterprise` profile (`PROFILE`) binds alongside the Cloudflare pair. A bench company's `account-<name>` answers on its own account host (`names.hosts`) under the company's own key, read from OpenBao (`store_api_key`); every bench company Worker carries `ENVIRONMENT = "bench"` and binds `LICENSE_SIGNER` through workers/account/enterprise.template.toml. Any other caller is a `LabError` before a request is sent. A company Worker builds its requests on its own subscription, so of the scope cases it is asked only `proof.COMPANY_SCOPE_CODES`.
#
# RENEWAL. `renew(caller)` sends the licence last issued to the caller in this run back as the `renew` kind, and the account server signs its successor (next sequence, chained to the presented payload) through the same binding; an admitted renewal becomes the caller's current licence. A caller with no licence yet is issued one first, and a refused issue is the renewal's answer.
#
# THE PROPS ARE READ WHERE THEY LAND. `signer_props` is the `whoami` kind: the signer's `probe()` reports the `ctx.props` it sees. The Cloudflare API is no witness: neither `/workers/scripts/<name>/settings` nor `/versions/<id>` returns a service binding's `props` (read 2026-11-12 for account-bench, whose deploys upload them), so a reader of that API saw `{}` on a binding that carries them.
#
# A REFUSAL IS A SIGNER CODE OR NOTHING. A 200 with `ok: false` is a refusal and carries the code (`SIGNER_*`, or `LICENCE_*` for `verify`); any other status, or a body without a verdict, is a `LabError`, so a probe that is down, unauthorised or unmounted never passes a refusal claim. An admitted `licence` was checked by the account server against its public key (payload, key id and Ed25519 signature) before it answered, and is kept per caller for `current_licence_works`, which sends it back as the `verify` kind: no signer is asked, so it answers while the signer is stopped.

SIGNER_PROBE_PATH = "/account/api/v1/subscriptions/signer-probe"
BENCH_CALLER = "account-bench"  # the eu bench's live account Worker name, which PLAN-multi-region-bench M2 recreates as `account-bench-eu`; the other regions' are `account-bench-<r>` (`bench_origin`)
SERVER_API_KEY_ENV = "ACCOUNT_SERVER_API_KEY"
# The kinds `issue` asks for; the route's own list is private/account/src/services/signer-probe.service.ts SIGNER_PROBE_KINDS.
ISSUE_KINDS: tuple[str, ...] = ("licence", "certificate", *proof.SCOPE_CASES)
SIGNED_PARTS = ("payload", "signature", "publicKeyId")
# (caller, kind, signed licence or None) -> the route's JSON answer.
SignerProbe = Callable[[str, str, "dict[str, str] | None"], dict]
_LICENCES: dict[str, dict[str, str]] = {}


def reset_licences(licences: dict[str, dict[str, str]] = _LICENCES) -> None:
    licences.clear()


def bench_origin(caller: str) -> str:
    """`https://<host>` of the bench region whose account Worker is `caller`, or "" when it is none's."""
    for b in bench_objects():
        if b["workerName"] == caller:
            return "https://%s" % b["host"]
    return ""


def _probe_target(
    caller: str,
    *,
    companies: Companies,
    api_key: ApiKey,
    env: Mapping[str, str] | None,
) -> tuple[str, str]:
    """(origin, API key) of the caller's probe route: a bench region's account Worker (`account-bench`, `account-bench-us`, ...) at its own host under the shared key, a live bench company's account Worker under the company's own."""
    shared_host = bench_origin(caller)
    if shared_host:
        key = (os.environ if env is None else env).get(SERVER_API_KEY_ENV, "")
        if not key:
            raise proof.LabError(
                "%s is not set (bws_env exec --profile %s)" % (SERVER_API_KEY_ENV, PROFILE)
            )
        return shared_host, key
    name = caller.removeprefix("account-")
    row = next(
        (
            r
            for r in live_companies(BENCH, companies=companies)
            if caller.startswith("account-") and str(r.get("name")) == name
        ),
        None,
    )
    if row is None:
        raise proof.LabError(
            "%s: no signer probe to ask (neither a bench account Worker, %s, nor a live bench company's account Worker)"
            % (caller, ", ".join(sorted(b["workerName"] for b in bench_objects())))
        )
    return "https://%s" % names.hosts(name, PRODUCT_DOMAIN)[0], api_key(str(row["id"]))


def signer_probe(
    caller: str,
    kind: str,
    signed: dict[str, str] | None = None,
    *,
    call: Call = http_call,
    env: Mapping[str, str] | None = None,
    companies: Companies = all_companies,
    api_key: ApiKey = store_api_key,
) -> dict:
    """One probe request on `caller`'s host; a non-200 answer or a body with no verdict is a `LabError`."""
    origin, key = _probe_target(caller, companies=companies, api_key=api_key, env=env)
    request: dict[str, object] = {"kind": kind}
    if signed is not None:
        request["signed"] = signed
    answer = call(
        "POST",
        origin + SIGNER_PROBE_PATH,
        {"X-API-Key": key, "Content-Type": "application/json"},
        json.dumps(request).encode(),
    )
    if answer.status != 200:
        raise proof.LabError(
            "%s: the signer probe (%s) answered HTTP %d" % (caller, kind, answer.status)
        )
    doc = answer.json()
    if not isinstance(doc.get("ok"), bool):
        raise proof.LabError("%s: the signer probe (%s) answered no verdict" % (caller, kind))
    return doc


def _probe_answer(caller: str, kind: str, doc: dict) -> proof.Answer:
    if doc["ok"]:
        body = doc.get("body")
        return proof.Answer(
            True, body={str(k): str(v) for k, v in body.items()} if isinstance(body, dict) else {}
        )
    error = doc.get("error")
    if not isinstance(error, str) or not error:
        raise proof.LabError("%s: the signer probe (%s) refused with no code" % (caller, kind))
    return proof.Answer(False, error)


def signer_props(caller: str, *, probe: SignerProbe = signer_probe) -> dict[str, str]:
    """The binding props the caller's signer reads from `ctx.props`, as its `probe()` reports them."""
    doc = probe(caller, "whoami", None)
    if not doc["ok"]:
        raise proof.LabError(
            "%s: the signer probe could not reach the signer (%s)" % (caller, doc.get("error"))
        )
    props = doc.get("props")
    return {str(k): str(v) for k, v in props.items()} if isinstance(props, dict) else {}


def issue(
    caller: str,
    kind: str,
    *,
    probe: SignerProbe = signer_probe,
    licences: dict[str, dict[str, str]] = _LICENCES,
) -> proof.Answer:
    if kind not in ISSUE_KINDS:
        raise proof.LabError("the signer probe issues no %r" % kind)
    answer = _probe_answer(caller, kind, probe(caller, kind, None))
    if kind == "licence" and answer.ok:
        _keep(caller, answer, licences)
    return answer


def _keep(caller: str, answer: proof.Answer, licences: dict[str, dict[str, str]]) -> None:
    parts = {k: answer.body.get(k, "") for k in SIGNED_PARTS}
    if not all(parts.values()):
        raise proof.LabError("%s: the admitted licence carries no signed parts" % caller)
    licences[caller] = parts


def renew(
    caller: str,
    *,
    probe: SignerProbe = signer_probe,
    licences: dict[str, dict[str, str]] = _LICENCES,
) -> proof.Answer:
    """The caller's current licence renewed through its signer; one is issued first when the run holds none."""
    if caller not in licences:
        first = issue(caller, "licence", probe=probe, licences=licences)
        if not first.ok:
            return first
    answer = _probe_answer(caller, "renew", probe(caller, "renew", licences[caller]))
    if answer.ok:
        _keep(caller, answer, licences)
    return answer


def current_licence_works(
    caller: str,
    *,
    probe: SignerProbe = signer_probe,
    licences: dict[str, dict[str, str]] = _LICENCES,
) -> bool:
    """The licence last issued to `caller` in this run still verifies on its account server, no signer asked."""
    signed = licences.get(caller)
    if signed is None:
        raise proof.LabError("no licence was issued to %s in this run" % caller)
    return _probe_answer(caller, "verify", probe(caller, "verify", signed)).ok


# ==== box V7: the proxy and executor (`proof proxy`)
#
# The `enterprise proof proxy` readers (agent/plans/PLAN-enterprise-isolation.md, box V7). SEAMS binds them by name; the proxy token's `mint` and `present` are box V6's.
#
# `durable_object(company)` is the id of the `OrgExecutor` Durable Object namespace whose script is the company's `proxy-<name>` (`/workers/durable_objects/namespaces`). `container_app(company)` is the id of the Containers application backed by that namespace (`/containers/applications`, matched on `durable_objects.namespace_id`). Each answers an opaque id, never a name, and a company with none, or with more than one, is a `LabError`.
#
# THE ALLOWLIST FROM ONE VANTAGE POINT. This machine is the only place a request comes from, so the proof never asks for a request from another address: it lists this machine for the listed case and lists only `proof.FOREIGN_IP` (TEST-NET-1) for the foreign cases, which puts this machine off the list. `egress_ips()` is this machine's public address per family as Cloudflare sees it (`https://1.1.1.1/cdn-cgi/trace` and its IPv6 twin, through `ops.bench_access.detect_public_ips`), so whichever family a request to the company host takes, its address is on a list that names this machine.
#
# `set_allowlist(company, ips)` writes the control row's `scope.allow_ips` (box C2's `lifecycle.update`), regenerates the company's two configs with `ALLOW_IPS` (onboarding's `configs` step, against the company's existing `account-<name>` D1, never creating one), redeploys both Workers (onboarding's `deploy` step) and waits `ALLOWLIST_SETTLE_S` for the new version to serve. An empty list clears it. Any failure puts the previous `scope.allow_ips` back and deploys that list again, so the control row and the Workers agree; when either of those two repairs fails too, the error carries a note saying so. `request_from(company, method=, path=)` sends one request from this machine to the company's account host and answers the status; a 403 whose body is not the allowlist's own refusal (workers/proxy/src/ip-allowlist.ts) is a `LabError`, so a WAF or a token refusal never reads as the allowlist blocking.
#
# A CONSOLE COMMAND, AS THE PORTAL RUNS ONE. `console_command(company)` drives the web console's three legs headlessly (private/account/src/routes/console.ts) as the owner. First it gets the company's config store and its CEK from box V6's `ensure_store`. It pushes one org-wide config when the store holds none, because the executor decrypts the org's shared config before it runs anything (packages/cli/src/services/serve/container-config.ts `pickConfig`). Then `POST /console/session` opens an executor session, the CEK is sealed to the session's X25519 key (`cekHandoffEncrypt`) and granted through `POST /console/session/:id/cek`, and `POST /console/exec` runs `CONSOLE_PATH_KEY` with the session in `X-Config-Session`. `datastore list` is proxy-capable (checked against the contract before anything is sent) and reads only the decrypted config, so it reaches no machine. The answer is the stream's final `result` line: success with exit code 0 is admitted, anything else is refused with its exit code, and a stream with no `result` line is refused as such. The contract version is the executor's own: when the executor answers 409 `contract_version_mismatch`, the one retry carries the `executorContractVersion` it named, since a source-tree contract version (`dev`) never matches a released executor.


EXECUTOR_CLASS = "OrgExecutor"
ALLOWLIST_STEPS = ("configs", "deploy")
BODY_START = 80
ALLOWLIST_SETTLE_S = 30.0
# workers/proxy/src/ip-allowlist.ts `allowlistRefusal`, the body of its 403; one copy, which the deploy smokes read too.
ALLOWLIST_REFUSAL = deploy_proxy.ALLOWLIST_REFUSAL


def _proxy_worker(company: str, companies: Companies) -> str:
    return "proxy-%s" % company_row(company, companies=companies)["name"]


def durable_object(
    company: str,
    *,
    listing: Listing = cf_list,
    companies: Companies = all_companies,
) -> str:
    script = _proxy_worker(company, companies)
    found = [
        str(n.get("id", ""))
        for n in listing(account_path("/workers/durable_objects/namespaces"))
        if isinstance(n, dict) and n.get("script") == script and n.get("class") == EXECUTOR_CLASS
    ]
    if len(found) != 1 or not found[0]:
        raise proof.LabError(
            "company %s has %d %s namespaces, not 1" % (company, len(found), EXECUTOR_CLASS)
        )
    return found[0]


def container_app(
    company: str,
    *,
    listing: Listing = cf_list,
    api: Api = cf_get,
    companies: Companies = all_companies,
) -> str:
    namespace = durable_object(company, listing=listing, companies=companies)
    apps = api(account_path("/containers/applications")) or []
    found = [
        str(a.get("id", ""))
        for a in apps
        if isinstance(a, dict) and (a.get("durable_objects") or {}).get("namespace_id") == namespace
    ]
    if len(found) != 1 or not found[0]:
        raise proof.LabError(
            "company %s has %d container applications, not 1" % (company, len(found))
        )
    return found[0]


CONSOLE_PATH = "/account/api/v1/console"
CONSOLE_PATH_KEY = "datastore list"
CONTRACT_MISMATCH = "contract_version_mismatch"


def proof_config(config_id: str) -> dict:
    """The one org-wide config the proof pushes into an empty store: no machine, no secret."""
    return {
        "schemaVersion": 3,
        "id": config_id,
        "version": 1,
        "resources": {},
        "encryption": {"mode": "plaintext"},
    }


def _push_proof_config(world: Owner, keys: StoreKeys) -> None:
    """Push `proof_config` as version 1 through the config-token plane, as the portal's first save does."""
    session = _expect(
        world.call(
            "POST",
            "https://%s%s" % (world.host(), CONFIG_SESSION_PATH),
            {"X-Config-Token": keys.token, "Content-Type": "application/json"},
            b"{}",
        ),
        (200,),
        world.company,
        "the config session",
    )
    rotated = session.get("newServerToken")
    if not isinstance(rotated, str) or not rotated:
        raise proof.LabError("company %s: the config session rotated no token" % world.company)
    config_id = str(uuid.uuid4())
    payload = world.crypto(
        {
            "op": "push",
            "config": proof_config(config_id),
            "version": 1,
            "sdkEpoch": session.get("sdkEpoch"),
            "sdkDerived": session.get("sdk_derived"),
            "cek": keys.cek,
            "storeId": keys.store_id,
            "cekGeneration": session.get("cekGeneration"),
        }
    )
    body = {
        "version": 1,
        "encryptedBlob": payload.get("encryptedBlob"),
        "sdkEpoch": session.get("sdkEpoch"),
        "envelope": payload.get("envelope"),
    }
    _expect(
        world.call(
            "PUT",
            "https://%s%s/%s" % (world.host(), CONFIGS_PATH, config_id),
            {"X-Config-Token": rotated, "Content-Type": "application/json"},
            json.dumps(body).encode(),
        ),
        (200, 201),
        world.company,
        "the config push",
    )


def _exec_result(body: bytes) -> proof.Answer:
    """The verdict of an NDJSON exec stream: its last `result` line (packages/shared/src/cli-contract/wire.ts `StreamLine`)."""
    result: object = None
    for line in body.decode("utf-8", "replace").splitlines():
        try:
            doc = json.loads(line)
        except ValueError:
            continue
        if isinstance(doc, dict) and doc.get("kind") == "result":
            result = doc.get("result")
    if not isinstance(result, dict):
        return proof.Answer(False, "the exec stream ended without a result")
    code = result.get("exitCode")
    if result.get("success") is True and code == 0:
        return proof.Answer(True)
    return proof.Answer(False, "exit code %s" % code)


def console_command(
    company: str,
    *,
    session: Callable[[str], str] | None = None,
    companies: Companies = all_companies,
    query: Query = d1_query,
    call: Call = http_call,
    sessions: dict[str, str] = _SESSIONS,
    crypto: Crypto = ts_crypto,
    api_key: ApiKey = store_api_key,
    sleep: Callable[[float], None] = time.sleep,
    clock: Callable[[], float] = time.time,
) -> proof.Answer:
    contract = crypto({"op": "contract", "pathKey": CONSOLE_PATH_KEY})
    if contract.get("proxyCapable") is not True:
        raise proof.LabError("%r is not a proxy-capable command in the contract" % CONSOLE_PATH_KEY)
    cookie = _session_for(
        company, session=session, sessions=sessions, companies=companies, query=query, call=call
    )
    world = Owner(company, cookie, companies, query, call, crypto, api_key, sleep, clock)
    keys = ensure_store(world)
    if keys.configs == 0:
        _push_proof_config(world, keys)
    opened = _expect(
        world.send("POST", CONSOLE_PATH + "/session", {}),
        (200, 201),
        company,
        "the console session",
    )
    session_id, public_key = opened.get("sessionId"), opened.get("publicKey")
    if not isinstance(session_id, str) or not session_id or not isinstance(public_key, str):
        raise proof.LabError("company %s: the console session answered no session key" % company)
    sealed = crypto({"op": "seal-cek", "cek": keys.cek, "publicKey": public_key})
    _expect(
        world.send(
            "POST", "%s/session/%s/cek" % (CONSOLE_PATH, urllib.parse.quote(session_id)), sealed
        ),
        (200, 201),
        company,
        "the console CEK grant",
    )
    version = str(contract.get("version") or "")
    for _attempt in range(2):
        request = {
            "contractVersion": version,
            "pathKey": CONSOLE_PATH_KEY,
            "params": {},
            "positionals": {},
        }
        ran = world.send("POST", CONSOLE_PATH + "/exec", request, {"X-Config-Session": session_id})
        named = ran.json().get("executorContractVersion") if ran.status == 409 else None
        if (
            ran.json().get("error") == CONTRACT_MISMATCH
            and isinstance(named, str)
            and named != version
        ):
            version = named
            continue
        if not 200 <= ran.status < 300:
            return proof.Answer(False, "HTTP %d" % ran.status)
        return _exec_result(ran.body)
    return proof.Answer(False, "the executor refused its own contract version")


AllowUpdate = Callable[[str, Sequence[str]], None]
D1Ids = Callable[[], dict[str, str]]


def egress_ips(*, fetch: Callable[[str], str] | None = None) -> list[str]:
    try:
        return bench_access.detect_public_ips(fetch)
    except bench_access.AccessError as exc:
        raise proof.LabError(str(exc)) from None


def _update_scope(name: str, ips: Sequence[str]) -> None:
    try:
        lifecycle.update(
            cli.lifecycle_context(lifecycle, bench=BENCH, bao_path=bao_path()),
            name,
            allow_ips=list(ips),
        )
    except lifecycle.LifecycleError as exc:
        raise proof.LabError(str(exc)) from None


def _d1_ids() -> dict[str, str]:
    try:
        return control_db.database_ids(control_db.run_wrangler)
    except control_db.ControlDbError as exc:
        raise proof.LabError(str(exc)) from None


SCOPE_IPS_SQL = "SELECT allow_ips FROM scope WHERE company_id = ?"


def _scope_ips(rows: list[dict], company: str) -> list[str]:
    """The control row's `scope.allow_ips` (a JSON list, or NULL for none)."""
    if len(rows) != 1:
        raise proof.LabError("company %s has %d scope rows, not 1" % (company, len(rows)))
    raw = rows[0].get("allow_ips")
    if not raw:
        return []
    try:
        ips = json.loads(raw) if isinstance(raw, str) else raw
    except ValueError:
        ips = None
    if not isinstance(ips, list):
        raise proof.LabError("company %s: its scope.allow_ips is not a JSON list" % company)
    return [str(i) for i in ips]


def set_allowlist(
    company: str,
    ips: Sequence[str],
    *,
    companies: Companies = all_companies,
    query: Query = d1_query,
    update: AllowUpdate = _update_scope,
    d1_ids: D1Ids = _d1_ids,
    actions: dict[str, onboarding.Action] | None = None,
    sleep: Callable[[float], None] = time.sleep,
) -> None:
    row = company_row(company, companies=companies)
    name, region = str(row["name"]), str(row.get("region", ""))
    database = "account-%s" % name
    uuid = d1_ids().get(database, "")
    if not uuid:
        raise proof.LabError("company %s has no account D1 to configure against" % company)
    previous = _scope_ips(
        query(registry.control_database(region, BENCH), SCOPE_IPS_SQL, [company]), company
    )

    def apply(wanted: Sequence[str]) -> None:
        # `configs` and `deploy` read the name, region, allowlist and bench flag only (onboarding.py `write_configs`,
        # `deploy_both`); `owner` and `storage_gb` feed the audit, subscription and lookup steps, which are not run here.
        req = onboarding.Request(
            name=name, region=region, owner="", storage_gb=0, allow_ips=tuple(wanted), bench=BENCH
        )
        ctx = onboarding.Context(
            plan=onboarding.plan_for(req, company),
            query=control_db.transport(),
            details={"d1": uuid},
            now=onboarding.utc_now(),
        )
        steps = actions if actions is not None else onboarding.live_actions()
        for step in ALLOWLIST_STEPS:
            try:
                steps[step](ctx)
            except onboarding.OnboardingError as exc:
                raise proof.LabError(str(exc)) from None

    update(name, ips)
    try:
        apply(ips)
        sleep(ALLOWLIST_SETTLE_S)
    except (
        Exception
    ) as exc:  # put the row back, then re-raise it; an interrupt or exit is never restored
        failures: list[str] = []
        try:
            _restore(
                lambda: update(name, previous),
                "putting scope.allow_ips of company %s back to %s failed (its Workers may still serve the "
                "new list)" % (company, previous),
            )
        except _RestoreError as back:
            failures.append(str(back))
        else:
            # A step that already published a Worker with the new list left it serving that list, so the
            # previous one is deployed again: the row and the Workers agree again, or the error says they do not.
            try:
                _restore(
                    lambda: apply(previous),
                    "redeploying the previous list %s for company %s failed (its Workers may still serve the "
                    "new list)" % (previous, company),
                )
            except _RestoreError as back:
                failures.append(str(back))
        if failures:
            exc.add_note("; and ".join(failures))
        raise


class _RestoreError(Exception):
    """A restore step failed; its text is the note the original error gets."""


def _restore(step: Callable[[], None], what: str) -> None:
    """Run one restore step; whatever it raises becomes `_RestoreError`, so the original error is never replaced."""
    try:
        step()
    except Exception as back:
        raise _RestoreError("%s: %s" % (what, back)) from back


def request_from(
    company: str,
    *,
    method: str,
    path: str,
    call: Call = http_call,
    companies: Companies = all_companies,
) -> int:
    body = b"{}" if method == "POST" else None
    headers = {"Content-Type": "application/json"} if body is not None else {}
    answer = call(method, "https://%s%s" % (_host(company, companies), path), headers, body)
    if answer.status == proof.HTTP_FORBIDDEN and answer.json().get("error") != ALLOWLIST_REFUSAL:
        start = " ".join(answer.body.decode("utf-8", "replace").split())[:BODY_START]
        raise proof.LabError(
            "%s %s answered a 403 that is not the allowlist's refusal (body starts: %r)"
            % (method, path, start)
        )
    return answer.status


# ==== box V5: the release rehearsal reset (`proof release`)
#
# `reset_release(version)` takes `version`'s progress out of every bench control database, so a rehearsal meets companies that have not taken it: the `rollout` rows of that version and its `ring-resmoke` audit rows, the two things of a version's progress the ring runner reads (`rings_run.read_world`). The proof rehearses the version edge runs, so without the reset a stop latched by an earlier rehearsal of the same version stops the next one before its planted failure (the 2026-11-24 `proof release --bench` run was stopped by the 2026-11-22 stop of `proof-ring-canary`), and a rehearsal that finished leaves nothing to stop. The `deploy-record` audit rows stay: `proof cost` reads them.
#
# Only proof companies' rows, and the ring-level re-smoke rows, are taken out. The deletes name the proof company ids they take (`company_id IN (SELECT value FROM json_each(?))`), never the whole version, so a company that is not a `proof-*` company of the bench control databases (or is in none of them) keeps every row, and the reset never rewrites the history of a company the lab did not create. The two refusals left name what the lab cannot clear without deleting a foreign row: a foreign company whose last rollout row of the version is `failed` latches the ring runner's stop (`rings.decide`), which would stop the rehearsal before its planted failure, so it is a `LabError` naming the company and the `--resume` that clears it, raised before anything is deleted. A foreign company that finished, or has not started, the version blocks nothing and is left as it is. Returns the proof company ids whose rows were taken out.
#
# THE EMPTY ID IS A RING-LEVEL ROW, NOT A COMPANY (bench 2026-12-20, `proof release --bench` rc 1: "rows of 4.0.1 name , cd33be6e4c499a226"). `rings_run._resmoke` writes its `ring-resmoke` audit row once per control database and ring, with `company_id` NULL, since the row says "ring X was re-smoked for V", not that one company was; `audit.company_id` is nullable, while `rollout.company_id` is NOT NULL and a foreign key (private/account/control/migrations/0001_control.sql), so only an audit row can be empty. The old reset read NULL as the id "" and refused it as a foreign company, so every rehearsal after a ring re-smoke was refused for good. A NULL row belongs to no company, so it is taken out (`company_id IS NULL`) with the proof companies' rows. The writer stays as it is: attributing one row to one company of the ring would misstate it, and `rings_run.read_world` reads only the row's version and ring.


RESET_ROLLOUT_SQL = (
    "SELECT company_id, status FROM rollout WHERE version = ? ORDER BY finished_at, release_id"
)
RESMOKE_ACTION = "ring-resmoke"
RESET_RESMOKE_SQL = "SELECT DISTINCT company_id FROM audit WHERE action = ? AND json_extract(detail, '$.version') = ?"


# The company ids a delete may take travel as ONE parameter, a JSON array read back with `json_each`, so the statements are fixed text whatever the number of companies (and the bound-parameter limit never applies).
RESET_DELETE_ROLLOUT_SQL = (
    "DELETE FROM rollout WHERE version = ? AND company_id IN (SELECT value FROM json_each(?))"
)
# A ring-level row (no company) goes with the proof companies' rows.
RESET_DELETE_RESMOKE_SQL = (
    "DELETE FROM audit WHERE action = ? AND json_extract(detail, '$.version') = ?"
    " AND (company_id IS NULL OR company_id IN (SELECT value FROM json_each(?)))"
)


def reset_release(
    version: str,
    *,
    query: Query = d1_query,
    companies: Companies = all_companies,
) -> list[str]:
    names = {str(r.get("id")): str(r.get("name") or "") for r in companies(BENCH)}

    def is_proof(company: str) -> bool:
        return names.get(company, "").startswith(PROOF_COMPANY_PREFIX)

    databases = sorted(registry.databases(BENCH).values())
    # Every read comes before the first delete, so a refusal leaves every database as it was.
    rollouts = {database: query(database, RESET_ROLLOUT_SQL, [version]) for database in databases}
    resmoked = {
        database: query(database, RESET_RESMOKE_SQL, [RESMOKE_ACTION, version])
        for database in databases
    }
    latched: dict[str, str] = {}
    for rows in rollouts.values():
        last: dict[str, str] = {}
        for row in rows:
            last[str(row.get("company_id") or "")] = str(row.get("status") or "")
        latched.update({c: s for c, s in last.items() if s == "failed" and not is_proof(c)})
    if latched:
        named = ", ".join(sorted(latched))
        clears = "; ".join("--resume %s --company %s" % (version, c) for c in sorted(latched))
        raise proof.LabError(
            "the rollout rows of %s leave a stop latched by %s, which is not a proof company of the bench control databases; "
            "the lab rewrites no other company's history, so the rehearsal would stop on it before its planted failure "
            "(the ring runner clears it with %s, or rehearse another version)"
            % (version, named, clears)
        )
    owned = {
        database: sorted(
            {str(r.get("company_id") or "") for r in rollouts[database]}
            | {str(r.get("company_id") or "") for r in resmoked[database]}
        )
        for database in databases
    }
    owned = {d: [c for c in ids if c and is_proof(c)] for d, ids in owned.items()}
    for database in databases:
        mine = json.dumps(owned[database])
        query(database, RESET_DELETE_ROLLOUT_SQL, [version, mine])
        query(database, RESET_DELETE_RESMOKE_SQL, [RESMOKE_ACTION, version, mine])
    return sorted(set().union(*owned.values()))


# ==== box V8: deploy records, usage, the image rebuild and the limits (`proof cost`)
#
# The `enterprise proof cost` readers (agent/plans/PLAN-enterprise-isolation.md, box V8). SEAMS binds them by name.
#
# `deploy_records(bench)` reads every live company's deploy record from the region control databases: the `audit` rows of action `deploy-record` that `deploy_record after --sink control` writes, each carrying the whole record. A row becomes `{company, version, duration_s}`, the duration being the record's `recorded_at` less its `taken_at` (the `before` stamp the record keeps); a record missing either stamp has no duration, which the proof names as broken rather than guessing one.
#
# `usage_rows(bench)` reads the Workers dataset `cf_usage_report` reads (`workersInvocationsAdaptive` over the billing month, through `cf_usage_report.graphql`) and keeps each company Worker (`account-<name>`, `proxy-<name>`) as `{company, worker, requests, cpu_ms}`, the company given by its opaque id. A shared Worker has no row.
#
# `image_rebuild_seconds()` times a cold `docker build --no-cache` of the executor image (`workers/proxy/Dockerfile`, the image `console_executor --enable` ships), the question the plan's *Not verified* leaves open; a build that fails is a `LabError`, never a time.
#
# `read_limits()` re-reads the two figures *Limits* took from a summarizing tool, from Cloudflare's own Workers limits page (its markdown form): the last column of "Number of Workers" (Workers Paid; Free is the column before it) and of "Routes per zone" (the routes table has one Value column). A row that cannot be found, or whose last column holds no figure ("No limit" is how the page writes an unlimited Paid cell), is a `LabError`, so a page that moved never reads as a changed limit and a Paid cell is never read from the Free column.


RECORDS_SQL = "SELECT company_id, detail FROM audit WHERE action = ? ORDER BY id"
RECORD_ACTION = "deploy-record"
LIMITS_URL = "https://developers.cloudflare.com/workers/platform/limits/index.md"
# proof.PLAN_LIMITS key -> the row label on the limits page.
LIMIT_ROWS: dict[str, str] = {
    "workers_scripts": "Number of Workers",
    "routes_per_zone": "Routes per zone",
}
# The executor image's Dockerfile, built from the repository root: its `RUN --mount=type=bind,source=workers/proxy/stage` steps name paths relative to that context.
EXECUTOR_DOCKERFILE = ("workers", "proxy", "Dockerfile")
# A footnote mark beside a figure (`500[^1]`, `500<sup>1</sup>`) is not part of it.
MD_LINK = re.compile(r"\[([^\]]+)\]\([^)]*\)")
FOOTNOTE = re.compile(r"\[\^?[0-9]+\]|<sup>.*?</sup>")


def _at(text: object) -> datetime.datetime | None:
    if not isinstance(text, str) or not text:
        return None
    try:
        return datetime.datetime.fromisoformat(text)
    except ValueError:
        return None


def deploy_records(
    *, bench: bool, query: Query = d1_query, companies: Companies = all_companies
) -> list[dict[str, object]]:
    # A removed company's Workers are gone, so its records can no longer meet a usage row; only live companies are measured.
    live = {str(r["id"]) for r in live_companies(bench, companies=companies)}
    out: list[dict[str, object]] = []
    for _region, database in sorted(registry.databases(bench).items()):
        for row in query(database, RECORDS_SQL, [RECORD_ACTION]):
            try:
                record = json.loads(row.get("detail") or "{}")
            except ValueError:
                record = {}
            company = str(row.get("company_id") or "")
            # Only a record of a known, no-longer-live company is dropped; a record with no company id stays, so the proof names it broken instead of losing it.
            if company and company not in live:
                continue
            start, end = _at(record.get("taken_at")), _at(record.get("recorded_at"))
            duration = (end - start).total_seconds() if start and end else None
            out.append(
                {
                    "company": company,
                    "version": str(record.get("version") or ""),
                    "duration_s": duration,
                }
            )
    return out


Workers = Callable[[], list[dict]]


def _workers_dataset() -> list[dict]:
    env = dict(os.environ)
    account = env.get("CLOUDFLARE_ACCOUNT_ID") or ov.DEFAULT_ACCOUNT_ID
    now = datetime.datetime.now(datetime.UTC)
    try:
        headers = ov.cf_headers(env)
        return cf_usage_report.graphql(ov.real_transport, headers, account, "workers", now)
    except (cf_usage_report.ReportError, ov.VolumeError) as exc:
        raise proof.LabError(str(exc)) from None


def usage_rows(
    *,
    bench: bool,
    workers: Workers = _workers_dataset,
    companies: Companies = all_companies,
) -> list[dict[str, object]]:
    by_worker: dict[str, str] = {}
    for row in live_companies(bench, companies=companies):
        for prefix in ("account-", "proxy-"):
            by_worker[prefix + str(row["name"])] = str(row["id"])
    rows: list[dict[str, object]] = []
    for group in workers():
        script = str((group.get("dimensions") or {}).get("scriptName") or "")
        if script not in by_worker:
            continue
        s = group.get("sum") or {}
        rows.append(
            {
                "company": by_worker[script],
                "worker": "account" if script.startswith("account-") else "proxy",
                "requests": float(s.get("requests") or 0),
                "cpu_ms": float(s.get("cpuTimeUs") or 0) / 1000.0,
            }
        )
    return rows


def image_rebuild_seconds(
    *,
    run: Runner = run_process,
    clock: Callable[[], float] = time.monotonic,
) -> float:
    tag = "rediacc-proof-executor:%s" % uuid.uuid4().hex[:12]
    argv: Sequence[str] = (
        "docker",
        "build",
        "--no-cache",
        "-q",
        "-t",
        tag,
        "-f",
        "/".join(EXECUTOR_DOCKERFILE),
        ".",
    )
    start = clock()
    done = run(argv, root(), None)
    took = clock() - start
    run(("docker", "image", "rm", "-f", tag), None, None)
    if done.rc != 0:
        raise proof.LabError(
            "docker build of the executor image exited %d%s" % (done.rc, _cause(done, tag))
        )
    return took


def _row_figure(text: str, label: str) -> int:
    for line in text.splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        head = re.sub(r"[*_`]", "", MD_LINK.sub(r"\1", cells[0])).strip().lower()
        if len(cells) >= 2 and head == label.lower():
            # The last column only: Workers Paid in the plan table, Value in the single-column routes table. A Paid cell with no figure ("No limit") must never fall back to the Free column beside it.
            figure = re.sub(r"[^0-9]", "", FOOTNOTE.sub("", cells[-1]))
            if not figure:
                raise proof.LabError(
                    "the Workers limits page's %r row reads %r in its last column, not a figure"
                    % (label, cells[-1])
                )
            return int(figure)
    raise proof.LabError("the Workers limits page has no %r row with a figure" % label)


def read_limits(*, fetch: Fetch = http_get) -> dict[str, int]:
    status, text = fetch(LIMITS_URL)
    if status != 200:
        raise proof.LabError("GET %s answered %d" % (LIMITS_URL, status))
    return {key: _row_figure(text, label) for key, label in LIMIT_ROWS.items()}


# ==== box V9: renet on a fleet machine (`proof renet`)
#
# The `enterprise proof renet` readers and drivers (agent/plans/PLAN-enterprise-isolation.md, box V9). SEAMS binds them by name.
#
# A RELEASED CLI, NEVER `./rdc.sh`. A development build holds the machine's renet on every mutating verb (packages/cli/src/services/renet/renet-upload-decision.ts `renetHold`), so a checkout's CLI cannot show a mutating verb moving renet. Every call runs the released `rdc` that `ENTERPRISE_PROOF_RDC` names (the edge install), under the rdc config `ENTERPRISE_PROOF_CONFIG` (default `eu-bench`), with `REDIACC_NO_PROVISION` set to the empty string, overriding an inherited `1`. `renetHold` reads only `"1"` (hold) and `"0"` (lift the development default), so for a release build empty is the same as unset: no hold. It is not `0`, so a development build named by mistake keeps its hold, never moves renet, and breaks the `a mutating verb moves renet` claim instead of uploading a checkout's renet. The fleet VM is `ENTERPRISE_PROOF_MACHINE` and the repository the mutating verb runs on is `ENTERPRISE_PROOF_REPO` (a ref on that machine). An unset variable is a `LabError` naming it, before anything runs.
#
# THE VERBS. Read-only: `rdc machine status <machine>`. Mutating: `rdc repo up <repo>`, the ordinary verb a machine takes its new renet on. `renet_version` runs `renet version` on the machine through `rdc term connect <machine> -c`, and `released_renet` is the version edge runs (`cli/edge/latest.json`), which the released renet carries.
#
# THE EXECUTOR DRIVER. `executor_upload(machine)` sends the mutating verb through a company's proxy: `REDIACC_TOKEN=<proxy token> rdc --proxy https://<company>-proxy.<domain> repo up <repo>` (packages/cli/src/cli.ts `--proxy`), the proxy token minted by box V6 for the bench company `ENTERPRISE_PROOF_COMPANY` names. The executor serves the request (packages/cli/src/services/renet/renet-upload-decision.ts `inExecutor`), so it must leave the machine's renet as it was. The verb must succeed (a non-zero exit is a `LabError`, never a refusal: a verb that failed before reaching the machine proves nothing); the answer is refused, naming the version, when renet did not move, and admitted when it did. The company's executor resolves the repository from the company's config store, so the live run needs `ENTERPRISE_PROOF_REPO` in that store.
#
# THE SPREAD-RELEASE DRIVER. `renew_with(machine, renet=, worker=)` puts one renet on the machine, one version of the company's account Worker in front of it, and renews: `previous` renet is the one the released rdc `ENTERPRISE_PROOF_RDC_PREVIOUS` names uploads on `repo up`, `new` the one `ENTERPRISE_PROOF_RDC` uploads (checked against what edge runs). The Worker versions are the 100% versions of `wrangler deployments list --json --name account-<name>`, newest first (`new`, then the next distinct one, `previous`); `previous` is put in front with `wrangler rollback <id> --name account-<name> --yes`, and the newest is rolled back in again afterwards whatever happened. The renewal is `sudo renet license renew --force --output json` on the machine (private/renet/cmd/renet/license_renew.go): admitted when every result is `renewed`, refused naming the first other outcome and its code, and a `LabError` when nothing is installed or the lock was busy, so a renewal that never ran is never a refusal. The machine's repositories must carry licences of that company for the renewal to reach its Worker.


RDC_ENV = "ENTERPRISE_PROOF_RDC"
PREVIOUS_RDC_ENV = "ENTERPRISE_PROOF_RDC_PREVIOUS"
CONFIG_ENV = "ENTERPRISE_PROOF_CONFIG"
MACHINE_ENV = "ENTERPRISE_PROOF_MACHINE"
REPO_ENV = "ENTERPRISE_PROOF_REPO"
COMPANY_ENV = "ENTERPRISE_PROOF_COMPANY"
DEFAULT_CONFIG = "eu-bench"
HOLD_ENV = "REDIACC_NO_PROVISION"
PROXY_BEARER_ENV = "REDIACC_TOKEN"
VERSION_RE = re.compile(r"renet(?:\s+version)?\s+v?([0-9]+\.[0-9]+\.[0-9]+[0-9A-Za-z.+-]*)")
RENEW_COMMAND = "sudo renet license renew --force --output json"
RENEWED = "renewed"
ROLLBACK_MESSAGE = "enterprise proof renet: spread release"
SPREAD = ("previous", "new")

Env = Callable[[str], str]


def _env(name: str) -> str:
    value = os.environ.get(name, "")
    if not value:
        raise proof.LabError(
            "%s is not set (see box V9's readers in rediacc_ci.enterprise.lab)" % name
        )
    return value


def _rdc(
    run: Runner,
    env: Env,
    *args: str,
    binary_env: str = RDC_ENV,
    extra: dict[str, str] | None = None,
) -> Proc:
    binary = env(binary_env)
    if binary.endswith("rdc.sh"):
        raise proof.LabError(
            "%s names the checkout's rdc.sh, which holds renet; name a released rdc" % binary_env
        )
    config = os.environ.get(CONFIG_ENV) or DEFAULT_CONFIG
    # Empty, not removed and not "0": see the section header (renetHold reads only "1" and "0").
    return run((binary, "--config", config, *args), None, {HOLD_ENV: "", **(extra or {})})


def fleet_machine(*, env: Env = _env) -> str:
    return env(MACHINE_ENV)


def renet_version(machine: str, *, run: Runner = run_process, env: Env = _env) -> str:
    done = _rdc(run, env, "term", "connect", machine, "-c", "renet version")
    if done.rc != 0:
        raise proof.LabError(
            "renet version on the fleet machine exited %d%s" % (done.rc, _cause(done, machine))
        )
    found = VERSION_RE.search(done.stdout)
    if not found:
        raise proof.LabError("renet version printed no version")
    return found.group(1)


def released_renet(*, edge: Callable[[], str] = edge_version) -> str:
    return edge()


def run_verb(machine: str, *, mutating: bool, run: Runner = run_process, env: Env = _env) -> int:
    argv: Sequence[str] = (
        ("repo", "up", env(REPO_ENV)) if mutating else ("machine", "status", machine)
    )
    return _rdc(run, env, *argv).rc


Driver = Callable[[str], proof.Answer]
Versions = Callable[[str], str]


def live_executor_upload(
    machine: str,
    *,
    run: Runner = run_process,
    env: Env = _env,
    token: Callable[[str], str] | None = None,
    version: Versions | None = None,
    companies: Companies = all_companies,
) -> proof.Answer:
    company = env(COMPANY_ENV)
    label = str(company_row(company, companies=companies)["name"])
    proxy_host = names.hosts(label, PRODUCT_DOMAIN)[1]
    read = version or (lambda m: renet_version(m, run=run, env=env))
    minted = (token or (lambda c: mint(c, "proxy-token")))(company)
    before = read(machine)
    done = _rdc(
        run,
        env,
        "--proxy",
        "https://%s" % proxy_host,
        "repo",
        "up",
        env(REPO_ENV),
        extra={PROXY_BEARER_ENV: minted},
    )
    if done.rc != 0:
        raise proof.LabError(
            "the proxied repo up exited %d%s; nothing was proven"
            % (done.rc, _cause(done, machine, company, label, proxy_host, env(REPO_ENV), minted))
        )
    after = read(machine)
    if after == before:
        return proof.Answer(False, "the executor left renet at %s" % before)
    return proof.Answer(True)


def executor_upload(machine: str, *, driver: Driver | None = None) -> proof.Answer:
    return (driver or live_executor_upload)(machine)


def _json_value(text: str, open_ch: str) -> object:
    """The JSON value that opens with `open_ch` and runs to the end of `text` (a banner may come before it and carry brackets of its own); failing that, the longest complete one."""
    decoder = json.JSONDecoder()
    best: tuple[int, object] | None = None
    start = text.find(open_ch)
    while start >= 0:
        try:
            value, end = decoder.raw_decode(text, start)
        except ValueError:
            value, end = None, -1
        if end >= 0:
            if not text[end:].strip():
                return value
            if best is None or end - start > best[0]:
                best = (end - start, value)
            # A value nested inside this one is never the longest, so the scan resumes after it:
            # one pass over the text instead of a decode from every bracket (review e2231d81.3).
            start = text.find(open_ch, end)
            continue
        start = text.find(open_ch, start + 1)
    return best[1] if best else None


def _deployments(worker: str, run: Runner) -> list[dict]:
    """The deployments of `worker`, newest first (`wrangler deployments list --json`)."""
    argv = [*wrangler.ARGV, "deployments", "list", "--json", "--name", worker]
    done = run(argv, root().joinpath(*WRANGLER_REL), None)
    if done.rc != 0:
        raise proof.LabError(
            "wrangler deployments list exited %d%s" % (done.rc, _cause(done, worker))
        )
    data = _json_value(done.stdout, "[")
    if not isinstance(data, list):
        raise proof.LabError("wrangler deployments list printed no JSON list")
    return sorted(
        (d for d in data if isinstance(d, dict)),
        key=lambda d: str(d.get("created_on", "")),
        reverse=True,
    )


def worker_versions(worker: str, *, run: Runner = run_process) -> list[str]:
    """The 100% version of each deployment of `worker`, newest first, each version once."""
    out: list[str] = []
    for row in _deployments(worker, run):
        for v in row.get("versions") or []:
            vid = str(v.get("version_id") or "") if isinstance(v, dict) else ""
            if vid and v.get("percentage") in (100, 100.0) and vid not in out:
                out.append(vid)
    return out


def worker_uploaded_at(worker: str, *, run: Runner = run_process) -> str:
    """When the newest deployment of `worker` was created (its `created_on`), or "" when none carries one."""
    rows = _deployments(worker, run)
    return str(rows[0].get("created_on") or "") if rows else ""


BUILD_MESSAGE = re.compile(r"\bbuild:([0-9a-f]{40})\b")


def worker_build_commit(worker: str, *, run: Runner = run_process) -> str:
    """The full commit named by `build:<sha>` in the message of `worker`'s newest deployment (a company deploy writes it, `deploy_account.deploy_argv`), or "" when that deployment carries none."""
    rows = _deployments(worker, run)
    if not rows:
        return ""
    annotations = rows[0].get("annotations")
    message = str(annotations.get("workers/message") or "") if isinstance(annotations, dict) else ""
    found = BUILD_MESSAGE.search(message)
    return found.group(1) if found else ""


def commit_is_ancestor(repo: str, ancestor: str, commit: str, *, run: Runner = run_process) -> bool:
    """Whether `ancestor` is `commit` or one of its ancestors in the repository `repo`; False when the directory is absent or either commit is unknown there."""
    cwd = root().joinpath(repo)
    if not cwd.is_dir():
        return False
    return run(["git", "merge-base", "--is-ancestor", ancestor, commit], cwd, None).rc == 0


def commit_time(repo: str, commit: str, *, run: Runner = run_process) -> str:
    """The committer time (ISO 8601) of `commit` in the repository `repo` (a path under the checkout root, "" for the root itself), or "" when that repository does not hold it."""
    cwd = root().joinpath(repo)
    if not cwd.is_dir():
        return ""
    done = run(["git", "show", "-s", "--format=%cI", commit], cwd, None)
    return done.stdout.strip() if done.rc == 0 else ""


def put_version(worker: str, version_id: str, *, run: Runner = run_process) -> None:
    argv = [
        *wrangler.ARGV, "rollback", version_id, "--message", ROLLBACK_MESSAGE, "--yes",
        "--name", worker,
    ]  # fmt: skip
    done = run(argv, root().joinpath(*WRANGLER_REL), None)
    if done.rc != 0:
        raise proof.LabError("wrangler rollback exited %d%s" % (done.rc, _cause(done, worker)))


def renew_on(machine: str, *, run: Runner = run_process, env: Env = _env) -> proof.Answer:
    done = _rdc(run, env, "term", "connect", machine, "-c", RENEW_COMMAND)
    if done.rc != 0:
        raise proof.LabError(
            "renet license renew on the fleet machine exited %d%s"
            % (done.rc, _cause(done, machine))
        )
    doc = _json_value(done.stdout, "{")
    if not isinstance(doc, dict):
        raise proof.LabError("renet license renew printed no JSON object")
    if doc.get("lockBusy"):
        raise proof.LabError("another renewal held the lock; nothing was renewed")
    results = [r for r in doc.get("results") or [] if isinstance(r, dict)]
    if not results:
        raise proof.LabError("renet license renew found no installed licence")
    for r in results:
        if r.get("outcome") != RENEWED:
            code = str(r.get("code") or "")
            return proof.Answer(
                False, "%s%s" % (r.get("outcome"), " code=%s" % code if code else "")
            )
    return proof.Answer(True)


def live_spread_renew(
    machine: str,
    renet: str,
    worker: str,
    *,
    run: Runner = run_process,
    env: Env = _env,
    version: Versions | None = None,
    released: Callable[[], str] = released_renet,
    companies: Companies = all_companies,
) -> proof.Answer:
    if renet not in SPREAD or worker not in SPREAD:
        raise proof.LabError("a spread release is previous or new, not %s/%s" % (renet, worker))
    name = str(company_row(env(COMPANY_ENV), companies=companies)["name"])
    script = "account-%s" % name
    versions = worker_versions(script, run=run)
    if len(versions) < 2:
        raise proof.LabError("the company Worker has %d deployed version(s), not 2" % len(versions))
    newest, previous = versions[0], versions[1]
    binary_env = PREVIOUS_RDC_ENV if renet == "previous" else RDC_ENV
    placed = _rdc(run, env, "repo", "up", env(REPO_ENV), binary_env=binary_env)
    if placed.rc != 0:
        raise proof.LabError(
            "repo up with the %s rdc exited %d%s"
            % (renet, placed.rc, _cause(placed, machine, name, env(REPO_ENV)))
        )
    runs = (version or (lambda m: renet_version(m, run=run, env=env)))(machine)
    current = released()
    if (runs == current) != (renet == "new"):
        raise proof.LabError(
            "the machine runs renet %s, not the %s one (edge runs %s)" % (runs, renet, current)
        )
    if worker == "new":
        return renew_on(machine, run=run, env=env)
    put_version(script, previous, run=run)
    try:
        answer = renew_on(machine, run=run, env=env)
    except BaseException as exc:
        try:
            put_version(script, newest, run=run)
        except ROLLBACK_FAILURES as back:  # not only LabError (review e2231d81.1)
            exc.add_note(_left_behind(script, newest, back))
        raise
    try:
        put_version(script, newest, run=run)
    except Exception as back:  # any failure, re-raised with the hand fix (review 12d04dd4.1)
        raise proof.LabError(
            "the renewal answered ok=%s%s; %s"
            % (
                answer.ok,
                " (%s)" % answer.error if answer.error else "",
                _left_behind(script, newest, back),
            )
        ) from back
    return answer


# What a rollback can raise: the lab's own refusal, or the runner failing underneath it (a
# missing binary, a broken pipe, a subprocess timeout, an undecodable output, a runner that gives up).
ROLLBACK_FAILURES = (
    proof.LabError,
    OSError,
    subprocess.SubprocessError,
    ValueError,
    RuntimeError,
)


def _left_behind(script: str, version: str, back: BaseException) -> str:
    return "rolling Worker %s back to version %s failed (%s): restore it by hand" % (
        script,
        version,
        back,
    )


def renew_with(
    machine: str,
    *,
    renet: str,
    worker: str,
    driver: Callable[[str, str, str], proof.Answer] | None = None,
) -> proof.Answer:
    return (driver or live_spread_renew)(machine, renet, worker)


# ==== box V10: the GitHub dispatch and its run (`proof github`)
#
# The `enterprise proof github` readers (agent/plans/PLAN-enterprise-isolation.md, box V10): dispatch `cd-enterprise-release.yml` for a fake company and read back every surface of the run. SEAMS binds them by name.
#
# `dispatch_release(company)` refuses before any call unless the workflow file declares a `bench` input, which the release step turns into `--bench`: the fake companies live in the bench control databases, and a dispatch without it would read production, where the opaque id names nothing. It then runs `gh workflow run cd-enterprise-release.yml --ref <ref>` with `version` (what edge runs), the opaque `company` id, `bench=true` and `dry_run=false`, finds the `workflow_dispatch` run created after the dispatch, and waits for it to complete (at most `RUN_TIMEOUT_S`). The ref is the repository's default branch unless `ENTERPRISE_PROOF_REF` names another, because a dispatch needs the workflow file on the ref (*Not verified*).
#
# `run_surfaces(run_id)` reads the four surfaces `proof.GITHUB_SURFACES` names, as text: `logs` (`gh run view --log`), `jobs-api` (`/actions/runs/<id>/jobs`), `run-api` (`/actions/runs/<id>`) and `step-summary` (each job's check run `output.summary` and `output.text`, where GitHub serves `$GITHUB_STEP_SUMMARY`; the check run is the one the job's `check_run_url` names, never the job's own `id`). Every gh read is retried on a 5xx or a connection fault (`_gh_read`); the dispatch itself is sent once (`_gh`). A read that still fails is a `LabError`, so a surface is never compared as empty.


WORKFLOW = "cd-enterprise-release.yml"
WORKFLOW_REL = (".github", "workflows", WORKFLOW)
REF_ENV = "ENTERPRISE_PROOF_REF"
RUN_TIMEOUT_S = 2 * 60 * 60
POLL_S = 30
FIND_TRIES = 20


def _gh_failure(done: Proc) -> str | None:
    """None for a clean exit, else the stderr `gh_retry.is_transient` judges (a 4xx never matches, so it is not retried)."""
    return None if done.rc == 0 else (done.stderr or "failed")


def _gh(run: Runner, *args: str) -> str:
    """A one-shot gh call, for a WRITE: `gh workflow run` is never retried, since a retry after a lost reply would dispatch twice."""
    done = run(("gh", *args), None, None)
    if done.rc != 0:
        raise proof.LabError(
            "gh %s exited %d%s" % (args[0] if args else "", done.rc, _cause(done, *_gh_names(args)))
        )
    return done.stdout


def _gh_names(args: Sequence[str]) -> list[str]:
    """The values a gh call was given as `-f key=value` fields (the company id, the version), except the booleans, for `_cause` to mask: gh echoes a rejected input back."""
    values = (
        a.partition("=")[2]
        for flag, a in itertools.pairwise(args)
        if flag in ("-f", "-F", "--field", "--raw-field")
    )
    return [v for v in values if v not in ("", "true", "false")]


def _gh_read(run: Runner, *args: str) -> str:
    """A gh READ, retried on a 5xx or a connection fault through `gh_retry.retry_transient`; any other failure is a `LabError` at once."""
    done = gh_retry.retry_transient(lambda: run(("gh", *args), None, None), _gh_failure)
    if done.rc != 0:
        raise proof.LabError("gh %s exited %d%s" % (args[0] if args else "", done.rc, _cause(done)))
    return done.stdout


def _json(text: str, what: str) -> object:
    try:
        return json.loads(text)
    except ValueError:
        raise proof.LabError("%s answered no JSON" % what) from None


def declares_bench_input(text: str) -> bool:
    """Whether the workflow's `workflow_dispatch.inputs` names `bench` (a plain scan: the inputs block is indented under `inputs:`)."""
    inside = False
    for line in text.splitlines():
        stripped = line.strip()
        if stripped == "inputs:":
            inside = True
            continue
        if inside:
            if line and not line.startswith(" " * 6) and stripped:
                inside = False
            elif line.startswith(" " * 6) and not line.startswith(" " * 7) and stripped == "bench:":
                return True
    return False


def _default_ref(run: Runner) -> str:
    doc = _json(_gh_read(run, "repo", "view", "--json", "defaultBranchRef"), "gh repo view")
    ref = (doc.get("defaultBranchRef") or {}).get("name") if isinstance(doc, dict) else None
    if not ref:
        raise proof.LabError("gh repo view named no default branch")
    return str(ref)


def dispatch_release(
    company: str,
    *,
    run: Runner = run_process,
    version: Callable[[], str] = edge_version,
    workflow_text: Callable[[], str] | None = None,
    now: Callable[[], datetime.datetime] = lambda: datetime.datetime.now(datetime.UTC),
    sleep: Callable[[float], None] = time.sleep,
    ref: str | None = None,
) -> str:
    if not proof.OPAQUE_ID.match(company):
        raise proof.LabError("the dispatch input must be an opaque c<hex> id")
    text = (workflow_text or (lambda: root().joinpath(*WORKFLOW_REL).read_text(encoding="utf-8")))()
    if not declares_bench_input(text):
        raise proof.LabError(
            "%s declares no bench input: a dispatch for a fake company would read production, so none was sent"
            % WORKFLOW
        )
    branch = ref or os.environ.get(REF_ENV) or _default_ref(run)
    started = now()
    _gh(
        run, "workflow", "run", WORKFLOW, "--ref", branch,
        "-f", "version=%s" % version(), "-f", "company=%s" % company,
        "-f", "bench=true", "-f", "dry_run=false",
    )  # fmt: skip
    run_id = ""
    for _ in range(FIND_TRIES):
        listed = _json(
            _gh_read(
                run, "run", "list", "--workflow", WORKFLOW, "--event", "workflow_dispatch",
                "--limit", "10", "--json", "databaseId,createdAt",
            ),
            "gh run list",
        )  # fmt: skip
        fresh = [
            r for r in listed if isinstance(r, dict)
            and (_at(r.get("createdAt")) or started) >= started - datetime.timedelta(seconds=5)
        ] if isinstance(listed, list) else []  # fmt: skip
        if fresh:
            run_id = str(min(fresh, key=lambda r: str(r.get("createdAt")))["databaseId"])
            break
        sleep(POLL_S / 3)
    if not run_id:
        raise proof.LabError("no %s run appeared after the dispatch" % WORKFLOW)
    waited = 0.0
    while True:
        doc = _json(_gh_read(run, "run", "view", run_id, "--json", "status"), "gh run view")
        if isinstance(doc, dict) and doc.get("status") == "completed":
            return run_id
        if waited >= RUN_TIMEOUT_S:
            raise proof.LabError("run %s did not complete in %d s" % (run_id, RUN_TIMEOUT_S))
        sleep(POLL_S)
        waited += POLL_S


CHECK_RUN_URL = re.compile(r"/check-runs/([0-9]+)$")


def _check_run_id(job: object) -> str:
    """The check run of an Actions job, from its `check_run_url`: the job's own `id` is a different number, and GET check-runs/<job id> reads another run or nothing."""
    url = str(job.get("check_run_url") or "") if isinstance(job, dict) else ""
    found = CHECK_RUN_URL.search(url)
    if not found:
        raise proof.LabError("a job of the run carries no check_run_url")
    return found.group(1)


def run_surfaces(run_id: str, *, run: Runner = run_process) -> dict[str, str]:
    if not run_id.isdigit():
        raise proof.LabError("%r is not a run id" % run_id)
    logs = _gh_read(run, "run", "view", run_id, "--log")
    jobs_text = _gh_read(run, "api", "repos/{owner}/{repo}/actions/runs/%s/jobs" % run_id)
    run_text = _gh_read(run, "api", "repos/{owner}/{repo}/actions/runs/%s" % run_id)
    jobs = _json(jobs_text, "the jobs API")
    summaries: list[str] = []
    for job in (jobs.get("jobs") or []) if isinstance(jobs, dict) else []:
        check = _json(
            _gh_read(run, "api", "repos/{owner}/{repo}/check-runs/%s" % _check_run_id(job)),
            "the check-runs API",
        )
        output = (check.get("output") or {}) if isinstance(check, dict) else {}
        summaries.extend(str(output.get(k) or "") for k in ("title", "summary", "text"))
    return {
        "logs": logs,
        "jobs-api": jobs_text,
        "run-api": run_text,
        "step-summary": "\n".join(s for s in summaries if s),
    }


# ==== box V11: what a removed company leaves (`proof remove`)
#
# The `enterprise proof remove` reader (agent/plans/PLAN-enterprise-isolation.md, box V11): what a company still holds on Cloudflare and in its control row. SEAMS binds it by name.
#
# `leftovers(company)` resolves the opaque id through the bench control databases (a removed row included) and lists, by KIND only, each piece `enterprise remove --delete-data` deletes that is still there: the account and proxy Workers (`account-<name>`, `proxy-<name>`), a Worker Route of the product zone whose script is one of those Workers (`zone route`), the D1 database `account-<name>`, the configs and backups buckets (listed under the region's R2 jurisdiction header, since a bucket in a jurisdiction is invisible to a plain listing), the bucket-scoped backup and configs tokens (`enterprise-<id>-backups`, `enterprise-<id>-configs`: user tokens, so they are listed under `CF_MANAGEMENT_TOKEN` through `cf_user_tokens`, never the account token), and a control row whose state is not `removed`. Kinds and never names, because the proof prints the list on a broken claim and a company's name is its Workers' and buckets' name. An empty list means nothing is left; a read that fails is a `LabError`, never an empty list.


def _names(rows: object, key: str) -> set[str]:
    return (
        {str(r.get(key, "")) for r in rows if isinstance(r, dict)}
        if isinstance(rows, list)
        else set()
    )


def leftovers(
    company: str,
    *,
    companies: Companies = all_companies,
    listing: Listing = cf_list,
    api: Api = cf_get,
    buckets: Callable[[str | None], set[str]] = r2_bucket_names,
    user_tokens: Callable[[], list] = cf_user_tokens,
) -> list[str]:
    row = company_row(company, companies=companies)
    name = str(row["name"])
    left: list[str] = []
    if row.get("state") != "removed":
        left.append("control row (state %s)" % row.get("state"))
    scripts = _names(listing(account_path("/workers/scripts")), "id")
    workers = (("account Worker", "account-%s" % name), ("proxy Worker", "proxy-%s" % name))
    for kind, worker in workers:
        if worker in scripts:
            left.append(kind)
    routes = api("/zones/%s/workers/routes" % _zone_id(api))
    if not isinstance(routes, list):
        raise proof.LabError("the zone route listing is not a list")
    if _names(routes, "script") & {w for _k, w in workers}:
        left.append("zone route")
    d1 = "account-%s" % name
    found = listing(account_path("/d1/database?name=%s" % urllib.parse.quote(d1)))
    if d1 in _names(found, "name"):
        left.append("D1 database")
    held = buckets(region_jurisdiction(str(row.get("region", ""))))
    left.extend("%s bucket" % k for k in ("configs", "backups") if "%s-%s" % (k, name) in held)
    target = _target(row)
    tokens = _names(user_tokens(), "name")
    if lifecycle_adapters.backup_token_name(target) in tokens:
        left.append("backup token")
    if lifecycle_adapters.configs_token_name(target) in tokens:
        left.append("configs token")
    return left


def _target(row: dict) -> lifecycle.Target:
    try:
        return lifecycle.Target(
            id=str(row["id"]),
            name=str(row["name"]),
            region=str(row.get("region", "")),
            state=str(row.get("state", "")),
            unlisted=bool(row.get("unlisted")),
        )
    except (KeyError, TypeError) as exc:
        raise proof.LabError("company %s: an unreadable control row" % row.get("id")) from exc

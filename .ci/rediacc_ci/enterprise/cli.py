"""`./run.sh enterprise <verb>`: the operator's command line for Enterprise companies (agent/plans/PLAN-enterprise-isolation.md, boxes C1, C2, K2 and P1).

    ./run.sh enterprise add <company> --region <r> --owner <mail> --country <XX> --storage-gb <n>
        --max-machines <n> --max-storage-gb <n> [--allow-ip <ip|cidr>]... [--unlisted] [--lookup-domain <d>] [--bench]
        [--contact-email <mail>] [--alerts-email <mail>] [--bao-path enterprise/<company>] [--lookup-namespace-id <id>] [--version <X.Y.Z>]
    ./run.sh enterprise reapply <key> [--bao-path enterprise/<company>] [--deploy] [--version <X.Y.Z>] [--dry-run] [--empty-allowlist] [--bench]
    ./run.sh enterprise list [--all] [--bench]
    ./run.sh enterprise update <company> [--max-machines N] [--max-storage-gb N] [--max-expiry-days N]
        [--allow-ip <ip|cidr>]... [--clear-allow-ips] [--ring R --ring-reason T] [--bench]
    ./run.sh enterprise suspend <company> [--resume] [--bench]
    ./run.sh enterprise report (<company id>... | --all)
    ./run.sh enterprise credits <company> --credits <n> (--invoice <number> --line <n> | --reason <text> [--again]) --by <who>
        [--expires-in-months <n>] --bao-path enterprise/<company> [--bench]
    ./run.sh enterprise credits <company> (--list | --repeat <key> --by <who> | --refund <key> --reason <text> --by <who>)
        [--bao-path enterprise/<company>] [--bench]
    ./run.sh enterprise country <company> --set <XX> --by <who> --bao-path enterprise/<company> [--bench]
    ./run.sh enterprise ai-consent <company> --withdraw --asked-by <who> --reason <text> --by <who>
        --bao-path enterprise/<company> [--bench]
    ./run.sh enterprise export <company> [--accept-missing-bucket <bucket>]... [--export-root <dir>] [--bao-path enterprise/<company>] [--bench]
    ./run.sh enterprise remove <company> [--delete-data --confirm <company>] [--export-root <dir>]
        [--lookup-domain <d>]... [--bao-path enterprise/<company>] [--bench]
    ./run.sh enterprise configs-key <company> --bao-path enterprise/<company> [--bench]
    ./run.sh enterprise audit-key <company> --bao-path enterprise/<company> [--bench]
    ./run.sh enterprise release ...          (box K2, rediacc_ci.release.rings_run)
    ./run.sh enterprise proof <verb> [--bench]
    ./run.sh enterprise control ensure [--bench] [--region <r>]
    ./run.sh enterprise dns ensure [--check]

`add` (box C1) is `onboarding.run` over the live steps, after `control_db.ensure_all` has made sure every control database of the environment exists with its schema. `reapply` runs an existing company's converge steps again from its stored control row (`reapply.run`), the company named by its opaque id or its masked key (the first 8 hex digits of the sha256 of the id): `secrets` always, `configs` and `deploy` too when the configs drifted or `--deploy` asks; it prints the key only, and needs `--bao-path` unless `--dry-run`. `list`, `update`, `suspend`, `export` and `remove` are box C2's `lifecycle` verbs over one `lifecycle.Context`; the context binds the production Exporter and Teardown (`lifecycle_adapters`) lazily, so `list`, `update` and `suspend` need no Cloudflare credentials, while `export` and `remove` read CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID (and `--bao-path` for `remove`) from the environment, as `bws_env exec --profile <p>` provides them, and refuse naming the one that is missing. Neither verb needs the shared R2 S3 pair for a company's own buckets (each is read with the company's own key from the store); the pair is read only for a bucket that is none of the company's three. `add`, `suspend` and `remove` tell ops-health every change of a company's state (`company_report`) and need OPS_HEALTH_INGEST_TOKEN for it (`--profile ops-health`); when that fails the command exits 1 and names `report <company id>`, which tells the state the registry holds again. `credits` grants, refunds and lists a company's Rediacc AI credits (`ai_credits`). `country` sets the country of its billing address (`billing_country`). `ai-consent` withdraws its consent to Rediacc AI when it asked us to (`ai_consent`). `configs-key` and `audit-key` mint the configs-only and audit-only keys of a company onboarded before `add` minted them. A verb whose module has not landed refuses with `not built yet: <box>` and exit 2, rather than claiming anything.

EXIT CODES. 0 done; 1 a refusal or a failed step; 2 usage, or a verb not built yet.
"""

from __future__ import annotations

import argparse
import dataclasses
import importlib
import os
import pathlib
import sys
from collections.abc import Callable, Mapping, Sequence
from typing import TYPE_CHECKING, Any

from rediacc_ci import paths
from rediacc_ci.core import wrangler as wrangler_mod
from rediacc_ci.deploy import proxy_configs as pc
from rediacc_ci.enterprise import (
    ai_consent,
    ai_credits,
    billing_country,
    configs,
    control_db,
    dns,
    lifecycle,
    names,
    onboarding,
    proof,
    reapply,
    registry,
    secrets,
)
from rediacc_ci.enterprise import lifecycle_adapters as la
from rediacc_ci.ops import enterprise_lookup

if TYPE_CHECKING:
    import types

SELF = "rediacc_ci.enterprise.cli"
LIFECYCLE = "rediacc_ci.enterprise.lifecycle"
RINGS_RUN = "rediacc_ci.release.rings_run"
LIFECYCLE_VERBS = ("list", "update", "suspend", "report", "export", "remove")
EXPORT_ROOT = pathlib.Path.home() / ".local" / "state" / "rediacc" / "enterprise-exports"
CF_API_ENV = "CLOUDFLARE_API_TOKEN"
ACCOUNT_ENV = "CLOUDFLARE_ACCOUNT_ID"
EXIT_USAGE = 2

USAGE = (__doc__ or "").split("\n\n")[1]


def _module(name: str) -> types.ModuleType | None:
    """The module, or None when it has not landed. An import error from inside it propagates."""
    try:
        return importlib.import_module(name)
    except ModuleNotFoundError as exc:
        if exc.name != name:
            raise
        return None


def _refuse_not_built(box: str, module: str) -> int:
    print("%s: not built yet: %s (%s)" % (SELF, box, module), file=sys.stderr)
    return EXIT_USAGE


# --- add -------------------------------------------------------------------------


def _add_parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(prog="./run.sh enterprise add", description="onboard a company")
    ap.add_argument("company")
    ap.add_argument("--region", required=True)
    ap.add_argument("--owner", required=True, help="the owner's mail address")
    ap.add_argument(
        "--country",
        required=True,
        help="the country of the company's billing address, two capitals such as DE",
    )
    ap.add_argument("--storage-gb", type=int, required=True)
    ap.add_argument("--max-machines", type=int, required=True, help="the company's machine limit")
    ap.add_argument(
        "--max-storage-gb",
        type=int,
        required=True,
        help="the company's per-repository size cap in GB, as the signer checks it",
    )
    ap.add_argument("--allow-ip", action="append", default=[], help="repeat for each IP or CIDR")
    ap.add_argument("--unlisted", action="store_true", help="no www lookup entry")
    ap.add_argument("--lookup-domain", default="", help="default: the owner's mail domain")
    ap.add_argument(
        "--contact-email", default="", help="where contact-form mail goes; default: ROOT_EMAIL"
    )
    ap.add_argument(
        "--alerts-email", default="", help="where operational alerts go; default: ROOT_EMAIL"
    )
    ap.add_argument("--bench", action="store_true", help="bench control, signers and ENVIRONMENT")
    ap.add_argument(
        "--bao-path",
        default="",
        help="the OpenBao path company secrets live under: enterprise or enterprise/<company id>",
    )
    ap.add_argument("--lookup-namespace-id", default=enterprise_lookup.NAMESPACE_ID)
    ap.add_argument(
        "--version", default="", help="the release (X.Y.Z) a production company is deployed from"
    )
    return ap


def live_add(req: onboarding.Request, opts: argparse.Namespace) -> onboarding.Outcome:
    """The production add: every control database ensured, then the resumable run over the live steps."""
    # Before the first step, or the run would stop half way, at `deploy`.
    refusal = "" if req.bench else onboarding.release_refusal(opts.version)
    if refusal:
        return onboarding.Outcome(1, "", (), "refused: %s" % refusal)
    try:
        control_db.ensure_all(bench=req.bench)
    except control_db.ControlDbError as exc:
        return onboarding.Outcome(1, "", (), "refused: %s" % exc)
    provision = onboarding.live_provision(opts.bao_path) if opts.bao_path else None
    actions = onboarding.live_actions(
        provision=provision,
        lookup_namespace=opts.lookup_namespace_id,
        api_key_of=onboarding.live_api_key(opts.bao_path) if opts.bao_path else None,
        version=opts.version,
    )
    return onboarding.run(req, query=control_db.transport(), actions=actions)


Add = Callable[[onboarding.Request, argparse.Namespace], onboarding.Outcome]


def add_main(argv: Sequence[str], *, add: Add | None = None) -> int:
    try:
        opts = _add_parser().parse_args(list(argv))
    except SystemExit as exc:
        return 0 if exc.code == 0 else EXIT_USAGE
    req = onboarding.Request(
        name=opts.company,
        region=opts.region,
        owner=opts.owner,
        storage_gb=opts.storage_gb,
        allow_ips=tuple(opts.allow_ip),
        unlisted=opts.unlisted,
        lookup_domain=opts.lookup_domain,
        bench=opts.bench,
        max_machines=opts.max_machines,
        max_storage_gb=opts.max_storage_gb,
        country=opts.country,
        contact_email=opts.contact_email,
        alerts_email=opts.alerts_email,
    )
    outcome = (add or live_add)(req, opts)
    if outcome.rc != 0:
        print("%s: %s" % (SELF, outcome.error), file=sys.stderr)
    return outcome.rc


# --- reapply --------------------------------------------------------------------


def _reapply_parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(
        prog="./run.sh enterprise reapply",
        description="run an existing company's converge steps from its stored control row",
    )
    ap.add_argument("key", help="the company's opaque id, or the 8-hex key of its id")
    ap.add_argument("--bench", action="store_true", help="the bench control databases")
    ap.add_argument(
        "--bao-path",
        default="",
        help="the OpenBao path company secrets live under: enterprise or enterprise/<company id>",
    )
    ap.add_argument(
        "--deploy", action="store_true", help="run configs and deploy even when the configs match"
    )
    ap.add_argument(
        "--version", default="", help="the release (X.Y.Z) a production company is deployed from"
    )
    ap.add_argument(
        "--dry-run", action="store_true", help="print the steps it would run; write nothing"
    )
    ap.add_argument(
        "--empty-allowlist",
        action="store_true",
        help="confirm the company has no --allow-ip list when a configs run would redeploy with an empty one",
    )
    return ap


def live_reapply(opts: argparse.Namespace) -> onboarding.Outcome:
    """The production reapply over the live steps; the control databases are read, never created."""
    provision = onboarding.live_provision(opts.bao_path) if opts.bao_path else None
    actions = onboarding.live_actions(provision=provision, version=opts.version)
    return reapply.run(
        opts.key,
        query=control_db.transport(),
        actions=actions,
        bench=opts.bench,
        deploy=opts.deploy,
        dry_run=opts.dry_run,
        empty_allowlist=opts.empty_allowlist,
        # Read here, said by `run` before its first step, and only when it would deploy.
        no_release="" if opts.bench else onboarding.release_refusal(opts.version),
    )


Reapply = Callable[[argparse.Namespace], onboarding.Outcome]


def reapply_main(argv: Sequence[str], *, run: Reapply | None = None) -> int:
    try:
        opts = _reapply_parser().parse_args(list(argv))
    except SystemExit as exc:
        return 0 if exc.code == 0 else EXIT_USAGE
    if not opts.dry_run and not opts.bao_path:
        print(
            "%s: reapply needs --bao-path (the OpenBao path the secrets step writes to)" % SELF,
            file=sys.stderr,
        )
        return EXIT_USAGE
    outcome = (run or live_reapply)(opts)
    if outcome.rc != 0:
        print("%s: %s" % (SELF, outcome.error), file=sys.stderr)
    return outcome.rc


# --- lifecycle -------------------------------------------------------------------


class Unbound:
    """A lifecycle seam with no production adapter: every method raises the lifecycle's own refusal with `message`."""

    def __init__(self, error: type[Exception], message: str):
        self._error = error
        self._message = message

    def __getattr__(self, attr: str) -> Callable[..., Any]:
        if attr.startswith("_"):
            raise AttributeError(attr)

        def refuse(*args: object, **kwargs: object) -> Any:
            del args, kwargs
            raise self._error(self._message)

        return refuse


@dataclasses.dataclass(frozen=True)
class LiveSeams:
    """The transports under the production adapters; None takes the live one from `lifecycle_adapters`."""

    wrangler: Callable[..., Any] | None = None  # (cwd, env) -> Wrangler
    s3: Callable[..., Any] | None = None  # (endpoint, env) -> S3, the shared pair
    company_s3: Callable[..., Any] | None = None  # (endpoint, key_id, secret) -> S3
    http: Callable[..., Any] | None = None  # (headers) -> Http
    bao: Callable[..., Any] | None = None  # (bao_path, env) -> (exists, delete)
    lookup_run: Callable[..., Any] | None = None
    aws: secrets.Aws | None = None


class Lazy:
    """An adapter built on first use for the region of the company a call names (one per region; a later call that names no company, such as a bucket or object read, goes to the adapter of the last company named, and is refused when adapters of more than one region exist, since the last one named would be a guess), so a verb that never reaches it needs none of its credentials."""

    def __init__(self, error: type[Exception], build: Callable[[str], Any]):
        self._error = error
        self._build = build
        self._inners: dict[str, Any] = {}
        self._current: Any = None

    def __getattr__(self, attr: str) -> Callable[..., Any]:
        if attr.startswith("_"):
            raise AttributeError(attr)

        def call(*args: Any, **kwargs: Any) -> Any:
            region = getattr(args[0], "region", None) if args else None
            if region:
                if str(region) not in self._inners:
                    self._inners[str(region)] = self._build(str(region))
                self._current = self._inners[str(region)]
            if self._current is None:
                raise self._error("the adapter was reached before a company was named")
            if not region and len(self._inners) > 1:
                raise self._error(
                    "a call that names no company is ambiguous: adapters exist for %s"
                    % ", ".join(sorted(self._inners))
                )
            return getattr(self._current, attr)(*args, **kwargs)

        return call


def _credentials(error: type[Exception], env: Mapping[str, str]) -> str:
    """The Cloudflare token; a missing variable is refused by name."""
    missing = [n for n in (CF_API_ENV, ACCOUNT_ENV) if not env.get(n)]
    if missing:
        raise error(
            "missing Cloudflare credentials: set %s (`bws_env exec --profile <p>` provides them)"
            % ", ".join(missing)
        )
    return env[CF_API_ENV]


def _r2(
    error: type[Exception], region: str, env: Mapping[str, str], seams: LiveSeams
) -> tuple[Any, str | None, str]:
    """(the shared-pair R2 S3 transport, built on first use so a missing pair is refused only when a bucket other than one of a company's two is reached; the region's jurisdiction; the endpoint)."""
    try:
        jurisdiction = onboarding.region_entry(region).get("r2Jurisdiction")
    except (onboarding.OnboardingError, OSError, ValueError, KeyError) as exc:
        raise error("the region %r cannot be read from regions.json: %s" % (region, exc)) from None
    prefix = "%s." % jurisdiction if jurisdiction else ""
    endpoint = "https://%s.%sr2.cloudflarestorage.com" % (env[ACCOUNT_ENV], prefix)
    built: list[Any] = []

    def shared(method: str, path: str) -> tuple[int, bytes]:
        if not built:
            try:
                built.append((seams.s3 or la.r2_s3_from_env)(endpoint, env))
            except la.LifecycleError as exc:
                raise error(str(exc)) from None
        return built[0](method, path)

    return shared, jurisdiction, endpoint


# The verb that mints each bucket-only key for a company onboarded before `enterprise add` minted it.
KEY_VERBS = {secrets.CONFIGS_ENTRY: "configs-key", secrets.AUDIT_ENTRY: "audit-key"}


def _company_s3(
    error: type[Exception], store: Any, endpoint: str, seams: LiveSeams
) -> Callable[[Any, str], Any]:
    """The transport for one of a company's three buckets, signed with the company's own key for that bucket, read from the enterprise store when first needed: the backups bucket with `ACCOUNT_BACKUP_S3_KEYPAIR`, the configs bucket with `COMPANY_CONFIGS_S3_KEYPAIR` and the audit bucket with `COMPANY_AUDIT_S3_KEYPAIR` (each a key over that bucket only; `enterprise configs-key` and `enterprise audit-key` mint them for a company onboarded before they existed). A missing key refuses naming its mint command (the configs and audit keys have a verb; the backups key is minted by `enterprise add`); nothing falls back to the shared pair, which reaches none of these buckets."""

    def for_company(company: Any, bucket: str) -> Any:
        entries = {
            company.backups_bucket: secrets.BACKUP_ENTRY,
            company.configs_bucket: secrets.CONFIGS_ENTRY,
            company.audit_bucket: secrets.AUDIT_ENTRY,
        }
        entry = entries.get(bucket)
        if entry is None:
            raise error("company %s: the requested bucket is not one of its buckets" % company.id)
        verb = KEY_VERBS.get(entry)
        hint = (
            "run `./run.sh enterprise %s %s --bao-path enterprise/<company>` (with --bench for a bench company) to mint it"
            % (verb, company.name)
            if verb
            else "the key is minted by `enterprise add`"
        )
        name = secrets.store_name(company.id, entry)
        raw = store.read([name]).get(name)
        if not raw:
            raise error(
                "company %s: the enterprise store holds no key for bucket %s (%s); %s, and without it the company cannot be exported or removed with --delete-data"
                % (company.id, bucket, name, hint)
            )
        try:
            pair = secrets._unpack_pair(entry, raw, company.id)
        except secrets.SecretsError as exc:
            raise error(str(exc)) from None
        key_id, secret = (pair[k] for k in secrets.PAIRS[entry])
        return (seams.company_s3 or la.r2_s3)(endpoint, key_id, secret)

    return for_company


def _live_exporter(
    error: type[Exception], env: Mapping[str, str], seams: LiveSeams, store: Any
) -> Lazy:
    def build(region: str) -> Any:
        _credentials(error, env)
        s3, _, endpoint = _r2(error, region, env, seams)
        cwd = paths.repo_root().joinpath(*pc.ACCOUNT_REL)
        try:
            run = (seams.wrangler or la.live_wrangler)(cwd, env)
        except wrangler_mod.WranglerNotInstalledError as exc:
            raise error(str(exc)) from None
        return la.CloudflareExporter(
            wrangler=run, s3=s3, company_s3=_company_s3(error, store, endpoint, seams)
        )

    return Lazy(error, build)


def _live_bao(error: type[Exception]) -> tuple[Any, Any]:
    """(exists, delete) over OpenBao with the `admin` token (`bao-admin-token`)."""
    try:
        return la.live_kv("enterprise")
    except la.LifecycleError as exc:
        raise error(str(exc)) from None


def _live_teardown(
    error: type[Exception],
    env: Mapping[str, str],
    seams: LiveSeams,
    store: Any,
    bao_path: str,
    lookup_domains: Sequence[str],
) -> Lazy:
    def build(region: str) -> Any:
        token = _credentials(error, env)
        if not bao_path:
            raise error("--bao-path names the OpenBao path whose entries are deleted")
        mint_token = env.get("CF_MANAGEMENT_TOKEN", "")
        if not mint_token:
            raise error(
                "CF_MANAGEMENT_TOKEN is not set (bound by --profile %s): `remove` revokes the company tokens the mint created, and only that user-level token lists them"
                % secrets.MINT_PROFILE
            )
        s3, jurisdiction, endpoint = _r2(error, region, env, seams)
        exists, delete = (seams.bao or _live_bao_pair(error))(bao_path, env)
        return la.CloudflareTeardown(
            account_id=env[ACCOUNT_ENV],
            http=(seams.http or la.cloudflare_http)(["-H", "Authorization: Bearer %s" % token]),
            token_http=(seams.http or la.cloudflare_http)(
                ["-H", "Authorization: Bearer %s" % mint_token]
            ),
            s3=s3,
            company_s3=_company_s3(error, store, endpoint, seams),
            secrets=la.BaoDeleter(bao_path, exists=exists, delete=delete),
            lookup_domains=lambda _company: tuple(lookup_domains),
            lookup_run=seams.lookup_run,
            r2_jurisdiction=jurisdiction,
            aws=(seams.aws or secrets.live_aws_code) if env.get("AWS_ACCESS_KEY_ID") else None,
        )

    return Lazy(error, build)


def _live_bao_pair(error: type[Exception]) -> Callable[..., Any]:
    return lambda _path, _env: _live_bao(error)


def lifecycle_context(
    lifecycle: Any,
    *,
    bench: bool,
    query: registry.Query | None = None,
    bao_path: str = "",
    export_root: pathlib.Path | None = None,
    env: Mapping[str, str] | None = None,
    lookup_domains: Sequence[str] = (),
    seams: LiveSeams | None = None,
) -> Any:
    """One `lifecycle.Context` over the control databases; the Exporter and Teardown are the live adapters, built on first use, and the store needs `--bao-path`."""
    q = query or control_db.transport()
    error = lifecycle.LifecycleError
    environ = dict(os.environ if env is None else env)
    live = seams or LiveSeams()
    store: Any
    if bao_path:
        try:
            store = secrets.BaoStore.from_env(bao_path)
        except secrets.SecretsError as exc:
            store = Unbound(error, "the enterprise OpenBao store cannot be opened: %s" % exc)
    else:
        store = Unbound(error, "--bao-path names the OpenBao path this verb reads")
    return lifecycle.Context(
        registry=registry.Registry(q, bench=bench),
        query=q,
        exporter=_live_exporter(error, environ, live, store),
        teardown=_live_teardown(error, environ, live, store, bao_path, lookup_domains),
        store=store,
        export_root=export_root or EXPORT_ROOT,
        env=environ,
        now=onboarding.utc_now,
        actor="operator",
    )


def _lifecycle_parser(verb: str) -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(prog="./run.sh enterprise %s" % verb)
    ap.add_argument("--bench", action="store_true")
    if verb == "list":
        ap.add_argument("--all", action="store_true", help="include removed companies")
        return ap
    if verb == "report":
        # The ids are the ones the failed command printed; a removed company has no name to call it by.
        named = ap.add_mutually_exclusive_group(required=True)
        named.add_argument("ids", nargs="*", default=[], metavar="company id")
        named.add_argument("--all", action="store_true", help="every company of the registry")
        return ap
    ap.add_argument("company")
    if verb == "update":
        ap.add_argument("--max-machines", type=int, default=None)
        ap.add_argument("--max-storage-gb", type=int, default=None)
        ap.add_argument("--max-expiry-days", type=int, default=None)
        ap.add_argument("--allow-ip", action="append", default=None)
        ap.add_argument("--clear-allow-ips", action="store_true")
        ap.add_argument("--ring", default=None)
        ap.add_argument("--ring-reason", default=None)
    elif verb == "suspend":
        ap.add_argument("--resume", action="store_true")
    else:
        ap.add_argument("--export-root", type=pathlib.Path, default=None)
        ap.add_argument("--bao-path", default="")
        if verb == "export":
            ap.add_argument(
                "--accept-missing-bucket",
                action="append",
                default=None,
                metavar="BUCKET",
                help="export without BUCKET when it answers 404 (its data is already gone, for example after a partial remove) and record the gap in the manifest; refused for a bucket that exists. Repeatable.",
            )
        if verb == "remove":
            ap.add_argument("--delete-data", action="store_true")
            ap.add_argument("--confirm", default=None)
            ap.add_argument("--lookup-domain", action="append", default=None)
    return ap


def lifecycle_main(
    verb: str, argv: Sequence[str], *, context: Callable[..., Any] | None = None
) -> int:
    lifecycle = _module(LIFECYCLE)
    if lifecycle is None:
        return _refuse_not_built("C2", LIFECYCLE)
    try:
        args = _lifecycle_parser(verb).parse_args(list(argv))
    except SystemExit as exc:
        return 0 if exc.code == 0 else EXIT_USAGE
    ctx = (context or lifecycle_context)(
        lifecycle,
        bench=args.bench,
        bao_path=getattr(args, "bao_path", ""),
        export_root=getattr(args, "export_root", None),
        lookup_domains=tuple(getattr(args, "lookup_domain", None) or ()),
    )
    if verb == "list":
        return int(lifecycle.cmd_list(ctx, include_removed=args.all))
    if verb == "report":
        return int(lifecycle.cmd_report(ctx, args.ids))
    if verb == "suspend":
        return int(lifecycle.cmd_suspend(ctx, args.company, resume=args.resume))
    if verb == "export":
        accepted = {"accept_missing_buckets": args.accept_missing_bucket or ()}
        return int(
            lifecycle.cmd_export(
                ctx, args.company, **(accepted if args.accept_missing_bucket else {})
            )
        )
    if verb == "remove":
        return int(
            lifecycle.cmd_remove(
                ctx, args.company, delete_data=args.delete_data, confirm=args.confirm
            )
        )
    allow_ips = [] if args.clear_allow_ips else args.allow_ip
    return int(
        lifecycle.cmd_update(
            ctx,
            args.company,
            max_machines=args.max_machines,
            max_storage_gb=args.max_storage_gb,
            max_expiry_days=args.max_expiry_days,
            allow_ips=allow_ips,
            ring=args.ring,
            ring_reason=args.ring_reason,
        )
    )


def bucket_key_main(
    entry: str,
    argv: Sequence[str],
    *,
    context: Callable[..., Any] | None = None,
    minter: secrets.BucketMinter | None = None,
    env: Mapping[str, str] | None = None,
) -> int:
    """`enterprise configs-key` and `enterprise audit-key`: mint one bucket-only key (`secrets.BUCKET_KEYS`) of a company onboarded before `enterprise add` minted it, and store it. Idempotent: a company whose store already holds the key is left alone. Needs `CF_MANAGEMENT_TOKEN` (profile `enterprise-mint`), and changes nothing on the company's Worker."""
    verb = KEY_VERBS[entry]
    label = secrets.BUCKET_KEYS[entry].label
    lifecycle = _module(LIFECYCLE)
    if lifecycle is None:
        return _refuse_not_built("C2", LIFECYCLE)
    ap = argparse.ArgumentParser(prog="./run.sh enterprise %s" % verb)
    ap.add_argument("company")
    ap.add_argument("--bench", action="store_true")
    ap.add_argument("--bao-path", default="")
    try:
        args = ap.parse_args(list(argv))
    except SystemExit as exc:
        return 0 if exc.code == 0 else EXIT_USAGE
    environ = dict(os.environ if env is None else env)
    try:
        if not args.bao_path:
            raise lifecycle.LifecycleError(
                "--bao-path names the OpenBao path company secrets live under"
            )
        ctx = (context or lifecycle_context)(lifecycle, bench=args.bench, bao_path=args.bao_path)
        target = lifecycle.load_company(ctx, args.company)
        use: secrets.BucketMinter
        if minter is not None:
            use = minter
        else:
            token = environ.get("CF_MANAGEMENT_TOKEN", "")
            if not token:
                raise lifecycle.LifecycleError(
                    "CF_MANAGEMENT_TOKEN is not set (bound by --profile %s)" % secrets.MINT_PROFILE
                )
            use = secrets.CloudflareMinter.from_headers(["-H", "Authorization: Bearer %s" % token])
        company = secrets.Company(
            id=target.id,
            name=target.name,
            region=target.region,
            cf_account_id=onboarding.CF_ACCOUNT_ID,
            r2_jurisdiction=onboarding.region_entry(target.region).get("r2Jurisdiction"),
        )
        minted = secrets.ensure_bucket_key(company, entry, store=ctx.store, minter=use)
    except (
        lifecycle.LifecycleError,
        secrets.SecretsError,
        onboarding.OnboardingError,
        OSError,
    ) as exc:
        print("%s: %s failed: %s" % (SELF, verb, exc), file=sys.stderr)
        return 1
    print("company %s: %s key %s" % (target.id, label, "minted" if minted else "already stored"))
    return 0


def _credits_parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(
        prog="./run.sh enterprise credits", description="grant or refund Rediacc AI credits"
    )
    ap.add_argument("company")
    what = ap.add_mutually_exclusive_group(required=True)
    what.add_argument("--credits", type=int, help="how many to grant; 1,000 are 1 USD")
    what.add_argument(
        "--repeat",
        metavar="KEY",
        help="finish a grant that was never answered, or free its line; a removed company is named by its id",
    )
    what.add_argument(
        "--refund",
        metavar="KEY",
        help="take back the unused part of a grant; its invoice line stays used, so credits that went to the wrong company are granted to the right one with --reason",
    )
    what.add_argument("--list", action="store_true", help="what the registry holds of the company")
    ap.add_argument("--invoice", default="", help="the invoice the credits are bought with")
    ap.add_argument("--line", type=int, default=None, help="its line, from 1")
    ap.add_argument(
        "--reason",
        default="",
        help="why; for a grant without an invoice the customer reads it on the credits page, so nothing internal goes in here; for a refund it stays in our registry",
    )
    ap.add_argument(
        "--again",
        action="store_true",
        help="grant the same amount for the same --reason once more, although it was granted before",
    )
    ap.add_argument(
        "--by", default="", help="who grants, finishes or refunds; stays in our registry"
    )
    ap.add_argument("--expires-in-months", type=int, default=ai_credits.MONTHS)
    ap.add_argument("--bao-path", default="")
    ap.add_argument("--bench", action="store_true")
    return ap


def _asked_grant(args: argparse.Namespace) -> ai_credits.Grant:
    """The grant the arguments name: an invoice line, or a reason, never both and never neither."""
    if bool(args.invoice) == bool(args.reason.strip()) or bool(args.invoice) != (
        args.line is not None
    ):
        raise ai_credits.CreditsError("a grant takes --invoice with --line, or --reason alone")
    if args.invoice:
        return ai_credits.invoice_grant(
            args.credits, args.invoice, args.line, args.expires_in_months
        )
    return ai_credits.hand_grant(args.credits, args.reason, args.expires_in_months)


def credits_main(
    argv: Sequence[str],
    *,
    context: Callable[..., Any] | None = None,
    post: Callable[..., Any] = onboarding.account_post,
) -> int:
    try:
        args = _credits_parser().parse_args(list(argv))
    except SystemExit as exc:
        return 0 if exc.code == 0 else EXIT_USAGE
    asked = _asked_grant(args) if args.credits is not None else None
    ctx = (context or lifecycle_context)(lifecycle, bench=args.bench, bao_path=args.bao_path)
    company = (
        lifecycle.load_by_id(ctx, args.company) if args.repeat or args.list else None
    ) or lifecycle.load_company(ctx, args.company)
    if args.list:
        print("\n".join(ai_credits.listing(ctx, company)))
    elif asked is not None:
        print(ai_credits.grant(ctx, company, asked, args.by, again=args.again, post=post))
    elif args.repeat:
        print(ai_credits.repeat(ctx, company, args.repeat, args.by, post=post))
    else:
        print(ai_credits.refund(ctx, company, args.refund, args.reason, args.by, post=post))
    return 0


def country_main(
    argv: Sequence[str],
    *,
    context: Callable[..., Any] | None = None,
    post: Callable[..., Any] = onboarding.account_post,
) -> int:
    ap = argparse.ArgumentParser(
        prog="./run.sh enterprise country",
        description="set the country of a company's billing address",
    )
    ap.add_argument("company")
    ap.add_argument("--set", dest="country", metavar="XX", required=True)
    ap.add_argument("--by", required=True, help="who sets it; stays in our registry")
    ap.add_argument("--bao-path", default="")
    ap.add_argument("--bench", action="store_true")
    try:
        args = ap.parse_args(list(argv))
    except SystemExit as exc:
        return 0 if exc.code == 0 else EXIT_USAGE
    ctx = (context or lifecycle_context)(lifecycle, bench=args.bench, bao_path=args.bao_path)
    company = lifecycle.load_company(ctx, args.company)
    print(ai_credits.set_country(ctx, company, args.country, args.by, post=post))
    return 0


def ai_consent_main(
    argv: Sequence[str],
    *,
    context: Callable[..., Any] | None = None,
    post: Callable[..., Any] = onboarding.account_post,
) -> int:
    ap = argparse.ArgumentParser(
        prog="./run.sh enterprise ai-consent",
        description="withdraw a company's consent to Rediacc AI, because it asked us to",
    )
    ap.add_argument("company")
    ap.add_argument("--withdraw", action="store_true", required=True)
    ap.add_argument("--asked-by", required=True, help="the person or address the request came from")
    ap.add_argument(
        "--reason",
        required=True,
        help="what they wrote, or where the email is; the company can read it",
    )
    ap.add_argument("--by", required=True, help="who of us does it; stays in our registry")
    ap.add_argument("--bao-path", default="")
    ap.add_argument("--bench", action="store_true")
    try:
        args = ap.parse_args(list(argv))
    except SystemExit as exc:
        return 0 if exc.code == 0 else EXIT_USAGE
    ctx = (context or lifecycle_context)(lifecycle, bench=args.bench, bao_path=args.bao_path)
    company = lifecycle.load_company(ctx, args.company)
    print(ai_consent.withdraw(ctx, company, args.asked_by, args.reason, args.by, post=post))
    return 0


def configs_key_main(argv: Sequence[str], **kw: Any) -> int:
    return bucket_key_main(secrets.CONFIGS_ENTRY, argv, **kw)


def audit_key_main(argv: Sequence[str], **kw: Any) -> int:
    return bucket_key_main(secrets.AUDIT_ENTRY, argv, **kw)


EXPECTED_ERRORS: tuple[type[Exception], ...] = (
    control_db.ControlDbError,
    lifecycle.LifecycleError,
    secrets.SecretsError,
    onboarding.OnboardingError,
    registry.RegistryUnreachableError,
    configs.ConfigError,
    dns.DnsClaimError,
    names.CompanyNameError,
    proof.LabError,
    ai_credits.CreditsError,
    billing_country.CountryError,
)

# --- dispatch --------------------------------------------------------------------


def main(
    argv: Sequence[str], *, add: Add | None = None, context: Callable[..., Any] | None = None
) -> int:
    """Run one verb; an error the enterprise package raises on purpose becomes one stderr line and rc 1, anything else keeps its traceback."""
    try:
        return _dispatch(argv, add=add, context=context)
    except EXPECTED_ERRORS as exc:
        print("%s: %s" % (SELF, exc), file=sys.stderr)
        return 1


def _dispatch(argv: Sequence[str], *, add: Add | None, context: Callable[..., Any] | None) -> int:
    args = list(argv)
    if not args:
        print(USAGE, file=sys.stderr)
        return EXIT_USAGE
    verb, rest = args[0], args[1:]
    if verb in ("-h", "--help", "help"):
        print(USAGE)
        return 0
    if verb == "add":
        return add_main(rest, add=add)
    if verb == "reapply":
        return reapply_main(rest)
    if verb in LIFECYCLE_VERBS:
        return lifecycle_main(verb, rest, context=context)
    if verb == "configs-key":
        return configs_key_main(rest, context=context)
    if verb == "audit-key":
        return audit_key_main(rest, context=context)
    if verb == "credits":
        return credits_main(rest, context=context)
    if verb == "country":
        return country_main(rest, context=context)
    if verb == "ai-consent":
        return ai_consent_main(rest, context=context)
    if verb == "release":
        rings = _module(RINGS_RUN)
        if rings is None:
            return _refuse_not_built("K2", RINGS_RUN)
        return int(rings.main(rest))
    if verb == "proof":
        return int(proof.main(rest))
    if verb == "control":
        return int(control_db.main(rest))
    if verb == "dns":
        return int(dns.main(rest))
    print("%s: unknown enterprise verb: %s" % (SELF, verb), file=sys.stderr)
    print(USAGE, file=sys.stderr)
    return EXIT_USAGE


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

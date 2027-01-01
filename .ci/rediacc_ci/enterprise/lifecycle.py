"""Company lifecycle after `enterprise add`: list, update, suspend, export and remove.

Every verb is a plain function over a `Context` whose seams are injected, so tests drive them over in-memory control databases and recording fakes and never reach Cloudflare, OpenBao or AWS. The production seams (a D1 query transport, an exporter over the D1 and R2 APIs, a teardown over wrangler and the Cloudflare API, the enterprise OpenBao store) are built by the caller.

The rules of PLAN-enterprise-isolation.md (Design, *Company lifecycle*; ruling 10):

- `remove` needs a completed export whose files still hash to the manifest, keeps every byte unless `delete_data` is set with `confirm` equal to the company name, has no timer, and refuses whenever `GITHUB_ACTIONS` is set. No workflow calls it; the leak and proof gates check that.
- `list`, `export` and `remove` print or write company labels, so they refuse under GitHub Actions as well, where the log is public.
- Nothing destructive happens before every check has passed, and with `delete_data` the checks include a fresh D1 dump and bucket listing compared with the export (a company that changed since the export is refused; object contents are not re-read). After the last destructive step succeeded the audit row is written first and the control row turns `removed` second, so a failure between them leaves a remove that can be repeated (it then writes a second audit row) rather than a removed company with no audit. `suspend`, `update` and `remove` write more than one row in separate statements (`list` and `export` write none), so a failure mid-way is recovered by repeating the verb, not rolled back.
- A region that cannot be read stops the verb (`RegistryUnreachableError` names it): a name that cannot be proven absent everywhere is never guessed.
"""

from __future__ import annotations

import hashlib
import json
import os
import sys
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any, Protocol

from rediacc_ci.deploy import proxy_configs as pc
from rediacc_ci.enterprise import company_report, control_db, registry, secrets

if TYPE_CHECKING:
    import pathlib

    from rediacc_ci.enterprise.registry import Query

RINGS = ("canary", "small", "medium", "large")
AUTO_RING = "auto"
MANIFEST = "manifest.json"
DUMP = "d1.sql"
SECRETS_FILE = "secrets.json"
# Written immediately before a `delete_data` remove deletes its first bucket, holding the export's `exported_at`: a resumed remove (its buckets or database already gone) is then not judged against data its own earlier run deleted. A run that fails before that point leaves no mark, so its resume checks the still-intact data again. `export` removes it with the manifest.
CHECKED = "remove-checked"
# Kept in the export: losing the config server key loses layer 3 data, and the backup KEK opens the backups.
DURABLE = ("ACCOUNT_CONFIG_SERVER_KEY", "ACCOUNT_BACKUP_STORE_KEK")
CI_VAR = "GITHUB_ACTIONS"
Out = Callable[[str], None]


class LifecycleError(RuntimeError):
    """A refusal or a failed step. Messages name the step and the error type, never a secret value."""


class CloudflareRefusalError(LifecycleError):
    """Cloudflare answered without success; the text quotes Cloudflare's own message, which can name the company, so `_step` masks the company name in it."""


class BucketMissingError(LifecycleError):
    """A company bucket the exporter listed does not exist (HTTP 404)."""


@dataclass(frozen=True)
class Target:
    """One company as the control database holds it."""

    id: str
    name: str
    region: str
    state: str
    unlisted: bool

    @property
    def configs_bucket(self) -> str:
        return "configs-%s" % self.name

    @property
    def backups_bucket(self) -> str:
        return "backups-%s" % self.name

    @property
    def audit_bucket(self) -> str:
        return "audit-%s" % self.name

    @property
    def buckets(self) -> tuple[str, str, str]:
        return (self.configs_bucket, self.backups_bucket, self.audit_bucket)


class Exporter(Protocol):
    def dump_d1(self, company: Target) -> str: ...

    def bucket_keys(self, company: Target, bucket: str) -> Sequence[str]: ...

    def get_object(self, company: Target, bucket: str, key: str) -> bytes: ...


class Teardown(Protocol):
    def undeploy(self, company: Target) -> None: ...

    def delete_d1(self, company: Target) -> None: ...

    def delete_bucket(self, company: Target, bucket: str) -> None: ...

    def delete_secret(self, name: str) -> None: ...

    def revoke_tokens(self, company: Target) -> None: ...

    def delete_mail_user(self, company: Target) -> None: ...

    def drop_lookup(self, company: Target) -> None: ...


@dataclass
class Context:
    registry: registry.Registry
    query: Query
    exporter: Exporter
    teardown: Teardown
    store: secrets.Store
    export_root: pathlib.Path
    env: Mapping[str, str] = field(default_factory=dict)
    now: Callable[[], str] = lambda: ""
    actor: str = "operator"
    # How ops-health is told a change of state (`company_report`); None takes the live way, with the token of `env`.
    teller: company_report.Teller | None = None

    @property
    def bench(self) -> bool:
        return self.registry.bench


@dataclass
class UpdateResult:
    changes: dict[str, Any]
    redeploy_needed: bool


@dataclass
class RemoveResult:
    company_id: str
    data_deleted: bool
    steps: list[str]
    # Why ops-health was not told of the removal, with the command that repeats it; empty when it was.
    untold: str = ""


# --- shared helpers ------------------------------------------------------------------


def _refuse_ci(ctx: Context) -> None:
    if ctx.env.get(CI_VAR):
        raise LifecycleError(
            "refused under %s: this verb prints or removes company data and no workflow may run it"
            % CI_VAR
        )


def _step(what: str, fn: Callable[..., Any], *args: Any) -> Any:
    """Run one seam call; a failure keeps only its type, because its text may quote a value. Raised outside the except block so no seam exception is chained.

    A CloudflareRefusalError keeps its text, since it quotes Cloudflare's own message and error codes, but the name of every company the call was handed is masked in it: Cloudflare's message can name the company, and the operator's output carries the id only (review 668a96ec.1, for export and remove alike). Every other LifecycleError is this package's own message, which names buckets and steps on purpose, and passes unchanged."""
    masked = ""
    try:
        return fn(*args)
    except CloudflareRefusalError as exc:
        names = [arg.name for arg in args if isinstance(arg, Target)]
        text = str(exc)
        masked = control_db.mask_names(text, names) if names else text
        if masked == text:
            raise
    except LifecycleError:
        raise
    except secrets.SEAM_ERRORS as exc:
        failed = type(exc).__name__
    if masked:
        raise CloudflareRefusalError(masked)
    raise LifecycleError("%s failed (%s)" % (what, failed))


def load_company(ctx: Context, name: str) -> Target:
    """The live company named `name`; every region is read, and an unreachable one raises RegistryUnreachableError."""
    row = ctx.registry.find(name)
    if row is None:
        raise LifecycleError("no company named %s" % name)
    return _target(row)


def load_by_id(ctx: Context, company_id: str) -> Target | None:
    """The company of that opaque id, a removed one too, or None: a removed company's name can be another's by now."""
    row = next((r for r in ctx.registry.companies() if r["id"] == company_id), None)
    return _target(row) if row else None


def _target(row: Mapping[str, Any]) -> Target:
    return Target(
        id=row["id"],
        name=row["name"],
        region=row["region"],
        state=row["state"],
        unlisted=bool(row.get("unlisted")),
    )


def _db(ctx: Context, company: Target) -> str:
    return registry.control_database(company.region, ctx.bench)


def _audit(
    ctx: Context, company: Target, action: str, detail: Mapping[str, Any] | None = None
) -> None:
    ctx.query(
        _db(ctx, company),
        "INSERT INTO audit (at, company_id, actor, action, detail) VALUES (?, ?, ?, ?, ?)",
        [
            ctx.now(),
            company.id,
            ctx.actor,
            action,
            json.dumps(detail, sort_keys=True) if detail else None,
        ],
    )


def _touch(ctx: Context, company: Target, state: str) -> None:
    ctx.query(
        _db(ctx, company),
        "UPDATE companies SET state = ?, updated_at = ? WHERE id = ?",
        [state, ctx.now(), company.id],
    )


def _report(ctx: Context, company: Target) -> None:
    """Tell ops-health the state just written; a bench company is not watched. The write stands when this fails, so the error says both."""
    if ctx.bench:
        return
    teller = ctx.teller or company_report.Teller(ctx.env)
    try:
        company_report.tell(
            ctx.query, _db(ctx, company), company.id, teller=teller, now=ctx.now(), actor=ctx.actor
        )
    except company_report.ReportError as exc:
        raise LifecycleError(str(exc)) from None


# --- list ----------------------------------------------------------------------------

LIST_SQL = (
    "SELECT c.id, c.name, c.region, c.state, c.unlisted, s.max_machines, s.max_storage_gb, "
    "s.max_expiry_days, r.machines_high_water "
    "FROM companies c LEFT JOIN scope s ON s.company_id = c.id LEFT JOIN ring r ON r.company_id = c.id "
    "ORDER BY c.name"
)


def list_companies(ctx: Context, *, include_removed: bool = False) -> list[dict]:
    _refuse_ci(ctx)
    out: list[dict] = []
    for region, rows in ctx.registry.read_all(LIST_SQL).items():
        out.extend({**row, "region": row.get("region") or region} for row in rows)
    out.sort(key=lambda r: r["name"])
    return out if include_removed else [r for r in out if r["state"] != "removed"]


# --- suspend -------------------------------------------------------------------------


def suspend(ctx: Context, name: str, *, resume: bool = False) -> Target:
    """Suspend or resume a company. The signer reads suspension from `companies.state` alone (control/migrations/0001_control.sql), so the state is the one write. Repeating it is harmless."""
    company = load_company(ctx, name)
    if company.state == "onboarding":
        raise LifecycleError(
            "company %s is still onboarding; finish or resume `enterprise add` first" % company.id
        )
    _audit(ctx, company, "resume" if resume else "suspend")
    _touch(ctx, company, "active" if resume else "suspended")
    try:
        _report(ctx, company)
    except LifecycleError as exc:
        raise LifecycleError("%s, but %s" % ("resumed" if resume else "suspended", exc)) from None
    return company


# --- update --------------------------------------------------------------------------


# One fixed statement per column: no SQL text is built from a name.
SCOPE_UPDATES = {
    "max_machines": "UPDATE scope SET max_machines = ? WHERE company_id = ?",
    "max_storage_gb": "UPDATE scope SET max_storage_gb = ? WHERE company_id = ?",
    "max_expiry_days": "UPDATE scope SET max_expiry_days = ? WHERE company_id = ?",
    "allow_ips": "UPDATE scope SET allow_ips = ? WHERE company_id = ?",
}


def _limit(label: str, value: Any, minimum: int) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or value < minimum:
        raise LifecycleError("%s must be an integer of at least %d" % (label, minimum))
    return value


def update(
    ctx: Context,
    name: str,
    *,
    max_machines: int | None = None,
    max_storage_gb: int | None = None,
    max_expiry_days: int | None = None,
    allow_ips: Sequence[str] | None = None,
    ring: str | None = None,
    ring_reason: str | None = None,
) -> UpdateResult:
    """Change the limits the signer checks, the proxy IP allowlist (a redeploy applies it) or the release ring override."""
    sets: dict[str, Any] = {}
    if max_machines is not None:
        sets["max_machines"] = _limit("max_machines", max_machines, 1)
    if max_storage_gb is not None:
        sets["max_storage_gb"] = _limit("max_storage_gb", max_storage_gb, 0)
    if max_expiry_days is not None:
        sets["max_expiry_days"] = _limit("max_expiry_days", max_expiry_days, 1)
    if allow_ips is not None:
        ips = [str(i).strip() for i in allow_ips]
        if ips:
            reason = pc.allow_ips_refusal(",".join(ips))
            if reason:
                raise LifecycleError(reason)
        sets["allow_ips"] = ips
    if ring is not None:
        if ring != AUTO_RING and ring not in RINGS:
            raise LifecycleError("ring must be one of %s or %s" % (", ".join(RINGS), AUTO_RING))
        if ring != AUTO_RING and not (ring_reason or "").strip():
            raise LifecycleError("a ring override needs a reason")
    if not sets and ring is None:
        raise LifecycleError("nothing to update")
    company = load_company(ctx, name)
    database = _db(ctx, company)
    changes = dict(sets)
    if ring is not None:
        if ring != AUTO_RING:
            changes["ring_reason"] = ring_reason
        changes["ring"] = ring
    _audit(ctx, company, "update", changes)
    for column, value in sets.items():
        ctx.query(
            database,
            SCOPE_UPDATES[column],
            [json.dumps(value) if column == "allow_ips" else value, company.id],
        )
    if ring is not None:
        if ring == AUTO_RING:
            ctx.query(database, "DELETE FROM ring_override WHERE company_id = ?", [company.id])
        else:
            ctx.query(
                database,
                "INSERT OR REPLACE INTO ring_override (company_id, ring, reason, set_at) VALUES (?, ?, ?, ?)",
                [company.id, ring, ring_reason, ctx.now()],
            )
    return UpdateResult(changes=changes, redeploy_needed="allow_ips" in sets)


# --- export --------------------------------------------------------------------------


def _sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _write(
    path: pathlib.Path, data: bytes, mode: int = 0o600, root: pathlib.Path | None = None
) -> None:
    """Write `path` at `mode` (an export holds company data, so the default is owner-only); every directory from its parent up to `root` is made 0700."""
    path.parent.mkdir(parents=True, exist_ok=True)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, mode)
    with os.fdopen(fd, "wb") as handle:
        handle.write(data)
    os.chmod(path, mode)
    folder = path.parent
    while True:
        os.chmod(folder, 0o700)
        if root is None or folder in (root, folder.parent):
            break
        folder = folder.parent


def _kept_mid_removal(ctx: Context, company: Target) -> bool:
    """Whether `remove --delete-data` already began deleting this company's data (the `CHECKED` mark equals a verified export's timestamp) and a bucket it deletes first is gone. Then the earlier export is the only copy of that bucket, so it is kept: a fresh export would overwrite it with a shortfall. A missing bucket without the mark is a real error, which the export itself raises."""
    try:
        exported_at = verify_export(ctx, company)
        if (ctx.export_root / company.id / CHECKED).read_text() != exported_at:
            return False
    except (LifecycleError, OSError):
        return False
    transient = ""
    for bucket in company.buckets:
        try:
            ctx.exporter.bucket_keys(company, bucket)
        except BucketMissingError:
            return True
        except secrets.SEAM_ERRORS as exc:
            # One unreadable bucket must not decide the verdict: a later bucket may be the missing one.
            transient = transient or "%s (%s)" % (bucket, type(exc).__name__)
    if transient:
        raise LifecycleError(
            "export refused: listing bucket %s failed and no other bucket proved missing, so whether removal already deleted data is unknown; retry"
            % transient
        )
    return False


MISSING_REASON = "missing at export"


def missing_buckets(ctx: Context, name: str) -> list[str]:
    """The buckets of company `name` whose listing answers 404 right now, for the caller that decides which of them `export` may accept (`--accept-missing-bucket`). A listing that fails any other way raises."""
    company = load_company(ctx, name)
    gone: list[str] = []
    for bucket in company.buckets:
        try:
            _step("missing-bucket probe: list bucket", ctx.exporter.bucket_keys, company, bucket)
        except BucketMissingError:
            gone.append(bucket)
    return gone


def export(ctx: Context, name: str, *, accept_missing_buckets: Sequence[str] = ()) -> pathlib.Path:
    """Dump the D1 database, copy the configs, backups and audit buckets and keep the durable secrets under `<export_root>/<company id>/`. The manifest, with `complete` and a hash per file, is written last, so an interrupted export never looks finished.

    A company whose removal already deleted a bucket keeps its earlier completed export (`_kept_mid_removal`), with a note on stderr.
    A bucket named in `accept_missing_buckets` is exported as a recorded gap (`missing_buckets` in the manifest) when it answers 404, and refused when it exists (before any earlier export is touched, and on the kept-export path too), so the flag never hides data.
    The kept export is returned as it is: its manifest is not rewritten, so an accepted gap is recorded only by an export that runs."""
    _refuse_ci(ctx)
    company = load_company(ctx, name)
    accepted = sorted(set(accept_missing_buckets))
    for bucket in accepted:
        if bucket not in company.buckets:
            raise LifecycleError(
                "--accept-missing-bucket %s is not a bucket of company %s (%s)"
                % (bucket, company.id, ", ".join(company.buckets))
            )
    # Checked before anything is unlinked or returned: an accepted bucket that exists is refused up front, so a refused export leaves the company's earlier completed export in place and a kept export never accepts an existing bucket silently.
    for bucket in accepted:
        try:
            _step("export failed: list bucket", ctx.exporter.bucket_keys, company, bucket)
        except BucketMissingError:
            continue
        raise LifecycleError(
            "export failed: --accept-missing-bucket %s refused: the bucket exists, so it is exported, never skipped"
            % bucket
        )
    target = ctx.export_root / company.id
    manifest_path = target / MANIFEST
    if _kept_mid_removal(ctx, company):
        print(
            "enterprise export: company %s is mid-removal and a bucket is already deleted; the completed export of %s is kept"
            % (company.id, verify_export(ctx, company)),
            file=sys.stderr,
        )
        return target
    failed = ""
    try:
        # An older export must not vouch for a half-written new one.
        manifest_path.unlink(missing_ok=True)
        (target / CHECKED).unlink(missing_ok=True)
        files: dict[str, str] = {}
        dump = _step("export failed: d1 dump", ctx.exporter.dump_d1, company).encode()
        _write(target / DUMP, dump, root=target)
        files[DUMP] = _sha(dump)
        objects: list[dict[str, str]] = []
        gaps: list[dict[str, str]] = []
        for bucket in company.buckets:
            try:
                keys = _step(
                    "export failed: list bucket", ctx.exporter.bucket_keys, company, bucket
                )
            except BucketMissingError:
                if bucket not in accepted:
                    raise
                gaps.append({"bucket": bucket, "reason": MISSING_REASON, "at": ctx.now()})
                continue
            if bucket in accepted:
                raise LifecycleError(
                    "export failed: --accept-missing-bucket %s refused: the bucket exists, so it is exported, never skipped"
                    % bucket
                )
            for index, key in enumerate(keys):
                data = _step(
                    "export failed: get object", ctx.exporter.get_object, company, bucket, key
                )
                rel = "objects/%s/%d" % (bucket, index)
                _write(target / rel, data, root=target)
                files[rel] = _sha(data)
                objects.append({"bucket": bucket, "key": key, "file": rel})
        wanted = {secrets.store_name(company.id, k): k for k in DURABLE}
        held = _step("export failed: read secrets", ctx.store.read, list(wanted))
        if secrets.store_name(company.id, "ACCOUNT_CONFIG_SERVER_KEY") not in held:
            raise LifecycleError("export failed: the config server key is not in the store")
        kept = {wanted[n]: v for n, v in held.items()}
        blob = json.dumps(kept, sort_keys=True).encode()
        _write(target / SECRETS_FILE, blob, 0o600, root=target)
        files[SECRETS_FILE] = _sha(blob)
        manifest = {
            "company_id": company.id,
            "exported_at": ctx.now(),
            "state_at_export": company.state,
            "complete": True,
            "files": files,
            "objects": objects,
            "secret_names": sorted(kept),
        }
        if gaps:
            manifest["missing_buckets"] = gaps
        manifest_tmp = target / (MANIFEST + ".tmp")
        _write(manifest_tmp, json.dumps(manifest, indent=2, sort_keys=True).encode(), root=target)
        os.replace(manifest_tmp, manifest_path)
    except LifecycleError as exc:
        if str(exc).startswith("export failed"):
            raise
        raise LifecycleError("export failed: %s" % exc) from None
    except OSError as exc:
        failed = type(exc).__name__
    if failed:
        raise LifecycleError("export failed: %s" % failed)
    return target


def verify_export(ctx: Context, company: Target) -> str:
    """The export's timestamp when a complete manifest of this company exists and every file still hashes to it; raises naming the first problem."""
    target = ctx.export_root / company.id
    try:
        manifest = json.loads((target / MANIFEST).read_text())
    except (OSError, ValueError):
        raise LifecycleError(
            "no completed export of company %s; run `enterprise export` first" % company.id
        ) from None
    if not isinstance(manifest, dict) or manifest.get("complete") is not True:
        raise LifecycleError(
            "the export of company %s is not complete; run `enterprise export` again" % company.id
        )
    if manifest.get("company_id") != company.id:
        raise LifecycleError(
            "the export manifest belongs to another company; run `enterprise export` again"
        )
    files = manifest.get("files")
    if not isinstance(files, dict) or DUMP not in files:
        raise LifecycleError(
            "the export manifest lists no database dump; run `enterprise export` again"
        )
    if SECRETS_FILE not in files:
        raise LifecycleError(
            "the export manifest lists no secrets file; run `enterprise export` again"
        )
    for gap in manifest.get("missing_buckets") or []:
        if not isinstance(gap, dict) or gap.get("bucket") not in company.buckets:
            raise LifecycleError(
                "the export manifest records a missing bucket that is not one of this company's; run `enterprise export` again"
            )
    for entry in manifest.get("objects") or []:
        if not isinstance(entry, dict) or entry.get("file") not in files:
            raise LifecycleError(
                "the export manifest names an object file it does not hash; run `enterprise export` again"
            )
    for rel, digest in sorted(files.items()):
        try:
            data = (target / rel).read_bytes()
        except OSError:
            raise LifecycleError(
                "export file %s is missing; run `enterprise export` again" % rel
            ) from None
        if _sha(data) != digest:
            raise LifecycleError("export file %s no longer matches its manifest hash" % rel)
    return str(manifest.get("exported_at", ""))


# --- remove --------------------------------------------------------------------------


def _refuse_stale_export(ctx: Context, company: Target) -> None:
    """Refuse `delete_data` when the company's database or bucket listing no longer matches its verified export: what changed since would be deleted unexported. Object contents are not re-read; their keys are."""
    folder = ctx.export_root / company.id
    manifest = json.loads((folder / MANIFEST).read_text())
    exported_at = manifest.get("exported_at", "")
    try:
        if (folder / CHECKED).read_text() == exported_at:
            return
    except OSError:
        pass
    again = "changed since the export of %s; run `enterprise export` again" % exported_at
    fresh = _step("stale-export check: d1 dump", ctx.exporter.dump_d1, company).encode()
    if _sha(fresh) != manifest["files"][DUMP]:
        raise LifecycleError("the database of company %s %s" % (company.id, again))
    held = {(o.get("bucket"), o.get("key")) for o in manifest.get("objects") or []}
    gone = {g.get("bucket") for g in manifest.get("missing_buckets") or []}
    now: set[tuple[Any, Any]] = set()
    for bucket in company.buckets:
        try:
            keys = _step(
                "stale-export check: list bucket", ctx.exporter.bucket_keys, company, bucket
            )
        except BucketMissingError:
            if bucket in gone:
                continue  # recorded as missing at export and still missing: nothing to compare
            raise
        now.update((bucket, key) for key in keys)
    if now != held:
        raise LifecycleError("the buckets of company %s %s" % (company.id, again))


def _record_stale_check(ctx: Context, company: Target) -> None:
    """Mark the export checked, right before the first data deletion: from here on a resume must not re-judge data this run deletes."""
    folder = ctx.export_root / company.id
    exported_at = json.loads((folder / MANIFEST).read_text()).get("exported_at", "")
    _step("stale-export check: record", _write, folder / CHECKED, exported_at.encode())


def _secret_names(company: Target) -> list[str]:
    keys = {*secrets.GENERATED, *secrets.OWNED, *secrets.PAIRS}
    return sorted(secrets.store_name(company.id, k) for k in keys)


def remove(
    ctx: Context, name: str, *, delete_data: bool, confirm: str | None = None
) -> RemoveResult:
    """Undeploy a company. Needs a verified export, never runs under GitHub Actions, and keeps D1, buckets and secrets unless `delete_data` comes with `confirm` equal to the company name."""
    _refuse_ci(ctx)
    company = load_company(ctx, name)
    if delete_data and confirm != company.name:
        raise LifecycleError("--delete-data needs --confirm <company> with the exact company name")
    verify_export(ctx, company)
    if delete_data:
        _refuse_stale_export(ctx, company)
    steps: list[str] = []

    def run(what: str, fn: Callable[..., Any], *args: Any) -> None:
        failure: tuple[type[LifecycleError], str] | None = None
        try:
            _step(what, fn, *args)
        except LifecycleError as exc:
            # Every error of a remove step masks the company name (a Cloudflare message, or a bucket name `configs-<company>`): the operator's output carries the id only. The error keeps its type, and is raised below, outside the except block, so nothing is chained. A failure with empty text is still a failure.
            text = str(exc)
            failure = (type(exc), control_db.mask_names(text, [company.name]) or text)
        if failure is not None:
            raise failure[0](failure[1])
        steps.append(what)

    run("undeploy", ctx.teardown.undeploy, company)
    if not company.unlisted:
        run("drop lookup", ctx.teardown.drop_lookup, company)
    if delete_data:
        _record_stale_check(ctx, company)
        for bucket in company.buckets:
            run("delete bucket", ctx.teardown.delete_bucket, company, bucket)
        # After the buckets: the company's backups key lists and empties its bucket, and the revoke ends it.
        run("revoke tokens", ctx.teardown.revoke_tokens, company)
        run("delete mail user", ctx.teardown.delete_mail_user, company)
        run("delete d1", ctx.teardown.delete_d1, company)
        for secret in _secret_names(company):
            run("delete secret", ctx.teardown.delete_secret, secret)
    _audit(ctx, company, "remove", {"data_deleted": delete_data, "steps": len(steps)})
    _touch(ctx, company, "removed")
    result = RemoveResult(company_id=company.id, data_deleted=delete_data, steps=steps)
    try:
        _report(ctx, company)
    except LifecycleError as exc:
        # The company is gone whatever ops-health knows of it.
        result.untold = str(exc)
    return result


# --- command wrappers ----------------------------------------------------------------

REFUSALS = (LifecycleError, registry.RegistryUnreachableError)


def cmd_list(ctx: Context, *, include_removed: bool = False, out: Out = print) -> int:
    try:
        rows = list_companies(ctx, include_removed=include_removed)
    except REFUSALS as exc:
        out("enterprise list: %s" % exc)
        return 1
    for r in rows:
        out(
            "%-20s %-5s %-10s machines<=%s storage<=%sGB%s"
            % (
                r["name"],
                r["region"],
                r["state"],
                r.get("max_machines", "?"),
                r.get("max_storage_gb", "?"),
                " unlisted" if r.get("unlisted") else "",
            )
        )
    return 0


def cmd_suspend(ctx: Context, name: str, *, resume: bool = False, out: Out = print) -> int:
    try:
        company = suspend(ctx, name, resume=resume)
    except REFUSALS as exc:
        out("enterprise suspend: %s" % exc)
        return 1
    out("company %s %s" % (company.id, "resumed" if resume else "suspended"))
    return 0


def cmd_update(ctx: Context, name: str, *, out: Out = print, **changes: Any) -> int:
    try:
        result = update(ctx, name, **changes)
    except REFUSALS as exc:
        out("enterprise update: %s" % exc)
        return 1
    out("updated: %s" % ", ".join(sorted(result.changes)))
    if result.redeploy_needed:
        out(
            "the allowlist reaches the Worker on its next deploy: run `enterprise reapply <key>` for this company (the change is config drift, so configs, secrets and deploy run)"
        )
    return 0


def cmd_export(
    ctx: Context, name: str, *, accept_missing_buckets: Sequence[str] = (), out: Out = print
) -> int:
    try:
        path = export(ctx, name, accept_missing_buckets=accept_missing_buckets)
    except REFUSALS as exc:
        out("enterprise export: %s" % exc)
        return 1
    out("exported to %s (holds secrets.json at mode 0600; keep it off shared disks)" % path)
    return 0


def cmd_remove(
    ctx: Context,
    name: str,
    *,
    delete_data: bool = False,
    confirm: str | None = None,
    out: Out = print,
) -> int:
    try:
        result = remove(ctx, name, delete_data=delete_data, confirm=confirm)
    except REFUSALS as exc:
        out("enterprise remove: %s" % exc)
        return 1
    out(
        "company %s removed; %s"
        % (
            result.company_id,
            "data deleted" if result.data_deleted else "data kept (D1, buckets, secrets)",
        )
    )
    if result.untold:
        out("enterprise remove: the company is removed, but %s" % result.untold)
        return 1
    return 0


def report(ctx: Context, company_ids: Sequence[str] = ()) -> tuple[list[str], list[str]]:
    """Tell ops-health the state of the named companies, by id, or of every company of the registry; (told, failures). One failure does not stop the others."""
    if ctx.bench:
        raise LifecycleError("a bench company is not watched, so ops-health is told nothing of it")
    rows = {
        str(row["id"]): (registry.control_database(region), str(row["state"]))
        for region, found in ctx.registry.read_all(company_report.ALL_SQL).items()
        for row in found
    }
    unknown = [cid for cid in company_ids if cid not in rows]
    if unknown:
        raise LifecycleError("no company %s in the registry" % ", ".join(unknown))
    told: list[str] = []
    failed: list[str] = []
    teller = ctx.teller or company_report.Teller(ctx.env)
    for cid, (database, state) in rows.items():
        if cid not in company_ids if company_ids else state == "onboarding":
            continue
        try:
            now = company_report.tell(
                ctx.query, database, cid, teller=teller, now=ctx.now(), actor=ctx.actor
            )
            told.append("company %s: told %s" % (cid, now))
        except company_report.ReportError as exc:
            failed.append(str(exc))
    return told, failed


def cmd_report(ctx: Context, company_ids: Sequence[str] = (), *, out: Out = print) -> int:
    try:
        told, failed = report(ctx, company_ids)
    except REFUSALS as exc:
        out("enterprise report: %s" % exc)
        return 1
    for line in (*told, *failed):
        out(line)
    out("%d told, %d not told" % (len(told), len(failed)))
    return 1 if failed else 0

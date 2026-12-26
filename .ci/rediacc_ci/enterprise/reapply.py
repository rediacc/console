"""`enterprise reapply <key>`: run an existing company's converge steps again from what its control database stores, with no name, owner or limit retyped (worklist #70f9e920).

THE KEY. A company is named by its opaque id (`c<hex>`) or by its masked key, `cf_inventory.company_id_key` (the first 8 hex digits of the sha256 of the id), the key a tracked file carries. Every region's control database is read through the registry; a key that matches no live company, or more than one, is refused, and a removed company is refused by name of its key.

WHAT IS READ. The company's `companies` row (name, region, state, unlisted, and its `contact_email` and `alerts_email` recipients), its `scope.allow_ips` (the allowlist `enterprise update --allow-ip` keeps) and its `onboarding` ledger (the `d1` id and the `configs` digest). The owner address and the storage figures feed only the `bootstrap`, `invite`, `lookup` and `audit` steps of an add, none of which a reapply runs, so they are never asked for. A control database not yet through `control_db.ensure` since the recipient columns arrived has no such columns; its row reapplies with both empty, which the secrets step mails as ROOT_EMAIL.

WHAT RUNS. `secrets` always: the push carries the derived OPS_HEALTH_INGEST_TOKEN, and a rotated shared ingest token changes no config text, so it is never config drift. `wrangler secret bulk` puts the new values live on the Worker itself, so a secrets-only reapply needs no redeploy, except behind a rolled-back deploy (below). `configs` and `deploy` run as well (in CONVERGE_STEPS order: configs, secrets, deploy) when the configs digest differs from the one the ledger recorded (a template or config rule changed since), or when `deploy=True` (`--deploy`) asks for them. Each step that runs is recorded `done` in the ledger, so a later `enterprise add` resume sees the new digest, and one `reapply` audit row names the steps.

STATES. Only an `active` or `suspended` company is reapplied; one still `onboarding` is resumed with `enterprise add`, with one exception below.

A ROLLED-BACK DEPLOY (proxy-acme, 2026-12-10). Cloudflare refuses a secret change while the newest uploaded version of a Worker is not the deployed one. When `secrets` is refused for that (`secrets.VersionNotDeployedError`), the same run deploys (writing the configs first if it had not) and then runs `secrets` again: the deploy keeps the secrets the company already has, and one that fails rolls back and leaves the running version serving. The empty-allowlist refusal below covers this redeploy too.

A FAILED DEPLOY IS RETRIED (worklist #55dfdeff). When the ledger records `deploy` as `failed` (an add's deploy, or an earlier reapply's, refused by the migration guard or broken mid-way), a reapply runs the converge steps again (configs, secrets, deploy), so the company is redeployed from its stored row without being added again. Every step before `deploy` must be `done`, or be a converge step that failed, which this run repeats; one that never ran is refused by name. An `onboarding` company is admitted only on this path, and after the redeploy its remaining steps are still resumed with `enterprise add`.

NAMES STAY LOCAL. Every line this module prints and every error it returns names the key only: the company label and its opaque id are masked to the key.

`dry_run` resolves the key, reads the rows, computes the drift and prints the steps it would run; it runs no step and writes nothing.
"""

from __future__ import annotations

import json
from typing import TYPE_CHECKING, Any

from rediacc_ci.deploy import console_executor
from rediacc_ci.enterprise import onboarding, registry, secrets
from rediacc_ci.housekeeping import cf_inventory

if TYPE_CHECKING:
    from collections.abc import Callable, Mapping

ACTOR = "enterprise reapply"
SECRETS_ONLY: tuple[str, ...] = ("secrets",)
REAPPLY_STATES = ("active", "suspended")
ONBOARDING = "onboarding"
BEFORE_DEPLOY = onboarding.STEPS[: onboarding.STEPS.index("deploy")]
DONE_BEFORE = ("d1", "configs", "deploy")


class ReapplyError(onboarding.OnboardingError):
    """A refusal; the message names the key only."""


def key_of(company_id: str) -> str:
    return cf_inventory.company_id_key(company_id)


def resolve(reg: registry.Registry, key: str) -> dict:
    """The one company row `key` names (its id, or the 8-hex key of its id). Raises ReapplyError on none, several, or a removed company."""
    wanted = key.strip().lower()
    if not wanted:
        raise ReapplyError("no company key given")
    rows = [r for r in reg.companies() if wanted in (str(r["id"]), key_of(str(r["id"])))]
    live = [r for r in rows if r.get("state") != "removed"]
    if len(live) > 1:
        raise ReapplyError(
            "key %s is ambiguous: it matches %d companies; name the company by its full id"
            % (wanted, len(live))
        )
    if not live:
        if rows:
            raise ReapplyError(
                "company %s is removed; there is nothing to reapply" % key_of(str(rows[0]["id"]))
            )
        raise ReapplyError("no company matches key %s" % wanted)
    return live[0]


def stored_allow_ips(
    query: registry.Query, database: str, company_id: str, key: str
) -> tuple[str, ...]:
    rows = query(database, "SELECT allow_ips FROM scope WHERE company_id = ?", [company_id])
    if len(rows) != 1:
        raise ReapplyError("company %s has %d scope rows, not 1" % (key, len(rows)))
    raw = rows[0].get("allow_ips")
    if not raw:
        return ()
    try:
        ips = json.loads(raw) if isinstance(raw, str) else raw
    except ValueError:
        ips = None
    if not isinstance(ips, list):
        raise ReapplyError("company %s: its scope.allow_ips is not a JSON list" % key)
    return tuple(str(i) for i in ips)


def stored_recipients(query: registry.Query, database: str, company_id: str) -> tuple[str, str]:
    """`(contact_email, alerts_email)` from the company's row; "" for a column the row does not carry (a database that predates them), so the secrets step falls back to ROOT_EMAIL."""
    rows = query(database, "SELECT * FROM companies WHERE id = ?", [company_id])
    row = rows[0] if rows else {}
    return str(row.get("contact_email") or ""), str(row.get("alerts_email") or "")


def run(
    key: str,
    *,
    query: registry.Query,
    actions: Mapping[str, onboarding.Action],
    bench: bool = False,
    deploy: bool = False,
    dry_run: bool = False,
    empty_allowlist: bool = False,
    no_release: str = "",
    now: Callable[[], str] = onboarding.utc_now,
    out: Callable[[str], None] = print,
) -> onboarding.Outcome:
    """Resolve `key`, read the stored row, and run `secrets` (with `configs` and `deploy` when drifted or asked); the Outcome names the key, never the id. `no_release` says why this checkout may not deploy a production company (`onboarding.release_refusal`): a run that would deploy then stops before its first step.

    A run that would redeploy the configs (drifted, or `deploy`) of a company whose stored allowlist is empty is refused with rc 1 before any step unless `empty_allowlist` confirms it, and that refusal comes BEFORE the `dry_run` branch, so a dry run of such a run is refused too rather than printing a plan it could not run."""
    try:
        row = resolve(registry.Registry(query, bench=bench), key)
    except (ReapplyError, registry.RegistryUnreachableError) as exc:
        return onboarding.Outcome(1, "", (), "refused: %s" % exc)
    cid, name = str(row["id"]), str(row["name"])
    label = key_of(cid)

    def masked(text: str) -> str:
        return console_executor.mask_label(
            console_executor.mask_label(text, name, label), cid, label
        )

    def refuse(text: str) -> onboarding.Outcome:
        return onboarding.Outcome(1, label, (), masked("refused: %s" % text))

    state = str(row.get("state") or "")

    def wrong_state() -> onboarding.Outcome:
        return refuse(
            "company %s is %s, not %s; resume an unfinished add with `enterprise add`"
            % (label, state, " or ".join(REAPPLY_STATES))
        )

    if state not in REAPPLY_STATES and state != ONBOARDING:
        return wrong_state()
    region = str(row.get("region") or "")
    database = registry.control_database(region, bench)
    ledger = onboarding.Ledger(query, database)
    try:
        allow_ips = stored_allow_ips(query, database, cid, label)
        contact_email, alerts_email = stored_recipients(query, database, cid)
        recorded = ledger.steps(cid)
    except ReapplyError as exc:
        return refuse(str(exc))
    except onboarding.STEP_ERRORS as exc:
        return refuse("company %s: its control rows cannot be read: %s" % (label, exc))
    details = {s: d for s, (status, d) in recorded.items() if status == "done"}
    # A step this run repeats may stand as failed: a reapply that stopped half way (2026-12-24, a mistyped --bao-path) left `secrets` failed, and no reapply could repeat it. One that never ran is still refused by name.
    again = {s for s in onboarding.CONVERGE_STEPS if recorded.get(s, ("", ""))[0] == "failed"}
    retry = "deploy" in again
    if state == ONBOARDING and not retry:
        return wrong_state()
    if retry:
        unfinished = [s for s in BEFORE_DEPLOY if s not in details and s not in again]
        if unfinished or not details.get("d1"):
            return refuse(
                "company %s: its deploy failed, but %s never finished before it; resume it with `enterprise add`"
                % (label, ", ".join(unfinished or ["d1"]))
            )
    missing = [s for s in DONE_BEFORE if s not in details and s not in again]
    if missing or not details.get("d1"):
        return refuse(
            "company %s has not finished %s; resume it with `enterprise add`"
            % (label, ", ".join(missing or ["d1"]))
        )
    req = onboarding.Request(
        name=name,
        region=region,
        owner="",
        storage_gb=0,
        allow_ips=allow_ips,
        unlisted=bool(row.get("unlisted")),
        bench=bench,
        contact_email=contact_email,
        alerts_email=alerts_email,
    )
    plan = onboarding.plan_for(req, cid)
    digest = actions.get(onboarding.CONFIGS_DIGEST)
    drifted = False
    if digest is not None:
        try:
            want = digest(onboarding.Context(plan=plan, query=query, details=details, now=now()))
        except onboarding.STEP_ERRORS as exc:
            return onboarding.Outcome(
                1,
                label,
                (),
                masked("company %s: the configs drift check failed: %s" % (label, exc)),
            )
        drifted = want != details.get("configs", "")
    unwritten = "configs" in again
    steps = onboarding.CONVERGE_STEPS if drifted or deploy or retry or unwritten else SECRETS_ONLY
    if retry:
        why = "the last deploy failed"
    elif unwritten:
        why = "the last configs step failed"
    elif drifted:
        why = "configs drifted"
    else:
        why = "--deploy asked" if deploy else "configs unchanged"
    if "deploy" in steps and no_release:
        return refuse("company %s: this run would deploy (%s): %s" % (label, why, no_release))
    # A company added before `enterprise add` stored its --allow-ip list (a886702713) reads back an empty allowlist, and a configs redeploy from that row would drop the Worker's IP restriction.
    # An empty list plus a configs run is refused unless the operator confirms the company really has no allowlist (review finding ac2f54ca.1).
    if "configs" in steps and not allow_ips and not empty_allowlist:
        return refuse(
            "company %s: its stored allowlist is empty and this run would redeploy its configs (%s); if the company had an "
            "--allow-ip list, restore it first with `enterprise update <company> --allow-ip ...`, or pass --empty-allowlist "
            "to confirm it has none" % (label, why)
        )
    if dry_run:
        out(
            "company %s: would run %s (%s); dry run, nothing written"
            % (label, ", ".join(steps), why)
        )
        return onboarding.Outcome(0, label, ())
    out("company %s: running %s (%s)" % (label, ", ".join(steps), why))
    changed: list[str] = []
    queue = list(steps)
    deployed_first = False
    while queue:
        step = queue.pop(0)
        stamp = now()
        ctx = onboarding.Context(plan=plan, query=query, details=details, now=stamp)
        try:
            detail = actions[step](ctx) or ""
            ledger.mark(cid, step, "done", detail, stamp)
        except onboarding.STEP_ERRORS as exc:
            error = masked("company %s: step %s failed: %s" % (label, step, exc))
            try:
                ledger.mark(cid, step, "failed", error[: onboarding.MAX_DETAIL], stamp)
            except onboarding.STEP_ERRORS as mark_exc:
                error += "; recording the failure also failed (%s)" % type(mark_exc).__name__
                return onboarding.Outcome(1, label, tuple(changed), error)
            blocked = step == "secrets" and isinstance(exc, secrets.VersionNotDeployedError)
            if not blocked or deployed_first or "deploy" in changed:
                return onboarding.Outcome(1, label, tuple(changed), error)
            if "configs" not in changed and not allow_ips and not empty_allowlist:
                return onboarding.Outcome(
                    1,
                    label,
                    tuple(changed),
                    masked(
                        "%s; company %s: its stored allowlist is empty and the deploy would redeploy its configs; if the company had an --allow-ip list, restore it first with `enterprise update <company> --allow-ip ...`, or pass --empty-allowlist to confirm it has none"
                        % (error, label)
                    ),
                )
            if no_release:
                return onboarding.Outcome(
                    1,
                    label,
                    tuple(changed),
                    masked(
                        "%s; company %s: a deploy is needed first: %s" % (error, label, no_release)
                    ),
                )
            deployed_first = True
            queue = [] if "configs" in changed else ["configs"]
            queue += ["deploy", "secrets"]
            out(
                "company %s: the newest version is not the deployed one, deploying first, then pushing the secrets"
                % label
            )
            continue
        details[step] = detail
        changed.append(step)
        out("company %s: %s done" % (label, step))
    audit: dict[str, Any] = {"steps": changed, "drifted": drifted, "deploy_asked": deploy}
    if retry:
        audit["deploy_retried"] = True
    if deployed_first:
        audit["deployed_before_secrets"] = True
    try:
        query(
            database,
            "INSERT INTO audit (at, company_id, actor, action, detail) VALUES (?, ?, ?, 'reapply', ?)",
            [now(), cid, ACTOR, json.dumps(audit, sort_keys=True)],
        )
    except onboarding.STEP_ERRORS as exc:
        error = masked("company %s: reapplied, but the audit row failed: %s" % (label, exc))
        return onboarding.Outcome(1, label, tuple(changed), error)
    out("company %s: reapplied, %d step(s) run" % (label, len(changed)))
    if state == ONBOARDING:
        out(
            "company %s: still onboarding; resume its remaining steps with `enterprise add`" % label
        )
    return onboarding.Outcome(0, label, tuple(changed))

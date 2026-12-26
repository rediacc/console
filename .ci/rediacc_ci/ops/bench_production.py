"""The bench production guard: bench subscriptions that carry production data, declared in `.ci/config/bench-production.json` (agent/plans/PLAN-hostinger-to-bench.md Design 3).

Bench signs with the production key, and once a production machine backs up through bench (hostinger), a bench wipe or a drill cleanup could remove the only off-site copy, and a stopped bench signer stops its licence renewals. Four refusals read this one declaration:

  1. `reset_refusal` -- reset_bench refuses every mode (exit 2) while the file declares anything for the region being wiped, before any credential is read. It refuses as well while the file declares NOTHING: an empty list is a guard nobody armed, not proof that bench holds no production data. On 2026-11-27 an empty list let `reset_bench --yes` wipe the bench D1 that held hostinger's backup manifests (PLAN-hostinger-to-bench L5), so the empty state fails closed like an unreadable one.
  2. `d1_refusal` -- reset_bench also refuses when the live bench D1 holds ANY `backup_manifests` row, declared subscription or not: a manifest is a machine's off-site copy, the production signal a declaration can miss. The read runs after the token is minted and before the confirmation, in every mode, and a failed read refuses too.
  3. `refuse_ids` -- the drills' cleanup refuses to delete rows of a declared subscription and deletes nothing.
  4. `signer_stop_refusal` -- the enterprise proofs' signer stop and region cut (`rediacc_ci.deploy.deploy_signer.stop_signer`, reached by `enterprise proof signer --bench` and `region-loss --bench`) refuse a bench signer while the file declares anything for its region (`signer-bench-<region>`) until the standing ruling below admits it clear of the backup window, and while it declares nothing at all (the unarmed guard fails closed, as for reset_bench), before any secret is deleted.

THE STANDING RULING (operator ruling ASKED:2026-12-16T08:40Z, `STANDING_STOP_RULING`, given knowing that bench signs with the production licence key and that hostinger renews its licences through signer-bench-eu and keeps its off-site backups in eu bench). A declared-subscription refusal of a BENCH signer (`signer-bench-<region>`) stop or region cut (`cut_region`) needs no operator answer of the day: `standing_stop_refusal` admits it, with no transcript proof and no age limit, once `backup_window_refusal` finds every declared machine of the signer's region clear (each read through `read_backup_timers`, with no backup running and no backup timer inside the `STOP_BUDGET_S` stop window, `drills.backup_window`'s own lead and tail around it; a read that fails refuses). Rolling per-repo backups (hostinger's 5 min mail) may fail during the stop and are ignored (`backup_window.is_rolling`, operator ruling ASKED:2026-12-13T08:25Z); the nightly, the openbao backup and the verify jobs still block. It never lifts an empty or unreadable declaration, and never reaches any signer outside `signer-bench-*`.

THE FRESH ANSWER (operator ruling ASKED:2026-12-13T08:02Z) is kept for every other name: an operator answer `ASKED:<YYYY-MM-DDTHH:MM>Z` (the flag `--protected-stop-asked`, or `STOP_ASKED_ENV` from the proof cycle) proven against this session's transcript and no older than `STOP_ASKED_MAX_AGE_S` (`asked_age_refusal`). Every name outside `signer-bench-*` is a production signer, which `rediacc_ci.deploy.deploy_signer.stop_refusal` refuses whatever the answer says, so the answer admits no stop today; bench signers no longer need it.

STANDING RULINGS (operator ruling ASKED:2026-12-16T08:40Z: bench signer stops need no per-day approval, the backup-window check kept). The declaration's `standing_stop_rulings` list records an operator answer that holds until a reviewed commit removes it: each entry names its `asked` minute, a `signers` pattern (fnmatch, confined to `signer-bench-*`) and a `reason` quoting the ruling. `deploy_signer.stop_refusal` decides a bench signer through `standing_stop_refusal` before `override_refusal` is reached, so for a lab stop the list does not decide; it applies to a caller of `override_refusal` itself. An override naming a recorded ruling for the signer being stopped is admitted by `override_refusal` without the transcript proof and without the age check: the recorded entry is the proof, since a later session's transcript never holds the earlier answer. The future-minute check, `backup_window_refusal`, and every refusal outside the override (an empty or unreadable declaration, a production signer) still apply. An answer no ruling records keeps the transcript proof and the 24 h age check.

Each entry names the `region` of the bench that holds it (`eu`, `us`, `asia`), and a refusal covers only that region: a us wipe is not stopped by an eu subscription. A refusal asked without a region (a drill's `refuse_ids`) covers every entry. There is no override flag. A file that cannot be read or parsed, or an entry without a UUID `subscription_id`, is a refusal too: the guard fails closed. `target_refusal` is reset_bench's third check, also before any credential: the database and buckets the region's bench config names must be bench-named and bound by no production region config (`workers/account/wrangler.<region>.toml`).
"""

from __future__ import annotations

import datetime
import fnmatch
import json
import re
import subprocess
import time
import tomllib
from dataclasses import dataclass
from typing import TYPE_CHECKING

from rediacc_ci import paths
from rediacc_ci.drills import backup_window, lib

if TYPE_CHECKING:
    import pathlib
    from collections.abc import Callable, Iterable, Sequence

CONFIG_REL = ".ci/config/bench-production.json"
# `\Z`, not `$`: `$` also matches before a trailing newline, and a declared id carrying one would never equal the newline-free D1 id.
UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\Z")
REGION = re.compile(r"^[a-z][a-z0-9-]*\Z")
SIGNER_PREFIX = "signer-bench-"
# The exit code of a production refusal, distinct from a failed run (1).
REFUSAL_EXIT = 2
# Every subscription's manifests, not only the declared ones: any row is a production signal.
MANIFEST_QUERY = (
    "SELECT subscription_id, COUNT(*) AS manifests FROM backup_manifests GROUP BY subscription_id"
)
# The word every name a wipe touches carries, and the production account configs whose bindings it must not share.
BENCH_MARK = "bench"
PRODUCTION_CONFIG = "workers/account/wrangler.%s.toml"

# The standing operator ruling that admits a declared bench signer's stop or cut with no answer of the day (see the module docstring): `signer-bench-*` only, clear of the backup window, never over an empty or unreadable declaration.
STANDING_STOP_RULING = "ASKED:2026-12-16T08:40Z"
# The fresh-answer override of a declared signer-stop refusal for any other name (see the module docstring). The environment name is the one `rediacc_ci.enterprise.proof` reads and `proof_cycle --protected-stop-asked` sets.
STOP_ASKED_ENV = "ENTERPRISE_PROOF_PROTECTED_STOP_ASKED"
STOP_ASKED_RE = re.compile(r"ASKED:(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})Z\Z")
# An answer older than this admits nothing: a ruling is for the drills of the day it was given.
STOP_ASKED_MAX_AGE_S = 24 * 60 * 60
# The clock skew an answer minute may sit ahead of this host's clock.
STOP_ASKED_SKEW_S = 5 * 60
# The longest a stop admitted under the override may last: the proofs' stop, settle and two settled restarts fit inside it (pinned against `enterprise.proof.SETTLE_S` by the tests). The backup window is judged over this whole span.
STOP_BUDGET_S = 10 * 60
# The bench config that reaches a declared machine (`eu-bench` holds hostinger).
BENCH_CONFIG = "%s-bench"
TIMER_READ_TIMEOUT_S = 180


STANDING_KEY = "standing_stop_rulings"


class ProductionRefusalError(Exception):
    """A destructive bench step would touch a declared production subscription, or the declaration cannot be read."""


@dataclass(frozen=True)
class Protected:
    subscription_id: str
    machine: str
    reason: str
    # The bench that holds the subscription; "" (never produced by `load`, which requires one) stands for every region.
    region: str = ""


@dataclass(frozen=True)
class StandingRuling:
    """An operator answer recorded as standing: `asked` admits a stop of any signer matching `signers` with no age limit."""

    asked: str
    signers: str
    reason: str


def config_path(root: pathlib.Path | None = None) -> pathlib.Path:
    return (root or paths.repo_root()) / CONFIG_REL


def load(path: pathlib.Path | None = None) -> list[Protected]:
    """The declared entries. ProductionRefusalError when the file is unreadable, malformed, or an entry lacks a UUID subscription id."""
    target = path or config_path()
    try:
        data = json.loads(target.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise ProductionRefusalError(
            "cannot read %s (%s); the bench production guard fails closed" % (CONFIG_REL, exc)
        ) from None
    entries = data.get("protected") if isinstance(data, dict) else None
    if not isinstance(entries, list):
        raise ProductionRefusalError(
            "%s has no `protected` list; the guard fails closed" % CONFIG_REL
        )
    out: list[Protected] = []
    for index, entry in enumerate(entries):
        sub = entry.get("subscription_id") if isinstance(entry, dict) else None
        if not isinstance(sub, str) or not UUID.match(sub):
            raise ProductionRefusalError(
                "%s entry %d has no UUID subscription_id; the guard fails closed"
                % (CONFIG_REL, index)
            )
        region = entry.get("region")
        if not isinstance(region, str) or not REGION.match(region):
            raise ProductionRefusalError(
                "%s entry %d has no `region` (a lowercase region id such as eu, us or asia); the guard fails closed"
                % (CONFIG_REL, index)
            )
        out.append(
            Protected(
                subscription_id=sub,
                machine=str(entry.get("machine") or ""),
                reason=str(entry.get("reason") or ""),
                region=region,
            )
        )
    return out


def _asked_minute(asked: str) -> datetime.datetime | None:
    """The UTC minute of an operator answer `ASKED:<YYYY-MM-DDTHH:MM>Z`, or None when it is malformed or names no real minute."""
    m = STOP_ASKED_RE.fullmatch(asked or "")
    if not m:
        return None
    try:
        return datetime.datetime.strptime(m.group(1), "%Y-%m-%dT%H:%M").replace(tzinfo=datetime.UTC)
    except ValueError:
        return None


def load_standing(path: pathlib.Path | None = None) -> list[StandingRuling]:
    """The declaration's standing signer-stop rulings (`STANDING_KEY`); none when the key is absent. ProductionRefusalError when the file is unreadable, the key is not a list, or an entry lacks a real ASKED minute, a `signers` pattern under `signer-bench-` or a reason."""
    target = path or config_path()
    try:
        data = json.loads(target.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise ProductionRefusalError(
            "cannot read %s (%s); the bench production guard fails closed" % (CONFIG_REL, exc)
        ) from None
    entries = data.get(STANDING_KEY, []) if isinstance(data, dict) else None
    if not isinstance(entries, list):
        raise ProductionRefusalError(
            "%s `%s` is not a list; the guard fails closed" % (CONFIG_REL, STANDING_KEY)
        )
    out: list[StandingRuling] = []
    for index, entry in enumerate(entries):
        item = entry if isinstance(entry, dict) else {}
        asked, signers, reason = (item.get(k) for k in ("asked", "signers", "reason"))
        if not (
            isinstance(asked, str)
            and _asked_minute(asked) is not None
            and isinstance(signers, str)
            and signers.startswith(SIGNER_PREFIX)
            and len(signers) > len(SIGNER_PREFIX)
            and isinstance(reason, str)
            and reason.strip()
        ):
            raise ProductionRefusalError(
                "%s `%s` entry %d needs `asked` (ASKED:<YYYY-MM-DDTHH:MM>Z), `signers` (a %s* pattern) and a `reason`; the guard fails closed"
                % (CONFIG_REL, STANDING_KEY, index, SIGNER_PREFIX)
            )
        out.append(StandingRuling(asked=asked, signers=signers, reason=reason))
    return out


def standing_ruling(
    signer: str, asked: str, rulings: Sequence[StandingRuling]
) -> StandingRuling | None:
    """The recorded standing ruling that `asked` names for `signer`, or None. Only a bench signer is ever covered, whatever a pattern says."""
    if not signer.startswith(SIGNER_PREFIX):
        return None
    for ruling in rulings:
        if ruling.asked == asked and fnmatch.fnmatchcase(signer, ruling.signers):
            return ruling
    return None


def _describe(entries: Iterable[Protected]) -> str:
    return "; ".join(
        "subscription %s (region %s, machine %s: %s)"
        % (e.subscription_id, e.region or "all", e.machine or "-", e.reason or "-")
        for e in entries
    )


def for_region(entries: Sequence[Protected], region: str | None) -> list[Protected]:
    """The entries held by REGION's bench; every entry when REGION is None."""
    return [e for e in entries if region is None or e.region in ("", region)]


def reset_refusal(entries: Sequence[Protected], region: str | None = None) -> str | None:
    """Why reset_bench must not run on REGION's bench: the declaration is empty (an unarmed guard), or it declares a subscription in REGION. None only when the file declares something and none of it is in REGION."""
    if not entries:
        return (
            "%s declares no protected subscription, so the bench production guard is unarmed and fails closed: "
            "reset_bench refuses every mode. Declare each bench subscription that carries production data "
            "(agent/plans/PLAN-hostinger-to-bench.md L5) in a reviewed commit first" % CONFIG_REL
        )
    entries = for_region(entries, region)
    if not entries:
        return None
    return (
        "bench carries production data (%s): %s; reset_bench refuses every mode, and removing the entry is a reviewed commit"
        % (
            CONFIG_REL,
            _describe(entries),
        )
    )


def signer_stop_refusal(signer: str, entries: Sequence[Protected]) -> str | None:
    """Why the bench signer `signer` must not be stopped or cut, or None when the file declares something and none of it is in the signer's region. An EMPTY declaration refuses (an unarmed guard fails closed, as for reset_bench). A `signer-bench-<region>` name scopes the refusal to that region; any other name is held against every entry."""
    if not entries:
        return (
            "%s declares no protected subscription, so the bench production guard is unarmed and fails closed: "
            "%s is not stopped or cut. Declare each bench subscription that carries production data "
            "(agent/plans/PLAN-hostinger-to-bench.md L5) in a reviewed commit first"
            % (CONFIG_REL, signer)
        )
    region = signer.removeprefix(SIGNER_PREFIX) if signer.startswith(SIGNER_PREFIX) else None
    entries = for_region(entries, region)
    if not entries:
        return None
    return (
        "bench carries production data (%s): %s; %s is not stopped or cut, because a declared subscription's licences renew through the bench signers, and removing the entry is a reviewed commit"
        % (CONFIG_REL, _describe(entries), signer)
    )


def d1_refusal(rows: Callable[[str], list[dict]], entries: Sequence[Protected]) -> str | None:
    """Why the live D1 forbids a wipe: it holds any `backup_manifests` row (a declared subscription's is named as declared). The query always runs; None only when no row carries a manifest. A count that is not a number raises ProductionRefusalError."""
    declared = {e.subscription_id for e in entries}
    held = []
    for row in rows(MANIFEST_QUERY):
        try:
            count = int(row.get("manifests") or 0)
        except (TypeError, ValueError):
            raise ProductionRefusalError(
                "the manifest count %r is not a number" % (row.get("manifests"),)
            ) from None
        if count > 0:
            sub = row.get("subscription_id")
            held.append(
                "%s (%d manifests%s)" % (sub, count, ", declared" if sub in declared else "")
            )
    if not held:
        return None
    return (
        "the bench D1 holds backup manifests, a production signal (a machine's off-site copy): %s; "
        "reset_bench refuses every mode while any remain" % ", ".join(held)
    )


def _bindings(path: pathlib.Path) -> set[str]:
    """The DB database names and ids and every R2 bucket name a wrangler config binds."""
    with open(path, "rb") as fh:
        doc = tomllib.load(fh)
    out: set[str] = set()
    for db in doc.get("d1_databases") or []:
        out |= {str(db.get("database_name") or ""), str(db.get("database_id") or "")}
    for bucket in doc.get("r2_buckets") or []:
        out.add(str(bucket.get("bucket_name") or ""))
    return out - {""}


def target_refusal(
    names: Sequence[tuple[str, str]], regions: Iterable[str], root: pathlib.Path | None = None
) -> str | None:
    """Why the wipe target is not a bench, or None. NAMES is `(what, value)` for the database name and id and each bucket the wipe empties; an empty value is skipped, and the id is only collision-checked. A name without `bench`, or a value a production region config (PRODUCTION_CONFIG per id in REGIONS) also binds, refuses; so does a production config that exists and cannot be parsed."""
    base = root or paths.repo_root()
    problems = [
        "%s %r is not bench-named" % (what, value)
        for what, value in names
        if value and what != "database_id" and BENCH_MARK not in value
    ]
    for region in regions:
        path = base / (PRODUCTION_CONFIG % region)
        if not path.is_file():
            continue
        try:
            taken = _bindings(path)
        except (OSError, ValueError) as exc:
            return "cannot read %s (%s); the wipe target check fails closed" % (path.name, exc)
        problems += [
            "%s %r is also bound by %s" % (what, value, path.name)
            for what, value in names
            if value and value in taken
        ]
    if not problems:
        return None
    return "the wipe target is not a bench: %s; reset_bench refuses" % "; ".join(problems)


def refuse_ids(
    sub_ids: Iterable[str],
    entries: Sequence[Protected] | None = None,
    region: str | None = None,
) -> None:
    """ProductionRefusalError when any of `sub_ids` is declared (in REGION, or in any region when None); called before a drill deletes anything."""
    declared = for_region(load() if entries is None else entries, region)
    by_id = {e.subscription_id: e for e in declared}
    hit = [by_id[s] for s in sub_ids if s in by_id]
    if hit:
        raise ProductionRefusalError(
            "refusing to delete rows of a declared production subscription (%s): %s"
            % (CONFIG_REL, _describe(hit))
        )


def clock() -> float:
    """The host clock an operator answer's age is judged by; a seam for the tests."""
    return time.time()


def asked_age_refusal(
    asked: str,
    now: float,
    *,
    signer: str | None = None,
    standing: Sequence[StandingRuling] = (),
) -> str | None:
    """Why the operator answer `asked` is too old or malformed to admit a stop at epoch `now`, or None: its minute must parse, be at most `STOP_ASKED_MAX_AGE_S` old and no more than `STOP_ASKED_SKEW_S` ahead. The age limit alone is skipped when `asked` names a ruling of `standing` that covers `signer` (`standing_ruling`); with no signer given it always applies."""
    at = _asked_minute(asked)
    if at is None:
        return "the override %r is not an operator answer ASKED:<YYYY-MM-DDTHH:MM>Z" % (asked,)
    age = now - at.timestamp()
    if age < -STOP_ASKED_SKEW_S:
        return "the override %s lies in the future of this host's clock" % asked
    held = signer is not None and standing_ruling(signer, asked, standing) is not None
    if age > STOP_ASKED_MAX_AGE_S and not held:
        return (
            "the override %s is %d h old; an answer admits a stop for %d h only, so ask again"
            % (
                asked,
                age // 3600,
                STOP_ASKED_MAX_AGE_S // 3600,
            )
        )
    return None


def override_refusal(
    signer: str,
    asked: str,
    entries: Sequence[Protected],
    *,
    now: float,
    prove: Callable[[str, str], str],
    timers: Callable[[str, str], tuple[int, str]] | None = None,
    standing: Sequence[StandingRuling] | None = None,
) -> str | None:
    """Why the operator answer `asked` cannot lift the declared-subscription refusal of stopping `signer`, or None when it lifts it. `prove(signer, asked)` (`enterprise.proof.asked_refusal`: a bench signer, the minute shape, the minute in this session's transcript) is skipped when `asked` names a recorded standing ruling for `signer` (`standing`, default `load_standing()`), and so is the age limit; the future-minute check and `backup_window_refusal` always run."""
    rulings = load_standing() if standing is None else standing
    held = standing_ruling(signer, asked, rulings) is not None
    return (
        (None if held else (prove(signer, asked) or None))
        or asked_age_refusal(asked, now, signer=signer, standing=rulings)
        or backup_window_refusal(signer, entries, timers)
    )


def read_backup_timers(region: str, machine: str) -> tuple[int, str]:
    """(rc, stdout) of `drills.backup_window.timers_script` run on `machine` through `./rdc.sh --config <region>-bench term connect`; a timeout or a missing program is a non-zero rc. The timer schedule is the point of the read and no rdc command reports it, so it names itself to the CLI's dedicated-wrapper guard."""
    command = backup_window.timers_script()
    argv = [
        *lib.raw_read_argv(command),
        "./rdc.sh",
        "--config",
        BENCH_CONFIG % region,
        "term",
        "connect",
        machine,
        "-c",
        command,
    ]
    try:
        proc = subprocess.run(
            argv,
            cwd=str(paths.repo_root()),
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            timeout=TIMER_READ_TIMEOUT_S,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        return 127, str(exc)
    return proc.returncode, proc.stdout or ""


def backup_window_refusal(
    signer: str,
    entries: Sequence[Protected],
    read: Callable[[str, str], tuple[int, str]] | None = None,
) -> str | None:
    """Why the backup schedule of the machines declared in `signer`'s region forbids a `STOP_BUDGET_S` stop now, or None when each is clear: no backup running, and no backup timer within `backup_window`'s lead before or tail after any moment of the stop; rolling per-repo timers are ignored (`ignore_rolling`). A machine that cannot be read, a read with no timer listed, and an entry naming no machine all refuse (an unchecked window is not a clear one)."""
    region = signer.removeprefix(SIGNER_PREFIX)
    held = for_region(entries, region) if signer.startswith(SIGNER_PREFIX) else []
    if not held:
        return (
            "the override admits only a bench signer whose region holds a declared subscription, not %s"
            % signer
        )
    machines = sorted({e.machine for e in held})
    if "" in machines:
        return (
            "a declared subscription of %s names no machine, so its backup schedule cannot be read"
            % region
        )
    reader = read or read_backup_timers
    problems = []
    for machine in machines:
        rc, out = reader(region, machine)
        if rc != 0:
            problems.append(
                "%s: the timer read failed (rc=%d), so the window is unchecked" % (machine, rc)
            )
            continue
        clear, why = backup_window.window_verdict(
            out, run_s=STOP_BUDGET_S, require_timer=True, check_running=True, ignore_rolling=True
        )
        if not clear:
            problems.append("%s: %s" % (machine, why))
    if not problems:
        return None
    return "a %d min stop of %s is not clear of the scheduled backups: %s" % (
        STOP_BUDGET_S // 60,
        signer,
        "; ".join(problems),
    )


def standing_stop_refusal(
    signer: str,
    entries: Sequence[Protected],
    read: Callable[[str, str], tuple[int, str]] | None = None,
) -> str | None:
    """Why `signer` must not be stopped or cut under the standing ruling `STANDING_STOP_RULING`, or None when it may. `signer_stop_refusal` first: no declared entry in the region admits at once (nothing is read), an empty declaration refuses (fail closed), and a name outside `signer-bench-*` keeps its refusal, since the ruling covers bench signers only. A declared bench signer is then admitted, with no answer and no age limit, only when `backup_window_refusal` finds its region's machines clear (read through `read`); its refusal is appended to the declared one, so the reason still names `CONFIG_REL`."""
    reason = signer_stop_refusal(signer, entries)
    if reason is None or not entries or not signer.startswith(SIGNER_PREFIX):
        return reason
    why = backup_window_refusal(signer, entries, read)
    if why is None:
        return None
    return "%s; %s" % (reason, why)

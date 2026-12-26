"""Local health checks of every machine the operator's rdc config names, the off-box alerter's state, and the cache the Stop hook reads (agent/plans/PLAN-health-checks-local.md, boxes L1, L2 and L4).

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.ops_health machines [--json]
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.ops_health refresh [--force] [--check <name>]... [--lock-held]
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.ops_health offbox [--json]
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.ops_health gate

MACHINES (D-verdict). The configs come from RDC_HEALTH_CONFIGS (a comma list in the operator's environment; unset means the rdc default config) and the machines from `rdc machine list -o json` in each config, so no machine or config name is written here. Per machine, every rdc call runs with REDIACC_NO_PROVISION=1 forced into the child environment (a health read must never install renet, restart daemons or write licences: the CLI skips its background licence refresh under it too, F5):
  1. `machine health <m> -o json`: exit 1 or higher is red, so warnings fail;
  2. `machine status <m> --containers --health-check`: non-zero is red;
  3. `machine status <m> --services --stability-check`: non-zero is red;
  4. `backup_coverage` present for every autostart repo, and each covered repo younger than `backup_max_age_days`. The repositories and the coverage are read from the health JSON when it carries them, else from one `machine status <m> -o json`.
A repo whose `health()` is absent (`level: none`) is reported as "no check", never as green and never as red. Exit 0 green, 1 red, 2 setup or unreadable (an empty machine list, an rdc call that timed out or printed no JSON). A red row wins over an unreadable one in the aggregate, so an unreachable machine cannot hide a red one.

REFRESH (D-local). Runs the checks that are past their TTL (`--force` runs all): `machines`, then telemetry_delivery under bws profile `telemetry-probe`, portal_captcha, cf_usage_report under profile `cf-usage-report`, and dmarc_reports (the unread DMARC reports on the mail repo, judged against .ci/config/dmarc-known-sources.json), and root_grants under profile `root-grants` (the dry-run of the declared root-user grants on every account D1, which applies nothing; an `AMBER` line stays in the detail and the check green), each unchanged as a subprocess keeping its 0/1/2 contract; then the off-box read. It writes `.ci/cache/ops-health/state.json`, appends one row per state transition to agent/ledgers/ops-health.jsonl (an unchanged state appends nothing), and POSTs each fresh local verdict but `local-dmarc` to the Worker's `/v1/ingest` (sources `local-<check>`, and `local-machine-<name>` only when RDC_HEALTH_CONFIGS names the configs, so a default config's dev machines never reach the production alerter). A failed POST is recorded in the cache and never fails the refresh. The Stop hook (.claude/hooks/stop/wl_opshealth.py) spawns it detached, after taking `.ci/cache/ops-health/refresh.lock` with O_EXCL, and passes `--lock-held`; a hand run takes the same lock itself.

OFFBOX AND GATE (D-record, D-gate). `GET <worker_url>/v1/status` with the bearer OPS_HEALTH_READ_TOKEN. Red when the verdict is red or `last_cron_at` is older than the stale limit; unreadable (exit 2) when the status cannot be read or its verdict is `unknown`. `offbox` also compares `targets_sha` with the sha256 of the `ops` repo's target file (the `targets` block of the config file, overridden by OPS_HEALTH_TARGETS_REF, _PATH and _CONFIG) (finding `ops.targets.drift`, red, naming the deploy command). `gate` is the CI gate's entry (.ci/scripts/quality/check_ops_health.py): the same judgement with no target comparison.

CONFIG. .ci/config/ops-health.json (D-config) holds the thresholds. `DEFAULTS` below carries the same values for a key the file does not have, so a tree without the file still runs; the file wins wherever it speaks. The Worker's origin is OPS_HEALTH_URL, else `worker_url` there, else the registered WK_OPS_HEALTH_ORIGIN, and is never typed in this source.
"""

from __future__ import annotations

import argparse
import contextlib
import dataclasses
import datetime
import fcntl
import hashlib
import json
import os
import pathlib
import re
import socket
import ssl
import subprocess
import sys
import time
import urllib.error
from collections.abc import Callable

from rediacc_ci import log, well_known
from rediacc_ci.core import bws_env, https, jsonl_append
from rediacc_ci.core.common import repo_root
from rediacc_ci.ops import bench_access, login_bench

CONFIG_REL = ".ci/config/ops-health.json"
CACHE_DIR_REL = ".ci/cache/ops-health"
STATE_NAME = "state.json"
LOCK_NAME = "refresh.lock"
# The Stop hook takes the lock and hands it to the refresher under an flock on this file (.claude/hooks/stop/wl_opshealth.py).
GUARD_NAME = "refresh.guard"
# The token of the lock the hook took for a `--lock-held` refresher; only that lock is stamped with the refresher's pid.
LOCK_HANDOFF_ENV = "OPS_HEALTH_LOCK_HANDOFF"
LEDGER_REL = "agent/ledgers/ops-health.jsonl"
LEDGER_LOCK_NAME = "ledger.lock"
# A lock is a dead refresher's (D-local) when it is older than LOCK_STALE_S or its recorded pid is dead, a zombie, or reused (start time mismatch).
LOCK_STALE_S = 20 * 60

NO_PROVISION_ENV = "REDIACC_NO_PROVISION"
CONFIGS_ENV = "RDC_HEALTH_CONFIGS"
RDC_ENV = "OPS_HEALTH_RDC"
URL_ENV = "OPS_HEALTH_URL"
READ_CREDENTIAL_ENV = "OPS_HEALTH_READ_TOKEN"
INGEST_CREDENTIAL_ENV = "OPS_HEALTH_INGEST_TOKEN"
TARGETS_REF_ENV = "OPS_HEALTH_TARGETS_REF"
TARGETS_PATH_ENV = "OPS_HEALTH_TARGETS_PATH"
TARGETS_CONFIG_ENV = "OPS_HEALTH_TARGETS_CONFIG"
CREDENTIAL_PROFILE = "ops-health"

DEFAULTS: dict = {
    "local_ttl_minutes": {
        "machines": 30,
        "telemetry": 360,
        "portal_captcha": 360,
        "cf_usage": 10080,
        "dmarc": 1440,
        "root_grants": 360,
        "ci_presence": 15,
        "offbox_read": 15,
    },
    "stale": {"last_cron_minutes": 30},
    "tls": {"warn_days": 21, "red_days": 7},
    "backup_max_age_days": 2,
    "auto_repair": {"classes": ["auto-safe"], "max_attempts_per_code_per_machine_per_day": 3},
}

# The order a refresh runs them in, and each one's command. `machines` runs in-process.
SUBPROCESS_CHECKS: dict[str, tuple[str | None, str]] = {
    "telemetry": ("telemetry-probe", "rediacc_ci.ops.telemetry_delivery"),
    "portal-captcha": (None, "rediacc_ci.ops.portal_captcha"),
    "cf-usage": ("cf-usage-report", "rediacc_ci.ops.cf_usage_report"),
    "dmarc": (None, "rediacc_ci.ops.dmarc_reports"),
    "root-grants": ("root-grants", "rediacc_ci.ops.root_grants"),
    # An open PR head with no Console CI run 30 minutes after its push (PLAN-preprod-simulation D-presence, M2): a check inside CI cannot see a missing CI run, so it runs here. Source `local-ci-presence`, in the emergency class of .ci/config/ops-health.json.
    "ci-presence": (None, "rediacc_ci.ops.ci_run_presence"),
}
# Sources the cache and ledger keep but the production alerter never receives: the DMARC verdict is local only, since the alerter mails on a red and the operator ruled out every notification for it (2026-11-16).
LOCAL_ONLY_SOURCES = frozenset({"local-dmarc"})
LOCAL_CHECKS = ("machines", *SUBPROCESS_CHECKS)
ALL_CHECKS = (*LOCAL_CHECKS, "offbox")

RDC_TIMEOUT_S = 300.0
REPAIR_TIMEOUT_S = 900.0
# An action `result` that starts with one of these did not run the fix, so it does not use up the day's attempts. `rdc machine repair -o json` reports `planned` (dry run), `skipped`, `refused`, `cancelled`, `gone` (the finding had cleared), `covered` (another fix covered it) and `operator` (never run); only `ok` and `failed` ran a fix (packages/cli/src/commands/machine/repair.ts RepairResult).
NOT_RUN_RESULTS = (
    "planned",
    "skipped",
    "refused",
    "cancelled",
    "gone",
    "covered",
    "operator",
)
SUBPROCESS_TIMEOUT_S = 900.0
HTTP_TIMEOUT_S = 20.0
DETAIL_MAX = 600

GREEN, RED, UNKNOWN = "green", "red", "unknown"
_RC_STATE = {0: GREEN, 1: RED}


def state_of(rc: int) -> str:
    return _RC_STATE.get(rc, UNKNOWN)


def worst_rc(rcs) -> int:
    """1 when any is red, else 2 when any is unreadable, else 0: a red is never hidden behind an unreadable neighbour."""
    rcs = list(rcs)
    if 1 in rcs:
        return 1
    if any(rc not in (0, 1) for rc in rcs):
        return 2
    return 0


def utcnow() -> datetime.datetime:
    return datetime.datetime.now(datetime.UTC)


def iso(when: datetime.datetime) -> str:
    return when.astimezone(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_iso(text: object) -> datetime.datetime | None:
    if not isinstance(text, str) or not text:
        return None
    try:
        when = datetime.datetime.fromisoformat(text)
    except ValueError:
        return None
    return when if when.tzinfo else when.replace(tzinfo=datetime.UTC)


def _trim(text: str, limit: int = DETAIL_MAX) -> str:
    text = (text or "").strip()
    if len(text) <= limit:
        return text
    if "AMBER" in text.split("\n", 1)[0]:
        return text[:limit] + "..."
    return "..." + text[-limit:]


# --------------------------------------------------------------------------- config


def load_config(root: pathlib.Path) -> dict:
    """DEFAULTS overlaid by .ci/config/ops-health.json, one level deep. An unreadable file is the defaults."""
    cfg = json.loads(json.dumps(DEFAULTS))
    try:
        doc = json.loads((root / CONFIG_REL).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return cfg
    if not isinstance(doc, dict):
        return cfg
    for key, value in doc.items():
        if isinstance(value, dict) and isinstance(cfg.get(key), dict):
            cfg[key] = {**cfg[key], **value}
        else:
            cfg[key] = value
    return cfg


# A check's key in .ci/config/ops-health.json `local_ttl_minutes`, the file the Worker bundles too: underscores, and the off-box read is `offbox_read`.
TTL_KEYS = {"offbox": "offbox_read"}


def ttl_s(cfg: dict, check: str) -> int:
    key = TTL_KEYS.get(check, check.replace("-", "_"))
    return int(float((cfg.get("local_ttl_minutes") or {}).get(key, 30)) * 60)


def stale_min(cfg: dict) -> float:
    return float((cfg.get("stale") or {}).get("last_cron_minutes", 30))


def worker_url(cfg: dict, env: dict) -> str:
    """OPS_HEALTH_URL, then the config's worker_url, then the registered origin (WK_OPS_HEALTH_ORIGIN), so the gate reads the deployed Worker with no host typed here."""
    return (
        env.get(URL_ENV) or str(cfg.get("worker_url") or "") or well_known.OPS_HEALTH_ORIGIN
    ).rstrip("/")


# --------------------------------------------------------------------------- subprocesses


@dataclasses.dataclass
class Result:
    rc: int
    stdout: str = ""
    stderr: str = ""
    timed_out: bool = False


# (argv, env, timeout_s) -> Result. Injected by the tests; `run_process` is the real one.
Runner = Callable[[list, dict, float], Result]


def run_process(argv: list, env: dict, timeout: float) -> Result:
    try:
        proc = subprocess.run(
            argv,
            env=env,
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
            cwd=str(repo_root()),
        )
    except subprocess.TimeoutExpired as exc:
        out = exc.stdout if isinstance(exc.stdout, str) else ""
        err = exc.stderr if isinstance(exc.stderr, str) else ""
        return Result(124, out, err, timed_out=True)
    except OSError as exc:
        return Result(127, "", "%s: %s" % (argv[0], exc.strerror or exc))
    return Result(proc.returncode, proc.stdout, proc.stderr)


def child_env(base: dict | None = None) -> dict:
    """The environment every rdc call gets: the caller's, with REDIACC_NO_PROVISION=1 forced whatever the caller set or unset."""
    env = dict(os.environ if base is None else base)
    env[NO_PROVISION_ENV] = "1"
    return env


def rdc_argv(env: dict, config: str | None, args: list) -> list:
    rdc = env.get(RDC_ENV) or str(repo_root() / "rdc.sh")
    return [rdc, *(["--config", config] if config else []), *args]


def _envelope_doc(stdout: str):
    """The parsed JSON document on stdout (progress text before it tolerated), or None."""
    text = (stdout or "").strip()
    if not text:
        return None
    try:
        return json.loads(text)
    except ValueError:
        # Progress text before the document: take from the first brace or bracket on its own line.
        start = min((i for i in (text.find("\n{"), text.find("\n[")) if i >= 0), default=-1)
        if start < 0:
            return None
        try:
            return json.loads(text[start + 1 :])
        except ValueError:
            return None


def envelope_data(stdout: str):
    """The `data` of the CLI's JSON envelope, or the whole document when it has no envelope. None when stdout holds no JSON."""
    doc = _envelope_doc(stdout)
    if isinstance(doc, dict) and "data" in doc and "success" in doc:
        return doc["data"]
    return doc


def envelope_errors(stdout: str) -> str:
    """The envelope's `errors[]` as "CODE: message; ...", or "" when stdout carries none. A failed CLI call writes its real error there while its stderr usually carries only progress lines, which is why `failure_text` reads this first; stderr can still hold the error (a crash before the envelope, a non-CLI runner), so it stays the fallback."""
    doc = _envelope_doc(stdout)
    if not isinstance(doc, dict) or not isinstance(doc.get("errors"), list):
        return ""
    parts = []
    for err in doc["errors"]:
        if isinstance(err, dict):
            message = str(err.get("message") or "").strip()
            code = str(err.get("code") or "").strip()
            parts.append("%s: %s" % (code, message) if code and message else code or message)
        elif err:
            parts.append(str(err))
    return "; ".join(p for p in parts if p)


# The bench configs by their owner's name (`login_bench.BENCH_CONFIGS`, so this source still names no config), and a 403 as the CLI or Cloudflare reports one. Both are needed: a 403 from any other config is not the bench allowlist.
BENCH_CONFIG_NAMES = login_bench.BENCH_CONFIGS
BENCH_403 = re.compile(
    r"\bHTTP(?:/[0-9.]+)?\s+403\b|\b403 Forbidden\b|Attention Required! \| Cloudflare"
)
# What only Cloudflare's WAF prints: its block page and the `cf-mitigated` header. A bare "HTTP 403" (the CLI envelope's message) is also what the account API answers for a permission it refuses AFTER the WAF let the request through, so only these make the 403 the allowlist for certain (review dcd1a513.2).
BENCH_WAF_PAGE = re.compile(
    r"Attention Required! \| Cloudflare|Sorry, you have been blocked|^\s*cf-mitigated\s*:",
    re.IGNORECASE | re.MULTILINE,
)
# A bench 403 is the bench IP allowlist (bench_access.py) or the API's own refusal, never a rate limit; 2026-11-10 a session read it as one and idled bench work for hours. On Cloudflare's page the fix is add-current; on a bare 403 it is preflight, which decides and adds only on the WAF's 403. Short enough that a setup line keeps the command inside the Stop hook's 160-character cut (wl_opshealth.unknown_rows).
BENCH_403_HINT = "bench IP allowlist, not a rate limit; run " + bench_access.COMMAND
BENCH_403_MAYBE_HINT = (
    "bench IP allowlist unless the API refused, not a rate limit; run "
    + bench_access.PREFLIGHT_COMMAND
)


def bench_hint(config: str | None, text: str) -> str:
    """The bench hint when `text` is a 403 from a bench config, else "": `BENCH_403_HINT` on Cloudflare's own block signals, `BENCH_403_MAYBE_HINT` on a bare 403."""
    if (config or "") not in BENCH_CONFIG_NAMES or not BENCH_403.search(text or ""):
        return ""
    return BENCH_403_HINT if BENCH_WAF_PAGE.search(text) else BENCH_403_MAYBE_HINT


def failure_text(
    res: Result,
    limit: int = 200,
    default: str = "",
    *,
    config: str | None = None,
    stdout_tail: bool = True,
) -> str:
    """Why a failed rdc call failed: the stdout envelope's errors first, else the stderr tail, else (with `stdout_tail`) the stdout tail, else `default`. A caller that already read stdout as its JSON reply passes `stdout_tail=False` for that case only, so a plain-text stdout still reports (review dcd1a513.3).

    A 403 from a bench `config` LEADS with `BENCH_403_HINT` and keeps the error in parentheses, so a reader cut to the first line's head still sees the fix."""
    envelope = envelope_errors(res.stdout)
    text = envelope or res.stderr or (res.stdout if stdout_tail else "") or default
    hint = bench_hint(config, text)
    # An envelope error leads with its code and cause ("LOCAL_EXECUTION_FAILED: Host key mismatch for ..."), so it is cut at the tail; a stderr dump ends with its cause, so it keeps the tail. On 2026-11-29 the tail cut hid "Host key mismatch" behind "...So will a stale".
    trimmed = (
        (text[:limit] + "..." if len(text) > limit else text) if envelope else _trim(text, limit)
    )
    return "%s (%s)" % (hint, trimmed) if hint else trimmed


# --------------------------------------------------------------------------- machines (L1, D-verdict)


def configs_from_env(env: dict) -> list:
    raw = env.get(CONFIGS_ENV) or ""
    names = [c.strip() for c in raw.split(",") if c.strip()]
    return names or [None]


def _repo_levels(data: dict) -> tuple[list, list]:
    """(names at level none, names at warning or error) from the health JSON's per-repo section, read by shape: `repo_health` as a list or as `{repos: [...]}`."""
    section = data.get("repo_health")
    if isinstance(section, dict):
        section = section.get("repos")
    none, bad = [], []
    for row in section if isinstance(section, list) else []:
        if not isinstance(row, dict):
            continue
        name = str(row.get("name") or row.get("repo") or row.get("repository") or "?")
        level = str(row.get("level") or "")
        if level == "none":
            none.append(name)
        elif level in ("warning", "error"):
            bad.append("%s (%s)" % (name, level))
    return none, bad


def coverage_problems(listing: dict, max_age_days: float) -> list:
    """Autostart repos with no `backup_coverage` entry, and covered autostart repos older than the limit. An absent `backup_coverage` with autostart repos present is every one of them uncovered (F3: silent by design until now)."""
    repos = [r for r in listing.get("repositories") or [] if isinstance(r, dict)]
    auto = [r for r in repos if r.get("autostart") is True]
    if not auto:
        return []
    cov = listing.get("backup_coverage")
    rows = cov.get("repos") if isinstance(cov, dict) else None
    by_key: dict[str, dict] = {}
    for row in rows if isinstance(rows, list) else []:
        if isinstance(row, dict):
            for key in (row.get("guid"), row.get("name")):
                if key:
                    by_key[str(key)] = row
    problems = []
    for repo in auto:
        name = str(repo.get("name") or repo.get("guid") or "?")
        hit = by_key.get(str(repo.get("guid") or "")) or by_key.get(name)
        if hit is None:
            problems.append("backup.coverage.absent: %s" % name)
            continue
        age = hit.get("age_days")
        if isinstance(age, bool) or not isinstance(age, (int, float)):
            problems.append("backup.age.unknown: %s (age_days %r)" % (name, age))
        elif age > max_age_days:
            problems.append("backup.age.stale: %s (%s days)" % (name, age))
    return problems


def check_machine(config: str | None, machine: str, runner: Runner, env: dict, cfg: dict) -> dict:
    """One machine's row: {config, machine, rc, state, problems, findings, no_check, steps}."""
    row: dict = {
        "config": config or "",
        "machine": machine,
        "problems": [],
        "findings": [],
        "no_check": [],
        "steps": {},
    }
    unreadable: list[str] = []

    def call(step: str, args: list) -> Result:
        res = runner(rdc_argv(env, config, args), env, RDC_TIMEOUT_S)
        row["steps"][step] = "timeout" if res.timed_out else res.rc
        return res

    health = call("health", ["machine", "health", machine, "-o", "json"])
    data = envelope_data(health.stdout)
    if health.timed_out:
        unreadable.append("machine health timed out after %ds" % RDC_TIMEOUT_S)
    elif not isinstance(data, dict):
        detail = "machine health rc %d printed no JSON: %s" % (
            health.rc,
            failure_text(health, config=config),
        )
        # An exit of 1 or more is red whether or not the output could be read.
        if health.rc >= 1:
            row["problems"].append(detail)
        else:
            unreadable.append(detail)
    else:
        if health.rc >= 1:
            issues = [str(i) for i in data.get("issues") or []] or [str(data.get("message") or "")]
            row["problems"].append("machine health rc %d: %s" % (health.rc, "; ".join(issues)))
        findings = data.get("findings")
        if isinstance(findings, list):
            row["findings"] = [f for f in findings if isinstance(f, dict)]
        none, bad = _repo_levels(data)
        row["no_check"] = none
        if bad and health.rc < 1:
            # The CLI folds the worst repo level into its exit code (D-repohealth); a level it reports without folding is still a red here.
            row["problems"].append("repo health: %s" % ", ".join(bad))

    for step, args in (
        ("containers", ["machine", "status", machine, "--containers", "--health-check"]),
        ("services", ["machine", "status", machine, "--services", "--stability-check"]),
    ):
        res = call(step, args)
        if res.timed_out:
            unreadable.append("machine status --%s timed out" % step)
        elif res.rc != 0:
            row["problems"].append(
                "machine status --%s rc %d: %s" % (step, res.rc, failure_text(res, config=config))
            )

    listing = data if isinstance(data, dict) and "repositories" in data else None
    if listing is None and not health.timed_out:
        res = call("listing", ["machine", "status", machine, "-o", "json"])
        listing = envelope_data(res.stdout) if not res.timed_out else None
        if not isinstance(listing, dict):
            unreadable.append(
                "machine status -o json rc %s printed no listing for the coverage check: %s"
                % (
                    "timeout" if res.timed_out else res.rc,
                    "timed out after %ds" % RDC_TIMEOUT_S
                    if res.timed_out
                    else failure_text(res, config=config, default="no output"),
                )
            )
            listing = None
    if listing is not None:
        row["problems"] += coverage_problems(
            listing, float(cfg.get("backup_max_age_days") or DEFAULTS["backup_max_age_days"])
        )

    row["unreadable"] = unreadable
    row["rc"] = 1 if row["problems"] else (2 if unreadable else 0)
    row["state"] = state_of(row["rc"])
    return row


def repair_settings(cfg: dict) -> tuple[set, int]:
    ar = cfg.get("auto_repair")
    if not isinstance(ar, dict):
        ar = {}
    classes = {str(c) for c in ar.get("classes") or []}
    try:
        limit = int(ar.get("max_attempts_per_code_per_machine_per_day") or 0)
    except (TypeError, ValueError):
        limit = 0
    return classes, limit


def _attempt_key(config: str | None, machine: str, code: str) -> str:
    return "%s|%s|%s" % (config or "", machine, code)


def _action_text(action: dict) -> str:
    return "%s %s: %s" % (action.get("code"), action.get("action"), action.get("result"))


def _failed_actions(actions: list) -> list:
    return [
        _action_text(a)
        for a in actions
        if str(a.get("result") or "").lower().startswith(("fail", "error"))
    ]


def repair_machine(
    row: dict,
    runner: Runner,
    env: dict,
    cfg: dict,
    attempts: dict,
    now: datetime.datetime,
) -> dict:
    """D-remedy, local side. Runs `rdc machine repair <m>` for the findings whose fix class is in `auto_repair.classes` and whose code is under the daily attempt limit. {codes, actions, rc, failed, advisories}; never raises. Operator-only and every class outside the config are never passed."""
    classes, limit = repair_settings(cfg)
    today = now.strftime("%Y-%m-%d")
    out: dict = {"codes": [], "actions": [], "rc": None, "failed": "", "advisories": []}
    for finding in row.get("findings") or []:
        fix = finding.get("fix")
        code = str(finding.get("code") or "")
        if not code or not isinstance(fix, dict) or str(fix.get("class") or "") not in classes:
            continue
        if code in out["codes"]:
            continue
        rec = attempts.get(_attempt_key(row["config"], row["machine"], code)) or {}
        used = int(rec.get("n") or 0) if rec.get("day") == today else 0
        if used >= limit:
            out["advisories"].append(
                "repair of %s skipped: %d attempts today (limit %d); run it by hand"
                % (code, used, limit)
            )
            continue
        out["codes"].append(code)
    if not out["codes"]:
        return out
    args = ["machine", "repair", row["machine"], "-o", "json"]
    for code in out["codes"]:
        args += ["--code", code]
    if "auto-with-backup" in classes:
        args.append("--with-backup")
    res = runner(rdc_argv(env, row["config"] or None, args), env, REPAIR_TIMEOUT_S)
    out["rc"] = "timeout" if res.timed_out else res.rc
    data = envelope_data(res.stdout) if not res.timed_out else None
    raw = data.get("actions") if isinstance(data, dict) else None
    actions = [a for a in raw or [] if isinstance(a, dict)]
    out["actions"] = actions
    # The stdout already read: the CLI's JSON envelope, or a bare actions document. Plain-text stdout (an error printed before or instead of the envelope) is NOT read here, so it still reaches failure_text (review dcd1a513.3).
    doc = None if res.timed_out else _envelope_doc(res.stdout)
    stdout_read = isinstance(doc, dict) and ("success" in doc or isinstance(raw, list))
    ran = {
        str(a.get("code"))
        for a in actions
        if not str(a.get("result") or "").lower().startswith(NOT_RUN_RESULTS)
    }
    reported = {str(a.get("code")) for a in actions}
    for code in out["codes"]:
        # An attempt counts unless the CLI said it did not run it: a code with no action at all is an attempt that did nothing, and must still trip the daily limit.
        if code in ran or code not in reported:
            key = _attempt_key(row["config"], row["machine"], code)
            rec = attempts.get(key) or {}
            n = int(rec.get("n") or 0) if rec.get("day") == today else 0
            attempts[key] = {"day": today, "n": n + 1}
    if res.timed_out or res.rc >= 2 or res.rc < 0:
        out["failed"] = "machine repair %s: %s" % (
            "timed out" if res.timed_out else "rc %d" % res.rc,
            # No stdout tail when stdout is the actions JSON already read above, so that failure with no envelope error and no stderr says "no action reported" (review 13ede7fb.1); a plain-text stdout is the error and is reported (review dcd1a513.3), but a timed-out run's stdout is progress or a cut-off document, never the error (review 6631d6d0.1).
            "; ".join(_failed_actions(actions))
            or failure_text(
                res,
                default="no action reported",
                config=row["config"] or None,
                stdout_tail=not (stdout_read or res.timed_out),
            ),
        )
    return out


def repair_and_recheck(
    row: dict,
    config: str | None,
    runner: Runner,
    env: dict,
    cfg: dict,
    attempts: dict,
    now: datetime.datetime,
) -> dict:
    """The red row after its auto-repair and a full re-check, carrying `repair` (what ran) and `advisories`."""
    done = repair_machine(row, runner, env, cfg, attempts, now)
    if done["rc"] is None:
        row["advisories"] = done["advisories"]
        return row
    new = check_machine(config, row["machine"], runner, env, cfg)
    new["repair"] = {"codes": done["codes"], "rc": done["rc"], "actions": done["actions"]}
    new["advisories"] = done["advisories"]
    if done["failed"]:
        new["problems"].append(done["failed"])
        new["rc"], new["state"] = 1, RED
    return new


def machines_check(
    runner: Runner,
    env: dict,
    cfg: dict,
    *,
    attempts: dict | None = None,
    now: datetime.datetime | None = None,
) -> dict:
    """D-verdict over every config and machine. {rc, state, detail, rows, setup}. With `attempts` (the refresher passes its persisted counters) a red machine is auto-repaired and re-checked first (D-remedy)."""
    env = child_env(env)
    now = now or utcnow()
    rows: list[dict] = []
    setup: list[str] = []
    for config in configs_from_env(env):
        label = config or "(default config)"
        res = runner(rdc_argv(env, config, ["machine", "list", "-o", "json"]), env, RDC_TIMEOUT_S)
        data = envelope_data(res.stdout) if not res.timed_out else None
        if res.timed_out or res.rc != 0 or not isinstance(data, list):
            setup.append(
                "%s: machine list rc %s: %s"
                % (label, "timeout" if res.timed_out else res.rc, failure_text(res, config=config))
            )
            continue
        names = [str(m.get("name")) for m in data if isinstance(m, dict) and m.get("name")]
        if not names:
            setup.append("%s: machine list names no machine" % label)
            continue
        for name in names:
            row = check_machine(config, name, runner, env, cfg)
            if attempts is not None and row["rc"] == 1:
                row = repair_and_recheck(row, config, runner, env, cfg, attempts, now)
            rows.append(row)
    rc = worst_rc([r["rc"] for r in rows] + [2] * len(setup)) if (rows or setup) else 2
    return {
        "rc": rc,
        "state": state_of(rc),
        "rows": rows,
        "setup": setup,
        "detail": machines_detail(rows, setup),
    }


def machines_detail(rows: list, setup: list) -> str:
    lines = list(setup)
    for r in rows:
        head = "%s%s: %s" % (r["config"] + "/" if r["config"] else "", r["machine"], r["state"])
        lines.append(head)
        lines += ["  - %s" % p for p in r["problems"]]
        lines += ["  - unreadable: %s" % u for u in r.get("unreadable") or []]
        done = (r.get("repair") or {}).get("actions") or []
        lines += ["  - repaired: %s" % _action_text(x) for x in done]
        lines += ["  - %s" % x for x in r.get("advisories") or []]
        if r["no_check"]:
            lines.append("  - no check: %s" % ", ".join(r["no_check"]))
    return "\n".join(lines)


# --------------------------------------------------------------------------- off-box read (D-record)


@dataclasses.dataclass
class Reply:
    status: int
    text: str = ""
    error: str = ""


# (method, url, headers, json body or None) -> Reply. Injected by the tests.
Http = Callable[[str, str, dict, "dict | None"], Reply]


def http(method: str, url: str, headers: dict, body: dict | None = None) -> Reply:
    data = None
    headers = dict(headers)
    if body is not None:
        data = json.dumps(body).encode("utf-8")
        headers["Content-Type"] = "application/json"
    try:
        request = https.build_request(url, data=data, headers=headers, method=method)
        with https.urlopen(request, timeout=HTTP_TIMEOUT_S) as resp:
            return Reply(resp.status, resp.read(2_000_000).decode("utf-8", "replace"))
    except urllib.error.HTTPError as exc:
        exc.close()
        return Reply(exc.code, "", "HTTP %d" % exc.code)
    except (OSError, ValueError) as exc:
        return Reply(0, "", type(exc).__name__)


def _key_part(value: object) -> str:
    """One finding-key segment: the value with every character outside the key alphabet turned into `_`."""
    return re.sub(r"[^A-Za-z0-9._@#-]", "_", str(value or "unnamed"))[:120]


def judge_status(doc: object, now: datetime.datetime, limit_min: float, cfg: dict) -> dict:
    """{rc, reasons, last_cron_at, cron_age_min, verdict} for one `/v1/status` answer; a red ingest entry is listed only while `red_ingest_counts` holds for it."""
    if not isinstance(doc, dict):
        return {
            "rc": 2,
            "reasons": ["status is not a JSON object"],
            "keys": ["status:not-json"],
            "verdict": None,
        }
    if not isinstance(cfg, dict):
        raise TypeError(
            "judge_status needs the ops-health config dict, got %s" % type(cfg).__name__
        )
    verdict = doc.get("verdict")
    last = parse_iso(doc.get("last_cron_at"))
    reasons: list[str] = []
    keys: list[str] = []
    rc = 0
    age = None
    if last is None:
        reasons.append("last_cron_at is absent or unparseable")
        keys.append("status:last-cron-missing")
        rc = 2
    else:
        age = (now - last).total_seconds() / 60.0
        if age > limit_min:
            reasons.append(
                "last_cron_at %s is %.0f min old (limit %.0f): the alerter is not running"
                % (iso(last), age, limit_min)
            )
            keys.append("stale:last-cron")
            rc = 1
    red_ingest = [
        e
        for e in doc.get("ingest") or []
        if isinstance(e, dict) and e.get("state") == "red" and red_ingest_counts(e, cfg, now)
    ]
    if (
        verdict == "red"
        and not red_ingest
        and not any(
            isinstance(p, dict) and p.get("state") == "red" for p in doc.get("probes") or []
        )
        and any(isinstance(e, dict) and e.get("state") == "red" for e in doc.get("ingest") or [])
    ):
        # Every red ingest entry is stale, so the Worker's verdict rule decides, not the doc's `red`.
        verdict = recompute_verdict(doc, cfg, now)
    if verdict == "red":
        rc = 1
        keys.extend(
            "probe:%s" % _key_part(p.get("probe"))
            for p in doc.get("probes") or []
            if isinstance(p, dict) and p.get("state") == "red"
        )
        keys.extend("ingest:%s" % _key_part(e.get("source")) for e in red_ingest)
        reasons.extend(
            "probe %s red since %s: %s"
            % (p.get("probe"), p.get("since") or "?", _trim(str(p.get("detail") or ""), 160))
            for p in doc.get("probes") or []
            if isinstance(p, dict) and p.get("state") == "red"
        )
        reasons.extend(
            "ingest %s red at %s: %s"
            % (e.get("source"), e.get("at") or "?", _trim(str(e.get("detail") or ""), 160))
            for e in red_ingest
        )
        if not any(r.startswith(("probe ", "ingest ")) for r in reasons):
            reasons.append("verdict red")
            keys.append("verdict:red")
    elif verdict == "green":
        pass
    else:
        reasons.append("verdict %r is not green or red" % verdict)
        keys.append("verdict:%s" % _key_part(verdict))
        rc = 1 if rc == 1 else 2
    return {
        "rc": rc,
        "reasons": reasons,
        "keys": keys,
        "verdict": verdict,
        "last_cron_at": iso(last) if last else None,
        "cron_age_min": round(age, 1) if age is not None else None,
        "targets_sha": doc.get("targets_sha"),
    }


def read_status(url: str, token: str, fetch: Http) -> tuple[object, str]:
    """(document, error). The error is "" on a 200 that parsed."""
    if not url:
        return None, "no Worker origin: set worker_url in %s or %s" % (CONFIG_REL, URL_ENV)
    if not token:
        return None, "%s is not set and the %s profile gave none" % (
            READ_CREDENTIAL_ENV,
            CREDENTIAL_PROFILE,
        )
    reply = fetch("GET", url + "/v1/status", {"Authorization": "Bearer " + token}, None)
    if reply.status != 200:
        return None, "GET /v1/status answered %s %s" % (reply.status or "no response", reply.error)
    try:
        return json.loads(reply.text), ""
    except ValueError:
        return None, "GET /v1/status answered 200 with a body that is not JSON"


def deploy_command(ref: str, path: str, config: str) -> str:
    return (
        "PYTHONPATH=.ci python3 -m rediacc_ci.ops.deploy_ops_health --targets-ref %s%s --targets-path %s --write"
        % (
            ref,
            " --config %s" % config if config else "",
            path,
        )
    )


def targets_source(cfg: dict, env: dict) -> tuple[str, str, str]:
    """(ref, path, config) of the `ops` repo's target file: the env names win, else the committed `targets` block of .ci/config/ops-health.json (not secrets, so never in bws)."""
    block = cfg.get("targets") or {}
    return (
        env.get(TARGETS_REF_ENV) or str(block.get("ref") or ""),
        env.get(TARGETS_PATH_ENV) or str(block.get("path") or ""),
        env.get(TARGETS_CONFIG_ENV) or str(block.get("config") or ""),
    )


def targets_drift(
    served_sha: object, env: dict, runner: Runner, cfg: dict | None = None
) -> tuple[int, str]:
    """(rc, reason) for the `ops.targets.drift` finding. (0, "") when no targets ref is configured (env or the `targets` block)."""
    ref, path, config = targets_source(cfg or {}, env)
    if not ref:
        return 0, ""
    if not path:
        return 2, "a targets ref is set but no targets path (%s)" % TARGETS_PATH_ENV
    cenv = child_env(env)
    # `repo cat` is the read-only file verb: the agent policy refuses `term connect -c`, so the drift check could not run under an agent through it.
    res = runner(
        rdc_argv(cenv, config or None, ["repo", "cat", ref, "--remote-file", path]),
        cenv,
        RDC_TIMEOUT_S,
    )
    if res.timed_out or res.rc != 0:
        reason = failure_text(res, config=config or None)
        return 2, "reading %s:%s failed (rc %s)%s" % (
            ref,
            path,
            "timeout" if res.timed_out else res.rc,
            ": %s" % reason if reason else "",
        )
    sha = hashlib.sha256(res.stdout.encode("utf-8")).hexdigest()
    if str(served_sha or "") != sha:
        return 1, (
            "ops.targets.drift: the Worker serves targets_sha %s but %s:%s hashes to %s; "
            "re-deploy (operator-only, changes a production Worker): %s"
            % (served_sha or "(none)", ref, path, sha, deploy_command(ref, path, config))
        )
    return 0, ""


@dataclasses.dataclass(frozen=True)
class ServedCertificate:
    """What one verifying handshake read: the certificate's `notAfter` and its issuer, flattened to the text of every issuer name field."""

    not_after: datetime.datetime
    issuer: str


# A served-certificate read: (host, port, timeout_s) -> the certificate, or None when the handshake or the read failed.
Handshake = Callable[[str, int, float], "ServedCertificate | None"]
TLS_PROBE_ID = re.compile(r"^tls:([a-z0-9.-]+)(?::(\d+))?$")
CT_EXPIRY = re.compile(r"(?:expires|newest) (\d{4}-\d\d-\d\dT[\d:.]+Z)")
# The Worker names the issuer scope of a probe in its detail: `issuer "<filter>"`, or `any issuer`.
CT_ISSUER_SCOPE = re.compile(r'\bissuer "([^"]+)"')
HANDSHAKE_TIMEOUT_S = 8.0


def served_certificate(host: str, port: int, timeout: float) -> ServedCertificate | None:
    """The `notAfter` and issuer of the certificate `host:port` serves, read with a verifying handshake; None when the handshake or the read fails."""
    try:
        with (
            socket.create_connection((host, port), timeout=timeout) as raw,
            ssl.create_default_context().wrap_socket(raw, server_hostname=host) as tls,
        ):
            cert = tls.getpeercert()
        stamp = cert.get("notAfter") if cert else None
        if not cert or not isinstance(stamp, str):
            return None
        issuer = " ".join(
            "%s=%s" % pair for rdn in cert.get("issuer", ()) for pair in rdn if len(pair) == 2
        )
        return ServedCertificate(
            datetime.datetime.fromtimestamp(ssl.cert_time_to_seconds(stamp), datetime.UTC), issuer
        )
    except (OSError, ssl.SSLError, ValueError, KeyError):
        return None


def ingest_max_age_h(source: str, cfg: dict) -> float | None:
    """The `ingest.max_age_h` of one source, by the Worker's rule (workers/ops-health/src/config.ts): an exact key, then the longest `<prefix>*` key, then `default`; None when the table names none."""
    table = (cfg.get("ingest") or {}).get("max_age_h") or {}
    if source in table and not source.endswith("*"):
        return float(table[source])
    best: tuple[int, float] | None = None
    for key, hours in table.items():
        prefix = key[:-1]
        if (
            key.endswith("*")
            and source.startswith(prefix)
            and (best is None or len(prefix) > best[0])
        ):
            best = (len(prefix), float(hours))
    if best:
        return best[1]
    return float(table["default"]) if "default" in table else None


def red_ingest_counts(entry: dict, cfg: dict, now: datetime.datetime) -> bool:
    """True when a red ingest entry still decides the verdict: no `ingest.max_age_h` limit applies to its source, or its `at` is within that limit (a missing or unparseable `at` is not fresh when a limit applies)."""
    at = parse_iso(entry.get("at"))
    limit = ingest_max_age_h(str(entry.get("source") or ""), cfg)
    return limit is None or (at is not None and (now - at).total_seconds() <= limit * 3600)


def recompute_verdict(doc: dict, cfg: dict, now: datetime.datetime) -> str:
    """The Worker's verdict rule (workers/ops-health/src/state.ts `verdict`) over the probes as the refresh has edited them: red when a probe is red or a FRESH ingest entry is red (an entry older than its `max_age_h` is ignored, and an unknown entry never decides); unknown when no cron ran, the last one is stale, there are no probes or one is unknown; green otherwise. A red entry counts as fresh when no `ingest.max_age_h` limit applies to its source (no table, or the table names neither the source nor a default); one with a missing or unparseable `at` is not fresh, as in the Worker (state.ts `ingestFresh`) when a limit applies."""
    probes = [p for p in doc.get("probes") or [] if isinstance(p, dict)]
    if any(p.get("state") == RED for p in probes):
        return RED
    for entry in doc.get("ingest") or []:
        if not isinstance(entry, dict) or entry.get("state") != RED:
            continue
        if red_ingest_counts(entry, cfg, now):
            return RED
    last = parse_iso(doc.get("last_cron_at"))
    if last is None or (now - last).total_seconds() > stale_min(cfg) * 60:
        return UNKNOWN
    if not probes or any(p.get("state") == UNKNOWN for p in probes):
        return UNKNOWN
    return GREEN


def refresh_tls_probes(doc: dict, cfg: dict, now: datetime.datetime, handshake: Handshake) -> None:
    """Let the served certificate decide every `tls:<host>[:<port>]` probe whose Worker handshake succeeded (the Worker cannot read a peer certificate, so it answers from Certificate Transparency, which can be stale or unreachable).

    Whatever the CT answer is, missing (certspotter in outage, crt.sh timing out: the probe is `unknown`), older, equal or later, the served certificate's own expiry replaces it: the served certificate is what clients see, and CT can list a renewed certificate that is not installed yet (reviews 091c4c29.1, a0f45d3d.1 and the 2026-11-15 outage, when a dozen hosts were unknown).

    A probe whose Worker answer is scoped to an issuer (`issuer "<name>"`) is replaced only by a served certificate that name matches, since a certificate from another CA (a Cloudflare edge certificate in front of an origin one) says nothing about the scoped issuance. A probe whose handshake failed, and a handshake that fails here, change nothing. Edits `doc` in place, and recomputes the verdict when a probe changed."""
    probes = doc.get("probes")
    if not isinstance(probes, list):
        return
    limits = {**DEFAULTS["tls"], **(cfg.get("tls") or {})}
    warn, crit = limits["warn_days"], limits["red_days"]
    changed = False
    for probe in probes:
        if not isinstance(probe, dict):
            continue
        ident = TLS_PROBE_ID.match(str(probe.get("probe") or ""))
        detail = str(probe.get("detail") or "")
        if not ident or not detail.startswith("handshake ok"):
            continue
        ct_hit = CT_EXPIRY.search(detail)
        ct_at = parse_iso(ct_hit.group(1)) if ct_hit else None
        served = handshake(ident.group(1), int(ident.group(2) or 443), HANDSHAKE_TIMEOUT_S)
        if served is None:
            continue
        scope = CT_ISSUER_SCOPE.search(detail)
        if scope and scope.group(1).lower() not in served.issuer.lower():
            continue
        days = int((served.not_after - now).total_seconds() // 86400)
        verdict = (
            "red: critical, under %d" % crit
            if days < crit
            else "red: warning, under %d" % warn
            if days < warn
            else "ok"
        )
        probe["state"] = GREEN if verdict == "ok" else RED
        probe["detail"] = (
            "served certificate expires %s, %d day(s) (local handshake; CT answer %s): %s"
            % (
                iso(served.not_after),
                days,
                iso(ct_at) if ct_at else "unavailable",
                verdict,
            )
        )
        changed = True
    if changed:
        doc["verdict"] = recompute_verdict(doc, cfg, now)


def offbox_check(
    cfg: dict,
    env: dict,
    fetch: Http,
    runner: Runner,
    now: datetime.datetime,
    with_targets: bool,
    handshake: Handshake = served_certificate,
) -> dict:
    """{rc, state, detail, last_cron_at, verdict, stale, read_at}."""
    doc, error = read_status(worker_url(cfg, env), env.get(READ_CREDENTIAL_ENV) or "", fetch)
    if error:
        return {
            "rc": 2,
            "state": UNKNOWN,
            "detail": error,
            "keys": ["status:unreadable"],
            "read_at": iso(now),
            "stale": False,
        }
    if isinstance(doc, dict):
        refresh_tls_probes(doc, cfg, now, handshake)
    judged = judge_status(doc, now, stale_min(cfg), cfg)
    reasons = list(judged["reasons"])
    keys = list(judged["keys"])
    rc = judged["rc"]
    if with_targets:
        drc, why = targets_drift(judged.get("targets_sha"), env, runner, cfg)
        if why:
            reasons.append(why)
            keys.append("drift:targets")
        rc = worst_rc([rc, drc])
    return {
        "rc": rc,
        "state": state_of(rc),
        "detail": "\n".join(reasons) or "green",
        "keys": keys,
        "verdict": judged.get("verdict"),
        "last_cron_at": judged.get("last_cron_at"),
        "cron_age_min": judged.get("cron_age_min"),
        "stale": any("the alerter is not running" in r for r in reasons),
        "stale_limit_min": stale_min(cfg),
        "read_at": iso(now),
    }


# --------------------------------------------------------------------------- subprocess checks


def subprocess_check(name: str, runner: Runner, env: dict) -> dict:
    profile, module = SUBPROCESS_CHECKS[name]
    py = sys.executable or "python3"
    argv = [py, "-m", module]
    if profile:
        argv = [py, "-m", "rediacc_ci.core.bws_env", "exec", "--profile", profile, "--", *argv]
    cenv = child_env(env)
    cenv["PYTHONPATH"] = str(repo_root() / ".ci")
    res = runner(argv, cenv, SUBPROCESS_TIMEOUT_S)
    rc = 2 if res.timed_out else res.rc
    lines = ((res.stdout or "") + "\n" + (res.stderr or "")).strip().splitlines()
    # AMBER lines name an operator step; they lead the detail so a long tail of action lines cannot push them out of the 12-line, DETAIL_MAX window.
    amber = [ln for ln in lines if "AMBER" in ln]
    rest = [ln for ln in lines if "AMBER" not in ln]
    room = max(0, 12 - len(amber))
    if len(amber) > 12:
        # More operator steps than the window holds: the last slot says how many are not shown, so none vanishes without a trace.
        shown = [*amber[:11], "(%d more AMBER line(s) not shown)" % (len(amber) - 11)]
    elif amber:
        shown = (amber + (rest[-room:] if room else []))[:12]
    else:
        shown = lines[-12:]
    tail = "\n".join(shown)
    return {
        "rc": rc if rc in (0, 1) else 2,
        "raw_rc": "timeout" if res.timed_out else res.rc,
        "state": state_of(rc),
        "detail": _trim(tail),
    }


# --------------------------------------------------------------------------- cache, ledger, ingest (L2)


def cache_dir(root: pathlib.Path) -> pathlib.Path:
    return root / CACHE_DIR_REL


def read_cache(root: pathlib.Path) -> dict:
    try:
        doc = json.loads((cache_dir(root) / STATE_NAME).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return doc if isinstance(doc, dict) else {}


def write_cache(root: pathlib.Path, doc: dict) -> None:
    d = cache_dir(root)
    d.mkdir(parents=True, exist_ok=True)
    tmp = d / (".%s.%d.tmp" % (STATE_NAME, os.getpid()))
    tmp.write_text(json.dumps(doc, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    os.replace(tmp, d / STATE_NAME)


def is_due(entry: object, ttl: int, now: datetime.datetime) -> bool:
    if not isinstance(entry, dict):
        return True
    at = parse_iso(entry.get("at"))
    return at is None or (now - at).total_seconds() >= ttl


def is_green(entry: object) -> bool:
    return isinstance(entry, dict) and entry.get("state") == GREEN


def postable_sources(sources: dict, env: dict) -> dict:
    """The sources the production alerter receives. A machine verdict is posted only when RDC_HEALTH_CONFIGS names the configs: unset, the machines come from whatever default config this checkout holds (a dev box's VMs), and on 2026-11-07 two of those turned the production verdict red. A LOCAL_ONLY_SOURCES source is never posted. The local cache and ledger keep every source either way."""
    sources = {k: v for k, v in sources.items() if k not in LOCAL_ONLY_SOURCES}
    if (env.get(CONFIGS_ENV) or "").strip():
        return sources
    return {k: v for k, v in sources.items() if not k.startswith("local-machine-")}


def _row_key(row: dict) -> tuple:
    return (row.get("config") or "", row["machine"])


def machine_sources(rows: list) -> dict:
    """(config, machine) -> the `local-machine-...` source of each machines row, shared by the verdicts and the repair ledger. A machine name two configs share keeps both verdicts: the config joins the source name. Joined with `-`, two different pairs can spell one name (config `a` + machine `b-c`, config `a-b` + machine `c`); every pair that collides takes a short hash of the pair, so neither verdict overwrites the other."""
    configs_of: dict[str, set] = {}
    for r in rows:
        configs_of.setdefault(r["machine"], set()).add(r.get("config") or "")
    base = {
        _row_key(r): "local-machine-%s"
        % (
            "%s-%s" % (r["config"], r["machine"])
            if len(configs_of[r["machine"]]) > 1 and r.get("config")
            else r["machine"]
        )
        for r in rows
    }
    claimed: dict[str, int] = {}
    for name in base.values():
        claimed[name] = claimed.get(name, 0) + 1
    return {
        key: name
        if claimed[name] == 1
        else "%s-%s" % (name, hashlib.sha1(("%s\0%s" % key).encode()).hexdigest()[:6])
        for key, name in base.items()
    }


def sources_of(check: str, entry: dict) -> dict:
    """source -> (state, detail) for the ingest and the ledger."""
    if check == "machines":
        rows = [r for r in entry.get("rows") or [] if isinstance(r, dict)]
        names = machine_sources(rows)
        out = {names[_row_key(r)]: (r["state"], machines_detail([r], [])) for r in rows}
        if entry.get("setup"):
            out["local-machines"] = (UNKNOWN, "\n".join(entry["setup"]))
        return out
    if check == "offbox":
        return {}
    return {"local-%s" % check: (entry.get("state") or UNKNOWN, entry.get("detail") or "")}


def ledger_states(root: pathlib.Path) -> dict:
    """source -> the `to` of its newest `transition` row in the ledger; empty when the ledger is absent or unreadable. The cache is gitignored and loses sources (a new cache, a machine missing from the last machines run); the ledger remembers them."""
    out: dict = {}
    try:
        lines = (root / LEDGER_REL).read_text(encoding="utf-8").splitlines()
    except OSError:
        return out
    for line in lines:
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if (
            isinstance(row, dict)
            and row.get("kind") == "transition"
            and isinstance(row.get("source"), str)
            and row.get("to") is not None
        ):
            out[row["source"]] = row["to"]
    return out


def transitions(
    old: dict, new: dict, now: datetime.datetime, ledger_last: dict | None = None
) -> list:
    """Ledger rows for every source whose state differs from its last one: the cache's, else `ledger_last`'s (the ledger's newest `to` for the source), else none (first sight, `from` null). A source the ledger already records in the new state appends nothing."""
    rows = []
    ledger_last = ledger_last or {}
    for source, (state, detail) in sorted(new.items()):
        cached = old.get(source)
        before = cached[0] if cached else ledger_last.get(source)
        if before != state:
            rows.append(
                {
                    "at": iso(now),
                    "kind": "transition",
                    "source": source,
                    "from": before,
                    "to": state,
                    "detail": _trim(detail, 400),
                }
            )
    return rows


def repair_rows(entry: dict, now: datetime.datetime) -> list:
    """One ledger row per repair action the machines check ran, and one per code whose repair timed out or failed without naming any action."""

    def row_of(source: str, action: dict) -> dict:
        return {
            "at": iso(now),
            "kind": "repair",
            "source": source,
            "code": action.get("code"),
            "action": action.get("action"),
            "class": action.get("class"),
            "result": action.get("result"),
            "before": action.get("before"),
            "after": action.get("after"),
        }

    out: list = []
    all_rows = [r for r in entry.get("rows") or [] if isinstance(r, dict)]
    names = machine_sources(all_rows)
    for row in all_rows:
        repair = row.get("repair") or {}
        actions = repair.get("actions") or []
        source = names[_row_key(row)]
        out.extend(row_of(source, action) for action in actions)
        rc = repair.get("rc")
        if not actions and rc not in (None, 0):
            out.extend(
                row_of(source, {"code": code, "result": "no action reported (rc %s)" % rc})
                for code in repair.get("codes") or []
            )
    return out


def append_ledger(root: pathlib.Path, rows: list) -> str:
    """The empty string on success, else the reason. Never raises."""
    if not rows:
        return ""
    try:
        path = root / LEDGER_REL
        path.parent.mkdir(parents=True, exist_ok=True)
        cache_dir(root).mkdir(parents=True, exist_ok=True)
        jsonl_append.append_lines(path, cache_dir(root) / LEDGER_LOCK_NAME, rows)
    except (OSError, ValueError, TypeError) as exc:
        return "%s: %s" % (type(exc).__name__, exc)
    return ""


def post_ingest(url: str, token: str, sources: dict, now: datetime.datetime, fetch: Http) -> dict:
    """{at, posted, errors}. A failure is recorded, never raised."""
    out: dict = {"at": iso(now), "posted": [], "errors": []}
    if not sources:
        return out
    if not url or not token:
        out["errors"].append(
            "ingest skipped: %s"
            % ("no Worker origin" if not url else "%s unavailable" % INGEST_CREDENTIAL_ENV)
        )
        return out
    for source, (state, detail) in sorted(sources.items()):
        body = {"source": source, "state": state, "detail": _trim(detail, 1000), "at": iso(now)}
        reply = fetch("POST", url + "/v1/ingest", {"Authorization": "Bearer " + token}, body)
        if 200 <= reply.status < 300:
            out["posted"].append(source)
        else:
            out["errors"].append(
                "%s: POST /v1/ingest answered %s %s"
                % (source, reply.status or "no response", reply.error)
            )
    return out


def _proc_stat(pid: int) -> tuple[str, int] | None:
    """(state, start ticks) from /proc/<pid>/stat, or None where there is no such file (no procfs, or no such pid)."""
    try:
        text = pathlib.Path("/proc/%d/stat" % pid).read_text(encoding="ascii", errors="replace")
    except (OSError, ValueError):
        return None
    # The command name sits in parentheses and may hold spaces; the fields after the last ")" start at field 3 (state), and field 22 is the start time.
    fields = text[text.rfind(")") + 2 :].split()
    if len(fields) < 20:
        return None
    try:
        return fields[0], int(fields[19])
    except ValueError:
        return None


def process_start(pid: int) -> int | None:
    """The process start time (clock ticks since boot), or None where procfs cannot tell."""
    stat = _proc_stat(pid)
    return stat[1] if stat else None


def pid_alive(pid: int, start: int | None = None) -> bool:
    """True when `pid` names a running process: not a zombie, and when `start` is given, the same process that recorded it rather than a reused pid. A pid owned by another user counts as running."""
    if not isinstance(pid, int) or pid <= 0:
        return False
    try:
        os.kill(pid, 0)
    except PermissionError:
        pass
    except (OSError, OverflowError, ValueError):
        return False
    stat = _proc_stat(pid)
    if stat is None:
        return True
    if stat[0] == "Z":
        return False
    return start is None or stat[1] == start


def lock_record(path: pathlib.Path) -> dict | None:
    """The lock's JSON record, or None when it cannot be read (a lock mid-write, or a foreign one)."""
    try:
        rec = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return rec if isinstance(rec, dict) else None


def _int(value) -> int | None:
    return value if isinstance(value, int) and not isinstance(value, bool) and value > 0 else None


def lock_is_stale(path: pathlib.Path, now: float) -> bool:
    """A lock whose recorded process is gone (dead, a zombie, or its pid reused by another process) is stale at once; any lock older than LOCK_STALE_S is stale. Raises OSError when the lock vanished."""
    age = now - path.stat().st_mtime
    rec = lock_record(path)
    pid = _int(rec.get("pid")) if rec is not None else None
    if rec is not None and pid is not None and not pid_alive(pid, _int(rec.get("start"))):
        return True
    return age >= LOCK_STALE_S


def lock_body(pid: int, now: float, token: str | None = None, **extra) -> dict:
    """The record a lock holds: the holder's pid and start time, so a reused pid is not taken for it, and the handoff token."""
    body = {"pid": pid, "start": process_start(pid), "at": now, **extra}
    if token:
        body["token"] = token
    return body


def _guarded(root: pathlib.Path, fn):
    """Run fn() under the flock on refresh.guard, the one the Stop hook takes its lock and hands it over under."""
    d = cache_dir(root)
    d.mkdir(parents=True, exist_ok=True)
    guard = os.open(str(d / GUARD_NAME), os.O_RDWR | os.O_CREAT, 0o644)
    try:
        fcntl.flock(guard, fcntl.LOCK_EX)
        return fn()
    finally:
        os.close(guard)


def stamp_lock(root: pathlib.Path, token: str | None, now: float | None = None) -> bool:
    """A `--lock-held` refresher records itself as the holder, but only on the lock the hook took FOR it: the record must carry the handoff token the hook passed in LOCK_HANDOFF_ENV. A manual `--lock-held` (no token), or a lock another hook or refresher now holds, is left as it is. True when stamped."""
    if not token:
        return False
    now = time.time() if now is None else now
    path = cache_dir(root) / LOCK_NAME

    def stamp() -> bool:
        rec = lock_record(path)
        if not rec or rec.get("token") != token:
            return False
        path.write_text(
            json.dumps(lock_body(os.getpid(), now, token, by="refresher")), encoding="utf-8"
        )
        return True

    try:
        return _guarded(root, stamp)
    except OSError:
        return False


def take_lock(root: pathlib.Path, now: float | None = None) -> bool:
    """O_EXCL on refresh.lock, under the guard flock; a lock whose recorded process is gone, or older than LOCK_STALE_S, is a dead refresher's and is taken over."""
    now = time.time() if now is None else now
    path = cache_dir(root) / LOCK_NAME

    def claim() -> bool:
        for _ in range(2):
            try:
                fd = os.open(str(path), os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o644)
            except FileExistsError:
                try:
                    stale = lock_is_stale(path, now)
                except OSError:
                    continue
                if not stale:
                    return False
                with contextlib.suppress(OSError):
                    path.unlink()
                continue
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                json.dump(lock_body(os.getpid(), now), fh)
            return True
        return False

    return _guarded(root, claim)


def release_lock(root: pathlib.Path) -> None:
    with contextlib.suppress(OSError):
        (cache_dir(root) / LOCK_NAME).unlink()


def token_env(env: dict, hydrate: Callable[[list], dict] | None) -> tuple[dict, str]:
    """The environment with the ops-health tokens, fetched through the bws profile when the caller has none. ("", error) never raises."""
    if env.get(READ_CREDENTIAL_ENV) and env.get(INGEST_CREDENTIAL_ENV):
        return env, ""
    if hydrate is None:
        return env, ""
    try:
        return {**env, **hydrate([CREDENTIAL_PROFILE])}, ""
    except (RuntimeError, OSError, ValueError, KeyError) as exc:
        return env, "bws profile %s: %s" % (CREDENTIAL_PROFILE, str(exc)[:200])


def bws_hydrate(names: list) -> dict:
    try:
        env, _carried = bws_env.hydrate(names)
    except bws_env.RefusalError as refusal:
        raise RuntimeError(" ".join(refusal.lines)) from None
    return env


def refresh(
    root: pathlib.Path,
    *,
    force: bool = False,
    only: list | None = None,
    remeasure_red: bool = False,
    runner: Runner = run_process,
    fetch: Http = http,
    hydrate: Callable[[list], dict] | None = bws_hydrate,
    env: dict | None = None,
    now: datetime.datetime | None = None,
) -> tuple[int, dict]:
    """Run the due checks, write the cache, ledger the transitions, POST the fresh verdicts. (rc over every cached check, the cache). `remeasure_red` also runs every check whose cached verdict is not green: a hand run that follows a fix must see the machine as it is now, not the red the TTL still holds (2026-11-16: three reruns after a restart replayed the pre-restart stale-binary pids)."""
    now = now or utcnow()
    env = dict(os.environ if env is None else env)
    cfg = load_config(root)
    cache = read_cache(root)
    checks = dict(cache.get("checks") or {})
    old_sources: dict = {}
    for name, entry in checks.items():
        if isinstance(entry, dict):
            old_sources.update(sources_of(name, entry))
    today = now.strftime("%Y-%m-%d")
    attempts = {
        k: v
        for k, v in (cache.get("repair_attempts") or {}).items()
        if isinstance(v, dict) and v.get("day") == today
    }
    wanted = [c for c in ALL_CHECKS if not only or c in only]
    due = [
        c
        for c in wanted
        if force
        or only
        or is_due(checks.get(c), ttl_s(cfg, c), now)
        or (remeasure_red and not is_green(checks.get(c)))
    ]

    tenv, token_error = token_env(env, hydrate) if due else (env, "")
    fresh: dict = {}
    for name in due:
        if name == "machines":
            entry = machines_check(runner, env, cfg, attempts=attempts, now=now)
        elif name == "offbox":
            entry = offbox_check(cfg, tenv, fetch, runner, now, with_targets=True)
            if token_error and entry["state"] == UNKNOWN:
                entry["detail"] += "; " + token_error
        else:
            entry = subprocess_check(name, runner, env)
        entry["at"] = iso(now)
        entry["ttl_s"] = ttl_s(cfg, name)
        fresh[name] = entry
    checks.update(fresh)

    new_sources: dict = {}
    for name, entry in fresh.items():
        new_sources.update(sources_of(name, entry))
    ledger_rows = transitions(old_sources, new_sources, now, ledger_states(root))
    if "machines" in fresh:
        ledger_rows += repair_rows(fresh["machines"], now)
    ledger_error = append_ledger(root, ledger_rows)
    ingest = post_ingest(
        worker_url(cfg, tenv),
        tenv.get(INGEST_CREDENTIAL_ENV) or "",
        postable_sources(new_sources, env),
        now,
        fetch,
    )
    if token_error and ingest["errors"]:
        ingest["errors"].append(token_error)

    doc = {
        "version": 1,
        "updated_at": iso(now),
        "checks": checks,
        "repair_attempts": attempts,
        "ingest": ingest if new_sources else cache.get("ingest") or {},
        "ledger": {"rows": len(ledger_rows), "error": ledger_error},
    }
    write_cache(root, doc)
    rcs = [int(e.get("rc", 2)) for e in checks.values() if isinstance(e, dict)]
    return worst_rc(rcs) if rcs else 2, doc


# --------------------------------------------------------------------------- CLI


def _age_note(entry: dict, now: datetime.datetime) -> str:
    """How long ago the verdict was measured, so a cached one never reads as live."""
    at = parse_iso(entry.get("at"))
    if at is None:
        return ""
    return ", measured %d min ago" % max(0, int((now - at).total_seconds() // 60))


def _print_entry(name: str, entry: dict, out, now: datetime.datetime | None = None) -> None:
    print(
        "%s: %s (rc %s%s)"
        % (name, entry.get("state"), entry.get("rc"), _age_note(entry, now) if now else ""),
        file=out,
    )
    for line in str(entry.get("detail") or "").splitlines():
        print("  %s" % line, file=out)


def gate_main(*, fetch: Http = http, env: dict | None = None, now=None) -> int:
    """The CI gate: red verdict or stale cron is 1, unreadable is 2. No target comparison."""
    env = dict(os.environ if env is None else env)
    root = repo_root()
    cfg = load_config(root)
    tenv, token_error = token_env(env, bws_hydrate if not env.get(READ_CREDENTIAL_ENV) else None)
    entry = offbox_check(cfg, tenv, fetch, run_process, now or utcnow(), with_targets=False)
    if token_error and entry["state"] == UNKNOWN:
        entry["detail"] += "; " + token_error
    if entry["rc"] == 0:
        print(
            "✓ ops-health: the off-box alerter's verdict is green and its last cron run is %s min old (limit %.0f)."
            % (entry.get("cron_age_min"), stale_min(cfg))
        )
        return 0
    word = "RED" if entry["rc"] == 1 else "UNREADABLE"
    print("✗ ops-health %s:" % word, file=sys.stderr)
    for line in str(entry.get("detail") or "").splitlines():
        print("    %s" % line, file=sys.stderr)
    for key in entry.get("keys") or ["status:unspecified"]:
        log.emit_finding(key)
    return entry["rc"]


def main(argv: list | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="rediacc_ci.ops.ops_health", description=__doc__.splitlines()[0]
    )
    sub = parser.add_subparsers(dest="verb", required=True)
    p_m = sub.add_parser("machines")
    p_m.add_argument("--json", action="store_true")
    p_r = sub.add_parser("refresh")
    p_r.add_argument("--force", action="store_true")
    p_r.add_argument("--check", action="append", choices=ALL_CHECKS, default=[])
    p_r.add_argument("--lock-held", action="store_true")
    p_o = sub.add_parser("offbox")
    p_o.add_argument("--json", action="store_true")
    sub.add_parser("gate")
    try:
        args = parser.parse_args(argv)
    except SystemExit as exc:
        return 2 if exc.code else 0
    root = repo_root()

    if args.verb == "gate":
        return gate_main()
    if args.verb == "machines":
        entry = machines_check(run_process, dict(os.environ), load_config(root))
        if args.json:
            print(json.dumps(entry, indent=2))
        else:
            _print_entry("machines", entry, sys.stdout)
        return entry["rc"]
    if args.verb == "offbox":
        env, token_error = token_env(dict(os.environ), bws_hydrate)
        entry = offbox_check(load_config(root), env, http, run_process, utcnow(), with_targets=True)
        if token_error and entry["state"] == UNKNOWN:
            entry["detail"] += "; " + token_error
        if args.json:
            print(json.dumps(entry, indent=2))
        else:
            _print_entry("offbox", entry, sys.stdout)
        return entry["rc"]

    # refresh
    if args.lock_held:
        stamp_lock(root, os.environ.get(LOCK_HANDOFF_ENV))
    elif not take_lock(root):
        print(
            "ops_health refresh: %s/%s is held by a live refresher; nothing run."
            % (CACHE_DIR_REL, LOCK_NAME),
            file=sys.stderr,
        )
        return 2
    try:
        # A hand run re-measures every non-green check (red or unknown) inside its TTL; the Stop hook's run (`--lock-held`) keeps the TTL.
        rc, doc = refresh(
            root,
            force=args.force,
            only=args.check or None,
            remeasure_red=not args.lock_held,
        )
    finally:
        release_lock(root)
    for name in ALL_CHECKS:
        cached = (doc.get("checks") or {}).get(name)
        if isinstance(cached, dict):
            _print_entry(name, cached, sys.stdout, utcnow())
    for err in (doc.get("ingest") or {}).get("errors") or []:
        print("ingest: %s" % err, file=sys.stderr)
    if (doc.get("ledger") or {}).get("error"):
        print("ledger: %s" % doc["ledger"]["error"], file=sys.stderr)
    return rc


if __name__ == "__main__":
    raise SystemExit(main())

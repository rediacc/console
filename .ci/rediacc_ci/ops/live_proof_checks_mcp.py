"""The live proofs of the remote MCP Worker on a bench (agent/plans/PLAN-rmcp-remote-worker.md, boxes LB-inspector and LB-load).

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.live_proof_checks_mcp inspector --config eu-bench
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.live_proof_checks_mcp load --config eu-bench

The registry checks `mcp-inspector` and `mcp-load` (.ci/config/proof-tiers.json `tiers.live.checks`) run these verbs through `rediacc_ci.ops.live_proof record`, which fills `--config` with the bench's rdc config (`eu-bench`, or `us-bench` and `asia-bench` for a `--region` run). Both verbs sign in, cut grants and revoke them through `rediacc_ci.ops.agent_grant_proof`, whose `Bench` they reuse: the bench login user, the agent bench store (`bench_store provision` records it) and the same `rmcp_` bearer a remote MCP client sends to `https://mcp.<bench host>/g/<grantId>`.

  inspector (LB-inspector): the MCP Inspector CLI (`@modelcontextprotocol/inspector`, v2) runs from this machine against one read-only grant, once per protocol era the Worker serves (`legacy`, the 2025 handshake, and `modern`, the `server/discover` negotiation): `tools/list` must answer with `machine_list` listed, and `tools/call machine_list` must answer a result that is not an error. A last run with a wrong bearer must exit 3 (`auth_required`), so a pass cannot be an Inspector that accepts any server. Every leg passes or the run fails; the first failing leg is named with the Inspector's own error.

  load (LB-load): 30 read-only grants (the box's number). The executor is left idle for IDLE_WAIT_S, a minute past its two-minute `sleepAfter`, and the first `tools/call` after that is the cold start; then WARM_CALLS sequential `machine_list` calls give the read tool's p50 and p95; then the 30 grants poll `job_status` every POLL_INTERVAL_S seconds for POLL_ROUNDS rounds, the 30 calls of a round in flight together. The numbers are printed (and are the last lines of the log, which the receipt row keeps as its tail). The run fails when the cold start or a read call passes the 50 s attach window (workers/mcp, Design 7), when a call is not answered, or when any poll is not answered by the container: an HTTP error, a JSON-RPC error, a rate limit, an ended grant or a Worker-layer error code (`SERVER_ERROR`, `POLICY_DENIED`, `NEEDS_CONFIRMATION`). A poll of a job id no job holds is answered by the container with its own code, and that counts as answered: the round trip through the Worker, the proxy and the container is the thing measured. WHAT THE RUN DOES NOT PROVE: the 30 grants belong to one org, so they share one executor lease (workers/proxy/src/capacity.ts keeps one lease per executor name); the 25-container cap needs 26 orgs and is not reached. The log says so on every run.

THE INSPECTOR IS NOT A REPO DEPENDENCY. The CLI is resolved from `.ci/cache/mcp-inspector/node_modules/.bin/mcp-inspector` (gitignored), then the repo root's `node_modules/.bin`; a missing one, or one that is not major 2 (v1 spells its flags differently), is a refusal before any sign-in whose message carries the install command: `npm install --ignore-scripts --prefix .ci/cache/mcp-inspector @modelcontextprotocol/inspector@2.20.0`. The flags were read from that release's CLI and run against a local stand-in server on 2026-12-20 (a 200 prints `{"result": ...}` on stdout; a refused bearer prints `{"error": {"code": "auth_required", ...}}` on stderr and exits 3). The Inspector child gets an allowlisted environment (no bench or Cloudflare secret) and its own storage directory, so nothing lands in the operator's home. The bearer never rides argv (a process list shows it): it is written to a mode-0600 `--config` file in the run's private temp directory, which is deleted when the run ends, and the Inspector reads it as the `headers` of one named server (checked against 2.20.0 on 2026-12-22); the grant is revoked before this module exits, and every line this module prints is scrubbed of the bearer.

Every grant a run mints is revoked before it exits (a failed run and a SIGTERM included); a revoke that fails exits 1 and names the grant; only a SIGKILL leaves a minted grant live, labelled `live-proof mcp-inspector` or `live-proof mcp-load <n>`. Exit 0: every expectation held and every grant was revoked. 1: an expectation failed or a cleanup revoke failed. 2: a refusal before anything ran (usage, a missing tool or value). 128+N: killed by signal N after the cleanup ran.
"""

from __future__ import annotations

import concurrent.futures
import dataclasses
import http.client
import itertools
import json
import math
import os
import pathlib
import signal
import subprocess
import sys
import tempfile
import time
import urllib.error
from collections.abc import Callable, Mapping, Sequence
from urllib.parse import urlsplit

from rediacc_ci import log, paths
from rediacc_ci.core import https
from rediacc_ci.ops import agent_grant_proof as agp
from rediacc_ci.ops.agent_grant_proof import Grant, ProofError
from rediacc_ci.ops.login_bench import LoginError

SELF = "rediacc_ci.ops.live_proof_checks_mcp"
VERBS = ("inspector", "load")
TOOL = agp.TOOL
POLL_TOOL = "job_status"
# An id no job holds: the container answers with its own code, which is an answer.
POLL_ARGUMENTS = {"job-id": "live-proof-load-probe"}

# The box's numbers: 30 grants polling every 5 s.
GRANTS = 30
POLL_INTERVAL_S = 5
POLL_ROUNDS = 12
WARM_CALLS = 30
IDLE_WAIT_S = agp.IDLE_WAIT_S
# The Worker's forward to the executor waits 50 s; a call that takes longer comes back as a job handle or a timeout (agent/plans/PLAN-rmcp-remote-worker.md Design 7).
ATTACH_WINDOW_S = 50
# One grant's strict budget is 60 calls a minute and 5 in flight (Design 8). The first grant takes the cold call, the warm calls and its share of the polls inside the first minute.
RATE_BUDGET_PER_MINUTE = 60
HTTP_TIMEOUT_S = agp.HTTP_TIMEOUT_S
HTTP_OK = agp.HTTP_OK
# What the Worker itself answers; any other code of a tool error is the container's.
WORKER_CODES = frozenset({"SERVER_ERROR", "POLICY_DENIED", "NEEDS_CONFIRMATION"})
CODE_PREFIX = "REDIACC_"
CAP_NOTE = (
    "the %d grants belong to one org and share one executor lease (workers/proxy/src/capacity.ts "
    "keeps one lease per executor name), so the 25-container cap is not reached by this run"
)

INSPECTOR_PACKAGE = "@modelcontextprotocol/inspector"
INSPECTOR_PIN = "2.20.0"
INSPECTOR_MAJOR = 2
INSPECTOR_BIN = "mcp-inspector"
# Where the CLI is looked for, relative to the repo root (a prefix holding `node_modules`), in order.
INSPECTOR_HOMES = ((".ci", "cache", "mcp-inspector"), ())
INSPECTOR_TIMEOUT_S = 180
CONNECT_TIMEOUT_MS = 60000
EXIT_AUTH_REQUIRED = 3
TIMEOUT_RC = 124
START_FAILED_RC = 127
ERAS = ("legacy", "modern")
LIST, CALL, REFUSED = "list", "call", "refused"
# The only variables the Inspector child inherits: no bench, Cloudflare or Bitwarden value reaches a third-party package.
CHILD_ENV_NAMES = (
    "PATH",
    "LANG",
    "LC_ALL",
    "SSL_CERT_FILE",
    "SSL_CERT_DIR",
    "NODE_EXTRA_CA_CERTS",
    "HTTPS_PROXY",
    "HTTP_PROXY",
    "NO_PROXY",
    "https_proxy",
    "http_proxy",
    "no_proxy",
)
SCRUBBED = "<bearer>"
MIN_SECRET_CHARS = 8
LINE_MAX = 240
EXIT_SIGNAL_BASE = agp.EXIT_SIGNAL_BASE


def usage() -> str:
    return agp.usage(VERBS, "live_proof_checks_mcp")


def parse_args(argv: Sequence[str]) -> tuple[str, str]:
    """(verb, region) from `<verb> --config <name>`; a ProofError (rc 2) for anything else."""
    parsed = agp.parse_args(argv, VERBS, "live_proof_checks_mcp")
    return parsed.verb, parsed.region


# ── the Inspector ────────────────────────────────────────────────────────


@dataclasses.dataclass(frozen=True)
class Leg:
    """One Inspector invocation: its protocol era, the method arguments, and what it must show."""

    label: str
    era: str
    method: tuple[str, ...]
    kind: str


def legs() -> tuple[Leg, ...]:
    """The conformance run: list and call in each era, then the refusal control."""
    out: list[Leg] = []
    for era in ERAS:
        out.append(Leg("%s era tools/list" % era, era, ("--method", "tools/list"), LIST))
        call = ("--method", "tools/call", "--tool-name", TOOL)
        out.append(Leg("%s era tools/call %s" % (era, TOOL), era, call, CALL))
    out.append(Leg("a wrong bearer", ERAS[0], ("--method", "tools/list"), REFUSED))
    return tuple(out)


INSPECTOR_SERVER = "proof"


def write_inspector_config(directory: pathlib.Path, url: str, bearer: str) -> pathlib.Path:
    """The Inspector's read-only `--config` file for one leg: one streamable-http server whose `headers` carry the bearer. Created mode 0600 inside DIRECTORY (a private temp directory the caller deletes), so the secret is on no command line."""
    path = directory / "server.json"
    config = {
        "mcpServers": {
            INSPECTOR_SERVER: {
                "type": "streamable-http",
                "url": url,
                "headers": {"Authorization": "Bearer %s" % bearer},
            }
        }
    }
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as handle:
        handle.write(json.dumps(config))
    os.chmod(path, 0o600)
    return path


def inspector_argv(binary: pathlib.Path, config: pathlib.Path, leg: Leg) -> list[str]:
    """The Inspector v2 CLI's argv for LEG against the server of the CONFIG file: JSON output, no interactive OAuth, the era pinned. The bearer is in the file, never here."""
    return [
        str(binary),
        "--cli",
        "--config",
        str(config),
        "--server",
        INSPECTOR_SERVER,
        "--stored-auth-only",
        "--protocol-era",
        leg.era,
        "--format",
        "json",
        "--connect-timeout",
        str(CONNECT_TIMEOUT_MS),
        *leg.method,
    ]


def inspector_env(environ: Mapping[str, str], home: pathlib.Path) -> dict[str, str]:
    """The Inspector child's environment: the allowlisted names of ENVIRON plus a storage directory under HOME, so no secret is inherited and nothing is written to the operator's home."""
    env = {name: value for name, value in environ.items() if name in CHILD_ENV_NAMES}
    env.update(
        {
            "HOME": str(home),
            "MCP_STORAGE_DIR": str(home / "storage"),
            "MCP_CLIENT_CONFIG_PATH": str(home / "client.json"),
            "NO_COLOR": "1",
        }
    )
    return env


Run = Callable[[Sequence[str], Mapping[str, str], int], tuple[int, str, str]]


def run_child(argv: Sequence[str], env: Mapping[str, str], timeout: int) -> tuple[int, str, str]:
    """(rc, stdout, stderr) of ARGV with no stdin; a timeout or a program that cannot start is a non-zero rc, never an exception."""
    try:
        done = subprocess.run(
            list(argv),
            env=dict(env),
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
        )
    except subprocess.TimeoutExpired:
        return TIMEOUT_RC, "", "timed out after %d s" % timeout
    except OSError as exc:
        return START_FAILED_RC, "", "could not start: %s" % type(exc).__name__
    return done.returncode, done.stdout, done.stderr


def installed_version(binary: pathlib.Path) -> str | None:
    """The version of the Inspector package BINARY belongs to, read from the package.json above its resolved path."""
    for parent in binary.resolve().parents:
        manifest = parent / "package.json"
        if not manifest.is_file():
            continue
        try:
            data = json.loads(manifest.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return None
        if isinstance(data, dict) and data.get("name") == INSPECTOR_PACKAGE:
            version = data.get("version")
            return version if isinstance(version, str) else None
    return None


def install_hint() -> str:
    return "npm install --ignore-scripts --prefix %s %s@%s" % (
        "/".join(INSPECTOR_HOMES[0]),
        INSPECTOR_PACKAGE,
        INSPECTOR_PIN,
    )


def locate_inspector(root: pathlib.Path) -> pathlib.Path:
    """The Inspector CLI under ROOT, or a ProofError (rc 2) naming where it looked and the install command: a missing tool is a refusal before any sign-in, never a stack trace."""
    looked: list[str] = []
    for home in INSPECTOR_HOMES:
        candidate = root.joinpath(*home, "node_modules", ".bin", INSPECTOR_BIN)
        looked.append(str(candidate.relative_to(root)))
        if not candidate.exists():
            continue
        version = installed_version(candidate)
        major = version.split(".", 1)[0] if version else ""
        if major != str(INSPECTOR_MAJOR):
            raise ProofError(
                "%s is version %s, and this proof drives the flags of major %d: `%s` installs "
                "the release they were read from"
                % (looked[-1], version or "unknown", INSPECTOR_MAJOR, install_hint()),
                rc=2,
            )
        return candidate
    raise ProofError(
        "the MCP Inspector CLI is not installed (looked for %s): `%s` installs it outside the "
        "lockfile" % (", ".join(looked), install_hint()),
        rc=2,
    )


def scrub(text: str, *bearers: str) -> str:
    """TEXT without any of BEARERS or their secret halves."""
    out = text
    for bearer in bearers:
        for needle in (bearer, bearer.rsplit(".", 1)[-1]):
            if len(needle) >= MIN_SECRET_CHARS:
                out = out.replace(needle, SCRUBBED)
    return out


def clip(text: str, limit: int = LINE_MAX) -> str:
    one_line = " ".join(text.split())
    return one_line if len(one_line) <= limit else one_line[: limit - 3] + "..."


def json_object(text: str) -> dict | None:
    """The JSON object of the Inspector's output: the whole text, or its last non-empty line when a banner precedes it."""
    lines = [ln for ln in text.strip().splitlines() if ln.strip()]
    for candidate in (text.strip(), lines[-1] if lines else ""):
        try:
            value = json.loads(candidate)
        except ValueError:
            continue
        if isinstance(value, dict):
            return value
    return None


def error_text(rc: int, out: str, err: str) -> str:
    """`exit <rc>` and the Inspector's own error: the `code: message` of its JSON envelope (stderr, else stdout), else the last stderr line."""
    for text in (err, out):
        envelope = json_object(text)
        error = envelope.get("error") if envelope else None
        if isinstance(error, dict):
            return "exit %d (%s: %s)" % (rc, error.get("code"), clip(str(error.get("message"))))
    last = [ln for ln in err.splitlines() if ln.strip()]
    return "exit %d (%s)" % (rc, clip(last[-1]) if last else "no output")


def _result(out: str) -> dict | None:
    payload = json_object(out)
    result = payload.get("result") if payload else None
    return result if isinstance(result, dict) else None


def judge_list(rc: int, out: str, err: str) -> str | None:
    """Why a `tools/list` leg does not hold, or None: it exits 0 and lists `machine_list`."""
    if rc != 0:
        return error_text(rc, out, err)
    result = _result(out)
    tools = result.get("tools") if result else None
    if not isinstance(tools, list) or not tools:
        return "the answer lists no tools"
    names = {t.get("name") for t in tools if isinstance(t, dict)}
    if TOOL not in names:
        return "%s is not among the %d tools listed" % (TOOL, len(tools))
    return None


def judge_call(rc: int, out: str, err: str) -> str | None:
    """Why a `tools/call` leg does not hold, or None: it exits 0 and the result is not an error nor an ended grant."""
    if rc != 0:
        return error_text(rc, out, err)
    result = _result(out)
    if result is None:
        return "the answer carries no result"
    content = result.get("structuredContent")
    code = content.get("code") if isinstance(content, dict) else None
    if isinstance(code, str) and code.startswith(agp.GRANT_ENDED_PREFIX):
        return "the grant answered %s" % code
    if result.get("isError"):
        return "the tool answered an error (%s)" % (code or "without a code")
    return None


def judge_refused(rc: int, out: str, err: str) -> str | None:
    """Why the wrong-bearer control does not hold, or None: the Inspector exits 3 with `auth_required` and lists nothing."""
    if rc == 0:
        return "the Inspector listed tools under a wrong bearer (the Worker accepted it)"
    envelope = json_object(err)
    error = envelope.get("error") if envelope else None
    code = error.get("code") if isinstance(error, dict) else None
    if rc != EXIT_AUTH_REQUIRED or code != "auth_required":
        return "%s, expected exit %d (auth_required)" % (
            error_text(rc, out, err),
            EXIT_AUTH_REQUIRED,
        )
    if '"tools"' in out:
        return "the refused run printed a tool list"
    return None


JUDGES = {LIST: judge_list, CALL: judge_call, REFUSED: judge_refused}


def conformance(
    bench: agp.Bench,
    binary: pathlib.Path,
    run: Run = run_child,
    environ: Mapping[str, str] | None = None,
) -> None:
    """LB-inspector: one grant, every leg of `legs()` through the Inspector CLI, in order; the first leg that does not hold fails the run."""
    grant = bench.mint(bench.owner, "mcp-inspector")
    url = agp.mcp_url(bench.mcp.server, grant.grant_id)
    wrong = grant.bearer[:-1] + ("A" if not grant.bearer.endswith("A") else "B")
    held = 0
    with tempfile.TemporaryDirectory(prefix="mcp-inspector-") as tmp:
        env = inspector_env(os.environ if environ is None else environ, pathlib.Path(tmp))
        for leg in legs():
            bearer = wrong if leg.kind == REFUSED else grant.bearer
            config = write_inspector_config(pathlib.Path(tmp), url, bearer)
            rc, out, err = run(inspector_argv(binary, config, leg), env, INSPECTOR_TIMEOUT_S)
            out, err = scrub(out, grant.bearer, wrong), scrub(err, grant.bearer, wrong)
            why = JUDGES[leg.kind](rc, out, err)
            if why is not None:
                raise ProofError("%s: %s" % (leg.label, why))
            held += 1
            log.success("%s held" % leg.label)
    log.success(
        "the MCP Inspector %s ran %d legs against grant %s: both eras list and call %s, "
        "and a wrong bearer is refused"
        % (installed_version(binary) or "?", held, agp.cut(grant.grant_id), TOOL)
    )


# ── the load run ─────────────────────────────────────────────────────────


@dataclasses.dataclass(frozen=True)
class Sample:
    """One `tools/call`: the HTTP status (0 when nothing answered; the body then names the error type), the body and the wall time."""

    status: int
    body: str
    seconds: float


@dataclasses.dataclass(frozen=True)
class Answer:
    """Whether a sample was answered by the container: `ok`, and a label (`ok`, the container's error code, or why it failed)."""

    ok: bool
    label: str


Caller = Callable[[Grant, str, Mapping[str, object]], Sample]


def call_body(tool: str, arguments: Mapping[str, object], request_id: int) -> bytes:
    return json.dumps(
        {
            "jsonrpc": "2.0",
            "id": request_id,
            "method": "tools/call",
            "params": {"name": tool, "arguments": dict(arguments)},
        }
    ).encode()


class TimedMcp:
    """`tools/call` on the bench MCP Worker under a grant's bearer, timed. Safe to call from several threads."""

    def __init__(self, server: str, clock: Callable[[], float] = time.monotonic) -> None:
        self.server = server
        self.clock = clock
        self.sequence = itertools.count(1)

    def __call__(self, grant: Grant, tool: str, arguments: Mapping[str, object]) -> Sample:
        request = https.build_request(
            agp.mcp_url(self.server, grant.grant_id),
            data=call_body(tool, arguments, next(self.sequence)),
            method="POST",
            headers={
                "Authorization": "Bearer " + grant.bearer,
                "Content-Type": "application/json",
                "Accept": "application/json, text/event-stream",
            },
        )
        started = self.clock()
        try:
            with https.urlopen(request, timeout=HTTP_TIMEOUT_S) as resp:
                status, body = resp.status, resp.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as exc:
            with exc:
                try:
                    status, body = exc.code, exc.read().decode("utf-8", "replace")
                except (OSError, http.client.HTTPException) as read_error:
                    status, body = 0, type(read_error).__name__
        except (OSError, http.client.HTTPException) as exc:
            status, body = 0, type(exc).__name__
        return Sample(status, body, self.clock() - started)


def judge_answer(sample: Sample, *, strict: bool = False) -> Answer:
    """Whether the container answered SAMPLE. A tool result is an answer, and so is a tool error whose code is the container's own (a job that does not exist) unless STRICT, which asks for a result that is not an error (the read tool's calls). An HTTP error, a JSON-RPC error, an ended grant, a rate limit and a Worker-layer code are never an answer."""
    if sample.status == 0:
        return Answer(False, "no answer (%s)" % sample.body)
    if sample.status != HTTP_OK:
        return Answer(False, "HTTP %d" % sample.status)
    message = agp._message(sample.body)
    if not isinstance(message, dict):
        return Answer(False, "an unreadable answer")
    if "error" in message:
        error = message.get("error")
        return Answer(
            False, "JSON-RPC error %s" % (error.get("code") if isinstance(error, dict) else error)
        )
    result = message.get("result")
    if not isinstance(result, dict):
        return Answer(False, "no result")
    content = result.get("structuredContent")
    code = content.get("code") if isinstance(content, dict) else None
    if not result.get("isError"):
        return Answer(True, "ok")
    if not isinstance(code, str) or not code:
        return Answer(False, "a tool error without a code")
    if strict or code in WORKER_CODES or code.startswith(CODE_PREFIX):
        return Answer(False, code)
    return Answer(True, code)


def _strict(sample: Sample) -> Answer:
    return judge_answer(sample, strict=True)


def percentile(values: Sequence[float], pct: float) -> float:
    """The nearest-rank PCT-th percentile of VALUES (non-empty)."""
    ordered = sorted(values)
    return ordered[max(1, math.ceil(pct / 100 * len(ordered))) - 1]


@dataclasses.dataclass
class Report:
    """The figures of one load run."""

    grants: int
    idle_s: int
    interval_s: int
    cold: Sample
    warm: list[Sample]
    polls: list[tuple[int, Sample]]


def run_load(
    bench: agp.Bench,
    mcp: Caller,
    *,
    grants: int = GRANTS,
    rounds: int = POLL_ROUNDS,
    interval_s: int = POLL_INTERVAL_S,
    warm_calls: int = WARM_CALLS,
    idle_s: int = IDLE_WAIT_S,
    clock: Callable[[], float] = time.monotonic,
) -> Report:
    """LB-load: mint GRANTS grants, idle, one cold call, WARM_CALLS warm calls, then ROUNDS polling rounds. Nothing is judged here; `judge_report` does that over the figures. Zero grants, rounds or warm calls is a refusal: a run that measured nothing proves nothing."""
    if min(grants, rounds, warm_calls, interval_s) < 1:
        raise ProofError(
            "the load run needs grants, rounds, warm calls and an interval of 1 or more", rc=2
        )
    held = [bench.mint(bench.owner, "mcp-load %d" % n) for n in range(grants)]
    log.step("leaving the executor idle for %d s, past its two-minute sleepAfter" % idle_s)
    bench.sleep(idle_s)
    first = held[0]
    cold = mcp(first, TOOL, {})
    warm = [mcp(first, TOOL, {}) for _ in range(warm_calls)]
    polls: list[tuple[int, Sample]] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=len(held)) as pool:
        for n in range(rounds):
            started = clock()
            samples = list(pool.map(lambda g: mcp(g, POLL_TOOL, POLL_ARGUMENTS), held))
            polls.extend((n, s) for s in samples)
            if n + 1 < rounds:
                bench.sleep(max(0.0, interval_s - (clock() - started)))
    return Report(grants, idle_s, interval_s, cold, warm, polls)


def _counts(labels: Sequence[str]) -> str:
    seen: dict[str, int] = {}
    for label in labels:
        seen[label] = seen.get(label, 0) + 1
    return ", ".join("%s x %d" % (k, v) for k, v in sorted(seen.items(), key=lambda kv: -kv[1]))


def _band(samples: Sequence[Sample]) -> str:
    times = [s.seconds for s in samples]
    return "p50 %.2f s, p95 %.2f s, max %.2f s" % (
        percentile(times, 50),
        percentile(times, 95),
        max(times),
    )


def report_lines(report: Report) -> list[str]:
    """The figures as the closing lines of the log; the receipt row keeps the last 20 lines of it, so these stay short and few."""
    cold = judge_answer(report.cold, strict=True)
    warm_failed = [a.label for a in map(_strict, report.warm) if not a.ok]
    answers = [judge_answer(s) for _, s in report.polls]
    failed = [a.label for a in answers if not a.ok]
    first = [s for n, s in report.polls if n == 0]
    later = [s for n, s in report.polls if n > 0]
    lines = [
        "cold start: the first %s call after %d s idle %s in %.2f s"
        % (
            TOOL,
            report.idle_s,
            "answered" if cold.ok else "failed (%s)" % cold.label,
            report.cold.seconds,
        ),
        "read tool %s: %d warm calls, %s, %d failed"
        % (TOOL, len(report.warm), _band(report.warm), len(warm_failed)),
        "polling %s: %d grants every %d s for %d rounds, %d calls, %d answered, %d failed"
        % (
            POLL_TOOL,
            report.grants,
            report.interval_s,
            len({n for n, _ in report.polls}),
            len(report.polls),
            len(report.polls) - len(failed),
            len(failed),
        ),
        "polling first round: %s" % _band(first),
    ]
    if later:
        lines.append("polling later rounds: %s" % _band(later))
    lines.append("poll answers: %s" % _counts([a.label for a in answers if a.ok]))
    if failed:
        lines.append("poll failures: %s" % _counts(failed))
    lines.append("note: " + CAP_NOTE % report.grants)
    return lines


def judge_report(report: Report) -> list[str]:
    """Why the run does not hold: one reason per broken expectation, empty when it holds."""
    why: list[str] = []
    cold = judge_answer(report.cold, strict=True)
    if not cold.ok:
        why.append("the cold-start call failed (%s)" % cold.label)
    elif report.cold.seconds > ATTACH_WINDOW_S:
        why.append(
            "the cold start took %.1f s, past the %d s attach window"
            % (report.cold.seconds, ATTACH_WINDOW_S)
        )
    warm_failed = [a.label for a in map(_strict, report.warm) if not a.ok]
    if warm_failed:
        why.append(
            "%d of %d warm calls failed (%s)"
            % (len(warm_failed), len(report.warm), _counts(warm_failed))
        )
    elif percentile([s.seconds for s in report.warm], 95) > ATTACH_WINDOW_S:
        why.append("the warm p95 is past the %d s attach window" % ATTACH_WINDOW_S)
    failed = [a.label for a in (judge_answer(s) for _, s in report.polls) if not a.ok]
    if failed:
        why.append("%d of %d polls failed (%s)" % (len(failed), len(report.polls), _counts(failed)))
    if not report.polls:
        why.append("no poll ran")
    return why


def load(bench: agp.Bench, mcp: Caller) -> None:
    report = run_load(bench, mcp)
    for line in report_lines(report):
        log.step(line)
    why = judge_report(report)
    if why:
        raise ProofError("; ".join(why))
    log.success("the load figures above hold the box's expectations")


# ── entry ────────────────────────────────────────────────────────────────


def _verb(verb: str, bench: agp.Bench, binary: pathlib.Path | None) -> None:
    if verb == "inspector":
        if binary is None:
            raise ProofError("the Inspector CLI was not located", rc=2)
        conformance(bench, binary)
        return
    load(bench, TimedMcp(bench.mcp.server))


def main(argv: Sequence[str] | None = None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if args and args[0] in ("-h", "--help"):
        print((__doc__ or "").strip())
        return 0
    bench = None
    rc = 0
    left: list[str] = []
    verb = args[0] if args else ""
    previous = {sig: signal.signal(sig, agp._terminated) for sig in agp.CAUGHT_SIGNALS}
    try:
        verb, region = parse_args(args)
        binary = locate_inspector(paths.repo_root()) if verb == "inspector" else None
        rebound = agp._reexec(args, region, module=SELF)
        if rebound is not None:
            return rebound
        bench = agp.open_bench(verb, region, os.environ)
        _verb(verb, bench, binary)
    except (ProofError, LoginError) as exc:
        log.error(str(exc))
        rc = exc.rc
    finally:
        for sig in agp.CAUGHT_SIGNALS:
            signal.signal(sig, signal.SIG_IGN)
        try:
            if bench is not None:
                left = bench.cleanup()
        finally:
            for sig, handler in previous.items():
                signal.signal(sig, handler)
    if left:
        log.error(
            "mcp %s: grant(s) %s may still be live on the %s bench: the revoke in the cleanup failed"
            % (verb, ", ".join(left), urlsplit(bench.mcp.server).netloc if bench else "?")
        )
        return rc or 1
    if rc:
        return rc
    log.success("mcp %s held on the %s bench" % (verb, region))
    return 0


if __name__ == "__main__":
    sys.exit(main())

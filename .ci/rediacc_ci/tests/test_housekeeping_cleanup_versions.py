"""Differential: `rediacc_ci.housekeeping.cleanup_versions` against its twin `.ci/scripts/housekeeping/cleanup-versions.sh` (2055 lines, 14 phases).

WHAT IS STUBBED, AND WHAT IS DELIBERATELY NOT.

STUBBED, on a prepended scratch PATH: `gh`, `curl`, `aws`, `sleep`. Those are every external effect this program has. `gh` and `aws` and `curl` are recording fakes: each logs its exact argv to `$FAKE_LOG` and answers from a per-case fixture, so the CALL LOG is a first-class artifact of every case and is compared byte for byte alongside the two output streams. Without them a single
test run would delete releases, tags, GHCR versions, deployments, Pages deployments, Workers, D1 databases, Turnstile widgets, R2 objects, branches, workflow runs, artifacts and caches from the real `rediacc` org. `sleep` is stubbed because `retry_with_backoff 3 2` otherwise costs six real seconds per failing delete and resolves through PATH on both sides, so one no-op answers for
both.

NOT STUBBED: `date`, `jq`, `sort`, `grep`. The port EXECUTES `date` and `sort`
with the twin's argv, and the fake `gh` runs the REAL `jq` to apply whatever
`--jq` filter it was handed -- so the bytes both sides receive from `gh` come out of the same jq the twin would have used, and the port's own jq reimplementations are checked against that binary directly in `test_jq_filters_agree_with_the_real_jq`.

THE CALL LOG IS THE PRIMARY ARTIFACT. Almost every hazard in this program is a call that should or should not have been made: a dry run that deletes, a phase that fails open and issues no calls at all, a retry that fires three times instead of once, a `record_delete` that never happens. Text alone would miss all of them, and several of the cases below assert on the log while the
two output streams are identically empty.

TIME IS NOT PINNED, AND THE FIXTURES ARE BUILT AROUND THAT. The two sides run seconds apart and each calls `date -u +%s` for itself, so every fixture timestamp is placed FAR from a decision boundary (days, or half-hours where the twin prints hours). `test_the_two_sides_agree_on_ages_that_are_not_near_a_ boundary` is the control that this discipline is actually being followed.

K=5 LEDGER: the ledger (deleted in commit:936280cd35), recorded in a
disposable scratch git repository outside this checkout.
"""

from __future__ import annotations

import ast
import base64
import datetime
import inspect
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile

import pytest

from rediacc_ci import paths
from rediacc_ci.core import bash_dialect, ghx
from rediacc_ci.deploy import preview_name
from rediacc_ci.housekeeping import cleanup_versions as cv
from rediacc_ci.tests import differential as diff
from rediacc_ci.well_known import CF_API_BASE, GH_REPO, RELEASES_BUCKET, RENET_REPO

ROOT = paths.repo_root()
TWIN_REL = ".ci/scripts/housekeeping/cleanup-versions.sh"
TWIN = ROOT / TWIN_REL
PORT = pathlib.Path(cv.__file__).resolve()
BASH = shutil.which("bash") or "/bin/bash"
JQ = shutil.which("jq")

# Throwaway values. They authenticate nowhere, and the fakes never leave the machine, but they are pinned so that a leaked real `gh` would be using a token that cannot possibly work.
GH_TOKEN = "fixture-gh-token"
CF_TOKEN = "fixture-cf-token"
CF_ACCOUNT = "fixture-account"
CLOUDFLARE_R2_ENDPOINT = "https://fixture.r2.example/"

# The 14 phases, in `run_all_phases` order. Used by the coverage control at the bottom of this file, which fails if a phase gains no case.
PHASES = (
    "cleanup_releases",
    "cleanup_tags",
    "cleanup_packages",
    "cleanup_deployments",
    "cleanup_cf_pages",
    "cleanup_preview_workers",
    "cleanup_environments",
    "cleanup_d1_databases",
    "cleanup_orphan_turnstile_widgets",
    "cleanup_r2",
    "cleanup_stale_branches",
    "cleanup_workflow_runs",
    "cleanup_workflow_artifacts",
    "cleanup_actions_cache",
)

# NO MODULE-LEVEL GROUP SINCE 2026-10-05 (agent/plans/PLAN-prepush-full-cpu.md PF17). The module used to declare `XDIST_GROUP = "housekeeping-cleanup-versions"`, pinning all of its tests (about 127 s) to one worker, because the floor test read a module-global accumulator that the cases filled in, and a worker only sees the cases that landed on it (it was red at `-n 4` and above). The floor test now reads this file's own source instead, so it does not depend on which worker ran what, and every item distributes freely.


# --------------------------------------------------------------------------- The recording fakes ---------------------------------------------------------------------------

_FAKE_HEAD = '''#!/usr/bin/env python3
"""A recording fake. Logs argv, answers from $FAKE_FIXTURE, never leaves the box."""
import json
import os
import subprocess
import sys

NAME = os.path.basename(sys.argv[0])
ARGV = sys.argv[1:]
if NAME == "curl" and "-K" in ARGV:
    # The port hands the token header to curl as a `-K -` config on stdin (rediacc_ci.core.curl_stdin); record the request curl acts on.
    sys.path.insert(0, "@CI_DIR@")
    from rediacc_ci.core.curl_stdin import argv_with_config

    ARGV = argv_with_config(ARGV, sys.stdin.read())

with open(os.environ["FAKE_LOG"], "a", encoding="utf-8") as fh:
    fh.write(NAME + "\\t" + "\\t".join(ARGV) + "\\n")
# The `call:` prefix is what the shadow gate ledger scopes its --finding-re to.
# Without it every line this program prints is a log_step/log_info, which the
# comparator classifies as CHATTER before any message regex can see it, and
# every ledger row reads VACUOUS_BOTH_EMPTY.
sys.stderr.write("call: " + NAME + " " + " ".join(ARGV) + "\\n")
sys.stderr.flush()

with open(os.environ["FAKE_FIXTURE"], encoding="utf-8") as fh:
    FIXTURE = json.load(fh)

JOINED = " ".join(ARGV)


def answer(bucket):
    # `unless_logged`: the rule stops matching once an EARLIER call carrying that needle is in the log (this call's own line is the last one), which lets a fixture answer "still present" before a delete and "gone" after it.
    with open(os.environ["FAKE_LOG"], encoding="utf-8") as fh:
        earlier = "\\n".join(fh.read().splitlines()[:-1])
    for rule in FIXTURE.get(bucket, []):
        if rule.get("unless_logged") and rule["unless_logged"] in earlier:
            continue
        if all(needle in JOINED for needle in rule["match"]):
            return rule
    return FIXTURE.get(bucket + "_default", {"rc": 1})


def emit(rule):
    rc = rule.get("rc", 0)
    text = rule.get("raw")
    if text is None and "json" in rule:
        text = json.dumps(rule["json"])
    if text is None:
        text = ""
    if rc == 0 and "--jq" in ARGV:
        # gh applies `--jq` itself, with its own jq. The fake uses the real one,
        # so both sides receive bytes a real gh could have produced.
        proc = subprocess.run(
            ["jq", "-r", ARGV[ARGV.index("--jq") + 1]],
            input=text.encode("utf-8"),
            stdout=subprocess.PIPE,
            check=False,
        )
        sys.stdout.buffer.write(proc.stdout)
        sys.stdout.flush()
        sys.stderr.write(rule.get("stderr", ""))
        sys.exit(proc.returncode)
    sys.stdout.write(text)
    sys.stdout.flush()
    sys.stderr.write(rule.get("stderr", ""))
    sys.exit(rc)
'''.replace("@CI_DIR@", str(ROOT / ".ci"))

FAKE_GH = (
    _FAKE_HEAD
    + """
emit(answer("gh"))
"""
)

FAKE_CURL = (
    _FAKE_HEAD
    + """
emit(answer("curl"))
"""
)

# THE PREFIX LISTINGS. The port lists with `aws s3api list-objects-v2 --bucket B --prefix P [--delimiter /]` (no `--query`), where the frozen twin ran `aws s3 ls s3://B/P [--recursive]`. The twin's goldens are keyed by the fixture, so the fixtures keep their `s3 ls` rules, and this fake answers the new call from them: it rebuilds the twin's argv for rule matching, ignores the matched rule's status (the twin discarded it with `|| true`) and turns the `s3 ls` text into the JSON `list-objects-v2` prints. A case that needs the NEW behaviour (an empty prefix, a 403, several pages) puts rules under the fixture key `aws_list`, matched against the new argv and emitted verbatim, which wins.
FAKE_AWS = (
    _FAKE_HEAD
    + """
def s3_ls_text_as_json(text, prefix, recursive):
    base = prefix[: prefix.rfind("/") + 1]
    prefixes, contents = [], []
    for line in text.splitlines():
        fields = line.split()
        if len(fields) >= 2 and fields[0] == "PRE":
            prefixes.append({"Prefix": base + fields[1]})
        elif len(fields) >= 4:
            key = fields[3]
            if not recursive and not key.startswith(base):
                key = base + key
            contents.append(
                {
                    "Key": key,
                    "LastModified": fields[0] + "T" + fields[1] + "+00:00",
                    "Size": int(fields[2]),
                }
            )
    doc = {}
    if prefixes:
        doc["CommonPrefixes"] = prefixes
    if contents:
        doc["Contents"] = contents
    return json.dumps(doc) if doc else ""


if ARGV[:2] == ["s3api", "list-objects-v2"] and "--query" not in ARGV:
    for entry in FIXTURE.get("aws_list", []):
        if all(needle in JOINED for needle in entry["match"]):
            emit(entry)
    bucket = ARGV[ARGV.index("--bucket") + 1]
    prefix = ARGV[ARGV.index("--prefix") + 1]
    recursive = "--delimiter" not in ARGV
    twin_argv = ["s3", "ls", "s3://%s/%s" % (bucket, prefix)]
    if recursive:
        twin_argv.append("--recursive")
    twin_argv += ["--endpoint-url", ARGV[ARGV.index("--endpoint-url") + 1]]
    JOINED = " ".join(twin_argv)
    rule = answer("aws")
    emit({"rc": 0, "raw": s3_ls_text_as_json(rule.get("raw") or "", prefix, recursive)})

emit(answer("aws"))
"""
)

FAKE_SLEEP = '''#!/usr/bin/env python3
"""`sleep`, recorded and instant. See the module docstring."""
import os
import sys

with open(os.environ["FAKE_LOG"], "a", encoding="utf-8") as fh:
    fh.write("sleep\\t" + "\\t".join(sys.argv[1:]) + "\\n")
sys.exit(0)
'''

FAKES = {"gh": FAKE_GH, "curl": FAKE_CURL, "aws": FAKE_AWS, "sleep": FAKE_SLEEP}

# What the twin needs on PATH before it can speak at all. `tr` is here because `parse_args` -> `to_upper` forks it once PER FLAG (common.sh:302); without it the twin dies at 127 before any validation runs.
CURATED = ("dirname", "uname", "tr", "sed", "date", "cat", "sort", "head", "grep", "awk", "env")


def _stub_bin(base: pathlib.Path, *, drop: tuple[str, ...] = ()) -> str:
    """The fakes, prepended to the real PATH -- or a curated PATH when a case needs a tool to be ABSENT (the `require_cmd` cases)."""
    stub = base / "bin"
    stub.mkdir(exist_ok=True)
    for name, body in FAKES.items():
        if name in drop:
            continue
        fake = stub / name
        fake.write_text(body, encoding="utf-8")
        fake.chmod(0o755)
    if not drop:
        return "%s:%s" % (stub, os.environ.get("PATH", "/usr/bin:/bin"))
    for name in (*CURATED, "jq", "python3"):
        if name in drop:
            continue
        real = shutil.which(name)
        assert real is not None, "%s is not on PATH; neither side can start" % name
        target = stub / name
        if not target.exists():
            target.symlink_to(real)
    return str(stub)


# The python driver, which is `source cleanup-versions.sh <args>; <phase>` with the words swapped. It exists so that ONE phase can be driven in isolation on the port exactly as the twin's own comment says a test drives one on the twin.
DRIVER = """
import sys
from rediacc_ci.core import common
from rediacc_ci.housekeeping import cleanup_versions as cv

phase = sys.argv[1]
try:
    housekeeping = cv.Housekeeping(sys.argv[2:])
except common.RefusalError as exc:
    exc.report()
    sys.exit(exc.code)
try:
    code = housekeeping.run_phase(phase)
except cv.ExpansionAbortError:
    # bash resumes at the next TOP-LEVEL command after an expansion unwind;
    # `source x; <phase>` has none, so the shell ends with the failed
    # expansion's status. See ExpansionAbort in the port.
    code = 1
sys.exit(code)
"""


def _write_fixture(base: pathlib.Path, fixture: dict) -> pathlib.Path:
    path = base / "fixture.json"
    path.write_text(json.dumps(fixture), encoding="utf-8")
    return path


# A timestamp in a fixture or an argv moves with the wall clock (`ago(...)`), and the golden key hashes its parts, so the instants are masked out of the KEY only. Every fixture is built far from a decision boundary (see the module docstring), so the recorded answer does not depend on the instant.
_INSTANT_RE = re.compile(r"\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d(?:Z|\.\d+Z)?")
_EPOCH_RE = re.compile(r"\b1[5-9]\d{8}\b")


def _mask_instants(text: str) -> str:
    """A fixture instant echoed into a stream or a call line (`Would delete: 5 (pr-9, 2026-10-07T02:02:56Z)`) moves with the wall clock, so it is folded to `<TS>` on BOTH sides of every comparison and in the recording itself."""
    return _INSTANT_RE.sub("<TS>", text)


def _assert_instants_come_from_the_inputs(
    result: tuple[int, bytes, bytes, list[str]], fixture_text: str, argv: list[str], env_text: str
) -> None:
    """Masking folds every instant to `<TS>` on both sides, so a port that echoed the wrong instant (a wrong field, a wrong cutoff) would still equal the golden. Every instant the PORT prints must therefore be one the case supplied, verbatim (review 58aaa160.7)."""
    _code, out, err, calls = result
    supplied = set(_INSTANT_RE.findall(fixture_text + " " + " ".join(argv) + " " + env_text))
    printed = out.decode("utf-8") + "\n" + err.decode("utf-8") + "\n" + "\n".join(calls)
    strangers = sorted(set(_INSTANT_RE.findall(printed)) - supplied)
    assert not strangers, "the port printed instants no input supplied: %r" % strangers


def _mask_result(
    result: tuple[int, bytes, bytes, list[str]],
) -> tuple[int, bytes, bytes, list[str]]:
    code, out, err, calls = result
    return (
        code,
        _mask_instants(out.decode("utf-8")).encode("utf-8"),
        _mask_instants(err.decode("utf-8")).encode("utf-8"),
        [_mask_instants(c) for c in calls],
    )


def _stable(value: object) -> str:
    text = json.dumps(value, sort_keys=True, default=str)
    return _EPOCH_RE.sub("<EPOCH>", _INSTANT_RE.sub("<TS>", text))


# The `port_delta` of the `sides` call in flight, so a re-record from the port (`regolden --source port`) records the answer a case compares, delta removed, and not the raw port output.
_RECORD_DELTA: list = []


def _run(
    side: str,
    phase: str,
    argv: tuple[str, ...],
    fixture: dict,
    extra_env: dict,
    base: pathlib.Path,
) -> tuple[int, bytes, bytes, list[str]]:
    """The twin's answer comes from its golden (`twin_tuple`); the port runs live."""
    if side != "bash":
        env_text = json.dumps(extra_env, sort_keys=True)
        raw = _run_live(side, phase, argv, fixture, extra_env, base)
        _assert_instants_come_from_the_inputs(raw, json.dumps(fixture), list(argv), env_text)
        return _mask_result(raw)
    parts = [phase, _stable(list(argv)), _stable(fixture), _stable(extra_env)]

    def live() -> tuple[int, str, str, list[str]]:
        code, out, err, calls = _mask_result(
            _run_live(side, phase, argv, fixture, dict(extra_env), base)
        )
        return code, out.decode("utf-8"), err.decode("utf-8"), calls

    def port() -> tuple[int, str, str, list[str]]:
        # The re-record seam (`regolden --source port`): the port's own answer, for a Rule-T change after the twin is gone.
        code, out, err, calls = _mask_result(
            _run_live("python", phase, argv, fixture, dict(extra_env), base)
        )
        answer = (code, out, err, [_listing_call_as_s3_ls(c) for c in calls])
        if _RECORD_DELTA:
            answer = _RECORD_DELTA[-1](answer)
        return answer[0], answer[1].decode("utf-8"), answer[2].decode("utf-8"), answer[3]

    code, out, err, calls = diff.twin_tuple(TWIN_REL, parts, live, port=port, work=(base.parent,))
    return _mask_result((code, out.encode("utf-8"), err.encode("utf-8"), calls))


# THE CONTRACT FLOOR IS THE FIXTURE'S, NEVER THE REPOSITORY'S. Phase 8d prints the floor `rsv.pre_contract_floor` computes, and its ratchet candidate is `<root>/.ci/config/release-contract-floor.txt`. The twin's goldens were recorded while the repository's file read this value; every release advances that file (v1.3.1 -> v1.3.2 with c1775da51 reddened 14 cases on 2026-10-11, as v1.2.21 -> v1.2.22 had on 2026-09-30), so a case that read the real file judged the release chain's progress rather than the port.
# The port runs with `REDIACC_CI_ROOT` at its own fixture directory, which holds its own copy of the file at this value, so the floor comes through the port's real candidate search, from a root the test owns. A case that sets `RSV_FLOOR_FILE` or `RSV_GRANDFATHER_BEFORE` still overrides it, as the library documents.
FIXTURE_CONTRACT_FLOOR = "v1.3.1"


def _fixture_root(base: pathlib.Path) -> pathlib.Path:
    """`base` as a repository root for the port: `.ci/config/release-contract-floor.txt` pinned to `FIXTURE_CONTRACT_FLOOR`."""
    floor = base / ".ci" / "config" / "release-contract-floor.txt"
    floor.parent.mkdir(parents=True, exist_ok=True)
    floor.write_text(FIXTURE_CONTRACT_FLOOR + "\n", encoding="utf-8")
    return base


def _run_live(
    side: str,
    phase: str,
    argv: tuple[str, ...],
    fixture: dict,
    extra_env: dict,
    base: pathlib.Path,
) -> tuple[int, bytes, bytes, list[str]]:
    log = base / "calls.log"
    log.write_text("", encoding="utf-8")
    drop = tuple(x for x in extra_env.pop("_drop", "").split(",") if x)
    env = {
        "PATH": _stub_bin(base, drop=drop),
        "HOME": str(base),
        "LC_ALL": "C",
        "LANG": "C",
        "TZ": "UTC",
        "PYTHONPATH": str(ROOT / ".ci"),
        "PYTHONDONTWRITEBYTECODE": "1",
        "FAKE_LOG": str(log),
        "FAKE_FIXTURE": str(_write_fixture(base, fixture)),
        "GH_TOKEN": GH_TOKEN,
        "REDIACC_CI_ROOT": str(_fixture_root(base)),
    }
    for key, value in list(extra_env.items()):
        # An EMPTY value means UNSET, because half the twin's branches are
        # `[[ -z "${X:-}" ]]` and `env["X"] = ""` cannot express the difference.
        if value == "":
            env.pop(key, None)
            extra_env.pop(key)
    env.update(extra_env)

    if side == "bash":
        script = 'source "%s" "$@"; %s' % (TWIN, phase)
        command = [BASH, "-c", script, "bash", *argv]
    else:
        command = [sys.executable, "-c", DRIVER, phase, *argv]

    proc = subprocess.run(
        command, capture_output=True, env=env, check=False, cwd=str(base), timeout=300
    )
    calls = [line for line in log.read_text(encoding="utf-8").splitlines() if line]
    return proc.returncode, proc.stdout, proc.stderr, calls


def _listing_call_as_s3_ls(call: str) -> str:
    """The port's `aws s3api list-objects-v2 --bucket B --prefix P [--delimiter /] --endpoint-url E --output json` is the twin's `aws s3 ls s3://B/P [--recursive] --endpoint-url E`; every other call line is returned unchanged."""
    parts = call.split("\t")
    if parts[:3] != ["aws", "s3api", "list-objects-v2"] or "--query" in parts:
        return call
    bucket = parts[parts.index("--bucket") + 1]
    prefix = parts[parts.index("--prefix") + 1]
    endpoint = parts[parts.index("--endpoint-url") + 1]
    out = ["aws", "s3", "ls", "s3://%s/%s" % (bucket, prefix)]
    if "--delimiter" not in parts:
        out.append("--recursive")
    return "\t".join([*out, "--endpoint-url", endpoint])


def sides(
    phase: str,
    *,
    argv: tuple[str, ...] = (),
    fixture: dict | None = None,
    env: dict | None = None,
    port_delta=None,
) -> tuple[int, bytes, bytes, list[str]]:
    """Run BOTH implementations over the same fakes and assert byte equality.

    Returns the (shared) result so a case can go on to assert what the shared behaviour actually was -- which is the half that stops two identically wrong implementations from passing.

    `port_delta` maps the PORT's result before the comparison, for a phase that carries a known intentional delta (Phase 10's `_phase_10_delta`): only that delta's shape is removed, so everything else stays byte-compared.
    """
    fixture = fixture or {}
    results = []
    _RECORD_DELTA[:] = [port_delta] if port_delta is not None else []
    with tempfile.TemporaryDirectory() as td:
        for side in ("bash", "python"):
            base = pathlib.Path(td) / side
            base.mkdir(parents=True)
            results.append(_run(side, phase, argv, fixture, dict(env or {}), base))
    old, new = results
    new = (new[0], new[1], new[2], [_listing_call_as_s3_ls(c) for c in new[3]])
    if port_delta is not None:
        new = port_delta(new)
    assert new[0] == old[0], "%s: exit diverged: twin %r port %r\n twin err: %s\n port err: %s" % (
        phase,
        old[0],
        new[0],
        old[2].decode("utf-8", "replace"),
        new[2].decode("utf-8", "replace"),
    )
    assert new[1] == old[1], "%s: STDOUT diverged:\n twin: %r\n port: %r" % (
        phase,
        old[1],
        new[1],
    )
    assert new[2] == old[2], "%s: STDERR diverged:\n twin: %s\n port: %s" % (
        phase,
        old[2].decode("utf-8", "replace"),
        new[2].decode("utf-8", "replace"),
    )
    assert new[3] == old[3], "%s: CALL LOG diverged:\n twin: %s\n port: %s" % (
        phase,
        "\n".join(old[3]),
        "\n".join(new[3]),
    )
    return old


def rule(
    *match: str, json_body=None, raw=None, rc: int = 0, stderr: str = "", unless_logged: str = ""
) -> dict:
    """One fixture rule: every `match` substring must appear in the joined argv; `unless_logged` retires it once an earlier call carried that needle."""
    out: dict = {"match": list(match), "rc": rc}
    if unless_logged:
        out["unless_logged"] = unless_logged
    if json_body is not None:
        out["json"] = json_body
    if raw is not None:
        out["raw"] = raw
    if stderr:
        out["stderr"] = stderr
    return out


def cf_env(**overrides: str) -> dict:
    """The environment every Cloudflare phase needs before it will do anything."""
    env = {"CLOUDFLARE_API_TOKEN": CF_TOKEN, "CLOUDFLARE_ACCOUNT_ID": CF_ACCOUNT}
    env.update(overrides)
    return env


# What `aws s3api head-object` really prints for an absent key: exit 254 and a 404 on stderr, the one failure `rsv.sentinel_exists` reads as NO.
HEAD_404 = rule(
    "head-object",
    rc=254,
    stderr="An error occurred (404) when calling the HeadObject operation: Not Found\n",
)

# `cli/stable/manifest.json`, which Phases 1 and 2 read (once, lazily) for the retention contract's `in_walk` hold. A stable NEWER than every fixture version, so no fixture tag is a promotion candidate and each case keeps the meaning it was written for; the in_walk cases set their own.
STABLE_RULE = rule("cp", "cli/stable/manifest.json", raw='{"version":"99.99.99"}')


def _stable_read(call: str) -> bool:
    return call.startswith("aws\ts3\tcp\t") and "/cli/stable/manifest.json\t" in call


def _phase_8_wording_delta(err: bytes) -> bytes:
    """Dry-run summaries of Phase 8 say "would" (worklist #24dbb239); the twin says deleted/aborted."""
    err = re.sub(
        rb"(  8[abdf]: (?:processed \d+ format dirs, )?)would delete ", rb"\g<1>deleted ", err
    )
    return err.replace(b"  8e: would abort ", b"  8e: aborted ")


def _lifetime_delta(seen: list):
    """`port_delta` for the release-tag lifetime fix (worklist #a5a1f981, Rule T).

    The port makes `aws s3api head-object` calls the twin never makes (Phases 1, 2 and 8d ask R2 for a release's sentinel before deleting its tag or prefix), and one read of `cli/stable/manifest.json` (Phases 1 and 2, the retention contract's `in_walk` bound), and its Phase 1 and Phase 2 dry runs count what they name (HAZARD 2 repaired). Exactly those two shapes are removed from the PORT's result before the byte comparison; everything else stays compared. The raw port result is appended to `seen` first, so a case asserts on what the port really did.
    """

    def mapper(result: tuple[int, bytes, bytes, list[str]]) -> tuple[int, bytes, bytes, list[str]]:
        seen.append(result)
        code, out, err, calls = result
        calls = [
            c
            for c in calls
            if not c.startswith("aws\ts3api\thead-object\t") and not _stable_read(c)
        ]
        err = re.sub(
            rb"(Releases: would delete |Tags \([^)]*\): would delete )[0-9]+", rb"\g<1>0", err
        )
        err = _phase_8_wording_delta(err)
        return code, out, err, calls

    return mapper


def sides_lifetime(
    phase: str,
    *,
    argv: tuple[str, ...] = (),
    fixture: dict | None = None,
    env: dict | None = None,
) -> tuple[tuple[int, bytes, bytes, list[str]], tuple[int, bytes, bytes, list[str]]]:
    """`sides` under `_lifetime_delta`, with R2 credentials set: (twin result, raw port result)."""
    seen: list = []
    twin = sides(
        phase,
        argv=argv,
        fixture=fixture,
        env=dict(R2_ENV, **(env or {})),
        port_delta=_lifetime_delta(seen),
    )
    return twin, seen[0]


def ago(days: float) -> str:
    """An RFC3339 timestamp `days` in the past, deliberately off any boundary.

    Called with halves (`ago(30.5)`) so that the whole-day figure the twin prints is the same on both sides even though they compute it seconds apart.
    """
    when = datetime.datetime.now(datetime.UTC) - datetime.timedelta(days=days)
    return when.strftime("%Y-%m-%dT%H:%M:%SZ")


def s3_ago(days: float) -> str:
    """`aws s3 ls` prints `YYYY-MM-DD HH:MM:SS` in two whitespace fields."""
    when = datetime.datetime.now(datetime.UTC) - datetime.timedelta(days=days)
    return when.strftime("%Y-%m-%d %H:%M:%S")


def calls_of(calls: list[str], tool: str) -> list[list[str]]:
    """The argv of every recorded call to one tool."""
    return [line.split("\t")[1:] for line in calls if line.split("\t")[0] == tool]


# --------------------------------------------------------------------------- CONTROLS. A fake that is not reached proves nothing, and a differential that cannot fail proves less. ---------------------------------------------------------------------------


def test_the_port_exists_where_this_file_says_it_does() -> None:
    assert PORT.is_file(), PORT
    assert os.access(PORT, os.X_OK), "%s is not executable" % PORT


def test_neither_side_can_reach_a_real_gh_curl_aws_or_sleep() -> None:
    with tempfile.TemporaryDirectory() as td:
        base = pathlib.Path(td)
        path = _stub_bin(base)
        for name in FAKES:
            assert shutil.which(name, path=path) == str(base / "bin" / name), name
        # And the tools BOTH sides execute for real must still be the real ones.
        for real in ("jq", "date", "sort", "grep", "awk"):
            found = shutil.which(real, path=path)
            assert found is not None, real
            assert not found.startswith(str(base)), real


def test_the_fake_gh_is_actually_reached_and_records_its_argv() -> None:
    """The control for every case below: if the fake were not on PATH, a phase
    with no findings would look exactly like a phase that was never called."""
    result = sides(
        "cleanup_releases",
        argv=("--dry-run",),
        fixture={"gh": [rule("release", "list", json_body=[])]},
    )
    assert calls_of(result[3], "gh") == [
        [
            "release",
            "list",
            "--repo",
            GH_REPO,
            "--limit",
            "200",
            "--json",
            "tagName,createdAt,isDraft,isPrerelease",
            "--jq",
            "sort_by(.createdAt) | reverse",
        ]
    ]
    assert b"Releases: would delete 0 of 0" in result[2]


def test_the_differential_can_fail() -> None:
    """A comparison that cannot go red is not evidence. Two DIFFERENT fixtures through the same comparison must be distinguishable."""
    quiet = sides(
        "cleanup_releases",
        argv=("--dry-run",),
        fixture={"gh": [rule("release", "list", json_body=[])]},
    )
    loud, _port = sides_lifetime(
        "cleanup_releases",
        argv=("--dry-run", "--versions", "0", "--days", "1"),
        fixture={
            "gh": [
                rule("release", "list", json_body=[{"tagName": "v9.9.9", "createdAt": ago(400)}])
            ],
            "aws": [STABLE_RULE],
        },
    )
    assert quiet[2] != loud[2]
    assert b"[DRY-RUN] Would delete release: v9.9.9" in loud[2]


# --------------------------------------------------------------------------- THE PURE HALVES, driven against the real binaries they stand for. ---------------------------------------------------------------------------


def _bash_arith(word: str, other: str = "0") -> tuple[int, str]:
    """What the real bash makes of `[[ <other> -lt <word> ]]`. (status, stderr)."""
    proc = subprocess.run(
        [
            BASH,
            "-c",
            'set -euo pipefail; if [[ "$1" -lt "$2" ]]; then exit 0; else exit 1; fi',
            "bash",
            other,
            word,
        ],
        capture_output=True,
        check=False,
        text=True,
    )
    return proc.returncode, proc.stderr


@pytest.mark.parametrize(
    "word",
    ["0", "1", "10", "010", "0x10", "007", "-5", "+5", "", "  7  ", "2#101", "16#ff"],
)
def test_arith_agrees_with_bash_on_words_bash_accepts(word: str) -> None:
    """The octal rule is the one that decides how many versions are KEPT."""
    status, stderr = _bash_arith(word, "9")
    assert stderr == "", "bash refused %r: %s" % (word, stderr)
    assert (cv.arith("9") < cv.arith(word)) == (status == 0), word


@pytest.mark.parametrize("word", ["08", "09", "1x", "0b1", "1.5"])
def test_bash_refuses_08_and_returns_false_without_aborting(word: str) -> None:
    """A refused word is FALSE plus a diagnostic, not a dead script.

    This is the control behind `arith_cmp`: the port must take the same branch, and the module docstring names the message text as the one divergence.
    """
    status, stderr = _bash_arith(word, "0")
    assert status == 1, word
    assert "error token" in stderr or "syntax error" in stderr, (word, stderr)
    assert cv.arith_cmp("0", "lt", word) is False, word


def _jq(filter_text: str, payload: str, *flags: str) -> str:
    proc = subprocess.run(
        ["jq", *flags, filter_text],
        input=payload.encode("utf-8"),
        capture_output=True,
        check=False,
    )
    assert proc.returncode == 0, (filter_text, payload, proc.stderr)
    return proc.stdout.decode("utf-8")


# The corpus every filter is checked over. Deliberately includes the empty array, a null key, a missing key and a tie, because those are the four shapes a hand-written reimplementation gets wrong.
_CORPUS = [
    [],
    [{"a": "2026-01-01", "id": "x"}],
    [{"a": "2026-01-02", "id": "b"}, {"a": "2026-01-01", "id": "a"}],
    [{"a": "2026-01-01", "id": "b"}, {"a": "2026-01-01", "id": "a"}],
    [{"a": None, "id": "n"}, {"a": "2026-01-01", "id": "a"}],
    [{"id": "missing"}, {"a": "2026-01-01", "id": "a"}],
    [{"a": 3, "id": "three"}, {"a": "s", "id": "str"}, {"a": True, "id": "t"}],
]


@pytest.mark.skipif(JQ is None, reason="jq is not installed; the filters cannot be checked")
@pytest.mark.parametrize("payload", _CORPUS)
def test_jq_filters_agree_with_the_real_jq(payload: list) -> None:
    """Every jq filter the port reimplements, against the binary it replaces.

    `sort_by` is the interesting one, and the tie case in the corpus above is why: the port's first version broke ties on the whole element (which is what jq's `_sort_by_impl(map([f]))` reads like) and this test caught it. jq's sort is STABLE on the key alone.
    """
    text = json.dumps(payload)

    assert cv.jq_sort_by(payload, lambda d: d.get("a")) == json.loads(_jq("sort_by(.a)", text))
    assert list(reversed(cv.jq_sort_by(payload, lambda d: d.get("a")))) == json.loads(
        _jq("sort_by(.a) | reverse", text)
    )
    assert cv.jq_group_by(payload, lambda d: d.get("a")) == json.loads(_jq("group_by(.a)", text))
    assert cv.jq_unique([d.get("a") for d in payload]) == json.loads(_jq("[.[].a] | unique", text))
    assert cv.length_text(text) == _jq("length", text).rstrip("\n")
    assert cv.jq_flatten([payload, payload]) == json.loads(
        _jq("flatten", json.dumps([payload, payload]))
    )
    assert cv.jq_add([payload, payload]) == json.loads(_jq("add", json.dumps([payload, payload])))
    for entry in payload:
        assert cv.jq_text(entry.get("a")) == _jq(".a", json.dumps(entry), "-r").rstrip("\n")


@pytest.mark.skipif(JQ is None, reason="jq is not installed")
def test_the_empty_stream_is_not_a_zero() -> None:
    """`echo "" | jq 'length'` exits 0 and prints NOTHING, so `total` is the empty string and every later `-eq 0` reads it as zero. A port that answered "0" would print `Found 0 releases` where the twin prints `Found releases`."""
    proc = subprocess.run(["jq", "length"], input=b"\n", capture_output=True, check=False)
    assert proc.returncode == 0
    assert proc.stdout == b""
    assert cv.length_text("") == ""
    assert cv.arith_cmp(cv.length_text(""), "eq", 0) is True


@pytest.mark.skipif(JQ is None, reason="jq is not installed")
def test_a_multi_page_blob_is_a_stream_of_values_not_one_document() -> None:
    """`gh api --paginate --jq '[...]'` emits one array PER PAGE. The twin slurps them with `jq -s 'flatten'`; a port that parsed one document would silently drop every page after the first."""
    blob = '[{"id":1}]\n[{"id":2}]\n'
    assert cv.json_values(blob) == [[{"id": 1}], [{"id": 2}]]
    assert cv.jq_flatten(cv.json_values(blob)) == json.loads(_jq("flatten", blob, "-s"))
    assert cv.length_text(blob) == _jq("length", blob).rstrip("\n")


def _awk(program: str, text: str) -> str:
    proc = subprocess.run(
        ["awk", program], input=text.encode("utf-8"), capture_output=True, check=False
    )
    assert proc.returncode == 0, proc.stderr
    return proc.stdout.decode("utf-8")


def test_the_pre_field_extractor_agrees_with_the_real_awk() -> None:
    """`awk '/^[[:space:]]*PRE[[:space:]]dryrun-/ {print $2}'`, per line."""
    lines = [
        "                           PRE dryrun-abc123/",
        "                           PRE pr-42/",
        "                           PRE v1.2.3/",
        "2026-01-01 00:00:00       12 cli/v1.2.3/rdc-linux",
        "   PRE dryrun-only-one-field",
        "",
    ]
    for line in lines:
        expected = _awk("/^[[:space:]]*PRE[[:space:]]dryrun-/ {print $2}", line + "\n").rstrip("\n")
        assert cv._awk_pre_field(line, cv._PRE_DRYRUN_RE) == expected, line


def test_the_channel_listing_awk_agrees_with_the_real_awk() -> None:
    """The 8f program, which is the largest awk in the file."""
    program = """{
                    n = split($4, p, "/"); fname = p[n];
                    if (fname !~ /^rediacc-cli[-_]/) next
                    rest = fname; sub(/^rediacc-cli[-_]/, "", rest);
                    if (match(rest, /^[0-9]+\\.[0-9]+\\.[0-9]+/)) {
                        semver = substr(rest, 1, RLENGTH);
                        after = substr(rest, RLENGTH + 1);
                        is_dev = (semver == "0.0.0" && after ~ /^-dev/) ? 1 : 0;
                        print $1"T"$2"Z""|"semver"|"is_dev"|"$4
                    }
                }"""
    listing = (
        "2026-01-02 03:04:05       12 apt/stable/rediacc-cli_1.2.3_amd64.deb\n"
        "2026-01-02 03:04:06       12 apt/stable/rediacc-cli-0.0.0-dev-abc.deb\n"
        "2026-01-02 03:04:07       12 apt/stable/Packages.gz\n"
        "2026-01-02 03:04:08       12 apt/stable/rediacc-cli-notasemver.deb\n"
        "2026-01-02 03:04:09       12 apt/stable/rediacc-cli-10.0.1.deb\n"
    )
    assert cv._awk_channel_listing(listing) == _awk(program, listing).rstrip("\n")


def test_grep_qx_is_a_whole_line_match() -> None:
    """`grep -qx "$pr" <<<"$open_prs"`: 4 must not match 42 or 142."""
    haystack = "42\n142\n4\n"
    for needle, expected in (("4", True), ("42", True), ("2", False), ("1", False)):
        proc = subprocess.run(
            [BASH, "-c", 'grep -qx "$1" <<<"$2"', "bash", needle, haystack],
            capture_output=True,
            check=False,
        )
        assert (proc.returncode == 0) is expected, needle
        assert cv._grep_qx(needle, haystack) is expected, needle


def test_bash_div_truncates_toward_zero() -> None:
    """`$((a / b))` is C division. Python's `//` floors, which differs on the negative numerator a future timestamp produces."""
    for numerator in (-7300, -1, 0, 1, 7300):
        proc = subprocess.run(
            [BASH, "-c", "echo $(( $1 / 3600 ))", "bash", str(numerator)],
            capture_output=True,
            check=False,
            text=True,
        )
        assert cv.bash_div(numerator, 3600) == int(proc.stdout.strip()), numerator


def test_records_and_stream_lines_differ_on_the_empty_input() -> None:
    """A here-string yields one empty record; a process substitution yields none. Both loops exist in the twin and they are not interchangeable."""
    assert cv.records("") == [""]
    assert cv._stream_lines("") == []
    assert cv.records("a\nb") == ["a", "b"]
    assert cv._stream_lines("a\nb\n") == ["a", "b"]
    assert cv._stream_lines("a\nb") == ["a", "b"]


# --------------------------------------------------------------------------- PHASE 1: GITHUB RELEASES ---------------------------------------------------------------------------


def _releases(*rows: tuple[str, str]) -> dict:
    return {
        "gh": [
            rule(
                "release",
                "list",
                json_body=[
                    {"tagName": t, "createdAt": c, "isDraft": False, "isPrerelease": False}
                    for t, c in rows
                ],
            ),
            rule("release", "delete"),
            rule("-X", "DELETE", "git/refs/tags"),
        ],
        "aws": [HEAD_404, STABLE_RULE],
    }


def test_phase_1_keeps_by_index_and_by_window_and_deletes_when_neither_holds() -> None:
    """The OR in `should_retain`, all three arms, in one run."""
    result, port = sides_lifetime(
        "cleanup_releases",
        argv=("--dry-run", "--versions", "1", "--days", "7"),
        fixture=_releases(("v3.0.0", ago(0.5)), ("v2.0.0", ago(1.5)), ("v1.0.0", ago(90.5))),
    )
    err = result[2].decode()
    assert "[DRY-RUN] Would delete release: v1.0.0" in err
    assert "v2.0.0" not in err, "inside the 7-day window, must be kept"
    # HAZARD 2: the twin's dry-run arm of THIS phase does not count what it names; the port's does.
    assert "Releases: would delete 0 of 3" in err
    assert b"Releases: would delete 1 of 3" in port[2]


def test_phase_1_really_deletes_and_then_best_effort_deletes_the_tag() -> None:
    result, port = sides_lifetime(
        "cleanup_releases",
        argv=("--versions", "0", "--days", "1"),
        fixture=_releases(("v1.0.0", ago(90.5))),
    )
    # The port read the stable bound (the retention contract's `in_walk`), then asked R2 for the sentinel, and deleted the tag only on its 404.
    assert [c[:2] for c in calls_of(port[3], "aws")] == [["s3", "cp"], ["s3api", "head-object"]]
    calls = calls_of(result[3], "gh")
    assert calls[1] == ["release", "delete", "v1.0.0", "--repo", GH_REPO, "--yes"]
    assert calls[2] == [
        "api",
        "-X",
        "DELETE",
        ("repos/" + GH_REPO + "/git/refs/tags/v1.0.0"),
    ]
    assert b"Releases: deleted 1 of 1" in result[2]


def test_phase_1_retries_three_times_with_visible_backoff_then_warns() -> None:
    """Phase 1 is the ONE call site whose `retry_with_backoff` is not silenced by a `2>/dev/null`, so its `Attempt 1/3` lines are part of the output."""
    fixture = _releases(("v1.0.0", ago(90.5)))
    fixture["gh"][1] = rule("release", "delete", rc=1)
    # R2 credentials, because the retention contract holds a release whose promotion bound (`cli/stable/manifest.json`) it cannot read.
    result, _port = sides_lifetime(
        "cleanup_releases", argv=("--versions", "0", "--days", "1"), fixture=fixture
    )
    err = result[2].decode()
    assert "Attempt 1/3 failed, retrying in 2s..." in err
    assert "Attempt 2/3 failed, retrying in 4s..." in err
    assert "Command failed after 3 attempts" in err
    assert "Failed to delete release: v1.0.0" in err
    assert [c for c in result[3] if c.startswith("sleep")] == ["sleep\t2", "sleep\t4"]
    assert b"Releases: deleted 0 of 1" in result[2]


def test_phase_1_deletes_a_survivor_by_id_and_counts_it_only_once_gone() -> None:
    """2026-10-04: draft v1.2.21 survived 57 nightly deletes that each exited 0. A release still present after `gh release delete` is deleted by id; it counts only once a view no longer finds it."""
    fixture = _releases(("v1.2.21", ago(57.5)))
    fixture["gh"] += [
        rule("release", "view", "v1.2.21", unless_logged="releases/367236731"),
        rule(
            "api",
            "repos/" + GH_REPO + "/releases",
            "--paginate",
            json_body=[
                {"id": 367236731, "tag_name": "v1.2.21", "draft": True},
                {"id": 1, "tag_name": "v9.9.9", "draft": False},
            ],
        ),
        rule("-X", "DELETE", "releases/367236731"),
    ]
    result, _port = sides_lifetime(
        "cleanup_releases", argv=("--versions", "0", "--days", "1"), fixture=fixture
    )
    err = result[2].decode()
    calls = calls_of(result[3], "gh")
    assert "Release still present after delete: v1.2.21; deleting it by id" in err
    assert ["api", "-X", "DELETE", "repos/" + GH_REPO + "/releases/367236731"] in calls
    assert "Releases: deleted 1 of 1" in err
    assert "survived deletion" not in err


def test_phase_1_fails_the_run_on_a_release_that_survives_by_tag_and_by_id() -> None:
    """The CONTROL for the by-id path: a release no delete removes is not counted, and the run is failed with the tag named."""
    fixture = _releases(("v1.2.21", ago(57.5)))
    fixture["gh"] += [
        rule("release", "view", "v1.2.21"),
        rule(
            "api",
            "repos/" + GH_REPO + "/releases",
            "--paginate",
            json_body=[
                {"id": 367236731, "tag_name": "v1.2.21", "draft": True},
                {"id": 1, "tag_name": "v9.9.9", "draft": False},
            ],
        ),
        rule("-X", "DELETE", "releases/367236731"),
    ]
    result, _port = sides_lifetime(
        "cleanup_releases", argv=("--versions", "0", "--days", "1"), fixture=fixture
    )
    err = result[2].decode()
    assert "Release v1.2.21 survived deletion by tag and by id" in err
    assert "Releases: deleted 0 of 1" in err


def test_delta_phase_1_an_unreadable_read_back_is_neither_counted_nor_a_survivor() -> None:
    """INTENTIONAL DELTA (PLAN-gh-retry G12, release_state): a 5xx that outlasts the retries on the read-back after a delete used to count the release as deleted. It is now "unknown": not counted, and the run is failed naming the tag."""
    fixture = _releases(("v1.2.21", ago(57.5)))
    fixture["gh"] += [
        rule("release", "view", "v1.2.21", rc=1, stderr="gh: HTTP 502\n"),
        rule("api", "repos/" + GH_REPO + "/releases", "--paginate", json_body=[]),
    ]
    _old, new = _twin_and_port(
        "cleanup_releases", ("--versions", "0", "--days", "1"), fixture, dict(R2_ENV)
    )
    err = new[2].decode()
    assert "Release v1.2.21: GitHub kept failing the read-back" in err
    assert "Releases: deleted 0 of 1" in err
    assert "survived deletion" not in err


def test_phase_1_by_id_lookup_survives_a_quote_and_backslash_in_the_tag() -> None:
    """Review finding 2cb3bdb0.1/.2: the tag entered the jq filter raw, so a quote in it broke the syntax and the by-id delete never ran. It now enters as a JSON string literal."""
    tag = 'v1"q\\x'
    fixture = _releases((tag, ago(57.5)))
    fixture["gh"] += [
        rule("release", "view", tag, unless_logged="releases/42"),
        rule(
            "api",
            "repos/" + GH_REPO + "/releases",
            "--paginate",
            json_body=[
                {"id": 42, "tag_name": tag, "draft": True},
                {"id": 1, "tag_name": "v9.9.9", "draft": False},
            ],
        ),
        rule("-X", "DELETE", "releases/42"),
    ]
    result = sides("cleanup_releases", argv=("--versions", "0", "--days", "1"), fixture=fixture)
    calls = calls_of(result[3], "gh")
    assert ["api", "-X", "DELETE", "repos/" + GH_REPO + "/releases/42"] in calls
    assert ["api", "-X", "DELETE", "repos/" + GH_REPO + "/releases/1"] not in calls
    assert "Releases: deleted 1 of 1" in result[2].decode()


def _draft_release(age_days: float) -> dict:
    return {
        "gh": [
            rule(
                "release",
                "list",
                json_body=[
                    {
                        "tagName": "v1.2.21",
                        "createdAt": ago(age_days),
                        "isDraft": True,
                        "isPrerelease": False,
                    }
                ],
            ),
            rule("release", "delete"),
            rule("-X", "DELETE", "git/refs/tags"),
        ],
        "aws": [HEAD_404, STABLE_RULE],
    }


def test_phase_1_reaps_a_stale_draft_inside_the_keep_window() -> None:
    """A draft older than a day is reaped even at index 0 with 20 versions kept; the CONTROL keeps a draft under a day old (a release in flight)."""
    stale, _port = sides_lifetime(
        "cleanup_releases", argv=("--dry-run",), fixture=_draft_release(2.5)
    )
    assert b"[DRY-RUN] Would delete release: v1.2.21" in stale[2]
    fresh = sides("cleanup_releases", argv=("--dry-run",), fixture=_draft_release(0.1))
    assert b"Would delete release: v1.2.21" not in fresh[2]


def test_phase_1_stops_at_the_delete_budget_and_says_what_it_deferred() -> None:
    result, _port = sides_lifetime(
        "cleanup_releases",
        argv=("--versions", "0", "--days", "1"),
        fixture=_releases(("v2.0.0", ago(90.5)), ("v1.0.0", ago(91.5))),
        env={"MAX_DELETES_PER_RUN": "1"},
    )
    err = result[2].decode()
    assert "Phase 1: hit MAX_DELETES_PER_RUN=1; remaining releases deferred" in err
    assert "Releases: deleted 1 of 2" in err
    assert len([c for c in result[3] if "release\tdelete" in c]) == 1


def test_phase_1_reads_an_api_failure_as_an_empty_account() -> None:
    """HAZARD 1, pinned for a NON-transient failure (a 403): gh fails once, is not retried, and the phase reports a clean sweep of nothing. Both sides agree byte for byte."""
    result = sides(
        "cleanup_releases",
        argv=("--dry-run",),
        fixture={"gh": [rule("release", "list", rc=1, stderr="gh: HTTP 403\n")]},
    )
    assert b"Releases: would delete 0 of 0" in result[2]
    assert result[0] == 0
    assert len([c for c in result[3] if "release\tlist" in c]) == 1


def test_delta_phase_1_retries_a_5xx_listing_and_names_the_exhausted_read() -> None:
    """INTENTIONAL DELTA (PLAN-gh-retry G12). The twin read a 503 once and called it an empty account. The port retries the read three times (the pause runs in the stubbed `sleep`), then keeps everything and says the read never succeeded."""
    fixture = {"gh": [rule("release", "list", rc=1, stderr="gh: HTTP 503\n")]}
    old, new = _twin_and_port("cleanup_releases", ("--dry-run",), fixture)
    assert len([c for c in old[3] if "release\tlist" in c]) == 1, "twin moved"
    assert len([c for c in new[3] if "release\tlist" in c]) == 3
    new_err = new[2].decode()
    assert "still failing after 3 attempts (gh: HTTP 503)" in new_err
    assert "Releases: would delete 0 of 0" in new_err
    assert not [c for c in new[3] if "delete" in c.lower() and "-X" in c]
    assert new[0] == 0


def test_delta_phase_1_a_5xx_then_a_listing_recovers_and_is_used() -> None:
    """INTENTIONAL DELTA (PLAN-gh-retry G12): the twin took the first 503 as an empty account; the port's second attempt answers and the listing is used."""
    fixture = _releases(("v2.0.0", ago(1.5)))
    fixture["gh"].insert(
        0, rule("release", "list", rc=1, stderr="gh: HTTP 502\n", unless_logged="release\tlist")
    )
    old, new = _twin_and_port("cleanup_releases", ("--dry-run", "--versions", "5"), fixture)
    assert b"Releases: would delete 0 of 0" in old[2], "twin moved"
    assert len([c for c in new[3] if "release\tlist" in c]) == 2
    assert b"would delete 0 of 1" in new[2]


def test_phase_1_retains_an_item_whose_date_cannot_be_parsed_and_says_so() -> None:
    result = sides(
        "cleanup_releases",
        argv=("--dry-run", "--versions", "0"),
        fixture=_releases(("v1.0.0", "not-a-date")),
    )
    assert b"Could not parse date 'not-a-date' - retaining item" in result[2]
    assert b"Releases: would delete 0 of 1" in result[2]


def test_phase_1_debug_output_is_identical_when_debug_is_true() -> None:
    """Most of this program's output is `log_debug`, which is invisible unless
    DEBUG=true. A differential that never sets it compares a third of the text."""
    result = sides(
        "cleanup_releases",
        argv=("--dry-run", "--versions", "5"),
        fixture=_releases(("v2.0.0", ago(1.5)), ("v1.0.0", ago(2.5))),
        env={"DEBUG": "true"},
    )
    err = result[2].decode()
    assert "[DEBUG] Found 2 releases" in err
    assert "[DEBUG] Keeping release: v2.0.0 (index=0)" in err
    assert "[DEBUG] Keeping release: v1.0.0 (index=1)" in err


def _twin_and_port(
    phase: str,
    argv: tuple[str, ...],
    fixture: dict,
    env: dict | None = None,
) -> tuple[tuple[int, bytes, bytes, list[str]], tuple[int, bytes, bytes, list[str]]]:
    """Both sides over the same fakes WITHOUT asserting they agree: the shape every `test_delta_*` below needs, because the twin is the control and the port is what changed."""
    results = []
    with tempfile.TemporaryDirectory() as td:
        for side in ("bash", "python"):
            base = pathlib.Path(td) / side
            base.mkdir(parents=True)
            results.append(_run(side, phase, argv, fixture, dict(env or {}), base))
    return results[0], results[1]


def test_delta_a_zero_padded_versions_value_is_decimal() -> None:
    """INTENTIONAL DELTA (Rule T). `--versions 010` is TEN, not eight.

    The twin read an operator's flag as a bash arithmetic word, so `010` was base 8 and the ninth and tenth releases fell outside the keep window and were deleted. The first half is the control: the twin still deletes v12 and v11. The port keeps all ten.
    """
    rows = [("v%d.0.0" % (20 - i), ago(90.5 + i)) for i in range(10)]
    old, new = _twin_and_port(
        "cleanup_releases",
        ("--dry-run", "--versions", "010", "--days", "1"),
        _releases(*rows),
    )
    old_err, new_err = old[2].decode(), new[2].decode()
    assert "Would delete release: v12.0.0" in old_err, "the twin's octal reading moved"
    assert "Would delete release: v12.0.0" not in new_err
    assert "Would delete release: v11.0.0" not in new_err
    assert "Releases: would delete 0 of 10" in new_err
    assert new[0] == 0


def test_delta_an_invalid_octal_versions_value_is_decimal_not_a_refusal_branch() -> None:
    """INTENTIONAL DELTA (Rule T). `--versions 08` made the twin print an arithmetic diagnostic and evaluate every keep-window test FALSE, so every release outside the 1-day retention was deleted regardless of the requested count. The port keeps the newest EIGHT, as asked, and prints no diagnostic."""
    rows = [("v%d.0.0" % (20 - i), ago(90.5 + i)) for i in range(10)]
    old, new = _twin_and_port(
        "cleanup_releases",
        ("--dry-run", "--versions", "08", "--days", "1"),
        _releases(*rows),
        dict(R2_ENV),
    )
    old_err, new_err = old[2].decode(), new[2].decode()
    assert 'value too great for base (error token is "08")' in old_err
    assert "Would delete release: v13.0.0" in old_err, "the twin deleted inside the keep window"
    assert "value too great for base" not in new_err
    assert "Would delete release: v13.0.0" not in new_err
    assert "Would delete release: v12.0.0" in new_err
    assert "Would delete release: v11.0.0" in new_err
    assert "Releases: would delete 0 of 10" in old_err, "the twin never counts a dry-run delete"
    assert "Releases: would delete 2 of 10" in new_err, "HAZARD 2 repaired: the port counts them"


@pytest.mark.parametrize(
    ("argv", "env", "needle"),
    [
        (("--versions", "1x"), {}, "--versions"),
        (("--versions", "-3"), {}, "--versions"),
        (("--days", "1.5"), {}, "--days"),
        (("--days", "0x10"), {}, "--days"),
        ((), {"BRANCH_MAX_AGE_DAYS": "08x"}, "BRANCH_MAX_AGE_DAYS"),
        ((), {"MAX_DELETES_PER_RUN": "1e3"}, "MAX_DELETES_PER_RUN"),
    ],
)
def test_delta_a_non_numeric_operator_value_is_refused_by_name(
    argv: tuple[str, ...], env: dict, needle: str
) -> None:
    """INTENTIONAL DELTA (Rule T). The twin let a malformed `--days`, `--versions`, `BRANCH_MAX_AGE_DAYS` or `MAX_DELETES_PER_RUN` into bash arithmetic, where it became a diagnostic plus a permanently false comparison (so everything outside retention was deleted, or nothing ever was) or a mid-run unwind. The port refuses it at startup, before any call: exit 2, the name and the value on stderr."""
    _old, new = _twin_and_port("run_all_phases", ("--dry-run", *argv), {}, env)
    assert new[0] == 2
    assert new[1] == b""
    assert new[3] == [], "a refused value must not reach any API"
    text = new[2].decode()
    assert needle in text
    assert "whole number" in text
    assert "Phase 1" not in text


# --------------------------------------------------------------------------- PHASE 2: GIT TAGS ---------------------------------------------------------------------------


def _tags_fixture(annotated: bool = True, *, dates: dict | None = None) -> dict:
    dates = dates or {"v2.0.0": ago(1.5), "v1.0.0": ago(400.5)}
    rules = [rule(("repos/" + GH_REPO + "/tags"), json_body=[{"name": n} for n in dates])]
    for name in dates:
        sha = "sha-%s" % name
        rules.append(
            rule(
                "git/ref/tags/%s" % name,
                json_body={"object": {"type": "tag" if annotated else "commit", "sha": sha}},
            )
        )
        rules.append(
            rule(
                "git/tags/%s" % sha,
                json_body={"tagger": {"date": dates[name]}, "object": {"sha": "c-" + sha}},
            )
        )
        rules.append(rule("git/commits/", sha, json_body={"committer": {"date": dates[name]}}))
    rules.append(rule(("repos/" + RENET_REPO + "/tags"), rc=1))
    rules.append(rule("-X", "DELETE", "git/refs/tags"))
    return {"gh": rules, "aws": [HEAD_404, STABLE_RULE]}


def test_phase_2_dates_an_annotated_tag_from_its_tagger_and_deletes_the_old_one() -> None:
    result, _port = sides_lifetime(
        "cleanup_tags",
        argv=("--versions", "1", "--days", "7"),
        fixture=_tags_fixture(annotated=True),
    )
    calls = calls_of(result[3], "gh")
    assert ["api", ("repos/" + GH_REPO + "/tags"), "--paginate", "--jq", ".[].name"] in calls
    assert [
        "api",
        ("repos/" + GH_REPO + "/git/tags/sha-v2.0.0"),
        "--jq",
        ".tagger.date",
    ] in calls
    err = result[2].decode()
    assert ("Tags (" + GH_REPO + "): deleted 1 of 2") in err
    assert ("No tags found for " + RENET_REPO) not in err, "log_debug is off by default"
    assert [
        "api",
        "-X",
        "DELETE",
        ("repos/" + GH_REPO + "/git/refs/tags/v1.0.0"),
    ] in calls


def test_phase_2_falls_back_to_the_commit_date_for_a_lightweight_tag() -> None:
    """Three calls instead of two, and the twin makes them for every tag it will go on to keep as well."""
    result, _port = sides_lifetime(
        "cleanup_tags",
        argv=("--dry-run", "--versions", "0", "--days", "7"),
        fixture=_tags_fixture(annotated=False),
        env={"DEBUG": "true"},
    )
    calls = calls_of(result[3], "gh")
    assert [
        "api",
        ("repos/" + GH_REPO + "/git/commits/sha-v1.0.0"),
        "--jq",
        ".committer.date",
    ] in calls
    assert b"[DRY-RUN] Would delete tag: v1.0.0" in result[2]


def test_phase_2_resolves_an_annotated_tag_with_no_tagger_date_in_two_more_calls() -> None:
    """The fallback inside the fallback, and the only path that reaches `git/tags/<sha> --jq .object.sha`.

    An annotated tag whose tagger date is missing needs the tag OBJECT resolved to its target commit before the commit date can be read, so the twin makes FOUR calls for that one tag. A port that reused the ref sha as the commit sha would still produce the right date here and the wrong call log, which is why this case exists: it was added after a planted defect of exactly that
    shape failed to turn anything red.
    """
    result, _port = sides_lifetime(
        "cleanup_tags",
        argv=("--dry-run", "--versions", "0", "--days", "7"),
        fixture={
            "aws": [HEAD_404, STABLE_RULE],
            "gh": [
                rule(("repos/" + GH_REPO + "/tags"), json_body=[{"name": "v1.0.0"}]),
                rule(
                    "git/ref/tags/v1.0.0", json_body={"object": {"type": "tag", "sha": "annot-sha"}}
                ),
                # The tag-object call FAILS, which is the only way to reach the fallback: a tag object that merely LACKS `.tagger.date` makes gh print the four characters `null`, which is not empty. See the case below.
                rule("git/tags/annot-sha", ".tagger.date", rc=1),
                rule(
                    "git/tags/annot-sha",
                    ".object.sha",
                    json_body={"object": {"sha": "commit-sha"}},
                ),
                rule("git/commits/commit-sha", json_body={"committer": {"date": ago(400.5)}}),
                rule(("repos/" + RENET_REPO + "/tags"), rc=1),
            ],
        },
    )
    calls = calls_of(result[3], "gh")
    assert calls[1] == ["api", ("repos/" + GH_REPO + "/git/ref/tags/v1.0.0")]
    assert calls[2] == ["api", ("repos/" + GH_REPO + "/git/tags/annot-sha"), "--jq", ".tagger.date"]
    assert calls[3] == ["api", ("repos/" + GH_REPO + "/git/tags/annot-sha"), "--jq", ".object.sha"]
    assert calls[4] == [
        "api",
        ("repos/" + GH_REPO + "/git/commits/commit-sha"),
        "--jq",
        ".committer.date",
    ]
    assert b"[DRY-RUN] Would delete tag: v1.0.0" in result[2]


def test_phase_2_a_tag_object_with_no_tagger_date_yields_the_string_null() -> None:
    """`gh api --jq '.tagger.date'` on an object without one prints `null`, and the twin tests for EMPTY, so the fallback is not taken and the four characters travel on as the tag's date. `date -d null` then fails and the tag is retained with a message that quotes it back.

    Reproduced, not repaired: it is the twin's behaviour, it errs toward keeping, and it is the only reason `jq_text` renders a missing key as `null`.
    """
    result = sides(
        "cleanup_tags",
        argv=("--dry-run", "--versions", "0", "--days", "7"),
        fixture={
            "gh": [
                rule(("repos/" + GH_REPO + "/tags"), json_body=[{"name": "v1.0.0"}]),
                rule("git/ref/tags/v1.0.0", json_body={"object": {"type": "tag", "sha": "s"}}),
                rule("git/tags/s", json_body={"tagger": {}}),
                rule(("repos/" + RENET_REPO + "/tags"), rc=1),
            ]
        },
    )
    assert b"Could not parse date 'null' - retaining item" in result[2]
    assert b"Tags (%s): would delete 0 of 1" % GH_REPO.encode() in result[2]


def test_phase_2_says_nothing_when_the_tag_list_call_fails() -> None:
    """A repo whose tag list 404s is `log_debug`, so on a normal nightly this phase reports NOTHING AT ALL for that repo. HAZARD 1 again."""
    result = sides(
        "cleanup_tags",
        argv=("--dry-run",),
        fixture={"gh": [rule("tags", rc=1)]},
        env={"DEBUG": "true"},
    )
    err = result[2].decode()
    assert ("[DEBUG]   No tags found for " + GH_REPO) in err
    assert ("[DEBUG]   No tags found for " + RENET_REPO) in err
    assert ("Tags (" + GH_REPO + "):") not in err


def test_phase_2_retry_is_silenced_by_the_call_sites_redirection() -> None:
    """`retry_with_backoff ... 2>/dev/null` covers the FUNCTION, so the three `Attempt N/3` lines Phase 1 prints are invisible here. Getting this wrong would add three lines per failing delete."""
    fixture = _tags_fixture(annotated=True)
    fixture["gh"][-1] = rule("-X", "DELETE", "git/refs/tags", rc=1)
    result, _port = sides_lifetime(
        "cleanup_tags", argv=("--versions", "0", "--days", "7"), fixture=fixture
    )
    err = result[2].decode()
    assert "Attempt 1/3" not in err
    assert "Command failed after 3 attempts" not in err
    assert "Failed to delete tag: v1.0.0" in err
    # One deletable tag, three attempts, two backoffs: 2s then 4s.
    assert [c for c in result[3] if c.startswith("sleep")] == ["sleep\t2", "sleep\t4"]
    assert len([c for c in result[3] if "-X\tDELETE" in c]) == 3


# --------------------------------------------------------------------------- RELEASE-TAG LIFETIME (worklist #a5a1f981). The edge R2 upload owns a release's lifetime; a tag goes only once R2 has removed `cli/<tag>/.released`. ---------------------------------------------------------------------------

# The console tags as they stood before the scheduled run of 2026-10-07 deleted v1.3.0 and v1.3.1, plus the next release: v1.3.1..v2.1.0 (twenty) and v2.2.0, all sealed in R2, and v1.3.0, whose sentinel R2 had already removed.
INCIDENT_SEALED = [
    *("v1.3.%d" % n for n in range(1, 13)),
    "v1.4.0",
    "v1.4.1",
    "v1.5.0",
    "v1.6.0",
    "v1.7.0",
    "v1.8.0",
    "v2.0.0",
    "v2.1.0",
    "v2.2.0",
]
INCIDENT_PRUNED = ["v1.3.0"]


def _sentinel_rule(version: str, *, rc: int = 0, stderr: str = "") -> dict:
    # The trailing `/.released` keeps `cli/v1.3.1/` from matching `cli/v1.3.10/`.
    return rule("head-object", "cli/%s/.released" % version, rc=rc, stderr=stderr)


def _incident_fixture(head: list | None = None) -> dict:
    """Lightweight tags dated oldest-first, every one far outside the 14-day window, and `production` (a moving pointer) newer than all of them."""
    names = INCIDENT_PRUNED + INCIDENT_SEALED
    dates = {name: ago(200.5 - 3 * i) for i, name in enumerate(names)}
    dates["production"] = ago(40.5)
    gh = [rule(("repos/" + GH_REPO + "/tags"), json_body=[{"name": n} for n in dates])]
    # Longest names first: `git/ref/tags/v1.3.1` is a substring of `git/ref/tags/v1.3.10`.
    for name in sorted(dates, key=len, reverse=True):
        gh.append(
            rule(
                "git/ref/tags/%s" % name,
                json_body={"object": {"type": "commit", "sha": "s-" + name}},
            )
        )
        gh.append(rule("git/commits/s-%s" % name, json_body={"committer": {"date": dates[name]}}))
    gh.append(rule(("repos/" + RENET_REPO + "/tags"), rc=1))
    gh.append(rule("-X", "DELETE", "git/refs/tags"))
    if head is None:
        head = [_sentinel_rule(v) for v in sorted(INCIDENT_SEALED, key=len, reverse=True)]
        head.append(HEAD_404)
    return {"gh": gh, "aws": [*head, STABLE_RULE]}


def _would_delete(err: bytes) -> list[str]:
    return re.findall(r"Would delete tag: (\S+)", err.decode())


def test_delta_phase_2_never_deletes_a_tag_whose_sentinel_r2_still_holds() -> None:
    """INTENTIONAL DELTA (Rule T). The CONTROL is the twin: newest 20 tags by date with `production` in one slot, so it deletes v1.3.1 and v1.3.2 while R2 still holds both sentinels -- the bijection break of run 37604651929. The port deletes exactly v1.3.0, the one tag whose sentinel R2 already removed."""
    old, new = _twin_and_port("cleanup_tags", ("--dry-run",), _incident_fixture(), dict(R2_ENV))
    assert "v1.3.1" in _would_delete(old[2]), (
        "the control moved: the twin no longer reproduces the incident"
    )
    assert "v1.3.2" in _would_delete(old[2])
    assert _would_delete(new[2]) == ["v1.3.0"]
    err = new[2].decode()
    # 22 release tags: the window keeps v2.2.0..v1.3.2, so v1.3.2 is kept by its slot, which `production` no longer takes, and v1.3.1 by its sentinel.
    assert "Keeping tag v1.3.1: cli/v1.3.1/.released still exists in R2" in err
    assert "Tags (%s): would delete 1 of 23" % GH_REPO in err
    assert "production" not in _would_delete(new[2])
    # Only tags outside the keep window were asked about, each once.
    asked = [
        c[c.index("--key") + 1]
        for c in calls_of(new[3], "aws")
        if c[:2] == ["s3api", "head-object"]
    ]
    assert asked == ["cli/v1.3.1/.released", "cli/v1.3.0/.released"]
    assert not calls_of(old[3], "aws"), "the twin never asked R2"


def test_delta_phase_2_really_deletes_only_the_unsealed_tag() -> None:
    """The same run without `--dry-run`: the DELETE calls are the evidence, not the log."""
    old, new = _twin_and_port("cleanup_tags", (), _incident_fixture(), dict(R2_ENV))
    deleted_old = [
        c[-1].rsplit("/", 1)[1] for c in calls_of(old[3], "gh") if c[1:3] == ["-X", "DELETE"]
    ]
    deleted_new = [
        c[-1].rsplit("/", 1)[1] for c in calls_of(new[3], "gh") if c[1:3] == ["-X", "DELETE"]
    ]
    assert "v1.3.1" in deleted_old, "the control moved"
    assert deleted_new == ["v1.3.0"]
    assert b"Tags (%s): deleted 1 of 23" % GH_REPO.encode() in new[2]


@pytest.mark.parametrize(
    ("head", "env"),
    [
        # AccessDenied is not a 404: the probe could not answer.
        (
            [
                rule(
                    "head-object",
                    rc=254,
                    stderr="An error occurred (403) when calling the HeadObject operation: Forbidden\n",
                )
            ],
            {},
        ),
        # The aws binary answers nothing useful at all.
        ([rule("head-object", rc=255, stderr="Could not connect to the endpoint URL\n")], {}),
        # No credentials: the question cannot even be asked.
        ([HEAD_404], {"CLOUDFLARE_R2_ACCESS_KEY_ID": ""}),
    ],
    ids=["forbidden", "unreachable", "no-credentials"],
)
def test_delta_phase_2_an_unanswered_sentinel_probe_deletes_no_tag(head: list, env: dict) -> None:
    """FAIL CLOSED. An unanswered probe must never read as an absent sentinel: no tag is deleted (not even v1.3.0, whose sentinel really is gone), each kept tag is named as UNCHECKED, and the run is latched as failed. The twin, the control, deletes regardless."""
    full_env = dict(R2_ENV, GITHUB_ACTIONS="true", **env)
    old, new = _twin_and_port("cleanup_tags", (), _incident_fixture(head), full_env)
    assert any(c[1:3] == ["-X", "DELETE"] for c in calls_of(old[3], "gh")), "the control moved"
    assert not any(c[1:3] == ["-X", "DELETE"] for c in calls_of(new[3], "gh"))
    err = new[2].decode()
    for version in ("v1.3.0", "v1.3.1"):
        assert "Tag %s kept UNCHECKED" % version in err
    assert "Tags (%s): deleted 0 of 23" % GH_REPO in err
    assert b"::error title=Release tag unchecked::" in new[1]


FORBIDDEN_HEAD = rule(
    "head-object",
    rc=254,
    stderr="An error occurred (403) when calling the HeadObject operation: Forbidden\n",
)


def test_delta_phase_2_asks_r2_only_after_the_delete_budget() -> None:
    """With the budget spent (`MAX_DELETES_PER_RUN=0`) no tag can be deleted this run, so R2 is not asked about any: the probe used to come first and could latch the run as failed for a tag nothing was going to touch. The CONTROL is the same run with budget, which does ask."""
    env = dict(R2_ENV, GITHUB_ACTIONS="true", MAX_DELETES_PER_RUN="0")
    _old, new = _twin_and_port("cleanup_tags", (), _incident_fixture([FORBIDDEN_HEAD]), env)
    assert not calls_of(new[3], "aws"), "R2 was probed with no budget left"
    assert b"Phase 2: hit MAX_DELETES_PER_RUN=0" in new[2]
    assert b"::error title=Release tag unchecked::" not in new[1]
    _old, funded = _twin_and_port(
        "cleanup_tags", (), _incident_fixture([FORBIDDEN_HEAD]), dict(R2_ENV, GITHUB_ACTIONS="true")
    )
    assert calls_of(funded[3], "aws"), "the control moved: with budget R2 is asked"


def test_delta_phase_2_a_dry_run_does_not_latch_an_unanswered_probe() -> None:
    """A dry run deletes nothing, so an unanswered probe is named but must not latch the run as failed (no `::error`, no failed latch). The CONTROL is the live run, which still latches."""
    env = dict(R2_ENV, GITHUB_ACTIONS="true")
    _old, dry = _twin_and_port(
        "cleanup_tags", ("--dry-run",), _incident_fixture([FORBIDDEN_HEAD]), env
    )
    assert b"::error title=Release tag unchecked::" not in dry[1]
    assert b"Tag v1.3.1 kept UNCHECKED" in dry[2]
    _old, live = _twin_and_port("cleanup_tags", (), _incident_fixture([FORBIDDEN_HEAD]), env)
    assert b"::error title=Release tag unchecked::" in live[1], "the control moved"


def test_delta_phase_2_a_pointer_tag_does_not_take_a_release_slot() -> None:
    """`--versions 2`: the twin indexes `production` with the releases, so v1.0.0 is third and goes. The port indexes releases among releases, so v2.0.0 and v1.0.0 both keep their slots and `production` keeps its own."""
    fixture = _tags_fixture(
        annotated=False,
        dates={"production": ago(30.5), "v2.0.0": ago(60.5), "v1.0.0": ago(90.5)},
    )
    old, new = _twin_and_port(
        "cleanup_tags", ("--dry-run", "--versions", "2", "--days", "1"), fixture, dict(R2_ENV)
    )
    assert _would_delete(old[2]) == ["v1.0.0"], "the control moved"
    assert _would_delete(new[2]) == []
    assert not calls_of(new[3], "aws"), "nothing outside a keep window, so nothing to ask R2"


def test_delta_phase_2_renet_tags_are_not_held_by_cli_sentinels() -> None:
    """renet writes no `.released` sentinel (`write_release_sentinel.PRODUCT` is `cli`), so its tags keep the date-and-count rule and R2 is never asked about them."""
    dates = {"v2.0.0": ago(60.5), "v1.0.0": ago(90.5)}
    gh = [rule(("repos/" + GH_REPO + "/tags"), rc=1)]
    gh.append(rule(("repos/" + RENET_REPO + "/tags"), json_body=[{"name": n} for n in dates]))
    for name, date in dates.items():
        gh.append(
            rule(
                "git/ref/tags/%s" % name,
                json_body={"object": {"type": "commit", "sha": "s-" + name}},
            )
        )
        gh.append(rule("git/commits/s-%s" % name, json_body={"committer": {"date": date}}))
    _old, new = _twin_and_port(
        "cleanup_tags", ("--dry-run", "--versions", "1", "--days", "1"), {"gh": gh}, dict(R2_ENV)
    )
    assert _would_delete(new[2]) == ["v1.0.0"]
    assert not calls_of(new[3], "aws")
    assert b"Tags (%s): would delete 1 of 2" % RENET_REPO.encode() in new[2]


@pytest.mark.parametrize("phase", ["cleanup_releases", "cleanup_tags"])
def test_delta_a_dry_run_summary_counts_every_would_delete_line(phase: str) -> None:
    """HAZARD 2 repaired. The control: the twin's summary reads 0 however many lines it printed. The port's number equals the count of `[DRY-RUN] Would delete` lines."""
    if phase == "cleanup_releases":
        fixture = _releases(*[("v1.0.%d" % i, ago(90.5 + i)) for i in range(4)])
        summary = rb"Releases: would delete ([0-9]+) of"
    else:
        fixture = _tags_fixture(
            annotated=False, dates={"v1.0.%d" % i: ago(90.5 + i) for i in range(4)}
        )
        summary = rb"Tags \([^)]*" + re.escape(GH_REPO.encode()) + rb"\): would delete ([0-9]+) of"
    old, new = _twin_and_port(
        phase, ("--dry-run", "--versions", "1", "--days", "1"), fixture, dict(R2_ENV)
    )
    old_summary = re.search(summary, old[2])
    new_summary = re.search(summary, new[2])
    assert old_summary is not None, "the twin printed no summary line"
    assert new_summary is not None, "the port printed no summary line"
    assert old[2].count(b"[DRY-RUN] Would delete") == 3
    assert old_summary.group(1) == b"0", "the control moved"
    assert new[2].count(b"[DRY-RUN] Would delete") == 3
    assert new_summary.group(1) == b"3"


def test_delta_phase_1_keeps_the_tag_of_a_pruned_release_while_r2_holds_its_sentinel() -> None:
    """Phase 1's best-effort tag delete is the second door to the same break. The release goes; its tag stays while `cli/v1.3.1/.released` exists. The control: the twin deletes both."""
    fixture = _releases(("v1.3.1", ago(90.5)))
    fixture["aws"] = [_sentinel_rule("v1.3.1"), STABLE_RULE]
    old, new = _twin_and_port(
        "cleanup_releases", ("--versions", "0", "--days", "1"), fixture, dict(R2_ENV)
    )
    tag_ref = ["api", "-X", "DELETE", "repos/" + GH_REPO + "/git/refs/tags/v1.3.1"]
    assert tag_ref in calls_of(old[3], "gh"), "the control moved"
    assert tag_ref not in calls_of(new[3], "gh")
    assert ["release", "delete", "v1.3.1", "--repo", GH_REPO, "--yes"] in calls_of(new[3], "gh")
    assert b"Keeping tag v1.3.1: cli/v1.3.1/.released still exists in R2" in new[2]


def test_delta_phase_1_an_unanswered_probe_keeps_the_tag_and_fails_the_run() -> None:
    fixture = _releases(("v1.3.1", ago(90.5)))
    fixture["aws"] = [rule("head-object", rc=255, stderr="Could not connect\n"), STABLE_RULE]
    _old, new = _twin_and_port(
        "cleanup_releases",
        ("--versions", "0", "--days", "1"),
        fixture,
        dict(R2_ENV, GITHUB_ACTIONS="true"),
    )
    assert not any("git/refs/tags" in " ".join(c) for c in calls_of(new[3], "gh"))
    assert b"Tag v1.3.1 kept UNCHECKED" in new[2]
    assert b"::error title=Release tag unchecked::" in new[1]


def _stable_at(version: str) -> dict:
    return rule("cp", "cli/stable/manifest.json", raw='{"version":"%s"}' % version)


def test_delta_phase_2_never_deletes_a_promotion_candidate_tag() -> None:
    """INTENTIONAL DELTA (Rule T, PLAN-cd-errors-in-ci W1/W2): the retention contract holds an `in_walk` tag. With stable at v1.2.9, v1.3.0 is outside the window and its sentinel is gone, but `check_soak_period` may still select it, so its tag stays and R2 is never even asked about it. The control is the twin, which deletes it."""
    fixture = _incident_fixture()
    fixture["aws"].insert(0, _stable_at("1.2.9"))
    old, new = _twin_and_port("cleanup_tags", (), fixture, dict(R2_ENV))
    deleted_old = [
        c[-1].rsplit("/", 1)[1] for c in calls_of(old[3], "gh") if c[1:3] == ["-X", "DELETE"]
    ]
    assert "v1.3.0" in deleted_old, "the control moved"
    assert not any(c[1:3] == ["-X", "DELETE"] for c in calls_of(new[3], "gh"))
    err = new[2].decode()
    assert "Keeping tag v1.3.0: newer than stable v1.2.9, a promotion candidate" in err
    assert "Keeping tag v1.3.1: newer than stable v1.2.9, a promotion candidate" in err
    aws = calls_of(new[3], "aws")
    assert [c[:2] for c in aws] == [["s3", "cp"]], "one stable read, and no sentinel probe"


def test_delta_phase_2_an_unreadable_stable_bound_deletes_no_release_tag() -> None:
    """FAIL CLOSED. R2 answers the sentinel probes but not `cli/stable/manifest.json`: every console release tag outside the window may be a promotion candidate, so none is deleted, each is named UNCHECKED, and the run is latched as failed."""
    fixture = _incident_fixture()
    fixture["aws"].insert(0, rule("cp", "cli/stable/manifest.json", rc=1, stderr="403\n"))
    old, new = _twin_and_port("cleanup_tags", (), fixture, dict(R2_ENV, GITHUB_ACTIONS="true"))
    assert any(c[1:3] == ["-X", "DELETE"] for c in calls_of(old[3], "gh")), "the control moved"
    assert not any(c[1:3] == ["-X", "DELETE"] for c in calls_of(new[3], "gh"))
    err = new[2].decode()
    for version in ("v1.3.0", "v1.3.1"):
        assert "Tag %s kept UNCHECKED: could not read cli/stable/manifest.json" % version in err
    assert b"::error title=Release tag unchecked::" in new[1]
    # Read once, not once per tag.
    assert [c[:2] for c in calls_of(new[3], "aws")] == [["s3", "cp"]]


def test_delta_phase_1_never_deletes_a_promotion_candidate_release() -> None:
    """Phase 1 follows the same contract: a release outside the window that `in_walk` may still promote keeps its Release and its tag. The control: the twin deletes both."""
    fixture = _releases(("v1.3.0", ago(90.5)))
    fixture["aws"].insert(0, _stable_at("1.2.9"))
    old, new = _twin_and_port(
        "cleanup_releases", ("--versions", "0", "--days", "1"), fixture, dict(R2_ENV)
    )
    delete = ["release", "delete", "v1.3.0", "--repo", GH_REPO, "--yes"]
    assert delete in calls_of(old[3], "gh"), "the control moved"
    assert delete not in calls_of(new[3], "gh")
    assert not any("git/refs/tags" in " ".join(c) for c in calls_of(new[3], "gh"))
    assert (
        b"Keeping release v1.3.0 and its tag: newer than stable v1.2.9, a promotion candidate"
        in new[2]
    )


def test_delta_phase_8d_a_failed_sentinel_listing_cannot_make_a_sealed_release_an_orphan() -> None:
    """`rsv.list_sentinels` used to read a failed listing as an empty bucket. With the tag already gone, a sealed v9.0.0 then classified as an orphan and the twin removed the whole prefix. The port now raises on the failed listing: phase 8d removes nothing, names aws's stderr and latches the run failed (the exit status is set at the end of the whole run, so the phase-only verb shows the latch as the `::error` annotation). The control (a working listing that does not show the prefix, so an aged orphan is reaped) is `test_phase_8d_keeps_a_committed_release_and_reaps_an_aged_orphan`."""
    fixture = r2_fixture(
        rule(("ls s3://" + RELEASES_BUCKET + "/cli/ "), raw=pre_line("v9.0.0/")),
        # The listing FAILS: exit 255, nothing on stdout.
        rule("list-objects-v2", "ends_with(Key", rc=255, raw="", stderr="Could not connect\n"),
        rule("--prefix cli/v9.0.0/", raw="%s\n" % ago(30.5)),
        _sentinel_rule("v9.0.0"),
        gh=[rule("tags", raw="")],
    )
    old, new = _twin_and_port("cleanup_r2", (), fixture, dict(R2_ENV, GITHUB_ACTIONS="true"))
    rm = ["s3", "rm", "s3://%s/cli/v9.0.0/" % RELEASES_BUCKET]
    assert any(c[:3] == rm for c in calls_of(old[3], "aws")), "the control moved"
    assert not any(c[:3] == rm for c in calls_of(new[3], "aws"))
    assert b"::error title=Sentinel listing failed::" in new[1]
    assert b"Could not connect" in new[2]
    assert b"pre-contract floor" not in new[2]
    assert b"no cli sentinels yet" not in new[2]


# --------------------------------------------------------------------------- PHASE 3: GHCR PACKAGE VERSIONS ---------------------------------------------------------------------------


def _package_version(vid: int, created: str, tags: list | None = None) -> dict:
    return {
        "id": vid,
        "created_at": created,
        "metadata": {"container": {"tags": tags if tags is not None else []}},
    }


def _digest(vid: int) -> str:
    """A version's digest (`name` in the GHCR versions API), derived from its id so a fixture can name a child by id."""
    return "sha256:%064x" % vid


def _image_version(vid: int, created: str, tags: list | None = None) -> dict:
    """`_package_version` with its digest, which Phase 3's keep set reads a kept version's manifest by."""
    return {**_package_version(vid, created, tags), "name": _digest(vid)}


_IMAGE_MANIFEST = {
    "schemaVersion": 2,
    "mediaType": "application/vnd.oci.image.manifest.v1+json",
    "config": {"digest": "sha256:" + "c" * 64},
    "layers": [],
}


def _registry_rules(
    indexes: dict | None = None, *, unreadable: tuple = (), token_rc: int = 0
) -> list:
    """The fake `curl` answers for the ghcr.io registry: a pull token, an image index per `indexes` entry (`{index id: [child ids]}`), a failed read per `unreadable` id, and a single-image manifest for every other digest."""
    rules = [
        rule("ghcr.io/token?scope=", json_body={"token": "fixture-registry-token"}, rc=token_rc)
    ]
    rules += [rule("/manifests/" + _digest(vid), rc=22) for vid in unreadable]
    rules += [
        rule(
            "/manifests/" + _digest(vid),
            json_body={
                "schemaVersion": 2,
                "mediaType": "application/vnd.oci.image.index.v1+json",
                "manifests": [{"digest": _digest(k)} for k in kids],
            },
        )
        for vid, kids in (indexes or {}).items()
    ]
    rules.append(rule("/manifests/sha256:", json_body=_IMAGE_MANIFEST))
    return rules


def _port_alone(
    phase: str, argv: tuple[str, ...], fixture: dict, env: dict | None = None
) -> tuple[int, str, str, list[str]]:
    """The port alone over the fakes, for behaviour the twin never had (Phase 3's keep set): (rc, stdout, stderr, call log)."""
    with tempfile.TemporaryDirectory() as td:
        base = pathlib.Path(td) / "python"
        base.mkdir(parents=True)
        code, out, err, calls = _run("python", phase, argv, fixture, dict(env or {}), base)
    return code, out.decode(), err.decode(), calls


def test_phase_3_deletes_the_old_tail_and_reports_per_package() -> None:
    """Port-only since the keep set (PLAN-ghcr-registry-cleanup G2): the kept version's manifest is read before the old tail is deleted, a call the twin never made."""
    code, _out, err, calls = _port_alone(
        "cleanup_packages",
        ("--dry-run", "--versions", "1", "--days", "7"),
        {
            "gh": [
                rule(
                    "packages/container/renet/versions",
                    json_body=[
                        _image_version(2, ago(1.5), ["latest"]),
                        _image_version(1, ago(400.5), ["old", "older"]),
                    ],
                ),
                rule("packages/container/rdc/versions", json_body=[]),
                rule("packages/container/server/versions", rc=1),
            ],
            "curl": _registry_rules(),
        },
    )
    assert code == 0
    assert "[DRY-RUN] Would delete version: 1 (tags: old, older, created:" in err
    assert "Package renet: would delete 1 of 2 versions" in err
    assert "Package rdc: would delete 0 of 0 versions" in err
    # The inaccessible package is SKIPPED with a warning and no summary line.
    assert "Skipping server: package not accessible" in err
    assert "Package server:" not in err
    # One token for renet, one manifest read for its kept version, none for the deleted one.
    curls = calls_of(calls, "curl")
    scope = "ghcr.io/token?scope=repository:rediacc/renet:pull"
    assert len([c for c in curls if any(scope in a for a in c)]) == 1
    manifests = [a for c in curls for a in c if "/manifests/" in a]
    assert manifests == ["https://ghcr.io/v2/rediacc/renet/manifests/" + _digest(2)], manifests


def test_phase_3_stops_a_package_after_five_consecutive_delete_failures() -> None:
    versions = [_package_version(i, ago(400.5 + i)) for i in range(8)]
    result = sides(
        "cleanup_packages",
        argv=("--versions", "0", "--days", "7"),
        fixture={
            "gh": [
                rule("packages/container/renet/versions?", json_body=versions),
                rule("packages/container/rdc/versions", json_body=[]),
                rule("packages/container/server/versions", json_body=[]),
                rule("-X", "DELETE", "packages/container", rc=1, raw="HTTP 422: still tagged"),
            ]
        },
    )
    err = result[2].decode()
    # `api_output="$(gh api ... 2>&1)"` MERGES the streams, so whatever gh wrote
    # to stderr is part of the warning. The recording fake writes its `call:` line there, and both sides carry it identically -- which is itself the evidence that the merge is being reproduced.
    assert "Could not delete version 0 (tags: ): call: gh api -X DELETE" in err
    assert "HTTP 422: still tagged" in err
    assert "Skipping remaining versions for renet after 5 consecutive failures" in err
    assert len([c for c in result[3] if "-X\tDELETE" in c]) == 5


def test_phase_3_pagination_stops_short_and_says_which_pages_it_kept() -> None:
    """A page that fails AFTER page 1 is a partial list, and the twin proceeds
    with the newest-first prefix it already has rather than skipping the
    package. The message names the page count, so an off-by-one shows."""
    page1 = [_package_version(i, ago(400.5 + i)) for i in range(100)]
    result = sides(
        "cleanup_packages",
        argv=("--dry-run", "--versions", "200", "--days", "7"),
        fixture={
            "gh": [
                rule("renet/versions?per_page=100&page=1", json_body=page1),
                rule("renet/versions?per_page=100&page=2", rc=1),
                rule("rdc/versions", json_body=[]),
                rule("server/versions", json_body=[]),
            ]
        },
    )
    assert (
        b"Page 2 fetch failed for renet; proceeding with the 1 page(s) already fetched" in result[2]
    )
    assert b"Package renet: would delete 0 of 100 versions" in result[2]


def test_phase_3_treats_a_non_array_page_as_inaccessible_rather_than_dying() -> None:
    """`jq -e 'type == "array"'` with both streams discarded: an error OBJECT and
    malformed bytes are both a soft skip here, unlike everywhere else."""
    result = sides(
        "cleanup_packages",
        argv=("--dry-run",),
        fixture={
            "gh": [
                rule("renet/versions", raw='{"message":"Not Found"}'),
                rule("rdc/versions", raw="}{ not json at all"),
                rule("server/versions", json_body=[]),
            ]
        },
    )
    err = result[2].decode()
    assert "Skipping renet: package not accessible" in err
    assert "Skipping rdc: package not accessible" in err
    assert result[0] == 0


def test_phase_3_covers_the_vm_bake_package_and_keeps_it_per_policy() -> None:
    """`ci-vm-bake` is a retention target: its old tail is deleted and its newest version kept. The control is `rdc`, which holds one recent version and loses nothing."""
    assert "ci-vm-bake" in cv.GHCR_PACKAGES
    fixture = {
        "gh": [
            rule(
                "packages/container/ci-vm-bake/versions",
                json_body=[
                    _image_version(22, ago(1.5), ["vm-bake-v1-ubuntu-2026-11-abc"]),
                    _image_version(21, ago(400.5), ["vm-bake-v1-ubuntu-2025-10-old"]),
                ],
            ),
            rule("packages/container/renet/versions", json_body=[]),
            rule(
                "packages/container/rdc/versions",
                json_body=[_package_version(3, ago(1.5), ["latest"])],
            ),
            rule("packages/container/server/versions", json_body=[]),
        ],
        "curl": _registry_rules(),
    }
    argv = ("--dry-run", "--versions", "1", "--days", "7")
    with tempfile.TemporaryDirectory() as td:
        base = pathlib.Path(td) / "python"
        base.mkdir(parents=True)
        code, _out, raw_err, _calls = _run("python", "cleanup_packages", argv, fixture, {}, base)
    err = raw_err.decode()
    assert code == 0
    assert "Would delete version: 21 (tags: vm-bake-v1-ubuntu-2025-10-old, created:" in err
    assert "Would delete version: 22" not in err
    assert "Package ci-vm-bake: would delete 1 of 2 versions" in err
    assert "Package rdc: would delete 0 of 1 versions" in err


def test_phase_3_really_deletes_the_old_vm_bake_version_and_only_that_one() -> None:
    """Without `--dry-run` the DELETE for the old `ci-vm-bake` version is issued, and none for the recent one."""
    fixture = {
        "gh": [
            rule(
                "packages/container/ci-vm-bake/versions?",
                json_body=[
                    _image_version(22, ago(1.5), ["vm-bake-v1-ubuntu-2026-11-abc"]),
                    _image_version(21, ago(400.5), ["vm-bake-v1-ubuntu-2025-10-old"]),
                ],
            ),
            rule("packages/container/renet/versions", json_body=[]),
            rule("packages/container/rdc/versions", json_body=[]),
            rule("packages/container/server/versions", json_body=[]),
            rule("-X", "DELETE", "packages/container", rc=0, raw=""),
        ],
        "curl": _registry_rules(),
    }
    with tempfile.TemporaryDirectory() as td:
        base = pathlib.Path(td) / "python"
        base.mkdir(parents=True)
        code, _out, _err, calls = _run(
            "python", "cleanup_packages", ("--versions", "1", "--days", "7"), fixture, {}, base
        )
    assert code == 0
    deletes = [c for c in calls if "DELETE" in c.split("\t")]
    assert len(deletes) == 1, deletes
    assert deletes[0].endswith("packages/container/ci-vm-bake/versions/21"), deletes
    assert not any("/versions/22" in c for c in deletes)


# --------------------------------------------------------------------------- PHASE 3's KEEP SET (PLAN-ghcr-registry-cleanup G2). Each case below fails on the code before the keep set: `should_retain` alone deleted every one of these versions. ---------------------------------------------------------------------------


def _old_versions(count: int, tagged: dict | None = None, start: int = 100) -> list:
    """`count` versions newest first, ids `start` downward, every one far outside a 14-day window; `tagged` maps an index to its tags."""
    tagged = tagged or {}
    return [_image_version(start - i, ago(30.5 + i), tagged.get(i)) for i in range(count)]


def _keep_set_fixture(rdc: list, *, curl: list | None = None, extra_gh: tuple = ()) -> dict:
    return {
        "gh": [
            rule("packages/container/rdc/versions?", json_body=rdc),
            rule("packages/container/renet/versions?", json_body=[]),
            rule("packages/container/server/versions?", json_body=[]),
            rule("packages/container/ci-vm-bake/versions?", json_body=[]),
            *extra_gh,
        ],
        "curl": curl if curl is not None else _registry_rules(),
    }


def test_phase_3_keeps_a_channel_tagged_version_past_the_window_and_the_count() -> None:
    """`server:stable` sat at index 728, 44 days old (Context 7): a channel tag keeps a version beyond index 20 and older than 14 days."""
    versions = _old_versions(25, {22: ["1.4.1", "stable"]})
    code, _out, err, _calls = _port_alone(
        "cleanup_packages", ("--dry-run",), _keep_set_fixture(versions)
    )
    assert code == 0
    assert "Would delete version: 78 " not in err, err
    assert "Keeping version: 78 (tags: 1.4.1, stable): channel tag stable" in err
    for gone in (80, 79, 77, 76):
        assert "Would delete version: %d (" % gone in err, gone
    assert "Package rdc: would delete 4 of 25 versions" in err


def test_phase_3_keeps_a_release_tag_inside_the_contract_window() -> None:
    """The newest `--versions` release tags (`X.Y.Z`) are kept by `retention_contract.tag_retention_plan`, the window Phases 1 and 2 share; the release tag past it goes."""
    versions = _old_versions(6, {2: ["1.0.4"], 3: ["1.0.3"], 4: ["1.0.2"]})
    code, _out, err, _calls = _port_alone(
        "cleanup_packages",
        ("--dry-run", "--versions", "2", "--days", "7"),
        _keep_set_fixture(versions),
    )
    assert code == 0
    assert (
        "Keeping version: 98 (tags: 1.0.4): release tag 1.0.4 is inside the newest 2 "
        "strict-semver tags" in err
    )
    assert "Keeping version: 97 (tags: 1.0.3): release tag 1.0.3 is inside the newest 2" in err
    assert "Would delete version: 96 (tags: 1.0.2," in err
    assert "Would delete version: 95 (tags: ," in err
    assert "Package rdc: would delete 2 of 6 versions" in err


def test_phase_3_keeps_the_untagged_children_of_a_kept_image_index() -> None:
    """A multi-arch index names its per-arch children by digest, and they are untagged; deleting one breaks the kept index. Version 79 (index 21, `stable`) names 78 and 77."""
    versions = _old_versions(25, {21: ["3.0.1", "stable", "latest", "edge"]})
    code, _out, err, calls = _port_alone(
        "cleanup_packages",
        ("--dry-run",),
        _keep_set_fixture(versions, curl=_registry_rules({79: [78, 77]})),
    )
    assert code == 0
    assert "Keeping version: 78 (tags: ): named by kept index 79" in err
    assert "Keeping version: 77 (tags: ): named by kept index 79" in err
    for gone in (80, 76):
        assert "Would delete version: %d (" % gone in err, gone
    assert "Package rdc: would delete 2 of 25 versions" in err
    # Read: the 20 versions of the count window, the tagged index and its two children (a nested index would show its own), and nothing it deletes.
    manifests = [a for c in calls_of(calls, "curl") for a in c if "/manifests/" in a]
    assert len(manifests) == 23, manifests
    assert not any(a.endswith((_digest(80), _digest(76))) for a in manifests)


def test_phase_3_keeps_the_children_of_an_index_kept_only_by_age_beyond_the_count() -> None:
    """A version past `--versions` that the retention window alone keeps is a kept index too: its untagged old child (version 96) stays. Control: the old untagged version no kept index names (95) still goes."""
    versions = [
        _image_version(100, ago(1.5)),
        _image_version(99, ago(2.5)),
        _image_version(98, ago(3.5)),  # index 2: past --versions 2, kept by age (7 days)
        _image_version(97, ago(30.5)),  # named by 98
        _image_version(96, ago(31.5)),  # named by nothing
    ]
    code, _out, err, _calls = _port_alone(
        "cleanup_packages",
        ("--dry-run", "--versions", "2", "--days", "7"),
        _keep_set_fixture(versions, curl=_registry_rules({98: [97]})),
    )
    assert code == 0
    assert "Keeping version: 97 (tags: ): named by kept index 98" in err, err
    assert "Would delete version: 97 (" not in err
    assert "Would delete version: 96 (" in err
    assert "Package rdc: would delete 1 of 5 versions" in err


def test_phase_3_an_unreadable_index_keeps_its_package_and_fails_the_run() -> None:
    """Fail closed: when a kept index's children cannot be read, nothing of that package is deleted, the run latches as failed, and the other packages still run."""
    rdc = _old_versions(25, {21: ["stable"]})
    renet = [_image_version(2, ago(1.5), ["latest"]), _image_version(1, ago(400.5))]
    fixture = _keep_set_fixture(
        rdc,
        curl=_registry_rules(unreadable=(79,)),
        extra_gh=(rule("-X", "DELETE", "packages/container", rc=0, raw=""),),
    )
    fixture["gh"][1] = rule("packages/container/renet/versions?", json_body=renet)
    code, out, err, calls = _port_alone(
        "cleanup_packages", ("--versions", "1", "--days", "7"), fixture, {"GITHUB_ACTIONS": "true"}
    )
    assert code == 0
    deletes = [c for c in calls if "DELETE" in c.split("\t")]
    assert [d.rsplit("/", 1)[-1] for d in deletes] == ["1"], deletes
    assert not any("container/rdc/" in d for d in deletes)
    assert (
        "::error title=GHCR keep set unreadable::rdc: kept every version this run, because the "
        "manifest of version 79 (%s) could not be read" % _digest(79)
    ) in out
    assert "Package rdc:" not in err
    assert "Package renet: deleted 1 of 2 versions" in err


def test_phase_3_a_missing_registry_token_keeps_the_package_and_a_dry_run_does_not_latch() -> None:
    """No pull token, no children: a package with something to delete is kept whole. A dry run names it as a warning and leaves the latch alone (no `::error`)."""
    versions = _old_versions(25, {21: ["stable"]})
    code, out, err, _calls = _port_alone(
        "cleanup_packages",
        ("--dry-run",),
        _keep_set_fixture(versions, curl=_registry_rules(token_rc=22)),
        {"GITHUB_ACTIONS": "true"},
    )
    assert code == 0
    assert (
        "[DRY-RUN] rdc: kept every version this run, because no registry token for rediacc/rdc"
        in err
    )
    assert "::error" not in out
    assert "Would delete version" not in err


def test_phase_3_a_package_with_nothing_to_delete_reads_no_manifest() -> None:
    """The keep set reads children only when the package has a version to delete, so a package wholly inside the window costs no registry call."""
    versions = [_image_version(3, ago(1.5), ["stable"]), _image_version(2, ago(2.5))]
    code, _out, err, calls = _port_alone(
        "cleanup_packages", ("--dry-run",), _keep_set_fixture(versions, curl=[])
    )
    assert code == 0
    assert calls_of(calls, "curl") == []
    assert "Package rdc: would delete 0 of 2 versions" in err


# --------------------------------------------------------------------------- --audit-packages (PLAN-ghcr-registry-cleanup G1) ---------------------------------------------------------------------------


def _run_audit(fixture: dict) -> tuple[int, str, str, list[str]]:
    """`python3 -m rediacc_ci.housekeeping.cleanup_versions --audit-packages` over the recording fakes."""
    with tempfile.TemporaryDirectory() as td:
        base = pathlib.Path(td)
        log_path = base / "calls.log"
        log_path.write_text("", encoding="utf-8")
        env = {
            "PATH": _stub_bin(base),
            "HOME": str(base),
            "LC_ALL": "C",
            "TZ": "UTC",
            "PYTHONPATH": str(ROOT / ".ci"),
            "PYTHONDONTWRITEBYTECODE": "1",
            "FAKE_LOG": str(log_path),
            "FAKE_FIXTURE": str(_write_fixture(base, fixture)),
            "GH_TOKEN": GH_TOKEN,
        }
        proc = subprocess.run(
            [sys.executable, "-m", "rediacc_ci.housekeeping.cleanup_versions", "--audit-packages"],
            capture_output=True,
            env=env,
            check=False,
            cwd=str(base),
            timeout=120,
        )
        calls = [line for line in log_path.read_text(encoding="utf-8").splitlines() if line]
    return proc.returncode, proc.stdout.decode(), proc.stderr.decode(), calls


def _audit_fixture(*, listed: list[str], missing: tuple = (), list_rc: int = 0) -> dict:
    """The org listing names `listed`; every GHCR_PACKAGES name not in `missing` answers a direct GET; `rdc` holds one old and one young staging tag."""
    gh = [
        rule(
            "packages?package_type=container",
            json_body=[{"name": n} for n in listed],
            rc=list_rc,
        ),
        rule(
            "packages/container/rdc/versions?",
            json_body=[
                _package_version(1253038485, ago(78.5), ["staging-w7p4w-canary-985906"]),
                _package_version(1253038486, ago(2.5), ["staging-fresh-1"]),
                _package_version(7, ago(90.5), ["3.0.1", "stable"]),
            ],
        ),
        rule("/versions?", json_body=[]),
    ]
    for name in cv.GHCR_PACKAGES:
        if name in missing:
            gh.append(rule("packages/container/" + name, rc=1, stderr="gh: Not Found (HTTP 404)\n"))
        else:
            gh.append(rule("packages/container/" + name, json_body={"name": name}))
    return {"gh": gh}


def test_audit_packages_names_a_private_package_the_listing_hides() -> None:
    """The org listing omits a private package (`ci-vm-bake`, Context 1); the direct GET finds it, and the audit names it listed-by-GET-only."""
    code, out, _err, calls = _run_audit(
        _audit_fixture(listed=["devcontainer", "renet", "rdc", "server"])
    )
    assert code == 0, out
    assert "listed-by-GET-only: ci-vm-bake" in out
    assert "listed-only: devcontainer" in out
    assert "listed-by-GET-only: rdc" not in out
    # Read-only: no DELETE, and every package either read found is scanned.
    assert not any("DELETE" in c.split("\t") for c in calls)
    scanned = {c.split("/versions?")[0].rsplit("/", 1)[-1] for c in calls if "/versions?" in c}
    assert scanned == {"ci-vm-bake", "devcontainer", "renet", "rdc", "server"}


def test_audit_packages_names_a_staging_tag_older_than_seven_days_only() -> None:
    code, out, _err, _calls = _run_audit(
        _audit_fixture(listed=["devcontainer", "renet", "rdc", "server"])
    )
    assert code == 0
    assert "stale: rdc version 1253038485 tag staging-w7p4w-canary-985906 created" in out
    assert "staging-fresh-1" not in out
    assert "1 stale staging version(s)" in out


def test_audit_packages_names_a_missing_package_and_fails_on_an_unread_listing() -> None:
    code, out, _err, _calls = _run_audit(
        _audit_fixture(listed=["renet", "rdc"], missing=("server",))
    )
    assert code == 0
    assert "missing: server (GHCR_PACKAGES names it, a direct GET answers 404)" in out
    code, out, _err, _calls = _run_audit(_audit_fixture(listed=[], list_rc=1))
    assert code == 1
    assert "UNREADABLE: the org package listing failed" in out


def test_audit_packages_takes_no_other_argument() -> None:
    assert cv.main(["--audit-packages", "--dry-run"]) == 2


# --------------------------------------------------------------------------- PHASE 4: GITHUB DEPLOYMENTS ---------------------------------------------------------------------------


def _deployments(*rows: tuple[int, str, str]) -> list:
    return [{"id": i, "environment": e, "created_at": c} for i, e, c in rows]


def test_phase_4_keeps_two_per_environment_and_none_for_a_closed_pr() -> None:
    result = sides(
        "cleanup_deployments",
        argv=("--dry-run",),
        fixture={
            "gh": [
                rule("pr", "list", json_body=[{"number": 7}]),
                rule(
                    "deployments?per_page=100",
                    json_body=_deployments(
                        (1, "edge", ago(3.5)),
                        (2, "edge", ago(2.5)),
                        (3, "edge", ago(1.5)),
                        (4, "pr-7", ago(1.5)),
                        (5, "pr-9", ago(1.5)),
                    ),
                ),
            ]
        },
    )
    err = result[2].decode()
    # edge keeps the two newest (3, 2) and drops the oldest (1).
    assert "[DRY-RUN] Would delete: 1 (edge," in err
    assert "Would delete: 2 (edge" not in err
    # pr-7 is OPEN, so it keeps 2 of its 1; pr-9 is closed, so keep 0.
    assert "Would delete: 4 (pr-7" not in err
    assert "[DRY-RUN] Would delete: 5 (pr-9," in err
    assert (
        "Deployments ("
        + GH_REPO
        + "): deleted 2 of 5 (keeping 2 per environment, 0 for closed-PR pr-*)"
    ) in err


def test_phase_4_falls_back_to_keep_n_when_the_open_pr_lookup_fails() -> None:
    """FAILS OPEN, deliberately, and the twin's comment says why: its worst case is retaining too much history. Compare with Phase 5b below, which skips."""
    result = sides(
        "cleanup_deployments",
        argv=("--dry-run",),
        fixture={
            "gh": [
                rule("pr", "list", rc=1),
                rule(
                    "deployments?per_page=100",
                    json_body=_deployments(
                        (1, "pr-9", ago(3.5)), (2, "pr-9", ago(2.5)), (3, "pr-9", ago(1.5))
                    ),
                ),
            ]
        },
    )
    err = result[2].decode()
    assert "Could not list open PRs; pr-* deployments fall back to keep-2" in err
    assert "[DRY-RUN] Would delete: 1 (pr-9," in err
    assert "Would delete: 2 (pr-9" not in err


def test_phase_4_sets_a_deployment_inactive_before_deleting_it() -> None:
    result = sides(
        "cleanup_deployments",
        fixture={
            "gh": [
                rule("pr", "list", json_body=[]),
                rule(
                    "deployments?per_page=100",
                    json_body=_deployments((1, "pr-9", ago(3.5))),
                ),
                rule("statuses", "-X", "POST"),
                rule("-X", "DELETE", "deployments/1"),
            ]
        },
    )
    calls = calls_of(result[3], "gh")
    assert calls[2] == [
        "api",
        ("repos/" + GH_REPO + "/deployments/1/statuses"),
        "-X",
        "POST",
        "-f",
        "state=inactive",
    ]
    assert calls[3] == ["api", "-X", "DELETE", ("repos/" + GH_REPO + "/deployments/1")]
    assert b"deleted 1 of 1" in result[2]


def test_phase_4_multi_page_deployments_are_flattened_not_dropped() -> None:
    """`--paginate` emits one array per page and the twin slurps them. A port that read one document would keep everything on page 2."""
    page = json.dumps(_deployments((1, "edge", ago(3.5)), (2, "edge", ago(2.5))))
    page2 = json.dumps(_deployments((3, "edge", ago(1.5)), (4, "edge", ago(0.5))))
    result = sides(
        "cleanup_deployments",
        argv=("--dry-run",),
        fixture={
            "gh": [
                rule("pr", "list", json_body=[]),
                rule("deployments?per_page=100", raw=page + "\n" + page2 + "\n"),
            ]
        },
    )
    err = result[2].decode()
    assert "deleted 2 of 4" in err
    assert "[DRY-RUN] Would delete: 1 (edge," in err
    assert "[DRY-RUN] Would delete: 2 (edge," in err


def test_phase_4_budget_exhaustion_breaks_out_of_both_loops() -> None:
    """`break 2`. With the budget gone, the SECOND environment must not be processed at all, which only the call log can show."""
    result = sides(
        "cleanup_deployments",
        fixture={
            "gh": [
                rule("pr", "list", json_body=[]),
                rule(
                    "deployments?per_page=100",
                    json_body=_deployments(
                        (1, "aaa", ago(3.5)),
                        (2, "aaa", ago(2.5)),
                        (3, "aaa", ago(1.5)),
                        (4, "zzz", ago(3.5)),
                        (5, "zzz", ago(2.5)),
                        (6, "zzz", ago(1.5)),
                    ),
                ),
                rule("statuses", "-X", "POST"),
                rule("-X", "DELETE", "deployments/"),
            ]
        },
        env={"MAX_DELETES_PER_RUN": "0"},
    )
    assert b"Phase 4: hit MAX_DELETES_PER_RUN=0" in result[2]
    assert len([c for c in result[3] if "-X\tDELETE" in c]) == 0
    assert result[2].decode().count("hit MAX_DELETES_PER_RUN") == 1


# --------------------------------------------------------------------------- PHASE 5: CLOUDFLARE PAGES PREVIEW DEPLOYMENTS ---------------------------------------------------------------------------


def _cf_pages(*rows: tuple[str, str, str], success: bool = True) -> dict:
    return {
        "success": success,
        "result": [
            {"id": i, "created_on": c, "deployment_trigger": {"metadata": {"branch": b}}}
            for i, c, b in rows
        ],
    }


@pytest.mark.parametrize("missing", ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID"])
def test_the_cloudflare_phases_skip_when_either_credential_is_unset(missing: str) -> None:
    """Four phases share this guard and each has its own wording. An empty env
    value is UNSET here, which is the distinction `[[ -z "${X:-}" ]]` makes."""
    for phase, text in (
        ("cleanup_cf_pages", "skipping CF Pages cleanup"),
        ("cleanup_preview_workers", "skipping Worker cleanup"),
        ("cleanup_d1_databases", "skipping D1 cleanup"),
        ("cleanup_orphan_turnstile_widgets", "skipping Turnstile cleanup"),
    ):
        result = sides(phase, env=cf_env(**{missing: ""}))
        assert text.encode() in result[2], phase
        assert result[3] == [], "no call may be made without credentials"


def test_phase_5_skips_the_latest_deployment_per_branch_and_reaps_the_rest() -> None:
    """The CF API refuses to delete the newest deployment of a branch, so the phase computes that set with `group_by` and counts the skips separately."""
    result = sides(
        "cleanup_cf_pages",
        argv=("--dry-run", "--versions", "0", "--days", "7"),
        fixture={
            "curl": [
                rule(
                    "pages/projects/rediacc/deployments",
                    json_body=_cf_pages(
                        ("d3", ago(1.5), "main"),
                        ("d2", ago(40.5), "main"),
                        ("d1", ago(41.5), "feature"),
                    ),
                )
            ]
        },
        env=cf_env(),
    )
    err = result[2].decode()
    assert "[DRY-RUN] Would delete CF deployment: d2 (branch: main," in err
    assert "Would delete CF deployment: d3" not in err, "newest on main is undeletable"
    assert "Would delete CF deployment: d1" not in err, "only deployment on feature"
    assert (
        "CF Pages (rediacc): would delete 0 of 3 preview deployments (2 latest-per-branch, skipped)"
        in err
    )


def test_phase_5_really_deletes_with_force_and_counts_the_success_flag() -> None:
    result = sides(
        "cleanup_cf_pages",
        argv=("--versions", "0", "--days", "7"),
        fixture={
            "curl": [
                rule(
                    "deployments/d2?force=true",
                    "-X DELETE",
                    json_body={"success": True},
                ),
                rule(
                    "pages/projects/rediacc/deployments",
                    json_body=_cf_pages(("d3", ago(1.5), "main"), ("d2", ago(40.5), "main")),
                ),
            ]
        },
        env=cf_env(),
    )
    curls = calls_of(result[3], "curl")
    assert curls[1][:5] == [
        "-s",
        "-X",
        "DELETE",
        (
            CF_API_BASE
            + "/accounts/fixture-account/pages/"
            + "projects/rediacc/deployments/d2?force=true"
        ),
        "-H",
    ]
    assert b"CF Pages (rediacc): deleted 1 of 2" in result[2]


def test_phase_5_a_delete_that_reports_success_false_is_a_warning_not_a_failure() -> None:
    result = sides(
        "cleanup_cf_pages",
        argv=("--versions", "0", "--days", "7"),
        fixture={
            "curl": [
                rule("-X DELETE", json_body={"success": False, "errors": ["nope"]}),
                rule(
                    "pages/projects",
                    json_body=_cf_pages(("d3", ago(1.5), "main"), ("d2", ago(40.5), "main")),
                ),
            ]
        },
        env=cf_env(),
    )
    assert b"Failed to delete CF deployment: d2 (branch: main)" in result[2]
    assert b"CF Pages (rediacc): deleted 0 of 2" in result[2]
    assert result[0] == 0


def test_phase_5_a_failed_list_page_breaks_the_pagination_loop() -> None:
    result = sides(
        "cleanup_cf_pages",
        argv=("--dry-run",),
        fixture={"curl": [rule("pages/projects", json_body={"success": False})]},
        env=cf_env(),
    )
    err = result[2].decode()
    assert "CF API request failed on page 1" in err
    assert (
        "CF Pages (rediacc): would delete 0 of 0 preview deployments (0 latest-per-branch, skipped)"
        in err
    )


def test_phase_5_pagination_asks_for_page_2_only_when_page_1_was_full() -> None:
    """`per_page=25`, and the loop stops the moment a page is short. Only the
    call log shows that the second request was or was not made."""
    full = _cf_pages(*[("d%02d" % i, ago(40.5 + i), "b%02d" % i) for i in range(25)])
    result = sides(
        "cleanup_cf_pages",
        argv=("--dry-run",),
        fixture={
            "curl": [
                # `&page=2`, not `page=2`: `per_page=25` CONTAINS `page=2`, and the
                # first version of this fixture matched page 1 with the page-2 rule for exactly that reason.
                rule("&page=2", json_body=_cf_pages(("d99", ago(80.5), "b99"))),
                rule("&page=1", json_body=full),
            ]
        },
        env=cf_env(),
    )
    urls = [c[3] for c in calls_of(result[3], "curl")]
    assert any("&page=1" in u for u in urls)
    assert any("&page=2" in u for u in urls), urls
    assert not any("&page=3" in u for u in urls), "page 2 was short, so there is no page 3"
    assert b"would delete 0 of 26 preview deployments (26 latest-per-branch, skipped)" in result[2]


# --------------------------------------------------------------------------- PHASE 5b: ORPHANED PER-PR PREVIEW WORKERS ---------------------------------------------------------------------------


def test_phase_5b_fails_closed_when_the_open_pr_list_is_unreadable() -> None:
    """The mirror image of Phase 4. Here the worst case is deleting a LIVE preview, so an unreadable PR list skips the phase and no curl is made."""
    result = sides(
        "cleanup_preview_workers",
        fixture={"gh": [rule("pr", "list", rc=1)]},
        env=cf_env(),
    )
    assert b"SKIPPING Worker cleanup rather than deleting on incomplete data" in result[2]
    assert calls_of(result[3], "curl") == []


def test_phase_5b_deletes_only_pr_workers_whose_pr_is_closed() -> None:
    result = sides(
        "cleanup_preview_workers",
        fixture={
            "gh": [rule("pr", "list", json_body=[{"number": 7}])],
            "curl": [
                rule("-X DELETE", "scripts/pr-3", json_body={"success": True}),
                rule(
                    "workers/scripts",
                    json_body={
                        "success": True,
                        "result": [{"id": "pr-3"}, {"id": "pr-7"}, {"id": "www-production"}],
                    },
                ),
            ],
        },
        env=cf_env(),
    )
    err = result[2].decode()
    assert "Deleted Worker: pr-3 (PR #3 closed)" in err
    assert "pr-7" not in err, "PR 7 is open"
    assert "Workers: 3 script(s) seen, 1 orphan(s) deleted" in err


def test_phase_5b_does_not_charge_the_delete_budget() -> None:
    """HAZARD 3, and the budget is the only way to see it.

    `MAX_DELETES_PER_RUN=1` with TWO orphans: if the success arm called
    `record_delete` like every other phase, the second delete would trip the budget and print the deferral line. It does not, so both go.
    """
    result = sides(
        "cleanup_preview_workers",
        fixture={
            "gh": [rule("pr", "list", json_body=[])],
            "curl": [
                rule("-X DELETE", json_body={"success": True}),
                rule(
                    "workers/scripts",
                    json_body={"success": True, "result": [{"id": "pr-3"}, {"id": "pr-4"}]},
                ),
            ],
        },
        env=cf_env(MAX_DELETES_PER_RUN="1"),
    )
    err = result[2].decode()
    assert "Deleted Worker: pr-3" in err
    assert "Deleted Worker: pr-4" in err
    assert "hit MAX_DELETES_PER_RUN" not in err
    assert "Workers: 2 script(s) seen, 2 orphan(s) deleted" in err


def test_phase_5b_dry_run_says_would_be_deleted() -> None:
    result = sides(
        "cleanup_preview_workers",
        argv=("--dry-run",),
        fixture={
            "gh": [rule("pr", "list", json_body=[])],
            "curl": [
                rule("workers/scripts", json_body={"success": True, "result": [{"id": "pr-3"}]})
            ],
        },
        env=cf_env(),
    )
    err = result[2].decode()
    assert "[DRY-RUN] Would delete Worker: pr-3 (PR #3 closed)" in err
    assert "Workers: 1 script(s) seen, 1 orphan(s) would be deleted" in err
    assert calls_of(result[3], "curl")[-1][2] == "GET", "no DELETE in a dry run"


# --------------------------------------------------------------------------- PHASE 6: GITHUB ENVIRONMENTS ---------------------------------------------------------------------------


def test_phase_6_is_a_403_by_design_and_stops_after_the_first_one() -> None:
    """HAZARD 4. `check:ci-app-admin-perm` forbids the permission this needs, so the 403 arm logs at INFO and breaks rather than warning per environment."""
    result = sides(
        "cleanup_environments",
        fixture={
            "gh": [
                rule(
                    ("repos/" + GH_REPO + "/environments"),
                    "--jq",
                    json_body={
                        "environments": [
                            {"name": "pr-1", "created_at": ago(9.5), "updated_at": ago(9.5)},
                            {"name": "pr-2", "created_at": ago(9.5), "updated_at": ago(9.5)},
                            {"name": "edge", "created_at": ago(9.5), "updated_at": ago(9.5)},
                        ]
                    },
                ),
                rule("pr", "view", "1", json_body={"state": "OPEN"}),
                rule("pr", "view", "2", json_body={"state": "MERGED"}),
                rule("-X", "DELETE", "environments/", rc=1),
            ]
        },
        env={"DEBUG": "true"},
    )
    err = result[2].decode()
    assert "[DEBUG]   Found 2 pr-* environments" in err, "edge must not be in scope"
    assert (
        "Environment pr-2 left in place (by design: the App is barred from Administration:write)"
        in err
    )
    assert ("Environments (" + GH_REPO + "): deleted 0 of 2 pr-* environments") in err


def test_phase_6_says_nothing_to_do_when_there_are_no_pr_environments() -> None:
    result = sides(
        "cleanup_environments",
        fixture={"gh": [rule("environments", json_body={"environments": []})]},
    )
    assert b"No stale preview environments to clean up" in result[2]
    assert b"Environments (%s):" % GH_REPO.encode() not in result[2]


# --------------------------------------------------------------------------- PHASE 7: CLOUDFLARE D1 PREVIEW DATABASES ---------------------------------------------------------------------------


def test_phase_7_deletes_a_closed_prs_database_and_keeps_an_open_ones() -> None:
    result = sides(
        "cleanup_d1_databases",
        fixture={
            "gh": [
                rule("pr", "view", "7", json_body={"state": "OPEN"}),
                rule("pr", "view", "3", json_body={"state": "CLOSED"}),
            ],
            "curl": [
                rule("-X DELETE", "d1/database/uuid-3", json_body={"success": True}),
                rule(
                    "d1/database?per_page=100",
                    json_body={
                        "success": True,
                        "result": [
                            {"name": "account-db-pr-3", "uuid": "uuid-3"},
                            {"name": "account-db-pr-7", "uuid": "uuid-7"},
                            {"name": "account-db-production", "uuid": "uuid-p"},
                        ],
                    },
                ),
            ],
        },
        env=cf_env(),
    )
    err = result[2].decode()
    assert "Deleted D1 database: account-db-pr-3 (PR #3 state: CLOSED)" in err
    assert "D1 databases: deleted 1 of 2 (1 open PRs, skipped)" in err


def test_phase_7_reports_an_unreadable_list_and_stops() -> None:
    result = sides(
        "cleanup_d1_databases",
        fixture={"curl": [rule("d1/database", json_body={"success": False})]},
        env=cf_env(),
    )
    assert b"D1 list API request failed, skipping D1 cleanup" in result[2]


def test_phase_7_says_none_found_when_no_database_matches_the_pattern() -> None:
    result = sides(
        "cleanup_d1_databases",
        fixture={
            "curl": [
                rule(
                    "d1/database",
                    json_body={"success": True, "result": [{"name": "prod", "uuid": "u"}]},
                )
            ]
        },
        env=cf_env(),
    )
    assert b"No pr-* D1 databases found" in result[2]


# --------------------------------------------------------------------------- PHASE 7b: ORPHAN PER-PR TURNSTILE WIDGETS ---------------------------------------------------------------------------


def _widgets(*rows: tuple[str, str]) -> dict:
    return {
        "success": True,
        "result": [{"name": n, "sitekey": "key-" + n, "created_on": c} for n, c in rows],
    }


def test_phase_7b_holds_a_widget_inside_the_24h_grace_and_reaps_an_older_one() -> None:
    """The grace window exists so `ops-cleanup-preview.yml` always wins the race. The hold line rounds the remaining hours UP, in integer arithmetic."""
    result = sides(
        "cleanup_orphan_turnstile_widgets",
        fixture={
            "gh": [rule("pr", "view", json_body={"state": "CLOSED"})],
            "curl": [
                rule("-X DELETE", "challenges/widgets/", json_body={"success": True}),
                rule(
                    "challenges/widgets?per_page=100",
                    json_body=_widgets(
                        ("rediacc-console-pr-3", ago(12.5 / 24)),
                        ("rediacc-console-pr-4", ago(9.5)),
                        ("rediacc-console", ago(400.5)),
                    ),
                ),
            ],
        },
        env=cf_env(DEBUG="true"),
    )
    err = result[2].decode()
    assert (
        "Holding Turnstile widget: rediacc-console-pr-3 (PR #3 CLOSED, only 12h old; 12h grace remaining)"
        in err
    )
    assert "Deleted Turnstile widget: rediacc-console-pr-4 (PR #4 state: CLOSED)" in err
    assert "Turnstile widgets: deleted 1 of 2 (1 open or in grace, skipped)" in err
    assert "rediacc-console," not in err, "the production widget is never in scope"


def test_phase_7b_keeps_a_widget_whose_pr_is_open() -> None:
    result = sides(
        "cleanup_orphan_turnstile_widgets",
        argv=("--dry-run",),
        fixture={
            "gh": [rule("pr", "view", json_body={"state": "OPEN"})],
            "curl": [
                rule("challenges/widgets", json_body=_widgets(("rediacc-console-pr-3", ago(90.5))))
            ],
        },
        env=cf_env(),
    )
    assert b"Turnstile widgets: would delete 0 of 1 (1 open or in grace, skipped)" in result[2]
    assert calls_of(result[3], "curl")[-1][2] == "GET"


def test_phase_7b_says_none_found_when_only_the_production_widget_exists() -> None:
    result = sides(
        "cleanup_orphan_turnstile_widgets",
        fixture={
            "curl": [rule("challenges/widgets", json_body=_widgets(("rediacc-console", ago(9.5))))]
        },
        env=cf_env(),
    )
    assert b"No per-PR Turnstile widgets found" in result[2]


def test_the_two_sides_agree_on_ages_that_are_not_near_a_boundary() -> None:
    """The control for the whole time discipline in this file.

    Both sides call `date -u +%s` for themselves, seconds apart. Every fixture above sits at a half-day or half-hour offset so no printed whole number can flip between the two runs. This case proves the discipline holds by driving the one phase that prints BOTH an hours figure and a days figure.
    """
    for offset in (12.5 / 24, 6.25 / 24, 23.4 / 24):
        result = sides(
            "cleanup_orphan_turnstile_widgets",
            fixture={
                "gh": [rule("pr", "view", json_body={"state": "CLOSED"})],
                "curl": [
                    rule(
                        "challenges/widgets",
                        json_body=_widgets(("rediacc-console-pr-3", ago(offset))),
                    )
                ],
            },
            env=cf_env(DEBUG="true"),
        )
        assert b"Holding Turnstile widget" in result[2], offset


# --------------------------------------------------------------------------- PHASE 8: R2 ORPHANS
#
# Six sub-phases in one function, and they run 8a, 8b, 8c, 8d, 8f, 8e -- the labels really are out of order in the twin. The fixtures below default every listing to EMPTY and each case turns on the one prefix it cares about, because a fixture that answered everything would make each case depend on the other five.
# ---------------------------------------------------------------------------

R2_ENV = {
    "CLOUDFLARE_R2_ACCESS_KEY_ID": "fixture-access-key",
    "CLOUDFLARE_R2_SECRET_ACCESS_KEY": "fixture-secret-key",
    "CLOUDFLARE_R2_ENDPOINT": CLOUDFLARE_R2_ENDPOINT,
}


def r2_fixture(*extra_aws: dict, gh: list | None = None) -> dict:
    """The empty R2: every listing empty, every prefix undatable, no uploads.

    `extra_aws` rules are tried FIRST, so a case overrides exactly what it needs.
    """
    return {
        "aws": [
            *extra_aws,
            # `--query 'Contents[0].LastModified' --output text` prints the four characters `None` for a prefix with no objects, and the twin tests
            # for that string explicitly.
            rule("list-objects-v2", "Contents[0].LastModified", raw="None\n"),
            rule("list-objects-v2", "ends_with(Key", raw="\n"),
            # `--query 'Uploads[]...'` renders `null`, not `[]`, when the bucket has no multipart uploads in flight. See HAZARD in `_soft_length_text`.
            rule("list-multipart-uploads", raw="null\n"),
            rule("s3", "rm"),
            rule("s3", "ls", raw=""),
            HEAD_404,
        ],
        "gh": gh if gh is not None else [rule("tags", raw="")],
    }


def pre_line(name: str) -> str:
    """One line of `aws s3 ls` output for a common prefix."""
    return "                           PRE %s\n" % name


def test_phase_8_skips_without_r2_credentials_and_makes_no_call() -> None:
    result = sides("cleanup_r2", fixture=r2_fixture(), env={"CLOUDFLARE_R2_ENDPOINT": ""})
    assert b"CLOUDFLARE_R2_ENDPOINT not set, skipping R2 cleanup" in result[2]
    assert result[3] == []


def test_phase_8a_reaps_a_dryrun_prefix_older_than_the_window() -> None:
    result = sides(
        "cleanup_r2",
        fixture=r2_fixture(
            rule(("ls s3://" + RELEASES_BUCKET + "/cli/ "), raw=pre_line("dryrun-abc/")),
            rule("--prefix cli/dryrun-abc/", raw="%s\n" % ago(30.5)),
        ),
        env=R2_ENV,
    )
    err = result[2].decode()
    assert ("Deleted s3://" + RELEASES_BUCKET + "/cli/dryrun-abc/ (dryrun 30d old)") in err
    assert "8a: processed 6 format dirs, deleted 1 dryrun prefix(es)" in err
    rm_calls = [c for c in calls_of(result[3], "aws") if c[:2] == ["s3", "rm"]]
    assert rm_calls[0] == [
        "s3",
        "rm",
        ("s3://" + RELEASES_BUCKET + "/cli/dryrun-abc/"),
        "--recursive",
        "--endpoint-url",
        CLOUDFLARE_R2_ENDPOINT,
        "--quiet",
    ]


def test_phase_8a_holds_a_dryrun_prefix_inside_the_window_and_one_it_cannot_date() -> None:
    result = sides(
        "cleanup_r2",
        fixture=r2_fixture(
            rule(
                ("ls s3://" + RELEASES_BUCKET + "/npm/ "),
                raw=pre_line("dryrun-young/") + pre_line("dryrun-undatable/"),
            ),
            rule("--prefix npm/dryrun-young/", raw="%s\n" % ago(1.5)),
            rule("--prefix npm/dryrun-undatable/", raw="not-a-timestamp\n"),
        ),
        env=R2_ENV,
    )
    assert b"8a: processed 6 format dirs, deleted 0 dryrun prefix(es)" in result[2]
    assert [c for c in calls_of(result[3], "aws") if c[:2] == ["s3", "rm"]] == []


def test_phase_8b_reaps_a_closed_prs_prefix_and_an_over_age_open_one() -> None:
    result = sides(
        "cleanup_r2",
        fixture=r2_fixture(
            rule(
                ("ls s3://" + RELEASES_BUCKET + "/apt/ "), raw=pre_line("pr-3/") + pre_line("pr-7/")
            ),
            rule("--prefix apt/pr-3/", raw="%s\n" % ago(1.5)),
            rule("--prefix apt/pr-7/", raw="%s\n" % ago(30.5)),
            gh=[
                rule("pr", "view", "3", json_body={"state": "CLOSED"}),
                rule("pr", "view", "7", json_body={"state": "OPEN"}),
                rule("tags", raw=""),
            ],
        ),
        env=R2_ENV,
    )
    err = result[2].decode()
    assert ("Deleted s3://" + RELEASES_BUCKET + "/apt/pr-3/ (PR #3 CLOSED)") in err
    # pr-7 is OPEN but 30 days stale, so the age arm reaps it anyway and the PR state is never even looked up.
    assert ("Deleted s3://" + RELEASES_BUCKET + "/apt/pr-7/ (stale 30d)") in err
    assert "8b: deleted 2 PR channel prefix(es)" in err
    assert [c for c in calls_of(result[3], "gh") if c[:2] == ["pr", "view"]] == [
        ["pr", "view", "3", "--repo", GH_REPO, "--json", "state", "--jq", ".state"]
    ]


def test_phase_8b_keeps_an_open_prs_recent_prefix() -> None:
    result = sides(
        "cleanup_r2",
        fixture=r2_fixture(
            rule(("ls s3://" + RELEASES_BUCKET + "/rpm/ "), raw=pre_line("pr-7/")),
            rule("--prefix rpm/pr-7/", raw="%s\n" % ago(1.5)),
            gh=[rule("pr", "view", json_body={"state": "OPEN"}), rule("tags", raw="")],
        ),
        env=R2_ENV,
    )
    assert b"8b: deleted 0 PR channel prefix(es)" in result[2]


def test_phase_8c_deletes_a_legacy_prefix_only_when_it_holds_something() -> None:
    result = sides(
        "cleanup_r2",
        fixture=r2_fixture(
            rule(
                ("ls s3://" + RELEASES_BUCKET + "/staging/"),
                raw="2026-01-01 00:00:00  12 staging/x\n",
            ),
        ),
        env=R2_ENV,
    )
    err = result[2].decode()
    assert ("Deleted s3://" + RELEASES_BUCKET + "/staging/ (legacy)") in err
    assert "packages/ (legacy)" not in err
    assert "cli/latest/ (legacy)" not in err


def test_phase_8d_keeps_a_committed_release_and_reaps_an_aged_orphan() -> None:
    result, _port = sides_lifetime(
        "cleanup_r2",
        fixture=r2_fixture(
            rule(
                ("ls s3://" + RELEASES_BUCKET + "/cli/ "),
                raw=pre_line("v9.0.0/") + pre_line("v9.9.9/"),
            ),
            rule("list-objects-v2", "ends_with(Key", raw="cli/v9.0.0/.released\n"),
            rule("--prefix cli/v9.9.9/", raw="%s\n" % ago(30.5)),
            gh=[rule("tags", json_body=[{"name": "v9.0.0"}])],
        ),
        env=R2_ENV,
    )
    err = result[2].decode()
    # sentinel AND tag: a committed release, `continue`d before any message.
    assert "drift: " not in err
    assert "cli/v9.0.0" not in err
    assert (
        "Deleted s3://"
        + RELEASES_BUCKET
        + "/cli/v9.9.9/ (orphan cli/v9.9.9 (no .released "
        + "sentinel, no git tag, >14d old))"
    ) in err
    assert "8d: deleted 1 orphan versioned prefix(es); found 0 drift finding(s)" in err


def test_phase_8d_holds_a_young_orphan_because_it_may_be_a_release_in_flight() -> None:
    """The message carries a U+2014 EM DASH, which the port spells as an escape so the source holds no em dash byte while the OUTPUT stays identical."""
    result = sides(
        "cleanup_r2",
        fixture=r2_fixture(
            rule(("ls s3://" + RELEASES_BUCKET + "/cli/ "), raw=pre_line("v9.9.9/")),
            rule("--prefix cli/v9.9.9/", raw="%s\n" % ago(1.5)),
        ),
        env=R2_ENV,
    )
    assert (
        "orphan cli/v9.9.9: skipping (younger than 14d or undatable \u2014 may be "
        "an in-flight release)"
    ) in result[2].decode()
    assert b"8d: deleted 0 orphan versioned prefix(es)" in result[2]


def test_phase_8d_never_touches_the_version_this_ci_run_is_releasing() -> None:
    """`IN_FLIGHT_VERSION` short-circuits BEFORE classification, so the prefix is not even datable-checked. The call log is the only place that shows it."""
    result = sides(
        "cleanup_r2",
        fixture=r2_fixture(
            rule(("ls s3://" + RELEASES_BUCKET + "/cli/ "), raw=pre_line("v9.9.9/")),
            rule("--prefix cli/v9.9.9/", raw="%s\n" % ago(30.5)),
        ),
        env=dict(R2_ENV, IN_FLIGHT_VERSION="v9.9.9"),
    )
    assert b"8d: deleted 0 orphan versioned prefix(es)" in result[2]
    assert not any("--prefix cli/v9.9.9/" in " ".join(c) for c in calls_of(result[3], "aws"))


def test_phase_8d_latches_the_run_as_failed_on_drift_in_either_direction() -> None:
    """Drift is NOT auto-healed: two `log_error` lines per finding, a GHA annotation on STDOUT, and a latch the run reports at the very end."""
    result = sides(
        "cleanup_r2",
        fixture=r2_fixture(
            rule(
                ("ls s3://" + RELEASES_BUCKET + "/cli/ "),
                raw=pre_line("v9.0.0/") + pre_line("v9.1.0/"),
            ),
            rule("list-objects-v2", "ends_with(Key", raw="cli/v9.0.0/.released\n"),
            gh=[rule("tags", json_body=[{"name": "v9.1.0"}])],
        ),
        env=dict(R2_ENV, GITHUB_ACTIONS="true"),
    )
    err = result[2].decode()
    assert "drift: cli/v9.0.0/.released exists but git tag v9.0.0 missing" in err
    assert (
        "remediation: re-run CD to tag/release v9.0.0, or scrub via PYTHONPATH=.ci python3 -m rediacc_ci.ops.scrub_sentinel v9.0.0 --execute"
        in err
    )
    assert "drift: git tag v9.1.0 exists but cli/v9.1.0/.released missing" in err
    assert "remediation: re-run CI for v9.1.0, or delete tag v9.1.0" in err
    assert "8d: deleted 0 orphan versioned prefix(es); found 2 drift finding(s)" in err
    # The annotation is an `echo`, so it is on STDOUT, not with the log lines.
    assert (
        b"::error title=Release-state drift::8d: 2 release-state drift finding(s); "
        b"housekeeping refuses to auto-heal." in result[1]
    )


def test_phase_8d_grandfathers_a_version_below_the_pre_contract_floor() -> None:
    """`.ci/config/release-contract-floor.txt` is the ratchet, and drift below it is not actionable. The port reads the fixture root's copy (`_fixture_root`), pinned at the value the twin's goldens were recorded with."""
    result = sides(
        "cleanup_r2",
        fixture=r2_fixture(
            rule(("ls s3://" + RELEASES_BUCKET + "/cli/ "), raw=pre_line("v1.0.0/")),
            rule("list-objects-v2", "ends_with(Key", raw="cli/v1.0.0/.released\n"),
            gh=[rule("tags", raw="")],
        ),
        env=R2_ENV,
    )
    err = result[2].decode()
    # PINNED IN THE FIXTURE, not read from the repository: every release advances the repository's file, and a test that followed it judged the release chain (see FIXTURE_CONTRACT_FLOOR).
    floor = FIXTURE_CONTRACT_FLOOR
    assert "8d: pre-contract floor = %s (versions below this are grandfathered)" % floor in err
    assert "drift:" not in err
    assert "found 0 drift finding(s)" in err


def _npm_listing(channel: str, count: int) -> str:
    return "".join(
        "%s       12 npm/%s/rediacc-cli-%s.tgz\n" % (s3_ago(10.5), channel, v)
        for v in ("1.0.%d" % i for i in range(count))
    ) + "%s       12 npm/%s/rediacc-cli-0.0.0-dev-abc.tgz\n" % (s3_ago(10.5), channel)


def _tree_fixture(root: str, listing: str, *extra: dict) -> dict:
    return r2_fixture(
        *extra,
        rule(("ls s3://" + RELEASES_BUCKET + "/" + root + " --recursive"), raw=listing),
        rule(("ls s3://" + RELEASES_BUCKET + "/" + root + " "), raw=listing),
    )


def test_phase_8f_keeps_the_top_npm_semvers_and_always_zaps_the_dev_pollution() -> None:
    result = sides(
        "cleanup_r2", fixture=_tree_fixture("npm/stable/", _npm_listing("stable", 25)), env=R2_ENV
    )
    err = result[2].decode()
    # 25 semvers, keep the top 20 -> 1.0.0 .. 1.0.4 go, plus the dev file.
    assert "8f: npm tarball retention (keep top 20 semvers; zap 0.0.0-dev)" in err
    assert "Deleted npm/stable/rediacc-cli-1.0.0.tgz (v1.0.0, outside top-20)" in err
    assert "Deleted npm/stable/rediacc-cli-1.0.4.tgz (v1.0.4, outside top-20)" in err
    assert "rediacc-cli-1.0.5.tgz (v1.0.5" not in err
    assert "Deleted npm/stable/rediacc-cli-0.0.0-dev-abc.tgz (0.0.0-dev pollution, 10d)" in err
    assert "8f: deleted 6 stale npm tarball(s)" in err
    assert cv.R2_NPM_KEEP_VERSIONS == 20


def test_phase_8f_applies_the_same_window_to_npm_edge() -> None:
    """No promotion-candidate exception on npm/edge/: the npm tarballs are not promoted from edge, so the window is the whole rule on both channels, as in the twin."""
    result = sides(
        "cleanup_r2",
        argv=("--dry-run",),
        fixture=_tree_fixture("npm/edge/", _npm_listing("edge", 25)),
        env=R2_ENV,
        port_delta=lambda r: (r[0], r[1], _phase_8_wording_delta(r[2]), r[3]),
    )
    err = result[2].decode()
    assert "Would delete s3://" + RELEASES_BUCKET + "/npm/edge/rediacc-cli-1.0.4.tgz" in err
    assert "cli/stable/manifest.json" not in " ".join(
        " ".join(c) for c in calls_of(result[3], "aws")
    )


def test_phase_8f_never_reaches_a_package_tree() -> None:
    """THE PACKAGE TREES ARE NOT 8f's (operator ruling 2026-10-06): each publish prunes `apt/`, `rpm/`, `apk/`, `archlinux/` to what its index lists. 25 old apt semvers are listed and 8f neither lists nor deletes any of them."""
    listing = "".join(
        "%s       12 apt/edge/rediacc-cli_%s_amd64.deb\n" % (s3_ago(10.5), v)
        for v in ("1.0.%d" % i for i in range(25))
    )
    result = sides("cleanup_r2", fixture=_tree_fixture("apt/edge/", listing), env=R2_ENV)
    err = result[2].decode()
    assert "rediacc-cli_1.0.0_amd64.deb" not in err
    assert "8f: deleted 0 stale npm tarball(s)" in err
    for fmt in ("apt", "rpm", "apk", "archlinux"):
        for channel in ("stable", "edge"):
            listed = "s3://%s/%s/%s/" % (RELEASES_BUCKET, fmt, channel)
            assert not any(
                listed in c and "--recursive" in c for c in calls_of(result[3], "aws")
            ), listed


# --------------------------------------------------------------------------- PHASE 8g: R2 RELEASE FOLDERS (not in the twin) ---------------------------------------------------------------------------


def _port_only_env(phase: str, *, argv: tuple[str, ...] = (), fixture: dict, env: dict) -> tuple:
    """`_port_only` with extra environment (the delete budget)."""
    with tempfile.TemporaryDirectory() as td:
        base = pathlib.Path(td) / "python"
        base.mkdir(parents=True)
        return _run("python", phase, argv, fixture, dict(R2_ENV, **env), base)


def _version_names(count: int) -> list[str]:
    """`v1.0.0` .. `v1.<count-1>.0`: minor 9 -> 10 is where a lexical sort and a semver sort part ways."""
    return ["v1.%d.0" % i for i in range(count)]


def _versions_fixture(
    names: list[str], *, stable: str | None = "1.2.0", edge: str | None = "1.0.0"
) -> dict:
    manifests = []
    for channel, version in (("stable", stable), ("edge", edge)):
        if version is None:
            manifests.append(rule("cp", "cli/%s/manifest.json" % channel, rc=1, stderr="404\n"))
        else:
            manifests.append(
                rule("cp", "cli/%s/manifest.json" % channel, raw='{"version":"%s"}' % version)
            )
    return r2_fixture(
        *manifests,
        rule(
            ("ls s3://" + RELEASES_BUCKET + "/cli/v1.1.0/ --recursive"),
            raw=_sized("cli/v1.1.0/rdc", 5_000_000_000),
        ),
        rule(
            ("ls s3://" + RELEASES_BUCKET + "/cli/ "),
            raw="".join(pre_line(n + "/") for n in [*names, "edge", "stable"]),
        ),
    )


def _sized(key: str, size: int) -> str:
    return "2026-01-01 00:00:00 %d %s\n" % (size, key)


def _deleted_prefixes(calls: list[str]) -> list[str]:
    return [
        c[2].removeprefix("s3://%s/" % RELEASES_BUCKET)
        for c in _rm_calls(calls)
        if c[:2] == ["s3", "rm"]
    ]


def test_phase_8g_keeps_the_newest_20_and_the_channel_releases_and_deletes_the_rest() -> None:
    """25 folders, keep 20: v1.0.0..v1.4.0 are outside the window. v1.0.0 (edge) and v1.2.0 (stable) are outside it too but survive only because the channels name them, so exactly v1.1.0, v1.3.0 and v1.4.0 go. The order is semver (v1.10.0 > v1.9.0), not lexical."""
    result = _port_only("cleanup_r2_versions", fixture=_versions_fixture(_version_names(25)))
    err = result[2].decode()
    assert result[0] == 0, err
    assert sorted(_deleted_prefixes(result[3])) == ["cli/v1.1.0/", "cli/v1.3.0/", "cli/v1.4.0/"]
    assert "8g: edge serves v1.0.0 (never deleted)" in err
    assert "8g: stable serves v1.2.0 (never deleted)" in err
    assert "8g: deleted 3 release folder(s), 5.00 GB" in err
    assert cv.DEFAULT_KEEP_VERSIONS == "20"


def test_phase_8g_deletes_nothing_when_a_format_holds_no_more_than_the_window() -> None:
    result = _port_only("cleanup_r2_versions", fixture=_versions_fixture(_version_names(20)))
    assert _deleted_prefixes(result[3]) == []
    assert "8g: deleted 0 release folder(s)" in result[2].decode()


def test_phase_8g_stops_at_the_delete_budget_and_leaves_the_rest_for_the_next_run() -> None:
    result = _port_only_env(
        "cleanup_r2_versions",
        fixture=_versions_fixture(_version_names(25), stable="1.24.0", edge="1.23.0"),
        env={"MAX_DELETES_PER_RUN": "2"},
    )
    err = result[2].decode()
    assert len(_deleted_prefixes(result[3])) == 2
    assert "Phase 8g: hit MAX_DELETES_PER_RUN=2; remaining R2 release folders deferred" in err


def test_phase_8g_dry_run_names_the_deletes_and_makes_none() -> None:
    result = _port_only(
        "cleanup_r2_versions", argv=("--dry-run",), fixture=_versions_fixture(_version_names(25))
    )
    err = result[2].decode()
    assert _rm_calls(result[3]) == []
    assert "[DRY-RUN] Would delete s3://%s/cli/v1.1.0/" % RELEASES_BUCKET in err
    assert "8g: would delete 3 release folder(s), 5.00 GB" in err


def test_phase_8g_fails_closed_when_a_channel_manifest_cannot_be_read() -> None:
    """A stable that cannot be read could be any folder in the window, so nothing is deleted and the run is latched as failed."""
    result = _port_only_env(
        "cleanup_r2_versions",
        fixture=_versions_fixture(_version_names(25), stable=None),
        env={"GITHUB_ACTIONS": "true"},
    )
    assert _deleted_prefixes(result[3]) == []
    assert "8g: could not read a version from cli/stable/manifest.json" in result[2].decode()
    assert b"::error title=R2 release folders unchecked::" in result[1], "the run is latched"


def test_phase_8g_is_part_of_the_production_run_and_not_of_the_differential_one() -> None:
    source = PORT.read_text(encoding="utf-8")
    assert "run_all_phases(r2_versions=True)" in source
    default = inspect.signature(cv.Housekeeping.run_all_phases).parameters["r2_versions"].default
    assert default is False, (
        "the differential run drives run_all_phases() bare, so 8g must stay off by default"
    )


def test_phase_8e_reads_a_null_upload_query_as_no_uploads() -> None:
    """`aws --query 'Uploads[]...'` prints `null` for an idle bucket, and `null | length` is a jq ERROR. Inside the twin's `set +e` region that leaves `mpu_count` EMPTY, which `-eq 0` reads as zero. A port that raised here would be louder than the twin on the ordinary case."""
    result = sides("cleanup_r2", fixture=r2_fixture(), env=R2_ENV)
    assert b"8e: no ongoing multipart uploads" in result[2]
    assert result[0] == 0


def _port_only(phase: str, *, argv: tuple[str, ...] = (), fixture: dict) -> tuple:
    """The port alone over the fakes, for a case that is an intentional delta from the twin (the twin has no golden for it)."""
    with tempfile.TemporaryDirectory() as td:
        base = pathlib.Path(td) / "python"
        base.mkdir(parents=True)
        return _run("python", phase, argv, fixture, dict(R2_ENV), base)


def test_delta_phase_7_sweeps_both_the_current_and_the_pre_rename_database_name() -> None:
    """`deploy_www` names a preview database `account-pr-<n>` since 2026-11-08; the twin only knew `account-db-pr-<n>`, and orphans of that name still exist. The port sweeps both and reads the PR number out of either (the twin-compared cases above keep the old name, which the twin's golden is keyed on)."""
    fixture = {
        "gh": [
            rule("pr", "view", "7", json_body={"state": "OPEN"}),
            rule("pr", "view", "3", json_body={"state": "CLOSED"}),
            rule("pr", "view", "4", json_body={"state": "CLOSED"}),
        ],
        "curl": [
            rule("-X DELETE", "d1/database/uuid-", json_body={"success": True}),
            rule(
                "d1/database?per_page=100",
                json_body={
                    "success": True,
                    "result": [
                        {"name": "account-db-pr-3", "uuid": "uuid-3"},
                        {"name": "account-pr-4", "uuid": "uuid-4"},
                        {"name": "account-pr-7", "uuid": "uuid-7"},
                        {"name": "account-pr-staging", "uuid": "uuid-s"},
                        {"name": "account-db-production", "uuid": "uuid-p"},
                    ],
                },
            ),
        ],
    }
    with tempfile.TemporaryDirectory() as td:
        base = pathlib.Path(td) / "python"
        base.mkdir(parents=True)
        result = _run("python", "cleanup_d1_databases", (), fixture, cf_env(), base)
    err = result[2].decode()
    assert "Deleted D1 database: account-db-pr-3 (PR #3 state: CLOSED)" in err
    assert "Deleted D1 database: account-pr-4 (PR #4 state: CLOSED)" in err
    assert "account-pr-staging" not in err
    assert "Deleted D1 database: account-pr-7" not in err
    assert "D1 databases: deleted 2 of 3 (1 open PRs, skipped)" in err


def test_phase_8e_reports_a_failed_upload_listing_instead_of_calling_it_idle() -> None:
    """A 403 on `list-multipart-uploads` used to read as `[]` and print "no ongoing multipart uploads"."""
    result = _port_only(
        "cleanup_r2",
        fixture=r2_fixture(
            rule("list-multipart-uploads", rc=255, stderr="An error occurred (403)"),
        ),
    )
    err = result[2].decode()
    assert (
        "8e: could not list multipart uploads in bucket %s (aws exit 255)" % RELEASES_BUCKET in err
    )
    assert "no ongoing multipart uploads" not in err
    # The latch is read at the single exit point (`run_all_phases`), not by a lone phase, so the same fixture goes through it.
    full = _port_only(
        "run_all_phases",
        fixture=r2_fixture(
            rule("list-multipart-uploads", rc=255, stderr="An error occurred (403)"),
        ),
    )
    assert full[0] == 1
    assert "Housekeeping FAILED" in full[2].decode()


def _listing_fixture(*list_rules: dict) -> dict:
    """`r2_fixture` with `aws_list` rules (answers to the port's `list-objects-v2` listing, emitted verbatim)."""
    fixture = r2_fixture()
    fixture["aws_list"] = list(list_rules)
    return fixture


def _rm_calls(calls: list[str]) -> list[list[str]]:
    return [
        c for c in calls_of(calls, "aws") if c[:2] in (["s3", "rm"], ["s3api", "delete-object"])
    ]


def test_delta_phase_8_an_empty_prefix_is_empty_and_is_not_a_failure() -> None:
    """`aws s3 ls` exited 1 on an empty prefix; `list-objects-v2` exits 0 with no `Contents`, which is an empty listing and fails nothing."""
    result = _port_only(
        "cleanup_r2",
        fixture=_listing_fixture(rule("list-objects-v2", raw="")),
    )
    err = result[2].decode()
    assert result[0] == 0
    assert "could not list" not in err
    assert _rm_calls(result[3]) == []


def test_delta_phase_8_a_403_listing_latches_the_run_and_deletes_nothing() -> None:
    """A listing that fails read as "empty" and housekeeping reported a clean sweep it never performed (worklist #42f586e2)."""
    result = _port_only(
        "run_all_phases",
        fixture=_listing_fixture(
            rule("list-objects-v2", rc=255, stderr="An error occurred (AccessDenied) 403\n")
        ),
    )
    err = result[2].decode()
    assert "Phase 8: could not list s3://%s/cli/ (aws exit 255" % RELEASES_BUCKET in err
    assert "AccessDenied" in err
    assert "8f: deleted 0 stale npm tarball(s)" in err
    assert _rm_calls(result[3]) == []
    assert "Housekeeping FAILED" in err
    assert result[0] == 1


def test_delta_phase_8_a_403_on_the_8f_recursive_listing_deletes_no_tarball() -> None:
    root = "npm/stable/"
    result = _port_only(
        "cleanup_r2",
        fixture=_listing_fixture(
            rule(
                "--prefix",
                root,
                "--delimiter",
                raw=json.dumps(
                    {
                        "Contents": [
                            {
                                "Key": root + "x",
                                "LastModified": "2026-01-01T00:00:00+00:00",
                                "Size": 1,
                            }
                        ]
                    }
                ),
            ),
            rule("--prefix", root, rc=255, stderr="403\n"),
        ),
    )
    err = result[2].decode()
    assert "could not list s3://%s/%s (aws exit 255" % (RELEASES_BUCKET, root) in err
    assert _rm_calls(result[3]) == []


def test_delta_phase_8_a_failed_age_read_latches_and_holds_the_prefix() -> None:
    result = _port_only(
        "cleanup_r2",
        fixture=r2_fixture(
            rule(("ls s3://" + RELEASES_BUCKET + "/cli/ "), raw=pre_line("dryrun-abc/")),
            rule("--prefix cli/dryrun-abc/", rc=255, stderr="403\n"),
        ),
    )
    err = result[2].decode()
    assert (
        "could not read the age of s3://%s/cli/dryrun-abc/ (aws exit 255)" % RELEASES_BUCKET in err
    )
    assert _rm_calls(result[3]) == []


def test_delta_phase_8_a_paginated_listing_returns_every_key() -> None:
    """Several JSON documents (one per page) are merged, and every key reaches the 8f retention window."""
    root = "npm/stable/"

    def page(*versions: str) -> str:
        return json.dumps(
            {
                "Contents": [
                    {
                        "Key": "%srediacc-cli-%s.tgz" % (root, v),
                        "LastModified": "2026-01-01T00:00:00+00:00",
                        "Size": 12,
                    }
                    for v in versions
                ]
            }
        )

    versions = ["1.0.%d" % i for i in range(25)]
    body = page(*versions[:10]) + "\n" + page(*versions[10:20]) + "\n" + page(*versions[20:]) + "\n"
    result = _port_only(
        "cleanup_r2",
        argv=("--dry-run",),
        fixture=_listing_fixture(rule("--prefix", root, raw=body)),
    )
    err = result[2].decode()
    # 25 semvers, keep the top 20: 1.0.0 .. 1.0.4 are outside the window, wherever their page was.
    for v in versions[:5]:
        assert "rediacc-cli-%s.tgz" % v in err
    assert "rediacc-cli-1.0.5.tgz (v1.0.5" not in err
    assert "8f: would delete 5 stale npm tarball(s)" in err


def test_delta_phase_8_the_listing_is_s3api_and_never_s3_ls() -> None:
    result = _port_only("cleanup_r2", fixture=_listing_fixture())
    aws = calls_of(result[3], "aws")
    assert not [c for c in aws if c[:2] == ["s3", "ls"]]
    assert next(c for c in aws if "--delimiter" in c)[:6] == [
        "s3api",
        "list-objects-v2",
        "--bucket",
        RELEASES_BUCKET,
        "--prefix",
        "cli/",
    ]


def test_phase_8_dry_run_summaries_say_would() -> None:
    """A dry run deletes nothing, so no summary line may claim `deleted N` or `aborted N`."""
    uploads = json.dumps([{"Key": "k", "UploadId": "u", "Initiated": ago(3.5)}])
    result = _port_only(
        "cleanup_r2",
        argv=("--dry-run",),
        fixture=_tree_fixture(
            "npm/stable/",
            _npm_listing("stable", 21),
            rule(("ls s3://" + RELEASES_BUCKET + "/cli/ "), raw=pre_line("dryrun-x/")),
            rule("--prefix cli/dryrun-x/", raw="%s\n" % ago(30.5)),
            rule("list-multipart-uploads", raw=uploads + "\n"),
        ),
    )
    err = result[2].decode()
    assert "8a: processed 6 format dirs, would delete 1 dryrun prefix(es)" in err
    assert "8b: would delete 0 PR channel prefix(es)" in err
    assert "8d: would delete 0 orphan versioned prefix(es)" in err
    assert "8f: would delete 2 stale npm tarball(s)" in err
    assert "8e: would abort 1 of 1 (held 0 under 24h grace)" in err
    assert "8f: deleted" not in err
    assert "8e: aborted" not in err


def test_phase_8e_aborts_an_old_multipart_and_holds_a_young_one() -> None:
    uploads = json.dumps(
        [
            {"Key": "cli/v1/rdc", "UploadId": "old-id", "Initiated": ago(3.5)},
            {"Key": "cli/v2/rdc", "UploadId": "new-id", "Initiated": ago(0.25)},
        ]
    )
    result = sides(
        "cleanup_r2",
        fixture=r2_fixture(
            rule("list-multipart-uploads", raw=uploads + "\n"),
            rule("abort-multipart-upload"),
        ),
        env=R2_ENV,
    )
    err = result[2].decode()
    assert "Aborted multipart: cli/v1/rdc" in err
    assert "8e: aborted 1 of 2 (held 1 under 24h grace)" in err
    aborts = [c for c in calls_of(result[3], "aws") if c[1] == "abort-multipart-upload"]
    assert aborts == [
        [
            "s3api",
            "abort-multipart-upload",
            "--bucket",
            RELEASES_BUCKET,
            "--key",
            "cli/v1/rdc",
            "--upload-id",
            "old-id",
            "--endpoint-url",
            CLOUDFLARE_R2_ENDPOINT,
        ]
    ]


def test_phase_8_dry_run_makes_no_destructive_call_at_all() -> None:
    """The whole phase at once: every arm named, nothing removed. If any `aws s3 rm` or `abort-multipart-upload` appears in the log, the dry run is a lie."""
    listing = "%s       12 apt/stable/rediacc-cli_0.0.1_amd64.deb\n" % s3_ago(10.5)
    uploads = json.dumps([{"Key": "k", "UploadId": "u", "Initiated": ago(3.5)}])
    result, _port = sides_lifetime(
        "cleanup_r2",
        argv=("--dry-run",),
        fixture=r2_fixture(
            rule(
                ("ls s3://" + RELEASES_BUCKET + "/cli/ "),
                raw=pre_line("dryrun-x/") + pre_line("v9.9.9/"),
            ),
            rule(
                ("ls s3://" + RELEASES_BUCKET + "/staging/"),
                raw="2026-01-01 00:00:00 1 staging/x\n",
            ),
            rule(("ls s3://" + RELEASES_BUCKET + "/apt/stable/"), raw=listing),
            rule("--prefix cli/dryrun-x/", raw="%s\n" % ago(30.5)),
            rule("--prefix cli/v9.9.9/", raw="%s\n" % ago(30.5)),
            rule("list-multipart-uploads", raw=uploads + "\n"),
        ),
        env=R2_ENV,
    )
    err = result[2].decode()
    assert (
        "[DRY-RUN] Would delete s3://" + RELEASES_BUCKET + "/cli/dryrun-x/ (dryrun 30d old)"
    ) in err
    assert ("[DRY-RUN] Would delete s3://" + RELEASES_BUCKET + "/staging/ (legacy)") in err
    assert "[DRY-RUN] Would abort multipart: k (age 84h)" in err
    for call in calls_of(result[3], "aws"):
        assert call[:2] != ["s3", "rm"], call
        assert call[1] != "abort-multipart-upload", call


# --------------------------------------------------------------------------- PHASE 9: STALE BRANCHES ---------------------------------------------------------------------------


def _branches_fixture(*names: str, **rules_by_key: dict) -> dict:
    """console answers with `names`; the other five repos 404 (a `log_debug`)."""
    out = [
        rule(
            ("repos/" + GH_REPO + "/branches?per_page=100"), json_body=[{"name": n} for n in names]
        ),
    ]
    out.extend(rules_by_key.values())
    out.append(rule("branches?per_page=100", rc=1))
    return {"gh": out}


def test_phase_9_keeps_a_branch_with_an_open_pr_and_one_it_cannot_date() -> None:
    fixture = _branches_fixture(
        "main",
        "has-pr",
        "undatable",
        open_pr=rule("pulls?head=rediacc:has-pr", json_body=[{"number": 1}]),
        undatable=rule("branches/undatable", rc=1),
        no_pr=rule("pulls?head=rediacc:", json_body=[]),
    )
    result = sides(
        "cleanup_stale_branches", argv=("--dry-run",), fixture=fixture, env={"DEBUG": "true"}
    )
    err = result[2].decode()
    assert "[DEBUG]     Keeping has-pr (has open PR)" in err
    assert "[DEBUG]     Keeping undatable (cannot determine age)" in err
    assert "main" not in err.replace("Processing branches", ""), "main is skipped outright"
    assert "Branches (console): would delete 0, kept 2" in err


def test_delta_phase_9_keeps_a_branch_whose_open_pr_check_is_unreadable() -> None:
    """INTENTIONAL DELTA (PLAN-gh-retry G10). A 403 makes gh print a JSON BODY to stdout and exit non-zero. The twin coerced that (and any failed call) to zero open PRs and deleted the stale branch, open PR or not. The port keeps the branch, names it and counts it."""
    fixture = _branches_fixture(
        "stale",
        pulls=rule("pulls?head=", rc=1, raw='{"message":"Must have admin rights"}'),
        branch=rule(
            "branches/stale", json_body={"commit": {"commit": {"committer": {"date": ago(90.5)}}}}
        ),
    )
    old, new = _twin_and_port("cleanup_stale_branches", ("--dry-run",), fixture)
    assert b"[DRY-RUN] Would delete stale (90 days old, no open PR)" in old[2], "twin moved"
    new_err = new[2].decode()
    assert "Would delete stale" not in new_err
    assert "KEEP branch stale: open-PR check unreadable (gh api exited 1" in new_err
    assert "Branches (console): would delete 0, kept 1" in new_err


def test_phase_9_dry_run_has_its_own_counter() -> None:
    """The twin's comment: `would_delete` exists because a dry run used to end
    with "deleted 7" having deleted nothing."""
    fixture = _branches_fixture(
        "stale",
        pulls=rule("pulls?head=", json_body=[]),
        branch=rule(
            "branches/stale", json_body={"commit": {"commit": {"committer": {"date": ago(90.5)}}}}
        ),
    )
    result = sides("cleanup_stale_branches", argv=("--dry-run",), fixture=fixture)
    assert b"would delete 1, kept 0" in result[2]
    assert b"deleted 1, kept 0" not in result[2]
    assert [c for c in calls_of(result[3], "gh") if "-X" in c] == []


def test_phase_9_a_failed_delete_is_the_one_that_fails_the_whole_run() -> None:
    """`housekeeping_fail`, the latch. Two places call it and this is one; every other failed delete in the file is a warning the run survives."""
    fixture = _branches_fixture(
        "stale",
        pulls=rule("pulls?head=", json_body=[]),
        branch=rule(
            "branches/stale", json_body={"commit": {"commit": {"committer": {"date": ago(90.5)}}}}
        ),
        delete=rule(
            "-X", "DELETE", "git/refs/heads/stale", rc=1, stderr="HTTP 403: no contents:write\n"
        ),
    )
    result = sides("cleanup_stale_branches", fixture=fixture, env={"GITHUB_ACTIONS": "true"})
    err = result[2].decode()
    assert ("Phase 9: could not delete " + GH_REPO + "@stale (90 days old): ") in err
    assert "HTTP 403: no contents:write" in err, "the captured STDERR is quoted back"
    assert b"::error title=Stale-branch delete failed::" in result[1]
    assert b"Branches (console): deleted 0, kept 0" in result[2]


def test_phase_9_reports_no_error_output_when_gh_says_nothing() -> None:
    """`${delete_err:-no error output from gh}`: a silent failure still names
    itself rather than printing an empty reason."""
    fixture = _branches_fixture(
        "stale",
        pulls=rule("pulls?head=", json_body=[]),
        branch=rule(
            "branches/stale", json_body={"commit": {"commit": {"committer": {"date": ago(90.5)}}}}
        ),
        delete=rule("-X", "DELETE", "git/refs/heads/stale", rc=1),
    )
    result = sides("cleanup_stale_branches", fixture=fixture)
    # The recording fake writes its own `call:` line to stderr, which the twin captures with `2>&1 >/dev/null` -- so the reason is that line, identically on both sides. The `:-` default is exercised by the port's own unit shape.
    assert (
        b"Phase 9: could not delete %s@stale (90 days old): call: gh" % GH_REPO.encode()
        in result[2]
    )


def test_phase_9_deletes_and_charges_the_budget() -> None:
    fixture = _branches_fixture(
        "stale-a",
        "stale-b",
        pulls=rule("pulls?head=", json_body=[]),
        branch=rule(
            "branches/stale-", json_body={"commit": {"commit": {"committer": {"date": ago(90.5)}}}}
        ),
        delete=rule("-X", "DELETE", "git/refs/heads/"),
    )
    result = sides("cleanup_stale_branches", fixture=fixture, env={"MAX_DELETES_PER_RUN": "1"})
    err = result[2].decode()
    assert "Deleted stale-a (90 days old)" in err
    assert "Phase 9: hit MAX_DELETES_PER_RUN=1; remaining stale branches deferred" in err
    assert "Branches (console): deleted 1, kept 0" in err


def test_delta_a_zero_padded_branch_age_is_decimal_and_the_run_completes() -> None:
    """INTENTIONAL DELTA (Rule T), HAZARD 8. `BRANCH_MAX_AGE_DAYS=08` was an arithmetic EXPANSION error in the twin: bash abandoned every enclosing function frame, Phases 10, 11 and 12, the delete total and `Housekeeping complete` never ran, and the run ended on status 1 with no phase named. The first half is that control. The port reads 08 as 8 days and finishes the run."""
    fixture = {
        "gh": [rule("actions/caches", raw=_caches()), rule("", rc=1)],
        "curl": [rule("", rc=1)],
        "aws": [rule("", rc=1)],
    }
    old, new = _twin_and_port(
        "run_all_phases", ("--dry-run",), fixture, {"BRANCH_MAX_AGE_DAYS": "08"}
    )
    old_text = old[2].decode()
    assert old[0] == 1, "the twin's unwind carries status 1 out of the shell"
    assert "Phase 10:" not in old_text, "the twin's unwind moved"
    assert 'value too great for base (error token is "08")' in old_text
    new_text = new[2].decode()
    assert new[0] == 0
    assert "Phase 9: Cleaning up stale branches (>8 days, no open PR)" in new_text
    assert "value too great for base" not in new_text
    assert "Phase 10:" in new_text
    assert "Housekeeping complete" in new_text


# --------------------------------------------------------------------------- PHASE 10: WORKFLOW RUNS ---------------------------------------------------------------------------


def _runs(count: int, *, start: int = 0, age: float = 1.5) -> list:
    return [
        {"id": 1000 + start + i, "created_at": ago(age), "conclusion": "success"}
        for i in range(count)
    ]


def _pages(wf_id: int, runs: list) -> list:
    """One workflow's runs served the way the API serves them: at most 100 per page, page N under the exact needle `&page=N ` (the URL is followed by ` --jq`, so `&page=1 ` cannot match page 10), and an empty page past the end. A page holding more than 100 is a fixture no API returns, and it hides the order in which the pages are read."""
    out = [
        rule(
            "workflows/%d/runs" % wf_id,
            "&page=%d " % (k + 1),
            json_body={"workflow_runs": runs[i : i + 100]},
        )
        for k, i in enumerate(range(0, len(runs), 100))
    ]
    out.append(rule("workflows/%d/runs" % wf_id, json_body={"workflow_runs": []}))
    return out


# The workflow listing's `--jq`, on each side. The twin filters `state == "active"` inside the jq; the port brings the state back so a REMOVED workflow can be selected whatever its state.
TWIN_WORKFLOWS_JQ = (
    '[.workflows[] | select(.state == "active") | {id: .id, name: .name, path: .path}]'
)
PORT_WORKFLOWS_JQ = "[.workflows[] | {id: .id, name: .name, path: .path, state: .state}]"
CONTENTS_READ = "repos/%s/contents/.github/workflows" % GH_REPO
LISTING = "actions/workflows?per_page=100"


def _phase_10_delta(
    result: tuple[int, bytes, bytes, list[str]],
) -> tuple[int, bytes, bytes, list[str]]:
    """Remove the removed-workflow delta's SHAPE from the port's result, and nothing else: the presence read (call log and its `call:` stderr line), the listing's jq text mapped back to the twin's, and the one presence line the port prints. The UNREADABLE warning is deliberately not removed, so a parity case whose fixture forgot the presence answer fails instead of passing on the fail-closed path."""
    code, out, err, calls = result

    def keep(line: str) -> bool:
        return CONTENTS_READ not in line and "Workflow files on the default branch: " not in line

    def twin_jq(line: str) -> str:
        return line.replace(PORT_WORKFLOWS_JQ, TWIN_WORKFLOWS_JQ)

    err_lines = err.decode("utf-8").split("\n")
    err = "\n".join(twin_jq(x) for x in err_lines if keep(x)).encode("utf-8")
    calls = [twin_jq(x) for x in calls if keep(x)]
    return code, out, err, calls


def _workflow(wf_id: int, name: str, path: str, state: str = "active") -> dict:
    return {"id": wf_id, "name": name, "path": path, "state": state}


def _files(*paths: str) -> dict:
    """The contents API's answer for `.github/workflows`: one object per entry."""
    return rule(
        CONTENTS_READ,
        json_body=[{"name": p.rsplit("/", 1)[-1], "path": p, "type": "file"} for p in paths],
    )


def _p10_fixture(workflows: list, *rules: dict, files: dict | None = None) -> dict:
    """A Phase 10 world. `files` is the contents API's rule; by default the default branch holds every listed `.github/workflows/` path, so nothing is removed and the twin's behaviour is the expected one."""
    if files is None:
        files = _files(
            *[w["path"] for w in workflows if w["path"].startswith(".github/workflows/")]
        )
    return {
        "gh": [
            files,
            rule(LISTING, json_body={"workflows": workflows}),
            *rules,
        ]
    }


def _p10_sides(fixture: dict, argv: tuple[str, ...] = ("--dry-run",), env: dict | None = None):
    return sides(
        "cleanup_workflow_runs", argv=argv, fixture=fixture, env=env, port_delta=_phase_10_delta
    )


def _p10_delta(fixture: dict, argv: tuple[str, ...] = ("--dry-run",), env: dict | None = None):
    """Twin (the control) and port over the same world, decoded, without asserting they agree."""
    old, new = _twin_and_port("cleanup_workflow_runs", argv, fixture, env)
    return old, new, old[2].decode(), new[2].decode()


def test_phase_10_reports_an_empty_workflow_list_as_a_possible_api_error() -> None:
    """The only phase besides 5b that says out loud that it might not have been able to look. Every other one reports a clean sweep of nothing. An unreadable listing makes no presence read at all."""
    result = sides(
        "cleanup_workflow_runs",
        fixture={"gh": [rule("actions/workflows", rc=1)]},
        port_delta=_phase_10_delta,
    )
    assert b"No active workflows listed (API error?); skipping phase" in result[2]
    assert result[0] == 0


def test_phase_10_keeps_the_hundred_newest_and_reaps_the_old_tail() -> None:
    page = [
        *_runs(100),
        {"id": 9001, "created_at": ago(400.5), "conclusion": "failure"},
        {"id": 9002, "created_at": ago(401.5), "conclusion": "failure"},
    ]
    result = _p10_sides(
        _p10_fixture(
            [
                _workflow(11, "Console CI", ".github/workflows/ci.yml"),
                _workflow(12, "Disabled", ".github/workflows/x.yml", "disabled_manually"),
            ],
            *_pages(11, page),
        )
    )
    err = result[2].decode()
    assert "Would delete run: 9001 (Console CI," in err
    assert "Would delete run: 9002 (Console CI," in err
    assert "Console CI: would delete 2 of 102 (kept top 100 + within 30d)" in err
    assert "Workflow runs: would delete 2 of 102 (across 1 workflows)" in err
    assert "Disabled" not in err, "a PRESENT non-active workflow stays out of scope"


def test_delta_phase_10_the_watchdog_line_names_its_own_7d_retention() -> None:
    """INTENTIONAL DELTA (Rule T). Keyed by path, never by name: the watchdog's display name is generated per run ("Watchdog: run <id> (gen N)"), so a name match is unwritable. The twin's summary line printed GH_RUNS_RETENTION_DAYS (30d) for the watchdog while 7d applied; the port names the 7d. Which runs are deleted is unchanged, and the control half pins that."""
    page = [*_runs(100), {"id": 9001, "created_at": ago(10.5), "conclusion": "success"}]
    fixture = _p10_fixture(
        [
            _workflow(
                21, "Watchdog: run 123 (gen 4)", ".github/workflows/ops-watchdog-monitor.yml"
            ),
            # A DECOY whose NAME contains "Watchdog" and whose PATH is a different file. Without it a port that matched on the name would behave identically here and this case would prove nothing; a planted name-match defect stayed green until this row was added.
            _workflow(22, "Watchdog dispatcher", ".github/workflows/dispatch-watchdog.yml"),
        ],
        *_pages(21, page),
        *_pages(22, page),
        rule("runs?status=completed", json_body={"workflow_runs": []}),
    )
    old, new, old_err, new_err = _p10_delta(fixture)
    # 10 days old: inside the shared 30-day window, outside the watchdog's 7.
    assert "Watchdog: run 123 (gen 4): would delete 1 of 101 (kept top 100 + within 30d)" in old_err
    assert "Watchdog: run 123 (gen 4): would delete 1 of 101 (kept top 100 + within 7d)" in new_err
    for err in (old_err, new_err):
        assert "Would delete run: 9001 (Watchdog: run 123 (gen 4)," in err
        # The decoy keeps its run: 10 days is inside the 30-day default, and its PATH is not the watchdog's however much its name looks like one.
        assert "Watchdog dispatcher: would delete" not in err
        assert "Workflow runs: would delete 1 of 202 (across 2 workflows)" in err
    # Apart from that one line, the two sides agree byte for byte.
    norm = _phase_10_delta(new)
    assert norm[2].decode().replace("within 7d)", "within 30d)") == old_err
    assert norm[3] == old[3]


def test_phase_10_keeps_the_evidence_sessions_cite_for_the_documented_retention() -> None:
    """Item #9098405b: runs cited in commits (a main push, a merged PR's runs, a release run, a renamed workflow's last runs) were found 404 days later. Phase 10 is NOT their deleter (the 2026-11-24, 25 and 26 Cleanup jobs each printed `Workflow runs: deleted 0 of 466 / 446 / 390` while the listing kept shrinking), and this pins why: a run younger than its retention is never selected, whatever its event, branch, conclusion or workflow, and only a run past it (the watchdog's own 7 days included) is. Every kept run except the watchdog's newest hundred (1.5 days old) is older than 3 days, so a selection that applied a 3-day regime, the repository's artifact-and-log retention, would turn this red."""
    ci = _workflow(31, "Console CI", ".github/workflows/ci.yml")
    edge = _workflow(32, "CD - Release to Edge", ".github/workflows/cd-release-edge.yml")
    dog = _workflow(33, "Watchdog: run 9 (gen 2)", ".github/workflows/ops-watchdog-monitor.yml")
    # Renamed on 2026-11-08: the old path is gone from the default branch, the new one holds the file.
    renamed = _workflow(34, "Release to Production", ".github/workflows/release-old.yml")

    def run(run_id: int, age: float, conclusion: str = "success") -> dict:
        return {"id": run_id, "created_at": ago(age), "conclusion": conclusion}

    fixture = _p10_fixture(
        [ci, edge, dog, renamed],
        # A main push, a merged PR's runs (red then green), a scheduled run, and one 40 days old that is kept by the newest-100-per-workflow floor, not by age (a workflow still on the default branch keeps its newest 100 whatever their age; a removed workflow, run 402 below, has no such floor and keeps only the last 30 days).
        *_pages(31, [run(101, 5), run(102, 5, "failure"), run(103, 5), run(104, 5), run(105, 40)]),
        *_pages(32, [run(201, 5)]),  # the release run
        *_pages(
            33, [*_runs(100, start=5000, age=1.5), run(301, 6.5), run(302, 8.5)]
        ),  # past the floor: inside and past the watchdog's 7 days
        *_pages(34, [run(401, 5), run(402, 35)]),  # a renamed workflow's last runs
        rule("runs?status=completed", json_body={"workflow_runs": []}),
        files=_files(ci["path"], edge["path"], dog["path"]),
    )
    # The port alone: the twin is gone, and a new twin case would need a golden recorded from the port itself.
    with tempfile.TemporaryDirectory() as td:
        base = pathlib.Path(td) / "python"
        base.mkdir(parents=True)
        code, _out, err, _calls = _run(
            "python", "cleanup_workflow_runs", ("--dry-run",), fixture, {}, base
        )
    new_err = err.decode("utf-8")
    assert code == 0
    for kept in (101, 102, 103, 104, 105, 201, 301, 401):
        assert "Would delete run: %d " % kept not in new_err, (
            "run %d is inside its retention" % kept
        )
    for gone in (302, 402):
        assert "Would delete run: %d (" % gone in new_err, "run %d is past its retention" % gone
    assert "Workflow runs: would delete 2 of 110 (across 4 workflows)" in new_err


def test_phase_10_warns_when_its_scan_window_can_never_reach_the_threshold() -> None:
    """THE VACUOUS-GREEN CHECK. This phase deleted nothing for the watchdog for months while reporting success, because ten pages of runs never reached back as far as the retention threshold. The warning fires only when the window was TRUNCATED, so a young low-volume workflow stays quiet."""
    result = _p10_sides(
        _p10_fixture(
            [_workflow(31, "Busy", ".github/workflows/busy.yml")],
            # Twelve full pages exist; the window is ten of them.
            *_pages(31, _runs(1200, age=2.5)),
        )
    )
    err = result[2].decode()
    assert "Busy: scan window reaches only 2d but retention is 30d --" in err
    assert "nothing here can EVER be reaped. Raise GH_RUNS_MAX_PAGES_PER_WORKFLOW" in err
    assert "(currently 10) or give this workflow its own retention." in err
    # Ten pages requested, and not an eleventh.
    pages = [c for c in calls_of(result[3], "gh") if "workflows/31/runs" in " ".join(c)]
    assert len(pages) == 10


def test_phase_10_a_short_page_ends_the_pagination_without_the_warning() -> None:
    result = _p10_sides(
        _p10_fixture(
            [_workflow(41, "Quiet", ".github/workflows/q.yml")],
            rule("workflows/41/runs", json_body={"workflow_runs": _runs(3, age=2.5)}),
        )
    )
    err = result[2].decode()
    assert "scan window reaches only" not in err
    assert "Workflow runs: would delete 0 of 3 (across 1 workflows)" in err
    assert len([c for c in calls_of(result[3], "gh") if "workflows/41/runs" in " ".join(c)]) == 1


def test_phase_10_stops_a_workflow_after_five_consecutive_delete_failures() -> None:
    page = [
        *_runs(100),
        *[{"id": 9000 + i, "created_at": ago(400.5), "conclusion": "failure"} for i in range(8)],
    ]
    result = _p10_sides(
        _p10_fixture(
            [_workflow(51, "CI", ".github/workflows/ci.yml")],
            *_pages(51, page),
            rule("-X", "DELETE", "actions/runs/", rc=1),
        ),
        argv=(),
    )
    err = result[2].decode()
    assert "Skipping remaining runs for CI after 5 consecutive failures" in err
    assert len([c for c in calls_of(result[3], "gh") if "actions/runs/" in " ".join(c)]) == 15


# --- REMOVED WORKFLOWS (intentional delta, Rule T). The twin keeps the newest 100 runs of every workflow, so a workflow whose file is gone from the default branch never reaches zero runs and never leaves the Actions sidebar. Each case below runs the twin as the CONTROL: it shows the old behaviour, so the case would be red on it.

GONE = ".github/workflows/autopilot.yml"
HOUSEKEEPING = ".github/workflows/ops-housekeeping.yml"


def _old_tail(count: int, *, start: int = 0, age: float = 400.5) -> list:
    return [
        {"id": 5000 + start + i, "created_at": ago(age), "conclusion": "success"}
        for i in range(count)
    ]


def _gone_world(page: list, *extra_workflows: dict, files: dict | None = None, rules=()) -> dict:
    """Autopilot (id 61) is removed. Housekeeping (id 60, no runs) is present, as the workflow running this always is: a listing that held none of the listed paths would be refused as a wrong tree. The default branch holds ops-housekeeping.yml and every extra workflow's file unless `files` says otherwise."""
    if files is None:
        files = _files(
            HOUSEKEEPING,
            *[w["path"] for w in extra_workflows if w["path"].startswith(".github/workflows/")],
        )
    return _p10_fixture(
        [
            _workflow(60, "Housekeeping", HOUSEKEEPING),
            _workflow(61, "Autopilot", GONE),
            *extra_workflows,
        ],
        *rules,
        *_pages(61, page),
        rule("runs?status=completed", json_body={"workflow_runs": []}),
        files=files,
    )


def test_delta_phase_10_a_removed_workflow_with_over_100_old_runs_is_fully_reaped() -> None:
    _old, new, old_err, new_err = _p10_delta(_gone_world(_old_tail(102)))
    assert "Autopilot: would delete 2 of 102 (kept top 100 + within 30d)" in old_err, (
        "the control moved: the twin no longer keeps 100"
    )
    assert "Autopilot: would delete 102 of 102 (removed workflow: kept within 30d)" in new_err
    assert "kept top 100" not in new_err, "a removed workflow's line must not claim the floor"
    assert (
        "Removed workflow (file not on the default branch): Autopilot [%s, state active];"
        " no keep-newest floor, runs within 30d kept" % GONE
    ) in new_err
    assert (
        "Workflow files on the default branch: 1; 1 of 2 listed workflow paths removed" in new_err
    )
    assert "Workflow runs: would delete 102 of 102 (across 2 workflows)" in new_err
    assert "Would delete run: 5000 (Autopilot," in new_err
    assert new[0] == 0


def test_delta_phase_10_a_removed_workflow_keeps_its_runs_younger_than_30_days() -> None:
    page = [*_runs(50, age=2.5), *_old_tail(3)]
    _old, _new, old_err, new_err = _p10_delta(_gone_world(page))
    assert "Autopilot: would delete" not in old_err, "the twin keeps all 53 inside its floor"
    assert "Autopilot: would delete 3 of 53 (removed workflow: kept within 30d)" in new_err
    for run_id in (1000, 1049):
        assert "Would delete run: %d " % run_id not in new_err
    for run_id in (5000, 5001, 5002):
        assert "Would delete run: %d (Autopilot," % run_id in new_err


def test_delta_phase_10_a_present_workflow_beside_a_removed_one_still_keeps_100() -> None:
    """The control for the floor: the same world, a present ci.yml with the same runs keeps its newest 100 on both sides. A port that dropped the floor for every workflow would fail here."""
    present = _workflow(62, "Console CI", ".github/workflows/ci.yml")
    world = _gone_world(
        _old_tail(102),
        present,
        rules=[*_pages(62, _old_tail(102))],
    )
    _old, _new, old_err, new_err = _p10_delta(world)
    for err in (old_err, new_err):
        assert "Console CI: would delete 2 of 102 (kept top 100 + within 30d)" in err
    assert "Autopilot: would delete 102 of 102 (removed workflow: kept within 30d)" in new_err
    assert "Workflow runs: would delete 104 of 204 (across 3 workflows)" in new_err


@pytest.mark.parametrize(
    "path",
    [
        "dynamic/pages/pages-build-deployment",
        "dynamic/dependabot/dependabot-updates",
        "dynamic/github-code-scanning/codeql",
    ],
)
def test_phase_10_a_github_managed_dynamic_workflow_is_never_removed(path: str) -> None:
    """`dynamic/...` is never a file, so it is never on the default branch; it must still keep 100. Byte-identical to the twin (apart from the delta's shape), with a removed autopilot beside it so the presence listing was really read."""
    managed = _workflow(63, "Managed", path)
    world = _gone_world(
        _old_tail(2),
        managed,
        rules=[*_pages(63, _old_tail(102))],
    )
    _old, _new, _old_err, new_err = _p10_delta(world)
    assert "Managed: would delete 2 of 102 (kept top 100 + within 30d)" in new_err
    assert "Removed workflow (file not on the default branch): Managed" not in new_err
    assert (
        "Workflow files on the default branch: 1; 1 of 2 listed workflow paths removed" in new_err
    )
    assert cv.workflow_is_removed(path, set()) is False


def test_phase_10_a_reusable_workflow_call_workflow_whose_file_exists_is_unaffected() -> None:
    """ct-tests.yml, ci-quality.yml and cd-stage.yml run only through `workflow_call`, so in the Actions list they look idle. Their files exist, so each keeps its newest 100, byte for byte as the twin does."""
    reusable = [
        _workflow(70 + i, name, ".github/workflows/%s.yml" % name)
        for i, name in enumerate(("ct-tests", "ci-quality", "cd-stage"))
    ]
    rules = [r for i in range(3) for r in _pages(70 + i, _old_tail(102))]
    result = _p10_sides(_p10_fixture(reusable, *rules))
    err = result[2].decode()
    for name in ("ct-tests", "ci-quality", "cd-stage"):
        assert "%s: would delete 2 of 102 (kept top 100 + within 30d)" % name in err
    assert "Removed workflow" not in err


@pytest.mark.parametrize(
    ("files", "reason"),
    [
        (rule(CONTENTS_READ, rc=1), "the read failed (exit 1)"),
        (rule(CONTENTS_READ, json_body=[]), "the listing is empty"),
        (
            rule(
                CONTENTS_READ,
                json_body=[
                    {"path": ".github/workflows/f%d.yml" % i, "type": "file"} for i in range(1000)
                ],
            ),
            "the listing holds 1000 entries, the API's ceiling, so it may be truncated",
        ),
        (
            rule(CONTENTS_READ, json_body={"message": "Not Found"}),
            "the answer is not a directory listing",
        ),
        (rule(CONTENTS_READ, raw="<html>"), "the answer is not JSON"),
        (rule(CONTENTS_READ, json_body=[{"type": "file"}]), "an entry carries no path"),
        (_files(".github/workflows/other.yml"), "it holds none of the 2 listed workflow paths"),
    ],
    ids=["read-fails", "empty", "truncated", "not-a-list", "not-json", "no-path", "wrong-tree"],
)
def test_delta_phase_10_an_unreadable_presence_listing_removes_nothing(
    files: dict, reason: str
) -> None:
    """FAIL CLOSED. When the default branch's listing cannot be trusted, every workflow is present: the removed one keeps its newest 100 exactly as the twin does, and the port says why."""
    old, new, old_err, new_err = _p10_delta(_gone_world(_old_tail(102), files=files))
    for err in (old_err, new_err):
        assert "Autopilot: would delete 2 of 102 (kept top 100 + within 30d)" in err
    assert "Removed workflow" not in new_err
    assert (
        "Workflow files on the default branch unreadable (%s); every workflow is treated as"
        " present and keeps its newest 100 runs" % reason
    ) in new_err
    # And beyond that one warning, the port is the twin, byte for byte.
    norm = _phase_10_delta(new)
    assert "\n".join(x for x in norm[2].decode().split("\n") if "unreadable (" not in x) == old_err
    assert norm[3] == old[3]


def test_delta_phase_10_a_removed_workflow_really_deletes_and_charges_the_budget() -> None:
    """Not a dry run: each delete is a `gh api -X DELETE`, retried as before, and charged to MAX_DELETES_PER_RUN, which stops the phase at 40 with the existing warning. The twin's control deletes the 2 beyond its floor."""
    world = _gone_world(_old_tail(102), rules=[rule("-X", "DELETE", "actions/runs/", raw="")])
    old, new, _old_err, new_err = _p10_delta(world, argv=(), env={"MAX_DELETES_PER_RUN": "40"})
    deletes = [c for c in calls_of(new[3], "gh") if "DELETE" in c]
    assert len(deletes) == 40
    assert deletes[0] == ["api", "-X", "DELETE", "repos/%s/actions/runs/5000" % GH_REPO]
    assert "hit MAX_DELETES_PER_RUN=40; remaining workflow runs deferred to next run" in new_err
    assert "Autopilot: deleted 40 of 40 (removed workflow: kept within 30d)" in new_err
    assert len([c for c in calls_of(old[3], "gh") if "DELETE" in c]) == 2


def test_delta_phase_10_a_removed_workflow_in_a_non_active_state_is_still_reaped() -> None:
    """GitHub never flips a deleted file's workflow out of `active` by itself (pr-checks.yml, deleted in 2025, still reads `active`), but `PUT .../disable` sets `disabled_manually` on any workflow, and the twin's `select(.state == "active")` then skips it forever. A PRESENT disabled workflow stays skipped on both sides."""
    disabled_gone = _workflow(
        64, "Old pipeline", ".github/workflows/pr-checks.yml", "disabled_manually"
    )
    disabled_here = _workflow(65, "Paused", ".github/workflows/paused.yml", "disabled_manually")
    world = _gone_world(
        _old_tail(2),
        disabled_gone,
        disabled_here,
        files=_files(HOUSEKEEPING, ".github/workflows/paused.yml"),
        rules=[*_pages(64, _old_tail(120))],
    )
    _old, _new, old_err, new_err = _p10_delta(world)
    assert "Old pipeline" not in old_err, "the twin's control: a non-active workflow is never read"
    assert "Old pipeline: would delete 120 of 120 (removed workflow: kept within 30d)" in new_err
    assert "Old pipeline [.github/workflows/pr-checks.yml, state disabled_manually]" in new_err
    for err in (old_err, new_err):
        assert "Paused" not in err


def test_delta_phase_10_the_vacuous_green_warning_stays_quiet_for_a_removed_workflow() -> None:
    """A removed workflow gains no new runs, so a scan window that stops short of 30 days today reaches it as the runs age. The twin warns "nothing here can EVER be reaped" for it, which is false; the port does not. (A PRESENT workflow still warns: the case above.)"""
    world = _gone_world([])
    world["gh"] = [r for r in world["gh"] if "workflows/61/runs" not in r["match"]]
    world["gh"][1:1] = _pages(61, _runs(1000, age=2.5))
    _old, _new, old_err, new_err = _p10_delta(world)
    assert "Autopilot: scan window reaches only 2d but retention is 30d --" in old_err
    assert "scan window reaches only" not in new_err
    assert "Workflow runs: would delete 0 of 1000 (across 2 workflows)" in new_err


def test_delta_phase_10_reads_the_workflow_listing_past_its_first_page() -> None:
    """The twin read ONE page of 100 workflows, so a 101st was never cleaned. The port reads on while a page comes back full; page 1's URL is the twin's."""
    first = [_workflow(1000 + i, "W%d" % i, ".github/workflows/w%d.yml" % i) for i in range(100)]
    world = {
        "gh": [
            _files(*[w["path"] for w in first], ".github/workflows/late.yml"),
            rule(
                LISTING,
                "&page=2",
                json_body={"workflows": [_workflow(77, "Late", ".github/workflows/late.yml")]},
            ),
            rule(LISTING, json_body={"workflows": first}),
            *_pages(77, _old_tail(102)),
            rule("runs?status=completed", json_body={"workflow_runs": []}),
        ]
    }
    _old, new, old_err, new_err = _p10_delta(world)
    assert "Late" not in old_err
    assert "Late: would delete 2 of 102 (kept top 100 + within 30d)" in new_err
    assert "across 101 workflows" in new_err
    listing_reads = [c for c in calls_of(new[3], "gh") if LISTING in " ".join(c)]
    assert [c[1] for c in listing_reads] == [
        "repos/%s/%s" % (GH_REPO, LISTING),
        "repos/%s/%s&page=2" % (GH_REPO, LISTING),
    ]


def test_phase_10_presence_is_one_read_with_no_ref_and_exact_paths() -> None:
    """ONE contents read per run, whatever the number of workflows, with no `ref` (the API's default is the repository's default branch), and an exact path comparison: a path that only shares a prefix is still removed."""
    world = _gone_world(
        _old_tail(2),
        _workflow(66, "Prefix", ".github/workflows/autopilot.yml.bak"),
        files=_files(HOUSEKEEPING, ".github/workflows/autopilot.yml.bak"),
    )
    _old, new, _old_err, new_err = _p10_delta(world)
    reads = [c for c in calls_of(new[3], "gh") if "contents/" in " ".join(c)]
    assert reads == [["api", CONTENTS_READ]]
    assert "Removed workflow (file not on the default branch): Autopilot" in new_err
    assert "Removed workflow (file not on the default branch): Prefix" not in new_err


def test_parse_workflow_files_and_workflow_is_removed_directly() -> None:
    present, reason = cv.parse_workflow_files(0, json.dumps([{"path": GONE}, {"path": "x"}]))
    assert present == {GONE, "x"}
    assert reason == ""
    assert cv.parse_workflow_files(0, "[]") == (None, "the listing is empty")
    assert cv.parse_workflow_files(1, "[]")[0] is None
    assert cv.parse_workflow_files(0, json.dumps([{"path": "a"}] * 999))[0] == {"a"}
    assert cv.parse_workflow_files(0, json.dumps([{"path": "a"}] * 1000))[0] is None
    # Must fire.
    assert cv.workflow_is_removed(GONE, {".github/workflows/ci.yml"}) is True
    # Must not fire.
    assert cv.workflow_is_removed(GONE, {GONE}) is False
    assert cv.workflow_is_removed(GONE, None) is False
    assert cv.workflow_is_removed("dynamic/pages/pages-build-deployment", set()) is False
    assert cv.workflow_is_removed("", set()) is False
    assert cv.workflow_is_removed(".github/workflows/CI.yml", {".github/workflows/ci.yml"}) is True


# --- LIST FIRST, THEN DELETE (intentional delta, Rule T). The runs and artifacts listings are OFFSET pages: `page=N` is items 100(N-1)+1 to 100N of the list as it stands when that page is read. The twin deleted each page's reapable items before reading the next page, so every delete moved a later item onto a page already read, and that item was never seen. The fakes below model it with `unless_logged="DELETE"`: a page answers with its contents before any delete, and with the shifted contents a real API returns after one.


def _shifting_runs_world(wf_id: int = 81) -> dict:
    """A present workflow with 300 completed runs: 100 young (the floor), then 200 past retention. Once a delete has happened, the list has shifted: page 2 holds what was page 3, and page 3 is empty."""
    young = _runs(100)
    old_a = _old_tail(100)
    old_b = _old_tail(100, start=100)
    path = "workflows/%d/runs" % wf_id
    return _p10_fixture(
        [_workflow(wf_id, "CI", ".github/workflows/ci.yml")],
        rule(path, "&page=1 ", json_body={"workflow_runs": young}),
        rule(path, "&page=2 ", json_body={"workflow_runs": old_a}, unless_logged="DELETE"),
        rule(path, "&page=2 ", json_body={"workflow_runs": old_b}),
        rule(path, "&page=3 ", json_body={"workflow_runs": old_b}, unless_logged="DELETE"),
        rule(path, json_body={"workflow_runs": []}),
        rule("-X", "DELETE", "actions/runs/", raw=""),
    )


def _deleted_run_ids(calls: list[str]) -> list[int]:
    return [
        int(c[-1].rsplit("/", 1)[-1])
        for c in calls_of(calls, "gh")
        if "DELETE" in c and "actions/runs/" in c[-1]
    ]


def test_delta_phase_10_lists_every_page_before_the_first_delete() -> None:
    """The twin reads page 2, deletes its 100 old runs, then reads page 3 at offset 200 of a list that is now 200 long, gets nothing, and never sees runs 5100-5199 (the control). The port lists all three pages first and deletes all 200."""
    old, new, old_err, new_err = _p10_delta(_shifting_runs_world(), argv=())
    assert _deleted_run_ids(old[3]) == list(range(5000, 5100)), "the control moved"
    assert "CI: deleted 100 of 200 (kept top 100 + within 30d)" in old_err
    assert _deleted_run_ids(new[3]) == list(range(5000, 5200))
    assert "CI: deleted 200 of 300 (kept top 100 + within 30d)" in new_err
    calls = [" ".join(c) for c in calls_of(new[3], "gh")]
    reads = [i for i, c in enumerate(calls) if "/runs?status=completed" in c]
    deletes = [i for i, c in enumerate(calls) if "DELETE" in c]
    # Page 3 came back full, so page 4 is read too, and is empty.
    assert len(reads) == 4
    assert max(reads) < min(deletes), "every page is read before the first delete"


def test_phase_10_a_truncated_window_that_reaches_the_threshold_reaps_and_stays_quiet() -> None:
    """The warning's meaning under list-first: it is about the WINDOW (ten full pages) and the oldest run in it. Here the window is truncated but its last 50 runs are past retention, so they are reaped and nothing is said, byte for byte as the twin does."""
    runs = [*_runs(950, age=2.5), *_old_tail(50)]
    result = _p10_sides(
        _p10_fixture(
            [_workflow(32, "Busy", ".github/workflows/busy.yml")],
            *_pages(32, [*runs, *_old_tail(100, start=50)]),
        )
    )
    err = result[2].decode()
    assert "scan window reaches only" not in err
    assert "Busy: would delete 50 of 1000 (kept top 100 + within 30d)" in err
    assert len([c for c in calls_of(result[3], "gh") if "workflows/32/runs" in " ".join(c)]) == 10


def test_phase_10_failed_deletes_in_a_window_that_reaches_the_threshold_raise_no_warning() -> None:
    """Nothing deleted is not the same as nothing reapable. Ten full pages whose last 100 runs are past retention, every delete failing: the phase stops after five failures and does NOT claim the window can never reach the threshold, because its oldest LISTED run is past it. Byte for byte as the twin, whose five-failure stop ends the scan before its page counter passes the cap."""
    runs = [*_runs(900, age=2.5), *_old_tail(100)]
    result = _p10_sides(
        _p10_fixture(
            [_workflow(37, "Flaky", ".github/workflows/flaky.yml")],
            *_pages(37, runs),
            rule("-X", "DELETE", "actions/runs/", rc=1),
        ),
        argv=(),
    )
    err = result[2].decode()
    assert "Skipping remaining runs for Flaky after 5 consecutive failures" in err
    assert "scan window reaches only" not in err


def test_delta_phase_10_a_budget_out_mid_workflow_lists_at_most_the_capped_window() -> None:
    """Listing first must not become an unbounded listing. Twelve full pages exist and the budget allows 40 deletes: the port reads the ten-page window (never an eleventh), deletes 40, and lists nothing of the next workflow. The twin (the control) stopped reading at page 2, where its budget ran out."""
    runs = [*_runs(100), *_old_tail(1100)]
    world = _p10_fixture(
        [
            _workflow(33, "CI", ".github/workflows/ci.yml"),
            _workflow(34, "Next", ".github/workflows/next.yml"),
        ],
        *_pages(33, runs),
        *_pages(34, _old_tail(102)),
        rule("-X", "DELETE", "actions/runs/", raw=""),
    )
    old, new, _old_err, new_err = _p10_delta(world, argv=(), env={"MAX_DELETES_PER_RUN": "40"})

    def run_reads(calls: list[str], wf_id: int) -> int:
        return len([c for c in calls_of(calls, "gh") if "workflows/%d/runs" % wf_id in " ".join(c)])

    assert run_reads(old[3], 33) == 2, "the control moved"
    assert run_reads(new[3], 33) == 10
    assert run_reads(new[3], 34) == 0
    assert len(_deleted_run_ids(new[3])) == 40
    assert "Phase 10: hit MAX_DELETES_PER_RUN=40; remaining workflow runs deferred" in new_err
    assert "Next:" not in new_err


def test_delta_phase_10_a_spent_budget_lists_no_runs_at_all() -> None:
    """With the budget already spent, the twin still read page 1 of the first workflow before its per-run check refused; the port refuses before listing."""
    world = _p10_fixture(
        [_workflow(35, "CI", ".github/workflows/ci.yml")], *_pages(35, _old_tail(102))
    )
    old, new, old_err, new_err = _p10_delta(world, argv=(), env={"MAX_DELETES_PER_RUN": "0"})
    warning = "Phase 10: hit MAX_DELETES_PER_RUN=0; remaining workflow runs deferred to next run"
    assert warning in old_err
    assert warning in new_err
    assert any("/runs?status=completed" in " ".join(c) for c in calls_of(old[3], "gh"))
    assert not any("/runs?status=completed" in " ".join(c) for c in calls_of(new[3], "gh"))
    assert "Workflow runs: deleted 0 of 0 (across 1 workflows)" in new_err


def test_delta_phase_10_a_run_listed_on_two_pages_is_handled_once() -> None:
    """A run that completes between two page reads pushes the list one place back, so the last run of page 2 is also the first of page 3. The twin (the control) counts it twice and would delete it twice; the port lists it once."""
    world = _p10_fixture(
        [_workflow(36, "CI", ".github/workflows/ci.yml")],
        rule("workflows/36/runs", "&page=1 ", json_body={"workflow_runs": _runs(100)}),
        rule("workflows/36/runs", "&page=2 ", json_body={"workflow_runs": _old_tail(100)}),
        rule("workflows/36/runs", "&page=3 ", json_body={"workflow_runs": _old_tail(51, start=99)}),
        rule("workflows/36/runs", json_body={"workflow_runs": []}),
    )
    _old, _new, old_err, new_err = _p10_delta(world)
    assert old_err.count("Would delete run: 5099 (CI,") == 2, "the control moved"
    assert new_err.count("Would delete run: 5099 (CI,") == 1
    assert "CI: would delete 151 of 251 (kept top 100 + within 30d)" in old_err
    assert "CI: would delete 150 of 250 (kept top 100 + within 30d)" in new_err


# --------------------------------------------------------------------------- PHASE 11: WORKFLOW ARTIFACTS ---------------------------------------------------------------------------


def test_phase_11_deletes_the_expired_and_the_over_age_and_keeps_the_rest() -> None:
    result = sides(
        "cleanup_workflow_artifacts",
        argv=("--dry-run",),
        fixture={
            "gh": [
                rule(
                    "actions/artifacts?per_page=100",
                    json_body={
                        "artifacts": [
                            {"id": 1, "created_at": ago(1.5), "expired": True, "size_in_bytes": 10},
                            {
                                "id": 2,
                                "created_at": ago(30.5),
                                "expired": False,
                                "size_in_bytes": 10,
                            },
                            {
                                "id": 3,
                                "created_at": ago(1.5),
                                "expired": False,
                                "size_in_bytes": 10,
                            },
                        ]
                    },
                )
            ]
        },
    )
    err = result[2].decode()
    assert "[DRY-RUN] Would delete artifact: 1 (created:" in err
    assert "expired: true)" in err
    assert "Would delete artifact: 2 " in err
    assert "Would delete artifact: 3 " not in err
    assert "Artifacts: would delete 2 of 3 (1 already expired, retention: 14d)" in err


def test_phase_11_really_deletes_and_charges_the_budget() -> None:
    result = sides(
        "cleanup_workflow_artifacts",
        fixture={
            "gh": [
                rule(
                    "actions/artifacts?per_page=100",
                    json_body={
                        "artifacts": [
                            {
                                "id": 1,
                                "created_at": ago(30.5),
                                "expired": False,
                                "size_in_bytes": 10,
                            },
                            {
                                "id": 2,
                                "created_at": ago(31.5),
                                "expired": False,
                                "size_in_bytes": 10,
                            },
                        ]
                    },
                ),
                rule("-X", "DELETE", "actions/artifacts/"),
            ]
        },
        env={"MAX_DELETES_PER_RUN": "1"},
    )
    err = result[2].decode()
    assert "Phase 11: hit MAX_DELETES_PER_RUN=1; remaining artifacts deferred" in err
    assert "Artifacts: deleted 1 of 1 (0 already expired, retention: 14d)" in err


def test_phase_11_reads_an_api_failure_as_an_empty_page_and_stops() -> None:
    result = sides("cleanup_workflow_artifacts", fixture={"gh": [rule("artifacts", rc=1)]})
    assert b"Artifacts: deleted 0 of 0 (0 already expired, retention: 14d)" in result[2]
    assert len(calls_of(result[3], "gh")) == 1, "an empty page ends the loop"


ARTIFACTS = "actions/artifacts?per_page=100"


def _artifacts(count: int, *, start: int = 0, expired: bool = True) -> dict:
    return {
        "artifacts": [
            {
                "id": 7000 + start + i,
                "created_at": ago(1.5),
                "expired": expired,
                "size_in_bytes": 10,
            }
            for i in range(count)
        ]
    }


def _deleted_artifact_ids(calls: list[str]) -> list[int]:
    return [
        int(c[-1].rsplit("/", 1)[-1])
        for c in calls_of(calls, "gh")
        if "DELETE" in c and "actions/artifacts/" in c[-1]
    ]


def test_delta_phase_11_lists_every_page_before_the_first_delete() -> None:
    """INTENTIONAL DELTA (Rule T), Phase 10's twin. 200 expired artifacts on two offset pages: the twin deletes page 1's hundred, then reads page 2 of a list that is now 100 long, gets nothing, and never sees artifacts 7100-7199 (the control). The port lists both pages first and deletes all 200."""
    fixture = {
        "gh": [
            rule(ARTIFACTS, "&page=1 ", json_body=_artifacts(100)),
            rule(
                ARTIFACTS, "&page=2 ", json_body=_artifacts(100, start=100), unless_logged="DELETE"
            ),
            rule(ARTIFACTS, json_body=_artifacts(0)),
            rule("-X", "DELETE", "actions/artifacts/", raw=""),
        ]
    }
    old, new = _twin_and_port("cleanup_workflow_artifacts", (), fixture)
    old_err, new_err = old[2].decode(), new[2].decode()
    assert _deleted_artifact_ids(old[3]) == list(range(7000, 7100)), "the control moved"
    assert "Artifacts: deleted 100 of 100 (100 already expired, retention: 14d)" in old_err
    assert _deleted_artifact_ids(new[3]) == list(range(7000, 7200))
    assert "Artifacts: deleted 200 of 200 (200 already expired, retention: 14d)" in new_err
    calls = [" ".join(c) for c in calls_of(new[3], "gh")]
    reads = [i for i, c in enumerate(calls) if ARTIFACTS in c]
    deletes = [i for i, c in enumerate(calls) if "DELETE" in c]
    # Page 2 came back full, so page 3 is read too, and is empty.
    assert len(reads) == 3
    assert max(reads) < min(deletes), "every page is read before the first delete"


def test_delta_phase_11_the_listing_stays_bounded_and_a_spent_budget_lists_nothing() -> None:
    """The listing is bounded by GH_ARTIFACTS_MAX_PAGES (30) as the interleaved loop was: 31 full pages exist and page 31 is never read. With the budget already spent, the twin (the control) read page 1 first; the port reads nothing."""
    full = {"gh": [rule(ARTIFACTS, json_body=_artifacts(100, expired=False))]}
    _old, new = _twin_and_port("cleanup_workflow_artifacts", ("--dry-run",), full)
    assert len(calls_of(new[3], "gh")) == cv.GH_ARTIFACTS_MAX_PAGES

    spent = {"gh": [rule(ARTIFACTS, json_body=_artifacts(3)), rule("-X", "DELETE", raw="")]}
    old, new = _twin_and_port("cleanup_workflow_artifacts", (), spent, {"MAX_DELETES_PER_RUN": "0"})
    warning = "Phase 11: hit MAX_DELETES_PER_RUN=0; remaining artifacts deferred to next run"
    assert warning in old[2].decode()
    assert warning in new[2].decode()
    assert len(calls_of(old[3], "gh")) == 1, "the control moved"
    assert calls_of(new[3], "gh") == []


def test_delta_phase_11_an_artifact_listed_on_two_pages_is_handled_once() -> None:
    page_1 = _artifacts(100)
    page_2 = _artifacts(51, start=99)
    fixture = {
        "gh": [
            rule(ARTIFACTS, "&page=1 ", json_body=page_1),
            rule(ARTIFACTS, "&page=2 ", json_body=page_2),
            rule(ARTIFACTS, json_body=_artifacts(0)),
        ]
    }
    old, new = _twin_and_port("cleanup_workflow_artifacts", ("--dry-run",), fixture)
    old_err, new_err = old[2].decode(), new[2].decode()
    assert old_err.count("Would delete artifact: 7099 ") == 2, "the control moved"
    assert new_err.count("Would delete artifact: 7099 ") == 1
    assert "Artifacts: would delete 150 of 150 (150 already expired" in new_err


# --------------------------------------------------------------------------- PHASE 12: ACTIONS CACHE ---------------------------------------------------------------------------

GB = 1024 * 1024 * 1024


def _caches(*rows: tuple[int, int, str]) -> str:
    """The `--jq` filter emits ONE OBJECT PER LINE, which the twin slurps."""
    return json.dumps(
        {
            "actions_caches": [
                {
                    "id": i,
                    "key": "cache-key-%d" % i,
                    "ref": "refs/heads/main",
                    "size_in_bytes": size,
                    "last_accessed_at": last,
                }
                for i, size, last in rows
            ]
        }
    )


def test_phase_12_does_nothing_when_the_total_is_under_the_ceiling() -> None:
    result = sides(
        "cleanup_actions_cache",
        fixture={"gh": [rule("actions/caches", raw=_caches((1, GB, ago(1.5))))]},
    )
    assert b"Actions cache: 1024 MB <= ceiling, nothing to evict" in result[2]
    assert len(calls_of(result[3], "gh")) == 1


def test_phase_12_evicts_the_least_recently_used_until_it_is_under_the_ceiling() -> None:
    result = sides(
        "cleanup_actions_cache",
        argv=("--dry-run",),
        fixture={
            "gh": [
                rule(
                    "actions/caches",
                    raw=_caches(
                        (1, 3 * GB, ago(9.5)),
                        (2, 2 * GB, ago(5.5)),
                        (3, 2 * GB, ago(1.5)),
                    ),
                )
            ]
        },
    )
    err = result[2].decode()
    assert "[DRY-RUN] Would delete cache: id=1 size=3072MB" in err
    assert "key=cache-key-1..." in err, "the key is truncated to 40 chars plus dots"
    assert "id=2" not in err, "7 GB - 3 GB = 4 GB, already under the 5 GB ceiling"
    # "freeING" in a dry run, "freeD" in a real one. The port collapsed the two branches into one verb-substituted line and this assertion is what caught it, so it stays spelled out.
    assert (
        "Actions cache: would delete 1 of 3, freeing ~3072 MB (surviving: ~4096 MB / ceiling 5 GB)"
        in err
    )


def test_phase_12_says_none_found_on_an_empty_listing() -> None:
    result = sides("cleanup_actions_cache", fixture={"gh": [rule("actions/caches", raw=_caches())]})
    assert b"No Actions cache entries found" in result[2]


def test_delta_a_failed_cache_listing_is_named_and_evicts_nothing() -> None:
    """INTENTIONAL DELTA (Rule T), HAZARD 9. `gh api ... | jq -s 'sort_by(...)' || echo "[]"` covers the WHOLE pipeline, and `echo` APPENDS to what jq already wrote (`jq -s` prints `[]` even for an empty stream). A gh that failed for ANY reason (a rate limit is the likely one) therefore left two json values, every later jq answered twice (`total = "0\n0"`), `[[ "0\n0" -eq 0 ]]` was an arithmetic syntax error, and the next `$((total_bytes / 1024 / 1024))` was an expansion error that unwound `run_all_phases`: exit 1, with one line of bash arithmetic diagnostics naming no phase. The first half is that control.

    The port says the listing failed and what gh exited with, evicts nothing (a partial listing is not a basis for deleting caches), and returns normally: exit 0, so the rest of a run is not lost.
    """
    fixture = {"gh": [rule("actions/caches", rc=1)]}
    old, new = _twin_and_port("cleanup_actions_cache", (), fixture)
    assert old[0] == 1, "the twin's unwind moved"
    assert "%s in expression" % bash_dialect.arith_syntax_error() in old[2].decode()
    text = new[2].decode()
    assert new[0] == 0
    assert "Phase 12: Cleaning up Actions cache (target <= 5 GB)" in text
    assert "Failed to list Actions caches (gh exited 1)" in text
    assert "arithmetic" not in text
    assert "value too great" not in text
    assert not [c for c in calls_of(new[3], "gh") if "DELETE" in c], "nothing may be evicted"


# --------------------------------------------------------------------------- THE WHOLE RUN ---------------------------------------------------------------------------


def test_run_all_phases_over_an_empty_world_is_identical_end_to_end() -> None:
    """Every phase, in order, with every API answering empty. This is the case that pins the BLANK LINES -- `echo ""` puts them on STDOUT while every log line goes to stderr, so a port that printed them to the wrong stream would pass every per-phase case above and fail here."""
    result = sides(
        "run_all_phases",
        argv=("--dry-run",),
        fixture={
            # A cache listing that SUCCEEDS, because a failing one truncates the run through HAZARD 9 and this case is about the summary.
            "gh": [rule("actions/caches", raw=_caches()), rule("", rc=1)],
            "curl": [rule("", rc=1)],
            "aws": [rule("", rc=1)],
        },
        env=cf_env(),
        port_delta=_phase_10_delta,
    )
    assert result[0] == 0
    assert result[1] == b"\n" * 15, "14 inter-phase blanks plus the one before the total"
    err = result[2].decode()
    assert "Housekeeping: cleanup-versions" in err
    assert "Retention: 14 days OR last 20 versions" in err
    assert "DRY-RUN mode: no deletions will be performed" in err
    assert "Total deletes this run: 0 / 1500" in err
    assert "Housekeeping complete" in err
    for phase_label in (
        "Phase 1:",
        "Phase 2:",
        "Phase 3:",
        "Phase 4:",
        "Phase 5:",
        "Phase 5b:",
        "Phase 6:",
        "Phase 7:",
        "Phase 7b:",
        "Phase 8:",
        "Phase 9:",
        "Phase 10:",
        "Phase 11:",
        "Phase 12:",
    ):
        assert phase_label in err, phase_label


def test_run_all_phases_exits_1_once_at_the_end_when_a_phase_latched() -> None:
    """ONE exit point, AFTER every phase has run. Returning non-zero out of a phase instead is what once disabled Phase 8f and unset errexit for 9-12."""
    result = sides(
        "run_all_phases",
        fixture={
            # A READABLE tag list that lacks v9.0.0: drift. (An unreadable one keeps everything, see the delta test below.)
            "gh": [
                rule("actions/caches", raw=_caches()),
                rule("git/ref/tags", json_body={"object": {"type": "commit", "sha": "abc"}}),
                rule("/tags", json_body=[{"name": "v1.0.0"}]),
                rule("", rc=1),
            ],
            "curl": [rule("", rc=1)],
            "aws": [
                rule(("ls s3://" + RELEASES_BUCKET + "/cli/ "), raw=pre_line("v9.0.0/")),
                rule("list-objects-v2", "ends_with(Key", raw="cli/v9.0.0/.released\n"),
                rule("list-objects-v2", "Contents[0].LastModified", raw="None\n"),
                rule("list-multipart-uploads", raw="null\n"),
                rule("", rc=1),
            ],
        },
        env=dict(R2_ENV, GITHUB_ACTIONS="true"),
        port_delta=_phase_10_delta,
    )
    assert result[0] == 1
    err = result[2].decode()
    assert "drift: cli/v9.0.0/.released exists but git tag v9.0.0 missing" in err
    assert "Housekeeping FAILED: see the ::error annotations above." in err
    assert "Phase 12:" in err, "every later phase still ran"
    assert "Housekeeping complete" in err


def test_delta_phase_8d_an_unreadable_tag_list_is_not_an_empty_one() -> None:
    """INTENTIONAL DELTA (PLAN-gh-retry G12). The twin read a failed tag listing as no tags, so a sentinel-less prefix looked like an orphan and a sentinel looked like drift. The port retries the read, then skips the orphan sweep and the drift check for the run and says so."""
    fixture = {
        "gh": [rule("actions/caches", raw=_caches()), rule("", rc=1, stderr="gh: HTTP 502\n")],
        "curl": [rule("", rc=1)],
        "aws": [
            rule(("ls s3://" + RELEASES_BUCKET + "/cli/ "), raw=pre_line("v9.0.0/")),
            rule("list-objects-v2", "ends_with(Key", raw="cli/v9.0.0/.released\n"),
            rule("list-objects-v2", "Contents[0].LastModified", raw="None\n"),
            rule("list-multipart-uploads", raw="null\n"),
            rule("", rc=1),
        ],
    }
    old, new = _twin_and_port("run_all_phases", (), fixture, dict(R2_ENV, GITHUB_ACTIONS="true"))
    assert "drift: cli/v9.0.0/.released exists" in old[2].decode(), "twin moved"
    new_err = new[2].decode()
    assert "8d: could not list git tags; skipping orphan deletion and drift checks" in new_err
    assert "drift:" not in new_err
    assert not [c for c in new[3] if "s3\trm" in c or "\trm\t" in c]
    assert len([c for c in new[3] if f"repos/{GH_REPO}/tags" in c]) >= 3


def test_the_guards_refuse_in_the_twins_order() -> None:
    """`require_cmd gh jq curl aws` then `require_var GH_TOKEN`, at SOURCE time, so a host missing two of them is told about the FIRST one."""
    for drop, message in (
        ("gh", "Required command 'gh' is not available"),
        ("curl", "Required command 'curl' is not available"),
        ("aws", "Required command 'aws' is not available"),
    ):
        result = sides("cleanup_releases", env={"_drop": drop})
        assert message.encode() in result[2], drop
        assert result[0] == 1, drop


def test_an_unset_gh_token_refuses_before_any_phase_runs() -> None:
    result = sides("cleanup_releases", env={"GH_TOKEN": ""})
    assert b"Required environment variable 'GH_TOKEN' is not set" in result[2]
    assert result[0] == 1
    assert result[3] == []


# --------------------------------------------------------------------------- COVERAGE CONTROL ---------------------------------------------------------------------------


# Helpers that call `sides` on their caller's behalf; see `_phases_with_a_case`.
DIFFERENTIAL_WRAPPERS = ("sides_lifetime",)


def _phases_with_a_case() -> set[str]:
    """Every phase name this file hands to `sides(...)`, read from the source rather than from a runtime accumulator.

    A literal first argument counts, and so does a name bound by a `for` over a literal tuple (the Cloudflare skip case). A `sides` call whose phase cannot be resolved either way is itself a failure, so the scan cannot quietly under-count.

    `DIFFERENTIAL_WRAPPERS` run `sides` for their caller, so THEIR call sites are scanned the same way, and the one `sides` call inside each wrapper's own body (whose phase is a parameter) is the only call exempted.
    """
    tree = ast.parse(pathlib.Path(__file__).read_text(encoding="utf-8"))
    parents: dict[ast.AST, ast.AST] = {}
    for node in ast.walk(tree):
        for child in ast.iter_child_nodes(node):
            parents[child] = node
    found: set[str] = set()
    unresolved: list[int] = []
    for node in ast.walk(tree):
        if not (
            isinstance(node, ast.Call)
            and isinstance(node.func, ast.Name)
            and node.func.id in ("sides", *DIFFERENTIAL_WRAPPERS)
        ):
            continue
        owner = parents.get(node)
        while owner is not None and not isinstance(owner, ast.FunctionDef):
            owner = parents.get(owner)
        if isinstance(owner, ast.FunctionDef) and owner.name in DIFFERENTIAL_WRAPPERS:
            continue
        first = node.args[0] if node.args else None
        if isinstance(first, ast.Constant) and isinstance(first.value, str):
            found.add(first.value)
            continue
        resolved = False
        if isinstance(first, ast.Name):
            up = parents.get(node)
            while up is not None and not isinstance(up, ast.For):
                up = parents.get(up)
            if isinstance(up, ast.For):
                for sub in ast.walk(up.iter):
                    if isinstance(sub, ast.Constant) and isinstance(sub.value, str):
                        found.add(sub.value)
                        resolved = True
        if not resolved:
            unresolved.append(node.lineno)
    assert not unresolved, (
        "sides() called with a phase this scan cannot resolve, at line(s) %s" % unresolved
    )
    return found


def test_every_phase_was_driven_by_at_least_one_case() -> None:
    """ZERO CASES FOR A PHASE IS A FAILURE, not a pass.

    A file of 14 phases where a rename or a refactor quietly left one undriven would still be all-green, and the green would mean nothing for that phase. Reads the file's own source, so the answer is the same on every xdist worker.
    """
    driven = _phases_with_a_case()
    missing = sorted(set(PHASES) - driven)
    assert not missing, (
        "no differential case drives: %s. A phase with no case is not verified, "
        "and this file's green would be a claim it has not earned." % ", ".join(missing)
    )
    assert len(driven & set(PHASES)) >= len(PHASES)


# --------------------------------------------------------------------------- PLAN-gh-retry G10: AN UNREADABLE PR STATE KEEPS THE RESOURCE ---------------------------------------------------------------------------

# `gh pr view` for a number GitHub cannot resolve. A PR number is never reused or removed, so this is an unreadable read, never a closed PR. It is not transient, so the port does not sleep on it.
PR_NOT_FOUND = rule(
    "pr",
    "view",
    rc=1,
    stderr="GraphQL: Could not resolve to a PullRequest with the number of 3. (HTTP 404)\n",
)


def _kept_unreadable(twin: tuple, port: tuple, *, deleted: str, keep_line: str) -> None:
    twin_err, port_err = twin[2].decode(), port[2].decode()
    assert deleted in twin_err, "the twin's delete-on-UNKNOWN moved"
    assert deleted not in port_err
    assert keep_line in port_err
    assert port[0] == 0


def test_delta_phase_6_keeps_an_environment_whose_pr_state_is_unreadable() -> None:
    """INTENTIONAL DELTA. The twin took `UNKNOWN` for not-OPEN and deleted the environment of a PR it could not read."""
    old, new = _twin_and_port(
        "cleanup_environments",
        ("--dry-run",),
        {
            "gh": [
                PR_NOT_FOUND,
                rule(
                    "environments",
                    json_body={
                        "environments": [
                            {"name": "pr-3", "created_at": ago(9.5), "updated_at": ago(9.5)}
                        ]
                    },
                ),
            ]
        },
    )
    _kept_unreadable(
        old,
        new,
        deleted="Would delete environment: pr-3 (PR #3 state: UNKNOWN)",
        keep_line="KEEP environment pr-3: PR #3 state unreadable",
    )


def test_delta_phase_7_keeps_a_database_whose_pr_state_is_unreadable() -> None:
    fixture = {
        "gh": [PR_NOT_FOUND],
        "curl": [
            rule(
                "d1/database?per_page=100",
                json_body={
                    "success": True,
                    "result": [{"name": "account-db-pr-3", "uuid": "uuid-3"}],
                },
            )
        ],
    }
    old, new = _twin_and_port("cleanup_d1_databases", ("--dry-run",), fixture, cf_env())
    _kept_unreadable(
        old,
        new,
        deleted="Would delete D1 database: account-db-pr-3 (PR #3 state: UNKNOWN)",
        keep_line="KEEP D1 database account-db-pr-3: PR #3 state unreadable",
    )
    assert "D1 databases: would delete 0 of 1 (1 open PRs, skipped)" in new[2].decode()


def test_delta_phase_7b_keeps_a_widget_whose_pr_state_is_unreadable() -> None:
    fixture = {
        "gh": [PR_NOT_FOUND],
        "curl": [
            rule(
                "challenges/widgets?per_page=100",
                json_body=_widgets(("rediacc-console-pr-3", ago(90.5))),
            )
        ],
    }
    old, new = _twin_and_port("cleanup_orphan_turnstile_widgets", ("--dry-run",), fixture, cf_env())
    _kept_unreadable(
        old,
        new,
        deleted="Would delete Turnstile widget: rediacc-console-pr-3 (PR #3 state: UNKNOWN)",
        keep_line="KEEP Turnstile widget rediacc-console-pr-3: PR #3 state unreadable",
    )


def test_delta_phase_8b_keeps_a_prefix_whose_pr_state_is_unreadable() -> None:
    fixture = r2_fixture(
        rule(("ls s3://" + RELEASES_BUCKET + "/apt/ "), raw=pre_line("pr-3/")),
        rule("--prefix apt/pr-3/", raw="%s\n" % ago(1.5)),
        gh=[PR_NOT_FOUND, rule("tags", raw="")],
    )
    old, new = _twin_and_port("cleanup_r2", (), fixture, R2_ENV)
    _kept_unreadable(
        old,
        new,
        deleted=("Deleted s3://" + RELEASES_BUCKET + "/apt/pr-3/ (PR #3 UNKNOWN)"),
        keep_line="KEEP R2 prefix apt/pr-3/: PR #3 state unreadable",
    )
    assert "8b: deleted 0 PR channel prefix(es)" in new[2].decode()


class _GhScript:
    """A fake one-attempt `gh` for `gh_retry.gh`: answers in order, the last answer repeating."""

    def __init__(self, *answers: tuple[int, str, str]) -> None:
        self.answers = list(answers)
        self.calls = 0

    def __call__(self, args, **_kw):
        self.calls += 1
        rc, out, err = self.answers.pop(0) if len(self.answers) > 1 else self.answers[0]
        return ghx.GhResult(["gh", *args], rc, out, err)


def test_gh_read_retries_a_5xx_then_returns_the_answer(monkeypatch) -> None:
    naps: list[list[str]] = []

    def record_nap(argv: list[str]) -> int:
        naps.append(argv)
        return 0

    monkeypatch.setattr(cv, "run_silent", record_nap)
    script = _GhScript((1, "", "gh: Server Error (HTTP 502)"), (0, "v1\nv2\n", ""))
    monkeypatch.setattr(ghx, "gh", script)
    assert cv.gh_read(["api", "x"]) == (0, "v1\nv2")
    assert script.calls == 2
    assert naps == [["sleep", "5"]]


def test_gh_read_gives_up_after_three_attempts_and_names_the_read(monkeypatch, capsys) -> None:
    monkeypatch.setattr(cv, "run_silent", lambda _argv: 0)
    script = _GhScript((1, "", "gh: Server Error (HTTP 503)"))
    monkeypatch.setattr(ghx, "gh", script)
    code, out = cv.gh_read(["api", "repos/a/b/tags"])
    assert (code, out) == (1, "")
    assert script.calls == 3
    assert "still failing after 3 attempts (gh: Server Error (HTTP 503))" in capsys.readouterr().err


def test_gh_read_does_not_retry_a_4xx(monkeypatch, capsys) -> None:
    script = _GhScript((1, "", "gh: Not Found (HTTP 404)"))
    monkeypatch.setattr(ghx, "gh", script)
    assert cv.gh_read(["api", "x"])[0] == 1
    assert script.calls == 1
    assert "still failing" not in capsys.readouterr().err


# --------------------------------------------------------------------------- WORD-NAMED PREVIEWS (PLAN-preview-signer N3). Port only: the twin predates the `pv-<w>-<w>-<w>` names, so there is no golden to compare and each case asserts the port's call log directly. ---------------------------------------------------------------------------

# base64 of 32 bytes of "A"; authenticates nothing.
PREVIEW_KEY = "QUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUE="


def _pv(pr: int) -> str:
    return preview_name.preview_name(pr, base64.b64decode(PREVIEW_KEY))


def _port(phase: str, fixture: dict, env: dict, argv: tuple[str, ...] = ()):
    with tempfile.TemporaryDirectory() as td:
        base = pathlib.Path(td) / "python"
        base.mkdir(parents=True)
        return _run("python", phase, argv, fixture, dict(env), base)


def _workers_fixture(open_prs: list[int], names: list[str]) -> dict:
    return {
        "gh": [rule("pr", "list", json_body=[{"number": n} for n in open_prs])],
        "curl": [
            rule("-X DELETE", json_body={"success": True}),
            rule(
                "workers/scripts",
                json_body={"success": True, "result": [{"id": n} for n in names]},
            ),
        ],
    }


def _deleted_workers(calls: list[str]) -> list[str]:
    urls = [
        c for argv in calls_of(calls, "curl") if "DELETE" in argv for c in argv if "/scripts/" in c
    ]
    return sorted(u.split("/scripts/")[1].split("?")[0] for u in urls)


def test_phase_5b_deletes_a_word_named_preview_no_open_pr_derives_and_keeps_the_live_one() -> None:
    live, dead = _pv(7), _pv(3)
    names = [live, live + "-signer", dead, dead + "-signer", "signer-bench-eu", "signer-eu"]
    result = _port(
        "cleanup_preview_workers",
        _workers_fixture([7], names),
        cf_env(PREVIEW_NAME_KEY=PREVIEW_KEY),
    )
    assert _deleted_workers(result[3]) == sorted([dead, dead + "-signer"])
    err = result[2].decode()
    assert "Deleted Worker: %s (no open PR derives it)" % dead in err
    assert "Workers: 6 script(s) seen, 2 orphan(s) deleted" in err


def test_phase_5b_keeps_every_word_named_preview_without_the_key() -> None:
    """Fails closed: without PREVIEW_NAME_KEY no name can be proved an orphan, so none is deleted and the line says why."""
    dead = _pv(3)
    result = _port(
        "cleanup_preview_workers",
        _workers_fixture([], [dead, "pr-4"]),
        cf_env(PREVIEW_NAME_KEY=""),
    )
    assert _deleted_workers(result[3]) == ["pr-4"]
    assert "KEEP Worker %s: PREVIEW_NAME_KEY is required" % dead in result[2].decode()


def test_phase_5b_without_a_word_named_preview_needs_no_key() -> None:
    """The control: the pr-N path is unchanged, and no key is read when no Worker has the word shape."""
    result = _port(
        "cleanup_preview_workers",
        _workers_fixture([], ["pr-4", "signer-bench-eu"]),
        cf_env(PREVIEW_NAME_KEY=""),
    )
    err = result[2].decode()
    assert "KEEP" not in err
    assert "Deleted Worker: pr-4 (PR #4 closed)" in err
    assert _deleted_workers(result[3]) == ["pr-4"]


def test_phase_8b_reaps_a_word_named_channel_no_open_pr_derives_and_keeps_the_live_one() -> None:
    live, dead = _pv(7), _pv(3)
    result = _port(
        "cleanup_r2",
        r2_fixture(
            rule(
                ("ls s3://" + RELEASES_BUCKET + "/cli/ "),
                raw=pre_line(live + "/") + pre_line(dead + "/"),
            ),
            rule("--prefix cli/%s/" % live, raw="%s\n" % ago(1.5)),
            rule("--prefix cli/%s/" % dead, raw="%s\n" % ago(1.5)),
            gh=[rule("pr", "list", json_body=[{"number": 7}]), rule("tags", raw="")],
        ),
        dict(R2_ENV, PREVIEW_NAME_KEY=PREVIEW_KEY),
    )
    err = result[2].decode()
    assert ("Deleted s3://%s/cli/%s/ (no open PR derives it)" % (RELEASES_BUCKET, dead)) in err
    assert "8b: deleted 1 PR channel prefix(es)" in err
    rms = [c for c in calls_of(result[3], "aws") if c[:2] == ["s3", "rm"]]
    assert [c[2] for c in rms] == ["s3://%s/cli/%s/" % (RELEASES_BUCKET, dead)]
    assert len([c for c in calls_of(result[3], "gh") if c[:2] == ["pr", "list"]]) == 1, (
        "listed once"
    )


def test_phase_8b_keeps_a_word_named_channel_when_the_open_pr_list_is_unreadable() -> None:
    dead = _pv(3)
    result = _port(
        "cleanup_r2",
        r2_fixture(
            rule(("ls s3://" + RELEASES_BUCKET + "/cli/ "), raw=pre_line(dead + "/")),
            rule("--prefix cli/%s/" % dead, raw="%s\n" % ago(1.5)),
            gh=[rule("pr", "list", rc=1), rule("tags", raw="")],
        ),
        dict(R2_ENV, PREVIEW_NAME_KEY=PREVIEW_KEY),
    )
    assert "KEEP R2 prefix %s: the open PR list is unreadable" % dead in result[2].decode()
    assert [c for c in calls_of(result[3], "aws") if c[:2] == ["s3", "rm"]] == []


def test_phase_8b_age_branch_deletes_a_stale_word_named_channel_without_the_key() -> None:
    """Reviews dc4708fc.1 and .3: the age limit applies to a word-named channel like any PR channel, key and PR list or not; the same channel, fresh, is kept (the control)."""
    stale, fresh = _pv(3), _pv(4)
    result = _port(
        "cleanup_r2",
        r2_fixture(
            rule(
                ("ls s3://" + RELEASES_BUCKET + "/cli/ "),
                raw=pre_line(stale + "/") + pre_line(fresh + "/"),
            ),
            rule("--prefix cli/%s/" % stale, raw="%s\n" % ago(5.5)),
            rule("--prefix cli/%s/" % fresh, raw="%s\n" % ago(1.5)),
            gh=[rule("pr", "list", rc=1), rule("tags", raw="")],
        ),
        dict(R2_ENV, PREVIEW_NAME_KEY=""),
    )
    err = result[2].decode()
    assert ("Deleted s3://%s/cli/%s/ (stale 5d)" % (RELEASES_BUCKET, stale)) in err
    rms = [c for c in calls_of(result[3], "aws") if c[:2] == ["s3", "rm"]]
    assert [c[2] for c in rms] == ["s3://%s/cli/%s/" % (RELEASES_BUCKET, stale)]

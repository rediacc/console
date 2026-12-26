"""Differential: `rediacc_ci.infra.ci_start_elite` against its twin `.ci/scripts/infra/ci-start-elite.sh`.

THE SEAM IS PATH AND THE FIXTURE ROOT, on the `test_infra_ci_stop_elite.py` precedent. Both subjects derive the console root from their own file location (`BASH_SOURCE[0]` / `__file__`), so each case COPIES both of them into a fresh tree at the right relative depth and runs the copies; driving the tracked files would point both at this checkout's real `private/elite` and its real
`.ci/docker/ci`. `run.sh`, `curl` and `docker` are recording fakes, so the comparison asserts on the ARGV SEQUENCE both sides produced as well as on stdout: a port that printed "Starting Elite services via ./run.sh up" and never ran it would pass a stdout-only comparison.

THE CI ENVIRONMENT IS THE REAL ONE, NOT A STUB. The port calls `rediacc_ci.infra.ci_env.apply()` in-process (W7P5-c); the frozen twin answers were recorded when it still sourced the real `ci-env.sh`, so these cases check that the in-process call delivers the same exported set, the same `.env` and the same stdout that the `source` did. Every secret it would otherwise GENERATE is pre-set in the fixture environment so that both
sides take the `${VAR:-...}` arms and the result is deterministic -- a generated
Ed25519 pair differs on every run and would make byte comparison impossible. `test_generated_secrets_path_agrees_on_shape` covers the generating arm separately, on names rather than values.

THE SLEEP IS NULLED IN THE COPIES, AND NOTHING ELSE IS. The health budget is 180s at a 2s interval, so waiting it out on both sides costs six minutes per
timeout case. The obvious shortcut -- shrinking `timeout=180` -- also shrinks
the PROBE COUNT, which is the thing this differential can actually see. So the copies keep every constant and replace only `sleep $interval` / `sleep 0`, which means both sides still perform all 90 probes and the comparison is over the real arithmetic rather than over a miniature of it. `test_the_null_sleep_anchors_still_exist` fails the moment either anchor moves, so the rewrite
can never silently stop applying and leave a case that waits three real minutes, or -- far worse -- passes because both sides skipped the loop.

ONE LINE IS NORMALIZED, and only one: ` load average (1m 5m 15m): ...`. Both sides read the real `/proc/loadavg`, seconds apart, so the numbers legitimately differ. `_normalize` masks the values and `test_the_load_line_is_really_there` asserts both sides printed a well-formed one, so the mask cannot hide its absence.

THE TWIN IS A SHIM NOW (W11-C). Every `old` answer comes from `goldens/twins/infra.ci-start-elite.jsonl` through `differential.twin_run`: both streams (the load line masked), the docker/curl/run.sh call log and the written `.env`, as the original bash produced them on the fixture each case builds. The shim itself is held by `test_the_shim_*`.

K=5 LEDGER: the ledger (deleted in commit:936280cd35), recorded
against a disposable git repo built outside this checkout (this checkout is never clean and `the shadow gate (commit:bf054adcd4) --record` refuses a dirty tree). See that file's own recording notes in the wave report.
"""

from __future__ import annotations

import importlib
import os
import pathlib
import re
import shutil
import subprocess
import tempfile
from typing import Any

import pytest

from rediacc_ci import paths
from rediacc_ci.tests import differential as diff
from rediacc_ci.tests.wkloader import docker_less_path
from rediacc_ci.well_known import IMAGE_REGISTRY

ROOT = paths.repo_root()
TWIN_REL = ".ci/scripts/infra/ci-start-elite.sh"
TWIN = ROOT / TWIN_REL
PORT = ROOT / ".ci" / "rediacc_ci" / "infra" / "ci_start_elite.py"

# The health budget as both files really carry it. The copies keep it.
REAL_TIMEOUT = 180

# Pre-set so the CI environment generates nothing: every generating arm is guarded by
# `[[ -z "${VAR:-}" ]]` or `${VAR:-$(...)}`.
DETERMINISTIC_SECRETS = {
    "ACCOUNT_ED25519_PRIVATE_KEY": "fixture-ed25519-private",
    "ACCOUNT_ED25519_PUBLIC_KEY": "fixture-ed25519-public",
    "ACCOUNT_X25519_PRIVATE_KEY": "fixture-x25519-private",
    "ACCOUNT_X25519_PUBLIC_KEY": "fixture-x25519-public",
    "ACCOUNT_SERVER_API_KEY": "fixture-api-key",
    "ACCOUNT_JWT_SECRET": "fixture-jwt-secret",
    "STRIPE_WEBHOOK_SECRET": "whsec_fixture",
}

FAKE_RUN_SH = """#!/usr/bin/env python3
import sys
LOG = %(log)r
UP_RC = %(up_rc)d
LOGS_RC = %(logs_rc)d
with open(LOG, "a", encoding="utf-8") as fh:
    fh.write("run.sh\\t" + "\\t".join(sys.argv[1:]) + "\\n")
argv = sys.argv[1:]
if argv[:1] == ["up"]:
    sys.stdout.write("[fake run.sh] up\\n")
    sys.exit(UP_RC)
if argv[:1] == ["logs"]:
    sys.stdout.write("[fake run.sh] logs " + " ".join(argv[1:]) + "\\n")
    sys.exit(LOGS_RC)
sys.exit(0)
"""

# A curl that fails the first FAIL_TIMES probes and then succeeds, counting in a file so the count survives across processes exactly as a real service coming up slowly would.
FAKE_CURL = """#!/usr/bin/env python3
import os, sys
LOG = %(log)r
COUNTER = %(counter)r
FAIL_TIMES = %(fail_times)d
NEVER = %(never)d
with open(LOG, "a", encoding="utf-8") as fh:
    fh.write("curl\\t" + "\\t".join(sys.argv[1:]) + "\\n")
n = 0
if os.path.exists(COUNTER):
    n = int(open(COUNTER).read() or "0")
with open(COUNTER, "w") as fh:
    fh.write(str(n + 1))
if NEVER or n < FAIL_TIMES:
    sys.stderr.write("curl: (7) Failed to connect\\n")
    sys.exit(7)
sys.exit(0)
"""

FAKE_DOCKER = """#!/usr/bin/env python3
import sys
LOG = %(log)r
PS_LINES = %(ps_lines)r
with open(LOG, "a", encoding="utf-8") as fh:
    fh.write("docker\\t" + "\\t".join(sys.argv[1:]) + "\\n")
if sys.argv[1:2] == ["ps"]:
    for line in PS_LINES:
        sys.stdout.write(line + "\\n")
    sys.exit(0)
sys.exit(0)
"""


BASH_SLEEP_ANCHOR = "        sleep $interval\n"
PY_SLEEP_ANCHOR = "        time.sleep(INTERVAL_SECONDS)\n"


def _null_sleep_bash(text: str) -> str:
    if text.count(BASH_SLEEP_ANCHOR) != 1:
        raise AssertionError("the bash sleep anchor moved; see the module docstring")
    return text.replace(BASH_SLEEP_ANCHOR, "        sleep 0\n")


def _null_sleep_python(text: str) -> str:
    if text.count(PY_SLEEP_ANCHOR) != 1:
        raise AssertionError("the Python sleep anchor moved; see the module docstring")
    return text.replace(PY_SLEEP_ANCHOR, "        time.sleep(0)\n")


def _fixture(
    base: pathlib.Path,
    *,
    elite_dir: bool = True,
    up_rc: int = 0,
    logs_rc: int = 0,
    curl_fail_times: int = 0,
    curl_never: bool = False,
    ps_lines: tuple[str, ...] = (
        "NAMES\tSTATUS\tPORTS",
        "rediacc-web\tUp 3 seconds\t0.0.0.0:80->80/tcp",
        "unrelated-thing\tUp 1 second\t",
    ),
    with_docker: bool = True,
    port_source: str | None = None,
) -> pathlib.Path:
    """A tree shaped like the repository, holding COPIES of both subjects."""
    root = base / "tree"
    (root / ".ci" / "scripts" / "infra").mkdir(parents=True)
    (root / ".ci" / "rediacc_ci" / "infra").mkdir(parents=True)
    (root / ".ci" / "docker" / "ci").mkdir(parents=True)

    # Only the freeze runs the bash; compare mode never does.
    if diff.regolden_mode(TWIN_REL) == "bash":
        (root / ".ci" / "scripts" / "infra" / TWIN.name).write_text(
            _null_sleep_bash(TWIN.read_text(encoding="utf-8")), encoding="utf-8"
        )
    (root / ".ci" / "rediacc_ci" / "infra" / PORT.name).write_text(
        _null_sleep_python(
            port_source if port_source is not None else PORT.read_text(encoding="utf-8")
        ),
        encoding="utf-8",
    )

    log = root / "calls.log"
    log.write_text("", encoding="utf-8")

    if elite_dir:
        elite = root / "private" / "elite"
        elite.mkdir(parents=True)
        run_sh = elite / "run.sh"
        run_sh.write_text(
            FAKE_RUN_SH % {"log": str(log), "up_rc": up_rc, "logs_rc": logs_rc},
            encoding="utf-8",
        )
        run_sh.chmod(0o755)

    binder = root / "fxbin"
    binder.mkdir()
    curl = binder / "curl"
    curl.write_text(
        FAKE_CURL
        % {
            "log": str(log),
            "counter": str(root / "curl.count"),
            "fail_times": curl_fail_times,
            "never": int(curl_never),
        },
        encoding="utf-8",
    )
    curl.chmod(0o755)
    if with_docker:
        docker = binder / "docker"
        docker.write_text(
            FAKE_DOCKER % {"log": str(log), "ps_lines": list(ps_lines)}, encoding="utf-8"
        )
        docker.chmod(0o755)
    return root


LOAD_LINE = re.compile(r"^  load average \(1m 5m 15m\): .*, cores: .*$", re.MULTILINE)


def _normalize(text: str, root: pathlib.Path) -> str:
    text = text.replace(str(root), "<root>")
    return LOAD_LINE.sub("  load average (1m 5m 15m): <masked>, cores: <masked>", text)


def _mask_load(text: str) -> str:
    return LOAD_LINE.sub("  load average (1m 5m 15m): <masked>, cores: <masked>", text)


def _signature(root: pathlib.Path) -> list[str]:
    """What distinguishes one fixture from another, with no path in it: the fakes' text with this root folded out, and which files exist."""
    parts = []
    for rel in ("fxbin/curl", "fxbin/docker", "private/elite/run.sh"):
        path = root / rel
        parts.append(
            "%s=%s" % (rel, path.read_text(encoding="utf-8").replace(str(root), "<root>"))
            if path.exists()
            else "%s=absent" % rel
        )
    return parts


def _run(
    which: str, root: pathlib.Path
) -> tuple[subprocess.CompletedProcess[str], list[str], str | None]:
    if which != "old":
        return _live(which, root)
    cell: dict[str, tuple] = {}

    def side(which: str):
        def run():
            cell["v"] = _live(which, root)
            proc = cell["v"][0]
            # The load-average line is a live host reading, never compared (`_normalize`); recorded masked so a re-record does not mistake a different load for a change.
            return proc.returncode, _mask_load(proc.stdout), _mask_load(proc.stderr)

        return run

    def extra(i: int):
        def read() -> str:
            value = cell["v"][i]
            if i == 1:
                return "".join("%s\n" % c for c in value)
            return diff.ABSENT if value is None else value

        return read

    rc, out, err, got = diff.twin_run(
        TWIN_REL,
        ["old", *_signature(root)],
        side("old"),
        port=side("new"),
        extras={"calls": extra(1), "env": extra(2)},
        work=(str(root),),
    )
    proc = subprocess.CompletedProcess(["bash", TWIN_REL], rc, out, err)
    return (
        proc,
        [line for line in got["calls"].splitlines() if line],
        None if got["env"] == diff.ABSENT else got["env"],
    )


def _live(
    which: str, root: pathlib.Path
) -> tuple[subprocess.CompletedProcess[str], list[str], str | None]:
    env = dict(os.environ)
    env.update(DETERMINISTIC_SECRETS)
    env["PYTHONDONTWRITEBYTECODE"] = "1"
    # The subject imports `rediacc_ci.infra.ci_env` (W7P5-c); the copy runs by path, so the package comes from this checkout.
    env["PYTHONPATH"] = str(ROOT / ".ci")
    # A docker-less fixture gets a PATH that really has none: the host's docker would otherwise sit behind the fixture bin and answer `docker-missing-entirely` (the account twin's golden recorded exactly that, 9e183fe2e).
    rest = (
        env.get("PATH", "")
        if (root / "fxbin" / "docker").exists()
        else docker_less_path(root / "nodocker")
    )
    env["PATH"] = "%s:%s" % (root / "fxbin", rest)
    # PREPENDED, not replaced: the subjects need the system's real bash, env, grep and nproc. The fakes come first, so a real docker or curl on this host is shadowed and never reached -- asserted by `test_the_fakes_are_actually_reached`.
    env.pop("GITHUB_ACTIONS", None)
    env.pop("GITHUB_ENV", None)
    if which == "old":
        cmd = ["bash", str(root / ".ci" / "scripts" / "infra" / TWIN.name)]
    else:
        cmd = ["python3", str(root / ".ci" / "rediacc_ci" / "infra" / PORT.name)]
    proc = subprocess.run(cmd, capture_output=True, text=True, env=env, check=False, timeout=180)
    calls = [line for line in (root / "calls.log").read_text(encoding="utf-8").splitlines() if line]
    written = root / "private" / "elite" / ".env"
    return proc, calls, written.read_text(encoding="utf-8") if written.exists() else None


CASES = [
    # name, kwargs
    ("happy-web-ready-first-probe", {}),
    ("web-slow-two-failed-probes", {"curl_fail_times": 2}),
    ("run-sh-up-fails", {"up_rc": 3}),
    ("web-never-ready-logs-ok", {"curl_never": True}),
    ("web-never-ready-logs-fails-suppresses-exit-1", {"curl_never": True, "logs_rc": 42}),
    ("docker-ps-matches-nothing", {"ps_lines": ("zzz\tUp\t",)}),
    ("docker-missing-entirely", {"with_docker": False}),
]


@pytest.mark.parametrize(("name", "kwargs"), CASES, ids=[c[0] for c in CASES])
def test_port_and_twin_agree(name: str, kwargs: dict[str, Any]) -> None:
    """Same fixture, both subjects: same exit, same streams, same calls, same .env."""
    with tempfile.TemporaryDirectory() as td:
        base = pathlib.Path(td)
        root_a = _fixture(base / "a", **kwargs)
        old, old_calls, old_env = _run("old", root_a)
        root_b = _fixture(base / "b", **kwargs)
        new, new_calls, new_env = _run("new", root_b)

        assert new.returncode == old.returncode, (
            "%s: exit diverged: %r vs %r\ntwin err:\n%s\nport err:\n%s"
            % (
                name,
                old.returncode,
                new.returncode,
                old.stderr,
                new.stderr,
            )
        )
        assert _normalize(new.stdout, root_b) == _normalize(old.stdout, root_a), (
            "%s: stdout diverged:\n--- twin ---\n%s\n--- port ---\n%s"
            % (name, old.stdout, new.stdout)
        )
        assert new_calls == old_calls, "%s: the CALLS diverged:\n twin: %s\n port: %s" % (
            name,
            old_calls,
            new_calls,
        )
        assert new_env == old_env, "%s: the written .env diverged:\n%r\n%r" % (
            name,
            old_env,
            new_env,
        )


def test_the_fakes_are_actually_reached() -> None:
    """ANTI-VACUITY. Without this every comparison above could be two programs that never invoked anything agreeing trivially."""
    with tempfile.TemporaryDirectory() as td:
        root = _fixture(pathlib.Path(td) / "v")
        proc, calls, written = _run("new", root)
        assert proc.returncode == 0, proc.stderr
        assert calls, "no fake was invoked; this file proves nothing"
        verbs = [c.split("\t")[0] for c in calls]
        assert "run.sh" in verbs, "run.sh was never invoked: %r" % verbs
        assert "curl" in verbs, "the health endpoint was never probed: %r" % verbs
        assert "docker" in verbs, "docker ps was never run: %r" % verbs
        assert written is not None, "no .env was written at all"
        assert ("DOCKER_REGISTRY=" + IMAGE_REGISTRY) in written, (
            "the .env was not written from the CI environment's exported values: %r" % written
        )


def test_the_load_line_is_really_there() -> None:
    """CONTROL for `_normalize`: the one masked line must actually be printed by both sides on the timeout path, or the mask would be hiding its absence."""
    with tempfile.TemporaryDirectory() as td:
        base = pathlib.Path(td)
        old, _, _ = _run("old", _fixture(base / "a", curl_never=True))
        new, _, _ = _run("new", _fixture(base / "b", curl_never=True))
        assert "  load average (1m 5m 15m): <masked>, cores: <masked>" in old.stdout, (
            "the twin printed no load line:\n%s" % old.stdout
        )
        assert LOAD_LINE.search(new.stdout), "the port printed no load line:\n%s" % new.stdout


def test_the_null_sleep_anchors_still_exist() -> None:
    """The rewrite the fixture performs must still have exactly one target in the port, and the port must still carry the real budget the frozen twin ran (180 s at 2 s)."""
    port = PORT.read_text(encoding="utf-8")
    assert port.count(PY_SLEEP_ANCHOR) == 1, "the Python sleep anchor moved"
    assert port.count("TIMEOUT_SECONDS = %d\n" % REAL_TIMEOUT) == 1
    assert "INTERVAL_SECONDS = 2\n" in port


def test_the_probe_count_is_the_real_one() -> None:
    """ANTI-VACUITY for the null-sleep rewrite: the timeout path must really perform TIMEOUT/INTERVAL probes on both sides, not a shrunken few. A copy that had accidentally kept a shrunken budget would still "agree" while proving nothing about the loop the twin actually runs in CI."""
    expected = REAL_TIMEOUT // 2
    with tempfile.TemporaryDirectory() as td:
        base = pathlib.Path(td)
        _, old_calls, _ = _run("old", _fixture(base / "a", curl_never=True))
        _, new_calls, _ = _run("new", _fixture(base / "b", curl_never=True))
    for label, calls in (("twin", old_calls), ("port", new_calls)):
        probes = [c for c in calls if c.startswith("curl\t")]
        assert len(probes) == expected, "%s probed %d times, expected %d" % (
            label,
            len(probes),
            expected,
        )


def test_missing_elite_dir_is_a_named_divergence() -> None:
    """Both sides die rc=1 when `private/elite` is absent, and the port does NOT
    forge bash's `ci-start-elite.sh: line 45:` prefix. Pinned so the divergence stays deliberate rather than becoming a surprise."""
    with tempfile.TemporaryDirectory() as td:
        base = pathlib.Path(td)
        old, _, _ = _run("old", _fixture(base / "a", elite_dir=False))
        new, _, _ = _run("new", _fixture(base / "b", elite_dir=False))
        assert old.returncode == 1
        assert new.returncode == 1
        assert "No such file or directory" in old.stderr
        assert "No such file or directory" in new.stderr
        assert "line 45" in old.stderr, "bash stopped naming its own line: %r" % old.stderr
        assert "line 45" not in new.stderr, "the port must not forge a bash line number"


def _shape(returncode: int, root: pathlib.Path) -> tuple[int, list[str], list[str]]:
    body = (root / "private" / "elite" / ".env").read_text(encoding="utf-8")
    names = [ln.split("=", 1)[0] for ln in body.splitlines() if "=" in ln]
    values_nonempty = [ln.split("=", 1)[0] for ln in body.splitlines() if ln.endswith("=")]
    return (returncode, names, values_nonempty)


def _generated_old(root: pathlib.Path) -> tuple[int, list[str], list[str]]:
    """The twin's generating-arm shape, from the golden (values are random, so only names are recorded)."""

    def live():
        env = dict(os.environ)
        for key in DETERMINISTIC_SECRETS:
            env.pop(key, None)
        env["PYTHONDONTWRITEBYTECODE"] = "1"
        # The subject imports `rediacc_ci.infra.ci_env` (W7P5-c); the copy runs by path, so the package comes from this checkout.
        env["PYTHONPATH"] = str(ROOT / ".ci")
        env["PATH"] = "%s:%s" % (root / "fxbin", env.get("PATH", ""))
        env.pop("GITHUB_ACTIONS", None)
        env.pop("GITHUB_ENV", None)
        script = str(root / ".ci" / "scripts" / "infra" / TWIN.name)
        proc = subprocess.run(
            ["bash", script], capture_output=True, text=True, env=env, check=False, timeout=180
        )
        return (proc.returncode, "", "", *_shape(proc.returncode, root)[1:])

    rc, _o, _e, names, values = diff.twin_tuple(
        TWIN_REL, ["old", "generated-secrets"], live, work=(str(root),)
    )
    return (rc, names, values)


def test_generated_secrets_path_agrees_on_shape() -> None:
    """The OTHER arm of the CI environment: with nothing pre-set it generates a fresh key pair per run, so the values cannot be compared -- but the NAMES written into `.env`, and the exit code, still must agree."""
    if not all(shutil.which(t) for t in ("node", "jq", "openssl")):
        pytest.skip("the CI environment's generating arm needs node, jq and openssl")
    with tempfile.TemporaryDirectory() as td:
        base = pathlib.Path(td)
        results = []
        for side, sub in (("old", "a"), ("new", "b")):
            root = _fixture(base / sub)
            if side == "old":
                results.append(_generated_old(root))
                continue
            env = dict(os.environ)
            for key in DETERMINISTIC_SECRETS:
                env.pop(key, None)
            env["PYTHONDONTWRITEBYTECODE"] = "1"
            # The subject imports `rediacc_ci.infra.ci_env` (W7P5-c); the copy runs by path, so the package comes from this checkout.
            env["PYTHONPATH"] = str(ROOT / ".ci")
            env["PATH"] = "%s:%s" % (root / "fxbin", env.get("PATH", ""))
            env.pop("GITHUB_ACTIONS", None)
            env.pop("GITHUB_ENV", None)
            cmd = ["python3", str(root / ".ci" / "rediacc_ci" / "infra" / PORT.name)]
            proc = subprocess.run(
                cmd, capture_output=True, text=True, env=env, check=False, timeout=180
            )
            results.append(_shape(proc.returncode, root))
        assert results[0] == results[1], "the generating arm diverged: %r" % (results,)
        assert results[0][0] == 0, "both sides failed: %r" % (results,)


# --------------------------------------------------------------------------- The control: a planted defect must turn this differential red ---------------------------------------------------------------------------


def test_planted_defect_is_caught_by_this_differential() -> None:
    """Delete the `set -e` reproduction on the failure path from a COPY.

    `./run.sh logs web` failing suppresses the twin's own `exit 1` and the script exits with the LOGS command's status. A port that "tidied" that into a plain `return 1` would be right-looking and wrong, and would only diverge on a case nobody runs by hand. This mutates an in-memory copy; the real file on disk is never touched.
    """
    source = PORT.read_text(encoding="utf-8")
    anchor = "        return logs.returncode if logs.returncode != 0 else 1\n"
    assert source.count(anchor) == 1, "the plant's anchor moved"
    broken = source.replace(anchor, "        return 1\n")
    assert broken != source

    with tempfile.TemporaryDirectory() as td:
        base = pathlib.Path(td)
        kwargs: dict[str, Any] = {"curl_never": True, "logs_rc": 42}
        old, _, _ = _run("old", _fixture(base / "a", **kwargs))
        new, _, _ = _run("new", _fixture(base / "b", port_source=broken, **kwargs))
        assert old.returncode == 42, "the twin must exit with the logs command's status"
        assert new.returncode != old.returncode, (
            "PLANT DID NOT FIRE: the differential cannot see a suppressed exit status"
        )

    # And the real, unmutated file still agrees on the same case.
    with tempfile.TemporaryDirectory() as td:
        base = pathlib.Path(td)
        old, _, _ = _run("old", _fixture(base / "a", curl_never=True, logs_rc=42))
        new, _, _ = _run("new", _fixture(base / "b", curl_never=True, logs_rc=42))
        assert new.returncode == old.returncode == 42


# --------------------------------------------------------------------------- The shim contract (W11-C). ---------------------------------------------------------------------------

SHIM_MODULE = "rediacc_ci.infra.ci_start_elite"


@pytest.fixture
def shim_only():
    """A freeze runs against the original bash, which is not a shim yet."""
    if diff.regolden_mode(TWIN_REL) == "bash":
        pytest.skip("freezing from the original bash")


@pytest.mark.usefixtures("shim_only")
def test_the_shim_is_one_effective_line_naming_the_port() -> None:
    lines = [
        line.strip()
        for line in TWIN.read_text(encoding="utf-8").splitlines()
        if line.strip() and not line.strip().startswith("#") and line.strip() != "set -euo pipefail"
    ]
    assert len(lines) == 1, lines
    assert lines[0].endswith('exec python3 -P -m %s "$@"' % SHIM_MODULE), lines[0]
    assert os.access(TWIN, os.X_OK), "the breakpoint scripts test -x on this path"


def test_the_shim_parses_under_bash_and_names_an_importable_module() -> None:
    proc = subprocess.run(["bash", "-n", str(TWIN)], capture_output=True, check=False)
    assert proc.returncode == 0, proc.stderr
    assert importlib.import_module(SHIM_MODULE).__file__ == str(PORT)

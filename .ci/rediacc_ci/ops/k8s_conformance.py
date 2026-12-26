"""One reproducible CNCF Kubernetes conformance run against a Rediacc cluster (agent/plans/PLAN-cncf-conformance.md D1).

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.k8s_conformance <cluster> [--timeout MINUTES] [--interval SECONDS] [--out-root DIR]

The run is local only: the cluster is a lab built with `rdc cluster create`, never a CI runner. The sequence is `rdc cluster kubeconfig`, a check for at least two Ready nodes, `sonobuoy run --mode=certified-conformance`, a poll of `sonobuoy status --json` bounded by the timeout, `sonobuoy retrieve`, a copy of `e2e.log` and `junit_01.xml` into `docs/conformance/v<minor>/rediacc/`, a junit count, and `sonobuoy delete --wait` on every exit path once the run started. The Kubernetes minor comes from the API server's version, never from the command line. Exit 0 only when the run completed with zero failed tests.
"""

import argparse
import dataclasses
import json
import os
import pathlib
import re
import subprocess
import sys
import tarfile
import tempfile
import time
from collections.abc import Callable, Sequence

from rediacc_ci import paths
from rediacc_ci.core import xml_trusted

# The pinned sonobuoy release and the sha256 of its linux archives. `npm run pins -- bump toolchain:sonobuoy` rewrites these three lines.
SONOBUOY_VERSION = "0.57.6"
SONOBUOY_SHA256_LINUX_AMD64 = "eb770597eb2ea24e3c17f2dce846f7bd3c94e109c5cc180a77b3bfbcbd9d4e3e"
SONOBUOY_SHA256_LINUX_ARM64 = "d873c48c05d54ede7a70618acf98a62e6ded4e65400e41bc912f8dbd20d8c5dc"

DEFAULT_TIMEOUT_MINUTES = 180.0
DEFAULT_INTERVAL_SECONDS = 60.0
MIN_READY_NODES = 2
RESULTS_DIR = pathlib.PurePosixPath("plugins/e2e/results/global")

EXIT_OK = 0
EXIT_FAILED = 1
EXIT_REFUSED = 2
EXIT_TIMEOUT = 3
# The longest any one sonobuoy or kubectl call may run (`sonobuoy delete --wait` is the slowest); the `wait_complete` deadline bounds the run, this bounds each call inside it.
CALL_TIMEOUT_S = 1800.0


class ConformanceError(Exception):
    """A step the run cannot continue past; `code` is the exit status."""

    def __init__(self, message: str, code: int = EXIT_FAILED) -> None:
        super().__init__(message)
        self.code = code


@dataclasses.dataclass(frozen=True)
class Counts:
    passed: int
    failed: int
    skipped: int

    @property
    def total(self) -> int:
        return self.passed + self.failed + self.skipped


def _run(argv: Sequence[str], env: dict[str, str] | None = None) -> str:
    """Run ARGV and return stdout; a non-zero exit raises with stderr and a call past CALL_TIMEOUT_S raises a timeout, so a step never fails silently or hangs."""
    try:
        proc = subprocess.run(
            list(argv),
            capture_output=True,
            text=True,
            env=env,
            check=False,
            timeout=CALL_TIMEOUT_S,
        )
    except FileNotFoundError as exc:
        raise ConformanceError("%s is not on PATH" % argv[0], EXIT_REFUSED) from exc
    except subprocess.TimeoutExpired as exc:
        raise ConformanceError(
            "`%s` timed out after %g s" % (" ".join(argv), CALL_TIMEOUT_S), EXIT_TIMEOUT
        ) from exc
    if proc.returncode != 0:
        raise ConformanceError(
            "`%s` exited %d: %s" % (" ".join(argv), proc.returncode, proc.stderr.strip())
        )
    return proc.stdout


def kubeconfig_path(cluster: str) -> str:
    """The path `rdc cluster kubeconfig` prints on its `export KUBECONFIG=` line."""
    out = _run(["rdc", "cluster", "kubeconfig", cluster])
    for line in out.splitlines():
        if line.startswith("export KUBECONFIG="):
            return line.split("=", 1)[1].strip().strip("'\"")
    raise ConformanceError(
        "rdc cluster kubeconfig %s printed no `export KUBECONFIG=` line" % cluster
    )


def ready_nodes(env: dict[str, str]) -> int:
    nodes = json.loads(_run(["kubectl", "get", "nodes", "-o", "json"], env))
    count = 0
    for item in nodes.get("items", []):
        for cond in item.get("status", {}).get("conditions", []):
            if cond.get("type") == "Ready" and cond.get("status") == "True":
                count += 1
    return count


def kubernetes_minor(env: dict[str, str]) -> str:
    """`1.37` from the API server's `/version`."""
    version = json.loads(_run(["kubectl", "get", "--raw", "/version"], env))
    match = re.match(r"v?(\d+)\.(\d+)", str(version.get("gitVersion", "")))
    if not match:
        raise ConformanceError("the API server's /version carries no gitVersion: %r" % version)
    return "%s.%s" % match.groups()


def check_sonobuoy_version(env: dict[str, str]) -> None:
    out = _run(["sonobuoy", "version", "--short"], env)
    if SONOBUOY_VERSION not in out:
        raise ConformanceError(
            "sonobuoy %s is pinned and `sonobuoy version --short` printed %r"
            % (SONOBUOY_VERSION, out.strip()),
            EXIT_REFUSED,
        )


def wait_complete(
    env: dict[str, str],
    timeout_minutes: float,
    interval: float,
    sleep: Callable[[float], None],
    clock: Callable[[], float],
) -> str:
    """Poll `sonobuoy status --json` until it leaves running; returns the final status."""
    deadline = clock() + timeout_minutes * 60
    while True:
        status = json.loads(_run(["sonobuoy", "status", "--json"], env)).get("status", "")
        if status in ("complete", "failed"):
            return status
        if clock() >= deadline:
            raise ConformanceError(
                "sonobuoy still %r after %g minutes" % (status, timeout_minutes), EXIT_TIMEOUT
            )
        sleep(interval)


def parse_junit(path: pathlib.Path) -> Counts:
    """Count testcases by outcome; an error element counts as a failure."""
    passed = failed = skipped = 0
    for case in xml_trusted.parse(path).iter("testcase"):
        if case.find("failure") is not None or case.find("error") is not None:
            failed += 1
        elif case.find("skipped") is not None:
            skipped += 1
        else:
            passed += 1
    return Counts(passed, failed, skipped)


def collect(tarball: pathlib.Path, dest: pathlib.Path) -> pathlib.Path:
    """Copy `e2e.log` and `junit_01.xml` out of the results tarball into DEST; returns the junit path."""
    dest.mkdir(parents=True, exist_ok=True)
    with tarfile.open(tarball) as tar:
        for name in ("e2e.log", "junit_01.xml"):
            member_name = str(RESULTS_DIR / name)
            try:
                member = tar.getmember(member_name)
            except KeyError as exc:
                raise ConformanceError("%s is not in %s" % (member_name, tarball.name)) from exc
            src = tar.extractfile(member)
            if src is None:
                raise ConformanceError(
                    "%s is not a regular file in %s" % (member_name, tarball.name)
                )
            (dest / name).write_bytes(src.read())
    return dest / "junit_01.xml"


def run(
    cluster: str,
    out_root: pathlib.Path,
    timeout_minutes: float = DEFAULT_TIMEOUT_MINUTES,
    interval: float = DEFAULT_INTERVAL_SECONDS,
    sleep: Callable[[float], None] = time.sleep,
    clock: Callable[[], float] = time.monotonic,
) -> int:
    env = dict(os.environ)
    env["KUBECONFIG"] = kubeconfig_path(cluster)
    ready = ready_nodes(env)
    if ready < MIN_READY_NODES:
        raise ConformanceError(
            "%s has %d Ready node(s); conformance schedules across at least %d"
            % (cluster, ready, MIN_READY_NODES),
            EXIT_REFUSED,
        )
    minor = kubernetes_minor(env)
    check_sonobuoy_version(env)
    dest = out_root / ("v" + minor) / "rediacc"
    try:
        _run(["sonobuoy", "run", "--mode=certified-conformance"], env)
        status = wait_complete(env, timeout_minutes, interval, sleep, clock)
        if status != "complete":
            raise ConformanceError("sonobuoy finished with status %r" % status)
        with tempfile.TemporaryDirectory() as tmp:
            retrieved = _run(["sonobuoy", "retrieve", tmp], env).strip().splitlines()
            if not retrieved:
                raise ConformanceError("sonobuoy retrieve printed no tarball path")
            junit = collect(pathlib.Path(retrieved[-1].strip()), dest)
        counts = parse_junit(junit)
        if counts.total == 0:
            raise ConformanceError("the junit at %s holds no testcases: nothing ran" % junit)
    except BaseException:
        # The original failure wins; a cleanup failure on top of it is only reported.
        try:
            _run(["sonobuoy", "delete", "--wait"], env)
        except ConformanceError as cleanup:
            print("k8s_conformance: cleanup also failed: %s" % cleanup, file=sys.stderr)
        raise
    _run(["sonobuoy", "delete", "--wait"], env)
    print(
        "conformance v%s on %s: %d passed, %d failed, %d skipped (%s)"
        % (minor, cluster, counts.passed, counts.failed, counts.skipped, dest)
    )
    return EXIT_OK if counts.failed == 0 else EXIT_FAILED


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="k8s_conformance", description=__doc__.splitlines()[0])
    parser.add_argument("cluster")
    parser.add_argument(
        "--timeout",
        type=float,
        default=DEFAULT_TIMEOUT_MINUTES,
        help="minutes (default %(default)g)",
    )
    parser.add_argument(
        "--interval",
        type=float,
        default=DEFAULT_INTERVAL_SECONDS,
        help="seconds between status polls",
    )
    parser.add_argument(
        "--out-root",
        type=pathlib.Path,
        default=None,
        help="default docs/conformance under the repo root",
    )
    args = parser.parse_args(argv)
    out_root = args.out_root or paths.from_root("docs", "conformance")
    try:
        return run(args.cluster, out_root, args.timeout, args.interval)
    except ConformanceError as exc:
        print("k8s_conformance: %s" % exc, file=sys.stderr)
        return exc.code


if __name__ == "__main__":
    sys.exit(main())

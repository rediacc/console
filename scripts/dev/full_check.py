#!/usr/bin/env python3
"""One full check, started only from a state that can be pushed (`npm run ci:quick` with everything cheap asked first).

    python3 scripts/dev/full_check.py pre [--base <ref>]            the questions below, a few minutes, exit 1 on any stop
    python3 scripts/dev/full_check.py run --log <file> [--base <ref>]   the same, then the full check, then the verdict
    python3 scripts/dev/full_check.py verdict <log>                 exit 1 when the log holds a red carried-reds.json does not carry

WHY. A full check takes most of an hour, and each small red found at its end costs a second one. What it cannot say early is asked here first, and every stop is printed together:

- state: uncommitted code, a missing review, a large commit without its proof, a red GitHub job nobody looked at;
- outside: Cloudflare and the health board, whose findings appear without a commit;
- tests: `verify-changed.ts` on the changes since the base while they are few, and each changed Python test file in a process of its own, which finds the test that needs another one before it.

The full check itself then runs with `--stop-on-cheap-red`, so its own short checks end it before the long ones start. No check is skipped, and a pass here is no receipt: only the full check writes one.

The base is the commit of the last full check that passed, so a change stays in the early questions until it has, else `origin/<branch>`.
"""

from __future__ import annotations

import argparse
import concurrent.futures
import importlib
import importlib.util
import json
import os
import pathlib
import re
import subprocess
import sys
import time
from typing import Any

ROOT = pathlib.Path(__file__).resolve().parents[2]
CARRIED = ROOT / ".ci" / "config" / "carried-reds.json"
LAST = ROOT / ".ci" / "cache" / "full-check-base"
PYTEST = ROOT / ".ci" / "cache" / "toolchain" / "uv-tools" / "bin" / "pytest"
HEAVY = [
    sys.executable,
    str(ROOT / ".ci" / "rediacc_ci" / "dev" / "lease_weight.py"),
    "--heavy",
    str(ROOT),
]
ANSI = re.compile(r"\x1b\[[0-9;]*m")
CODE = (
    ".ci",
    ".claude/hooks",
    ".claude/rediacc_hooks",
    ".github",
    "docs",
    "packages",
    "private",
    "scripts",
    "workers",
    "agent/ledgers/ci-reds.jsonl",
)
RECORDS = (
    ".ci/config/resprofile-baseline.json",
    ".ci/config/tree-shape-baseline.json",
    "private/concierge",
)
NO_TESTS = 5
# A larger batch repeats most of the full check here (measured: minutes for one finding), and the full check runs its own short checks first.
SMALL_BATCH = 40
SAID = ROOT / ".ci" / "cache" / "full-check-said.log"
CRASH = "Traceback (most recent call last)"

Answer = tuple[int, str]


def carried(text: str) -> dict[str, set[str]]:
    """{gate: the finding keys it may be red for}."""
    out: dict[str, set[str]] = {}
    for entry in json.loads(text)["carried"]:
        out.setdefault(entry["gate"], set()).update(entry["findings"])
    return out


def not_carried(log: str, held: dict[str, set[str]]) -> list[str]:
    """Every red of a full check's log that no entry carries: a gate without an entry, a finding its entry does not name, or a failed gate that names no finding at all."""
    red: dict[str, set[str]] = {}
    gate = None
    crashed = set()
    for raw in log.splitlines():
        line = ANSI.sub("", raw)
        result = re.match(r"(FAIL|  ok)\s+(\S+)", line)
        if result:
            gate = result[2] if result[1] == "FAIL" else None
            if gate:
                red.setdefault(gate, set())
        finding = re.match(r"::finding::(\S+)", line)
        if gate and finding:
            red[gate].add(finding[1])
        elif gate and line.startswith(CRASH):
            crashed.add(gate)
    out: list[str] = []
    for name, keys in red.items():
        if name not in held:
            out.append(f"{name}: the check itself")
        elif not keys or name in crashed:
            out.append(f"{name}: failed for a reason it does not name")
        out += [f"{name}: {key}" for key in sorted(keys - held.get(name, keys))]
    return out


def outside(output: str, rc: int, held: set[str]) -> list[str]:
    """What stops a run in the output of an outside check: a finding nobody carries, or a red that is no verdict (no key, a crash, a signal)."""
    keys = set(re.findall(r"::finding::(\S+)", output))
    broken = rc not in (0, 1) or (rc == 1 and (CRASH in output or not keys))
    return sorted(keys - held) + (["failed for a reason it does not name"] if broken else [])


def dirty(porcelain: str) -> list[str]:
    """The uncommitted paths of `git status --porcelain`, without the records no commit takes."""
    paths = [
        line[3:].split(" -> ")[-1].strip('"') for line in porcelain.splitlines() if line.strip()
    ]
    return [p for p in paths if not p.rstrip("/").startswith(RECORDS)]


def ended(rc: int, log: str) -> bool:
    """Whether a full check ran every check and said which failed. A run stopped at a cheap red, killed or out of memory leaves a log without a red, and an exit code of 1 beside no failed check is a failure nobody named; neither is a pass."""
    text = ANSI.sub("", log)
    whole = re.search(r"^ci:quick: carried \d+, ran \d+, wall ", text, re.MULTILINE) is not None
    return whole and (
        rc == 0 or (rc == 1 and re.search(r"^FAIL\s", text, re.MULTILINE) is not None)
    )


def _repo_module(folder: str, name: str) -> Any:
    """A module of this repository, `folder` put on the path by the one function that does so (`rediacc_ci.paths.on_sys_path`)."""
    spec = importlib.util.spec_from_file_location(
        "_full_check_paths", ROOT / ".ci" / "rediacc_ci" / "paths.py"
    )
    if spec is None or spec.loader is None:
        raise ImportError("rediacc_ci/paths.py cannot be loaded")
    paths = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(paths)
    paths.on_sys_path(ROOT / folder)
    return importlib.import_module(name)


def unproven() -> list[str]:
    """The large commits the push guard would refuse, asked of the guard itself."""
    guard = _repo_module(".claude", "rediacc_hooks.guards.block_unproven_bulk_transform")
    cwd = str(ROOT)
    target = guard._push_target(None, cwd)
    if not target:
        return []
    shas = guard._range_commits(*target, cwd) or []
    old = guard._grandfathered_shas(cwd)
    messages = [guard._commit_message(sha, cwd) for sha in shas]
    return [
        f"large commit without a structural proof: {sha[:10]} {messages[i].splitlines()[0][:80]}"
        for i, sha in enumerate(shas)
        if sha not in old
        and guard._bulk_unproven(guard._commit_files(sha, cwd), messages[i], cwd)
        and not guard._proven_by_a_later_commit(sha, messages[:i])
    ]


def call(*args: str, heavy: bool = False, timeout: int = 900) -> Answer:
    env = {**os.environ, "PYTHONPATH": ".ci"}
    try:
        done = subprocess.run(
            [*(HEAVY if heavy else []), *args],
            cwd=ROOT,
            env=env,
            capture_output=True,
            text=True,
            check=False,
            timeout=timeout,
        )
    except subprocess.TimeoutExpired:
        return 124, f"no answer within {timeout} s"
    return done.returncode, ANSI.sub("", done.stdout + done.stderr)


def tail(text: str, lines: int = 4) -> str:
    told = [x.rstrip()[:220] for x in text.splitlines() if x.strip()]
    marked = [
        x for x in told if re.search(r"✗|^FAILED|^ERROR|error TS|UNREVIEWED|UNRECORDED|NO MARK", x)
    ]
    return "\n    ".join((marked or told)[:lines])


def ask_state() -> list[str]:
    rc, text = call("git", "status", "--porcelain", "--", *CODE)
    stops = [f"git status rc={rc}"] if rc else [f"uncommitted: {p}" for p in dirty(text)]
    for name, args in (
        ("reviews", (sys.executable, ".claude/hooks/stop/wl_review.py", "--check")),
        ("red GitHub jobs", (sys.executable, "scripts/dev/red_jobs.py", "check")),
    ):
        rc, text = call(*args)
        if rc:
            stops.append(f"{name}: {tail(text)}")
    return stops + unproven()


def ask_outside() -> list[str]:
    held = carried(CARRIED.read_text(encoding="utf-8"))
    stops = []
    for gate, args in (
        (
            "check:ci-cf-inventory",
            ("rediacc_ci.housekeeping.cf_leftovers", "--check", "--read-only"),
        ),
        ("check:ci-ops-health", ("rediacc_ci.quality.ops_health",)),
    ):
        rc, text = call(sys.executable, "-m", *args)
        stops += [f"{gate}: {x}" for x in outside(text, rc, held.get(gate, set()))]
    return stops


def ask_changed(base: str) -> list[str]:
    """The tests of a small batch. The whole answer is kept in a file, since a stop shows a few lines of it."""
    rc, text = call("git", "diff", "--name-only", base, "HEAD")
    if rc:
        return [f"git diff against {base}: {tail(text)}"]
    files = len(text.splitlines())
    if files > SMALL_BATCH:
        print(f"tests of the changed files: left to the full check, {files} files changed")
        return []
    rc, text = call(
        "npx",
        "tsx",
        "scripts/ci-runner/verify-changed.ts",
        "--changed",
        "--base",
        base,
        heavy=True,
        timeout=1500,
    )
    SAID.parent.mkdir(parents=True, exist_ok=True)
    SAID.write_text(text, encoding="utf-8")
    return (
        [f"tests of the changed files, all of it in {SAID.relative_to(ROOT)}: {tail(text, 8)}"]
        if rc
        else []
    )


def ask_alone(base: str) -> list[str]:
    rc, text = call(
        "git",
        "diff",
        "--name-only",
        "--diff-filter=AM",
        base,
        "HEAD",
        "--",
        ".ci/rediacc_ci/tests/*.py",
        ".claude/rediacc_hooks/tests/*.py",
    )
    if rc:
        return [f"git diff against {base}: {tail(text)}"]
    files = [f for f in text.splitlines() if pathlib.PurePath(f).name.startswith("test_")]

    def one(file: str) -> str | None:
        code, said = call(str(PYTEST), file, "-q", "-n", "0", "-x", heavy=True)
        return None if code in (0, NO_TESTS) else f"red alone: {file}: {tail(said, 2)}"

    with concurrent.futures.ThreadPoolExecutor(
        max_workers=max(1, _repo_module(".ci", "rediacc_ci.core_lease").granted_cores() // 4)
    ) as pool:
        return [x for x in pool.map(one, files) if x]


def pre(base: str) -> int:
    """The state first, since it answers in seconds and needs no core; then the rest side by side, each stop printed."""
    began = time.monotonic()
    stops = ask_state()
    if not stops:
        with concurrent.futures.ThreadPoolExecutor() as pool:
            jobs = [
                pool.submit(ask_outside),
                pool.submit(ask_changed, base),
                pool.submit(ask_alone, base),
            ]
            stops = [stop for job in jobs for stop in job.result()]
    for stop in stops:
        print(f"STOP {stop}")
    print(
        f"before the full check: {len(stops)} stop(s) in {time.monotonic() - began:.0f} s, changes since {base}"
    )
    return 1 if stops else 0


def last_base() -> str:
    """The commit of the last full check that passed while it is an ancestor of HEAD, else the pushed branch."""
    if LAST.exists():
        sha = LAST.read_text(encoding="utf-8").strip()
        if sha and call("git", "merge-base", "--is-ancestor", sha, "HEAD")[0] == 0:
            return sha
    return f"origin/{call('git', 'branch', '--show-current')[1].strip()}"


def verdict(log: pathlib.Path) -> int:
    reds = not_carried(
        log.read_text(encoding="utf-8", errors="replace"),
        carried(CARRIED.read_text(encoding="utf-8")),
    )
    print("not carried: " + ("; ".join(reds) or "none"))
    return 1 if reds else 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="full_check.py", description="One full check, with everything cheap asked first."
    )
    verbs = parser.add_subparsers(dest="verb", required=True)
    for name in ("pre", "run"):
        verb = verbs.add_parser(name)
        verb.add_argument("--base")
        if name == "run":
            verb.add_argument("--log", type=pathlib.Path, required=True)
    verbs.add_parser("verdict").add_argument("log", type=pathlib.Path)
    args = parser.parse_args(argv)
    if args.verb == "verdict":
        return verdict(args.log)
    if pre(args.base or last_base()):
        return 1
    if args.verb == "pre":
        return 0
    head = call("git", "rev-parse", "HEAD")[1].strip()
    print(f"full check of {head[:12]}, log {args.log}", flush=True)
    with args.log.open("w", encoding="utf-8") as out:
        rc = subprocess.run(
            ["npm", "run", "ci:quick", "--", "--stop-on-cheap-red"],
            cwd=ROOT,
            stdout=out,
            stderr=subprocess.STDOUT,
            check=False,
        ).returncode
    print(f"ci:quick rc={rc}")
    reds = verdict(args.log)
    if not ended(rc, args.log.read_text(encoding="utf-8", errors="replace")):
        print("STOP the full check did not reach its end, so its log proves nothing")
        return 1
    if not reds:
        LAST.parent.mkdir(parents=True, exist_ok=True)
        LAST.write_text(head + "\n", encoding="utf-8")
    return reds


if __name__ == "__main__":
    sys.exit(main())

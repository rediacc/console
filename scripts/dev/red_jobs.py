#!/usr/bin/env python3
"""The register of red GitHub jobs: which failed, why, and what became of each (`agent/ledgers/ci-reds.jsonl`).

    python3 scripts/dev/red_jobs.py collect <run id>          record the red jobs of a run, and prove earlier fixes by its green ones
    python3 scripts/dev/red_jobs.py mark <job id> <mark> --cause '<why>' [--fix <sha>] [--proof '<what shows it>'] [--not-here '<why>']
    python3 scripts/dev/red_jobs.py check                     exit 1 while a red job has no mark
    python3 scripts/dev/red_jobs.py list [--all]              every red job that is not proven fixed

WHY. A push starts a run on GitHub, and its errors were read only when somebody asked. The same cause then came back in the next run, or a fixed one was looked for again. A program records each red job; finding the cause stays the reader's work.

THE MARKS. `fixed` names a commit and needs `--fix`; it becomes proven when the same job passes in a later run that holds the commit, which `collect` sees by itself. A fix inside a submodule is named by the commit here that brings it. `outside` is a cause no commit of this repository can remove. `open` is a known cause that is not fixed yet. `--not-here` says why the job cannot be run on this machine (another processor, another system, a cloud account).

A job that is red again after its fix is recorded as a new red, without a mark, with the earlier job in `again`.

The ledger is append-only: a `red` row per job, then `mark` rows, the last one counts. It holds the failing step and the finding keys, never the log.
"""

from __future__ import annotations

import argparse
import datetime
import json
import pathlib
import re
import subprocess
import sys
from typing import Any

ROOT = pathlib.Path(__file__).resolve().parents[2]
LEDGER = ROOT / "agent" / "ledgers" / "ci-reds.jsonl"
TRACE = ROOT / ".ci" / "scripts" / "ci" / "ci-trace.py"
MARKS = ("fixed", "outside", "open")
RED = frozenset({"failure", "timed_out"})
Row = dict[str, Any]


def read(path: pathlib.Path) -> list[Row]:
    """Every row; a line that is no JSON object stops the reader, since a lost mark would read as an unmarked job."""
    if not path.exists():
        return []
    rows = [
        json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()
    ]
    if not all(isinstance(row, dict) for row in rows):
        raise ValueError(f"{path}: a line is no JSON object")
    return rows


def state(rows: list[Row]) -> dict[str, Row]:
    """{job id: its red row with the fields of its last mark}."""
    jobs: dict[str, Row] = {}
    for row in rows:
        job = str(row["job"])
        if row["kind"] == "red":
            jobs.setdefault(job, {**row, "mark": None})
        elif job in jobs:
            jobs[job].update({k: v for k, v in row.items() if k not in ("kind", "at", "job")})
    return jobs


def collected(
    jobs: list[Row],
    details: dict[str, Row],
    known: dict[str, Row],
    run: str,
    sha: str,
    holds: Any,
    at: str,
) -> list[Row]:
    """The rows one run adds: its new red jobs, and a proof for each earlier fix whose job passes here. `holds(fix)` says whether the run's commit holds that fix."""
    out: list[Row] = []
    for job in jobs:
        key, name = str(job["job_id"]), job["name"]
        if job["conclusion"] in RED and key not in known:
            detail = details.get(key, {})
            fixed = [
                j
                for j, row in known.items()
                if row["name"] == name and row["mark"] == "fixed" and holds(row["fix"])
            ]
            out.append(
                {
                    "kind": "red",
                    "at": at,
                    "job": key,
                    "name": name,
                    "run": run,
                    "sha": sha,
                    "step": detail.get("step"),
                    "findings": detail.get("findings", []),
                    "again": fixed[-1] if fixed else None,
                }
            )
        if job["conclusion"] == "success":
            out += [
                {"kind": "mark", "at": at, "job": j, "proven": f"passed in run {run}"}
                for j, row in known.items()
                if row["name"] == name
                and row["mark"] == "fixed"
                and not row.get("proven")
                and row["run"] != run
                and holds(row["fix"])
            ]
    return out


def mark_row(
    job: str,
    mark: str,
    cause: str,
    fix: str | None,
    proof: str | None,
    not_here: str | None,
    at: str,
) -> Row:
    """One mark, refused when it claims more than it names."""
    if mark not in MARKS:
        raise ValueError(f"no mark {mark!r}; one of {', '.join(MARKS)}")
    if len(cause.strip()) < 12:
        raise ValueError("--cause says in one sentence why the job was red")
    if (mark == "fixed") != bool(fix):
        raise ValueError("--fix names the commit of a `fixed` mark, and of no other")
    return {
        "kind": "mark",
        "at": at,
        "job": job,
        "mark": mark,
        "cause": cause.strip(),
        "fix": fix,
        "proof": proof,
        "not_here": not_here,
        "proven": None,
    }


def trace(*args: str) -> Any:
    """The JSON answer of ci-trace.py, whose exit code is the verdict of the run and no failure of the reader."""
    done = subprocess.run(
        [str(TRACE), *args, "--json"],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=False,
        timeout=300,
    )
    try:
        return json.loads(done.stdout)
    except json.JSONDecodeError:
        raise SystemExit(
            f"red_jobs: ci-trace.py {' '.join(args)} gave no answer: {done.stderr.strip()[-400:]}"
        ) from None


def git(*args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True, check=False)


def detail_of(job: str) -> Row:
    answer = trace("--job", job, "--errors")
    text = "\n".join(answer.get("excerpt") or [])
    return {
        "step": answer.get("step"),
        "findings": sorted(set(re.findall(r"::finding::(\S+)", text))),
    }


def append(rows: list[Row]) -> None:
    LEDGER.parent.mkdir(parents=True, exist_ok=True)
    with LEDGER.open("a", encoding="utf-8") as out:
        out.writelines(json.dumps(row, sort_keys=True) + "\n" for row in rows)


def line(job: str, row: Row) -> str:
    where = f" [not testable here: {row['not_here']}]" if row.get("not_here") else ""
    again = f" RED AGAIN after {row['again']}" if row.get("again") else ""
    mark = row["mark"] or "NO MARK"
    return f"  {job}  {mark:<8} {row['name']} -> {row.get('step') or 'step unknown'}{again}{where}: {row.get('cause') or 'cause not looked up yet'}"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="red_jobs.py", description="The register of red GitHub jobs."
    )
    verbs = parser.add_subparsers(dest="verb", required=True)
    collect = verbs.add_parser("collect")
    collect.add_argument("run")
    mark = verbs.add_parser("mark")
    mark.add_argument("job")
    mark.add_argument("mark", choices=MARKS)
    mark.add_argument("--cause", required=True)
    mark.add_argument("--fix")
    mark.add_argument("--proof")
    mark.add_argument("--not-here")
    verbs.add_parser("check")
    show = verbs.add_parser("list")
    show.add_argument("--all", action="store_true")
    args = parser.parse_args(argv)
    at = datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%MZ")
    known = state(read(LEDGER))

    if args.verb == "collect":
        jobs = trace("--run", args.run, "--jobs")
        sha = run_sha(args.run)
        details = {
            str(j["job_id"]): detail_of(str(j["job_id"]))
            for j in jobs
            if j["conclusion"] in RED and str(j["job_id"]) not in known
        }
        rows = collected(
            jobs,
            details,
            known,
            args.run,
            sha,
            lambda fix: git("merge-base", "--is-ancestor", fix, sha).returncode == 0,
            at,
        )
        append(rows)
        cancelled = sum(j["conclusion"] == "cancelled" for j in jobs)
        print(
            f"run {args.run}: {sum(r['kind'] == 'red' for r in rows)} new red job(s), {sum(r['kind'] == 'mark' for r in rows)} earlier fix(es) proven, {cancelled} cancelled job(s) that say nothing"
        )
        known = state(read(LEDGER))
    elif args.verb == "mark":
        if args.job not in known:
            print(f"red_jobs: no red job {args.job} in the register", file=sys.stderr)
            return 2
        if args.fix and git("cat-file", "-e", f"{args.fix}^{{commit}}").returncode:
            print(f"red_jobs: {args.fix} is no commit here", file=sys.stderr)
            return 2
        append([mark_row(args.job, args.mark, args.cause, args.fix, args.proof, args.not_here, at)])
        return 0

    if args.verb == "list":
        for job, row in known.items():
            if args.all or not row.get("proven"):
                print(line(job, row))
        return 0
    unmarked = {job: row for job, row in known.items() if not row["mark"]}
    for job, row in unmarked.items():
        print(line(job, row))
    print(
        f"red GitHub jobs: {len(known)} recorded, {len(unmarked)} without a mark, {sum(r['mark'] == 'open' for r in known.values())} open"
    )
    return 1 if unmarked else 0


def run_sha(run: str) -> str:
    """The commit a run tested."""
    answer = trace("--run", run)
    sha = answer.get("head_sha") if isinstance(answer, dict) else None
    if not sha:
        raise SystemExit(f"red_jobs: ci-trace.py names no commit for run {run}")
    return str(sha)


if __name__ == "__main__":
    sys.exit(main())

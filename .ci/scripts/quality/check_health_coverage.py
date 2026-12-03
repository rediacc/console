#!/usr/bin/env python3
"""check:ci-health-coverage -- every region and bench host in regions.json is probed on a route behind the account Worker's per-request middleware, by ops-health and by the post-release verify scripts.

WHY THIS EXISTS. On 2026-11-28 an edge release answered 500 on every /account/api/v1 route in eu, us and asia while `/health` and `.well-known/server-info`, both registered BEFORE the per-request service middleware, answered 200. ops-health probed only `/health`, and the verify scripts probed only server-info, so nothing went red (agent/plans/PLAN-account-api-health.md, Incident). D-smoke (`.ci/rediacc_ci/deploy/account_api_smoke.py`) now probes the routes behind the middleware; this gate keeps every region on that path.

THE SUBJECTS.

  * regions.json: every row (its production `domain`, its `bench.host`).
  * workers/ops-health/src/targets.ts `regionEndpoints`: must build, for every row, a probe `account-api-<id>` on `row.domain` and `bench-account-api-<id>` on `row.bench.host`, each on a path behind the middleware.
  * .ci/rediacc_ci/deploy/verify_edge_endpoints.py and verify_stable_endpoints.py: each region loop must call D-smoke (`api_smoke_failures`).
  * account_api_smoke.py: its PROBES must keep a route behind the middleware.

THE RULES.

  H1 a row, or its bench host, lacks a probe target on a route behind the middleware (the probe is absent, is filtered to a subset of the rows, or is on `/health` or server-info).
  H2 a verify script lacks the D-smoke call in its region loop.
  H3 an exemption without a `BLOCKER:` reason, naming an unknown subject, or listed twice.
  H4 SHRINK-ONLY. An exemption whose gap is closed is STALE and reds until removed (`--drain` removes exactly those and writes nothing else). Never add one to get past H1 or H2: add the probe.

An exemption names `{"subject": ..., "reason": "BLOCKER: ..."}` with subject one of `ops-health:<region id>`, `ops-health-bench:<region id>`, `verify-edge`, `verify-stable`; every exemption is PRINTED on every run, `--drain` included, with its state: EXEMPT (covering a live gap), STALE (its gap is closed, H4) or INVALID (H3).

ANTI-VACUITY. Zero regions, an unreadable subject, a subject whose anchor (`regionEndpoints`, `_region_health`) cannot be found, or failing controls is CANNOT RUN (exit 2), never a green. The success line prints the counts.

`--root <dir>` points the gate at a tree copy. Exit 0 clean, 1 on a finding, 2 when no verdict is possible.
"""

from __future__ import annotations

import ast
import json
import pathlib
import re
import sys

import _cipath
import _gate_args
from rediacc_ci.controls import plant


class CannotRunError(Exception):
    """No verdict is possible: the instrument is not seeing the tree."""


REGIONS_REL = ("regions.json",)
TARGETS_REL = ("workers", "ops-health", "src", "targets.ts")
SMOKE_REL = (".ci", "rediacc_ci", "deploy", "account_api_smoke.py")
VERIFY_RELS = {
    "verify-edge": (".ci", "rediacc_ci", "deploy", "verify_edge_endpoints.py"),
    "verify-stable": (".ci", "rediacc_ci", "deploy", "verify_stable_endpoints.py"),
}
ALLOWLIST_REL = (".ci", "config", "health-coverage-allowlist.json")
BLOCKER = "BLOCKER:"
API_ROOT = "/account/api/v1"
# Registered before the per-request service middleware: a 200 here says nothing about the routes behind it.
BEFORE_MIDDLEWARE = (f"{API_ROOT}/health", f"{API_ROOT}/.well-known/server-info")
SMOKE_CALL = "api_smoke_failures"

PROBE_RE = r"id:\s*`%s-\$\{row\.id\}`[^}]*?host:\s*%s\s*,[^}]*?path:\s*('[^']+'|\w+)"


def read(root: pathlib.Path, rel: tuple[str, ...]) -> str:
    path = root.joinpath(*rel)
    try:
        return path.read_text(encoding="utf-8")
    except OSError as exc:
        msg = "%s could not be read: %s" % (path, exc)
        raise CannotRunError(msg) from None


def region_rows(text: str) -> list[dict]:
    """The regions.json rows as {id, bench_host}. Zero rows is CannotRunError."""
    try:
        rows = json.loads(text)["regions"]
        out = [
            {"id": r["id"], "bench_host": (r.get("bench") or {}).get("host") or None} for r in rows
        ]
    except (ValueError, KeyError, TypeError) as exc:
        msg = "regions.json does not parse as the region list: %s" % exc
        raise CannotRunError(msg) from None
    if not out:
        msg = "regions.json lists no region; a green here would mean nothing"
        raise CannotRunError(msg)
    return out


def behind_middleware(path: str) -> bool:
    return path.startswith(API_ROOT + "/") and path not in BEFORE_MIDDLEWARE


def resolve_path(text: str, token: str) -> str:
    """A probe's path: the quoted literal, or the value of the `const NAME = '...'` it names (empty when neither is found)."""
    if token.startswith("'"):
        return token.strip("'")
    named = re.search(r"const\s+%s\s*=\s*'([^']+)'" % re.escape(token), text)
    return named.group(1) if named else ""


def targets_gaps(text: str, rows: list[dict]) -> dict[str, str]:
    """subject -> why, for every row (and bench host) the `regionEndpoints` builder does not cover on a route behind the middleware."""
    anchor = text.find("export function regionEndpoints")
    if anchor < 0:
        msg = "targets.ts has no `export function regionEndpoints`; the gate cannot see the build-time probes"
        raise CannotRunError(msg)
    body = text[anchor:]
    iterates_all = (
        re.search(r"regionEndpoints\(\s*rows\s*:\s*RegionRow\[\]\s*=\s*regions\.regions", body)
        is not None
        and re.search(r"for\s*\(\s*const\s+row\s+of\s+rows\s*\)", body) is not None
        and ".filter(" not in body
        and ".slice(" not in body
    )
    gaps: dict[str, str] = {}
    for prefix, host, key, bench in (
        ("account-api", r"row\.domain", "ops-health", False),
        ("bench-account-api", r"row\.bench\.host", "ops-health-bench", True),
    ):
        found = re.search(PROBE_RE % (prefix, host), body)
        if found is None:
            reason = "regionEndpoints builds no `%s-<id>` probe on %s" % (
                prefix,
                host.replace("\\", ""),
            )
        elif not behind_middleware(route := resolve_path(text, found.group(1))):
            reason = "the `%s-<id>` probe is on %r, which is not a route behind the middleware" % (
                prefix,
                route,
            )
        elif not iterates_all:
            reason = "regionEndpoints does not walk every regions.json row"
        else:
            continue
        for row in rows:
            if not bench or row["bench_host"]:
                gaps["%s:%s" % (key, row["id"])] = reason
    return gaps


def calls_smoke(tree: ast.AST) -> bool:
    for fn in ast.walk(tree):
        if isinstance(fn, ast.FunctionDef) and fn.name == "_region_health":
            for node in ast.walk(fn):
                if isinstance(node, ast.Call):
                    f = node.func
                    name = f.attr if isinstance(f, ast.Attribute) else getattr(f, "id", "")
                    if name == SMOKE_CALL:
                        return True
            return False
    msg = "a verify script has no `_region_health`; the gate cannot see its region loop"
    raise CannotRunError(msg)


def verify_gaps(sources: dict[str, str]) -> dict[str, str]:
    gaps: dict[str, str] = {}
    for subject, text in sources.items():
        try:
            tree = ast.parse(text)
        except SyntaxError as exc:
            msg = "%s does not parse: %s" % (subject, exc)
            raise CannotRunError(msg) from None
        if not calls_smoke(tree):
            gaps[subject] = "its `_region_health` loop never calls %s (D-smoke)" % SMOKE_CALL
    return gaps


def smoke_routes(text: str) -> list[str]:
    """The route paths of the D-smoke PROBES (`Probe("name", f"{API_ROOT}/...", code)`)."""
    return [API_ROOT + m for m in re.findall(r'Probe\("[^"]+",\s*f"\{API_ROOT\}([^"]*)"', text)]


def read_allowlist(path: pathlib.Path) -> list[dict]:
    if not path.exists():
        return []
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        msg = "%s could not be read: %s" % (path, exc)
        raise CannotRunError(msg) from None
    rows = doc.get("exemptions") if isinstance(doc, dict) else None
    if not isinstance(rows, list):
        msg = "%s carries no `exemptions` list" % path
        raise CannotRunError(msg)
    return rows


def judge(
    gaps: dict[str, str], subjects: set[str], exemptions: list[dict]
) -> tuple[list[str], list[dict], list[dict]]:
    """(findings, exemptions in use, stale exemptions)."""
    findings: list[str] = []
    seen: set[str] = set()
    used: list[dict] = []
    stale: list[dict] = []
    for i, row in enumerate(exemptions):
        where = "exemption %d" % (i + 1)
        subject = row.get("subject") if isinstance(row, dict) else None
        reason = row.get("reason") if isinstance(row, dict) else None
        if subject not in subjects:
            findings.append("H3 %s names an unknown subject %r" % (where, subject))
        elif (
            not isinstance(reason, str)
            or not reason.startswith(BLOCKER)
            or len(reason) <= len(BLOCKER) + 10
        ):
            findings.append(
                "H3 %s (%s) carries no substantive reason starting %r" % (where, subject, BLOCKER)
            )
        elif subject in seen:
            findings.append("H3 %s (%s) is listed twice" % (where, subject))
        else:
            seen.add(subject)
            (used if subject in gaps else stale).append(row)
    for subject in sorted(set(gaps) - seen):
        code = "H2" if subject.startswith("verify-") else "H1"
        findings.append(
            "%s %s: %s. Add the probe; do not add an exemption." % (code, subject, gaps[subject])
        )
    findings.extend(
        "H4 STALE exemption %s: the gap is closed. Remove the entry (`--drain` removes every stale one)."
        % row["subject"]
        for row in stale
    )
    return findings, used, stale


def exemption_lines(exemptions: list[dict], used: list[dict], stale: list[dict]) -> list[str]:
    """One line per allowlist row, whatever its state, so no exemption is ever quiet (review f29af784.4)."""
    used_ids = {id(row) for row in used}
    stale_ids = {id(row) for row in stale}
    lines: list[str] = []
    for i, row in enumerate(exemptions):
        if id(row) in used_ids:
            state = "EXEMPT"
        elif id(row) in stale_ids:
            state = "STALE"
        else:
            state = "INVALID"
        subject = row.get("subject") if isinstance(row, dict) else None
        reason = row.get("reason") if isinstance(row, dict) else None
        lines.append(
            "  %s %s -- %s" % (state, subject or "exemption %d" % (i + 1), reason or "(no reason)")
        )
    return lines


def drain(path: pathlib.Path, exemptions: list[dict], stale: list[dict]) -> int:
    if not stale:
        print("health coverage: nothing to drain.")
        return 0
    stale_ids = {id(row) for row in stale}
    kept = [row for row in exemptions if id(row) not in stale_ids]
    doc = json.loads(path.read_text(encoding="utf-8"))
    doc["exemptions"] = kept
    path.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")
    for row in stale:
        print("health coverage: drained %s" % row["subject"])
    print("health coverage: %d exemption(s) left of %d." % (len(kept), len(exemptions)))
    return 0


def subjects_of(rows: list[dict]) -> set[str]:
    out = {"verify-edge", "verify-stable"}
    for row in rows:
        out.add("ops-health:%s" % row["id"])
        if row["bench_host"]:
            out.add("ops-health-bench:%s" % row["id"])
    return out


def survey(root: pathlib.Path) -> tuple[list[dict], dict[str, str]]:
    rows = region_rows(read(root, REGIONS_REL))
    if not any(behind_middleware(p) for p in smoke_routes(read(root, SMOKE_REL))):
        msg = "account_api_smoke.py probes no route behind the middleware"
        raise CannotRunError(msg)
    gaps = targets_gaps(read(root, TARGETS_REL), rows)
    gaps.update(verify_gaps({k: read(root, rel) for k, rel in VERIFY_RELS.items()}))
    return rows, gaps


def check(root: pathlib.Path, *, write_drain: bool = False) -> int:
    allowlist = root.joinpath(*ALLOWLIST_REL)
    try:
        rows, gaps = survey(root)
        exemptions = read_allowlist(allowlist)
    except CannotRunError as exc:
        print("health coverage: CANNOT RUN: %s" % exc, file=sys.stderr)
        return 2
    findings, used, stale = judge(gaps, subjects_of(rows), exemptions)
    for line in exemption_lines(exemptions, used, stale):
        print(line)
    if write_drain:
        return drain(allowlist, exemptions, stale)
    shape = "%d region(s), %d bench host(s), %d verify script(s), %d exemption(s) (%d in use)" % (
        len(rows),
        sum(1 for r in rows if r["bench_host"]),
        len(VERIFY_RELS),
        len(exemptions),
        len(used),
    )
    if findings:
        for f in findings:
            print("  FAIL %s" % f, file=sys.stderr)
        print("health coverage: %d finding(s) over %s." % (len(findings), shape), file=sys.stderr)
        return 1
    print("health coverage: OK, %s." % shape)
    return 0


GOOD_TARGETS = """export function regionEndpoints(rows: RegionRow[] = regions.regions): ProbeTarget[] {
  for (const row of rows) {
    out.push({
      id: `account-api-${row.id}`,
      kind: 'x',
      host: row.domain,
      path: '/account/api/v1/portal/me',
    });
    out.push({
      id: `bench-account-api-${row.id}`,
      kind: 'x',
      host: row.bench.host,
      path: '/account/api/v1/portal/me',
    });
  }
}
"""
GOOD_VERIFY = "def _region_health():\n    for d in ds:\n        edge.api_smoke_failures(d)\n"
PLANT_ROWS: list[dict[str, str | None]] = [
    {"id": "eu", "bench_host": "b.test"},
    {"id": "us", "bench_host": None},
]


def selftest() -> bool:
    """The rules on planted sources, both directions."""
    ok = True

    def control(label: str, holds: bool) -> None:
        nonlocal ok
        if not holds:
            print("  CONTROL FAILED: %s" % label, file=sys.stderr)
            ok = False

    control("a covering builder is clean", targets_gaps(GOOD_TARGETS, PLANT_ROWS) == {})
    health_only = plant(GOOD_TARGETS, "/account/api/v1/portal/me", "/account/api/v1/health")
    control(
        "probes on /health red every row",
        set(targets_gaps(health_only, PLANT_ROWS))
        == {"ops-health:eu", "ops-health:us", "ops-health-bench:eu"},
    )
    no_bench = plant(GOOD_TARGETS, "bench-account-api", "bench-other")
    control(
        "a missing bench probe reds the bench subject only",
        set(targets_gaps(no_bench, PLANT_ROWS)) == {"ops-health-bench:eu"},
    )
    filtered = plant(GOOD_TARGETS, "of rows)", "of rows.filter(keep))")
    control("a row filter reds", bool(targets_gaps(filtered, PLANT_ROWS)))
    named = plant(GOOD_TARGETS, "'/account/api/v1/portal/me'", "GATE_PATH")
    control(
        "a path constant resolves",
        targets_gaps("const GATE_PATH = '/account/api/v1/portal/me';\n" + named, PLANT_ROWS) == {},
    )
    control(
        "an unresolvable path constant reds",
        bool(targets_gaps(named, PLANT_ROWS)),
    )
    control("a loop calling D-smoke is clean", verify_gaps({"verify-edge": GOOD_VERIFY}) == {})
    control(
        "a loop without D-smoke reds",
        set(verify_gaps({"verify-stable": "def _region_health():\n    pass\n"}))
        == {"verify-stable"},
    )
    reason = "BLOCKER: the planted control's reason, long enough"
    gaps = {"verify-edge": "x"}
    subs = subjects_of(PLANT_ROWS)
    row = {"subject": "verify-edge", "reason": reason}
    control("an exemption covers its gap", judge(gaps, subs, [row])[0] == [])
    control(
        "a gap without an exemption is H2",
        any(f.startswith("H2") for f in judge(gaps, subs, [])[0]),
    )
    control("a closed gap's exemption is STALE", any("H4" in f for f in judge({}, subs, [row])[0]))
    control(
        "a reason without BLOCKER: reds",
        any("H3" in f for f in judge(gaps, subs, [{**row, "reason": "because"}])[0]),
    )
    control(
        "an unknown subject reds",
        any("H3" in f for f in judge(gaps, subs, [{**row, "subject": "nope"}])[0]),
    )
    control("a duplicate reds", any("twice" in f for f in judge(gaps, subs, [row, row])[0]))
    bad = {"subject": "nope", "reason": reason}
    other = {"subject": "verify-stable", "reason": reason}
    _, in_use, gone = judge(gaps, subs, [row, other, bad])
    printed = exemption_lines([row, other, bad], in_use, gone)
    control(
        "every exemption is printed with its state",
        printed
        == [
            "  EXEMPT verify-edge -- %s" % reason,
            "  STALE verify-stable -- %s" % reason,
            "  INVALID nope -- %s" % reason,
        ],
    )
    control(
        "an exemption without a reason prints (no reason), never None",
        exemption_lines([{"subject": "verify-edge"}], [], [])
        == ["  INVALID verify-edge -- (no reason)"],
    )
    control(
        "the smoke route reader sees a route behind the middleware",
        any(
            behind_middleware(p)
            for p in smoke_routes('Probe("portal-me", f"{API_ROOT}/portal/me", 401)')
        ),
    )
    for label, thunk in (
        ("zero regions is CANNOT RUN", lambda: region_rows('{"regions": []}')),
        ("a missing regionEndpoints is CANNOT RUN", lambda: targets_gaps("", PLANT_ROWS)),
        ("a missing _region_health is CANNOT RUN", lambda: verify_gaps({"v": "x = 1\n"})),
    ):
        try:
            thunk()
            control(label, holds=False)
        except CannotRunError:
            control(label, holds=True)
    return ok


def main(argv: list[str]) -> int:
    root = pathlib.Path(__file__).resolve().parents[3]
    args = list(argv)
    if "--root" in args:
        i = args.index("--root")
        root = pathlib.Path(args[i + 1]).resolve()
        del args[i : i + 2]
    if not selftest():
        print("health coverage: the instrument controls failed; no verdict.", file=sys.stderr)
        return 2
    if "--selftest" in args:
        print("health coverage: selftest OK.")
        return 0
    return check(root, write_drain="--drain" in args)


if __name__ == "__main__":
    _gate_args.parse(
        "check_health_coverage.py",
        sys.argv[1:],
        switches=("--selftest", "--drain"),
        valued=("--root",),
    )
    raise SystemExit(main(sys.argv[1:]))

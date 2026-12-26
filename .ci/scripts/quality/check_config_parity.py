#!/usr/bin/env python3
"""check:ci-config-parity -- every [vars] key a production account Worker carries exists in each bench config and in the PR preview config.

WHY THIS EXISTS. On 2026-11-28 an edge release answered 500 on every /account/api/v1 route in eu, us and asia: the production configs carried the plain var ACCOUNT_FORENSICS_S3_BUCKET while the forensics secrets were absent, and the account code of that day threw on exactly that shape (agent/plans/PLAN-account-api-health.md, Incident). Bench and the PR preview could not reproduce it, because neither carried the key. Operator ruling ASKED:2026-11-28T10:44Z (4): bench and preview configs carry every [vars] key the production configs carry. Values may differ; a key may not be missing.

THE SUBJECTS.

  * PRODUCTION: workers/account/wrangler.{eu,us,asia}.toml. The key set is the
    union of their [vars] keys.
  * TARGETS: workers/account/wrangler.bench-{eu,us,asia}.toml, and the preview
    config `rediacc_ci.deploy.deploy_www.preview_toml` generates for a PR (read
    by calling it, so the gate judges the exact text a preview deploys).

THE RULES.

  P1 a production key missing from a target is a finding naming the target and
     the key, unless .ci/config/config-parity-allowlist.json exempts that exact
     (target, key) pair with a reason that starts `BLOCKER:`. Every exemption is
     PRINTED on every run, so the debt stays visible.
  P2 an exemption without a `BLOCKER:` reason, naming an unknown target, or
     listed twice is a finding.
  P3 SHRINK-ONLY. An exemption whose key the target now carries is STALE and
     reds until it is removed; `--drain` removes exactly the stale entries,
     refuses to write anything that would add one, and still exits 1 when any
     other finding (a P1 missing key, a P2) stands. Do not add a new exemption to
     get past P1: carry the key in the target config instead.

ANTI-VACUITY. Zero production configs parsed, an empty production key set, a target config that cannot be read, or a preview config that does not parse is CANNOT RUN (exit 2), never a green. The success line prints the counts and every exemption.

`--root <dir>` points the gate at a tree copy (its workers/account and .ci/config; the preview text still comes from this tree's deploy_www). `--dump-json` prints the [vars] and binding names of every subject, production included, as one JSON object and exits: the boot matrix (workers/account/src/__tests__/boot-matrix.test.ts, check:ci-account-boot-matrix) reads the configs through it, so both gates parse them one way.

Exit 0 clean, 1 on a finding, 2 when the controls fail or no verdict is possible.
"""

from __future__ import annotations

import json
import os
import pathlib
import sys
import tomllib

import _cipath
import _gate_args
from rediacc_ci.deploy import deploy_www


class CannotRunError(Exception):
    """No verdict is possible: the instrument is not seeing the tree."""


WORKER_DIR = ("workers", "account")
INVENTORY_REL = (".ci", "config", "cloud-inventory.json")
ACCOUNT_DIR = "workers/account/"


def inventory_configs(kind: str, inventory: pathlib.Path | None = None) -> tuple[str, ...]:
    """The account wrangler file names of the inventory rows of `kind` (`.ci/config/cloud-inventory.json`, PLAN-cloud-inventory.md DI14), so a region added there joins this gate with no edit here. Zero names is CannotRunError."""
    path = inventory or pathlib.Path(__file__).resolve().parents[3].joinpath(*INVENTORY_REL)
    try:
        targets = json.loads(path.read_text(encoding="utf-8"))["targets"]
    except (OSError, ValueError, KeyError) as exc:
        msg = "%s could not be read as the deploy inventory: %s" % (path, exc)
        raise CannotRunError(msg) from None
    names = sorted(
        c.removeprefix(ACCOUNT_DIR)
        for t in targets
        if t.get("kind") == kind
        for c in t.get("configs") or ()
        if c.startswith(ACCOUNT_DIR)
    )
    if not names:
        msg = (
            "the deploy inventory lists no %s account config; a green here would mean nothing"
            % kind
        )
        raise CannotRunError(msg)
    return tuple(names)


PRODUCTION = inventory_configs("shared-region")
BENCH = inventory_configs("bench")
PREVIEW = "deploy_www PREVIEW_TOML"
TARGETS = (*BENCH, PREVIEW)
ALLOWLIST_REL = (".ci", "config", "config-parity-allowlist.json")
BLOCKER = "BLOCKER:"


def shape(doc: dict) -> dict:
    """The [vars] (values as strings) and the binding names of one wrangler document, grouped by binding kind."""
    queues = doc.get("queues", {})
    durable = doc.get("durable_objects", {})
    bindings = {
        "d1": [b["binding"] for b in doc.get("d1_databases", [])],
        "r2": [b["binding"] for b in doc.get("r2_buckets", [])],
        "services": [b["binding"] for b in doc.get("services", [])],
        "queues": [b["binding"] for b in queues.get("producers", [])],
        "durable": [b["name"] for b in durable.get("bindings", [])],
        "analytics": [b["binding"] for b in doc.get("analytics_engine_datasets", [])],
        "ratelimits": [b["name"] for b in doc.get("ratelimits", [])],
        "kv": [b["binding"] for b in doc.get("kv_namespaces", [])],
        "assets": [doc["assets"]["binding"]] if "assets" in doc else [],
    }
    return {"vars": {k: str(v) for k, v in doc.get("vars", {}).items()}, "bindings": bindings}


def preview_text() -> str:
    """The preview config deploy_www writes for a PR, with placeholder names (only the [vars] and binding names are read)."""
    # Only variable names are read, never the host, so the gate needs no registered workers.dev subdomain (deploy_www.preview_toml refuses to render without one).
    os.environ.setdefault("CLOUDFLARE_PREVIEW_WORKERS_SUBDOMAIN", "placeholder")
    return deploy_www.preview_toml("pr-0", "account-pr-0", "uuid-pr-0")


def load(root: pathlib.Path, preview: str | None = None) -> dict[str, dict]:
    """Every subject's shape, production first. A file that cannot be read or parsed is CannotRunError."""
    out: dict[str, dict] = {}
    worker = root.joinpath(*WORKER_DIR)
    for name in (*PRODUCTION, *BENCH):
        path = worker / name
        try:
            out[name] = shape(tomllib.loads(path.read_text(encoding="utf-8")))
        except (OSError, tomllib.TOMLDecodeError) as exc:
            msg = "%s could not be read as TOML: %s" % (path, exc)
            raise CannotRunError(msg) from None
    try:
        out[PREVIEW] = shape(tomllib.loads(preview_text() if preview is None else preview))
    except tomllib.TOMLDecodeError as exc:
        msg = "the preview config deploy_www generates does not parse: %s" % exc
        raise CannotRunError(msg) from None
    return out


def production_keys(configs: dict[str, dict]) -> list[str]:
    """The union of the production [vars] keys. Zero configs or zero keys is CannotRunError."""
    present = [n for n in PRODUCTION if n in configs]
    if not present:
        msg = "zero production configs parsed; the gate is not seeing workers/account"
        raise CannotRunError(msg)
    keys = sorted({k for n in present for k in configs[n]["vars"]})
    if not keys:
        msg = "the production configs carry no [vars] key; a green here would mean nothing"
        raise CannotRunError(msg)
    return keys


def missing_pairs(configs: dict[str, dict], keys: list[str]) -> list[tuple[str, str]]:
    """Every (target, key) where a production key is absent from the target's [vars]."""
    return [(t, k) for t in TARGETS for k in keys if k not in configs[t]["vars"]]


def read_allowlist(path: pathlib.Path) -> list[dict]:
    """The exemption list. An absent file is an empty list; an unreadable one is CannotRunError."""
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
    configs: dict[str, dict], keys: list[str], exemptions: list[dict]
) -> tuple[list[str], list[dict], list[dict]]:
    """(findings, the exemptions in use, the stale exemptions)."""
    findings: list[str] = []
    missing = set(missing_pairs(configs, keys))
    seen: set[tuple[str, str]] = set()
    used: list[dict] = []
    stale: list[dict] = []
    for i, row in enumerate(exemptions):
        where = "exemption %d" % (i + 1)
        if not isinstance(row, dict):
            findings.append("P2 %s is not an object" % where)
            continue
        target, key, reason = row.get("target"), row.get("key"), row.get("reason")
        if target not in TARGETS:
            findings.append(
                "P2 %s names an unknown target %r (known: %s)" % (where, target, ", ".join(TARGETS))
            )
            continue
        if (
            not isinstance(reason, str)
            or not reason.startswith(BLOCKER)
            or len(reason) <= len(BLOCKER) + 10
        ):
            findings.append(
                "P2 %s (%s %s) carries no substantive reason starting %r"
                % (where, target, key, BLOCKER)
            )
            continue
        pair = (str(target), str(key))
        if pair in seen:
            findings.append("P2 %s (%s %s) is listed twice" % (where, target, key))
            continue
        seen.add(pair)
        if pair in missing:
            used.append(row)
        else:
            stale.append(row)
    for target, key in sorted(missing - seen):
        findings.append(
            "P1 %s lacks the [vars] key %s, which the production configs carry. Add it to %s (its value may differ). "
            "Do not add it to the allowlist."
            % (
                target,
                key,
                target
                if target != PREVIEW
                else "PREVIEW_TOML in .ci/rediacc_ci/deploy/deploy_www.py",
            )
        )
    findings.extend(
        "P3 STALE exemption %s %s: the target carries the key now. Remove the entry (`--drain` removes every stale one)."
        % (row["target"], row["key"])
        for row in stale
    )
    return findings, used, stale


def drain(path: pathlib.Path, exemptions: list[dict], stale: list[dict]) -> int:
    """Remove the stale exemptions and nothing else. The written list is a strict subset of the read one, by construction."""
    if not stale:
        print("config parity: nothing to drain.")
        return 0
    stale_ids = {id(row) for row in stale}
    kept = [row for row in exemptions if id(row) not in stale_ids]
    doc = json.loads(path.read_text(encoding="utf-8"))
    doc["exemptions"] = kept
    path.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")
    for row in stale:
        print("config parity: drained %s %s" % (row["target"], row["key"]))
    print("config parity: %d exemption(s) left of %d." % (len(kept), len(exemptions)))
    return 0


def check(root: pathlib.Path, *, write_drain: bool = False) -> int:
    allowlist = root.joinpath(*ALLOWLIST_REL)
    try:
        configs = load(root)
        keys = production_keys(configs)
        exemptions = read_allowlist(allowlist)
    except CannotRunError as exc:
        print("config parity: CANNOT RUN: %s" % exc, file=sys.stderr)
        return 2
    findings, used, stale = judge(configs, keys, exemptions)
    if write_drain:
        drained = drain(allowlist, exemptions, stale)
        # Draining removes only the stale exemptions (P3); every other finding still stands and must not read as a clean run.
        unresolved = [f for f in findings if not f.startswith("P3 ")]
        for f in unresolved:
            print("  FAIL %s" % f, file=sys.stderr)
        if unresolved:
            print(
                "config parity: --drain left %d finding(s) that it cannot remove."
                % len(unresolved),
                file=sys.stderr,
            )
            return 1
        return drained
    for row in used:
        print("  EXEMPT %s %s -- %s" % (row["target"], row["key"], row["reason"]))
    shape_line = "%d production configs, %d [vars] keys (%s), %d targets, %d exemption(s)" % (
        len(PRODUCTION),
        len(keys),
        ", ".join(keys),
        len(TARGETS),
        len(used),
    )
    if findings:
        for f in findings:
            print("  FAIL %s" % f, file=sys.stderr)
        print(
            "config parity: %d finding(s) over %s." % (len(findings), shape_line), file=sys.stderr
        )
        return 1
    print("config parity: OK, %s." % shape_line)
    return 0


def selftest() -> bool:
    """The rules on planted in-memory configs, both directions."""
    ok = True

    def control(label: str, holds: bool) -> None:
        nonlocal ok
        if not holds:
            print("  CONTROL FAILED: %s" % label, file=sys.stderr)
            ok = False

    def cfg(**vars_: str) -> dict:
        return {"vars": dict(vars_), "bindings": {}}

    full = {"A": "1", "B": "2"}
    configs = {n: cfg(**full) for n in (*PRODUCTION, *TARGETS)}
    keys = production_keys(configs)
    control("matching configs are clean", judge(configs, keys, []) == ([], [], []))

    planted = dict(configs)
    planted["wrangler.bench-eu.toml"] = cfg(A="other value")
    findings, _, _ = judge(planted, keys, [])
    control(
        "a key missing from bench-eu fires once, naming file and key",
        len(findings) == 1 and "wrangler.bench-eu.toml" in findings[0] and " B," in findings[0],
    )
    control(
        "a differing value alone is clean",
        not judge({**configs, BENCH[1]: cfg(A="x", B="y")}, keys, [])[0],
    )

    reason = "BLOCKER: the planted control's reason, long enough"
    row = {"target": "wrangler.bench-eu.toml", "key": "B", "reason": reason}
    findings, used, _ = judge(planted, keys, [row])
    control("an exemption with a BLOCKER reason covers its pair", not findings and used == [row])
    findings, _, stale = judge(configs, keys, [row])
    control(
        "an exemption the target no longer needs is STALE",
        len(stale) == 1 and any("P3" in f for f in findings),
    )
    control(
        "a reason without BLOCKER: fires",
        any("P2" in f for f in judge(planted, keys, [{**row, "reason": "because"}])[0]),
    )
    control(
        "an unknown target fires",
        any("P2" in f for f in judge(planted, keys, [{**row, "target": "x.toml"}])[0]),
    )
    control(
        "a duplicate exemption fires",
        any("twice" in f for f in judge(planted, keys, [row, row])[0]),
    )

    for label, broken in (
        (
            "zero production configs is CANNOT RUN",
            {n: c for n, c in configs.items() if n not in PRODUCTION},
        ),
        (
            "an empty production key set is CANNOT RUN",
            {**configs, **{n: cfg() for n in PRODUCTION}},
        ),
    ):
        try:
            production_keys(broken)
            control(label, holds=False)
        except CannotRunError:
            control(label, holds=True)

    preview = shape(tomllib.loads(preview_text()))
    control("the real preview config parses and carries [vars]", bool(preview["vars"]))
    return ok


def main(argv: list[str]) -> int:
    root = pathlib.Path(__file__).resolve().parents[3]
    args = list(argv)
    if "--root" in args:
        i = args.index("--root")
        root = pathlib.Path(args[i + 1]).resolve()
        del args[i : i + 2]
    if "--dump-json" in args:
        try:
            print(json.dumps(load(root), sort_keys=True))
        except CannotRunError as exc:
            print("config parity: CANNOT RUN: %s" % exc, file=sys.stderr)
            return 2
        return 0
    if not selftest():
        print("config parity: the instrument controls failed; no verdict.", file=sys.stderr)
        return 2
    if "--selftest" in args:
        print("config parity: selftest OK.")
        return 0
    return check(root, write_drain="--drain" in args)


if __name__ == "__main__":
    _gate_args.parse(
        "check_config_parity.py",
        sys.argv[1:],
        switches=("--selftest", "--dump-json", "--drain"),
        valued=("--root",),
    )
    raise SystemExit(main(sys.argv[1:]))

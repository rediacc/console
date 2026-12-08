#!/usr/bin/env python3
"""check:ci-proxy-runner-props -- the runner egress and the relay read the org only from props and the key record.

WHY THIS EXISTS. PLAN-sma-byo-relay.md Design D10: a customer-run model server sits behind a relay, and the one thing that keeps org A's chat off org B's runner is that the org is never taken from anything the caller (or the container, or the runner) controls. The org comes from `this.ctx.props` (set only by Durable Object code) and from the key record the relay looks up, so a header, a query parameter or a body field naming another org cannot redirect a request.

THE RULE. In every `workers/proxy/src/ai-runner*.ts` and `workers/proxy/src/runner-relay*.ts` (the runner egress and the relay), comments excluded:

  * no identifier whose name mentions org or tenant is bound from a request-controlled source (`request.headers`, `req.headers`, `headers.get`, `searchParams`, `request.json()`, `request.text()`, `request.formData()`, `await request.`, `body.`);
  * no header or query name that spells an org (`x-org...`, `x-rediacc-org...`, `searchParams.get('org...')`, `headers.get('...org...')`) appears at all, even unbound.

ANTI-VACUITY. No matching source file, or no matching file that reads `ctx.props`, is exit 2 (no verdict), never a green. `--selftest` runs a control pair in both directions (a fixture reading `request.headers` for the org must fail, the clean fixture must pass) and runs before every real check.

`--root <dir>` points the gate at a copy of the tree. Exit 0 clean, 1 findings, 2 no verdict or a control failed.

---- gate ----
kind: local-only
blocker: BLOCKER: scans files BR3 creates (ai-runner, runner-relay), exits 2 until then; BR4w wires it into CI after BR3.
needs: none
lane: quality-static
why: The runner egress and the relay keep one org's chat off another org's customer-run
     model only while the org comes from ctx.props and the key record, so a read of the
     org from a header, query or body is a gate failure.
---- end gate ----
"""

from __future__ import annotations

import pathlib
import re
import sys

import _cipath
import _gate_args

MIN_FILES = 1
GLOBS = ("workers/proxy/src/ai-runner*.ts", "workers/proxy/src/runner-relay*.ts")
SOURCES = re.compile(
    r"request\.headers|req\.headers|\bheaders\.get\b|searchParams|request\.(?:json|text|formData)\(|await\s+request\.|\bbody\.",
    re.IGNORECASE,
)
ORG_NAME = re.compile(r"org|tenant", re.IGNORECASE)
BIND = re.compile(
    r"(?:const|let|var)\s+([^=;]+?)\s*=\s*([^;]*)|(\b[\w.]*(?:org|tenant)\w*)\s*=\s*([^;=][^;]*)",
    re.IGNORECASE,
)
ORG_WIRE = re.compile(
    r"""['"`]x-(?:rediacc-)?org[\w-]*['"`]|searchParams\.get\(\s*['"`][^'"`]*org|headers\.get\(\s*['"`][^'"`]*org""",
    re.IGNORECASE,
)


def strip_comments(text: str) -> str:
    text = re.sub(r"/\*.*?\*/", lambda m: re.sub(r"[^\n]", " ", m.group(0)), text, flags=re.DOTALL)
    return re.sub(r"//[^\n]*", lambda m: " " * len(m.group(0)), text)


def findings_in(text: str) -> list[str]:
    code = strip_comments(text)
    out: list[str] = []
    for m in BIND.finditer(code):
        lhs, rhs = (m.group(1), m.group(2)) if m.group(1) is not None else (m.group(3), m.group(4))
        if ORG_NAME.search(lhs) and SOURCES.search(rhs):
            line = code.count("\n", 0, m.start()) + 1
            out.append(
                f"line {line}: org bound from a request-controlled source: {m.group(0).strip()[:100]}"
            )
    for m in ORG_WIRE.finditer(code):
        line = code.count("\n", 0, m.start()) + 1
        out.append(f"line {line}: org named on the wire: {m.group(0)}")
    return out


BAD = "const orgId = request.headers.get('x-org-id');\n"
CLEAN = "const { orgId } = this.ctx.props ?? {};\n// request.headers is never read for the org\n"


def selftest() -> bool:
    return bool(findings_in(BAD)) and not findings_in(CLEAN)


def run(root: pathlib.Path) -> int:
    if not selftest():
        print(
            "check:ci-proxy-runner-props: control failed (instrument cannot tell the fixtures apart)",
            file=sys.stderr,
        )
        return 2
    files = sorted({p for g in GLOBS for p in root.glob(g)})
    if len(files) < MIN_FILES:
        print(
            "check:ci-proxy-runner-props: no runner egress or relay source under workers/proxy/src (VACUOUS, no verdict)",
            file=sys.stderr,
        )
        return 2
    props_files = 0
    bad: list[str] = []
    for f in files:
        text = f.read_text(encoding="utf-8")
        props_files += "ctx.props" in strip_comments(text)
        bad.extend(f"{f.relative_to(root)}: {x}" for x in findings_in(text))
    if not props_files:
        print(
            "check:ci-proxy-runner-props: no scanned file reads ctx.props (no verdict)",
            file=sys.stderr,
        )
        return 2
    if bad:
        print("\n".join(bad), file=sys.stderr)
        print(
            f"check:ci-proxy-runner-props: {len(bad)} finding(s) in {len(files)} file(s)",
            file=sys.stderr,
        )
        return 1
    print(f"check:ci-proxy-runner-props: ok ({len(files)} file(s), {props_files} read ctx.props)")
    return 0


def main(argv: list[str]) -> int:
    if argv == ["--selftest"]:
        ok = selftest()
        print("selftest ok" if ok else "selftest FAILED")
        return 0 if ok else 2
    root = pathlib.Path(__file__).resolve().parents[3]
    if argv[:1] == ["--root"] and len(argv) == 2:
        root = pathlib.Path(argv[1])
    elif argv:
        print("usage: check_proxy_runner_props.py [--selftest | --root <dir>]", file=sys.stderr)
        return 2
    return run(root)


if __name__ == "__main__":
    _gate_args.parse(
        "check_proxy_runner_props.py", sys.argv[1:], switches=("--selftest",), valued=("--root",)
    )
    raise SystemExit(main(sys.argv[1:]))

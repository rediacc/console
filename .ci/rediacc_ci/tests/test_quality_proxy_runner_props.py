"""check:ci-proxy-runner-props: the control fixture that reads request.headers for the org fails, the clean one passes (PLAN-sma-byo-relay BR4)."""

from __future__ import annotations

import pathlib
import subprocess
import sys

import pytest

SCRIPT = (
    pathlib.Path(__file__).resolve().parents[2]
    / "scripts"
    / "quality"
    / "check_proxy_runner_props.py"
)

CLEAN = "export class AiRunnerEgress {\n  fetch() {\n    const { orgId } = this.ctx.props ?? {};\n    return new Response(orgId);\n  }\n}\n"


def gate(root: pathlib.Path) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, str(SCRIPT), "--root", str(root)],
        capture_output=True,
        text=True,
        check=False,
    )


def plant(root: pathlib.Path, name: str, body: str) -> None:
    d = root / "workers" / "proxy" / "src"
    d.mkdir(parents=True, exist_ok=True)
    (d / name).write_text(body)


def test_clean_fixture_passes(tmp_path: pathlib.Path) -> None:
    plant(tmp_path, "ai-runner-egress.ts", CLEAN)
    r = gate(tmp_path)
    assert r.returncode == 0, r.stderr


@pytest.mark.parametrize(
    "line",
    [
        "const orgId = request.headers.get('x-org-id');",
        "const org = new URL(request.url).searchParams.get('org');",
        "const { orgId } = await request.json();",
        "let tenant = body.tenant;",
        "const h = req.headers.get('x-rediacc-org');",
    ],
)
def test_org_from_request_fails(tmp_path: pathlib.Path, line: str) -> None:
    plant(tmp_path, "ai-runner-egress.ts", CLEAN)
    plant(
        tmp_path,
        "runner-relay.ts",
        f"export function f(request: Request, req: Request, body: any) {{\n  {line}\n}}\n",
    )
    r = gate(tmp_path)
    assert r.returncode == 1, (r.returncode, r.stderr)
    assert "runner-relay.ts" in r.stderr


def test_comment_mention_is_not_a_finding(tmp_path: pathlib.Path) -> None:
    plant(
        tmp_path,
        "ai-runner-egress.ts",
        CLEAN + "// const orgId = request.headers.get('x-org-id');\n",
    )
    assert gate(tmp_path).returncode == 0


def test_no_source_is_no_verdict(tmp_path: pathlib.Path) -> None:
    assert gate(tmp_path).returncode == 2


def test_no_props_read_is_no_verdict(tmp_path: pathlib.Path) -> None:
    plant(tmp_path, "ai-runner-egress.ts", "export const x = 1;\n")
    assert gate(tmp_path).returncode == 2


def test_selftest_controls_pass() -> None:
    r = subprocess.run(
        [sys.executable, str(SCRIPT), "--selftest"], capture_output=True, text=True, check=False
    )
    assert r.returncode == 0, r.stdout

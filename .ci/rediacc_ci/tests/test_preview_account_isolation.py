"""Pull-request previews live in the rediacc-pr-preview Cloudflare account, never the main one (PLAN-openbao-migration OB8, R3).

A preview step that names the main account id variable, reads the main API token, or spells the `rediacc.workers.dev` host would deploy into, or delete from, the production account. The account id and the workers.dev subdomain come from one place, `.ci/config/preview-account.json` read through `rediacc_ci.deploy.preview_host`; a GitHub repo variable is not allowed (check:ci-actions-vars).
"""

from __future__ import annotations

import ast
import pathlib

import pytest
import yaml

from rediacc_ci.deploy import preview_host

REPO = pathlib.Path(__file__).resolve().parents[3]
CI = REPO / ".github" / "workflows" / "ci.yml"
CLEANUP = REPO / ".github" / "workflows" / "ops-cleanup-preview.yml"
PREVIEW_ID = "${{ env.PREVIEW_CLOUDFLARE_ACCOUNT_ID }}"
MAIN_NAMES = (
    "BWS_CLOUDFLARE_ACCOUNT_ID",
    "CLOUDFLARE_ACCOUNT_ID >",
    "BWS_CLOUDFLARE_API_TOKEN\n",
    "CLOUDFLARE_API_TOKEN >",
)
LITERAL_HOST = "rediacc.workers.dev"


def _steps(path: pathlib.Path, jobs: tuple[str, ...] | None) -> list[tuple[str, dict]]:
    doc = yaml.safe_load(path.read_text())
    out = []
    for job, body in doc["jobs"].items():
        if jobs is None or job in jobs:
            out.extend((job, step) for step in body.get("steps", []))
    return out


def _text(step: dict) -> str:
    parts = [str(step.get("run", ""))]
    for key in ("env", "with"):
        for k, v in (step.get(key) or {}).items():
            parts.append("%s: %s\n" % (k, v))
    return "\n".join(parts) + "\n"


CASES = [(CI, ("deploy-preview", "smoke-test-preview")), (CLEANUP, None)]


@pytest.mark.parametrize(("path", "jobs"), CASES, ids=["ci", "cleanup"])
def test_no_preview_step_names_the_main_account(path, jobs) -> None:
    steps = _steps(path, jobs)
    assert steps, "no steps parsed: this test cannot fail"
    for job, step in steps:
        text = _text(step)
        for name in MAIN_NAMES:
            if name == "BWS_CLOUDFLARE_API_TOKEN\n":
                assert "BWS_CLOUDFLARE_API_TOKEN}" not in text.replace(" ", ""), (
                    job,
                    step.get("name"),
                )
                continue
            assert name not in text, "%s step %r names the main account (%s)" % (
                job,
                step.get("name"),
                name,
            )
        assert LITERAL_HOST not in text, "%s step %r spells %s" % (
            job,
            step.get("name"),
            LITERAL_HOST,
        )


@pytest.mark.parametrize(("path", "jobs"), CASES, ids=["ci", "cleanup"])
def test_every_account_id_is_the_preview_variable(path, jobs) -> None:
    seen = 0
    for job, step in _steps(path, jobs):
        env = step.get("env") or {}
        if "CLOUDFLARE_ACCOUNT_ID" in env:
            seen += 1
            assert env["CLOUDFLARE_ACCOUNT_ID"] == PREVIEW_ID, (job, step.get("name"))
    assert seen, "no step carries CLOUDFLARE_ACCOUNT_ID: this test cannot fail"


def test_the_preview_token_is_the_preview_token_in_cleanup() -> None:
    uses = [s for _, s in _steps(CLEANUP, None) if "CLOUDFLARE_API_TOKEN" in (s.get("env") or {})]
    assert uses
    for step in uses:
        assert (
            step["env"]["CLOUDFLARE_API_TOKEN"] == "${{ env.BWS_CLOUDFLARE_API_TOKEN_PREVIEW }}"
        ), step.get("name")


def test_the_python_preview_path_spells_no_literal_host() -> None:
    for rel in (
        "deploy/deploy_www.py",
        "deploy/wait_for_preview_worker.py",
        "deploy/preview_account.py",
        "deploy/preview_signer.py",
        "ops/preview_smoke_local.py",
    ):
        tree = ast.parse((REPO / ".ci" / "rediacc_ci" / rel).read_text())
        for node in ast.walk(tree):
            if (
                isinstance(node, ast.Constant)
                and isinstance(node.value, str)
                and LITERAL_HOST in node.value
                and len(node.value) < 200
            ):
                pytest.fail("%s:%d spells %s" % (rel, node.lineno, LITERAL_HOST))


def test_the_subdomain_is_read_from_one_place_and_unset_fails_clearly(monkeypatch) -> None:
    monkeypatch.delenv(preview_host.ENV, raising=False)
    with pytest.raises(preview_host.PreviewHostError, match=r"preview-account\.json"):
        preview_host.host("pv-a-b-c")
    monkeypatch.setenv(preview_host.ENV, "pr-sub")
    assert preview_host.host("pv-a-b-c") == "pv-a-b-c.pr-sub.workers.dev"


def test_the_account_is_rediacc_pr_preview_and_the_unset_subdomain_message_names_the_file(
    monkeypatch, capsys
) -> None:
    assert preview_host.account_id() == "99abe8fb2973d5f6415d99ba0f1baa34"
    monkeypatch.delenv(preview_host.ENV, raising=False)
    assert preview_host.main(["subdomain"]) == 1
    assert "preview-account.json" in capsys.readouterr().err


def test_the_smoke_script_names_no_fixed_workers_dev_subdomain() -> None:
    """smoke-test-preview.ts takes PREVIEW_URL from the job step (preview_host); the channel is the first host label whatever the subdomain."""
    text = (REPO / ".ci" / "scripts" / "test" / "smoke-test-preview.ts").read_text()
    assert LITERAL_HOST not in text
    assert r"\.rediacc\." not in text, "extractChannel pins the host to the main subdomain"

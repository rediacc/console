"""Pull-request previews live in the rediacc-pr-preview Cloudflare account, never the main one (PLAN-openbao-migration OB8, R3).

A preview step that names the main account id variable, reads the main API token, or spells the `rediacc.workers.dev` host would deploy into, or delete from, the production account. The account id and the workers.dev subdomain come from one place, `.ci/config/preview-account.json` read through `rediacc_ci.deploy.preview_host`; a GitHub repo variable is not allowed (check:ci-actions-vars).
"""

from __future__ import annotations

import ast
import json
import pathlib
import re
import shutil
import subprocess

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
SELECT_STEP = "Select the preview account"


def _steps(path: pathlib.Path, jobs: tuple[str, ...] | None) -> list[tuple[str, dict]]:
    doc = yaml.safe_load(path.read_text())
    out: list[tuple[str, dict]] = []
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
        if step.get("name") == SELECT_STEP:
            # the one step that may hand the main account id to preview_host, for its fallback
            text = text.replace("CLOUDFLARE_ACCOUNT_ID: ${{ env.BWS_CLOUDFLARE_ACCOUNT_ID }}", "")
        if str(step.get("uses", "")).endswith("bws-secrets"):
            text = text.replace("CLOUDFLARE_ACCOUNT_ID > BWS_CLOUDFLARE_ACCOUNT_ID", "")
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
        if "CLOUDFLARE_ACCOUNT_ID" in env and step.get("name") != SELECT_STEP:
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


def test_the_subdomain_is_read_from_one_place(monkeypatch) -> None:
    monkeypatch.setenv(preview_host.ENV, "pr-sub")
    assert preview_host.host("pv-a-b-c") == "pv-a-b-c.pr-sub.workers.dev"


def test_a_set_subdomain_selects_the_preview_account(monkeypatch, capsys) -> None:
    monkeypatch.setenv("CLOUDFLARE_ACCOUNT_ID", "main-account")
    assert preview_host.account_id() == "99abe8fb2973d5f6415d99ba0f1baa34"
    assert "main account" not in capsys.readouterr().err


def test_the_committed_config_resolves_to_the_preview_account_without_a_notice(
    monkeypatch, capsys
) -> None:
    monkeypatch.delenv(preview_host.ENV, raising=False)
    monkeypatch.setenv("CLOUDFLARE_ACCOUNT_ID", "main-account")
    assert preview_host.main(["account-id"]) == 0
    out = capsys.readouterr()
    assert out.out == "99abe8fb2973d5f6415d99ba0f1baa34\n"
    assert out.err == ""
    assert preview_host.host("pv-a-b-c") == "pv-a-b-c.rediacc-pr-preview.workers.dev"


def test_an_empty_subdomain_falls_back_to_the_main_account_with_one_notice(
    monkeypatch, capsys
) -> None:
    monkeypatch.delenv(preview_host.ENV, raising=False)
    monkeypatch.setattr(preview_host, "_config", lambda: {"workers_subdomain": ""})
    monkeypatch.setenv("CLOUDFLARE_ACCOUNT_ID", "main-account")
    assert preview_host.main(["account-id"]) == 0
    out = capsys.readouterr()
    assert out.out == "main-account\n"
    assert out.err.count("previews still use the main account") == 1
    assert preview_host.host("pv-a-b-c") == "pv-a-b-c.rediacc.workers.dev"


def test_the_fallback_without_a_main_account_id_fails_clearly(monkeypatch) -> None:
    monkeypatch.delenv(preview_host.ENV, raising=False)
    monkeypatch.setattr(preview_host, "_config", lambda: {"workers_subdomain": ""})
    monkeypatch.delenv("CLOUDFLARE_ACCOUNT_ID", raising=False)
    with pytest.raises(preview_host.PreviewHostError, match="CLOUDFLARE_ACCOUNT_ID"):
        preview_host.account_id()


def _smoke_extract_channel(urls: list[str]) -> list[str | None]:
    """Runs smoke-test-preview.ts's own `extractChannel` source under node on each url."""
    text = (REPO / ".ci" / "scripts" / "test" / "smoke-test-preview.ts").read_text()
    match = re.search(r"^function extractChannel\(.*?^}\n", text, re.DOTALL | re.MULTILINE)
    assert match, "extractChannel not found in smoke-test-preview.ts"
    node = shutil.which("node")
    assert node, "node is required to run extractChannel"
    script = match.group(0) + "\nconsole.log(JSON.stringify(%s.map(extractChannel)));" % json.dumps(
        urls
    )
    out = subprocess.run(
        [node, "--input-type=module-typescript", "-e", script],
        check=True,
        capture_output=True,
        text=True,
    )
    return json.loads(out.stdout)


def test_the_smoke_channel_is_the_first_host_label_whatever_the_subdomain() -> None:
    """smoke-test-preview.ts takes PREVIEW_URL from the job step (preview_host); the channel is the first host label for any workers.dev subdomain, executed rather than grepped."""
    text = (REPO / ".ci" / "scripts" / "test" / "smoke-test-preview.ts").read_text()
    assert LITERAL_HOST not in text
    urls = [
        "https://pv-a-b-c.rediacc-pr-preview.workers.dev",
        "https://pv-a-b-c.rediacc.workers.dev/x",
        "https://pv-a-b-c.some-other-sub.workers.dev",
        "http://localhost:8787",
    ]
    assert _smoke_extract_channel(urls) == ["pv-a-b-c", "pv-a-b-c", "pv-a-b-c", None]


def _select_steps(path: pathlib.Path) -> list[dict]:
    return [s for _, s in _steps(path, None) if s.get("name") == SELECT_STEP]


@pytest.mark.parametrize("path", [CI, CLEANUP], ids=["ci", "cleanup"])
def test_the_select_step_hands_preview_host_only_the_main_variable(path) -> None:
    steps = _select_steps(path)
    assert steps, "no Select step: this test cannot fail"
    for step in steps:
        assert step.get("env") == {"CLOUDFLARE_ACCOUNT_ID": "${{ env.BWS_CLOUDFLARE_ACCOUNT_ID }}"}
        run = str(step.get("run", ""))
        assert not re.search(r"[0-9a-f]{32}", run), "a literal account id in the Select step"
        assert "rediacc_ci.deploy.preview_host" in run


def test_the_cleanup_sweep_refuses_the_main_account_fallback(monkeypatch, capsys) -> None:
    monkeypatch.delenv(preview_host.ENV, raising=False)
    monkeypatch.setattr(preview_host, "_config", lambda: {"workers_subdomain": ""})
    monkeypatch.setenv("CLOUDFLARE_ACCOUNT_ID", "main-account")
    assert preview_host.main(["account-id", "--preview-only"]) == 1
    out = capsys.readouterr()
    assert out.out == ""
    assert "refusing the main-account fallback" in out.err
    for step in _select_steps(CLEANUP):
        assert "account-id --preview-only" in step["run"]
        # Review ef6a3f91.1: the refusal's exit code must reach the step, so the call is an assignment, never a substitution inside `echo`.
        assert not re.search(r"echo[^\n]*\$\(", step["run"]), "the refusal is swallowed by echo"
        assert re.search(
            r'^account_id="\$\(.*preview_host account-id --preview-only\)"$',
            step["run"],
            re.MULTILINE,
        )


def test_no_workflow_comment_claims_the_unset_subdomain_fails() -> None:
    assert "fails here with a clear message" not in CI.read_text()


WORKFLOWS = sorted((REPO / ".github" / "workflows").glob("*.yml"))
SWALLOWING = re.compile(r"""echo\s+["'][^"']*\$\([^)]*rediacc_ci\.deploy\.preview_host""")


def test_no_workflow_echoes_a_preview_host_substitution() -> None:
    """`echo "X=$(preview_host ...)"` exits 0 whatever preview_host did (the refusal is swallowed under bash -e), so each call is read into a variable first."""
    assert WORKFLOWS, "no workflows found: this test cannot fail"
    calls = 0
    bad = []
    for path in WORKFLOWS:
        for lineno, line in enumerate(path.read_text().splitlines(), 1):
            if "rediacc_ci.deploy.preview_host" not in line or line.lstrip().startswith("#"):
                continue
            calls += 1
            if SWALLOWING.search(line):
                bad.append("%s:%d" % (path.name, lineno))
    assert calls, "no preview_host call found: this test cannot fail"
    assert not bad, "preview_host exit code swallowed by echo: %s" % ", ".join(bad)


JQ_SWALLOWED = re.compile(r"""echo\s+["'][^"']*\$\(\s*jq\b""")


def test_no_workflow_echoes_a_jq_substitution() -> None:
    """`echo "matrix=$(jq ...)" >> "$GITHUB_OUTPUT"` exits 0 when jq fails, so the job output is empty and the step passes; jq is read into a variable first."""
    jq_lines = 0
    bad = []
    for path in WORKFLOWS:
        for lineno, line in enumerate(path.read_text().splitlines(), 1):
            if line.lstrip().startswith("#") or "jq" not in line:
                continue
            jq_lines += 1
            if JQ_SWALLOWED.search(line):
                bad.append("%s:%d" % (path.name, lineno))
    assert jq_lines, "no jq call found: this test cannot fail"
    assert not bad, "jq exit code swallowed by echo: %s" % ", ".join(bad)


def test_the_typescript_preview_subdomain_is_the_configured_one() -> None:
    """The CLI, the website and both Workers read PREVIEW_WORKERS_SUBDOMAIN; the CI steps read the config file."""
    text = (REPO / "packages" / "shared" / "src" / "config" / "preview-host.ts").read_text()
    match = re.search(r"^export const PREVIEW_WORKERS_SUBDOMAIN = '([^']+)';$", text, re.MULTILINE)
    assert match, "PREVIEW_WORKERS_SUBDOMAIN not found in preview-host.ts"
    config = json.loads((REPO / ".ci" / "config" / "preview-account.json").read_text())
    assert match.group(1) == config["workers_subdomain"]

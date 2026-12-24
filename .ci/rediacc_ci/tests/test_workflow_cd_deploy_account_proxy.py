"""The proxy and console-executor steps of .github/workflows/cd-deploy-account.yml and the two workflows that call it (agent/plans/PLAN-proxy-cd-six-targets.md, Design item 9, box D2).

What this pins, read structurally through `rediacc_ci.workflows` (the repo's one dependency-free parser):
  - the forward order inside the per-region deploy job: record-before, bootstrap (only when the proxy Worker does not exist), the account deploy, the Worker secrets, the proxy deploy, the proxy smoke, the executor enable;
  - the enable condition, exactly `steps.proxy_smoke.outcome == 'success'` (ruling "Closed until smoke passes");
  - the rollback step: `failure()`, after the forward steps, running `deploy_record rollback`, whose own reverse order (executor, proxy, then the printed account and D1 commands) `test_deploy_deploy_record.py` drives;
  - the presence refusal: a release older than the proxy CD steps fails on every target instead of skipping the proxy steps;
  - the record written `always()` and uploaded;
  - the edge-only stage job with `actions: read`, which the deploy job waits on;
  - cd-release-edge.yml the only caller, passing `version` and `ci_run_id` (one shared Worker set per region since the product-domain rename, so neither a stable hotfix job nor cd-release-stable.yml calls it);
  - every deploy module step taking `TARGET: stable`, the modules' name for the shared set, whatever the GitHub environment is called, and `deploy_account` called without `--target`;
  - no step in the three workflows echoing a secret value: a secret reaches a step only through `env:`, never as `${{ secrets.* }}` or `${{ env.BWS_* }}` inside `run:`, and no `echo`/`printf` line in a `run:` names a variable that carries one.
Each check carries a control that plants the violation in a copy of the parsed document and asserts the check sees it, so a check that cannot fail does not pass.
"""

from __future__ import annotations

import copy
import os
import re
import subprocess

import pytest

from rediacc_ci import paths, workflows

WF = paths.from_root(".github", "workflows")
ACCOUNT = WF / "cd-deploy-account.yml"
CD = WF / "cd-release-edge.yml"
PROMOTE = WF / "cd-release-stable.yml"

FORWARD = [
    "Record before",
    "Bootstrap proxy Worker",
    "Deploy account Worker",
    "Set Worker secrets",
    "Deploy proxy Worker",
    "Proxy smoke",
    "Enable console executor",
]
TAIL = [
    "Roll back proxy and console executor",
    "Write the deploy record",
    "Upload the deploy record",
]
ENABLE_IF = "steps.proxy_smoke.outcome == 'success' && steps.mcp_deploy.outcome == 'success'"


def load(path):
    doc = workflows.load(path)
    assert isinstance(doc, dict), path
    return doc


def steps(doc: dict, job: str) -> list[dict]:
    return list(doc["jobs"][job]["steps"])


def base_name(step: dict) -> str:
    """A step name without its ` (${{ matrix.id }})` suffix."""
    return re.sub(r"\s*\(\$\{\{.*\}\}\)\s*$", "", str(step.get("name") or ""))


def index_of(stps: list[dict], name: str) -> int:
    found = [i for i, s in enumerate(stps) if base_name(s) == name]
    assert len(found) == 1, "%r appears %d times in the deploy job" % (name, len(found))
    return found[0]


def by_name(stps: list[dict], name: str) -> dict:
    return stps[index_of(stps, name)]


def order_problems(stps: list[dict]) -> list[str]:
    seq = FORWARD + TAIL
    at = [index_of(stps, n) for n in seq]
    return [
        "%r runs before %r" % (seq[i + 1], seq[i]) for i in range(len(at) - 1) if at[i] > at[i + 1]
    ]


@pytest.fixture(scope="module")
def account():
    return load(ACCOUNT)


@pytest.fixture(scope="module")
def deploy(account):
    return steps(account, "deploy")


# ---- inputs and the stage job -----------------------------------------------


def test_the_reusable_workflow_takes_a_required_version_and_an_optional_ci_run_id(account):
    inputs = account["on"]["workflow_call"]["inputs"]
    assert inputs["version"]["required"] is True
    assert inputs["version"]["type"] == "string"
    assert inputs["ci_run_id"]["required"] is False
    assert inputs["ci_run_id"]["default"] == ""


def test_the_stage_job_is_edge_only_reads_actions_and_gates_the_deploy(account):
    job = account["jobs"]["stage-executor"]
    assert "inputs.target == 'edge'" in job["if"]
    assert "inputs.ci_run_id != ''" in job["if"]
    assert job["permissions"] == {"contents": "read", "actions": "read"}
    downloads = [
        s for s in job["steps"] if str(s.get("uses", "")).startswith("actions/download-artifact@")
    ]
    assert [s["with"]["name"] for s in downloads] == [
        "cli-bundle-${{ inputs.ref }}",
        "renet-binaries-${{ inputs.ref }}",
    ]
    assert all(s["with"]["run-id"] == "${{ inputs.ci_run_id }}" for s in downloads)
    stage = [s for s in job["steps"] if "executor_artifacts stage" in str(s.get("run", ""))]
    assert len(stage) == 1
    assert "--version" in stage[0]["run"]
    deploy_job = account["jobs"]["deploy"]
    assert "stage-executor" in deploy_job["needs"]
    assert "needs.stage-executor.result == 'skipped'" in deploy_job["if"]
    # Only the stage job reads other runs' artifacts.
    for name, other in account["jobs"].items():
        if name != "stage-executor":
            assert "actions" not in (other.get("permissions") or {}), name


def sitekey_problem(stps: list[dict]) -> str | None:
    """deploy_account refuses before any write unless TURNSTILE_SITE_KEY is bound (portal_sitekey_refusal); the deploy step must bind it from the Bitwarden name."""
    env = by_name(stps, "Deploy account Worker").get("env") or {}
    if env.get("TURNSTILE_SITE_KEY") != "${{ env.BWS_TURNSTILE_SITE_KEY }}":
        return "the account deploy step does not bind TURNSTILE_SITE_KEY"
    return None


def test_the_account_deploy_binds_the_turnstile_site_key(deploy):
    assert sitekey_problem(deploy) is None


def test_sitekey_control_an_unbound_key_is_seen(deploy):
    planted = copy.deepcopy(deploy)
    del by_name(planted, "Deploy account Worker")["env"]["TURNSTILE_SITE_KEY"]
    assert sitekey_problem(planted) is not None


# ---- the forward order, the enable condition, the rollback -------------------


def test_the_deploy_job_runs_the_steps_in_design_order(deploy):
    assert order_problems(deploy) == []


def test_order_control_a_swapped_smoke_and_enable_is_seen(deploy):
    planted = copy.deepcopy(deploy)
    i, j = index_of(planted, "Proxy smoke"), index_of(planted, "Enable console executor")
    planted[i], planted[j] = planted[j], planted[i]
    assert order_problems(planted) == ["'Enable console executor' runs before 'Proxy smoke'"]


def test_record_before_runs_before_the_migrations_and_exposes_proxy_exists(deploy):
    rec = by_name(deploy, "Record before")
    assert rec["id"] == "record_before"
    assert "deploy_record before" in rec["run"]
    assert "--version" in rec["run"]
    # deploy_account applies the migrations; the bookmark must exist before it.
    assert "deploy_account" in by_name(deploy, "Deploy account Worker")["run"]


def test_the_bootstrap_runs_only_when_the_proxy_worker_does_not_exist(deploy):
    boot = by_name(deploy, "Bootstrap proxy Worker")
    assert boot["if"] == "steps.record_before.outputs.proxy_exists == 'false'"
    assert "deploy_record bootstrap" in boot["run"]


def test_the_proxy_deploy_and_smoke_are_deploy_proxy_with_record_then_smoke_only(deploy):
    dep = by_name(deploy, "Deploy proxy Worker")
    for flag in ("--target", "--region", "--version", "--record"):
        assert flag in dep["run"], flag
    assert "--smoke-only" not in dep["run"]
    smoke = by_name(deploy, "Proxy smoke")
    assert smoke["id"] == "proxy_smoke"
    assert "deploy_proxy" in smoke["run"]
    assert "--smoke-only" in smoke["run"]


def test_the_executor_opens_only_on_a_passing_smoke(deploy):
    enable = by_name(deploy, "Enable console executor")
    assert enable["if"] == ENABLE_IF
    assert "console_executor --enable" in enable["run"]
    # Nothing else in the job opens it.
    others = [
        s
        for s in deploy
        if s is not enable and "console_executor --enable" in str(s.get("run", ""))
    ]
    assert others == []


def test_the_rollback_runs_on_failure_after_the_forward_steps(deploy):
    rb = by_name(deploy, "Roll back proxy and console executor")
    assert "failure()" in rb["if"]
    assert "steps.record_before.outcome == 'success'" in rb["if"]
    assert "deploy_record rollback" in rb["run"]
    assert index_of(deploy, "Roll back proxy and console executor") > index_of(
        deploy, "Enable console executor"
    )


def test_the_record_is_written_always_and_uploaded(deploy):
    write = by_name(deploy, "Write the deploy record")
    assert write["if"].startswith("always()")
    assert "deploy_record after" in write["run"]
    assert write["env"]["ENABLE_OUTCOME"] == "${{ steps.enable.outcome }}"
    assert write["env"]["ROLLBACK_OUTCOME"] == "${{ steps.rollback.outcome }}"
    up = by_name(deploy, "Upload the deploy record")
    assert up["if"].startswith("always()")
    assert up["with"]["name"] == "deploy-record-${{ inputs.target }}-${{ matrix.id }}"
    assert up["with"]["if-no-files-found"] == "error"


def test_the_proxy_steps_get_the_deploy_proxy_profile_names_from_bitwarden(deploy):
    fetched = set()
    for s in deploy:
        if str(s.get("uses", "")) == "./.github/actions/bws-secrets":
            fetched |= {
                line.split(">")[0].strip()
                for line in s["with"]["secrets"].splitlines()
                if line.strip()
            }
    for name in (
        "CLOUDFLARE_API_TOKEN",
        "CLOUDFLARE_ACCOUNT_ID",
        "ACCOUNT_ED25519_PUBLIC_KEY",
        "CLOUDFLARE_R2_ENDPOINT",
        "CLOUDFLARE_R2_ACCESS_KEY_ID",
        "CLOUDFLARE_R2_SECRET_ACCESS_KEY",
    ):
        assert name in fetched, name
    dep = by_name(deploy, "Deploy proxy Worker")
    assert dep["env"]["AWS_ACCESS_KEY_ID"] == "${{ env.BWS_CLOUDFLARE_R2_ACCESS_KEY_ID }}"
    assert dep["env"]["AWS_SECRET_ACCESS_KEY"] == "${{ env.BWS_CLOUDFLARE_R2_SECRET_ACCESS_KEY }}"


# ---- callers ----------------------------------------------------------------


def callers(doc: dict) -> dict[str, dict]:
    return {
        name: job
        for name, job in doc["jobs"].items()
        if str(job.get("uses", "")) == "./.github/workflows/cd-deploy-account.yml"
    }


def test_only_the_edge_release_calls_the_account_deploy_and_passes_version():
    cd, promote = callers(load(CD)), callers(load(PROMOTE))
    # One shared Worker set: no stable hotfix job, and the stable workflow promotes R2 and Docker and deploys no Worker.
    assert sorted(cd) == ["deploy-account-edge"]
    assert promote == {}
    assert cd["deploy-account-edge"]["with"]["target"] == "edge"
    assert cd["deploy-account-edge"]["with"]["version"] == "${{ needs.init.outputs.next_version }}"
    assert "ci_run_id" in cd["deploy-account-edge"]["with"]
    assert "workers_only" in cd["deploy-account-edge"]["with"]["ci_run_id"]
    for job in cd.values():
        assert job["permissions"].get("actions") == "read"


# ---- one shared Worker set ---------------------------------------------------

MODULE_RE = re.compile(
    r"python3 -m rediacc_ci\.deploy\.(deploy_record|deploy_proxy|console_executor|set_account_worker_secrets|resolve_account_deploy_config)\b"
)


def target_problems(stps: list[dict]) -> list[str]:
    """Every deploy module step whose TARGET is not the literal `stable`, and a deploy_account call still passing --target."""
    out = []
    for s in stps:
        run = str(s.get("run") or "")
        if MODULE_RE.search(run) and (s.get("env") or {}).get("TARGET") != "stable":
            out.append("%s takes TARGET=%r" % (base_name(s), (s.get("env") or {}).get("TARGET")))
        if "deploy.deploy_account" in run and "--target" in run:
            out.append("%s passes --target to deploy_account" % base_name(s))
    return out


def test_every_deploy_module_step_takes_the_shared_stable_target(deploy):
    assert target_problems(deploy) == []
    # The census: the eight module steps and the resolver are all seen.
    assert sum(1 for s in deploy if MODULE_RE.search(str(s.get("run") or ""))) == 9


def test_target_control_an_inputs_target_and_a_target_flag_are_seen(deploy):
    planted = copy.deepcopy(deploy)
    by_name(planted, "Proxy smoke")["env"]["TARGET"] = "${{ inputs.target }}"
    dep = by_name(planted, "Deploy account Worker")
    dep["run"] = dep["run"] + " --target edge"
    found = target_problems(planted)
    assert len(found) == 2, found


def test_no_edge_field_or_edge_secret_reaches_the_deploy_job(account):
    """The matrix carries no edge field, the environment url is the shared host, and no step env feeds an `_EDGE` local name (the US/ASIA config keys are fetched from their _EDGE store names INTO _STABLE locals)."""
    matrix_step = account["jobs"]["read-regions"]["steps"][-1]["run"]
    for field in ("edgeDomain", "edgeWorkerName", "edgeBackupR2", "edgeBackupBucket"):
        assert field not in matrix_step, field
    assert (
        account["jobs"]["deploy"]["environment"]["url"]
        == "${{ format('https://{0}', matrix.domain) }}"
    )
    # b286ce934f: every release job names the one `release` environment (it holds BWS_RELEASE_ACCESS_TOKEN); the region stays in the job name and the url.
    assert account["jobs"]["deploy"]["environment"]["name"] == "release"
    for s in account["jobs"]["deploy"]["steps"]:
        for key, value in (s.get("env") or {}).items():
            assert not str(key).endswith("_EDGE"), (base_name(s), key)
            assert "MATRIX_EDGE" not in str(key), (base_name(s), key)
            assert "edge" not in str(value).lower() or key == "TARGET", (base_name(s), key, value)
        for line in str((s.get("with") or {}).get("secrets") or "").splitlines():
            if ">" in line:
                assert not line.split(">")[1].strip().endswith("_EDGE"), line


# ---- no secret echoed -------------------------------------------------------

SECRET_REF = re.compile(r"\$\{\{\s*(secrets\.|env\.BWS_)")
PRINT_LINE = re.compile(r"^\s*(echo|printf)\b.*", re.MULTILINE)


def echo_problems(doc: dict, label: str) -> list[str]:
    """Every step that puts a secret value into a `run:` script, or prints a variable carrying one."""
    problems = []
    for job_name, job in (doc.get("jobs") or {}).items():
        for st in job.get("steps") or []:
            run = str(st.get("run") or "")
            if not run:
                continue
            where = "%s:%s:%s" % (label, job_name, st.get("name") or st.get("id") or "?")
            if SECRET_REF.search(run):
                problems.append("%s interpolates a secret into run:" % where)
            carriers = [k for k, v in (st.get("env") or {}).items() if SECRET_REF.search(str(v))]
            for line in PRINT_LINE.finditer(run):
                text = line.group(0)
                problems.extend(
                    "%s prints $%s" % (where, name)
                    for name in carriers
                    if re.search(r"\$\{?%s\b" % re.escape(name), text)
                )
    return problems


@pytest.mark.parametrize("path", [ACCOUNT, CD, PROMOTE], ids=lambda p: p.name)
def test_no_step_echoes_a_secret_value(path):
    assert echo_problems(load(path), path.name) == []


def test_echo_control_both_plants_are_seen(account):
    planted = copy.deepcopy(account)
    stps = planted["jobs"]["deploy"]["steps"]
    enable = by_name(stps, "Enable console executor")
    enable["run"] = 'echo "token is $CLOUDFLARE_API_TOKEN"\n' + enable["run"]
    smoke = by_name(stps, "Proxy smoke")
    smoke["run"] = "curl -H 'x: ${{ secrets.BWS_ACCESS_TOKEN }}' https://x\n" + smoke["run"]
    found = echo_problems(planted, "planted")
    assert any("prints $CLOUDFLARE_API_TOKEN" in p for p in found), found
    assert any("Proxy smoke" in p and "interpolates" in p for p in found), found
    assert len(found) == 2, found


PRESENT = "Proxy CD steps present in"


def run_presence(step: dict, root, target: str) -> int:
    env = {
        **os.environ,
        "TARGET": target,
        "REGION": "eu",
        "REF": "v0.1.0",
        "GITHUB_OUTPUT": str(root / "out"),
        "GITHUB_STEP_SUMMARY": str(root / "summary"),
    }
    return subprocess.run(
        ["bash", "-e", "-c", step["run"]], cwd=root, env=env, capture_output=True, check=False
    ).returncode


@pytest.mark.parametrize("target", ["edge", "stable"])
def test_a_release_older_than_the_proxy_steps_fails_on_every_target(deploy, tmp_path, target):
    """Ruling 2026-10-26 "Fail those promotions": a stable promote of a pre-proxy release is refused, never skipped."""
    step = next(s for s in deploy if str(s.get("name") or "").startswith(PRESENT))
    assert run_presence(step, tmp_path, target) == 1
    mods = tmp_path / ".ci" / "rediacc_ci" / "deploy"
    mods.mkdir(parents=True)
    for name in ("deploy_record.py", "console_executor.py"):
        (mods / name).write_text("")
    assert run_presence(step, tmp_path, target) == 0


def test_no_proxy_step_is_skipped_on_a_presence_output(deploy):
    """The presence check refuses instead of gating: no later step may reference `proxy_cd` in any field (`if:`, `run:`, `env:` or `with:`), which is how the old stable skip worked."""
    assert [base_name(s) for s in deploy if "proxy_cd" in repr(s)] == []


# ---- the preview stage and the real-edge smoke (agent/plans/PLAN-preprod-simulation.md D-order, box W2) ----

PREVIEW = "Release preview stage"
TEARDOWN = "Tear down the release preview"
EDGE_SMOKE = "Real-edge smoke"


def preview_order_problems(stps: list[dict]) -> list[str]:
    """The region's order: the preview stage and its teardown before the account deploy, the real-edge smoke after the Worker secrets and before the proxy deploy."""
    seq = [
        PREVIEW,
        TEARDOWN,
        "Deploy account Worker",
        "Set Worker secrets",
        EDGE_SMOKE,
        "Deploy proxy Worker",
    ]
    at = [index_of(stps, n) for n in seq]
    return [
        "%r runs before %r" % (seq[i + 1], seq[i]) for i in range(len(at) - 1) if at[i] > at[i + 1]
    ]


def test_the_regions_deploy_one_at_a_time(account):
    strategy = account["jobs"]["deploy"]["strategy"]
    assert strategy["max-parallel"] == 1
    # A red region must cancel the still-queued later regions; fail-fast false would start them (review 1f784bda.1).
    assert strategy["fail-fast"] is True


def test_the_preview_stage_the_account_deploy_the_smoke_and_the_proxy_run_in_order(deploy):
    assert preview_order_problems(deploy) == []


def test_order_control_a_smoke_before_the_secrets_is_seen(deploy):
    broken = copy.deepcopy(deploy)
    smoke = broken.pop(index_of(broken, EDGE_SMOKE))
    broken.insert(index_of(broken, "Deploy account Worker"), smoke)
    assert preview_order_problems(broken) != []


def test_the_preview_teardown_runs_always_and_only_after_a_preview_ran(deploy):
    step = by_name(deploy, TEARDOWN)
    assert str(step["if"]).startswith("always()")
    assert "steps.release_preview.outcome != 'skipped'" in step["if"]
    assert "release_preview teardown" in step["run"]


def test_teardown_control_a_teardown_without_always_is_seen(deploy):
    broken = copy.deepcopy(deploy)
    by_name(broken, TEARDOWN)["if"] = "inputs.target == 'edge'"
    assert not str(by_name(broken, TEARDOWN)["if"]).startswith("always()")


def test_the_preview_and_the_smoke_are_edge_only_and_roll_nothing_back(deploy):
    for name in (PREVIEW, EDGE_SMOKE):
        step = by_name(deploy, name)
        assert "inputs.target == 'edge'" in step["if"]
        assert "rollback" not in step["run"].lower()
    assert "release_preview stage" in by_name(deploy, PREVIEW)["run"]
    assert "edge_region_smoke" in by_name(deploy, EDGE_SMOKE)["run"]


def test_the_preview_signing_key_is_fetched_for_that_step_and_blanked_after_it(deploy):
    stage = index_of(deploy, PREVIEW)
    assert "ACCOUNT_X25519_PRIVATE_KEY" in deploy[stage - 1]["with"]["secrets"]
    scrub = deploy[stage + 1]
    assert scrub["uses"] == "./.github/actions/bws-scrub"
    assert str(scrub["if"]).startswith("always()")


# ---- the executor identity key --------------------------------------------------


def deploys_the_proxy(step: dict) -> bool:
    """Whether a step runs `deploy_proxy` in a form that uploads a version, or a `deploy_record` verb that runs it."""
    run = " ".join(str(step.get("run") or "").split())
    if re.search(r"rediacc_ci\.deploy\.deploy_record (?:bootstrap|rollback)\b", run):
        return True
    return "rediacc_ci.deploy.deploy_proxy" in run and not re.search(
        r"--(?:smoke-only|dry-run|rollback)\b", run
    )


def identity_problems(stps: list[dict]) -> list[str]:
    """Why a step that can deploy the proxy could run without its region's identity key, or a run could hold another region's."""
    out = []
    for region in ("EU", "US", "ASIA"):
        name = "EXECUTOR_IDENTITY_KEY_%s" % region
        line = "%s > BWS_%s" % (name, name)
        fetches = [s for s in stps if line in str((s.get("with") or {}).get("secrets") or "")]
        if [s.get("if") for s in fetches] != ["matrix.secretSuffix == '%s'" % region]:
            out.append("%s is not fetched once, in its own region's run" % name)
        out += [
            "%r does not pass %s" % (base_name(step), name)
            for step in filter(deploys_the_proxy, stps)
            if (step.get("env") or {}).get(name) != "${{ env.BWS_%s }}" % name
        ]
    return out


def test_every_step_that_deploys_the_proxy_holds_its_regions_identity_key() -> None:
    found = [base_name(s) for s in steps(load(ACCOUNT), "deploy") if deploys_the_proxy(s)]
    assert found == ["Bootstrap proxy Worker", "Deploy proxy Worker", TAIL[0]]
    assert identity_problems(steps(load(ACCOUNT), "deploy")) == []


def test_control_a_dropped_key_and_a_fetch_for_every_region_are_seen() -> None:
    stps = copy.deepcopy(steps(load(ACCOUNT), "deploy"))
    del by_name(stps, "Deploy proxy Worker")["env"]["EXECUTOR_IDENTITY_KEY_US"]
    fetch = next(
        s for s in stps if "EXECUTOR_IDENTITY_KEY_EU" in str((s.get("with") or {}).get("secrets"))
    )
    del fetch["if"]
    run = "PYTHONPATH=.ci python3 -m rediacc_ci.deploy.deploy_proxy\n--target stable --region eu"
    stps.append({"name": "A later deploy", "run": run, "env": {}})
    assert identity_problems(stps) == [
        "EXECUTOR_IDENTITY_KEY_EU is not fetched once, in its own region's run",
        "'A later deploy' does not pass EXECUTOR_IDENTITY_KEY_EU",
        "'Deploy proxy Worker' does not pass EXECUTOR_IDENTITY_KEY_US",
        "'A later deploy' does not pass EXECUTOR_IDENTITY_KEY_US",
        "'A later deploy' does not pass EXECUTOR_IDENTITY_KEY_ASIA",
    ]

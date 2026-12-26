"""`check:ci-bws-pr-path` in both directions: each rule's planted fixture turns it red, the fixed fixture and the real tree stay green.

The module's selftest proves the evaluator and the rules on in-memory fixtures. This file adds the real tree: the CLI exits 0 on it, a copy of the real `.github/workflows` with one release-only fetch planted into a PR-reachable job exits red naming rule (i), and the shrink-only baseline refuses to absorb a new finding while it drains a fixed one.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
from typing import TYPE_CHECKING

import pytest

from rediacc_ci import paths, workflows
from rediacc_ci.quality import bws_pr_path as gate

if TYPE_CHECKING:
    import pathlib

ROOT = paths.repo_root()
CI_YML = ROOT / ".github" / "workflows" / "ci.yml"
# The plant site: review-gate's fetch block, a job reachable on every pull request. (deploy-preview was the site until
# worklist #860a0c06 paused it on pull requests; it is unreachable there now, so a plant in it would prove nothing.)
PLANT_JOB = "  review-gate:\n"
PLANT_FETCH_LINE = "            GITHUB_APP_ID > BWS_APP_ID\n"
PLANTED_NAME = "STRIPE_SECRET_KEY"
# The jobs #860a0c06 took off the pull-request path, and the gating that does it.
PREVIEW_JOBS = ("deploy-preview", "smoke-test-preview")
PREVIEW_PUSH_GATE = (
    "      github.event_name == 'push' &&\n      github.ref != 'refs/heads/main' &&\n"
)
PREVIEW_PR_GATE = "      github.event_name == 'pull_request' &&\n"


def _cli(*args: str) -> subprocess.CompletedProcess:
    env = dict(os.environ)
    env["PYTHONPATH"] = str(ROOT / ".ci")
    return subprocess.run(
        [sys.executable, "-m", "rediacc_ci.quality.bws_pr_path", *args],
        cwd=ROOT,
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )


def _real_copy(tmp: pathlib.Path) -> pathlib.Path:
    """A scratch root holding a copy of the real workflows, so chain labels and baseline ids match the tree's."""
    shutil.copytree(ROOT / ".github" / "workflows", tmp / ".github" / "workflows")
    return tmp


def _plant_in_job(text: str, job_anchor: str, line: str, extra: str) -> str:
    """`extra` inserted after the first `line` of the job that starts at `job_anchor`, so the plant lands in that job alone."""
    assert text.count(job_anchor) == 1, (
        "the job %r moved or was renamed; re-point the plant" % job_anchor
    )
    head, tail = text.split(job_anchor, 1)
    assert line in tail.split("\n  # ====", 1)[0], (
        "the plant line left %r; re-point it" % job_anchor
    )
    return head + job_anchor + tail.replace(line, line + extra, 1)


def _evaluate_copy(tmp: pathlib.Path, config: pathlib.Path | None = None) -> gate.Outcome:
    return gate.evaluate_tree(
        tmp,
        config_path=config or ROOT / gate.CONFIG_REL,
        map_path=ROOT / gate.MAP_REL,
    )


def test_selftest_passes() -> None:
    assert gate.selftest() is False


def test_fixed_fixture_is_green(tmp_path: pathlib.Path) -> None:
    res = gate.run_fixture(tmp_path, gate.FIXED_CI, gate.FIXED_STAGE, gate.FIXTURE_CONFIG)
    assert res.rc == 0, res.stderr
    assert "1 PR root(s)" in res.stdout[0]


@pytest.mark.parametrize("rule", ["i", "ii", "iii", "iv"])
def test_each_plant_is_red_and_names_only_its_rule(tmp_path: pathlib.Path, rule: str) -> None:
    ci, stage, cfg = gate.plants()[rule]
    res = gate.run_fixture(tmp_path, ci, stage, cfg)
    assert res.rc == 1, res.stdout + res.stderr
    assert gate.fired_rules(res.stderr) == {rule}, res.stderr


def test_cli_is_green_on_the_real_tree() -> None:
    r = _cli()
    assert r.returncode == 0, r.stdout + r.stderr
    line = next(ln for ln in r.stdout.splitlines() if ln.startswith("✓ bws pr path:"))
    assert "none new, none fixed" in line
    assert "reachable job(s)" in line


def test_cli_selftest_flag_is_green() -> None:
    r = _cli("--selftest")
    assert r.returncode == 0, r.stdout + r.stderr


def test_a_release_fetch_planted_into_a_real_pr_job_is_red(tmp_path: pathlib.Path) -> None:
    root = _real_copy(tmp_path)
    clean = _evaluate_copy(root)
    assert clean.rc == 0, clean.stderr
    ci = root / ".github" / "workflows" / "ci.yml"
    text = ci.read_text(encoding="utf-8")
    ci.write_text(
        _plant_in_job(
            text,
            PLANT_JOB,
            PLANT_FETCH_LINE,
            "            %s > BWS_%s\n" % (PLANTED_NAME, PLANTED_NAME),
        ),
        encoding="utf-8",
    )
    res = _evaluate_copy(root)
    assert res.rc == 1
    assert gate.fired_rules(res.stderr) == {"i"}, res.stderr
    assert PLANTED_NAME in "\n".join(res.stderr)
    assert "ci.yml:review-gate" in "\n".join(res.stderr)


def _real_scan() -> gate.Scan:
    return gate.reach(ROOT / gate.WORKFLOWS_REL, ROOT)


def test_the_preview_jobs_are_off_the_pull_request_path() -> None:
    """#860a0c06: deploy-preview and smoke-test-preview read the release-only CLOUDFLARE_API_TOKEN_PREVIEW, so no pull-request run reaches them until PLAN-openbao-migration.md OB6."""
    scan = _real_scan()
    assert len(scan.jobs) >= gate.MIN_PR_JOBS, "the walk lost its subject"
    for job in PREVIEW_JOBS:
        assert not [c for c in scan.jobs if c.endswith("ci.yml:" + job)], (
            "%s is reachable on a pull request again" % job
        )
    text = CI_YML.read_text(encoding="utf-8")
    for job in PREVIEW_JOBS:
        body = text.split("\n  %s:\n" % job, 1)[1].split("\n  # ====", 1)[0]
        assert PREVIEW_PUSH_GATE in body, "%s lost its push-only gating" % job
        assert "PLAN-openbao-migration.md OB6" in body, "%s lost the comment naming OB6" % job


def test_plan_groups_runs_on_a_pull_request_and_fetches_no_release_name() -> None:
    """#860a0c06: the plan-group judge stays on the pull-request path (ci-complete holds it hard there) on the PR-scoped GITHUB_TOKEN, with no Bitwarden fetch."""
    scan = _real_scan()
    assert [c for c in scan.jobs if c.endswith("ci.yml:plan-groups")], (
        "plan-groups no longer runs on a pull request; ci-complete would read its skip as a failure"
    )
    assert not [f for f in scan.fetches if f.chain.endswith("ci.yml:plan-groups")], [
        (f.name, f.line) for f in scan.fetches if f.chain.endswith("ci.yml:plan-groups")
    ]


def test_restoring_the_pull_request_event_on_the_preview_jobs_is_red(
    tmp_path: pathlib.Path,
) -> None:
    root = _real_copy(tmp_path)
    ci = root / ".github" / "workflows" / "ci.yml"
    text = ci.read_text(encoding="utf-8")
    assert text.count(PREVIEW_PUSH_GATE) == len(PREVIEW_JOBS), (
        "the preview gating moved; re-point PREVIEW_PUSH_GATE"
    )
    ci.write_text(text.replace(PREVIEW_PUSH_GATE, PREVIEW_PR_GATE), encoding="utf-8")
    res = _evaluate_copy(root)
    assert res.rc == 1
    err = "\n".join(res.stderr)
    assert gate.fired_rules(res.stderr) == {"i"}, err
    for job in PREVIEW_JOBS:
        assert (
            "ci.yml:%s: the step 'Fetch secrets from Bitwarden' fetches CLOUDFLARE_API_TOKEN_PREVIEW"
            % job
            in err
        ), err


def test_a_release_key_fetch_back_in_plan_groups_is_red(tmp_path: pathlib.Path) -> None:
    root = _real_copy(tmp_path)
    ci = root / ".github" / "workflows" / "ci.yml"
    text = ci.read_text(encoding="utf-8")
    checkout = "          runner-label: ubuntu-latest\n\n      - name: Judge the plan groups\n"
    fetch = (
        "          runner-label: ubuntu-latest\n\n"
        "      - name: Fetch secrets from Bitwarden\n"
        "        uses: ./.github/actions/bws-secrets\n"
        "        with:\n"
        "          access-token: ${{ secrets.BWS_ACCESS_TOKEN }}\n"
        "          secrets: |\n"
        "            GITHUB_APP_PRIVATE_KEY > BWS_GITHUB_APP_PRIVATE_KEY\n\n"
        "      - name: Judge the plan groups\n"
    )
    assert text.count(checkout) == 1, "the plan-groups steps moved; re-point the anchor"
    ci.write_text(text.replace(checkout, fetch), encoding="utf-8")
    res = _evaluate_copy(root)
    assert res.rc == 1
    err = "\n".join(res.stderr)
    assert gate.fired_rules(res.stderr) == {"i"}, err
    assert (
        "ci.yml:plan-groups: the step 'Fetch secrets from Bitwarden' fetches GITHUB_APP_PRIVATE_KEY"
        in err
    ), err


def test_an_id_token_grant_planted_into_a_real_pr_job_is_red(tmp_path: pathlib.Path) -> None:
    root = _real_copy(tmp_path)
    ci = root / ".github" / "workflows" / "ci.yml"
    text = ci.read_text(encoding="utf-8")
    anchor = "  plan-groups:\n"
    head, tail = text.split(anchor, 1)
    tail = tail.replace(
        "    permissions:\n      contents: read\n",
        "    permissions:\n      contents: read\n      id-token: write\n",
        1,
    )
    ci.write_text(head + anchor + tail, encoding="utf-8")
    res = _evaluate_copy(root)
    assert res.rc == 1
    assert gate.fired_rules(res.stderr) == {"iii"}, res.stderr


def _scratch_config(tmp: pathlib.Path) -> pathlib.Path:
    path = tmp / "bws-pr-path.json"
    shutil.copyfile(ROOT / gate.CONFIG_REL, path)
    return path


def test_write_baseline_drains_a_fixed_finding_and_adds_nothing(tmp_path: pathlib.Path) -> None:
    root = _real_copy(tmp_path / "tree")
    cfg = _scratch_config(tmp_path)
    before = json.loads(cfg.read_text(encoding="utf-8"))["baseline"]["ids"]
    stage = root / ".github" / "workflows" / "cd-stage.yml"
    text = stage.read_text(encoding="utf-8")
    # The fix simulated: the job-wide R2 and Cloudflare fetch, still baselined, guarded to push. (The first
    # drain this test simulated, the signing-key fetches, landed for real with W3's `signing` input.)
    fetch = "      - name: Fetch secrets from Bitwarden\n"
    assert text.count(fetch) == 1, "the plant site moved; re-point the cd-stage fetch anchor"
    guarded = text.replace(fetch, fetch + "        if: github.event_name == 'push'\n")
    stage.write_text(guarded, encoding="utf-8")
    red = _evaluate_copy(root, cfg)
    assert red.rc == 1, red.stderr
    assert "--write-baseline" in "\n".join(red.stderr), red.stderr
    rc = gate.write_baseline(root, config_path=cfg, map_path=ROOT / gate.MAP_REL)
    assert rc == 0
    after = json.loads(cfg.read_text(encoding="utf-8"))["baseline"]["ids"]
    assert set(after) < set(before)
    assert not set(after) - set(before), "a drain added an id"
    assert _evaluate_copy(root, cfg).rc == 0


def test_write_baseline_refuses_while_a_new_finding_exists(tmp_path: pathlib.Path) -> None:
    root = _real_copy(tmp_path / "tree")
    cfg = _scratch_config(tmp_path)
    before = cfg.read_text(encoding="utf-8")
    ci = root / ".github" / "workflows" / "ci.yml"
    ci.write_text(
        _plant_in_job(
            ci.read_text(encoding="utf-8"),
            PLANT_JOB,
            PLANT_FETCH_LINE,
            "            %s > BWS_%s\n" % (PLANTED_NAME, PLANTED_NAME),
        ),
        encoding="utf-8",
    )
    rc = gate.write_baseline(root, config_path=cfg, map_path=ROOT / gate.MAP_REL)
    assert rc == 1
    assert cfg.read_text(encoding="utf-8") == before


def test_every_store_name_is_classed_and_the_release_reasons_carry_blocker() -> None:
    doc = json.loads((ROOT / gate.CONFIG_REL).read_text(encoding="utf-8"))
    mapped = set(json.loads((ROOT / gate.MAP_REL).read_text(encoding="utf-8"))["secrets"])
    assert set(doc["names"]) == mapped
    for name, rec in doc["names"].items():
        assert rec["class"] in gate.CLASSES, name
        if rec["class"] == gate.RELEASE_ONLY:
            assert rec["reason"].startswith("BLOCKER:"), name


def test_the_signing_key_is_release_only() -> None:
    doc = json.loads((ROOT / gate.CONFIG_REL).read_text(encoding="utf-8"))
    for name in ("RELEASE_GPG_PRIVATE_KEY", "ACCOUNT_ED25519_PRIVATE_KEY", "CLOUDFLARE_API_TOKEN"):
        assert doc["names"][name]["class"] == gate.RELEASE_ONLY


RECEIPT_JOB = ".github/workflows/ci-quality.yml:quality-content-receipt"
CALLER_JOB = ".github/workflows/ci.yml:quality"


def test_the_receipt_signer_is_exempt_by_name_and_nothing_else_holds_the_grant() -> None:
    doc = json.loads((ROOT / gate.CONFIG_REL).read_text(encoding="utf-8"))
    assert set(doc["id_token_exemptions"]) == {RECEIPT_JOB, CALLER_JOB}
    res = gate.evaluate_tree(ROOT)
    assert not [f for f in res.current if f.rule == "iii"], [
        f.text for f in res.current if f.rule == "iii"
    ]


def test_an_id_token_grant_on_another_quality_job_is_not_covered_by_the_exemption(
    tmp_path: pathlib.Path,
) -> None:
    root = _real_copy(tmp_path)
    quality = root / ".github" / "workflows" / "ci-quality.yml"
    text = quality.read_text(encoding="utf-8")
    anchor = "  quality-content:\n"
    head, tail = text.split(anchor, 1)
    tail = tail.replace(
        "    permissions:\n      contents: read\n",
        "    permissions:\n      contents: read\n      id-token: write\n",
        1,
    )
    quality.write_text(head + anchor + tail, encoding="utf-8")
    res = _evaluate_copy(root)
    iii = [f for f in res.current if f.rule == "iii"]
    assert len(iii) == 1, [f.text for f in res.current]
    assert "quality-content grants" in iii[0].text


def test_the_exempt_caller_with_its_signer_stays_silent(tmp_path: pathlib.Path) -> None:
    """Control: the real caller and signer pair raises no rule (iii) finding."""
    root = _real_copy(tmp_path)
    assert not [f for f in _evaluate_copy(root).current if f.rule == "iii"]


def test_the_exempt_caller_is_reported_once_its_signer_is_gone(tmp_path: pathlib.Path) -> None:
    root = _real_copy(tmp_path)
    quality = root / ".github" / "workflows" / "ci-quality.yml"
    text = quality.read_text(encoding="utf-8")
    old = "      id-token: write\n      attestations: write\n"
    assert old in text
    quality.write_text(text.replace(old, "      attestations: write\n", 1), encoding="utf-8")
    iii = [f for f in _evaluate_copy(root).current if f.rule == "iii"]
    assert any("ci.yml:quality " in f.text for f in iii), [f.text for f in iii]


def test_the_exempt_caller_is_reported_when_its_signer_is_widened_to_write_all(
    tmp_path: pathlib.Path,
) -> None:
    root = _real_copy(tmp_path)
    quality = root / ".github" / "workflows" / "ci-quality.yml"
    text = quality.read_text(encoding="utf-8")
    old = "      id-token: write\n      attestations: write\n"
    assert old in text
    start = text.index(old)
    head = text[:start].rindex("    permissions:\n")
    quality.write_text(
        text[:head] + "    permissions: write-all\n" + text[start + len(old) :], encoding="utf-8"
    )
    iii = [f for f in _evaluate_copy(root).current if f.rule == "iii"]
    assert any("ci.yml:quality grants" in f.text for f in iii), [f.text for f in iii]


def test_a_write_all_grant_on_the_exempt_caller_is_reported(tmp_path: pathlib.Path) -> None:
    root = _real_copy(tmp_path)
    ci = root / ".github" / "workflows" / "ci.yml"
    text = ci.read_text(encoding="utf-8")
    start = text.index("\n  quality:\n")
    perm = text.index("    permissions:\n", start)
    end = text.index("    needs: [initialize]", perm)
    ci.write_text(text[:perm] + "    permissions: write-all\n" + text[end:], encoding="utf-8")
    iii = [f for f in _evaluate_copy(root).current if f.rule == "iii"]
    assert any("ci.yml:quality " in f.text and "write-all" in f.text for f in iii), [
        f.text for f in iii
    ]


def test_an_exemption_that_matches_no_grant_is_a_dead_entry(tmp_path: pathlib.Path) -> None:
    root = _real_copy(tmp_path / "tree")
    cfg = _scratch_config(tmp_path)
    doc = json.loads(cfg.read_text(encoding="utf-8"))
    doc["id_token_exemptions"][".github/workflows/ci-quality.yml:quality-gone"] = doc[
        "id_token_exemptions"
    ][RECEIPT_JOB]
    cfg.write_text(json.dumps(doc, indent=2), encoding="utf-8")
    res = _evaluate_copy(root, cfg)
    assert res.rc == 1
    assert "quality-gone in" in "\n".join(res.stderr)
    assert "matches no id-token grant" in "\n".join(res.stderr)


def test_an_exemption_reason_without_blocker_is_refused(tmp_path: pathlib.Path) -> None:
    root = _real_copy(tmp_path / "tree")
    cfg = _scratch_config(tmp_path)
    doc = json.loads(cfg.read_text(encoding="utf-8"))
    doc["id_token_exemptions"][RECEIPT_JOB] = "the signer holds it"
    cfg.write_text(json.dumps(doc, indent=2), encoding="utf-8")
    res = _evaluate_copy(root, cfg)
    assert res.rc == 1
    assert "must be a string starting with 'BLOCKER:'" in "\n".join(res.stderr)


SAME_REPO_REASON = "read-only listing token (operator ruling ASKED:2026-11-29T09:59Z)"


def _same_repo_run(tmp: pathlib.Path, guard: str, reason: str = SAME_REPO_REASON) -> gate.Outcome:
    """FIXED_CI plus a job fetching a same-repo name behind GUARD (an `if:` line, or none)."""
    ci = gate.FIXED_CI + (
        "  inventory:\n"
        "    runs-on: ubuntu-latest\n"
        "    steps:\n"
        "      - name: Fetch the inventory token\n"
        + guard
        + "        uses: ./.github/actions/bws-secrets\n"
        "        with:\n"
        "          access-token: ${{ secrets.BWS_ACCESS_TOKEN }}\n"
        "          secrets: |\n"
        "            INVENTORY_TOKEN > BWS_INVENTORY_TOKEN\n"
    )
    cfg = json.loads(json.dumps(gate.FIXTURE_CONFIG))
    cfg["names"]["INVENTORY_TOKEN"] = {
        "class": gate.SAME_REPO,
        "reason": reason,
    }
    wf = tmp / "workflows"
    wf.mkdir(parents=True, exist_ok=True)
    (wf / "ci.yml").write_text(ci, encoding="utf-8")
    (wf / "stage.yml").write_text(gate.FIXED_STAGE, encoding="utf-8")
    (tmp / "config.json").write_text(json.dumps(cfg), encoding="utf-8")
    fmap = json.loads(json.dumps(gate.FIXTURE_MAP))
    fmap["secrets"]["INVENTORY_TOKEN"] = {"id": "0"}
    (tmp / "map.json").write_text(json.dumps(fmap), encoding="utf-8")
    return gate.evaluate_tree(
        tmp, workflow_dir=wf, config_path=tmp / "config.json", map_path=tmp / "map.json", min_jobs=1
    )


SAME_REPO_GUARD = (
    "        if: github.event_name != 'pull_request' || "
    "github.event.pull_request.head.repo.full_name == github.repository\n"
)


def test_a_same_repo_name_behind_the_same_repo_guard_is_green(tmp_path: pathlib.Path) -> None:
    res = _same_repo_run(tmp_path, SAME_REPO_GUARD)
    assert res.rc == 0, res.stderr


@pytest.mark.parametrize(
    "reason",
    [
        "ASKED:x",
        "operator ruling ASKED: yes",
        "ASKED:2026-11-29",
        "ASKED:2026-13-45T99:99Z",
        "ASKED:2026-11-29T09:59Zjunk",
    ],
)
def test_a_same_repo_reason_without_an_iso_minute_is_refused(
    tmp_path: pathlib.Path, reason: str
) -> None:
    """Review e2d7770b.3: the reason must carry `ASKED:<ISO minute>Z`, not just the word."""
    res = _same_repo_run(tmp_path, SAME_REPO_GUARD, reason)
    assert res.rc == 1
    assert "ASKED:<ISO minute>Z" in "\n".join(res.stderr)


def test_a_same_repo_name_with_no_guard_is_red_for_a_fork(tmp_path: pathlib.Path) -> None:
    res = _same_repo_run(tmp_path, "")
    assert res.rc == 1
    assert "same-repo" in "\n".join(res.stderr)


def test_a_same_repo_name_guarded_on_something_else_is_red_for_a_fork(
    tmp_path: pathlib.Path,
) -> None:
    res = _same_repo_run(tmp_path, "        if: github.actor != 'nobody'\n")
    assert res.rc == 1


def test_a_same_repo_reason_must_cite_the_ruling(tmp_path: pathlib.Path) -> None:
    cfg = tmp_path / "c.json"
    cfg.write_text(
        json.dumps(
            {
                "names": {
                    "X": {"class": gate.SAME_REPO, "reason": "a read-only token for listing things"}
                },
                "baseline": {"ids": []},
            }
        ),
        encoding="utf-8",
    )
    assert any("ASKED" in p for p in gate.load_config(cfg, "c.json").problems)


def test_the_inventory_token_is_same_repo_classed_on_the_real_tree() -> None:
    names = json.loads((ROOT / gate.CONFIG_REL).read_text(encoding="utf-8"))["names"]
    assert names["CLOUDFLARE_INVENTORY_TOKEN"]["class"] == gate.SAME_REPO


RELEASE_TOKEN = "BWS_RELEASE_ACCESS_TOKEN"
# Operator ruling ASKED:2026-12-08T16:53Z: edge release jobs name `release` (main only), stable and Enterprise release jobs `release-stable` (main only, a required reviewer).
RELEASE_JOBS = {
    "cd-deploy-worker.yml": {"deploy": "release"},
    "cd-deploy-account.yml": {"build": "release", "stage-executor": "release", "deploy": "release"},
    "cd-release-edge.yml": {
        "init": "release",
        "publish": "release",
        "tag-and-release": "release",
        "edge-record": "release",
    },
    "cd-release-stable.yml": {"promote": "release-stable", "verify-stable": "release-stable"},
    "cd-enterprise-release.yml": {"release": "release-stable"},
}


def test_the_release_token_is_named_by_its_secret() -> None:
    assert gate.RELEASE_CRED_NAME == RELEASE_TOKEN
    assert gate.RELEASE_ENVIRONMENTS == ("release", "release-stable")


def test_the_fixed_fixture_counts_its_release_token_reader(tmp_path: pathlib.Path) -> None:
    res = gate.run_fixture(tmp_path, gate.FIXED_CI, gate.FIXED_STAGE, gate.FIXTURE_CONFIG)
    assert res.rc == 0, res.stderr
    assert (
        "1 job(s) read %s, each under environment release or release-stable" % RELEASE_TOKEN
        in res.stdout[0]
    )


def test_a_release_token_reader_without_the_environment_is_red(tmp_path: pathlib.Path) -> None:
    ci, stage, cfg = gate.plants()["iv"]
    res = gate.run_fixture(tmp_path, ci, stage, cfg)
    assert res.rc == 1
    err = "\n".join(res.stderr)
    assert RELEASE_TOKEN in err
    assert "ci.yml:release" in err
    assert "environment: release" in err


@pytest.mark.parametrize(
    "env", ["edge", "edge-eu", "production", "release-canary", "${{ inputs.target }}"]
)
def test_a_release_token_reader_under_another_environment_is_red(
    tmp_path: pathlib.Path, env: str
) -> None:
    ci = gate.FIXED_CI.replace("    environment: release\n", "    environment: %s\n" % env)
    assert ci != gate.FIXED_CI
    res = gate.run_fixture(tmp_path, ci, gate.FIXED_STAGE, gate.FIXTURE_CONFIG)
    assert res.rc == 1
    assert gate.fired_rules(res.stderr) == {"iv"}, res.stderr


@pytest.mark.parametrize("env", ["release", "release-stable"])
def test_the_mapping_form_of_either_environment_is_accepted(
    tmp_path: pathlib.Path, env: str
) -> None:
    ci = gate.FIXED_CI.replace(
        "    environment: release\n",
        "    environment:\n      name: %s\n      url: https://example.invalid\n" % env,
    )
    res = gate.run_fixture(tmp_path, ci, gate.FIXED_STAGE, gate.FIXTURE_CONFIG)
    assert res.rc == 0, res.stderr


def test_the_scalar_release_stable_environment_is_accepted(tmp_path: pathlib.Path) -> None:
    ci = gate.FIXED_CI.replace("    environment: release\n", "    environment: release-stable\n")
    res = gate.run_fixture(tmp_path, ci, gate.FIXED_STAGE, gate.FIXTURE_CONFIG)
    assert res.rc == 0, res.stderr


def test_a_reader_in_a_job_no_pull_request_reaches_is_still_red(tmp_path: pathlib.Path) -> None:
    """Rule (iv) is about the job's own shape, not PR reachability: the release jobs are push-only."""
    ci, stage, cfg = gate.plants()["iv"]
    assert "github.event_name == 'push'" in ci
    res = gate.run_fixture(tmp_path, ci, stage, cfg)
    assert res.rc == 1


def test_the_real_tree_reads_the_release_token_only_under_the_environment() -> None:
    """Rule (iv) alone on the real workflows: no problem, and one compliant reader per release job of the ruling."""
    problems, readers = gate.rule_iv(ROOT / gate.WORKFLOWS_REL, ROOT)
    assert problems == []
    assert readers == sum(len(jobs) for jobs in RELEASE_JOBS.values())


@pytest.mark.parametrize("name", sorted(RELEASE_JOBS))
def test_each_release_job_names_its_environment_and_reads_the_release_token(name: str) -> None:
    """The release workflows read only the release token, each job under the environment the ruling gives it; a `workflow_call` declares no token, since an environment secret cannot pass through a call."""
    doc = workflows.parse((ROOT / ".github" / "workflows" / name).read_text(encoding="utf-8"))
    text = json.dumps(doc, default=str)
    assert "secrets.BWS_ACCESS_TOKEN" not in text, name
    on = doc.get("on") or doc.get(True) or {}
    call = on.get("workflow_call") if isinstance(on, dict) else None
    assert not (isinstance(call, dict) and call.get("secrets")), name
    for job_id, body in doc["jobs"].items():
        reads = RELEASE_TOKEN in json.dumps(body, default=str)
        want = RELEASE_JOBS[name].get(job_id)
        assert reads == (want is not None), (name, job_id)
        if want is not None:
            assert gate._environment_name(body) == want, (name, job_id)


def test_the_edge_caller_passes_no_token_to_the_deploy_workflows() -> None:
    doc = workflows.parse(
        (ROOT / ".github" / "workflows" / "cd-release-edge.yml").read_text(encoding="utf-8")
    )
    for job_id in ("deploy-marketing-edge", "deploy-account-edge"):
        assert "secrets" not in doc["jobs"][job_id], job_id


def test_the_environment_dropped_from_a_real_release_job_is_red(tmp_path: pathlib.Path) -> None:
    """Judged on the rule (iv) lines alone, so a rule (i) finding elsewhere in the tree cannot mask or fake it."""
    root = _real_copy(tmp_path)
    assert "rule (iv)" not in "\n".join(_evaluate_copy(root).stderr)
    wf = root / ".github" / "workflows" / "cd-release-stable.yml"
    text = wf.read_text(encoding="utf-8")
    anchor = "    environment: release-stable\n"
    assert text.count(anchor) >= 1
    wf.write_text(text.replace(anchor, "", 1), encoding="utf-8")
    res = _evaluate_copy(root)
    assert res.rc == 1
    iv = [line for line in res.stderr if "rule (iv)" in line]
    assert len(iv) == 1, res.stderr
    assert "cd-release-stable.yml:promote" in iv[0], res.stderr


def test_a_token_pass_through_planted_into_the_real_edge_caller_is_red(
    tmp_path: pathlib.Path,
) -> None:
    root = _real_copy(tmp_path)
    wf = root / ".github" / "workflows" / "cd-release-edge.yml"
    text = wf.read_text(encoding="utf-8")
    anchor = "    uses: ./.github/workflows/cd-deploy-worker.yml\n"
    assert text.count(anchor) == 1
    wf.write_text(
        text.replace(
            anchor,
            anchor
            + "    secrets:\n      BWS_RELEASE_ACCESS_TOKEN: ${{ secrets.%s }}\n" % RELEASE_TOKEN,
        ),
        encoding="utf-8",
    )
    res = _evaluate_copy(root)
    assert res.rc == 1
    iv = [line for line in res.stderr if "rule (iv)" in line]
    assert len(iv) == 1, res.stderr
    assert "cd-release-edge.yml:deploy-marketing-edge" in iv[0], res.stderr


def _iv_dir(tmp: pathlib.Path, name: str, text: str) -> pathlib.Path:
    wf = tmp / "wf"
    wf.mkdir()
    (wf / name).write_text(text, encoding="utf-8")
    return wf


_IV_JOB = "on: push\njobs:\n  j:\n    runs-on: ubuntu-latest\n%s    steps:\n      - run: %s\n"


def test_rule_iv_inspects_a_yaml_suffixed_workflow(tmp_path: pathlib.Path) -> None:
    wf = _iv_dir(tmp_path, "w.yaml", _IV_JOB % ("", "echo ${{ secrets.%s }}" % RELEASE_TOKEN))
    problems, _ = gate.rule_iv(wf, tmp_path)
    assert any("w.yaml:j" in p and RELEASE_TOKEN in p for p in problems), problems


@pytest.mark.parametrize("env", ["release", "release-stable"])
def test_rule_iv_counts_a_yaml_suffixed_compliant_reader(tmp_path: pathlib.Path, env: str) -> None:
    wf = _iv_dir(
        tmp_path,
        "w.yaml",
        _IV_JOB % ("    environment: %s\n" % env, "echo ${{ secrets.%s }}" % RELEASE_TOKEN),
    )
    assert gate.rule_iv(wf, tmp_path) == ([], 1)


def test_rule_iv_refuses_a_reader_that_dumps_every_secret(tmp_path: pathlib.Path) -> None:
    wf = _iv_dir(tmp_path, "w.yml", _IV_JOB % ("", "echo '${{ toJSON(secrets) }}'"))
    problems, _ = gate.rule_iv(wf, tmp_path)
    assert any("w.yml:j" in p and "environment: release" in p for p in problems), problems


def test_rule_iv_refuses_a_workflow_call_declaring_the_token(tmp_path: pathlib.Path) -> None:
    """An environment secret cannot pass through `workflow_call`, so a declared one is a pass-through that reads nothing."""
    text = (
        "on:\n  workflow_call:\n    secrets:\n      %s:\n        required: true\n" % RELEASE_TOKEN
        + "jobs:\n  j:\n    runs-on: ubuntu-latest\n    environment: release\n    steps:\n      - run: echo ok\n"
    )
    problems, _ = gate.rule_iv(_iv_dir(tmp_path, "w.yml", text), tmp_path)
    assert any("outside any job" in p for p in problems), problems


def test_rule_iv_is_silent_for_a_job_that_reads_no_token(tmp_path: pathlib.Path) -> None:
    wf = _iv_dir(
        tmp_path, "w.yml", _IV_JOB % ("", "echo ${{ secrets.OTHER }} ${{ toJSON(github) }}")
    )
    assert gate.rule_iv(wf, tmp_path) == ([], 0)


def test_the_old_token_name_no_longer_counts_as_the_release_token(tmp_path: pathlib.Path) -> None:
    wf = _iv_dir(tmp_path, "w.yml", _IV_JOB % ("", "echo ${{ secrets.BWS_RELEASE_TOKEN }}"))
    assert gate.rule_iv(wf, tmp_path) == ([], 0)

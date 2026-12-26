"""`rediacc_ci.release.local`: the release table's invariants, the dry run, the secret boundary and the launch form.

Nothing here publishes. The table tests read `STEPS` and `plan()` only. The dry-run and executor tests inject the runner, the gates and the internal rows, so no child touches a registry, R2 or GitHub. The canary test runs real `bws_env exec` children against a fake `bws` and proves a value reaches the child while never reaching this module's streams. The launch-form test runs the package.json script through `sh` and asks `release_run` itself whether the process it started is admissible.
"""

from __future__ import annotations

import contextlib
import dataclasses
import hashlib
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import textwrap
import types
import typing

import pytest

from rediacc_ci import paths
from rediacc_ci.release import cache_prune, local
from rediacc_ci.security import ci_workflow_invariants as inv

ROOT = paths.repo_root()
REGIONS = list(local.read_regions(ROOT))
EDGE = local.plan(REGIONS)
WORKERS = local.plan(REGIONS, workers_only=True)
SCRIPT = (
    'PYTHONPATH="$PWD/.ci" PYTHONPYCACHEPREFIX=/dev/null /usr/bin/python3 -P -s -m '
    "rediacc_ci.release.local"
)


def no_prereqs(workers_only: bool) -> list[str]:
    del workers_only
    return []


def stub_release_run(root: pathlib.Path) -> type:
    del root
    return StubReleaseRun


def ok_row(step: local.Step, run: local.Run) -> int:
    del step, run
    return 0


def ids(steps: list[local.Step]) -> list[str]:
    return [s.id for s in steps]


# --------------------------------------------------------------------------- STEPS invariants


TAG_UNIT = ["tag-create", "tag-record", "tag-push"]


def test_the_sentinel_is_immediately_followed_by_the_tag() -> None:
    order = ids(EDGE)
    seal = order.index("seal")
    assert order[seal + 1 : seal + 4] == TAG_UNIT


def test_the_seal_and_the_tag_cannot_fail_and_every_later_failable_step_follows_the_tag() -> None:
    order = ids(EDGE)
    seal, tag = order.index("seal"), order.index("tag-push")
    for i, step in enumerate(EDGE):
        if i > seal and step.can_fail:
            assert i > tag, "%s can fail between the seal and the tag" % step.id
    assert [s.id for s in EDGE if not s.can_fail] == ["seal", *TAG_UNIT]


def test_the_tag_is_created_recorded_then_pushed_by_its_object_id() -> None:
    order = ids(EDGE)
    create, record, push = (EDGE[order.index(i)] for i in TAG_UNIT)
    assert "--create-only" in create.argv[-1]
    assert create.capture == "tag_oid"
    assert record.kind == "tag-record"
    assert push.argv[push.argv.index("--push-oid") + 1] == "{tag_oid}"
    assert "rediacc_ci.release.tag" in push.argv


def test_the_release_order_gate_holds_on_the_real_table() -> None:
    findings, shape = inv.analyse_local_steps(local.STEPS)
    assert findings == []
    assert shape["tag"] == TAG_UNIT


def test_the_cli_publish_comes_before_every_account_deploy() -> None:
    order = ids(EDGE)
    deploys = [i for i, s in enumerate(order) if s.startswith("account-deploy-")]
    assert len(deploys) == len(REGIONS)
    for publish in ("upload-cli-r2", "assert-r2-sentinel", "seal", "tag-push"):
        assert all(order.index(publish) < i for i in deploys), publish


def test_every_account_deploy_is_behind_its_order_check_and_bracketed_by_records() -> None:
    for steps in (EDGE, WORKERS):
        order = ids(steps)
        for i, step_id in enumerate(order):
            if not step_id.startswith("account-deploy-"):
                continue
            region = step_id[len("account-deploy-") :]
            assert order.index("order-%s" % region) < i
            assert order.index("record-before-%s" % region) < i
            after = steps[order.index("record-after-%s" % region)]
            assert after.always
            assert after.arm == "record-before-%s" % region
            assert "--sink" in after.argv
            assert "r2" in after.argv
            order_step = steps[order.index("order-%s" % region)]
            assert order_step.argv[:3] == ("python3", "-m", "rediacc_ci.release.order")


def test_every_account_deploy_follows_its_regions_signer() -> None:
    """Finding fc8ad2fd: every account config binds LICENSE_SIGNER to `signer-<region>`, and Cloudflare refuses the account deploy with error 10143 while it is missing. As on bench (`deploy_bench._ensure_signers`): the control database, then the signer under the deploy-signer profile, before the account deploy, in a release and in a workers-only run alike."""
    for steps in (EDGE, WORKERS):
        order = ids(steps)
        deps = order.index("signer-worker-deps")
        assert steps[deps].cwd == "clone:workers/signer"
        for region in REGIONS:
            control = steps[order.index("control-db-%s" % region)]
            signer = steps[order.index("signer-deploy-%s" % region)]
            deploy = order.index("account-deploy-%s" % region)
            assert deps < order.index(control.id) < order.index(signer.id) < deploy
            assert control.argv == (
                "python3",
                "-m",
                "rediacc_ci.enterprise.control_db",
                "ensure",
                "--region",
                region,
            )
            assert signer.argv[:5] == (
                "python3",
                "-m",
                "rediacc_ci.deploy.deploy_signer",
                "--target",
                region,
            )
            assert control.profiles == signer.profiles == ("deploy-signer",)


def test_the_dry_run_names_the_signer_rows(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(local, "prereq_refusals", no_prereqs)
    rc = local.main(
        ["--channel", "edge", "--dry-run"], runner=FakeRunner(VERSION_ANSWERS), gates=_gates([])
    )
    out = capsys.readouterr().out
    assert rc == 0
    for region in REGIONS:
        for step_id in ("control-db-%s" % region, "signer-deploy-%s" % region):
            assert re.search(
                r"^  \[deploy\] %s  profile=deploy-signer" % re.escape(step_id), out, re.MULTILINE
            ), step_id


def test_the_lock_is_judged_again_before_the_first_stage_write_and_right_before_the_seal() -> None:
    order = ids(EDGE)
    first_stage = next(i for i, s in enumerate(EDGE) if s.section == "stage")
    assert order[first_stage] == "lock-check-stage"
    assert order[order.index("seal") - 1] == "lock-check-seal"
    for step_id in ("lock-check-stage", "lock-check-seal"):
        step = EDGE[order.index(step_id)]
        assert step.profiles == ("r2-artifacts",)
        assert step.argv[2:4] == (local.SELF, "_lock-check")
    # Every write that publishes (a channel retag, an R2 upload, the seal) comes after the first recheck.
    for step_id in ("retag-renet", "upload-cli-r2", "upload-repos-r2", "seal"):
        assert order.index(step_id) > order.index("lock-check-stage")


def test_provenance_signs_before_anything_is_uploaded_and_rides_the_release() -> None:
    order = ids(EDGE)
    step = EDGE[order.index("provenance")]
    assert step.profiles == ("release-local",)
    assert order.index("linux-packages") < order.index("provenance") < order.index("upload-cli-r2")
    assert order.index("provenance") < order.index("github-release")


def test_the_third_party_source_mirror_follows_the_cli_upload_under_the_r2_profile() -> None:
    """PLAN-release-credits-compliance M2: the written offer names the mirror, so it is published by the release that conveys the binaries."""
    order = ids(EDGE)
    step = EDGE[order.index("mirror-third-party-src")]
    assert order.index("upload-cli-r2") < order.index("mirror-third-party-src")
    assert order.index("mirror-third-party-src") < order.index("seal")
    assert step.profiles == ("r2-artifacts",)
    assert step.section == "stage"
    assert step.argv == ("python3", "-m", "rediacc_ci.deploy.mirror_third_party_src")
    assert "mirror-third-party-src" not in ids(WORKERS)


def test_the_release_notes_are_uploaded_before_any_deploy_and_feed_the_release_body() -> None:
    """PLAN-release-notes D8: one computation, uploaded to cli/v<V>/ before a Worker deploy, rendered into the Release from the same file."""
    order = ids(EDGE)
    notes = EDGE[order.index("release-notes")]
    release = EDGE[order.index("github-release")]
    first_deploy = next(i for i, s in enumerate(EDGE) if s.section == "deploy")
    assert order.index("release-notes") < first_deploy
    assert notes.profiles == ("r2-artifacts",)
    assert notes.gh_env == ("GH_TOKEN",)
    path = notes.argv[notes.argv.index("--write-notes-json") + 1]
    assert "--upload-notes" in notes.argv
    assert dict(release.env)["RELEASE_NOTES_JSON"] == path
    assert dict(release.env)["GITHUB_SHA"] == "{sha}"


@pytest.mark.parametrize("steps", [EDGE, WORKERS], ids=["edge", "workers"])
def test_sections_run_in_the_declared_order(steps: list[local.Step]) -> None:
    ranks = [local.SECTIONS.index(s.section) for s in steps]
    assert ranks == sorted(ranks)
    assert steps[-1].id == "release-record"
    assert steps[-1].always


def test_the_gates_and_the_release_run_record_precede_every_build_and_publish() -> None:
    order = ids(EDGE)
    first_build = next(i for i, s in enumerate(EDGE) if s.section == "builds")
    assert order.index("gates") < order.index("release-run") < first_build


def test_workers_only_builds_seals_and_publishes_nothing() -> None:
    sections = {s.section for s in WORKERS}
    assert not sections & {"assist", "stage", "seal", "publish", "release"}
    assert ids(WORKERS)[0] == "channel-version"
    one = local.plan(["eu"], workers_only=True)
    assert not any(s.id.endswith(("-us", "-asia")) for s in one)


@pytest.mark.parametrize("steps", [EDGE, WORKERS], ids=["release", "workers-only"])
def test_the_legal_entity_is_verified_before_the_packages_build(steps: list[local.Step]) -> None:
    """PLAN-terms-acceptance Design 1: no release or Worker deploy goes out while the committed entity projection trails the vault, so `legal-entity-verify` runs under the `legal-entity` profile before `packages`, on `--workers-only` too."""
    order = ids(steps)
    assert "legal-entity-verify" in order
    assert order.index("legal-entity-verify") < order.index("packages")
    step = next(s for s in steps if s.id == "legal-entity-verify")
    assert step.section == "builds"
    assert step.profiles == ("legal-entity",)
    assert step.argv[-2:] == ("rediacc_ci.legal.entity", "verify")
    ctx = local.Context(version="9.9.9", sha="a" * 40, channel="edge", outcomes={})
    argv = local.child_argv(step, ctx)
    assert argv[:6] == [
        "python3",
        "-m",
        "rediacc_ci.core.bws_env",
        "exec",
        "--profile",
        "legal-entity",
    ]


def test_every_module_and_profile_named_exists() -> None:
    supply = json.loads((ROOT / ".ci/config/secret-supply.json").read_text(encoding="utf-8"))[
        "consumers"
    ]
    vault = (ROOT / ".ci/config/bws-secret-map.json").read_text(encoding="utf-8")
    for step in local.STEPS:
        for profile in step.profiles:
            assert profile in supply, "%s names unknown profile %s" % (step.id, profile)
        for spec in step.binds:
            store, local_name = (p.strip() for p in spec.split(">", 1))
            assert '"%s"' % store in vault, "%s binds %s, not in the vault map" % (step.id, store)
            assert local_name
        words = list(step.argv)
        for i, word in enumerate(words[:-1]):
            if word == "-m" and words[i + 1].startswith("rediacc_ci."):
                module = ROOT / ".ci" / (words[i + 1].replace(".", "/") + ".py")
                assert module.is_file(), "%s runs missing module %s" % (step.id, words[i + 1])
        for word in words:
            for found in re.findall(r"-m (rediacc_ci\.[a-z_.]+)", word):
                assert (ROOT / ".ci" / (found.replace(".", "/") + ".py")).is_file(), found


def test_a_credentialed_step_runs_under_bws_env_exec_and_holds_no_value_itself() -> None:
    ctx = local.Context(version="9.9.9", sha="a" * 40, channel="edge", outcomes={})
    for step in EDGE:
        argv = local.child_argv(step, ctx)
        if step.profiles:
            assert argv[:4] == ["python3", "-m", "rediacc_ci.core.bws_env", "exec"], step.id
        if step.binds or step.gh_env:
            assert argv[argv.index(local.SELF) - 1 : argv.index(local.SELF) + 2] == [
                "-m",
                local.SELF,
                "_bind",
            ]


def test_the_www_secrets_bind_the_eu_ses_pair_under_the_unsuffixed_names() -> None:
    step = next(s for s in EDGE if s.id == "www-secrets")
    assert "AWS_SES_ACCESS_KEY_ID_EU > AWS_SES_ACCESS_KEY_ID" in step.binds
    assert "AWS_SES_SECRET_ACCESS_KEY_EU > AWS_SES_SECRET_ACCESS_KEY" in step.binds
    assert not [b for b in step.binds if "STRIPE" in b], "the www Worker takes no Stripe secret"


def test_the_www_steps_deploy_and_bind_the_worker_the_wrangler_config_names() -> None:
    deploy = next(s for s in EDGE if s.id == "www-deploy")
    secrets = next(s for s in EDGE if s.id == "www-secrets")
    assert "rediacc_ci.deploy.deploy_www" in deploy.argv
    assert "rediacc_ci.deploy.set_www_worker_secrets" in secrets.argv
    config = (pathlib.Path(__file__).resolve().parents[3] / "workers/www/wrangler.toml").read_text()
    name = re.search(r'^name = "([^"]+)"', config, re.MULTILINE)
    assert name
    assert dict(secrets.env)["WORKER_NAME"] == name.group(1)


def test_the_www_pages_build_binds_the_turnstile_site_key_through_a_keyed_profile() -> None:
    """Seven www forms read PUBLIC_TURNSTILE_SITE_KEY at build time; a keyless build refused every visitor (2026-11-12)."""
    pages = next(s for s in EDGE if s.id == "www-pages")
    deploy = next(s for s in EDGE if s.id == "www-deploy")
    assert "TURNSTILE_SITE_KEY > PUBLIC_TURNSTILE_SITE_KEY" in pages.binds
    assert "deploy-workers" in pages.profiles
    assert "GITHUB_TOKEN" in pages.gh_env
    assert "deploy-workers" in deploy.profiles, "deploy_www's keyless-dist refusal needs the key"
    argv = local.child_argv(pages, local.Context(version="1.2.3", media_origin="https://m"))
    assert argv[:4] == ["python3", "-m", "rediacc_ci.core.bws_env", "exec"]
    spec_at = argv.index("--spec")
    assert argv[spec_at : spec_at + 2] == [
        "--spec",
        "TURNSTILE_SITE_KEY > PUBLIC_TURNSTILE_SITE_KEY",
    ]


def test_an_empty_turnstile_site_key_refuses_the_www_bind() -> None:
    env = {
        "REDIACC_BWS_PROFILES": "deploy-workers",
        "TURNSTILE_SITE_KEY": "",
    }
    (why,) = [
        line
        for line in local.bind_refusals(["TURNSTILE_SITE_KEY > PUBLIC_TURNSTILE_SITE_KEY"], env)
        if "TURNSTILE_SITE_KEY" in line
    ]
    assert "empty" in why
    env["TURNSTILE_SITE_KEY"] = "0x4AAAAAAAfixturefixture"
    assert local.bind_refusals(["TURNSTILE_SITE_KEY > PUBLIC_TURNSTILE_SITE_KEY"], env) == []


def test_every_push_uses_the_session_github_token() -> None:
    order = ids(EDGE)
    cred = EDGE[order.index("clone-credential")]
    assert "gh auth git-credential" in cred.argv[-1]
    assert order.index("clone-credential") < order.index("tag-push")
    for step_id, name in (
        ("tag-submodules", "GITHUB_PAT"),
        ("homebrew", "GITHUB_PAT"),
        ("github-release", "GH_TOKEN"),
    ):
        assert name in EDGE[order.index(step_id)].gh_env, step_id
    assert not any("app-token" in " ".join(s.argv) for s in local.STEPS)


# --------------------------------------------------------------------------- the dry run


class FakeRunner:
    def __init__(self, answers: dict[str, str] | None = None) -> None:
        self.calls: list[list[str]] = []
        self.answers = answers or {}

    def __call__(
        self, argv: list[str], cwd: pathlib.Path, env: dict[str, str], capture: bool
    ) -> tuple[int, str]:
        del cwd, env, capture
        self.calls.append(argv)
        joined = " ".join(argv)
        for needle, answer in self.answers.items():
            if needle in joined:
                return 0, answer
        return 0, ""


VERSION_ANSWERS = {"detect_bump_type": "patch", "resolve_version": "9.9.9"}


def _gates(refusals: list[str]):
    def gates(root, version, ctx):
        del root, ctx
        assert version == "9.9.9"
        return local.GateResult(
            list(refusals), ["local-gates: clone: not judged under --dry-run"], unjudged=1
        )

    return gates


def test_the_dry_run_prints_every_step_with_profiles_and_names_the_refusals(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(local, "prereq_refusals", no_prereqs)
    runner = FakeRunner(VERSION_ANSWERS)
    before = (
        sorted((ROOT / local.CLONE_REL).glob("out-*")) if (ROOT / local.CLONE_REL).is_dir() else []
    )
    rc = local.main(
        ["--channel", "edge", "--dry-run"],
        runner=runner,
        gates=_gates(
            [
                "local-gates: ci-quick: no receipt",
                "local-gates: origin-main: HEAD is not origin/main",
            ]
        ),
    )
    out = capsys.readouterr().out
    assert rc == 1
    lines = out.splitlines()
    assert lines[0].startswith("release:local --channel edge (dry run)")
    assert "version: 9.9.9 (bump patch)" in lines
    assert "  local-gates: ci-quick: no receipt" in lines
    assert "steps (%d):" % len(EDGE) in lines
    for step in EDGE:
        assert re.search(
            r"^  \[%s\] %s  profile=" % (step.section, re.escape(step.id)), out, re.MULTILINE
        ), step.id
    assert lines[-1] == "refused: 2 refusal(s): ci-quick, origin-main"
    # Only the two read-only version rows and the read-only legal notice check ran; nothing else was started and no run directory was made.
    assert [c[2] for c in runner.calls] == [
        "rediacc_ci.version.detect_bump_type",
        "rediacc_ci.version.resolve_version",
        "rediacc_ci.release.legal_notice",
    ]
    after = (
        sorted((ROOT / local.CLONE_REL).glob("out-*")) if (ROOT / local.CLONE_REL).is_dir() else []
    )
    assert after == before
    # Key names are printed for the profiles, never a value.
    assert "  release-local: ACCOUNT_ED25519_PUBLIC_KEY " in out


def test_a_green_dry_run_exits_zero(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(local, "prereq_refusals", no_prereqs)
    rc = local.main(
        ["--channel", "edge", "--dry-run"], runner=FakeRunner(VERSION_ANSWERS), gates=_gates([])
    )
    out = capsys.readouterr().out
    assert rc == 0
    assert out.splitlines()[-1].startswith("admitted: every judged gate passes (1 not judged")


def test_an_undated_legal_change_refuses_the_release_and_only_notes_the_dry_run(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """The dates are written on the release day, so until then only a real release may be red for them."""
    monkeypatch.setattr(local, "prereq_refusals", no_prereqs)
    base = FakeRunner(VERSION_ANSWERS)

    def runner(
        argv: list[str], cwd: pathlib.Path, env: dict[str, str], capture: bool
    ) -> tuple[int, str]:
        rc, out = base(argv, cwd, env, capture)
        return (1, "") if "rediacc_ci.release.legal_notice" in argv else (rc, out)

    rc = local.main(["--channel", "edge", "--dry-run"], runner=runner, gates=_gates([]))
    out = capsys.readouterr().out
    assert "rediacc_ci.release.legal_notice" in [c[2] for c in base.calls]
    assert "  legal-notice: the real run is refused until this passes (see above)" in out
    assert (rc, out.splitlines()[-1][:44]) == (0, "admitted: every judged gate passes (2 not ju")
    # The real run stops at the same step.
    step = next(s for s in EDGE if s.id == "legal-notice")
    root = _tmp_root(tmp_path)
    run = local.Run(root, local.base_context(root, ["eu"], False), runner=runner)
    assert run.execute([step]) != 0
    assert run.failed == "legal-notice"


def test_a_dry_run_with_every_gate_judged_says_every_gate_passes(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """Review 01f2a26f.2, the control: with nothing left unjudged the claim is unqualified."""
    monkeypatch.setattr(local, "prereq_refusals", no_prereqs)
    rc = local.main(
        ["--channel", "edge", "--dry-run"],
        runner=FakeRunner(VERSION_ANSWERS),
        gates=lambda _r, _v, _c: local.GateResult([], []),
    )
    assert rc == 0
    assert capsys.readouterr().out.splitlines()[-1].startswith("admitted: every gate passes;")


def test_a_workers_only_dry_run_drops_the_lock_refusal(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(local, "prereq_refusals", no_prereqs)
    monkeypatch.setattr(local, "internal_channel_version", _set_version)
    rc = local.main(
        ["--channel", "edge", "--dry-run", "--workers-only", "--regions", "eu"],
        runner=FakeRunner(),
        gates=_gates(
            ["local-gates: lock: the R2 sentinel cli/v9.9.9/.released exists: v9.9.9 is taken"]
        ),
    )
    assert rc == 0, capsys.readouterr().out


def _set_version(step: local.Step, run: local.Run) -> int:
    run.ctx[step.capture] = "9.9.9"
    return 0


def test_regions_needs_workers_only() -> None:
    with pytest.raises(SystemExit):
        local.parse(["--channel", "edge", "--regions", "eu"])


# --------------------------------------------------------------------------- --branch-release

BRANCH_ARGV = ["--channel", "edge", "--workers-only", "--regions", "eu", "--branch-release"]
HEAD_SHA = "0123456789abcdef" * 2 + "01234567"


def _heads(branch: str = "1104-1"):
    def heads(root: pathlib.Path) -> tuple[dict[str, str] | None, str]:
        del root
        return {"main": "f" * 40, branch: HEAD_SHA}, ""

    return heads


@pytest.mark.parametrize(
    "argv",
    [
        ["--channel", "edge", "--branch-release"],
        ["--channel", "edge", "--dry-run", "--branch-release"],
        ["--channel", "stable", "--workers-only", "--branch-release"],
        # No abbreviation reaches the run as the flag: block_unasked_release judges the exact word.
        ["--channel", "edge", "--workers-only", "--branch"],
    ],
)
def test_branch_release_outside_edge_workers_only_is_a_usage_error(
    argv: list[str], capsys: pytest.CaptureFixture[str]
) -> None:
    with pytest.raises(SystemExit) as exc:
        local.parse(argv)
    assert exc.value.code == 2
    err = capsys.readouterr().err
    assert local.BRANCH_RELEASE_USAGE in err or "unrecognized arguments: --branch" in err


@pytest.mark.parametrize("asked", [None, "", "ASKED:2026-11-13T05:02", "2026-11-13T05:02Z"])
def test_branch_release_without_release_asked_refuses_before_any_step(
    asked: str | None, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    if asked is None:
        monkeypatch.delenv(local.ASK_ENV, raising=False)
    else:
        monkeypatch.setenv(local.ASK_ENV, asked)
    runner = FakeRunner()
    seen: list[str] = []

    def gates(root, version, ctx):
        del root, version, ctx
        seen.append("gates")
        return local.GateResult([], [])

    for argv in (BRANCH_ARGV, [*BRANCH_ARGV, "--dry-run"]):
        rc = local.main(argv, runner=runner, gates=gates, heads=_heads())
        assert rc == 2
        assert "RELEASE_ASKED=ASKED:<YYYY-MM-DDTHH:MM>Z" in capsys.readouterr().err
    assert runner.calls == []
    assert seen == []


def test_the_gates_row_carries_branch_release_only_on_a_branch_release() -> None:
    (plain,) = [s for s in WORKERS if s.kind == "gates"]
    assert "--branch-release" not in plain.argv
    branch = local.plan(REGIONS, workers_only=True, branch_release=True)
    (gates,) = [s for s in branch if s.kind == "gates"]
    assert gates.argv[-1] == "--branch-release"
    assert ids(branch) == ids(WORKERS)


def test_branch_context_names_the_branch_and_the_build_metadata(tmp_path: pathlib.Path) -> None:
    got = local.branch_context(tmp_path, HEAD_SHA, "ASKED:2026-11-13T05:02Z", _heads())
    assert got == {
        "branch_release": "true",
        "branch": "1104-1",
        "branch_read": "",
        "asked": "ASKED:2026-11-13T05:02Z",
        "build_meta": "+1104-1.01234567",
    }
    odd = local.branch_context(tmp_path, HEAD_SHA, "", _heads("feat/x_y"))
    assert odd["build_meta"] == "+feat-x-y.01234567"
    unpushed = local.branch_context(tmp_path, HEAD_SHA, "", lambda _r: ({}, ""))
    assert unpushed["build_meta"] == "+unpushed.01234567"
    assert unpushed["branch_read"] == ""


def test_a_failed_branch_read_is_named_unread_with_its_reason(tmp_path: pathlib.Path) -> None:
    got = local.branch_context(tmp_path, HEAD_SHA, "", lambda _r: (None, "ls-remote timed out"))
    assert got["branch"] == "unread"
    assert got["branch_read"] == "ls-remote timed out"
    assert got["build_meta"] == "+unread.01234567"
    blank = local.branch_context(tmp_path, HEAD_SHA, "", lambda _r: (None, ""))
    assert blank["branch"] == "unread"
    assert blank["branch_read"]


def test_the_dry_run_names_a_failed_branch_read(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """Review 01f2a26f.1: the dry run prints why origin's branches could not be read."""
    monkeypatch.setattr(local, "prereq_refusals", no_prereqs)
    monkeypatch.setenv("RELEASE_ASKED", "ASKED:2026-11-13T05:02Z")
    monkeypatch.setattr(
        local,
        "branch_context",
        lambda *_a: {
            "branch_release": "true",
            "branch": "unread",
            "branch_read": "ls-remote timed out",
            "asked": "",
            "build_meta": "+unread.01234567",
        },
    )
    local.main(
        ["--channel", "edge", "--workers-only", "--dry-run", "--branch-release"],
        runner=FakeRunner(VERSION_ANSWERS),
        gates=lambda _r, _v, _c: local.GateResult([], []),
    )
    assert "branch release: origin's branches could not be read: ls-remote timed out" in (
        capsys.readouterr().out
    )


def test_the_dry_run_describes_every_child_command(tmp_path: pathlib.Path) -> None:
    ctx = local.Context(clone=str(tmp_path / "c"), version="9.9.9", releases_origin="https://x")
    steps = [
        *local.plan(REGIONS, workers_only=True, branch_release=True),
        local.Step("stamp-x", "assist", ("echo", "stamped-{version}"), kind="stamp"),
        local.Step("no-argv", "assist", (), kind="stamp"),
    ]
    text = "\n".join(local.describe(steps, ctx))
    assert "--branch-release" in text
    assert "echo stamped-9.9.9" in text
    assert text.count("$ ") == sum(1 for s in steps if s.argv)


def _dry_ancestry(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path, verdict
) -> local.GateResult:
    monkeypatch.setattr(local, "_ls_remote_main", lambda _r: ("a" * 40, ""))
    monkeypatch.setattr(local.local_gates, "live_heads", lambda _r: ({"b": HEAD_SHA}, ""))
    monkeypatch.setattr(local.local_gates, "live_ancestor", lambda _r, _a, _h: verdict)
    seen: dict[str, object] = {}

    def check(root, channel, **kw):
        del root, channel
        seen["verdict"] = kw["ancestor"](tmp_path, "a" * 40, HEAD_SHA)
        return []

    monkeypatch.setattr(local.local_gates, "check", check)
    ctx = local.Context(
        clone=str(tmp_path / "c"), releases_origin="https://x.invalid", branch_release="true"
    )
    result = local.dry_gates(tmp_path, "9.9.9", ctx)
    result.notes.append("verdict=%s" % seen["verdict"])
    return result


def test_the_dry_run_states_an_ancestry_it_cannot_judge(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    unknown = _dry_ancestry(monkeypatch, tmp_path, None)
    assert any("not judged under --dry-run" in n and "ancestor" in n for n in unknown.notes)
    assert unknown.notes[-1] == "verdict=True"
    # 943b7b90.2: the clone and the ancestry are the two gates not judged, counted as a field.
    assert unknown.unjudged == 2
    # Controls: a definite answer is passed through and no note is added.
    for verdict in (True, False):
        known = _dry_ancestry(monkeypatch, tmp_path, verdict)
        assert not any("ancestor" in n for n in known.notes)
        assert known.notes[-1] == "verdict=%s" % verdict
        assert known.unjudged == 1


def _env_of(steps: list[local.Step], step_id: str, ctx: local.Context, key: str) -> str:
    (step,) = [s for s in steps if s.id == step_id]
    return local.child_env(step, ctx, ROOT)[key]


def test_app_version_carries_the_build_metadata_on_a_branch_release(
    tmp_path: pathlib.Path,
) -> None:
    root = _tmp_root(tmp_path)
    ctx = local.base_context(root, ["eu"], True)
    ctx.update(version="9.9.9")
    steps = local.plan(["eu"], workers_only=True, branch_release=True)
    # Control: a plain workers-only run reports the live version itself.
    assert _env_of(steps, "www-pages", ctx, "APP_VERSION") == "9.9.9"
    assert _env_of(steps, "verify-endpoints", ctx, "VERSION") == "9.9.9"
    ctx.update(local.branch_context(root, HEAD_SHA, "ASKED:2026-11-13T05:02Z", _heads()))
    assert _env_of(steps, "www-pages", ctx, "APP_VERSION") == "9.9.9+1104-1.01234567"
    assert _env_of(steps, "verify-endpoints", ctx, "VERSION") == "9.9.9+1104-1.01234567"
    # The deploy records and the executor artifacts keep the live X.Y.Z release they select.
    assert _env_of(steps, "www-deploy", ctx, "DEPLOY_RECORD_VERSION") == "9.9.9"
    (proxy,) = [s for s in steps if s.id == "proxy-deploy-eu"]
    argv = local.child_argv(proxy, ctx)
    assert argv[argv.index("--version") + 1] == "9.9.9"


def test_the_release_record_carries_the_branch_release_fields(tmp_path: pathlib.Path) -> None:
    root = _tmp_root(tmp_path)
    ctx = local.base_context(root, ["eu"], True)
    ctx.update(version="9.9.9", run_id="t")
    plain = local.release_record(local.Run(root, ctx))
    assert plain["branch_release"] is False
    assert plain["branch"] is None
    assert plain["asked"] is None
    assert plain["app_version"] == "9.9.9"
    assert plain["head_sha"] == ctx["sha"]
    ctx.update(local.branch_context(root, ctx["sha"], "ASKED:2026-11-13T05:02Z", _heads()))
    record = local.release_record(local.Run(root, ctx))
    assert record["branch_release"] is True
    assert record["branch"] == "unpushed"  # the fixture's HEAD is not the planted branch tip
    assert record["asked"] == "ASKED:2026-11-13T05:02Z"
    assert record["head_sha"] == ctx["sha"]
    assert record["app_version"] == "9.9.9+unpushed.%s" % ctx["sha"][:8]


def _written_keys(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, *, workers_only: bool, fail: bool
) -> list[tuple[str, bool]]:
    tmp_path = tmp_path / ("%s-%s" % (workers_only, fail))
    tmp_path.mkdir()
    root = _tmp_root(tmp_path)
    ctx = local.base_context(root, ["eu"], workers_only)
    ctx.update(version="9.9.9", run_id="t", out=str(tmp_path / "out"))
    run = local.Run(root, ctx)
    if fail:
        run.failed = "account-deploy-eu"
    calls: list[list[str]] = []

    def fake_run(argv, **_kw):
        calls.append(list(argv))
        return types.SimpleNamespace(returncode=0)

    with monkeypatch.context() as patch:
        patch.setattr(local.subprocess, "run", fake_run)
        patch.setattr(local, "child_argv", lambda step, _ctx: list(step.argv))
        patch.setattr(local, "child_env", lambda *_a: {})
        step = local.Step("release-record", "records", ("x",), cwd="root")
        assert local.internal_release_record(step, run) == 0
    return [(c[c.index("--key") + 1], "--keep" in c) for c in calls]


def test_a_workers_only_release_leaves_its_own_record_never_edge_json(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    got = _written_keys(tmp_path, monkeypatch, workers_only=True, fail=False)
    assert got == [
        ("release-records/v9.9.9/edge/run-t.json", False),
        (local.workers_record_key("9.9.9"), True),
    ]
    assert local.workers_record_key("9.9.9") != local.edge_record_key("9.9.9")


def test_a_failed_workers_only_release_and_a_full_one_keep_their_records(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    failed = _written_keys(tmp_path, monkeypatch, workers_only=True, fail=True)
    assert failed == [("release-records/v9.9.9/edge/run-t.json", False)]
    full = _written_keys(tmp_path, monkeypatch, workers_only=False, fail=False)
    assert full == [
        ("release-records/v9.9.9/edge/run-t.json", False),
        (local.edge_record_key("9.9.9"), False),
    ]


def test_write_record_keep_accepts_an_existing_record_and_plain_refuses_it(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    body = tmp_path / "r.json"
    body.write_text("{}", encoding="utf-8")

    def exists(_record, _key):
        raise local.deploy_record.RecordError("k already exists: a deploy record is written once")

    monkeypatch.setattr(local.deploy_record, "write_record_once", exists)
    args = ["--key", "k", "--file", str(body)]
    assert local.write_record_main([*args, "--keep"]) == 0
    assert local.write_record_main(args) == 1


def test_the_release_record_carries_the_admitted_red_waiver(tmp_path: pathlib.Path) -> None:
    root = _tmp_root(tmp_path)
    ctx = local.base_context(root, ["eu"], True)
    ctx.update(version="9.9.9", run_id="t")
    assert local.release_record(local.Run(root, ctx))["red_waiver"] is None
    waiver = {"gates": ["check:ci-ops-health"], "asked": "ASKED:2026-11-16T05:02Z", "reason": "x"}
    line = "%s%s" % (local.local_gates.WAIVER_LINE, json.dumps(waiver))
    ctx["red_waiver"] = local.local_gates.waiver_from_lines(["other", line])
    assert local.release_record(local.Run(root, ctx))["red_waiver"] == waiver


def _drive_internal_gates(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path, rc: int, stdout: str
) -> tuple[int, local.Run]:
    root = _tmp_root(tmp_path)
    ctx = local.base_context(root, ["eu"], True)
    ctx.update(version="9.9.9", run_id="t")
    monkeypatch.setattr(local, "child_env", lambda _s, _c, _r: {})
    monkeypatch.setattr(local, "child_argv", lambda _s, _c: ["gates"])
    monkeypatch.setattr(
        local.subprocess,
        "run",
        lambda *_a, **_k: subprocess.CompletedProcess(["gates"], rc, stdout, ""),
    )
    run = local.Run(root, ctx)
    run.ctx["red_waiver"] = "stale"
    return local.internal_gates(local.Step("gates", "gates", ("x",)), run), run


_WAIVER = {"gates": ["check:ci-ops-health"], "asked": "ASKED:2026-11-16T05:02Z", "reason": "x"}
_WAIVER_LINE = "%s%s" % (local.local_gates.WAIVER_LINE, json.dumps(_WAIVER))


def test_internal_gates_records_the_waiver_an_admitting_child_printed(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    rc, run = _drive_internal_gates(monkeypatch, tmp_path, 0, _WAIVER_LINE + "\n")
    assert rc == 0
    assert run.ctx["red_waiver"] == _WAIVER


def test_internal_gates_records_no_waiver_when_the_child_refuses(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    out = "%s\nlocal-gates: ci-quick: no receipt\n" % _WAIVER_LINE
    rc, run = _drive_internal_gates(monkeypatch, tmp_path, 1, out)
    assert rc == 1
    assert run.ctx["red_waiver"] is None


def test_internal_gates_records_no_waiver_without_a_waiver_line(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    rc, run = _drive_internal_gates(monkeypatch, tmp_path, 0, "local-gates: admitted\n")
    assert rc == 0
    assert run.ctx["red_waiver"] is None


def test_a_branch_release_dry_run_prints_the_branch_and_hands_the_flag_to_the_gates(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setenv(local.ASK_ENV, "ASKED:2026-11-13T05:02Z")
    monkeypatch.setattr(local, "prereq_refusals", no_prereqs)
    monkeypatch.setattr(local, "internal_channel_version", _set_version)
    monkeypatch.setattr(local, "base_context", _base_context_at(HEAD_SHA))
    seen: dict[str, typing.Any] = {}

    def gates(root, version, ctx):
        del root
        seen.update(version=version, branch_release=ctx["branch_release"])
        return local.GateResult([], [])

    rc = local.main([*BRANCH_ARGV, "--dry-run"], runner=FakeRunner(), gates=gates, heads=_heads())
    out = capsys.readouterr().out
    assert rc == 0, out
    assert seen == {"version": "9.9.9", "branch_release": "true"}
    lines = out.splitlines()
    assert lines[0].startswith(
        "release:local --channel edge --workers-only --regions eu --branch-release (dry run)"
    )
    assert (
        "branch release: 1104-1 at %s; the Workers report 9.9.9+1104-1.01234567 "
        "(RELEASE_ASKED=ASKED:2026-11-13T05:02Z)" % HEAD_SHA[:12]
    ) in lines
    assert re.search(r"rediacc_ci\.release\.local_gates .*--branch-release", out)
    assert "--workers-only --regions eu --branch-release` executes" in lines[-1]


def test_a_branch_release_dry_run_prints_why_origin_branches_were_unreadable(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """Review 01f2a26f.1: the unread-branches line is printed under --dry-run, and absent when the read worked."""
    monkeypatch.setenv(local.ASK_ENV, "ASKED:2026-11-13T05:02Z")
    monkeypatch.setattr(local, "prereq_refusals", no_prereqs)
    monkeypatch.setattr(local, "internal_channel_version", _set_version)
    monkeypatch.setattr(local, "base_context", _base_context_at(HEAD_SHA))

    def gates(_root, _version, _ctx):
        return local.GateResult([], [])

    def unread(_root):
        return None, "branch listing exited 128"

    local.main([*BRANCH_ARGV, "--dry-run"], runner=FakeRunner(), gates=gates, heads=unread)
    assert (
        "branch release: origin's branches could not be read: branch listing exited 128"
        in capsys.readouterr().out
    )
    local.main([*BRANCH_ARGV, "--dry-run"], runner=FakeRunner(), gates=gates, heads=_heads())
    assert "could not be read" not in capsys.readouterr().out


def _base_context_at(sha: str):
    real = local.base_context

    def base_context(root, regions, workers_only, commit=None):
        ctx = real(root, regions, workers_only, commit)
        ctx["sha"] = sha
        return ctx

    return base_context


def test_the_dry_gates_hand_branch_release_to_the_gates(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    seen: list[bool] = []

    def check(root, channel, **kw):
        del root, channel
        seen.append(kw["branch_release"])
        return []

    monkeypatch.setattr(local.local_gates, "check", check)
    ctx = local.Context(clone=str(tmp_path / "c"), releases_origin="https://x.invalid")
    local.dry_gates(tmp_path, "9.9.9", ctx)
    ctx["branch_release"] = "true"
    local.dry_gates(tmp_path, "9.9.9", ctx)
    assert seen == [False, True]


# --------------------------------------------------------------------------- the stable promotion (PLAN-retire-nightlies-and-mentions S7)

STABLE_ASKED = "ASKED:2026-11-16T09:19Z"


@pytest.mark.parametrize("asked", [None, "", "ASKED:2026-11-16T09:19", "yes", "ASKED:now"])
@pytest.mark.parametrize("argv", [["--channel", "stable"], ["--channel", "stable", "--dry-run"]])
def test_stable_without_a_release_asked_is_refused_before_anything_is_read(
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    argv: list[str],
    asked: str | None,
) -> None:
    if asked is None:
        monkeypatch.delenv("RELEASE_ASKED", raising=False)
    else:
        monkeypatch.setenv("RELEASE_ASKED", asked)

    def no_read(*_a, **_k):
        raise AssertionError("an unasked stable run read the world")

    monkeypatch.setattr(local, "base_context", no_read)
    runner = FakeRunner(VERSION_ANSWERS)
    rc = local.main(argv, runner=runner, gates=no_read, root=pathlib.Path("/nonexistent/x"))
    err = capsys.readouterr().err
    assert rc == 2
    assert "RELEASE_ASKED=ASKED:<YYYY-MM-DDTHH:MM>Z" in err
    assert runner.calls == []


@pytest.mark.parametrize(
    "argv",
    [
        ["--channel", "stable", "--workers-only"],
        ["--channel", "stable", "--workers-only", "--regions", "eu", "--dry-run"],
        ["--channel", "stable", "--commit", "abc123"],
    ],
)
def test_stable_takes_no_edge_flag(argv: list[str], capsys: pytest.CaptureFixture[str]) -> None:
    with pytest.raises(SystemExit) as exc:
        local.parse(argv)
    assert exc.value.code == 2
    assert local.STABLE_USAGE in capsys.readouterr().err


def _stable_version(step: local.Step, run: local.Run) -> int:
    run.ctx[step.capture] = "9.9.9"
    return 0


def _stable_dry_run(
    monkeypatch: pytest.MonkeyPatch, refusals: list[str], rollback: str = "0"
) -> tuple[int, str, FakeRunner, list[str | None]]:
    monkeypatch.setenv("RELEASE_ASKED", STABLE_ASKED)
    monkeypatch.setattr(local, "prereq_refusals", lambda *_a: [])
    monkeypatch.setattr(local, "internal_channel_version", _stable_version)
    monkeypatch.setattr(local, "_tag_date", lambda _r, _v: "2026-11-01")
    seen: list[str | None] = []

    def gates(root, version, ctx):
        del root
        assert ctx["channel"] == "stable"
        seen.append(version)
        return local.GateResult(list(refusals), [])

    runner = FakeRunner({"gh_retry": rollback})
    rc = local.main(["--channel", "stable", "--dry-run"], runner=runner, gates=gates)
    return rc, "", runner, seen


def test_stable_with_a_release_asked_is_admitted_to_the_gates(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    rc, _out, runner, seen = _stable_dry_run(monkeypatch, [])
    out = capsys.readouterr().out
    assert rc == 0, out
    # The gates judged the live edge version, the one the promotion would move.
    assert seen == ["9.9.9"]
    lines = out.splitlines()
    assert lines[0].startswith("release:local --channel stable (dry run)")
    assert "version: 9.9.9" in lines
    assert "steps (%d):" % len(local.STABLE_STEPS) in lines
    for step in local.STABLE_STEPS:
        assert re.search(
            r"^  \[%s\] %s  profile=" % (step.section, re.escape(step.id)), out, re.MULTILINE
        ), step.id
    assert "rediacc_ci.release.local_gates --channel stable --version 9.9.9" in out
    assert "promote_r2_to_stable" in out
    assert "--from 9.9.9 --to stable" in out
    assert lines[-1].startswith(
        "admitted: every gate passes; the run above is what "
        "`RELEASE_ASKED=%s npm run release:local -- --channel stable` executes" % STABLE_ASKED
    )
    # A dry run starts only the read-only rollback-label search: nothing is promoted.
    assert [c[2] for c in runner.calls] == ["rediacc_ci.core.gh_retry"]
    assert "merged:>=2026-11-01 label:rollback" in runner.calls[0]


def test_stable_dry_run_names_the_gate_refusals(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    rc, _out, _runner, _seen = _stable_dry_run(
        monkeypatch, ["local-gates: stable: v9.9.9 has not soaked: 3 of 7 days"]
    )
    out = capsys.readouterr().out
    assert rc == 1
    assert "  local-gates: stable: v9.9.9 has not soaked: 3 of 7 days" in out
    assert out.splitlines()[-1] == "refused: 1 refusal(s): stable"


@pytest.mark.parametrize("answer", ["2", "not json"])
def test_stable_dry_run_refuses_on_a_rollback_label(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], answer: str
) -> None:
    rc, _out, _runner, _seen = _stable_dry_run(monkeypatch, [], rollback=answer)
    captured = capsys.readouterr()
    assert rc == 1
    assert "rollback-labels" in captured.out.splitlines()[-1]
    assert "the promotion stops" in captured.err


def test_rollback_refusal_reads_only_a_zero_count_as_clear() -> None:
    assert local.rollback_refusal("0", "2026-11-01") == ""
    assert "2 merged PR(s) labelled rollback" in local.rollback_refusal("2\n", "2026-11-01")
    assert "not a count" in local.rollback_refusal("", "2026-11-01")
    assert "not a count" in local.rollback_refusal("-1", "2026-11-01")


def test_the_stable_table_promotes_after_the_gate_and_marks_production_last() -> None:
    order = [s.id for s in local.STABLE_STEPS]
    assert order == [
        "edge-version",
        "gates",
        "rollback-labels",
        "promote-r2",
        "promote-renet",
        "promote-rdc",
        "verify-stable",
        "mark-production",
    ]
    assert {s.section for s in local.STABLE_STEPS} <= set(local.STABLE_SECTIONS)
    gate = local.STABLE_STEPS[order.index("gates")]
    assert gate.argv[-4:] == ("--channel", "stable", "--version", "{version}")
    # Every promotion row runs in this checkout: a promotion builds nothing, so no release clone is read.
    assert all(s.cwd == "root" for s in local.STABLE_STEPS)
    promote = local.STABLE_STEPS[order.index("promote-r2")]
    assert ("EDGE_VERSION", "{version}") in promote.env
    assert "GH_TOKEN" in local.STABLE_STEPS[order.index("mark-production")].gh_env
    # The edge table still carries no stable promotion.
    assert not any("promote_r2_to_stable" in " ".join(s.argv) for s in local.STEPS)


def test_a_real_stable_run_executes_the_table_in_order(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    monkeypatch.setenv("RELEASE_ASKED", STABLE_ASKED)
    monkeypatch.setattr(local, "prereq_refusals", lambda *_a: [])
    monkeypatch.setattr(local, "_tag_date", lambda _r, _v: "2026-11-01")

    class Entry:
        @staticmethod
        def entry_refusal(_root, _pid):
            return ""

    monkeypatch.setattr(local, "_release_run_module", lambda _r: Entry)
    monkeypatch.setattr(local.cache_prune, "run_lock", lambda _s: contextlib.nullcontext())
    ran: list[str] = []

    def gates(step: local.Step, _run: local.Run) -> int:
        ran.append(step.id)
        return 0

    runner = FakeRunner({"gh_retry": "0"})
    rc = local.main(
        ["--channel", "stable"],
        root=_tmp_root(tmp_path),
        runner=runner,
        internal={"channel-version": _stable_version, "gates": gates},
    )
    assert rc == 0
    assert ran == ["gates"]
    joined = [" ".join(c) for c in runner.calls]
    assert [
        next(
            m
            for m in (
                "gh_retry",
                "promote_r2_to_stable",
                "renet",
                "rdc",
                "verify_stable_endpoints",
                "mark_production",
            )
            if m in j
        )
        for j in joined
    ] == [
        "gh_retry",
        "promote_r2_to_stable",
        "renet",
        "rdc",
        "verify_stable_endpoints",
        "mark_production",
    ]
    assert joined[-1].endswith("rediacc_ci.release.mark_production 9.9.9")


def test_a_refused_stable_gate_promotes_nothing(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    monkeypatch.setenv("RELEASE_ASKED", STABLE_ASKED)
    monkeypatch.setattr(local, "prereq_refusals", lambda *_a: [])

    class Entry:
        @staticmethod
        def entry_refusal(_root, _pid):
            return ""

    monkeypatch.setattr(local, "_release_run_module", lambda _r: Entry)
    monkeypatch.setattr(local.cache_prune, "run_lock", lambda _s: contextlib.nullcontext())
    runner = FakeRunner()
    rc = local.main(
        ["--channel", "stable"],
        root=_tmp_root(tmp_path),
        runner=runner,
        internal={"channel-version": _stable_version, "gates": lambda _s, _r: 1},
    )
    assert rc == 1
    assert runner.calls == []


def test_the_dry_stable_gates_judge_the_stable_channel_read_only(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    seen: dict[str, typing.Any] = {}

    def check(root, channel, **kw):
        del root
        seen["channel"] = channel
        seen.update(kw)
        return []

    monkeypatch.setattr(local.local_gates, "check", check)
    ctx = local.Context(clone=str(tmp_path / "c"), releases_origin="https://x.invalid")
    result = local.dry_stable_gates(tmp_path, "9.9.9", ctx)
    assert seen["channel"] == "stable"
    assert seen["version"] == "9.9.9"
    # No credentialed reader: the record and the sentinel come through the public origin, the clone is not made, origin/main is ls-remote.
    assert seen["record"] is not local.local_gates.live_record
    assert seen["fetch"] is local._ls_remote_main
    assert seen["clone"](tmp_path, "t", "h") is None
    assert result.unjudged == 1


@pytest.mark.parametrize("taken_at", ["lock-check-stage", "lock-check-seal"])
def test_a_version_taken_mid_run_stops_before_publishing(
    tmp_path: pathlib.Path, taken_at: str
) -> None:
    root = _tmp_root(tmp_path)
    ctx = local.base_context(root, ["eu"], False)
    ctx.update(version="9.9.9", out=str(tmp_path / "out"), run_id="t")
    seen: list[str] = []

    class TakenRun(local.Run):
        def run_step(self, step: local.Step) -> int:
            seen.append(step.id)
            return super().run_step(step)

    def runner(argv, cwd, env, capture):
        del cwd, env, capture
        return (1, "") if "_lock-check" in argv and seen[-1] == taken_at else (0, "")

    internal: dict[str, typing.Callable[[local.Step, local.Run], int]] = dict.fromkeys(
        ("gates", "release-run", "stamp", "release-record"), ok_row
    )
    run = TakenRun(root, ctx, runner=runner, internal=internal)
    assert run.execute(local.plan(["eu"])) == 1
    assert run.failed == taken_at
    done = [r.id for r in run.results]
    assert not {"seal", *TAG_UNIT, "promote-renet", "github-release", "account-deploy-eu"} & set(
        done
    )
    if taken_at == "lock-check-stage":
        assert not {"retag-renet", "upload-cli-r2", "provenance"} & set(done)
    assert done[-1] == "release-record"


def test_provenance_writes_a_signed_sha256_manifest_of_every_release_asset(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    if shutil.which("gpg") is None:
        pytest.skip("gpg is not installed")
    keyhome = tmp_path / "keyhome"
    keyhome.mkdir(mode=0o700)
    gpg = [
        "gpg",
        "--homedir",
        str(keyhome),
        "--batch",
        "--pinentry-mode",
        "loopback",
        "--passphrase",
        "pw-7f3a",
    ]
    subprocess.run(
        [*gpg, "--quick-gen-key", "Release Test <t@example.invalid>", "ed25519", "sign", "never"],
        check=True,
        capture_output=True,
    )
    secret = subprocess.run(
        [*gpg, "--armor", "--export-secret-keys"], check=True, capture_output=True, text=True
    ).stdout
    tree = tmp_path / "clone"
    (tree / "dist" / "cli").mkdir(parents=True)
    (tree / "dist" / "packages").mkdir(parents=True)
    (tree / "dist" / "cli" / "rdc-linux-x64").write_bytes(b"binary")
    (tree / "dist" / "packages" / "rdc_9.9.9_amd64.deb").write_bytes(b"deb")
    monkeypatch.setenv("RELEASE_GPG_PRIVATE_KEY", secret)
    monkeypatch.setenv("RELEASE_GPG_PASSPHRASE", "pw-7f3a")
    assert local.provenance_main(["--root", str(tree)]) == 0
    sums = (tree / "dist" / "cli" / "SHA256SUMS").read_text(encoding="utf-8").splitlines()
    assert sums == [
        "%s  dist/cli/rdc-linux-x64" % hashlib.sha256(b"binary").hexdigest(),
        "%s  dist/packages/rdc_9.9.9_amd64.deb" % hashlib.sha256(b"deb").hexdigest(),
    ]
    verified = subprocess.run(
        [
            "gpg",
            "--homedir",
            str(keyhome),
            "--batch",
            "--verify",
            str(tree / "dist/cli/SHA256SUMS.asc"),
            str(tree / "dist/cli/SHA256SUMS"),
        ],
        capture_output=True,
        check=False,
    )
    assert verified.returncode == 0
    # A rerun regenerates the manifest without listing the manifest or its signature.
    assert local.provenance_main(["--root", str(tree)]) == 0
    assert len((tree / "dist" / "cli" / "SHA256SUMS").read_text(encoding="utf-8").splitlines()) == 2
    streams = capsys.readouterr()
    assert "pw-7f3a" not in streams.out + streams.err
    assert "PRIVATE KEY" not in streams.out + streams.err


# --------------------------------------------------------------------------- the executor


def _tmp_root(tmp_path: pathlib.Path) -> pathlib.Path:
    root = tmp_path / "console"
    (root / ".ci" / "config").mkdir(parents=True)
    shutil.copy(ROOT / local.REGIONS_REL, root / local.REGIONS_REL)
    shutil.copy(ROOT / local.WELL_KNOWN_REL, root / local.WELL_KNOWN_REL)
    env = dict(
        os.environ,
        GIT_AUTHOR_NAME="F",
        GIT_AUTHOR_EMAIL="f@x.invalid",
        GIT_COMMITTER_NAME="F",
        GIT_COMMITTER_EMAIL="f@x.invalid",
    )
    for argv in (["init", "-q"], ["add", "."], ["commit", "-qm", "init"]):
        subprocess.run(["git", "-C", str(root), *argv], check=True, env=env, capture_output=True)
    return root


class StubReleaseRun:
    class RecordError(Exception):
        pass

    @staticmethod
    def entry_refusal(root, pid) -> str:
        del root, pid
        return ""


def test_a_refusal_from_the_gates_stops_before_any_step(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    root = _tmp_root(tmp_path)
    monkeypatch.setattr(local, "prereq_refusals", no_prereqs)
    monkeypatch.setattr(local, "_release_run_module", stub_release_run)
    ran: list[str] = []

    def handler(rc: int):
        def run(step: local.Step, run_: local.Run) -> int:
            del run_
            ran.append(step.id)
            return rc

        return run

    runner = FakeRunner(VERSION_ANSWERS)
    rc = local.main(
        ["--channel", "edge"],
        root=root,
        runner=runner,
        internal={
            "gates": handler(1),
            "release-run": handler(0),
            "release-record": handler(0),
        },
    )
    assert rc == 1
    assert [c[2] for c in runner.calls] == [
        "rediacc_ci.version.detect_bump_type",
        "rediacc_ci.version.resolve_version",
    ]
    # The gates refused; the release-run record was never written, and only the always-run release record followed.
    assert ran == ["gates", "release-record"]


class StubRun:
    """A Run whose execute returns a fixed rc, recording that the lock was held while it ran."""

    rc = 0
    held: typing.ClassVar[list[bool]] = []
    store: typing.ClassVar[pathlib.Path]

    def __init__(self, root, ctx, **_kw) -> None:
        del root, ctx
        self.failed = "gates" if self.rc else ""
        self.ctx: dict[str, typing.Any] = {}

    def execute(self, steps) -> int:
        del steps
        try:
            with cache_prune.run_lock(self.store):
                self.held.append(False)
        except cache_prune.PruneRefusedError:
            self.held.append(True)
        return self.rc


def _stubbed_main(monkeypatch, tmp_path, rc):
    root = _tmp_root(tmp_path)
    monkeypatch.setattr(local, "prereq_refusals", no_prereqs)
    monkeypatch.setattr(local, "_release_run_module", stub_release_run)
    StubRun.rc, StubRun.held = rc, []
    StubRun.store = root / local.CLONE_REL
    monkeypatch.setattr(local, "Run", StubRun)
    pruned: list[pathlib.Path] = []
    monkeypatch.setattr(local, "_prune_after", pruned.append)
    return root, pruned


def test_a_release_run_holds_the_cache_lock_and_prunes_only_after_a_green_run(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    """05003da0.1: the run executes under run_lock, and the prune follows a green run only."""
    root, pruned = _stubbed_main(monkeypatch, tmp_path, 0)
    assert local.main(["--channel", "edge"], root=root, runner=FakeRunner(VERSION_ANSWERS)) == 0
    assert StubRun.held == [True], "the lock was not held while the run executed"
    assert pruned == [root / local.CLONE_REL]
    # Control: a failed run prunes nothing.
    root2, pruned2 = _stubbed_main(monkeypatch, tmp_path / "red", 1)
    assert local.main(["--channel", "edge"], root=root2, runner=FakeRunner(VERSION_ANSWERS)) == 1
    assert pruned2 == []


def test_a_release_run_refuses_with_rc_2_while_another_run_holds_the_cache_lock(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    root, pruned = _stubbed_main(monkeypatch, tmp_path, 0)
    with cache_prune.run_lock(root / local.CLONE_REL):
        rc = local.main(["--channel", "edge"], root=root, runner=FakeRunner(VERSION_ANSWERS))
    assert rc == 2
    assert "refused" in capsys.readouterr().err
    assert StubRun.held == []
    assert pruned == []


def test_the_arm64_sea_container_runs_as_the_caller_with_a_writable_home(
    tmp_path: pathlib.Path,
) -> None:
    """05003da0.2: base_context carries the caller's uid and gid and the step argv substitutes them."""
    root = _tmp_root(tmp_path)
    ctx = local.base_context(root, ["eu"], False)
    assert ctx["uid"] == str(os.getuid())
    assert ctx["gid"] == str(os.getgid())
    (step,) = [s for s in local.STEPS if s.id == "sea-linux-arm64"]
    argv = local.child_argv(step, ctx)
    at = argv.index("--user")
    assert argv[at + 1] == "%s:%s" % (os.getuid(), os.getgid())
    assert "HOME=/tmp" in argv


def test_a_failed_deploy_rolls_back_its_armed_region_and_still_writes_the_records(
    tmp_path: pathlib.Path,
) -> None:
    root = _tmp_root(tmp_path)
    steps = local.plan(["eu", "us"], workers_only=True)
    ctx = local.base_context(root, ["eu", "us"], True)
    ctx.update(version="9.9.9", out=str(tmp_path / "out"), run_id="t")

    def runner(argv, cwd, env, capture):
        del cwd, env, capture
        return (1, "") if "rediacc_ci.deploy.deploy_account" in argv and "us" in argv else (0, "")

    internal: dict[str, typing.Callable[[local.Step, local.Run], int]] = dict.fromkeys(
        ("channel-version", "gates", "release-run", "release-record"), ok_row
    )
    run = local.Run(root, ctx, runner=runner, internal=internal)
    assert run.execute(steps) == 1
    done = [r.id for r in run.results]
    assert run.failed == "account-deploy-us"
    # Region-major (PLAN-preprod-simulation D-order): eu finished before us started, and the run stopped at us.
    assert "proxy-deploy-eu" in done
    assert "proxy-deploy-us" not in done  # the forward run stopped at the failure
    # Both regions recorded a before, so both roll back.
    assert "rollback-eu" in done
    assert "rollback-us" in done
    assert {"record-www", "record-after-eu", "record-after-us", "release-record"} <= set(done)
    assert done.index("rollback-us") < done.index("record-after-us")
    assert ctx["outcomes"]["account-deploy-us"] == "failure"
    # Every step carries its wall time for the release record.
    record = local.release_record(run)
    assert record["failed_step"] == "account-deploy-us"
    assert all(isinstance(s["seconds"], float) for s in record["steps"])


# --------------------------------------------------------------------------- the secret canary


FAKE_BWS = textwrap.dedent(
    """\
    #!/usr/bin/env python3
    import json, os, pathlib, sys
    pathlib.Path(os.environ["FAKE_BWS_MARK"]).write_text("called")
    supply = json.loads(pathlib.Path(os.environ["FAKE_BWS_SUPPLY"]).read_text())["consumers"]
    names = sorted({s.split(">")[0].strip() for p in supply.values() for s in p.get("required", []) + p.get("optional", [])})
    print(json.dumps([{"key": n, "value": "CANARY-%s-7f3a" % n} for n in names]))
    """
)

CANARY_DRIVER = textwrap.dedent(
    """\
    import pathlib, sys
    from rediacc_ci.release import local
    root = pathlib.Path(sys.argv[1])
    check = "import os,sys; sys.exit(0 if os.environ.get(%r,'').startswith('CANARY-') else 3)"
    steps = [
        local.Step("canary-profile", "stage", ("python3", "-c", check % "CLOUDFLARE_R2_ACCESS_KEY_ID"), profiles=("r2-artifacts",), cwd="root"),
        local.Step("canary-bind", "stage", ("python3", "-c", check % "AWS_SES_ACCESS_KEY_ID"), profiles=("release-local",), binds=("AWS_SES_ACCESS_KEY_ID_EU > AWS_SES_ACCESS_KEY_ID",), cwd="root"),
        local.Step("canary-undeclared", "stage", ("python3", "-c", check % "AWS_SES_ACCESS_KEY_ID"), profiles=("r2-artifacts",), binds=("AWS_SES_ACCESS_KEY_ID_EU > AWS_SES_ACCESS_KEY_ID",), cwd="root"),
    ]
    ctx = local.Context(channel="edge", version="9.9.9", sha="a" * 40, outcomes={}, regions=[])
    run = local.Run(root, ctx)
    rc = 0
    for step in steps:
        rc |= run.run_step(step) if step.id != "canary-undeclared" else 0
    undeclared = run.run_step(steps[-1])
    print("results", [(r.id, r.rc) for r in run.results])
    rc = rc if undeclared == 1 else 9
    print("record", local.release_record.__name__)
    sys.exit(rc)
    """
)


def test_a_secret_from_bws_reaches_the_child_and_never_this_modules_streams(
    tmp_path: pathlib.Path,
) -> None:
    fake = tmp_path / "bws"
    fake.write_text(FAKE_BWS, encoding="utf-8")
    fake.chmod(0o755)
    mark = tmp_path / "called"
    env = {
        k: v
        for k, v in os.environ.items()
        if not k.startswith(("CLOUDFLARE_", "AWS_", "REDIACC_BWS", "PYTHON"))
    }
    env.update(
        BWS_BIN=str(fake),
        BWS_ACCESS_TOKEN="fake-token",
        FAKE_BWS_MARK=str(mark),
        FAKE_BWS_SUPPLY=str(ROOT / ".ci/config/secret-supply.json"),
        PYTHONPATH=str(ROOT / ".ci"),
        # The fake stands for Bitwarden, whatever `.ci/config/secret-store.json` says.
        REDIACC_PROFILE_STORE="bitwarden",
    )
    proc = subprocess.run(
        [sys.executable, "-c", CANARY_DRIVER, str(ROOT)],
        env=env,
        capture_output=True,
        text=True,
        check=False,
        cwd=str(ROOT),
    )
    assert mark.exists(), "the fake bws was never asked, so nothing was proven"
    assert proc.returncode == 0, proc.stdout + proc.stderr
    assert "('canary-profile', 0)" in proc.stdout
    assert "('canary-bind', 0)" in proc.stdout
    # A store name the step's profile does not declare is refused by _bind, never fetched around the profile.
    assert "('canary-undeclared', 1)" in proc.stdout
    assert "is not declared by profile(s) r2-artifacts" in proc.stderr
    assert "CANARY" not in proc.stdout
    assert "CANARY" not in proc.stderr


def test_the_dry_run_never_asks_bws(tmp_path: pathlib.Path) -> None:
    fake = tmp_path / "bws"
    fake.write_text(FAKE_BWS, encoding="utf-8")
    fake.chmod(0o755)
    mark = tmp_path / "called"
    driver = textwrap.dedent(
        """\
        import sys
        from rediacc_ci.release import local
        local.prereq_refusals = lambda _workers_only: []
        def gates(root, version, ctx):
            return local.GateResult([], [])
        class R:
            def __call__(self, argv, cwd, env, capture):
                return 0, {"detect_bump_type": "patch"}.get(argv[2].rsplit(".", 1)[-1], "9.9.9")
        sys.exit(local.main(["--channel", "edge", "--dry-run"], runner=R(), gates=gates))
        """
    )
    env = {k: v for k, v in os.environ.items() if not k.startswith(("REDIACC_BWS", "PYTHON"))}
    env.update(
        BWS_BIN=str(fake),
        BWS_ACCESS_TOKEN="fake-token",
        FAKE_BWS_MARK=str(mark),
        FAKE_BWS_SUPPLY=str(ROOT / ".ci/config/secret-supply.json"),
        PYTHONPATH=str(ROOT / ".ci"),
    )
    proc = subprocess.run(
        [sys.executable, "-c", driver],
        env=env,
        capture_output=True,
        text=True,
        check=False,
        cwd=str(ROOT),
    )
    assert proc.returncode == 0, proc.stdout + proc.stderr
    assert not mark.exists()
    assert "CANARY" not in proc.stdout + proc.stderr


# --------------------------------------------------------------------------- the launch form


def _package_script() -> str:
    return json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["scripts"][
        "release:local"
    ]


def _launch(script: str) -> subprocess.CompletedProcess[str]:
    env = {
        k: v for k, v in os.environ.items() if not k.startswith(("PYTHON", "LD_")) and k != "PWD"
    }
    return subprocess.run(
        ["sh", "-c", script + " _launch-probe"],
        cwd=str(ROOT),
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )


def test_the_npm_script_is_the_launch_form() -> None:
    assert _package_script() == SCRIPT


@pytest.mark.skipif(not os.path.exists("/proc/self/exe"), reason="release_run reads /proc")
def test_the_npm_script_launches_what_entry_refusal_admits() -> None:
    proc = _launch(_package_script())
    assert proc.returncode == 0, proc.stdout + proc.stderr
    assert proc.stdout.strip() == "ok", proc.stdout + proc.stderr
    # Controls: each launch-form element, removed, is refused by release_run itself.
    for broken in (
        SCRIPT.replace(" PYTHONPYCACHEPREFIX=/dev/null", ""),
        SCRIPT.replace(" -P -s", " -s"),
        SCRIPT.replace('PYTHONPATH="$PWD/.ci"', "PYTHONPATH=/tmp:$PWD/.ci"),
    ):
        bad = _launch(broken)
        assert bad.returncode != 0, broken
        assert bad.stdout.strip() != "ok", broken


# --------------------------------------------------------------------------- the gates verdict (review 7c25d047.1)


@pytest.mark.parametrize(
    ("rc", "lines", "workers_only", "want"),
    [
        (0, ["local-gates: admitted"], False, 0),
        (0, [], False, 0),
        # A child that crashed, or a bws refusal before any gate ran: no refusal line, still a refusal.
        (1, [], False, 1),
        (1, ["Traceback (most recent call last):"], True, 1),
        (2, [], False, 1),
        (0, ["local-gates: ci-quick: no receipt"], False, 1),
        (1, ["local-gates: lock: v9.9.9 is taken"], False, 1),
        # A workers-only run takes the lock as its premise, and only the lock.
        (1, ["local-gates: lock: v9.9.9 is taken"], True, 0),
        (1, ["local-gates: lock: v9.9.9 is taken", "local-gates: ci-quick: none"], True, 1),
        # rc 0 beside a refusal line is a contradiction (local_gates.main exits 1 whenever it prints one), so it refuses even when the line is the lock a workers-only run would take.
        (0, ["local-gates: lock: v9.9.9 is taken"], True, 1),
    ],
)
def test_any_nonzero_gates_exit_refuses(
    rc: int, lines: list[str], workers_only: bool, want: int
) -> None:
    assert local.gates_verdict(rc, lines, workers_only) == want


# --------------------------------------------------------------------------- binds through the profile


def test_every_bind_is_declared_by_the_profiles_of_its_step() -> None:
    supply = json.loads((ROOT / ".ci/config/secret-supply.json").read_text(encoding="utf-8"))[
        "consumers"
    ]
    checked = 0
    for step in local.STEPS:
        declared = {
            spec.split(">")[-1].strip()
            for p in step.profiles
            for spec in supply[p].get("required", []) + supply[p].get("optional", [])
        }
        for spec in step.binds:
            store = spec.split(">", 1)[0].strip()
            assert store in declared, "%s binds %s, which %s does not declare" % (
                step.id,
                store,
                step.profiles,
            )
            checked += 1
    assert checked >= 6, "the binds this test exists for are gone; it checked %d" % checked


def test_bind_refusals_names_an_undeclared_or_empty_store() -> None:
    env = {"REDIACC_BWS_PROFILES": "release-local", "AWS_SES_ACCESS_KEY_ID_EU": "x"}
    assert local.bind_refusals(["AWS_SES_ACCESS_KEY_ID_EU > AWS_SES_ACCESS_KEY_ID"], env) == []
    (empty,) = local.bind_refusals(["AWS_SES_REGION_EU > AWS_SES_REGION"], env)
    assert "AWS_SES_REGION_EU" in empty
    assert "empty" in empty
    (undeclared,) = local.bind_refusals(["TURNSTILE_SITE_KEY > VITE_TURNSTILE_SITE_KEY"], env)
    assert "not declared" in undeclared
    assert local.bind_refusals(["A > B"], {})[0].startswith("no profile is carried")


def test_a_token_only_bind_needs_no_profile(monkeypatch: pytest.MonkeyPatch) -> None:
    """The profile-less `gh_env` rows (github-release, tag-submodules, ...) reach `_bind` with no carried profile and no spec; only a spec needs one."""
    token_only = [s.id for s in local.STEPS if s.gh_env and not s.profiles and not s.binds]
    assert "github-release" in token_only
    assert local.bind_refusals([], {}) == []
    monkeypatch.delenv("REDIACC_BWS_PROFILES", raising=False)
    monkeypatch.delenv("GH_TOKEN", raising=False)
    exec_seen: list[tuple[list[str], str]] = []
    monkeypatch.setattr(
        local.subprocess,
        "run",
        lambda argv, **_kw: subprocess.CompletedProcess(argv, 0, "gho_fixture\n", ""),
    )
    monkeypatch.setattr(
        local.child_proc,
        "exec_replace",
        lambda cmd, env: exec_seen.append((list(cmd), env.get("GH_TOKEN", ""))),
    )
    step = next(s for s in local.STEPS if s.id == "github-release")
    argv = local.child_argv(step, local.Context(version="9.9.9"))
    assert argv[:4] == ["python3", "-m", local.SELF, "_bind"]
    assert local.bind_main(argv[4:]) == 0
    assert exec_seen == [(argv[argv.index("--") + 1 :], "gho_fixture")]


# --------------------------------------------------------------------------- the tag record


class RecordingReleaseRun:
    writes: typing.ClassVar[list[list[dict[str, str]]]] = []

    class RecordError(Exception):
        pass

    @classmethod
    def write_release_run(cls, root, run_id, *, tree, version, channel, pushes):
        del tree, version, channel
        cls.writes.append([dict(p) for p in pushes])
        return root / ("run-%s.json" % run_id)


def test_the_record_lists_no_push_until_the_tag_object_exists_then_exactly_its_oid(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    RecordingReleaseRun.writes = []
    monkeypatch.setattr(local, "_release_run_module", lambda _root: RecordingReleaseRun)
    ctx = local.Context(
        version="9.9.9", sha="a" * 40, tree="t" * 40, run_id="r1", clone=str(tmp_path / "clone")
    )
    run = local.Run(tmp_path, ctx)
    step = next(s for s in local.STEPS if s.id == "tag-record")
    assert local.internal_release_run(step, run) == 0
    assert RecordingReleaseRun.writes == [[]]
    first_path = ctx["release_run"]
    # tag-create printed something that is not an object id: refused, nothing written.
    ctx["tag_oid"] = "Created tag v9.9.9"
    assert local.internal_tag_record(step, run) == 1
    assert len(RecordingReleaseRun.writes) == 1
    oid = "b" * 40
    ctx["tag_oid"] = oid
    assert local.internal_tag_record(step, run) == 0
    assert RecordingReleaseRun.writes[-1] == [
        {
            "toplevel": str(tmp_path / "clone"),
            "remote": "origin",
            "remote_ref": "refs/tags/v9.9.9",
            "oid": oid,
        }
    ]
    assert ctx["release_run"] == first_path, "REDIACC_RELEASE_RUN must not move"


def test_a_sealed_untagged_run_names_the_recovery() -> None:
    run = local.Run(
        ROOT, local.Context(version="9.9.9", sha="a" * 40, clone="/c", outcomes={}), backoff=()
    )
    assert local.sealed_untagged(run) == []
    run.ctx["outcomes"].update({"seal": "success", "tag-push": "failure"})
    lines = local.sealed_untagged(run)
    assert lines[0].startswith("SEALED WITHOUT A TAG: cli/v9.9.9/.released")
    assert "rediacc_ci.release.tag --version 9.9.9 --sha " + "a" * 40 in lines[-1]
    run.ctx["outcomes"]["tag-push"] = "success"
    assert local.sealed_untagged(run) == []


def test_a_no_fail_row_is_retried_with_backoff(monkeypatch: pytest.MonkeyPatch) -> None:
    slept: list[float] = []
    monkeypatch.setattr(local.time, "sleep", slept.append)
    calls: list[int] = []

    def runner(argv, cwd, env, capture):
        del argv, cwd, env, capture
        calls.append(1)
        return (0, "") if len(calls) == 3 else (1, "")

    ctx = local.Context(version="9.9.9", sha="a" * 40, clone="/c", outcomes={})
    run = local.Run(ROOT, ctx, runner=runner)
    seal = next(s for s in local.STEPS if s.id == "seal")
    assert run.run_step(dataclasses_replace(seal, profiles=())) == 0
    assert slept == list(local.RETRY_BACKOFF)
    assert run.results[-1].attempts == 3


def dataclasses_replace(step: local.Step, **kw: typing.Any) -> local.Step:
    return dataclasses.replace(step, **kw)


# --------------------------------------------------------------------------- the assist exchange


def test_the_assist_is_staged_before_dispatch_and_fetched_before_anything_is_signed() -> None:
    order = ids(EDGE)
    assert (
        order.index("renet-key-gate")
        < order.index("assist-stage-in")
        < order.index("assist-dispatched-at")
        < order.index("assist-dispatch")
        < order.index("assist-fetch")
        < order.index("cli-manifest")
        < order.index("provenance")
    )
    assert order.index("upload-cli-r2") < order.index("assist-clean") < order.index("seal")
    for step_id in ("assist-stage-in", "assist-fetch", "assist-clean"):
        assert EDGE[order.index(step_id)].profiles == ("r2-artifacts",)
    assert EDGE[order.index("assist-fetch")].capture == "assist_run"


class _FailAt(local.Run):
    """A run whose rows only record their id, the row named `fail_at` failing."""

    fail_at: str = ""
    seen: typing.ClassVar[list[str]] = []

    def run_step(self, step: local.Step) -> int:
        self.seen.append(step.id)
        rc = 1 if step.id == self.fail_at else 0
        self.ctx["outcomes"][step.id] = "success" if rc == 0 else "failure"
        return rc


def _clean_runs(fail_at: str) -> list[str]:
    """The assist-clean rows a run of the real table up to the seal executes when `fail_at` fails."""
    order = ids(EDGE)
    steps = [
        s
        for s in EDGE
        if order.index(s.id) <= order.index("seal") or s.id == "assist-clean-on-stop"
    ]
    _FailAt.seen = []
    run = _FailAt(ROOT, local.Context(version="9.9.9", sha="a" * 40, clone="/c", outcomes={}))
    run.fail_at = fail_at
    run.execute(steps)
    return [i for i in _FailAt.seen if i.startswith("assist-clean")]


@pytest.mark.parametrize("fail_at", ["assist-fetch", "validate-stage", "seal"])
def test_a_stop_after_the_stage_in_still_empties_the_assist_prefix(fail_at: str) -> None:
    assert "assist-clean-on-stop" in _clean_runs(fail_at)


def test_a_stop_before_the_stage_in_or_a_clean_run_leaves_the_on_stop_row_idle() -> None:
    assert _clean_runs("renet-key-gate") == []
    assert _clean_runs("no-such-row") == ["assist-clean"]
    row = next(s for s in EDGE if s.id == "assist-clean-on-stop")
    assert row.on_failure
    assert row.arm == "assist-stage-in"
    assert row.argv == next(s for s in EDGE if s.id == "assist-clean").argv


def _stop_rows(fail_at: str) -> list[str]:
    """The on-stop assist rows, in the order they run, when `fail_at` fails in a run of the real table up to the seal."""
    order = ids(EDGE)
    on_stop = ("assist-cancel-on-stop", "assist-clean-on-stop")
    steps = [s for s in EDGE if order.index(s.id) <= order.index("seal") or s.id in on_stop]
    _FailAt.seen = []
    run = _FailAt(ROOT, local.Context(version="9.9.9", sha="a" * 40, clone="/c", outcomes={}))
    run.fail_at = fail_at
    run.execute(steps)
    return [i for i in _FailAt.seen if i in on_stop]


@pytest.mark.parametrize("fail_at", ["assist-fetch", "validate-stage", "seal"])
def test_a_stop_after_the_dispatch_cancels_the_assist_before_the_clean(fail_at: str) -> None:
    """Review 0e993d36.2: the clean is not raced by an assist still uploading into the prefix."""
    assert _stop_rows(fail_at) == ["assist-cancel-on-stop", "assist-clean-on-stop"]
    row = next(s for s in EDGE if s.id == "assist-cancel-on-stop")
    assert row.on_failure
    assert row.arm == "assist-dispatch"
    assert "{dispatched_at}" in row.argv
    assert "cancel" in row.argv


def test_a_stop_between_the_stage_in_and_the_dispatch_cleans_without_a_cancel() -> None:
    assert _stop_rows("assist-dispatch") == ["assist-clean-on-stop"]
    assert _stop_rows("renet-key-gate") == []


@pytest.mark.parametrize(
    ("text", "error"),
    [
        ("a" * 40 + " 123\n", None),
        ("a" * 40 + " 1234", None),
        ("b" * 40 + " 123", "names sha"),
        # A version-substring or prefix never matches: the sha is compared whole.
        ("a" * 39 + " 123", "names sha"),
        ("a" * 40, "not `<sha> <run id>`"),
        ("a" * 40 + " x12", "not `<sha> <run id>`"),
    ],
)
def test_the_marker_is_matched_by_exact_fields(text: str, error: str | None) -> None:
    if error is None:
        assert local.parse_marker(text, "a" * 40) == text.split()[1]
    else:
        with pytest.raises(local.AssistError, match=re.escape(error)):
            local.parse_marker(text, "a" * 40)


def _sums(folder: pathlib.Path, files: dict[str, bytes], sums_name: str, lie: str = "") -> None:
    folder.mkdir(parents=True, exist_ok=True)
    lines = []
    for name, body in files.items():
        (folder / name).write_bytes(body)
        digest = hashlib.sha256(body + (b"x" if name == lie else b"")).hexdigest()
        lines.append("%s  %s\n" % (digest, name))
    (folder / sums_name).write_text("".join(lines), encoding="utf-8")


def test_checksum_refusals_both_directions(tmp_path: pathlib.Path) -> None:
    _sums(tmp_path, {"renet-linux-amd64": b"1", "renet-linux-arm64": b"2"}, "checksums.sha256")
    sums = tmp_path / "checksums.sha256"
    assert local.checksum_refusals(tmp_path, sums, ["renet-linux-amd64"]) == []
    assert "not listed" in local.checksum_refusals(tmp_path, sums, ["renet-darwin-amd64"])[0]
    (tmp_path / "renet-linux-arm64").write_bytes(b"tampered")
    assert "does not match" in local.checksum_refusals(tmp_path, sums, ["renet-linux-arm64"])[0]
    assert "missing" in local.checksum_refusals(tmp_path, tmp_path / "nope", ["x"])[0]


class FakeAws:
    """Answers `_aws` from a dict of key -> body standing in for the bucket; records every call."""

    def __init__(self, marker_after: int, marker: str, seas: dict[str, bytes]) -> None:
        self.calls: list[list[str]] = []
        self.marker_after = marker_after
        self.marker = marker
        self.seas = seas
        self.polls = 0

    def __call__(self, args, endpoint, env):
        del endpoint, env
        self.calls.append(list(args))
        if args[:2] == ["s3", "cp"] and args[-1] == "-":
            self.polls += 1
            if self.polls > self.marker_after:
                return subprocess.CompletedProcess(args, 0, self.marker, "")
            return subprocess.CompletedProcess(args, 1, "", "An error occurred (404) Not Found")
        if args[:3] == ["s3", "cp", "--recursive"]:
            dist = pathlib.Path(args[-1])
            dist.mkdir(parents=True, exist_ok=True)
            for name, body in self.seas.items():
                (dist / name).write_bytes(body)
                (dist / (name + ".sha256")).write_text(
                    "%s  %s\n" % (hashlib.sha256(body).hexdigest(), name), encoding="utf-8"
                )
            return subprocess.CompletedProcess(args, 0, "", "")
        return subprocess.CompletedProcess(args, 0, "", "")


SHA = "c" * 40


def _assist_env(monkeypatch: pytest.MonkeyPatch, aws: FakeAws, view: object, failed: str = ""):
    monkeypatch.setattr(local, "_assist_r2", lambda _root: ("bucket", "https://r2", {}))
    monkeypatch.setattr(local, "_aws", aws)
    monkeypatch.setattr(local, "assist_failed_run", lambda _sha, _since: failed)
    monkeypatch.setattr(local, "_gh_json", lambda _args: view)
    monkeypatch.setattr(local.time, "sleep", lambda _s: None)


def test_assist_fetch_waits_for_the_marker_and_fetches_the_four_seas(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    seas = {name: name.encode() for name in local.ASSIST_SEAS}
    aws = FakeAws(2, SHA + " 4242\n", seas)
    _assist_env(
        monkeypatch,
        aws,
        {"workflowName": local.ASSIST_NAME, "headSha": SHA, "createdAt": "2026-10-27T10:00:05Z"},
    )
    assert local.assist_fetch("9.9.9", SHA, "2026-10-27T10:00:00Z", tmp_path, poll=0) == "4242"
    assert aws.polls == 3
    for name in local.ASSIST_SEAS:
        assert (tmp_path / "dist" / "cli" / name).read_bytes() == name.encode()
    fetch = next(c for c in aws.calls if "--recursive" in c)
    assert "s3://bucket/staging/local-release/v9.9.9/cli/" in fetch
    assert ".complete" in fetch[fetch.index("--exclude") + 1]


@pytest.mark.parametrize(
    ("view", "seas", "failed", "error"),
    [
        ({"workflowName": "CI", "headSha": SHA}, None, "", "not Local Release Assist"),
        ({"workflowName": "Local Release Assist", "headSha": "d" * 40}, None, "", "not Local"),
        (None, None, "", "unproven"),
        ({"workflowName": "Local Release Assist", "headSha": SHA}, None, "", "no createdAt"),
        (
            {
                "workflowName": "Local Release Assist",
                "headSha": SHA,
                "createdAt": "2026-10-27T10:00:05Z",
            },
            {"rdc-mac-arm64": b"1"},
            "",
            "not provably whole",
        ),
    ],
)
def test_assist_fetch_refuses_an_unproven_marker_or_a_partial_set(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: pathlib.Path,
    view: object,
    seas: dict[str, bytes] | None,
    failed: str,
    error: str,
) -> None:
    aws = FakeAws(0, SHA + " 4242", seas or {n: n.encode() for n in local.ASSIST_SEAS})
    _assist_env(monkeypatch, aws, view, failed)
    with pytest.raises(local.AssistError, match=re.escape(error)):
        local.assist_fetch("9.9.9", SHA, "2026-10-27T10:00:00Z", tmp_path, poll=0)


def test_assist_fetch_stops_early_on_a_red_dispatch_and_times_out_on_silence(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    aws = FakeAws(10**6, "", {})
    _assist_env(monkeypatch, aws, None, failed="777")
    with pytest.raises(local.AssistError, match="run 777"):
        local.assist_fetch("9.9.9", SHA, "2026-10-27T10:00:00Z", tmp_path, poll=0)
    aws = FakeAws(10**6, "", {})
    _assist_env(monkeypatch, aws, None)
    with pytest.raises(local.AssistError, match=r"no s3://bucket/.*after 0s"):
        local.assist_fetch("9.9.9", SHA, "x", tmp_path, timeout=0, poll=0)


def test_assist_fetch_waits_past_an_earlier_attempts_marker(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """Review 0e993d36.2: an earlier attempt's assist of the same sha, queued ahead by the concurrency group, writes its marker after this attempt's stage-in. That marker is not this run's: fetch waits until this run overwrites it."""
    seas = {name: name.encode() for name in local.ASSIST_SEAS}
    aws = FakeAws(0, SHA + " 111\n", seas)
    created = {"111": "2026-10-27T09:40:00Z", "4242": "2026-10-27T10:00:05Z"}

    def marker(args, endpoint, env):
        got = FakeAws.__call__(aws, args, endpoint, env)
        if args[-1] == "-" and aws.polls > 3:
            return subprocess.CompletedProcess(args, 0, SHA + " 4242\n", "")
        return got

    _assist_env(monkeypatch, aws, None)
    monkeypatch.setattr(local, "_aws", marker)
    monkeypatch.setattr(
        local,
        "_gh_json",
        lambda args: {
            "workflowName": local.ASSIST_NAME,
            "headSha": SHA,
            "createdAt": created[args[2]],
        },
    )
    assert local.assist_fetch("9.9.9", SHA, "2026-10-27T10:00:00Z", tmp_path, poll=0) == "4242"
    assert aws.polls == 4
    err = capsys.readouterr().err
    assert err.count("names run 111") == 1
    assert "an earlier attempt's" in err


def test_assist_fetch_times_out_on_an_earlier_attempts_marker_alone(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    aws = FakeAws(0, SHA + " 111\n", {})
    view = {"workflowName": local.ASSIST_NAME, "headSha": SHA, "createdAt": "2026-10-27T09:40:00Z"}
    _assist_env(monkeypatch, aws, view)
    with pytest.raises(local.AssistError, match="after 0s"):
        local.assist_fetch("9.9.9", SHA, "2026-10-27T10:00:00Z", tmp_path, timeout=0, poll=0)
    assert not (tmp_path / "dist").exists()


class _GhRuns:
    """`_gh_json` answering `gh run list` from a list of snapshots, one per call (the last repeats); records the calls."""

    def __init__(self, *snapshots: object) -> None:
        self.snapshots = list(snapshots)
        self.calls = 0

    def __call__(self, args: list[str]) -> object:
        assert args[:2] == ["run", "list"]
        got = self.snapshots[min(self.calls, len(self.snapshots) - 1)]
        self.calls += 1
        return got


def _run_row(run_id: int, status: str, created: str = "2026-10-27T10:00:05Z") -> dict[str, object]:
    return {"databaseId": run_id, "headSha": SHA, "status": status, "createdAt": created}


def _cancel_env(monkeypatch: pytest.MonkeyPatch, gh: _GhRuns, rc: int = 0) -> list[list[str]]:
    cancels: list[list[str]] = []

    def fake_run(argv, **kw):
        del kw
        cancels.append(list(argv))
        return subprocess.CompletedProcess(argv, rc, "", "refused" if rc else "")

    monkeypatch.setattr(local, "_gh_json", gh)
    monkeypatch.setattr(local.subprocess, "run", fake_run)
    monkeypatch.setattr(local.time, "sleep", lambda _s: None)
    return cancels


SINCE = "2026-10-27T10:00:00Z"


def test_assist_cancel_stops_this_attempts_in_flight_run_and_waits_for_it(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    earlier = _run_row(7, "in_progress", "2026-10-27T09:00:00Z")
    gh = _GhRuns(
        [earlier, _run_row(42, "in_progress")],
        [earlier, _run_row(42, "in_progress")],
        [earlier, _run_row(42, "completed")],
    )
    cancels = _cancel_env(monkeypatch, gh)
    assert local.assist_cancel(SHA, SINCE, poll=0) == "cancelled assist run(s) 42"
    # Only this attempt's run is cancelled: run 7 was created before the dispatch.
    assert cancels == [["gh", "run", "cancel", "42"]]
    assert gh.calls == 3


def test_assist_cancel_leaves_a_finished_run_and_rereads_an_empty_list(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    gh = _GhRuns([], [_run_row(42, "completed")])
    cancels = _cancel_env(monkeypatch, gh)
    assert "is in flight (1 finished)" in local.assist_cancel(SHA, SINCE, poll=0)
    assert cancels == []
    assert gh.calls == 2
    gh = _GhRuns([])
    cancels = _cancel_env(monkeypatch, gh)
    assert "(0 finished)" in local.assist_cancel(SHA, SINCE, grace=0, poll=0)
    assert cancels == []


@pytest.mark.parametrize(
    ("snapshots", "rc", "error"),
    [
        ((None,), 0, "gh run list gave no answer"),
        (([_run_row(42, "in_progress")],), 1, "gh run cancel 42 exited 1: refused"),
        (([_run_row(42, "in_progress")],), 0, "still in flight 0s after the cancel"),
        # Review b555255a.1: a failed list while waiting is not "cancelled".
        (([_run_row(42, "in_progress")], None), 0, "gh run list failed while waiting"),
    ],
)
def test_assist_cancel_refuses_loudly_when_the_run_cannot_be_stopped(
    monkeypatch: pytest.MonkeyPatch, snapshots: tuple[object, ...], rc: int, error: str
) -> None:
    _cancel_env(monkeypatch, _GhRuns(*snapshots), rc)
    with pytest.raises(local.AssistError, match=re.escape(error)):
        local.assist_cancel(SHA, SINCE, wait=0, poll=0)


def test_the_renet_key_gate_names_only_the_renet_set_and_no_cache(tmp_path: pathlib.Path) -> None:
    """PLAN-production-key-only K4: the gate pins retired keys by fingerprint, so the row hands it the renet glob alone, no `--dev-cache` and no cache path in its environment."""
    row = next(s for s in EDGE if s.id == "renet-key-gate")
    ctx = local.Context(outcomes={})
    argv = local.child_argv(dataclasses_replace(row, profiles=()), ctx)
    env = local.child_env(dataclasses_replace(row, profiles=()), ctx, ROOT)
    assert argv[:2] == ["sh", "-c"]
    assert "--dev-cache" not in argv[2]
    assert "DEV_CACHE" not in env
    assert all("public-keys.env" not in v for v in env.values())
    script = argv[2].replace(
        "exec env PYTHONPATH=.ci python3 -m rediacc_ci.release.renet_key_gate",
        "exec printf '%s\\n'",
    )
    assert script != argv[2]
    (tmp_path / "private" / "bin").mkdir(parents=True)
    (tmp_path / "private" / "bin" / "renet-linux-amd64").write_bytes(b"x")
    out = subprocess.run(
        ["sh", "-c", script], cwd=tmp_path, env=env, capture_output=True, text=True, check=True
    ).stdout.splitlines()
    assert out == ["private/bin/renet-linux-amd64"]


def test_assist_stage_in_empties_the_prefix_then_uploads_a_checked_renet_set(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    folder = tmp_path / "private" / "bin"
    files = {name: name.encode() for name in local.ASSIST_RENET}
    _sums(folder, {**files, "criu-linux-amd64": b"c"}, "checksums.sha256")
    (folder / "unrelated.txt").write_text("no")
    aws = FakeAws(0, "", {})
    _assist_env(monkeypatch, aws, None)
    local.assist_stage_in("9.9.9", tmp_path)
    assert aws.calls[0][:3] == ["s3", "rm", "--recursive"]
    uploaded = sorted(c[-1].rsplit("/", 1)[-1] for c in aws.calls[1:])
    assert uploaded == sorted([*files, "criu-linux-amd64", "checksums.sha256"])
    # A renet that does not match its checksum stops the staging before anything is touched.
    _sums(folder, files, "checksums.sha256", lie="renet-darwin-arm64")
    aws = FakeAws(0, "", {})
    _assist_env(monkeypatch, aws, None)
    with pytest.raises(local.AssistError, match="renet-darwin-arm64 does not match"):
        local.assist_stage_in("9.9.9", tmp_path)
    assert aws.calls == []


def test_the_go_licence_report_is_written_before_any_cli_build_reads_it() -> None:
    """The assist's builds have no renet source and the containers no Go, so a report written late or left out of the staging is a refused notice."""
    order = ids(EDGE)
    at = order.index("renet-go-licenses")
    # The key gate takes `private/bin/renet-*`, which matches the report too.
    assert order.index("renet-key-gate") < at < order.index("assist-stage-in")
    seas = [i for i, step_id in enumerate(order) if step_id.startswith("sea-")]
    assert len(seas) == 4
    assert at < min(seas)
    row = next(s for s in EDGE if s.id == "renet-go-licenses")
    assert row.argv[-2:] == ("go-licenses", "./private/bin/renet-go-licenses.csv")


def test_no_musl_build_runs_after_the_linux_build_it_would_remove() -> None:
    """The musl build writes `dist/cli/rdc-linux-<arch>` in the shared folder and renames it, so a normal Linux binary built before it is overwritten and gone, and the Linux packages have nothing to pack."""
    order = ids(EDGE)
    for arch in ("x64", "arm64"):
        assert order.index("sea-musl-" + arch) < order.index("sea-linux-" + arch)
    assert order.index("sea-linux-x64") < order.index("cli-manifest")


def test_the_assist_stages_every_file_of_the_ci_renet_artifact() -> None:
    text = (ROOT / ".github" / "workflows" / "ci-build-renet.yml").read_text(encoding="utf-8")
    build = text.split("name: renet-binaries-${{ github.sha }}", 1)[1].split("retention-days", 1)[0]
    listed = re.findall(r"private/bin/(\S+)", build)
    assert len(listed) > 5
    assert set(listed) == set(local.ASSIST_BIN_GLOBS)


def test_assist_failed_run_names_only_a_red_dispatch_of_this_sha_since_the_dispatch(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    since = "2026-10-27T10:00:00Z"
    rows = [
        {
            "databaseId": 1,
            "headSha": SHA,
            "status": "completed",
            "conclusion": "failure",
            "createdAt": "2026-10-27T09:59:59Z",
        },
        {
            "databaseId": 2,
            "headSha": "d" * 40,
            "status": "completed",
            "conclusion": "failure",
            "createdAt": since,
        },
        {
            "databaseId": 3,
            "headSha": SHA,
            "status": "in_progress",
            "conclusion": "",
            "createdAt": since,
        },
        {
            "databaseId": 4,
            "headSha": SHA,
            "status": "completed",
            "conclusion": "success",
            "createdAt": since,
        },
    ]
    monkeypatch.setattr(local, "_gh_json", lambda _args: rows)
    assert local.assist_failed_run(SHA, since) == ""
    rows.append(
        {
            "databaseId": 5,
            "headSha": SHA,
            "status": "completed",
            "conclusion": "cancelled",
            "createdAt": since,
        }
    )
    assert local.assist_failed_run(SHA, since) == "5"
    monkeypatch.setattr(local, "_gh_json", lambda _args: None)
    assert local.assist_failed_run(SHA, since) == ""


def test_children_borrow_the_main_toolchain_and_a_branch_release_names_its_record_keys(
    tmp_path: pathlib.Path,
) -> None:
    root = _tmp_root(tmp_path)
    ctx = local.base_context(root, ["eu"], True)
    ctx.update(version="9.9.9")
    steps = local.plan(["eu"], workers_only=True, branch_release=True)
    (step,) = [s for s in steps if s.id == "www-deploy"]
    plain = local.child_env(step, ctx, root)
    assert plain[local.awscli.TOOLCHAIN_ROOT_ENV] == str(root)
    assert local.deploy_record.BRANCH_KEY_ENV not in plain
    ctx.update(local.branch_context(root, HEAD_SHA, "ASKED:2026-11-13T05:02Z", _heads()))
    branch = local.child_env(step, ctx, root)
    assert branch[local.deploy_record.BRANCH_KEY_ENV] == "1104-1.01234567"


def test_a_normal_release_does_not_inherit_the_operators_record_branch(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv(local.deploy_record.BRANCH_KEY_ENV, "stray.01234567")
    root = _tmp_root(tmp_path)
    ctx = local.base_context(root, ["eu"], True)
    ctx.update(version="9.9.9")
    (step,) = [s for s in local.plan(["eu"], workers_only=True) if s.id == "www-deploy"]
    assert local.deploy_record.BRANCH_KEY_ENV not in local.child_env(step, ctx, root)


def _git_out(root: pathlib.Path, *argv: str) -> str:
    env = dict(
        os.environ,
        GIT_AUTHOR_NAME="F",
        GIT_AUTHOR_EMAIL="f@x.invalid",
        GIT_COMMITTER_NAME="F",
        GIT_COMMITTER_EMAIL="f@x.invalid",
    )
    proc = subprocess.run(
        ["git", "-C", str(root), *argv], check=True, env=env, capture_output=True, text=True
    )
    return proc.stdout.strip()


def _gitlink_commit(root: pathlib.Path, pointer: str, message: str) -> str:
    _git_out(root, "update-index", "--add", "--cacheinfo", "160000,%s,private/account" % pointer)
    _git_out(root, "commit", "-qm", message)
    return _git_out(root, "rev-parse", "HEAD")


def test_the_context_of_a_pinned_commit_is_that_commits_not_heads(tmp_path: pathlib.Path) -> None:
    root = _tmp_root(tmp_path)
    pinned = _gitlink_commit(root, "a" * 40, "account at a")
    pinned_tree = _git_out(root, "rev-parse", "HEAD^{tree}")
    later = _gitlink_commit(root, "b" * 40, "account at b")
    assert later != pinned
    ctx = local.base_context(root, ["eu"], True, pinned)
    assert ctx["sha"] == pinned
    assert ctx["tree"] == pinned_tree
    assert ctx["account_pointer"] == "a" * 40
    assert ctx["build_tag"] == "local-%s" % pinned[:12]
    assert ctx["clone"].endswith(pinned_tree)
    # Control: with no pin the context is HEAD's.
    head = local.base_context(root, ["eu"], True)
    assert (head["sha"], head["account_pointer"]) == (later, "b" * 40)


def test_the_pinned_run_hands_its_commit_to_the_gates_row_only() -> None:
    pinned = local.plan(REGIONS, workers_only=True, pinned=True)
    plain = local.plan(REGIONS, workers_only=True)
    (row,) = [s for s in pinned if s.kind == "gates"]
    assert row.argv[-2:] == ("--commit", "{sha}")
    assert all("--commit" not in s.argv for s in plain)
    assert [s.id for s in pinned] == [s.id for s in plain]


def test_a_pinned_dry_run_judges_the_gates_at_the_commit(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    seen: dict[str, object] = {}

    def check(root, channel, **kw):
        del root, channel
        seen["commit"] = kw["commit"]
        return []

    monkeypatch.setattr(local.local_gates, "check", check)
    ctx = local.Context(clone=str(tmp_path / "c"), releases_origin="https://x.invalid")
    local.dry_gates(tmp_path, "9.9.9", ctx)
    assert seen["commit"] is None
    ctx["pinned_commit"] = HEAD_SHA
    local.dry_gates(tmp_path, "9.9.9", ctx)
    assert seen["commit"] == HEAD_SHA


def test_a_pinned_dry_run_does_not_admit_a_pin_whose_ancestry_is_unknown(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    """b0fb4096.1: the pin's ancestry check keeps git's None, so check() refuses it as the real run does; the origin-main check still passes None through with its note."""
    monkeypatch.setattr(local.local_gates, "live_ancestor", lambda _r, _a, _h: None)
    seen: dict[str, object] = {}

    def check(root, channel, **kw):
        del root, channel
        seen["pin"] = kw["ancestor"](tmp_path, HEAD_SHA, "t" * 40)
        seen["origin"] = kw["ancestor"](tmp_path, "a" * 40, HEAD_SHA)
        return []

    monkeypatch.setattr(local.local_gates, "check", check)
    ctx = local.Context(clone=str(tmp_path / "c"), releases_origin="https://x.invalid")
    ctx["pinned_commit"] = HEAD_SHA
    result = local.dry_gates(tmp_path, "9.9.9", ctx)
    assert seen["pin"] is None
    assert seen["origin"] is True
    assert result.unjudged == 2
    assert sum("origin-main" in n for n in result.notes) == 1


def test_a_pin_equal_to_origin_main_still_notes_the_unjudged_origin_check(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    """71610e80.2: the pin's check asks (pin, tip) and the origin-main check asks (origin/main, pin); with both bases the same commit, the origin check keeps its note. Control: the pin check is still left unjudged."""
    monkeypatch.setattr(local.local_gates, "live_ancestor", lambda _r, _a, _h: None)
    seen: dict[str, object] = {}

    def check(root, channel, **kw):
        del root, channel
        seen["pin"] = kw["ancestor"](tmp_path, HEAD_SHA, "t" * 40)
        seen["origin"] = kw["ancestor"](tmp_path, HEAD_SHA, HEAD_SHA)
        return []

    monkeypatch.setattr(local.local_gates, "check", check)
    ctx = local.Context(clone=str(tmp_path / "c"), releases_origin="https://x.invalid")
    ctx["pinned_commit"] = HEAD_SHA
    result = local.dry_gates(tmp_path, "9.9.9", ctx)
    assert seen["pin"] is None
    assert seen["origin"] is True
    assert sum("origin-main" in n for n in result.notes) == 1


def test_a_pinned_dry_run_with_head_at_the_pin_answers_the_identical_pair_with_the_stand_in(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    """Review 5d49bf9f.1: with HEAD at the pin the pin's check and the origin-main check ask the same (pin, pin), so the stand-in answers it with an unjudged note; git's verdict is passed through when it has one. Control: a pin behind the tip keeps git's None."""
    verdicts: list[bool | None] = [None, True]
    monkeypatch.setattr(local.local_gates, "live_ancestor", lambda _r, _a, _h: verdicts.pop(0))
    seen: dict[str, object] = {}

    def check(root, channel, **kw):
        del root, channel
        seen["same_none"] = kw["ancestor"](tmp_path, HEAD_SHA, HEAD_SHA)
        seen["same_true"] = kw["ancestor"](tmp_path, HEAD_SHA, HEAD_SHA)
        return []

    monkeypatch.setattr(local.local_gates, "check", check)
    ctx = local.Context(clone=str(tmp_path / "c"), releases_origin="https://x.invalid")
    ctx["pinned_commit"] = HEAD_SHA
    result = local.dry_gates(tmp_path, "9.9.9", ctx)
    assert seen == {"same_none": True, "same_true": True}
    assert result.unjudged == 2


# --------------------------------------------------------------------------- public_record's refusal branches (review finding 2b1ab46e.1) ---------------------------------------------------------------------------


def _curl_says(monkeypatch: pytest.MonkeyPatch, stdout: str = "", returncode: int = 0, raises=None):
    """`local.subprocess.run` as a curl that printed `stdout` and exited `returncode`, or raised. Nothing reaches the network."""
    calls: list[list[str]] = []

    def run(argv, **_kw):
        calls.append(argv)
        if raises is not None:
            raise raises
        return subprocess.CompletedProcess(argv, returncode, stdout, "")

    monkeypatch.setattr(local.subprocess, "run", run)
    return calls


def test_public_record_reads_a_json_object_body(monkeypatch: pytest.MonkeyPatch) -> None:
    calls = _curl_says(monkeypatch, '{"version": "1.2.3"}\n200')
    assert local.public_record("https://r.example.invalid/")("cli/edge/manifest.json") == (
        {"version": "1.2.3"},
        "",
    )
    assert calls[0][-1] == "https://r.example.invalid/cli/edge/manifest.json"


def test_public_record_reads_a_404_as_absent(monkeypatch: pytest.MonkeyPatch) -> None:
    _curl_says(monkeypatch, "not found\n404")
    assert local.public_record("https://r.example.invalid")("k") == (None, "absent")


@pytest.mark.parametrize(
    ("kwargs", "why"),
    [
        ({"raises": OSError("curl missing")}, "could not be read: curl missing"),
        (
            {"raises": subprocess.TimeoutExpired(["curl"], 60)},
            "could not be read: Command '['curl']' timed out after 60 seconds",
        ),
        ({"stdout": "\n000", "returncode": 7}, "could not be read: curl exited 7"),
        ({"stdout": "oops\n503"}, "could not be read: HTTP 503 from https://r.example.invalid/k"),
        ({"stdout": "{not json\n200"}, "could not be read: not JSON"),
        ({"stdout": "[1, 2]\n200"}, "could not be read: not an object"),
    ],
)
def test_public_record_never_reads_a_failure_as_a_record_or_as_absent(
    monkeypatch: pytest.MonkeyPatch, kwargs: dict, why: str
) -> None:
    _curl_says(monkeypatch, **kwargs)
    record, reason = local.public_record("https://r.example.invalid")("k")
    assert record is None
    assert reason.startswith(why), reason
    assert reason != "absent"

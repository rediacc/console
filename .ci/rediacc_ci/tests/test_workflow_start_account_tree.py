"""Every workflow job that starts the per-run account server installs private/account's dependency trees.

Run 41348962671: E2E Workers called `setup-workspace` without `account: 'true'`, so private/account/node_modules was never installed and `start_account` died on `Cannot find package 'better-sqlite3'` in all 43 legs.

The scan reads inline `run:` text in each workflow's own jobs. A job reaching the server through a composite action or a reusable `uses:` job is outside it; the callee workflow's own jobs are scanned here.
"""

import fnmatch
import json
import os
import pathlib
import subprocess
import typing

import pytest
import yaml

WORKFLOWS = pathlib.Path(__file__).resolve().parents[3] / ".github" / "workflows"
NEEDLES = ("rediacc_ci.testrun.start_account", "rediacc_ci.testrun.start_backup_plane")


def _jobs() -> list[tuple[str, str, dict]]:
    found = []
    for path in sorted(WORKFLOWS.glob("*.yml")):
        data = yaml.safe_load(path.read_text())
        for name, job in (data.get("jobs") or {}).items():
            if isinstance(job, dict) and job.get("steps"):
                found.append((path.name, name, job))
    return found


def _needs_account_tree(job: dict) -> bool:
    return any(n in str(step.get("run", "")) for step in job["steps"] for n in NEEDLES)


def _installs_account_tree(job: dict) -> bool:
    """The install, via `setup-workspace` or an explicit `npm install` or `npm ci` in private/account, must come before the first step that starts a server."""
    for step in job["steps"]:
        if any(n in str(step.get("run", "")) for n in NEEDLES):
            return False
        if (
            "setup-workspace" in str(step.get("uses", ""))
            and str((step.get("with") or {}).get("account")).lower() == "true"
        ):
            return True
        if step.get("working-directory") == "private/account" and str(
            step.get("run", "")
        ).strip() in ("npm install", "npm ci"):
            return True
    return False


def test_the_scan_sees_account_server_jobs() -> None:
    assert sum(_needs_account_tree(job) for _, _, job in _jobs()) >= 10


@pytest.mark.parametrize(
    ("file", "name", "job"),
    [j for j in _jobs() if _needs_account_tree(j[2])],
    ids=lambda v: v if isinstance(v, str) else "",
)
def test_a_job_that_starts_the_account_server_installs_its_tree(
    file: str, name: str, job: dict
) -> None:
    assert _installs_account_tree(job), f"{file} {name}: setup-workspace needs `account: 'true'`"


def test_an_install_after_the_start_does_not_count() -> None:
    start = {"run": "python3 -m rediacc_ci.testrun.start_account"}
    install = {"uses": "./.github/actions/setup-workspace", "with": {"account": True}}
    assert _installs_account_tree({"steps": [install, start]})
    assert not _installs_account_tree({"steps": [start, install]})


def test_an_explicit_install_in_the_account_dir_counts_and_one_elsewhere_does_not() -> None:
    start = {"run": "python3 -m rediacc_ci.testrun.start_account"}
    here = {"run": "npm install", "working-directory": "private/account"}
    elsewhere = {"run": "npm install", "working-directory": "packages/cli"}
    assert _installs_account_tree({"steps": [here, start]})
    assert not _installs_account_tree({"steps": [elsewhere, start]})
    assert not _installs_account_tree({"steps": [start, here]})


# ---- the worker addresses of the OPS Provision tutorials, and the logs of a red E2E probe leg ----
#
# `rdc ops status` on a fleet from `ops up --basic` lists the basic VMs alone, so worker 12 has no row until the tutorials add it. ci-ops-test.yml read both addresses before that, and all six legs of run 51546866952 that reached the tutorials stopped at an ssh to an empty host. The step's own script is driven here with a stand-in for the CLI call.

OPS = WORKFLOWS / "ci-ops-test.yml"
PROBE = WORKFLOWS / "ct-e2e-probe.yml"

WORKER1 = {"id": 11, "ip": "192.168.111.11"}
WORKER2 = {"id": 12, "ip": "192.168.111.12"}
BRIDGE = {"id": 1, "ip": "192.168.111.1"}


def job_with_step(name: str) -> list[dict[str, typing.Any]]:
    jobs = yaml.safe_load(OPS.read_text(encoding="utf-8"))["jobs"]
    found = [
        job["steps"]
        for job in jobs.values()
        if any(step.get("name") == name for step in job.get("steps", []))
    ]
    assert len(found) == 1, name
    return found[0]


def names(steps: list[dict[str, typing.Any]]) -> list[str]:
    return [step.get("name", "") for step in steps]


def resolve(tmp_path: pathlib.Path, vms: list[dict[str, typing.Any]]):
    steps = job_with_step("Tutorial prep: worker addresses")
    script = steps[names(steps).index("Tutorial prep: worker addresses")]["run"]
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    (tmp_path / "status.json").write_text(json.dumps({"data": {"vms": vms}}), encoding="utf-8")
    sudo = bin_dir / "sudo"
    sudo.write_text(f'#!/bin/bash\ncat "{tmp_path}/status.json"\n', encoding="utf-8")
    sudo.chmod(0o755)
    output = tmp_path / "output"
    output.touch()
    env = {
        **os.environ,
        "PATH": f"{bin_dir}:{os.environ['PATH']}",
        "GITHUB_OUTPUT": str(output),
        "RUNNER_TEMP": str(tmp_path),
    }
    # The shell GitHub starts for `shell: bash`.
    done = subprocess.run(
        ["bash", "--noprofile", "--norc", "-eo", "pipefail", "-c", script],
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    return done, output.read_text(encoding="utf-8")


def test_both_worker_addresses_are_written_when_both_vms_are_listed(tmp_path) -> None:
    done, output = resolve(tmp_path, [BRIDGE, WORKER1, WORKER2])
    assert done.returncode == 0, done.stderr
    assert output.splitlines() == ["worker_ip=192.168.111.11", "worker2_ip=192.168.111.12"]


@pytest.mark.parametrize(
    ("vms", "missing"),
    [
        ([BRIDGE, WORKER1], "12"),
        ([BRIDGE, WORKER1, {"id": 12, "ip": ""}], "12"),
        ([BRIDGE, WORKER1, {"id": 12}], "12"),
        ([BRIDGE, WORKER2], "11"),
    ],
)
def test_a_worker_with_no_address_stops_the_step_and_is_named(tmp_path, vms, missing) -> None:
    done, output = resolve(tmp_path, vms)
    assert done.returncode != 0
    assert f"::error::ops status lists no address for worker VM {missing}" in done.stderr
    assert output == ""


def test_the_addresses_are_read_after_the_second_worker_exists_and_before_their_first_use() -> None:
    steps = job_with_step("Tutorial prep: worker addresses")
    order = names(steps)
    at = order.index("Tutorial prep: worker addresses")
    assert order.index("Tutorial prep: add second worker") < at
    users = [i for i, step in enumerate(steps) if ".outputs.worker" in json.dumps(step)]
    assert users, "no step reads a worker address"
    assert at < min(users)
    for i in users:
        text = json.dumps(steps[i])
        assert text.count(".outputs.worker") == text.count(
            "steps.tutorial-workers.outputs.worker"
        ), steps[i]["name"]


def test_a_red_probe_leg_uploads_its_per_test_logs_outside_the_aggregator_pattern() -> None:
    jobs = yaml.safe_load(PROBE.read_text(encoding="utf-8"))["jobs"]
    pattern = next(
        step["with"]["pattern"]
        for step in jobs["aggregate"]["steps"]
        if "download-artifact" in step.get("uses", "")
    )
    uploads = [
        step for step in jobs["probe-file"]["steps"] if "upload-artifact" in step.get("uses", "")
    ]
    logs = [s for s in uploads if s["with"]["path"] == "packages/e2e-tests/reports/bridge-logs/"]
    assert len(logs) == 1
    assert "failure()" in logs[0]["if"]
    assert not fnmatch.fnmatch(logs[0]["with"]["name"], pattern)
    results = [s for s in uploads if fnmatch.fnmatch(s["with"]["name"], pattern)]
    assert len(results) == 1

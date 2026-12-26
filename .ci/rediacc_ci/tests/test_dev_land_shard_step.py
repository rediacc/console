"""The generate step never runs the lane-less `npm run shard:place`; `place_shards` places the lanes the coverage gate names (landing batch 13, 2026-12-09)."""

from __future__ import annotations

import json
import subprocess
import sys
import types

from rediacc_ci.dev import worktree_land_run as run

FAIL = (sys.executable, "-c", "import sys; sys.exit(1)")
OK = (sys.executable, "-c", "pass")


def sh(repo, *args):
    return subprocess.run(
        ["git", *args], cwd=repo, check=True, capture_output=True, text=True
    ).stdout.strip()


def make_repo(tmp_path, artifact):
    repo = tmp_path / "repo"
    repo.mkdir()
    sh(repo, "init", "-q")
    sh(repo, "config", "user.email", "t@example.invalid")
    sh(repo, "config", "user.name", "t")
    sh(repo, "config", "commit.gpgsign", "false")
    reg = repo / run.REGISTRY_REL
    reg.parent.mkdir(parents=True)
    reg.write_text(json.dumps({"schema": 1, "artifacts": [artifact]}))
    (repo / "lanes.ts").write_text("a\n")
    sh(repo, "add", "-A")
    sh(repo, "-c", "core.hooksPath=/dev/null", "commit", "-q", "-m", "base")
    before = sh(repo, "rev-parse", "HEAD")
    (repo / "lanes.ts").write_text("b\n")
    sh(repo, "-c", "core.hooksPath=/dev/null", "commit", "-q", "-am", "lane")
    return repo, before


class Rec:
    def __init__(self):
        self.steps, self.lines = [], []

    def step(self, name, rc, _detail=""):
        self.steps.append((name, rc))
        return rc

    def emit(self, line):
        self.lines.append(line)


def generate(repo, before, argv):
    rec = Rec()
    ctx = types.SimpleNamespace(generator=lambda _id: argv, gen_cmd=None)
    plan = types.SimpleNamespace(live=repo, lease_id="l1")
    ok = run._generate(plan, rec, ctx, before, [])
    return ok, rec


def artifact(aid, generator):
    return {
        "id": aid,
        "outputs": ["out/*.json"],
        "inputs": ["lanes.ts"],
        "generator": generator,
    }


def test_shard_manifests_is_not_run_by_the_generate_step(tmp_path):
    repo, before = make_repo(tmp_path, artifact("shard-manifests", "npm run shard:place"))
    ok, rec = generate(repo, before, FAIL)
    assert ok, (rec.steps, rec.lines)
    assert not any(name == "generate shard-manifests" for name, _rc in rec.steps)
    assert any("shard-manifests" in line and "place_shards" in line for line in rec.lines)


def test_control_another_artifact_still_runs_and_its_failure_still_stops(tmp_path):
    repo, before = make_repo(tmp_path, artifact("contract", "gen"))
    ok, rec = generate(repo, before, FAIL)
    assert not ok
    assert ("generate contract", 1) in rec.steps
    ok, rec = generate(repo, before, OK)
    assert ok
    assert ("generate contract", 0) in rec.steps

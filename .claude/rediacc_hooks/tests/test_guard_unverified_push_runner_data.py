"""A verdict carried over a change to the runner's data files is judged by block_unverified_push as the runner judged it.

input-hash.ts leaves gates.lock.json, manifest.ts and trace-ledger.ts out of the hash of a gate that cannot read them, and records the rest of scripts/ci-runner by name. The guard re-hashes what a receipt records, so the two sides agree only while the record names exactly what was hashed. The hashes here come from the real `input-hash.ts --print-corpus` over a small repository, and the receipt goes through the real `v2_verdict`.
"""

from __future__ import annotations

import importlib.util
import json
import pathlib
import subprocess

import pytest

ROOT = pathlib.Path(__file__).resolve().parents[3]
GUARD = ROOT / ".claude" / "rediacc_hooks" / "guards" / "block_unverified_push.py"
RUNNER = "scripts/ci-runner"


def _guard():
    spec = importlib.util.spec_from_file_location("bup_runner_data", GUARD)
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


G = _guard()


def _row(gid, paths):
    return {"id": gid, "run": "x", "gate": True, "paths": paths, "pathsOrigin": "traced"}


class World:
    """A repository of two commits: the second refreshes the row of g:a in the lock, and the ledger."""

    def __init__(self, root: pathlib.Path):
        self.root = root
        self.git("init", "-q")
        self.git("config", "user.email", "t@example.invalid")
        self.git("config", "user.name", "t")
        self.git("config", "commit.gpgsign", "false")
        self.write("package.json", '{"scripts": {}}\n')
        self.write("a/x.py", "a\n")
        self.write("a/new.py", "new\n")
        self.write("b/y.py", "b\n")
        self.write("c/z.py", 'LOCK = "gates.lock.json"\n')
        self.write(f"{RUNNER}/run.ts", "run 1\n")
        self.write(f"{RUNNER}/trace-ledger.ts", "seconds: 1\n")
        self.lock(["a/x.py"])
        self.first = self.commit("one")
        self.lock(["a/x.py", "a/new.py"])
        self.write(f"{RUNNER}/trace-ledger.ts", "seconds: 2\n")
        self.second = self.commit("two")
        self.before = self.corpus(self.first)
        self.after = self.corpus(self.second)
        origin = self.receipt(self.first, self.before)
        self.write(f".ci/cache/receipts/{self.first}.json", json.dumps(origin))

    def git(self, *args):
        return subprocess.run(
            ["git", *args], cwd=self.root, check=True, capture_output=True, text=True
        ).stdout.strip()

    def write(self, rel, text):
        path = self.root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")

    def lock(self, a_paths):
        rows = [_row("g:a", a_paths), _row("g:b", ["b/y.py"]), _row("g:reader", ["c/z.py"])]
        self.write(f"{RUNNER}/gates.lock.json", json.dumps(rows) + "\n")

    def commit(self, message):
        self.git("add", "-A")
        self.git("commit", "-q", "-m", message)
        return self.git("rev-parse", "HEAD^{tree}")

    def corpus(self, tree):
        tsx = ROOT / "node_modules" / ".bin" / "tsx"
        out = subprocess.run(
            [str(tsx), str(ROOT / RUNNER / "input-hash.ts"), "--print-corpus", tree],
            cwd=self.root,
            check=True,
            capture_output=True,
            text=True,
        ).stdout
        return json.loads(out)

    def receipt(self, tree, corpus, carried=(), origin=None):
        gates = {
            gid: {
                "inputHash": row["inputHash"],
                "defHash": row["defHash"],
                "filesHash": row["filesHash"],
                "inputs": row["inputs"],
                "verdict": "ok",
                "exitCode": 0,
                "findings": None,
                "judgedTree": origin if gid in carried else tree,
                "carriedFrom": {"headTree": origin} if gid in carried else None,
            }
            for gid, row in corpus.items()
        }
        return {
            "schema": 2,
            "whole": True,
            "headTree": tree,
            "gates": gates,
            "failed": [],
            "exitCode": 0,
        }

    def carrying(self, gid):
        """The receipt of the second commit with the verdict of `gid` carried from the first."""
        return self.receipt(self.second, self.after, carried=(gid,), origin=self.first)


@pytest.fixture(scope="module")
def world(tmp_path_factory):
    return World(tmp_path_factory.mktemp("runner-data"))


def test_only_the_refreshed_gate_and_the_reader_move(world):
    moved = {g for g in world.after if world.after[g]["inputHash"] != world.before[g]["inputHash"]}
    assert moved == {"g:a", "g:reader"}


def test_the_guard_accepts_the_verdict_carried_over_the_refresh(world):
    assert G.v2_verdict(str(world.root), world.second, world.carrying("g:b")) == ""


@pytest.mark.parametrize("field", ["inputHash", "filesHash", "defHash"])
def test_the_guard_refuses_a_tampered_hash(world, field):
    doc = world.carrying("g:b")
    doc["gates"]["g:b"][field] = "0" * 64
    assert f"{field} differs" in G.v2_verdict(str(world.root), world.second, doc)


def test_the_guard_refuses_a_record_that_names_less_than_was_hashed(world):
    doc = json.loads(json.dumps(world.carrying("g:b")))
    doc["gates"]["g:b"]["inputs"]["files"].remove(f"{RUNNER}/run.ts")
    assert "filesHash differs" in G.v2_verdict(str(world.root), world.second, doc)


@pytest.mark.parametrize("gid", ["g:a", "g:reader"])
def test_the_guard_refuses_a_gate_the_refresh_moved(world, gid):
    assert "inputHash differs" in G.v2_verdict(str(world.root), world.second, world.carrying(gid))


def test_the_guard_refuses_the_carry_at_a_tree_with_other_runner_code(world):
    world.write(f"{RUNNER}/run.ts", "run 2\n")
    third = world.commit("three")
    assert "filesHash differs" in G.v2_verdict(str(world.root), third, world.carrying("g:b"))

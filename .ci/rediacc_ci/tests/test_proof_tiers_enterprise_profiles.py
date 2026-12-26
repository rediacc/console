"""Every enterprise proof command in .ci/config/proof-tiers.json binds the enterprise-mint profile.

The proof lab always runs the real company provisioner (fb238a4ddb), whose secrets preflight reads its inputs from the enterprise-mint profile (secrets.MINT_PROFILE); a command without it fails at the first company the lab adds (bench run 2026-12-18, lp-4a73e54c4a15)."""

from __future__ import annotations

import json
import pathlib

from rediacc_ci import paths
from rediacc_ci.enterprise import secrets

CONFIG = pathlib.Path(paths.repo_root()) / ".ci" / "config" / "proof-tiers.json"


PROOF = "rediacc_ci.enterprise.proof"
MINT = f"--profile {secrets.MINT_PROFILE}"


def _commands(node):
    """Every command that runs the enterprise proof: a string, or an argv list (each element its own string), joined; with or without bws_env."""
    if isinstance(node, dict):
        for value in node.values():
            yield from _commands(value)
    elif isinstance(node, list):
        if node and all(isinstance(v, str) for v in node):
            joined = " ".join(node)
            if PROOF in joined:
                yield joined
                return
        for value in node:
            yield from _commands(value)
    elif isinstance(node, str) and PROOF in node:
        yield node


def test_the_argv_steps_the_live_proof_runs_are_covered():
    steps = json.loads(CONFIG.read_text())["tiers"]["live"]["checks"]["enterprise-proof"]["steps"]
    found = list(_commands(steps))
    assert len(found) == len(steps) >= 2, found
    missing = [c for c in found if MINT not in c]
    assert not missing, missing


def test_every_enterprise_proof_command_binds_the_mint_profile():
    commands = list(_commands(json.loads(CONFIG.read_text())))
    assert commands, "no enterprise proof command found in proof-tiers.json"
    missing = [c for c in commands if MINT not in c]
    assert not missing, missing


def test_control_the_walk_sees_argv_steps_with_and_without_bws_env():
    bws = [
        "python3",
        "-m",
        "rediacc_ci.core.bws_env",
        "exec",
        "--profile",
        "enterprise",
        "--",
        "python3",
        "-m",
        PROOF,
        "signer",
    ]
    bare = ["python3", "-m", PROOF, "signer"]
    tree = {"a": {"argv": bws}, "b": [{"argv": bare}], "c": f"PYTHONPATH=.ci python3 -m {PROOF} x"}
    found = list(_commands(tree))
    assert len(found) == 3, found
    # none of the three binds the mint profile, so the check of the test above would name all of them.
    assert [c for c in found if MINT not in c] == found

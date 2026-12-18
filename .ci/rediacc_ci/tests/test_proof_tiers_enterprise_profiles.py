"""Every enterprise proof command in .ci/config/proof-tiers.json binds the enterprise-mint profile.

The proof lab always runs the real company provisioner (fb238a4ddb), whose secrets preflight reads its inputs from the enterprise-mint profile (secrets.MINT_PROFILE); a command without it fails at the first company the lab adds (bench run 2026-12-18, lp-4a73e54c4a15)."""

from __future__ import annotations

import json
import pathlib

from rediacc_ci import paths
from rediacc_ci.enterprise import secrets

CONFIG = pathlib.Path(paths.repo_root()) / ".ci" / "config" / "proof-tiers.json"


def _commands(node):
    if isinstance(node, dict):
        for value in node.values():
            yield from _commands(value)
    elif isinstance(node, list):
        if node and all(isinstance(v, str) for v in node):
            joined = " ".join(node)
            if "rediacc_ci.enterprise.proof" in joined and "bws_env" in joined:
                yield joined
                return
        for value in node:
            yield from _commands(value)
    elif isinstance(node, str) and "rediacc_ci.enterprise.proof" in node and "bws_env exec" in node:
        yield node


def test_the_argv_steps_the_live_proof_runs_are_covered():
    commands = list(_commands(json.loads(CONFIG.read_text())))
    assert sum(1 for c in commands if not c.startswith("PYTHONPATH")) >= 2, commands


def test_every_enterprise_proof_command_binds_the_mint_profile():
    commands = list(_commands(json.loads(CONFIG.read_text())))
    assert commands, "no enterprise proof command found in proof-tiers.json"
    missing = [c for c in commands if f"--profile {secrets.MINT_PROFILE}" not in c]
    assert not missing, missing


def test_control_a_command_without_the_mint_profile_is_caught():
    bare = "bws_env exec --profile enterprise --profile deploy-signer -- python3 -m rediacc_ci.enterprise.proof signer"
    assert f"--profile {secrets.MINT_PROFILE}" not in bare

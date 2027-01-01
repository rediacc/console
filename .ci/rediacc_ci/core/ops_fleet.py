"""The config every ops VM step of this repository's tooling runs and prints `./rdc.sh` under.

An unflagged `./rdc.sh` reads the production default config (`rediacc`), so a printed remedy such as `./rdc.sh ops up --basic` sent a runner through the production login (2026-11-30: POLICY_UNJUDGED, asking for the authenticator code). The `ops` verbs act only on this workstation's local KVM VMs and need no config's session (command-policy.ts LOCAL_VM_COMMANDS), so the tooling names one development config for them: `dev`, the config vm:check's CLI calls run under (RDC_DEV=1 selects it). `--config dev` rather than `--dev`: the `--dev` wrapper path refuses to start without a running dev gateway, which an ops VM verb never talks to.
"""

from __future__ import annotations

OPS_CONFIG = "dev"
# The wrapper words before `ops`: rdc.sh's fleet lock skips `--config <name>` when it reads the verb, so `ops up|down` still run under the `fleet` lock.
RDC_OPS_PREFIX: tuple[str, ...] = ("--config", OPS_CONFIG)


def ops_argv(*words: str) -> list[str]:
    """The `./rdc.sh` argv (without the script) of `ops <words>` under OPS_CONFIG."""
    return [*RDC_OPS_PREFIX, "ops", *words]


def rdc_ops(*words: str) -> str:
    """The printable `./rdc.sh --config dev ops <words>` command line."""
    return " ".join(["./rdc.sh", *ops_argv(*words)])

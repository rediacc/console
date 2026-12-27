"""`npm run vm:check`: prove the renet side (the repo shell, sync, SFTP and VS Code paths of `rdc` on the ops VMs) and the account side (private/account's suites and the account drills against a fresh dev gateway), and write the receipt the push guard reads.

    npm run vm:check [-- --changed] [--os <image>] [--parent <grand>] [--machine <name>] [--wait <s>] [--selftest] [--keep-work]
    npm run vm:check -- --windows-client <ip> [--rdc-exe <path>]
    npm run vm:check -- [--changed] --dry-run [--paths <path>[,...]]
    npm run vm:check -- [--changed] --sides <side>[,<side>]
    ./run.sh drill vmcheck [same flags]

AREAS. `.ci/config/proof-tiers.json` `tiers.vm.areas` (agent/plans/PLAN-renet-change-test-triggers.md Design item 3) splits the renet surface into license, functions, migrate, multi-vm, ceph, kube and backup. The areas a change touches are read from the same diff as the sides, with or without `--changed` (a full run cannot be the way past an area); an unresolved push base selects every area. A `vmcheck` leg names steps of this battery and runs on its worker fleet (the license area's A0 and A2.3 run even when the account side is not required). A `receipt` leg is judged by that receipt (the backup area by the backup-check receipt). An `external` leg (an e2e suite on a fleet of its own) runs after the base battery, under the same fleet lock, and only when the battery has no finding (`_external_legs`): this run's forks are torn down first, because an e2e global setup can recreate the VMs; the leg's fleet is reused when every ip runs, else brought up with its `up` recipe (`fleet_up_plan` admits only `[VAR=value ...] ./rdc.sh [--config <name>] ops up [flags]`, and every mapped recipe names the dev config (`rediacc_ci.core.ops_fleet`), so a prose recipe is NOT_VERIFIED, never skipped); a running worker whose recipe sets VM_DSK=<N> must have a root disk of N GiB or more (`_probe_disks`, one ssh per VM), else the fleet is recreated once (`_recreate`: `ops down` of the short recipe group, then its `ops up`, since `ops up` alone leaves a running VM alone and the ops VMs are development-only) and measured again, and only a disk still short is NOT_VERIFIED `fleet-disk-too-small`, naming every probed worker's measured size or `unmeasured: <why>` (a recipe that is not machine-runnable cannot be recreated and is refused with the commands); A0 has already made sure the dev gateway answers, which the e2e setup licenses against through .account-state; the leg's commands run from the console root under the suites' scrubbed environment, the last judged by `classify_e2e` from its exit code and TextFileReporter's per-test lines, and the outcome is one `X.<leg id>` row (a failed test is a failed assertion, a fleet, setup or empty run is NOT_VERIFIED). Then XR proves the parent grand is still on the worker and recreates it when the e2e setup removed it. After the run each leg is judged (`judge_areas`, recorded as the receipt's `areas`), and any leg not proven turns a VERIFIED run into NOT_VERIFIED `area-not-verified`, naming the leg, its fleet and the exact commands. A renet path in no area gets the base battery alone.

TIER B. `--windows-client <ip>` (agent/plans/PLAN-windows-lane.md D14) routes P3's `machine scan-keys`, V1.5's sync round trip, V1.6's `vscode connect --url-only`, `term connect -c` and `doctor` through a Windows client VM as extra `WC-` rows beside the Linux rows, with `rdc.exe` from `--rdc-exe <path>` or the staged bundle on `node`; it makes the renet phase required and does not combine with `--changed` or `--only`. The seam, its staging, its verdicts and its teardown are in `rediacc_ci.drills.vm_check_winclient`; the hooks here are the client's preflight at the top of `_battery`, WC-P3 after P3, the other rows after V1.7, `complete` at the end of `_battery`, and the client's teardown in `_release_forks`.

`--dry-run` prints the plan (the hits, the phases and their steps, each area's legs, suites and CI jobs, and the best verdict the run could reach) and touches nothing; `--paths` replaces the diff with the given console-relative paths, to ask what a change WOULD select.

Design 2 of agent/plans/PLAN-vm-check.md and Design 3 of agent/plans/PLAN-account-vm-check.md are the specification; each step below carries its id there.

PHASES. There are two sides, the trigger's `renet` and `account` (`rediacc_ci.proof.surfaces.SIDES`, the VM phases of `.ci/config/proof-tiers.json`). With `--changed` the sides of `Changed.sides` are required; with no `--changed`, or a push base that cannot be resolved, both are. The renet phase is P5 and V1.1-V1.7; the account phase is A1.1-A1.4, A0 and A2.1-A2.3. P0-P4 and T run on every run, P1 included, because the license drill deploys renet too and the receipt check needs `renet.built == renet.pointer` even on an account-only receipt. `phases.<side>.ran` is true only when every step of that phase recorded a row and every such row is ok. The steps, in run order:

  A1  account only. A worker thread starts the suites before P0 and they run beside P0-P3, which need no suite result; A2 and the renet phase run beside the thread (neither needs a suite result) and the thread is joined at the end of the base battery, after the renet phase and before the external legs, and the main thread then records the rows in the order below (so they follow the renet phase's rows), so a red suite never stops the run: it makes the run FAILED, the external legs still run (KEEP GOING), and T tears down what the run made. SIGINT and SIGTERM kill the suites' process group. A1.1 `npm run check:ci-account-server`, A1.2 `npm run check:ci-test-account-web`, A1.3 `npm --prefix private/account run typecheck`, A1.4 `npm --prefix private/account run typecheck:web`. Each is one assertion row with its rc and ms; a non-zero rc is a failed row carrying the last three output lines. Any failure makes the run FAILED. A1.1 and A1.2 are ci:quick gates, so they are first judged as a receipt leg (agent/plans/PLAN-proof-tree.md D1, `a1_judge`, `vm_tier.a1_leg`, the steps and gates of `tiers.vm.a1_gates`): each step is judged on its own, and a step whose gate a ci:quick receipt judged ok at this tree or at byte-equal gate inputs (a red at this very tree is never outvoted) is CARRIED: its suite does not run and its row is an ok row naming the receipt. Every other suite runs with VITEST_MAX_WORKERS from the core lease (`suite_env`, never bare). The receipt records `legs.A1 = {source: ci-quick, receipt: {step: tree}}` when both were carried, else `legs.A1 = {source: ran, run: <runId>}` with `carried: {step: tree}` naming any carried step. A1.3 and A1.4 always run.
  VM_LEGS  agent/plans/QUEUE.md `## Settings` `vm_legs` (ruling R3 of agent/plans/PLAN-local-load-github-feed.md, read by `vm_legs_mode` from the main checkout) decides where a whole run proves its external legs: `local` runs every one here; `github` (the default) runs none, records each as deferred in the receipt's `vmLegs` with the GitHub e2e jobs its area maps to (`ci_jobs`) and prints its local reproduction `npm run vm:check -- --commit <sha> --only <leg>`, and a deferred leg is no area shortfall (the ready flip and the merge judge it against those jobs, `vm_tier.stand_in_refusal`); `compare` runs every one here and lists it in `vmLegs.compared`, so the ready flip reports a GitHub job that disagrees. A deferred leg's own `--only` run merges into the VERIFIED receipt of its tree and ends the deferral.
  PREFLIGHT  before P0 and before any VM, gateway or suite work: (1) `--only` needs the FAILED receipt archived for this tree, or a VERIFIED one that deferred every leg it names under `vm_legs` (`vm_tier.only_base_refusal`) (`_only_refusal`), since its rows only ever merge into that receipt and a named leg's e2e setup runs `ops up --force`; with none the run is NOT_VERIFIED, naming why. A NOT_VERIFIED receipt takes the same rerun of the external legs it left not-verified, and of nothing else, when that is its one shortfall (`leg_rerun_refusal`: class `area-not-verified`, no stop row, a clean teardown, every required phase run, and every row and area leg that is not ok an external leg whose outcome is not-verified, such as a fleet that refused to start for want of memory); the merge then makes it VERIFIED only when every row is proven. A real failed assertion keeps the FAILED rules, and any other NOT_VERIFIED class is refused. (2) The external legs the run reaches must fit the VM disk directory (`REDIACC_VM_DISK_DIR`, default /var/lib/libvirt/images/rediacc-vms): the fleet's need is renet's own estimate (`plan_disk_need`, from private/renet/pkg/infra/vm/kvm/diskdir.go `plannedDiskBytes`), and free space plus the disks `ops up --force` replaces must cover it, else NOT_VERIFIED with renet's numbers and the cleanup hint (`disk_preflight`).
  P0  an exclusive flock on `rediacc-vm-check.lock` in the per-user runtime directory, waited for up to `--wait` seconds (`fleet-busy`). A run that gives up there judged nothing while a holder may still be running, so it writes neither `receipt.json` nor the tree archive: its record goes to `runs/<run id>/receipt.json` (`vm_tier.write_run_record`), and the summary prints where.
  P1  `go version -m private/renet/bin/renet` must carry the submodule HEAD as `vcs.revision` and `vcs.modified=false`; one `./rdc.sh --version` rebuild is tried before `renet-build-mismatch`.
  A0  account only. The dev gateway does not hot-reload, so it is reused only when it is healthy, the `started=` and `gateway_port=` of `.account-state` equal the record `.ci/cache/vm-check/gateway.json` this runner wrote when it last started one, and that record's `account` equals `rediacc_ci.proof.surfaces.account_worktree_digest`. Otherwise `lib.Drill.restart_gateway` starts it with its log at `.ci/cache/vm-check/gateway.log`, the record is rewritten (mode `started`, or `restarted` when a gateway was already answering), and `detach_gateway` leaves it running after the run for the next one to reuse (in a proof tree only under the proof cycle, `gateway_outlives_run`, since the cycle stops it when it ends). A restart rotates every dev password and may move the port, and the run says so. A start that fails, or a gateway still unhealthy after it, is `account-gateway` with the log tail.
  P4  chooses the config every later CLI call runs under. The stored token is used only when `plan status` accepts it AND the config's account server is the dev gateway of this run, so a production or bench login is never used (since 2026-11-25); that verb exits non-zero when the config holds no token at all (before 2026-10-15 it exited 0 printing "Not logged in", so P4 read an absent token as a valid one and `repo create` then refused with "Subscription token required"). Otherwise a token is minted on the running dev gateway for the dedicated login ACCOUNT_LOGIN, with a password generated per run and held in memory (`account-unavailable`). The token reaches `rdc` only as REDIACC_TOKEN in the child environment, beside REDIACC_ACCOUNT_SERVER naming the gateway that minted it: never on argv, never in the config, never printed, never in the receipt, never in a suite's or a drill's environment. A minted token also puts every later CLI call under the dev config (RDC_DEV=1, which makes `./rdc.sh` seed ~/.config/rediacc/dev.json with the gateway's address and E2E key and select it), since the default config carries the production server's E2E key and a dev-gateway response then fails "Decryption failed" (2026-10-15T05:4xZ). The operator's default config is never written on that path; only a default config that itself points at the dev gateway is kept. The minted token names the gateway at this host's address on the VM network (`wire.bridge_host`, 192.168.111.254), never localhost: the CLI sends every licence request there and the account stamps each licence's renewalUrl from that request, so a localhost token left every fork's and the grand's blob unrenewable from the worker (2026-10-20). With no interface on that network yet (a cold fleet) the token is minted on localhost for the fleet steps and re-minted on the bridge address right after P2, before anything issues a licence. The subscription of ACCOUNT_LOGIN is kept across runs (`subscription_reuse_refusal` names when it is recreated instead), since `/test/ensure-subscription` deletes it and with it every licence an earlier run issued.
  P2  `/dev/kvm` and `virsh` (`no-kvm`); `rdc ops status -o json`: the bridge (.1) and the worker (.11) both running is REUSE, neither is COLD (`ops up --basic`), anything else is `fleet-unavailable`. The worker's machine name comes from `machine list` (`worker-not-in-config`). Under the dev config a worker absent from it is registered as OPS_WORKER_NAME (`machine add`), and a `--machine` name absent from it is `worker-not-in-config` naming the command; a dev config that cannot be listed ("Decryption failed") is `account-unavailable`.
  P3  `machine scan-keys <worker>` before any other ssh, then the worker's /etc/os-release, which under `--os` must match a reused fleet (`fleet-os-mismatch`). A config with no SSH key (`config ssh show` says `embedded: no`) gets the key the ops VMs authorize (`config ssh set --key`, the license drill's step), since the CLI would otherwise offer ~/.ssh/id_rsa or id_ed25519, which the VMs reject; a config holding another key is never overwritten, and a failing `config ssh show` leaves the config alone and lets P5 judge. P3's own os-release probe uses the drill's key, not the CLI's, so its failure stays `fleet-unavailable`; the CLI's key is first used by the leftover check's `repo list`, where an ssh authentication refusal is `worker-ssh-key`.
      Then, also on an `--only` run and before any step creates anything, the LEFTOVER CHECK (`find_fleet_leftovers`): renet's repository list and every `rediacc-docker-*.service` read as root on the worker (`inventory_script`), the newest earlier receipt (`prior_receipt`) and the run's `repo list`. A worker repository counts when the earlier receipt's teardown named it (by guid or name) or its name is this harness's (`harness_repo_name`); a live daemon counts when no repository of the run's config has its network id. Any of them ends the run NOT_VERIFIED `fleet-leftovers`, naming each one with `sudo renet repository delete --name <guid> --force --stop-docker --datastore /mnt/rediacc --network-id <N>` (or `systemctl disable --now` for a daemon with no repository); nothing is deleted, and the leftovers ride into T's leftovers so the next run names them until they are gone. An unreadable inventory is `fleet-leftovers` too, since unchecked is not clean. The one exemption, said aloud, is a config-listed `<parent>:vmc-` fork older than an hour, which P5's sweep deletes on the same run (2026-11-06: run 7 failed U1, K1.5 and K1.9 on run 6's orphan fork and its U2 parent, not on its own tree).
  A2  account only, against the worker: A2.1 `PYTHONPATH=.ci python3 -m rediacc_ci.drills.universe --no-restart`, A2.2 `PYTHONPATH=.ci python3 -m rediacc_ci.drills.transfer --no-restart`, A2.3 `PYTHONPATH=.ci python3 -m rediacc_ci.drills.license --legs c,d,e,f --no-restart --seed-repo --vm <worker ip>`. Each drill is judged by its summary line (`%d assertions: %d passed, %d failed`, `classify_drill`): a failed assertion is a failed row naming the drill and the failed assertions by number and description (the row's `failedAssertions`, and the head of its evidence); rc 0 with a positive count and the PASSED line is ok; a SKIPPED line, 0 assertions, or rc 0 with no summary line at all is `account-drill-skipped`; anything else, such as a non-zero rc with no summary (a preflight `SystemExit`), is `account-drill-setup`. All three run; a failed row makes the run FAILED, otherwise the first could-not-judge class makes it NOT_VERIFIED, and either way the renet phase and the external legs still run and the A1 rows are still recorded at the join (KEEP GOING). A2 runs before P5 because the license drill deploys `bin/renet` to the worker, and P5 re-uploads that same binary before the V-steps; there is one licensed build, so neither rebuilds it.
  P5  renet only. The parent must be a grand on the worker. When it is missing and the worker's configured address is on the ops VM network (OPS_VM_NETWORK, the predicate of packages/cli/src/utils/ops-vm.ts), the check creates it with `repo create <parent> -m <worker> --size 2G` under P4's credential, says so and records the creation as a P5 row: the ops VMs are development-only (operator ruling 2026-10-15, .claude/agents/ops-vms.md), so that step is never an operator's. A failed create is `parent-grand-missing` naming the CLI's error; on any other worker a missing grand stays `parent-grand-missing` naming the command for the operator. Stale `vmc-` forks of the parent older than an hour are deleted on every path once `repo list` answers, before the grand is judged (a missing grand that is then created included), nothing else is touched. A grand that is present but whose installed licence names another account server than the run's (`grand_licence_origin`, read with PROBE_LICENSE_SCAN) is deleted, its licence state purged, and created again on an ops VM worker, and is `parent-grand-foreign-licence` naming the commands on any other: since renet binds a repository to the organization of its first licence (renet 3b3c7635, PLAN-free-tier-org-binding D2) and a fork carries its grand's binding, a fork licensed by this run's gateway under a grand another gateway licensed is refused at its up phase (2026-12-21, vmc-12212014-d97864: V1.1, G1, L1, K2 and K3 failed `repository is bound to another organization`, the grand licensed by the main checkout's gateway and the forks by the proof tree's).
  V1.1-V1.7  renet only: two forks, cross-repo read-only denial, the positive set, isolation, sync round trip, VS Code URL and SFTP confinement.
  REUSE  renet only, after A2 and before P5 (agent/plans/PLAN-proof-tree.md D8, `renet_reuse`): the renet leg is keyed on the sha256 of the `bin/renet` P1 proved and the cli-remote digest with the renet phase's instrument (`vm_tier.renet_leg_key`). When a VERIFIED receipt (the main checkout's on a pinned run) ran the renet phase at an equal key (`vm_tier.renet_leg_source`), P5, V1.1-V1.7, U1 and the extra drills do not run: each records one ok row naming that receipt's run id and tree, and the receipt records `legs.renet = {source: reused, receipt: {runId, tree}, key}`. Otherwise they run and `legs.renet = {source: ran, run, key}`. An account-only commit moves neither half of the key, so such a run skips the fleet legs; a rebuilt renet, a cli-remote edit or an instrument edit runs them. A `--windows-client` run always runs them.
  X   the external legs and XR, described under AREAS; they run after the base battery ends with the A1 join (after V1.7, U1 and the extra steps, or after A2 when the renet side is not required), and they run even when the battery has a finding (KEEP GOING).
KEEP GOING. A finding in a phase step ends neither the phase nor the run: each phase step runs through `_guarded`, and a step that failed or could not judge is BROKEN; a later step whose `_ONLY_DEPS` prerequisites name a broken step is recorded as a skip row (`skipped: needs <id>, which failed`, `which could not judge (<class>: ...)` or `which was skipped (needs <id>)`, a failed prerequisite named before a skipped one) and does not run, and is broken in turn, so a chain of prerequisites skips to its end; every other step runs. So a failed V1.1 skips V1.2-V1.7 and the extra drills that need its forks, a P5 that cannot judge skips every step that needs the parent, and U1 and the steps that need neither still run. The verdict is unchanged in kind: any failed row makes the run FAILED, and its reason names the first failed row and counts the others by id; with no failed row the first could-not-judge class is the reason, and later classes are appended to its detail. P0-P4 and A0 are the run's preconditions, so a NotVerifiedError there, an interrupt or a crash still ends the run.
  T   in `finally`, also after SIGINT and SIGTERM (a handler raises `RunInterruptedError`): `vscode cleanup`, `repo delete` of this run's forks (unless X already tore them down), a `repo list` proving neither tag remains, the purge of the deleted forks' licence state (`lib.purge_license_state_script` through `term connect <worker> -c`, which first proves renet no longer lists the guid: renet keeps a deleted repo's blobs and `license renew` retries every one), `ops down` only for a fleet this run started, the stop of the account server an external leg left running (`_stop_leg_servers`: `start_backup_plane`'s `start_account` keeps it up in its own session by design and records its listener pid in `${RUNNER_TEMP:-/tmp}/account-for-e2e.pid`; a pid that file came to name during the run and that still runs from inside the run's root has its process group stopped, and one that will not stop is a leftover), then the lock. The P5 sweep purges the licence state of the stale forks it deletes the same way. Leftovers turn a VERIFIED run into NOT_VERIFIED `teardown-failed`; a FAILED run stays FAILED and its detail lists them. A gateway A0 started, or teardown revived, is detached and stays up, except in a proof tree outside the proof cycle, where the drill's teardown stops its process group (`gateway_outlives_run`).

THE RULES. Every VM action goes through `./rdc.sh`. Nothing here sets or clears REDIACC_AGENT, CLAUDECODE or REDIACC_ALLOW_*: a verb the CLI's agent guard refuses makes the run NOT_VERIFIED `agent-policy-refused` with the refusal's first line (inside a phase step the run goes on with the steps that do not need that one, KEEP GOING). The guard variables set are REDIACC_DRILL_RAW_READ, only on the child of a row whose raw read is its point (V1.3 `docker ps` and `renet compose -- ps`, I1.4, K2), naming that one command by its sha256 (`lib.raw_read_env`) so the CLI's dedicated-wrapper guard lets it through, and REDIACC_SKIP_FILE_WRITE_GUARD=1, only on the child of a V1.3 write row: the CLI's file-write guard (packages/cli/src/utils/repo-context-guard.ts) refuses `echo x > f` through `term connect` in an agent session with "File write detected", and that variable is its documented usability override (docs/environment-variables.md), not a security boundary. The raw `ssh` probes and the `sftp -b` leg are built from the constants below, the leg under `-F` with a config built from the alias block `vscode connect` wrote. Nothing is uploaded with scp. Suites and drills run under this process's environment with DRILL_ENV_SCRUB removed, never under `child_env()`, so a declared keyring skip (DRILL_EXPECT_NO_KEYRING) cannot turn into a pass and the minted token never reaches a drill.

VERDICTS. VERIFIED exit 0 (assertions ran, none failed, every required phase ran, teardown clean); FAILED exit 1 (an assertion failed); NOT_VERIFIED exit 77 (the check could not judge). A required phase whose steps did not all run ok, with no other finding, is NOT_VERIFIED `phase-not-run`. A run that recorded no assertion is never VERIFIED. `--selftest` touches no machine: it feeds one planted failing assertion through the same `verdict` the real run uses and exits non-zero, printing "selftest fired as designed" only when that verdict came out FAILED.

EVIDENCE. Each A1 suite's and A2 drill's full stdout and stderr is kept in `.ci/cache/vm-check/runs/<run id>/<step>-<name>.log` (the newest RUNS_KEEP run directories are kept), its row carries that path as `log`, and the receipt carries the directory as `runDir`. A row's `evidence` stays clipped to 200 bytes, so the log is where a failure is read in full.

`--changed` evaluates `rediacc_ci.proof.surfaces` in worktree mode against the newest commit on the branch whose own receipt the push guard admits, recorded as `trigger.verifiedBase`, or against the push base when there is none (`with_verified_base`, agent/plans/PLAN-vmcheck-incremental.md V2); `--base <ref>` replaces that base with the named ref (recorded as `trigger.base`, `via` `--base`; an unknown ref exits with a message and runs nothing), which is how a run on `main` diffs against a tag; with no hit it prints the no-op line, writes no receipt and exits 0. The receipt is schema 3 (`rediacc_ci.proof.vm_tier`): the shared envelope (`tier`, `tree`, `head`, `dirty`, `inputs`, `surfaces`, `submodules`, `renet`) plus `phases`, `gateway` and `trigger.sides`. Receipts of an earlier schema no longer count, and a run that finds some says so once.

`--sides <side>[,<side>]` (`renet`, `account`) narrows the required phases to the named sides after the trigger has chosen them (`_narrow_sides`): a side the change requires and `--sides` does not name is dropped, and when renet is not named the touched areas are dropped too, so no external leg, disk preflight, receipt leg (the backup check) or area step runs. The receipt records `trigger.narrowed` (`sides`, `dropped`, `areas`) while `trigger.sides` keeps every side the change touched; the push guard reads such a receipt as `phase-missing` for a dropped side and never leaves that side to its VERIFIED base (`vm_tier`, A NARROWED RECEIPT). A narrowed run never replaces a same-tree VERIFIED archive that ran a side it did not: its record goes to `runs/<run id>/receipt.json` (`vm_tier.narrowed_replace_refusal`), unless that archive is the VERIFIED `--sides` run of the other side at the same commit, when the two are one full proof and one paired receipt replaces the archive (`vm_tier.pair`, A NARROWED PAIR; operator ruling ASKED:2026-12-09T08:20Z). Naming no side the change requires verifies nothing, writes no receipt and exits 0, as the no-op line does. It does not combine with `--only`, `--failed` or `--dry-run`, and `--windows-client` needs renet named.

The whole flow runs through `Host` and `Account`, so the tests drive it with a fake host and a fake account and never reach a VM, a gateway or a suite.
"""

from __future__ import annotations

import argparse
import contextlib
import dataclasses
import datetime
import fcntl
import hashlib
import http.cookiejar
import importlib
import json
import os
import pathlib
import re
import secrets
import shlex
import shutil
import signal
import subprocess
import sys
import threading
import time
import traceback
import urllib.parse
from typing import TYPE_CHECKING, Any, ClassVar, Protocol

from rediacc_ci import log, paths, runtmp
from rediacc_ci.core import host_slots, prepare_lock
from rediacc_ci.core.ops_fleet import ops_argv, rdc_ops
from rediacc_ci.dev import land_phase, land_preflight, land_queue
from rediacc_ci.drills import (
    backup_check_trigger,
    converge_preflight,
    down_before_kill,
    gpu_grants,
    lib,
    lifecycle_privilege,
    repo_resources,
    session_teardown,
    tenant_isolation,
    upgrade_converge,
    vm_check_winclient,
    vm_ssh,
    wire,
)
from rediacc_ci.proof import surfaces as trigger
from rediacc_ci.proof import vm_tier as receipt_mod
from rediacc_ci.well_known import DATASTORE_PATH

if TYPE_CHECKING:
    from collections.abc import Callable, Collection, Mapping, Sequence

NAME = "vm:check"
EXIT_VERIFIED = 0
EXIT_FAILED = 1
EXIT_NOT_VERIFIED = 77
# An unpinned run refused because a land is moving the checkout it would build from (`land_in_progress`).
EXIT_LAND_RUNNING = 2
EXIT_CODES = {
    receipt_mod.VERIFIED: EXIT_VERIFIED,
    receipt_mod.FAILED: EXIT_FAILED,
    receipt_mod.NOT_VERIFIED: EXIT_NOT_VERIFIED,
}

LOCK_NAME = "rediacc-vm-check.lock"
DEFAULT_WAIT_S = 600
DEFAULT_PARENT = "vmcheck-base"
DEFAULT_NET_BASE = "192.168.111"
BRIDGE_SUFFIX = ".1"
WORKER_SUFFIX = ".11"
REUSED = "reused"
COLD = "cold"

ACCOUNT_LOGIN = "vm-check@rediacc.dev"
ACCOUNT_PLAN = "PROFESSIONAL"
MINT_LABEL = "vm-check"
# The name the worker is registered under in the dev config when that config does not hold it yet.
OPS_WORKER_NAME = "ops-worker"
TOKEN_SCOPES = ("license:read", "license:activate", "subscription:read")
# Issuances a kept ACCOUNT_LOGIN subscription must still have this month (`maxRepoLicenseIssuancesPerMonth` minus `repoLicenseIssuances.used`, private/account subscription.service.ts claimRepoLicenseIssuanceSlot) before P4 reuses it: a run issues its two forks' licences and at most a reissue of the grand, so 50 covers many runs, and a subscription short of it is recreated rather than left to refuse a fork mid-run.
ISSUANCE_HEADROOM = 50
# The statuses the account's issuance path (resolveEntitledSubscription) entitles at the subscription's own plan; `grace` falls back to COMMUNITY, `suspended` and `expired` refuse.
REUSABLE_STATUSES = ("active", "inactive")

# The development-only ops VM network, the /24 packages/cli/src/utils/ops-vm.ts exempts from the agent-mode grand guards (VM_NETWORK.BRIDGE_IP in @rediacc/shared). Like that predicate it ignores VM_NET_BASE: an environment variable cannot widen what counts as disposable.
OPS_VM_NETWORK = "192.168.111"
GRAND_SIZE = "2G"
# The worker's installed licences with the account server each renews against (`currentRenewalUrl`), read as root over the drill's ssh: P5 compares the grand's with the run's gateway.
PROBE_LICENSE_SCAN = "sudo -n renet repository license-scan --all-datastores --output json"
# The CLI's refusal when the worker's datastore was never prepared ("Machine '<ip>' datastore at /mnt/rediacc is not BTRFS").
NO_DATASTORE = "is not BTRFS"
# The CLI's refusal when the config still lists the repo: `ops down` destroys the VMs (and the grand with them) but the local config keeps the entry (VC7(b), 2026-10-20).
STALE_CONFIG_ENTRY = "already exists in config"

TAG_PREFIX = "vmc"
STALE_FORK_S = 3600
# Forks A and B of V1.1, I1's throwaway fork C (tenant_isolation.fork_c_tag), G1's forks D and E (gpu_grants.fork_tags), and L1's fork F (lifecycle_privilege.fork_tag).
FORK_TAG = re.compile(r"^vmc-(\d{8})-([0-9a-f]{6})-[a-j]$")
MOUNTS = DATASTORE_PATH + "/mounts"
GUARDED_FILE = ".rediacc.json"
READ_ONLY = "Read-only file system"
# Since the private repo view (PLAN-sandbox-tenant-separation RB, renet 20a7c86) another repo's mount is detached from a session, so its files are not there at all: the stronger refusal.
NOT_VISIBLE = "No such file or directory"
# The detached mount leaves a stub directory a session may traverse but not open: `ls -A <mount>` then fails with `cannot open directory '<mount>': Permission denied`, a genuine refusal as well.
NOT_LISTABLE = "Permission denied"
VSCODE_ABSENT = "VS Code not found"
URI_PREFIX = "vscode-remote://ssh-remote+"
SYNC_BIG_BYTES = 1024 * 1024

# The raw probes: read-only, and the only ssh/sftp argv this module builds besides `sftp -b` below.
PROBE_RENET_HASH = "renet hash"
PROBE_OS_RELEASE = '. /etc/os-release && printf "%s %s\\n" "$ID" "$VERSION_ID"'
# A VM's root disk in bytes: the virtio disk the ops VMs boot from, else the whole disk under the root mount (`lsblk -s` walks from the root partition down to its disk, the smallest one when an LVM root spans several, and `findmnt -v` drops a btrfs `[/subvol]` suffix lsblk would refuse; a filesystem size from `df` would read below the disk size and refuse a worker built at exactly VM_DSK).
PROBE_ROOT_DISK = (
    "lsblk -b -d -n -o SIZE /dev/vda 2>/dev/null"
    ' || lsblk -b -n -s -o SIZE,TYPE "$(findmnt -n -v -o SOURCE /)"'
    " | awk '$2 == \"disk\" {print $1}' | sort -n | head -n 1"
)
GIB = 1 << 30
# No `-q`: an alias that does not resolve or a key ssh refuses must reach the row's evidence.
SFTP_BATCH = ("sftp", "-o", "BatchMode=yes")
# A refused sftp leg counts as confinement only when the server says so; a dropped connection or a missing path is not a refusal.
# The client's own wording for its side: `Couldn't open local file "<p>" for reading` and `local open "<p>": <reason>`. The word `local` inside a quoted server path (`dest open "/srv/local/x": Failure`) is not that wording.
SFTP_LOCAL_LINE = re.compile(r'^[^"\n]*\blocal (?:file\b|[a-z]+ ")', re.IGNORECASE)
SFTP_DENIAL = re.compile(
    r"permission denied|read-only file system|operation not permitted"
    # The server's own path-bearing answer for a file the session cannot see (the private repo view detaches other repos' mounts). Never a bare "no such file", which ssh also prints for a missing identity file.
    # Every run is bounded: the lead-in holds no quote, the path is quote-free, and the tail is a few characters, so a long line from the server cannot backtrack quadratically.
    r"""|(?:couldn't \w+(?: on)?|remote \w+)[^"\n]*"[^"\n]+"[^"\n:]{0,16}: no such file""",
    re.IGNORECASE,
)
# sftp-server answers a refused write with the bare SSH2_FX_FAILURE status, which sftp prints as `dest open "<path>": Failure` (put) or `remote setstat "<path>": Failure` (chmod). Such a line is a refusal only when its path is the neighbour's; the 2026-10-15 run's legs were confined but read as "not refused".
SFTP_STATUS_FAILURE = re.compile(
    r'^\s*[a-z][a-z ]*"([^"\n]+)":\s*Failure\s*$', re.IGNORECASE | re.MULTILINE
)
# ssh's own failed login (`user@host: Permission denied (publickey,password).`) is not a server-side refusal: the connection never authenticated, so nothing was confined. The method list is hyphenated words joined by single commas, with an optional trailing comma: the comma is the only separator, so each character has one way to match and a line with no closing paren fails in linear time.
SSH_AUTH_FAILURE = re.compile(
    r"permission denied \([a-z-]+(?:,[a-z-]+)*,?\)|too many authentication failures",
    re.IGNORECASE,
)


def sftp_refused(output: str, path: str = "") -> bool:
    """True when the sftp output holds a refusal from the server's side of an authenticated session: a denial, or a `Failure` status line naming `path` or a file under it. Lines that report an ssh authentication failure are set aside first, so a connection-level failure is never a refusal."""
    # A line about a LOCAL file is the client's own error (a missing source), never the server confining the session.
    text = "\n".join(
        ln
        for ln in output.splitlines()
        if not SSH_AUTH_FAILURE.search(ln) and not SFTP_LOCAL_LINE.search(ln)
    )
    if SFTP_DENIAL.search(text):
        return True
    if not path:
        return False
    prefix = path.rstrip("/") + "/"
    return any(
        m.group(1) == path or m.group(1).startswith(prefix)
        for m in SFTP_STATUS_FAILURE.finditer(text)
    )


def shell_refused(text: str, path: str) -> bool:
    """True when a failed remote shell command was refused by the server's side: a read-only filesystem, or the other repo's file absent for NAMING `path`. A `No such file` line that names another path (ssh's own `Warning: Identity file ... not accessible`) is not a refusal."""
    lines = [ln for ln in text.splitlines() if not ln.lstrip().lower().startswith("warning:")]
    return any(READ_ONLY in ln or (NOT_VISIBLE in ln and path in ln) for ln in lines)


def listing_refused(text: str, path: str) -> bool:
    """True when a failed `ls` of another repo's mount was refused: any `shell_refused` form, or the detached mount's stub refusal exactly, `ls: cannot open directory '<path>': Permission denied` with `path` itself quoted. A listing that succeeds, a `Permission denied` on a path under or beside `path` (`<path>/x`, `<path>2`), or one in any other wording is not a refusal."""
    if shell_refused(text, path):
        return True
    stub = re.compile(
        r"(?:^|[\s:])ls: cannot open directory '%s': %s(?=$|[\s\"])"
        % (re.escape(path.rstrip("/")), re.escape(NOT_LISTABLE))
    )
    lines = [ln for ln in text.splitlines() if not ln.lstrip().lower().startswith("warning:")]
    return any(stub.search(ln) for ln in lines)


def mount_absent(text: str, path: str) -> bool:
    """True when `mountpoint <path>` (the printing form, never `-q`) said nothing is mounted at `path` in the session: `<path> is not a mountpoint` (the detached mount's stub directory) or `No such file or directory` on a line naming `path` (A cannot see it at all). Only a positive answer for the exact path counts: `is a mountpoint`, a sibling or child path, an empty answer or a CLI envelope is not, so a failed `term connect` can never read as an absent mount."""
    bare = path.rstrip("/")
    absent = re.compile(r"(?:^|\s)%s/? is not a mountpoint\s*$" % re.escape(bare))
    missing = re.compile(r"(?:^|[\s:])%s/?: %s\s*$" % (re.escape(bare), re.escape(NOT_VISIBLE)))
    return any(absent.search(ln) or missing.search(ln) for ln in text.splitlines())


# The CLI's file-write guard, and the one override the V1.3 write rows pass (see THE RULES).
SKIP_FILE_WRITE_GUARD = "REDIACC_SKIP_FILE_WRITE_GUARD"
WRITE_ROW_ENV = {SKIP_FILE_WRITE_GUARD: "1"}
# `renet compose -- ps` needs a compose file in the mount, and the grand is empty; the smallest valid one is uploaded into fork A, never into the grand.
COMPOSE_FILE = "docker-compose.yml"
COMPOSE_BODY = "services: {}\n"
# vi is absent on the ops VM image (Ubuntu 24.04 ships no editor). The same temp-file-plus-rename write vi does is then asserted with `sed -i`: the content changes and the inode is new.
VI_PROBE = "command -v vi"
VI_WRITE = "vi -es -c wq ~/v"
SED_WRITE = (
    "printf 'vmc\\n' > ~/v && before=$(stat -c %i ~/v) && sed -i 's/^vmc$/vmc-sed/' ~/v"
    ' && test "$(cat ~/v)" = vmc-sed && test "$(stat -c %i ~/v)" != "$before"'
)
# Fixture entries a privileged sync never carries: it passes --no-links (packages/cli/src/remote/sync/rsync.ts) and the renet gateway refuses symlinks by design, so the link must be ABSENT on the remote rather than equal.
SYNC_DROPPED = ("link",)
# The user a sync's created directories must belong to (the owner and the group of the repo mount's files).
UNIVERSAL_USER = "rediacc"
# Where `vscode connect` writes its aliases: getSSHHome()/.ssh/config_rediacc (packages/cli/src/remote/vscode/sshConfig.ts), which on WSL is the Windows home under the drive mounts, never read by a plain `sftp <alias>`.
ALIAS_CONFIG = "config_rediacc"
WINDOWS_DRIVE_PATH = re.compile(r"^([A-Za-z]):[\\/](.*)$")


def alias_block(text: str, alias: str) -> list[str] | None:
    """The directive lines of the `Host <alias>` block in an ssh config, stripped; None when no block names it."""
    block: list[str] | None = None
    for line in text.splitlines():
        words = line.split()
        # A Host line lists several patterns, and a Match line ends a Host block as surely as another Host does (review 5a9861e8.4).
        if words and words[0].lower() in ("host", "match"):
            if block is not None:
                return block
            if words[0].lower() == "host" and alias in words[1:]:
                block = []
            continue
        if block is not None and line.strip() and not line.strip().startswith("#"):
            block.append(line.strip())
    return block


def drive_path(value: str, drive_root: str = "/mnt") -> str:
    """A config value with its quotes stripped and a Windows drive path (`C:/Users/x`, `C:\\Users\\x`) spelled as the WSL mount sees it (`/mnt/c/Users/x`); any other value unchanged."""
    value = value.strip().strip('"')
    match = WINDOWS_DRIVE_PATH.match(value)
    if not match:
        return value
    return "%s/%s/%s" % (
        drive_root.rstrip("/"),
        match.group(1).lower(),
        match.group(2).replace("\\", "/"),
    )


# First-line markers of a refusal by the CLI's agent guard (packages/cli/src/utils/agent-guard.ts, command-policy.ts).
AGENT_REFUSALS = (
    "agent mode",
    "agent environments",
    "Agents cannot",
    "Agent-initiated overrides",
    "not available on fork repositories",
    "origin could not be verified",
    # The file-write guard (packages/cli/src/commands/term.ts enforceFileWriteGuard); the write rows pass its override, so seeing it means the CLI no longer honours that.
    "File write detected",
)

# What a step can raise that still ends in a receipt and a teardown; anything else propagates after the teardown in `finally`.
CRASHES = (
    OSError,
    RuntimeError,
    ValueError,
    KeyError,
    TypeError,
    AttributeError,
    subprocess.SubprocessError,
)

# The image names `ops up --os` accepts are `<distro>-<version>`; /etc/os-release spells a few distros differently.
OS_ALIASES = {"oracle": "ol", "opensuse": "opensuse-leap"}

# --------------------------------------------------------------------------- the two phases

SIDE_RENET = trigger.SIDE_RENET
SIDE_ACCOUNT = trigger.SIDE_ACCOUNT
# A drill step that lives in its own module and registers here once: (step id, the steps a `--only` run of it drags in, the live function that takes the running VmCheck and records its rows under that id). The renet phase lists it, `--only` resolves its dependencies (transitively, `only_deps`) and the run calls it after U1, in this order; a later drill is one more entry.
EXTRA_RENET_STEPS: tuple[tuple[str, tuple[str, ...], Callable[[Any], None]], ...] = (
    tenant_isolation.STEP,
    session_teardown.STEP,
    converge_preflight.STEP,
    gpu_grants.STEP,
    lifecycle_privilege.STEP,
    down_before_kill.STEP,
    repo_resources.STEP_K2,
    repo_resources.STEP_K3,
)
# Every step id of a phase; the phase ran only when each recorded a row and every such row is ok.
PHASE_STEPS: dict[str, tuple[str, ...]] = {
    SIDE_RENET: (
        "P5",
        "V1.1",
        "V1.2",
        "V1.3",
        "V1.4",
        "V1.5",
        "V1.6",
        "V1.7",
        "U1",
        *(step_id for step_id, _deps, _fn in EXTRA_RENET_STEPS),
    ),
    SIDE_ACCOUNT: ("A1.1", "A1.2", "A1.3", "A1.4", "A0", "A2.1", "A2.2", "A2.3"),
}
# --------------------------------------------------------------------------- areas

# The steps a run always takes before any phase step: the lock, the build identity, the account token, the fleet and the keys.
INFRA_STEPS = ("P0", "P1", "P4", "P2", "P3")
# The A2 drills a `vmcheck` area leg may name alone (the license area names A2.3); the rest of the account phase is the account side's.
A2_STEPS = ("A2.1", "A2.2", "A2.3")
LEG_OK = "ok"
LEG_FAILED = "failed"
LEG_NOT_RUN = "not-run"
LEG_NOT_VERIFIED = "not-verified"
# An `external` leg's ledger row is `X.<leg id>`; `judge_leg` reads it back by that id.
EXTERNAL_ROW = receipt_mod.EXTERNAL_ROW
# A leg a `vm_legs=github` run left to GitHub (`VmCheck._external_legs`): no area shortfall, judged at the ready flip.
LEG_DEFERRED = "deferred"
# The row that proves the parent grand is still on the worker after the external legs (an e2e global setup may have reset the fleet).
RESTORE_ROW = "XR"
# A row's `outcome` when the leg could not be judged (its fleet would not come up, its setup failed, or it ran no test): NOT_VERIFIED, never a failed assertion.
OUTCOME_NOT_VERIFIED = "not-verified"
# How `_guarded` marks a step it skipped because a prerequisite was broken; `_blocked_by` names a failed prerequisite before such a one.
SKIPPED_BROKEN = "was skipped"
EXTERNAL_TIMEOUT_S = 5400
# The account server an external leg's `start_backup_plane` starts through `rediacc_ci.testrun.start_account` runs in a session of its own and is left running on success by design (a CI step hands it to the next step), recording its listener pid in `${RUNNER_TEMP:-/tmp}/<LEG_SERVER_PID_FILE>`. A run that left it up held the proof tree past its end and the next proof cycle's freeze refused (2026-12-10, run of 01:50Z: `npm exec tsx src/entry/node.ts`, PORT=4900, started 02:42Z by leg backup-large-2g), so T stops every server whose pid that file came to name during the run (`_stop_leg_servers`).
LEG_SERVER_PID_FILE = "account-for-e2e.pid"
LEG_SERVER_GRACE_S = 15.0
FLEET_UP_TIMEOUT_S = 1800
# The flags a fleet's `up` recipe may pass to `./rdc.sh ops up` (packages/cli/src/commands/ops/up.ts); `--os` takes a value.
OPS_UP_FLAGS = frozenset(("--basic", "--parallel", "--lite", "--skip-orchestration", "--force"))
OPS_UP_VALUE_FLAGS = frozenset(("--os", "--backend"))
# How rdc.sh and the CLI mark their own progress lines on stderr (`→ Starting CLI`, `✓ Renet available`).
CLI_STARTUP_MARKS = ("→ ", "✓ ")
ENV_ASSIGNMENT = re.compile(r"^([A-Z][A-Z0-9_]*)=(.*)$", re.DOTALL)
# One finished test as TextFileReporter logs it (`[<iso>] <title path> (<s>s, <status>)`); a retried test logs once per attempt and the last line wins.
E2E_TEST_LINE = re.compile(
    r"^\[\d{4}-\d\d-\d\dT[^\]]+\] (?P<title>.+) \(\d+(?:\.\d+)?s, (?P<status>passed|failed|timedOut|skipped|interrupted)\)\s*$",
    re.MULTILINE,
)
E2E_SUMMARY_LINE = re.compile(r"\[TextFileReporter\] Summary: (\S+)")
# The zero-skip gate's two refusals (`testrun/e2e.py judge_skips`); its pass line, "Zero-skip gate: 0 skipped tests", is no refusal.
E2E_SKIPPED_REFUSED = re.compile(r"Zero-skip gate: [1-9]\d* test\(s\) were SKIPPED")
E2E_ZERO_SKIP_REFUSED = re.compile(
    r"Zero-skip gate(?:: [1-9]\d* test\(s\) were SKIPPED| ON but no E2E_SKIPPED sentinel)"
)
# Why a run stopped before its tests, most specific first: renet's own refusal (a reset refused by its disk check), then the bridge setup's error.
E2E_SETUP_CAUSE = (
    re.compile(r"cluster startup failed: (.+)"),
    re.compile(r"Setup failed: (.+)"),
)
E2E_NO_SENTINEL = re.compile(r"Zero-skip gate ON but no E2E_SKIPPED sentinel found[^\n]*")
E2E_BAD = ("failed", "timedOut", "interrupted")
E2E_OK = "ok"
E2E_FAILED = "failed"
E2E_NOT_VERIFIED = "not-verified"


def fleet_up_plans(fleet: trigger.Fleet) -> list[tuple[dict[str, str], list[str]]] | None:
    """The plan of each recipe a fleet declares, its own group first, or None when any recipe is not runnable."""
    plans = [recipe_plan(recipe) for recipe in (fleet.up, *fleet.also_up)]
    return None if any(p is None for p in plans) else [p for p in plans if p is not None]


def fleet_up_plan(fleet: trigger.Fleet) -> tuple[dict[str, str], list[str]] | None:
    """The plan of a fleet's own `up` recipe."""
    return recipe_plan(fleet.up)


def plan_ips(
    fleet: trigger.Fleet, plans: Sequence[tuple[dict[str, str], list[str]]], index: int
) -> list[str]:
    """The fleet's ips one plan brings up: a recipe naming VM_NET_BASE owns that subnet, and the plan naming none owns the rest."""
    base = plans[index][0].get("VM_NET_BASE", "")
    if base:
        return [ip for ip in fleet.ips if ip.startswith(base + ".")]
    others = [p[0]["VM_NET_BASE"] for p in plans if p[0].get("VM_NET_BASE")]
    return [ip for ip in fleet.ips if not any(ip.startswith(o + ".") for o in others)]


def recipe_plan(recipe: str) -> tuple[dict[str, str], list[str]] | None:
    """(environment, `./rdc.sh` argv) of a fleet's `up` recipe, or None when the recipe is not the machine-runnable shape `[VAR=value ...] ./rdc.sh [--config <name>] ops up [flags]` (`test_every_mapped_fleet_is_runnable` holds the live map to it, and `test_ops_remedies` holds every mapped recipe to naming its config)."""
    try:
        words = shlex.split(recipe)
    except ValueError:
        return None
    env: dict[str, str] = {}
    while words and ENV_ASSIGNMENT.match(words[0]):
        match = ENV_ASSIGNMENT.match(words.pop(0))
        if match is None:
            return None
        env[match.group(1)] = match.group(2)
    if words[:1] != ["./rdc.sh"]:
        return None
    # A bare `./rdc.sh ops up` would run under the default (production) config, the POLICY_UNJUDGED trap, so only the shape that names its config is runnable (review c124eedc.2).
    if words[1:2] != ["--config"] or len(words) < 3:
        return None
    lead = 3
    if words[lead : lead + 2] != ["ops", "up"]:
        return None
    args = words[1:]
    rest = words[lead + 2 :]
    while rest:
        flag = rest.pop(0)
        if flag in OPS_UP_VALUE_FLAGS and rest and not rest[0].startswith("-"):
            rest.pop(0)
        elif flag not in OPS_UP_FLAGS:
            return None
    return env, args


def disk_bytes(out: str) -> int | None:
    """The byte count `PROBE_ROOT_DISK` printed (its last integer line), or None when it printed none."""
    numbers = [line.strip() for line in out.splitlines() if line.strip().isdigit()]
    return int(numbers[-1]) if numbers else None


def disk_floors(
    fleet: trigger.Fleet, plans: Sequence[tuple[dict[str, str], list[str]]]
) -> list[tuple[str, int, int]]:
    """(ip, GiB, plan index) for every worker VM whose plan sets VM_DSK=<GiB>: a fleet already running with smaller disks is not the fleet the recipe asks for. The bridge of each plan (`.1`, or `.<VM_BRIDGE>`) is not a worker."""
    floors: list[tuple[str, int, int]] = []
    for index, (env, _args) in enumerate(plans):
        size = env.get("VM_DSK", "")
        if not size.isdigit():
            continue
        bridge = env.get("VM_BRIDGE", BRIDGE_SUFFIX.lstrip("."))
        floors += [
            (ip, int(size), index)
            for ip in plan_ips(fleet, plans, index)
            if ip.rsplit(".", 1)[-1] != bridge
        ]
    return floors


def loose_disk_floors(fleet: trigger.Fleet) -> list[tuple[str, int, int]]:
    """(ip, GiB, 0) for every worker of a fleet whose up recipes are not the machine-runnable shape: the smallest `VM_DSK=<GiB>` any of its recipes spells, since which recipe brought up which VM is not known. A fleet below even that is not the fleet any recipe asks for."""
    sizes = [
        int(m.group(1))
        for recipe in (fleet.up, *fleet.also_up)
        for m in [re.search(r"\bVM_DSK=(\d+)\b", recipe)]
        if m
    ]
    if not sizes:
        return []
    bridge = BRIDGE_SUFFIX.lstrip(".")
    return [(ip, min(sizes), 0) for ip in fleet.ips if ip.rsplit(".", 1)[-1] != bridge]


# Renet's own disk preflight (private/renet/pkg/infra/vm/kvm/diskdir.go): a disk-backed directory must hold `plannedDiskBytes` (DISK_FILL_RATIO of every virtual disk) before `ops up` creates a VM, the disks it deletes first (`reclaimedDiskBytes`) counting toward it. The defaults are private/renet/pkg/infra/opsconfig/config.go: VM_DSK 16, VM_CEPH_DISK_SIZE 32, bridge VM 1 with an 8 GiB disk (driver.go applyResourceDefaults), workers 11 12, ceph nodes 21 22 23.
DISK_FILL_RATIO = 0.25
BRIDGE_DISK_GIB = 8
DEFAULT_VM_DSK_GIB = 16
DEFAULT_CEPH_DISK_GIB = 32
DEFAULT_VM_DISK_DIR = "/var/lib/libvirt/images/rediacc-vms"
# A VM's reclaimable disk as renet finds it (driver.go `vmScratchFiles`: `rediacc-vm-*.<id>.*`, the id the last dot-part before the extension), such as `rediacc-vm-sys.ubuntu24.04.11.qcow2` or `rediacc-vm-ceph-disk.ubuntu24.04.21.qcow2`.
RECLAIM_FILE = re.compile(r"^rediacc-vm-(?:sys|ceph-disk)\.(?:.*\.)?(\d+)\.[^.]+$")
GIB = 1 << 30


def _vm_ids(value: str | None, default: Sequence[int]) -> list[int]:
    if value is None:
        return list(default)
    return [int(tok) for tok in re.split(r"[\s,]+", value.strip()) if tok.isdigit()]


def _plan_cluster(env: Mapping[str, str], args: Sequence[str]) -> tuple[int, list[int], list[int]]:
    """`(bridge, other VMs, ceph nodes)` one `ops up` plan creates. `--basic` is the bridge and the first worker; a bridge other than 1 is its own group, whose workers and ceph nodes default to none."""
    bridge = int(env["VM_BRIDGE"]) if env.get("VM_BRIDGE", "").isdigit() else 1
    own = bridge == 1
    workers = _vm_ids(env.get("VM_WORKERS"), [11, 12] if own else [])
    ceph = _vm_ids(env.get("VM_CEPH_NODES"), [21, 22, 23] if own else [])
    if "--basic" in args:
        return bridge, workers[:1], []
    return bridge, [*workers, *ceph], ceph


def plan_vm_ids(env: Mapping[str, str], args: Sequence[str]) -> frozenset[int]:
    """The VM ids one `ops up` plan creates, the bridge with them: the VMs whose old disks renet credits (`reclaimedDiskBytes(created)`)."""
    bridge, nodes, _ceph = _plan_cluster(env, args)
    return frozenset([bridge, *nodes])


def plan_disk_need(env: Mapping[str, str], args: Sequence[str]) -> int:
    """Bytes renet's preflight expects one `ops up` plan to allocate (`plannedDiskBytes`, without the base image, which only adds to it): DISK_FILL_RATIO of the bridge's 8 GiB, of VM_DSK for every other VM of the cluster and of VM_CEPH_DISK_SIZE more for each ceph node."""
    _bridge, nodes, ceph = _plan_cluster(env, args)
    dsk = int(env["VM_DSK"]) if env.get("VM_DSK", "").isdigit() else DEFAULT_VM_DSK_GIB
    ceph_dsk = (
        int(env["VM_CEPH_DISK_SIZE"])
        if env.get("VM_CEPH_DISK_SIZE", "").isdigit()
        else DEFAULT_CEPH_DISK_GIB
    )
    virtual = BRIDGE_DISK_GIB + dsk * len(nodes) + ceph_dsk * len(ceph)
    return int(virtual * DISK_FILL_RATIO * GIB)


def leg_vm_ids(leg: trigger.Leg) -> frozenset[int]:
    """Every VM id the fleet of `leg` has `ops up` create, every group of it; empty when a recipe is not runnable."""
    plans = fleet_up_plans(trigger.MAP.fleets[leg.fleet])
    return (
        frozenset().union(*(plan_vm_ids(env, args) for env, args in plans))
        if plans
        else frozenset()
    )


def leg_disk_need(leg: trigger.Leg) -> int:
    """Bytes the fleet of `leg` has `ops up` allocate, every group of it (a leg's e2e setup recreates them all with `--force`); 0 when a recipe is not runnable, since no plan says what it needs."""
    plans = fleet_up_plans(trigger.MAP.fleets[leg.fleet])
    return sum(plan_disk_need(env, args) for env, args in plans) if plans else 0


def disk_preflight(
    legs: Sequence[tuple[str, trigger.Leg]],
    disk_dir: str,
    free: int,
    reclaim: Mapping[int, int],
) -> str:
    """ "" when every fleet among `legs` fits `disk_dir`, else renet's own refusal for the leg shortest of room, with the cleanup hint. `free` is the bytes available there and `reclaim` the allocated bytes of each VM's old system and ceph disks there, by VM id: a leg is credited only the disks of the VMs its `ops up --force` recreates, as renet counts them (`reclaimedDiskBytes(created)`, no more than the need). Crediting every VM disk in the directory admitted the 2026-12-14 k8s-multinode run that renet then refused (55.4 GiB free, 22.9 GiB of its own disks, 86.0 GiB needed)."""
    short: tuple[int, int, int, str, trigger.Leg] | None = None
    for area, leg in legs:
        need = leg_disk_need(leg)
        if need == 0:
            continue
        credit = min(sum(reclaim.get(vm, 0) for vm in leg_vm_ids(leg)), need)
        gap = need - free - credit
        if gap > 0 and (short is None or gap > short[0]):
            short = (gap, need, credit, area, leg)
    if short is None:
        return ""
    _gap, need, credit, area, leg = short
    return (
        "Refusing to start: VM disk directory %s has %.1f GiB free, and the VM disks `ops up --force` replaces free %.1f GiB more, but %s/%s needs about %.1f GiB (short by %.1f GiB)."
        " Free space there (`%s`, delete stale rediacc VM disks and images) or set REDIACC_VM_DISK_DIR to a larger disk-backed directory; the leg's e2e setup would refuse the same way after the earlier phases had run."
        % (
            disk_dir,
            free / GIB,
            credit / GIB,
            area,
            leg.id,
            need / GIB,
            (need - free - credit) / GIB,
            rdc_ops("down"),
        )
    )


def spell_recipe(env: Mapping[str, str], args: Sequence[str]) -> str:
    return " ".join(["%s=%s" % (k, shlex.quote(v)) for k, v in env.items()] + ["./rdc.sh", *args])


def classify_e2e(res: Result) -> tuple[str, str, list[str]]:
    """(outcome, detail, failed test titles) of an e2e run (`rediacc_ci.testrun.e2e`), from its exit code and the per-test lines TextFileReporter logs. A failed, timed out or interrupted test is a failure. A non-zero exit with no failed test (a global setup that threw, the zero-skip gate, a missing sentinel) could not be judged, and neither could an exit 0 that reported no passed test."""
    text = ANSI_ESCAPE.sub("", res.out + "\n" + res.err)
    final: dict[str, str] = {}
    for match in E2E_TEST_LINE.finditer(text):
        final[match.group("title")] = match.group("status")
    passed = [t for t, s in final.items() if s == "passed"]
    bad = [t for t, s in final.items() if s in E2E_BAD]
    skipped = [t for t, s in final.items() if s == "skipped"]
    summary = E2E_SUMMARY_LINE.search(text)
    where = " (summary %s)" % summary.group(1) if summary else ""
    if bad:
        return (
            E2E_FAILED,
            "%d of %d test(s) failed%s: %s" % (len(bad), len(final), where, "; ".join(bad[:3])),
            bad,
        )
    if res.rc != 0:
        tail = last_lines(text) or "no output"
        no_marker = E2E_NO_SENTINEL.search(text)
        if no_marker and not skipped and not E2E_SKIPPED_REFUSED.search(text):
            # The run ended without its end marker (killed or crashed mid-run): the gate failed closed, it did not refuse a skip.
            why = "the run ended without its end marker"
            tail = no_marker.group(0).strip()
            if final:
                last = list(final)[-1]
                tail = "%s (last test line: %s, %s)" % (tail, final[last], last)
        elif skipped or E2E_ZERO_SKIP_REFUSED.search(text):
            why = "%d test(s) skipped under --fail-on-skip" % len(skipped) if skipped else ""
            why = why or "the zero-skip gate refused the run"
        else:
            why = "no test reported a failure, so the run stopped before its tests"
            cause = next((m for p in E2E_SETUP_CAUSE if (m := p.search(text))), None)
            tail = cause.group(1).strip() if cause else tail
        return (E2E_NOT_VERIFIED, "rc=%d, %s%s: %s" % (res.rc, why, where, tail), [])
    if not passed:
        return (
            E2E_NOT_VERIFIED,
            "rc=0 but no test reported passed%s, so nothing was judged" % where,
            [],
        )
    return (
        E2E_OK,
        "%d test(s) passed%s%s"
        % (len(passed), ", %d skipped" % len(skipped) if skipped else "", where),
        [],
    )


def area_steps(areas: Collection[str]) -> frozenset[str]:
    """Every vm:check step id the `vmcheck` legs of `areas` name."""
    return frozenset(
        step
        for name in areas
        for leg in trigger.MAP.areas[name].legs
        if leg.kind == trigger.LEG_VMCHECK
        for step in leg.steps
    )


def known_step_ids() -> frozenset[str]:
    """Every step id a `vmcheck` area leg may name: the infra chain, both phases and A2."""
    return (
        frozenset(INFRA_STEPS)
        | frozenset(A2_STEPS)
        | frozenset(step for steps in PHASE_STEPS.values() for step in steps)
    )


def fleet_state(fleet: trigger.Fleet, running: Collection[str] | None) -> str:
    """`running` when `ops status` showed every fleet ip running, `not running` when it did not, `unknown` when the fleet was never read (a dry run, or a run stopped before P2)."""
    if running is None:
        return "unknown"
    return "running" if set(fleet.ips) <= set(running) else "not running"


def external_detail(leg: trigger.Leg, running: Collection[str] | None) -> str:
    fleet = trigger.MAP.fleets[leg.fleet]
    return "fleet %s (%s) %s; bring it up: %s; then run: %s" % (
        fleet.name,
        " ".join(fleet.ips),
        fleet_state(fleet, running),
        fleet.up,
        " && ".join(leg.cmd),
    )


def external_row(leg: trigger.Leg) -> str:
    return EXTERNAL_ROW + leg.id


def judge_leg(
    leg: trigger.Leg,
    rows: Sequence[Mapping[str, Any]],
    receipt_fn: Callable[[str], tuple[bool, str]],
    running: Collection[str] | None,
    deferred: Mapping[str, Mapping[str, Any]] | None = None,
) -> tuple[str, str]:
    """(status, detail) of one area leg after a run. A `vmcheck` leg is ok only when each of its steps recorded a row and every such row is ok; a `receipt` leg is ok only when `receipt_fn` admits the tree; an `external` leg is judged by the `X.<leg id>` row its run recorded (`VmCheck._external_legs`): ok, failed (a test failed), not-verified (its fleet, setup or test count could not be judged) or not-run (no row: the run stopped before the external legs). An external leg in `deferred` (its `vmLegs.deferred` entry by leg id) with no row of its own is `deferred`: the run left it to GitHub under `vm_legs=github`."""
    if leg.kind == trigger.LEG_EXTERNAL:
        mine = [r for r in rows if r.get("id") == external_row(leg)]
        if not mine and deferred and leg.id in deferred:
            entry = deferred[leg.id]
            return (
                LEG_DEFERRED,
                "left to GitHub job(s) %s under vm_legs=github; local reproduction: %s"
                % (
                    ", ".join(entry.get("ciJobs") or []),
                    entry.get("command"),
                ),
            )
        if not mine:
            return LEG_NOT_RUN, "no %s row: the run stopped before the external legs; %s" % (
                external_row(leg),
                external_detail(leg, running),
            )
        row = mine[-1]
        said = "; ".join(str(x) for x in (row.get("desc"), row.get("evidence")) if x)
        if row.get("verdict") == "ok":
            return LEG_OK, said
        said += "; rerun: %s" % " && ".join(leg.cmd)
        if row.get("outcome") == OUTCOME_NOT_VERIFIED:
            return LEG_NOT_VERIFIED, said
        return LEG_FAILED, said
    if leg.kind == trigger.LEG_VMCHECK:
        mine = [r for r in rows if r.get("id") in leg.steps]
        seen = {r["id"] for r in mine}
        if any(r.get("verdict") == "FAIL" for r in mine):
            return LEG_FAILED, "a step of %s failed" % ", ".join(leg.steps)
        if seen == set(leg.steps) and all(r.get("verdict") == "ok" for r in mine):
            return LEG_OK, "steps %s ran ok" % ", ".join(leg.steps)
        missing = [s for s in leg.steps if s not in seen]
        return LEG_NOT_RUN, "steps %s recorded no ok row" % ", ".join(missing or leg.steps)
    if leg.kind == trigger.LEG_RECEIPT:
        ok, message = receipt_fn(leg.receipt)
        if ok:
            return LEG_OK, message
        return LEG_NOT_VERIFIED, "%s; produce it with: %s" % (message, " && ".join(leg.cmd))
    raise ValueError("leg %s has an unknown kind %r" % (leg.id, leg.kind))


def external_legs(areas: Collection[str]) -> list[tuple[str, trigger.Leg]]:
    """(area, leg) of every `external` leg of `areas`, in map order."""
    return [
        (name, leg)
        for name in trigger.AREAS
        if name in areas
        for leg in trigger.MAP.areas[name].legs
        if leg.kind == trigger.LEG_EXTERNAL
    ]


def recipe_env(fleet: trigger.Fleet) -> dict[str, str]:
    """The environment of a fleet's own `up` recipe ({} when it is not runnable). A leg runs under it because an e2e global setup recreates the VMs with `renet ops up --force` and reads sizes such as VM_DSK only from the environment, so a leg run without it rebuilds its fleet at the defaults."""
    plan = fleet_up_plan(fleet)
    return dict(plan[0]) if plan is not None else {}


SKIP_RESET_MARK = "BRIDGE_TEST_SKIP_RESET=1"
_ENV_WORD = re.compile(r"""[A-Za-z_][A-Za-z0-9_]*=(?:"[^"\s]*"|'[^'\s]*'|[^\s"'])*$""")
_OPERATOR_CHARS = frozenset("();<>|&")
# Words that may precede the `VAR=value` words of a command without ending the prefix: `env A=1 cmd` and `export A=1`.
_PREFIX_WORDS = frozenset({"env", "export"})


def _command_tokens(line: str) -> list[str] | None:
    """The shell tokens of one command line, quotes left on so a quoted word is told apart from a bare one and a quoted `;` or `#` stays inside its word, a `#` outside quotes dropping the rest of the line, and each run of control-operator characters (`&&`, `||`, `;`, `|`, `&`) a token of its own. None when the line does not tokenize (an unterminated quote)."""
    tokens: list[str] = []
    word: list[str] = []
    quote = ""
    i = 0

    def flush() -> None:
        if word:
            tokens.append("".join(word))
            word.clear()

    while i < len(line):
        ch = line[i]
        if quote:
            word.append(ch)
            if ch == "\\" and quote == '"' and i + 1 < len(line):
                i += 1
                word.append(line[i])
            elif ch == quote:
                quote = ""
        elif ch == "\\" and i + 1 < len(line):
            word.extend((ch, line[i + 1]))
            i += 1
        elif ch in "\"'":
            quote = ch
            word.append(ch)
        elif ch == "#" and (not word or set(word) <= _OPERATOR_CHARS):
            # A comment starts only at the start of a word (or right after an operator), so `URL=http://h/#x` keeps its tail.
            break
        elif ch.isspace():
            flush()
        elif ch in _OPERATOR_CHARS:
            if not (word and set(word) <= _OPERATOR_CHARS):
                flush()
            word.append(ch)
        else:
            if word and set(word) <= _OPERATOR_CHARS:
                flush()
            word.append(ch)
        i += 1
    if quote:
        return None
    flush()
    return tokens


def leg_skips_reset(leg: trigger.Leg) -> bool:
    """Whether a leg runs its suite on the VMs as found (BRIDGE_TEST_SKIP_RESET=1) instead of recreating them first. The mark counts only as a whole word in the leading `VAR=value` prefix of one command, after an optional `env` or `export`, so an echo, a quoted string, a quoted mark, a comment or `BRIDGE_TEST_SKIP_RESET=10` does not classify a leg as reuse. A quoted value holding a space (`A="x y" VAR=1 cmd`), a leading redirection (`2>/dev/null VAR=1 cmd`) or an env option (`env -i VAR=1 cmd`) ends the prefix: such a leg is unsupported and counts as a resetting leg."""
    for line in leg.cmd:
        tokens = _command_tokens(line)
        if tokens is None:
            continue
        in_prefix = True
        for token in tokens:
            if token and set(token) <= set("();<>|&"):
                in_prefix = True
                continue
            if not in_prefix:
                continue
            if token in _PREFIX_WORDS:
                continue
            if not _ENV_WORD.match(token):
                in_prefix = False
                continue
            if token == SKIP_RESET_MARK:
                return True
    return False


def order_legs(legs: Sequence[tuple[str, trigger.Leg]]) -> list[tuple[str, trigger.Leg]]:
    """`legs` with those whose fleet recipe sizes the disk (VM_DSK) first, and within that group only the legs that skip the VM reset before the legs that reset, map order kept otherwise. Another leg's e2e setup resets every VM at the default disk, so a leg that reuses a sized VM must run before any reset; and a resetting leg leaves its own data on the datastore (fleet run 14: k8s-15 left backup-large-2g 9.4 GB of the 13.2 GB its 12G repository needs), so the reuse legs of the sized group also come before its resetting legs. The legs outside the sized group keep map order."""

    def key(al: tuple[str, trigger.Leg]) -> tuple[bool, bool]:
        sized = "VM_DSK" in recipe_env(trigger.MAP.fleets[al[1].fleet])
        return (not sized, sized and not leg_skips_reset(al[1]))

    return sorted(legs, key=key)


def judge_areas(
    areas: Collection[str],
    rows: Sequence[Mapping[str, Any]],
    receipt_fn: Callable[[str], tuple[bool, str]],
    running: Collection[str] | None,
    deferred: Sequence[Mapping[str, Any]] = (),
) -> dict[str, dict[str, Any]]:
    """`{area: {"legs": [{id, kind, status, detail}, ...]}}` in map order, for the receipt and the summary. `deferred` is the `vmLegs.deferred` record of the legs left to GitHub (`judge_leg`)."""
    by_id = {str(e.get("leg")): e for e in deferred}
    out: dict[str, dict[str, Any]] = {}
    for name in trigger.AREAS:
        if name not in areas:
            continue
        legs = []
        for leg in trigger.MAP.areas[name].legs:
            status, detail = judge_leg(leg, rows, receipt_fn, running, by_id)
            legs.append({"id": leg.id, "kind": leg.kind, "status": status, "detail": detail})
        out[name] = {"legs": legs}
    return out


def area_shortfall(results: Mapping[str, Mapping[str, Any]]) -> list[str]:
    """`<area>/<leg>: <detail>` for every leg that is not ok and not deferred to GitHub under `vm_legs=github`."""
    return [
        "%s/%s: %s" % (name, leg["id"], leg["detail"])
        for name, entry in results.items()
        for leg in entry["legs"]
        if leg["status"] not in (LEG_OK, LEG_DEFERRED)
    ]


def vm_legs_mode(root: pathlib.Path) -> tuple[str, list[str]]:
    """(the `vm_legs` mode, problems) from agent/plans/QUEUE.md `## Settings` in the checkout at `root`, read by the one settings reader (`wl_planqueue.settings_for`). A setting the reader doubts is its default, `github`, with the problems it named. A reader that will not import answers no setting at all, so the run fails closed to `local` (every external leg runs here), said as a problem (review 355cb905.2)."""
    try:
        paths.on_sys_path(paths.hooks_stop_dir())
        pq = importlib.import_module("wl_planqueue")
    except ImportError as exc:
        return receipt_mod.VM_LEGS_LOCAL, [
            "the settings reader wl_planqueue could not import (%s), so vm_legs reads nothing and every external leg runs here (local)"
            % exc
        ]
    got, problems = pq.settings_for(root)
    return got.vm_legs, list(problems)


def is_repo_root(root: pathlib.Path) -> bool:
    """True when `root` is the top of a git work tree. A directory inside some other repository is not: git would answer for that outer repository's diff."""
    top = trigger.make_git(root)(["rev-parse", "--show-toplevel"])
    if not top:
        return False
    try:
        return pathlib.Path(top).resolve() == root.resolve()
    except OSError:
        return False


def backup_receipt_admits(root: pathlib.Path, tree: str) -> tuple[bool, str]:
    """The backup-check receipt's verdict for `tree` (the rule block_backup_unverified_push applies)."""
    if not tree:
        return False, "HEAD^{tree} is unreadable, so no backup receipt can be matched"
    verdict = backup_check_trigger.admit(
        root,
        tree,
        backup_check_trigger.inputs_of_tree(root, tree),
        backup_check_trigger.pointers_of_tree(root, tree),
    )
    return verdict.ok, "backup-check receipt [%s]: %s" % (verdict.code, verdict.message)


# The account suites of A1: (step id, npm script, the package that holds it, None for the console root).
ACCOUNT_SUITES: tuple[tuple[str, str, str | None], ...] = (
    ("A1.1", "check:ci-account-server", None),
    ("A1.2", "check:ci-test-account-web", None),
    ("A1.3", "typecheck", trigger.ACCOUNT_SUBMODULE),
    ("A1.4", "typecheck:web", trigger.ACCOUNT_SUBMODULE),
)
SUITE_TIMEOUT_S = 1800
DRILL_TIMEOUT_S = 1800
LICENSE_LEGS = "c,d,e,f"
# Removed from every suite's and drill's environment: a minted or inherited credential, the dev-config switch, and the declared keyring skip that would turn the transfer drill's red into a SKIPPED exit 0.
DRILL_ENV_SCRUB = ("REDIACC_TOKEN", "REDIACC_ACCOUNT_SERVER", "RDC_DEV", "DRILL_EXPECT_NO_KEYRING")
# `lib.Drill.summary`'s count line and verdict words; colour escapes are stripped before either is read.
DRILL_SUMMARY = re.compile(r"(\d+) assertions: (\d+) passed, (\d+) failed")
DRILL_SKIPPED = re.compile(r"\bSKIPPED\b")
DRILL_PASSED = re.compile(r"drill \S+ PASSED\b")
ANSI_ESCAPE = re.compile(r"\x1b\[[0-9;]*m")
# A failed row of `lib.Drill.summary`'s table (`  02   FAIL   <description>`), read only after the summary header.
DRILL_FAIL_ROW = re.compile(r"^\s*(\d{2,})\s+FAIL\s+(.+?)\s*$", re.MULTILINE)
DRILL_SUMMARY_HEADER = " summary ==="
# The per-run evidence directory under the receipt folder, and how many of them are kept.
RUNS_DIR = receipt_mod.RUNS_DIR
RUNS_KEEP = 20
DRILL_OK = "ok"
DRILL_FAILED = "failed"
DRILL_SKIP = "skipped"
DRILL_SETUP = "setup"
DRILL_CLASSES = {DRILL_SKIP: "account-drill-skipped", DRILL_SETUP: "account-drill-setup"}
# The A0 record of the last gateway this runner started, and that gateway's log; both outlive the run.
GATEWAY_RECORD = "gateway.json"
GATEWAY_LOG = "gateway.log"
GATEWAY_REUSED = "reused"
GATEWAY_STARTED = "started"
GATEWAY_RESTARTED = "restarted"
# What `_narrowed_outcome` decided for a `--sides` run an archive refuses: its record to runs/ only, or one paired receipt with the archived run (`vm_tier.pair`).
NARROWED_KEEP = "keep"
NARROWED_PAIR = "pair"
# Set to "1" by the proof cycle for the vm:check runs it starts (`proof_cycle._env`). In a proof tree a run without it stops the gateway A0 started (`gateway_outlives_run`): only a cycle stops what is left running in that tree, and a gateway left there by a run outside one blocks the next cycle's freeze (worklist #3439da4f).
PROOF_CYCLE_ENV = "VM_CHECK_IN_PROOF_CYCLE"


def is_proof_tree_at(root: pathlib.Path) -> bool:
    """`worktree_proof.is_proof_tree`, imported when asked: `rediacc_ci.dev` imports this module."""
    return bool(importlib.import_module("rediacc_ci.dev.worktree_proof").is_proof_tree(root))


def gateway_outlives_run(root: pathlib.Path, environ: Mapping[str, str]) -> bool:
    """Whether the gateway A0 starts stays up after the run for the next one to reuse: everywhere but a proof tree, and there only under the proof cycle (`PROOF_CYCLE_ENV`), which stops every process it started in that tree when it ends, on every exit path."""
    if environ.get(PROOF_CYCLE_ENV) == "1":
        return True
    return not is_proof_tree_at(root)


def live_members(pid: int, group: int | None) -> list[int]:
    """The pids of process group `group` (or `pid` alone when `group` is None) that are not zombies, read from /proc/<pid>/stat."""
    found: list[int] = []
    for entry in (
        pathlib.Path("/proc").iterdir() if group is not None else [pathlib.Path("/proc/%d" % pid)]
    ):
        if not entry.name.isdigit():
            continue
        try:
            stat = (entry / "stat").read_text()
        except OSError:
            continue
        # The command name sits in parentheses and may hold spaces: the fields after its closing parenthesis are state, ppid, pgrp.
        fields = stat[stat.rfind(")") + 2 :].split()
        if len(fields) < 3 or fields[0] == "Z":
            continue
        if group is None or fields[2] == str(group):
            found.append(int(entry.name))
    return found


# --------------------------------------------------------------------------- outcomes


class NotVerifiedError(Exception):
    """The check could not judge: `cls` is the class the receipt and the guard quote."""

    def __init__(self, cls: str, detail: str) -> None:
        super().__init__("%s: %s" % (cls, detail))
        self.cls = cls
        self.detail = detail


class RunInterruptedError(Exception):
    """SIGINT or SIGTERM arrived; `finally` still tears down."""


@dataclasses.dataclass(frozen=True)
class Result:
    rc: int
    out: str = ""
    err: str = ""
    ms: int = 0

    def text(self) -> str:
        return (self.out + "\n" + self.err).strip()


def only_deps(
    base: Mapping[str, tuple[str, ...]],
    extra: Sequence[tuple[str, tuple[str, ...], object]],
) -> dict[str, tuple[str, ...]]:
    """`base` plus each extra step's dependencies closed over `base`: `_only_wants` reads one level, so a step that names V1.2 must also carry the P5 and V1.1 that V1.2 drags in."""
    deps = dict(base)
    for step_id, wanted, _fn in extra:
        closed: list[str] = []
        queue = list(wanted)
        while queue:
            dep = queue.pop(0)
            if dep in closed:
                continue
            closed.append(dep)
            queue.extend(deps.get(dep, ()))
        deps[step_id] = tuple(closed)
    return deps


def phase_ran_in(rows: Sequence[Mapping[str, Any]], side: str) -> bool:
    """True only when every step of the phase `side` recorded a row in `rows` and every such row is ok."""
    wanted = PHASE_STEPS[side]
    mine = [r for r in rows if r.get("id") in wanted]
    return {r["id"] for r in mine} == set(wanted) and all(r.get("verdict") == "ok" for r in mine)


def verdict(
    assertions: int,
    failures: list[str],
    reason: tuple[str, str] | None,
    leftovers: Sequence[str],
    phases: Mapping[str, Mapping[str, bool]] | None = None,
) -> tuple[str, dict[str, str] | None]:
    """(status, reason) of a run. A failed assertion is the strongest finding, then a could-not-judge class, then a required phase that did not run, then an empty ledger, then the teardown."""
    if failures:
        detail = failures[0]
        if len(failures) > 1:
            # Every failed row is in the ledger; the reason names the first and counts the rest by step id, so a reader of the reason alone knows there is more than one finding.
            detail += "; %d more failed: %s" % (
                len(failures) - 1,
                ", ".join(f.split(":", 1)[0] for f in failures[1:]),
            )
        if leftovers:
            detail += "; teardown left: " + ", ".join(leftovers)
        return receipt_mod.FAILED, {"class": "step-failed", "detail": detail}
    if reason is not None:
        cls, detail = reason
        if leftovers:
            detail += "; teardown left: " + ", ".join(leftovers)
        return receipt_mod.NOT_VERIFIED, {"class": cls, "detail": detail}
    missing = [
        side
        for side, phase in sorted((phases or {}).items())
        if phase.get("required") and not phase.get("ran")
    ]
    if missing:
        return receipt_mod.NOT_VERIFIED, {
            "class": "phase-not-run",
            "detail": "the required %s phase did not run every step to an ok row (steps %s)"
            % (
                " and ".join(missing),
                "; ".join("%s: %s" % (s, ", ".join(PHASE_STEPS.get(s, ()))) for s in missing),
            ),
        }
    if assertions == 0:
        return receipt_mod.NOT_VERIFIED, {
            "class": "no-assertions",
            "detail": "the run recorded no assertion, so nothing was judged",
        }
    if leftovers:
        return receipt_mod.NOT_VERIFIED, {
            "class": "teardown-failed",
            "detail": "teardown left: " + ", ".join(leftovers),
        }
    return receipt_mod.VERIFIED, None


# --------------------------------------------------------------------------- fleet leftovers

# The class a run ends with when the worker still holds what an earlier run left behind: a repository of this harness, or a Docker daemon no repository of the run's config owns. Run 7 (2026-11-06, vmc-11060626-bbced0) failed U1, K1.5 and K1.9 on run 6's orphan fork 285f6dc4 (network 31744) and its parent 643b9a9d (network 31680), which converge reported stale_unhandled, not on its own tree.
FLEET_LEFTOVERS = "fleet-leftovers"
_UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
_DOCKER_UNIT = re.compile(r"^rediacc-docker-(\d+)\.service$")
INVENTORY_REPOS_BEGIN = "VMC-INVENTORY-REPOS-BEGIN"
INVENTORY_REPOS_END = "VMC-INVENTORY-REPOS-END"
INVENTORY_DONE = "VMC-INVENTORY-DONE"
# The ACTIVE states of a unit whose daemon is running or about to.
_LIVE_UNIT_STATES = frozenset({"active", "activating", "reloading"})


def harness_repo_name(parent: str) -> re.Pattern[str]:
    """The repository names this harness creates on the worker: the parent's `vmc-` forks (V1.1, I1, G1, L1, K2, K3), U1's and U2's `u1base-`/`u2base-` grands and their forks, and K1's and L1's `k1-vmc-`/`l1-vmc-` grands and their forks. The parent grand itself is not one: it is kept across runs."""
    return re.compile(
        r"^(?:%s:vmc-|u[12]base-[0-9a-f]{6}(?::|$)|k1-vmc-|l1-vmc-)" % re.escape(parent)
    )


def inventory_script(datastore: str = DATASTORE_PATH) -> str:
    """Root on the worker: renet's own list of the repositories on the datastore (JSON, between two markers), then one `UNIT <name> <active>` line per `rediacc-docker-*.service` systemd knows, then INVENTORY_DONE. The marker is what tells "nothing there" from "the probe never ran": `parse_inventory` returns None without it."""
    return (
        "set -eu; "
        # Captured first so a failing command aborts under `set -e` before the marker; a pipe would hand on the last command's status.
        "repos=$(renet list repositories --json --datastore %(ds)s); "
        "units=$(systemctl list-units 'rediacc-docker-*.service' --all --no-legend --plain); "
        "echo %(begin)s; printf '%%s\\n' \"$repos\"; echo %(end)s; "
        'printf \'%%s\\n\' "$units" | awk \'NF {print "UNIT " $1 " " $3}\'; '
        "echo %(done)s"
        % {
            "ds": shlex.quote(datastore),
            "begin": INVENTORY_REPOS_BEGIN,
            "end": INVENTORY_REPOS_END,
            "done": INVENTORY_DONE,
        }
    )


def parse_inventory(text: str) -> tuple[list[dict[str, Any]], dict[int, str]] | None:
    """(repositories, {network id: ACTIVE state}) from an `inventory_script` run; None when its done marker is missing or the repository JSON is unreadable. An empty datastore prints `null` or `[]`, both an empty list."""
    lines = text.splitlines()
    stripped = [ln.strip() for ln in lines]
    if INVENTORY_DONE not in stripped or INVENTORY_REPOS_BEGIN not in stripped:
        return None
    start = stripped.index(INVENTORY_REPOS_BEGIN)
    if INVENTORY_REPOS_END not in stripped[start:]:
        return None
    end = start + stripped[start:].index(INVENTORY_REPOS_END)
    try:
        parsed = json.loads("\n".join(lines[start + 1 : end]).strip() or "null")
    except ValueError:
        return None
    if parsed is None:
        parsed = []
    if not isinstance(parsed, list):
        return None
    repos = [r for r in parsed if isinstance(r, dict)]
    units: dict[int, str] = {}
    for line in stripped[end + 1 :]:
        parts = line.split()
        if len(parts) >= 2 and parts[0] == "UNIT":
            match = _DOCKER_UNIT.match(parts[1])
            if match:
                units[int(match.group(1))] = parts[2] if len(parts) > 2 else ""
    return repos, units


def leftover_command(guid: str, network_id: int | None) -> str:
    """The exact command that removes one leftover on the worker. A daemon with no repository behind it is stopped and disabled by unit name."""
    if not guid:
        return "sudo systemctl disable --now rediacc-docker-%d" % (network_id or 0)
    return "sudo renet repository delete --name %s --force --stop-docker --datastore %s%s" % (
        guid,
        DATASTORE_PATH,
        " --network-id %d" % network_id if network_id else "",
    )


@dataclasses.dataclass(frozen=True)
class Leftover:
    """One thing an earlier run left on the worker: what it is, why it counts, and the command that removes it."""

    what: str
    why: str
    guid: str
    network_id: int | None

    def line(self) -> str:
        return "%s (%s): %s" % (self.what, self.why, leftover_command(self.guid, self.network_id))


def receipt_leftover_refs(receipt: Mapping[str, Any] | None) -> tuple[frozenset[str], list[str]]:
    """(the guids and repository names a prior receipt's teardown leftovers and undeleted forks name, the leftover lines). Names are the whitespace- or paren-delimited words holding a `:` (a fork's `parent:tag`); a bare word is never taken for a name, because a worker repository called `state` or `grand` would then read as a leftover of the receipt's prose, and a harness grand without a `:` is found by `harness_repo_name` instead."""
    if not isinstance(receipt, dict):
        return frozenset(), []
    teardown = receipt.get("teardown")
    raw = teardown.get("leftovers") if isinstance(teardown, dict) else None
    lines = [x for x in (raw if isinstance(raw, list) else []) if isinstance(x, str)]
    refs: set[str] = set()
    for line in lines:
        refs.update(_UUID.findall(line))
        refs.update(w for w in re.split(r"[\s(),;]+", line) if ":" in w)
    forks = receipt.get("forks")
    for fork in forks if isinstance(forks, list) else []:
        if isinstance(fork, dict) and fork.get("created") and not fork.get("deleted"):
            guid = str(fork.get("guid") or "")
            if guid:
                refs.add(guid)
    return frozenset(refs), lines


def _network_id(value: object) -> int | None:
    with contextlib.suppress(TypeError, ValueError):
        nid = int(str(value))
        return nid if nid > 0 else None
    return None


def find_fleet_leftovers(
    prior: Mapping[str, Any] | None,
    repos: Sequence[Mapping[str, Any]],
    units: Mapping[int, str],
    config_entries: Sequence[Mapping[str, Any]],
    parent: str,
    now: float,
    p5_sweeps: bool = True,
) -> tuple[list[Leftover], list[str]]:
    """(the leftovers on the worker, the exemptions said aloud). Run under the fleet lock, before this run created anything, so nothing of a live run can be on the worker. A worker repository counts when a prior receipt's teardown named it (by guid or name), or when its name is this harness's (`harness_repo_name`).
    A live `rediacc-docker-<N>` daemon counts when no repository of the run's config has network id N (a crashed delete keeps the daemon after the repository is gone). The one exemption is a `<parent>:vmc-` fork the run's config lists that is older than STALE_FORK_S, and only when `p5_sweeps` says this run reaches P5: the P5 sweep deletes it through the CLI on this very run, and it is named in the second list so the exemption stays visible. A run that skips P5 (account-only, or `--only` without P5) exempts nothing."""
    refs, _lines = receipt_leftover_refs(prior)
    harness = harness_repo_name(parent)
    config_names = {str(e.get("name", "")) for e in config_entries}
    config_nids = {
        nid
        for e in config_entries
        if (nid := _network_id(e.get("networkId", e.get("network_id")))) is not None
    }
    found: list[Leftover] = []
    exempt: list[str] = []
    seen_nids: set[int] = set()
    for repo in repos:
        guid = str(repo.get("name") or "")
        name = str(repo.get("repo_name") or "")
        nid = _network_id(repo.get("network_id"))
        named = guid in refs or (bool(name) and name in refs)
        ours = bool(name) and harness.match(name) is not None
        if not (named or ours):
            continue
        fork_parent, _, tag = name.partition(":")
        match = FORK_TAG.match(tag)
        if p5_sweeps and fork_parent == parent and match and name in config_names:
            age = stamp_age_s(match.group(1), now)
            if age is not None and age > STALE_FORK_S:
                exempt.append("%s (left to the P5 sweep, older than %d s)" % (name, STALE_FORK_S))
                continue
        if nid is not None:
            seen_nids.add(nid)
        found.append(
            Leftover(
                "repository %s%s network %s" % (guid, " (%s)" % name if name else "", nid or "?"),
                "named by the previous run's teardown leftovers"
                if named
                else "this harness's naming, and no run holds the fleet",
                guid,
                nid,
            )
        )
    repo_by_nid = {
        nid: str(r.get("name") or "")
        for r in repos
        if (nid := _network_id(r.get("network_id"))) is not None
    }
    for nid, state in sorted(units.items()):
        if state not in _LIVE_UNIT_STATES or nid in config_nids or nid in seen_nids:
            continue
        guid = repo_by_nid.get(nid, "")
        found.append(
            Leftover(
                "daemon rediacc-docker-%d (%s)"
                % (nid, "repository %s" % guid if guid else "no repository on the datastore"),
                "%s, and no repository of the run's config has network id %d" % (state, nid),
                guid,
                nid,
            )
        )
    return found, exempt


def leftovers_detail(leftovers: Sequence[Leftover], machine: str) -> str:
    """The NOT_VERIFIED detail: every leftover with the command that removes it. Refused, never deleted here: an orphan can hold data the next reader needs."""
    return (
        "%s holds %d leftover(s) of an earlier run, which would fail this run's converge steps on state it did not make; remove each, then rerun: %s"
        % (machine, len(leftovers), "; ".join(x.line() for x in leftovers))
    )


def prior_receipt(root: pathlib.Path) -> dict[str, Any] | None:
    """The newest record of an earlier run: `receipt.json` or a `runs/<runId>/receipt.json`, by `finishedAt`. Read as plain JSON, not through the schema check, so a receipt of an earlier schema still names its leftovers."""
    folder = receipt_mod.receipt_dir(root)
    paths = [
        folder / receipt_mod.LATEST,
        *sorted(folder.glob("%s/*/%s" % (RUNS_DIR, receipt_mod.LATEST))),
    ]
    best: dict[str, Any] | None = None
    for path in paths:
        with contextlib.suppress(OSError, ValueError):
            doc = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(doc, dict) and (
                best is None or str(doc.get("finishedAt", "")) > str(best.get("finishedAt", ""))
            ):
                best = doc
    return best


# --------------------------------------------------------------------------- the outside world


class Host:
    """Every effect the check has outside this process. The tests replace it whole."""

    _suite_lock = threading.Lock()
    _suite_groups: ClassVar[set[int]] = set()

    def run(
        self,
        argv: Sequence[str],
        env: Mapping[str, str] | None = None,
        timeout: float | None = None,
    ) -> Result:
        started = time.monotonic()
        try:
            proc = subprocess.run(
                list(argv),
                capture_output=True,
                text=True,
                env=dict(env) if env is not None else None,
                timeout=timeout,
                check=False,
            )
        except OSError as exc:
            return Result(127, "", "%s: %s" % (argv[0], exc.strerror or exc), self._ms(started))
        except subprocess.TimeoutExpired as exc:
            err = exc.stderr if isinstance(exc.stderr, str) else ""
            return Result(124, "", err + "\ntimed out after %ss" % timeout, self._ms(started))
        return Result(proc.returncode, proc.stdout, proc.stderr, self._ms(started))

    def run_suite(
        self,
        argv: Sequence[str],
        env: Mapping[str, str] | None = None,
        timeout: float | None = None,
    ) -> Result:
        """`run` for an A1 suite that runs on a worker thread: the child leads its own process group, which `kill_suites` can end from the main thread (npm and the test runners under it die with it, not just npm)."""
        started = time.monotonic()
        try:
            proc = subprocess.Popen(
                list(argv),
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                env=dict(env) if env is not None else None,
                start_new_session=True,
            )
        except OSError as exc:
            return Result(127, "", "%s: %s" % (argv[0], exc.strerror or exc), self._ms(started))
        with self._suite_lock:
            self._suite_groups.add(proc.pid)
        try:
            out, err = proc.communicate(timeout=timeout)
        except subprocess.TimeoutExpired:
            self._kill_group(proc.pid)
            out, err = proc.communicate()
            return Result(
                124, out or "", (err or "") + "\ntimed out after %ss" % timeout, self._ms(started)
            )
        finally:
            with self._suite_lock:
                self._suite_groups.discard(proc.pid)
        return Result(proc.returncode, out, err, self._ms(started))

    def kill_suites(self) -> None:
        """SIGKILL the process group of every suite `run_suite` still has running."""
        with self._suite_lock:
            groups = list(self._suite_groups)
        for pid in groups:
            self._kill_group(pid)

    @staticmethod
    def _kill_group(pid: int) -> None:
        with contextlib.suppress(OSError):
            os.killpg(pid, signal.SIGKILL)

    @staticmethod
    def _ms(started: float) -> int:
        return int((time.monotonic() - started) * 1000)

    def exists(self, path: str) -> bool:
        return os.path.exists(path)

    def which(self, name: str) -> str | None:
        return shutil.which(name)

    def sha256(self, path: pathlib.Path) -> str | None:
        try:
            return hashlib.sha256(path.read_bytes()).hexdigest()
        except OSError:
            return None

    def drive_root(self) -> str:
        """Where WSL mounts the Windows drives."""
        return "/mnt"

    def vm_net_address(self, net_base: str) -> str | None:
        """This host's own address on the ops VM network (`wire.bridge_host`), None while no interface sits on it."""
        return wire.bridge_host(net_base)

    def stored_account_server(self, environ: Mapping[str, str]) -> str:
        """The account server (`account.accountServer`) of the config an unflagged `./rdc.sh` reads (REDIACC_CONFIG, else `rediacc`), "" when the file or the field is absent. Only that one field is read; the token and keys beside it are never touched."""
        name = (environ.get("REDIACC_CONFIG") or upgrade_converge.DEFAULT_CLI_CONFIG).strip()
        base = pathlib.Path(environ.get("HOME") or "~").expanduser() / ".config" / "rediacc"
        try:
            doc = json.loads((base / ("%s.json" % name)).read_text())
        except (OSError, ValueError):
            return ""
        account = doc.get("account") if isinstance(doc, dict) else None
        server = account.get("accountServer") if isinstance(account, dict) else None
        return server.strip() if isinstance(server, str) else ""

    def alias_configs(self, environ: Mapping[str, str]) -> list[pathlib.Path]:
        """Every file `vscode connect` may have written its alias to: the Windows home's under the drive mounts first (getSSHHome() on WSL), then $HOME's."""
        found = sorted(pathlib.Path(self.drive_root()).glob("*/Users/*/.ssh/" + ALIAS_CONFIG))
        home = (environ.get("HOME") or "").strip()
        if home:
            found.append(pathlib.Path(home) / ".ssh" / ALIAS_CONFIG)
        return found

    def proc_mounts(self) -> str:
        """The text of /proc/mounts; an unreadable file raises OSError for the caller to name."""
        return pathlib.Path("/proc/mounts").read_text()

    def disk_space(self, disk_dir: str) -> tuple[int, dict[int, int]]:
        """(bytes available at `disk_dir`, allocated bytes of the VM system and ceph disks under it by VM id): the free space is read at the nearest existing parent, as renet does (`inspectFilesystem`), and the disks are the ones `reclaimedDiskBytes` credits (`RECLAIM_FILE`)."""
        probe = pathlib.Path(disk_dir)
        while not probe.exists() and probe != probe.parent:
            probe = probe.parent
        stat = os.statvfs(probe)
        reclaim: dict[int, int] = {}
        # `os.walk` skips a directory it cannot read and goes on, and a file that vanishes or cannot be stat'ed is skipped alone, so one OSError never ends the count (a short count refuses a fleet that fits).
        for dirpath, _dirs, names in os.walk(disk_dir):
            for name in names:
                match = RECLAIM_FILE.match(name)
                if not match:
                    continue
                with contextlib.suppress(OSError):
                    vm = int(match.group(1))
                    blocks = (pathlib.Path(dirpath) / name).stat().st_blocks * 512
                    reclaim[vm] = reclaim.get(vm, 0) + blocks
        return stat.f_bavail * stat.f_frsize, reclaim

    def now(self) -> float:
        return time.time()

    def monotonic(self) -> float:
        return time.monotonic()

    def sleep(self, seconds: float) -> None:
        time.sleep(seconds)

    def process_cwd(self, pid: int) -> str | None:
        """The working directory of `pid` (/proc/<pid>/cwd), or None when the process is gone or the link is unreadable."""
        try:
            return os.readlink("/proc/%d/cwd" % pid)
        except OSError:
            return None

    def stop_process_group(self, pid: int) -> str:
        """Stop the process group `pid` leads or belongs to: SIGTERM, a grace of LEG_SERVER_GRACE_S, then SIGKILL. "" once no member is left (a pid already gone included); else why it still runs. This process's own group is never signalled: only `pid` itself is then."""
        try:
            group: int | None = os.getpgid(pid)
        except ProcessLookupError:
            return ""
        except OSError as exc:
            return "pid %d: its process group is unreadable (%s)" % (pid, exc)
        if group == os.getpgrp():
            group = None

        def send(sig: int) -> None:
            with contextlib.suppress(ProcessLookupError):
                if group is None:
                    os.kill(pid, sig)
                else:
                    os.killpg(group, sig)

        def gone() -> bool:
            # A zombie still answers signal 0 but holds no port, cwd or memory: only a member in any other state counts (an unreaped leader stays a zombie until its parent waits).
            return not live_members(pid, group)

        try:
            for sig, grace in ((signal.SIGTERM, LEG_SERVER_GRACE_S), (signal.SIGKILL, 5.0)):
                send(sig)
                deadline = time.monotonic() + grace
                while time.monotonic() < deadline:
                    if gone():
                        return ""
                    time.sleep(0.2)
        except OSError as exc:
            return "pid %d: the stop failed (%s)" % (pid, exc)
        return "process group %d of pid %d still runs after SIGTERM and SIGKILL" % (
            group if group is not None else pid,
            pid,
        )


class Account(Protocol):
    def gateway_healthy(self) -> bool: ...

    def gateway_state(self) -> dict[str, Any]: ...

    def restart(self, log_path: pathlib.Path) -> None: ...

    def detach(self) -> None: ...

    def own(self) -> None: ...

    def mint(self, password: str) -> str: ...

    def subscription_note(self) -> str: ...

    def server_url(self, host: str) -> str: ...


def subscription_reuse_refusal(body: Any, now: float) -> str:
    """Why the ACCOUNT_LOGIN subscription `GET /portal/subscription` answered cannot be kept for this run, or "" when it can.

    KEEPING IT IS THE DEFAULT. `/test/ensure-subscription` deletes the customer's subscriptions and creates a new one, so every licence an earlier run issued (the grand's above all) then belongs to a deleted subscription and its renewal is refused. It is still called when the subscription is absent or cannot carry a run: another plan, a status the issuance path does not entitle at that plan, an `expiresAt` in the past, fewer than ISSUANCE_HEADROOM repo-licence issuances left this month, or a machine-slot meter that is full (a new issuance blocks hard at `maxActivations`)."""
    if not isinstance(body, dict) or not body.get("id"):
        return "no subscription"
    if body.get("planCode") != ACCOUNT_PLAN:
        return "plan %s, not %s" % (body.get("planCode"), ACCOUNT_PLAN)
    if body.get("status") not in REUSABLE_STATUSES:
        return "status %s" % body.get("status")
    expires = body.get("expiresAt")
    if expires:
        try:
            ends = datetime.datetime.fromisoformat(str(expires)).timestamp()
        except ValueError:
            return "unreadable expiresAt %r" % expires
        if ends <= now:
            return "expired at %s" % expires
    usage = body.get("repoLicenseIssuances")
    if not isinstance(usage, dict):
        return "no repoLicenseIssuances usage"
    used, limit = usage.get("used"), usage.get("limit")
    if not isinstance(used, int) or not isinstance(limit, int):
        return "unreadable issuance usage %r" % usage
    if limit - used < ISSUANCE_HEADROOM:
        return "%d of %d repo-licence issuances used this month" % (used, limit)
    machines = body.get("machines")
    if isinstance(machines, dict):
        if machines.get("allWait") is True:
            return "new work waits on all machines (%s over %s)" % (
                machines.get("counted"),
                machines.get("covered"),
            )
        new, at_once = machines.get("newMachines"), machines.get("newAtOnce")
        if isinstance(new, int) and isinstance(at_once, int) and new >= at_once:
            return "no new machine fits (%d of %d)" % (new, at_once)
    return ""


class DrillAccount:
    """The dev gateway through `lib.Drill`'s helpers. Only A0 starts or restarts it (`restart`), since every start re-randomizes the dev passwords, and a gateway it started is detached so that it outlives the run (`detach`), or, in a proof tree outside the proof cycle, left to the drill's teardown (`own`)."""

    def __init__(self, drill: lib.Drill) -> None:
        self.drill = drill
        self.note = ""

    def gateway_healthy(self) -> bool:
        return self.drill.gateway_alive()

    def gateway_state(self) -> dict[str, Any]:
        """`healthy`, plus the `gateway_port=` and `started=` lines of `.account-state` (the last of each, as rdc.sh reads them)."""
        try:
            text = (self.drill.root / ".account-state").read_text(errors="replace")
        except OSError:
            text = ""
        return {
            "healthy": self.drill.gateway_alive(),
            "port": state_value(text, "gateway_port"),
            "started": state_value(text, "started"),
        }

    def restart(self, log_path: pathlib.Path) -> None:
        log_path.parent.mkdir(parents=True, exist_ok=True)
        self.drill.restart_gateway(log_path=log_path)

    def detach(self) -> None:
        self.drill.detach_gateway()

    def own(self) -> None:
        """The drill's teardown stops the gateway this run started (`lib.Drill.stop_gateway`, its whole process group), also when the start replaced a gateway already running, which the teardown would otherwise leave up (`gateway_preexisted`)."""
        self.drill.gateway_preexisted = False

    def mint(self, password: str) -> str:
        """A token for ACCOUNT_LOGIN on the subscription it already holds, recreated only when `subscription_reuse_refusal` says so (`subscription_note` names which). The session calls go over loopback; the token's first use, and with it its IP binding, is the CLI's."""
        d = self.drill
        d.gateway_port_cached = d.gateway_port()
        d.account_ensure_login(ACCOUNT_LOGIN, password)
        jar = http.cookiejar.CookieJar()
        if not d.account_session(ACCOUNT_LOGIN, password, jar):
            raise lib.GatewayError("no session for %s" % ACCOUNT_LOGIN)
        raw = d._request("GET", d.api_base() + "/portal/subscription", None, jar)
        try:
            body = json.loads(raw)
        except ValueError:
            body = None
        refusal = subscription_reuse_refusal(body, time.time())
        if refusal:
            d.account_ensure_subscription(ACCOUNT_LOGIN, ACCOUNT_PLAN)
            subscription = d.account_subscription_id(jar)
            self.note = "subscription recreated (%s)" % refusal
        else:
            subscription = str(body["id"])
            usage = body["repoLicenseIssuances"]
            self.note = "subscription kept (%d of %d issuances used this month)" % (
                usage["used"],
                usage["limit"],
            )
        if not subscription:
            raise lib.GatewayError("no subscription for %s" % ACCOUNT_LOGIN)
        return d.account_mint_token(jar, subscription, MINT_LABEL, list(TOKEN_SCOPES))

    def subscription_note(self) -> str:
        return self.note

    def server_url(self, host: str) -> str:
        """The minting gateway at `host`; empty when no port is recorded. A licence's renewalUrl is stamped from the Host of the request that issued it (private/account src/app.ts baseUrl, routes/license.ts renewalUrlFor), so `host` must be an address the worker reaches."""
        port = self.drill.gateway_port_cached or self.drill.gateway_port()
        return "http://%s:%s" % (host, port) if port and host else ""


# --------------------------------------------------------------------------- the lock


def tmp_is_tmpfs(mounts: str, path: str = "/tmp") -> bool:
    """Whether `path` lives on a tmpfs, read from /proc/mounts text: the longest mount point that holds it decides (a /tmp without a mount of its own sits on its parent)."""
    best = ("", "")
    for line in mounts.splitlines():
        fields = line.split()
        if len(fields) < 3:
            continue
        point, fstype = fields[1].replace("\\040", " "), fields[2]
        inside = point in ("/", path) or path.startswith(point.rstrip("/") + "/")
        if inside and len(point) >= len(best[0]):
            best = (point, fstype)
    return best[1] == "tmpfs"


def lock_path(environ: Mapping[str, str] | None = None) -> pathlib.Path:
    """`$XDG_RUNTIME_DIR`, then `/run/user/<uid>`, each only when it is this user's directory, then a per-user name in the literal /tmp (the order rediacc_ci.core_lease uses)."""
    env = os.environ if environ is None else environ
    uid = os.getuid()
    for runtime in ((env.get("XDG_RUNTIME_DIR") or "").strip(), "/run/user/%d" % uid):
        with contextlib.suppress(OSError):
            if runtime and os.path.isdir(runtime) and os.stat(runtime).st_uid == uid:
                return pathlib.Path(runtime) / LOCK_NAME
    return pathlib.Path("/tmp") / ("rediacc-vm-check-%d.lock" % uid)


class Lock:
    def __init__(self, path: pathlib.Path) -> None:
        self.path = path
        self.fd: int | None = None

    def acquire(self, host: Host, wait_s: float, session: str) -> float:
        """Seconds waited. Raises NotVerifiedError `fleet-busy` naming the holder when the wait runs out."""
        self.path.parent.mkdir(parents=True, exist_ok=True)
        fd = os.open(self.path, os.O_RDWR | os.O_CREAT, 0o600)
        started = host.monotonic()
        while True:
            try:
                fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except BlockingIOError:
                waited = host.monotonic() - started
                if waited >= wait_s:
                    holder = self._holder(fd)
                    os.close(fd)
                    raise NotVerifiedError(
                        "fleet-busy",
                        "another vm:check holds %s after %ds: %s"
                        % (self.path, int(waited), holder),
                    ) from None
                host.sleep(min(1.0, max(0.0, wait_s - waited)))
        self.fd = fd
        os.ftruncate(fd, 0)
        os.pwrite(
            fd,
            json.dumps(
                {"pid": os.getpid(), "session": session, "since": _iso(host.now())}
            ).encode(),
            0,
        )
        return host.monotonic() - started

    @staticmethod
    def _holder(fd: int) -> str:
        try:
            raw = os.pread(fd, 4096, 0).decode(errors="replace")
            data = json.loads(raw)
        except (OSError, ValueError):
            return "holder unknown"
        return "pid %s, session %s, since %s" % (
            data.get("pid"),
            data.get("session"),
            data.get("since"),
        )

    def release(self) -> None:
        if self.fd is None:
            return
        with contextlib.suppress(OSError):
            os.ftruncate(self.fd, 0)
            fcntl.flock(self.fd, fcntl.LOCK_UN)
        os.close(self.fd)
        self.fd = None


# --------------------------------------------------------------------------- parsing helpers


def _iso(epoch: float) -> str:
    return datetime.datetime.fromtimestamp(epoch, datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def _data_list(raw: str) -> list[dict[str, Any]]:
    """The array of a CLI `-o json` envelope (`data`), or a bare array."""
    parsed = wire.parse(raw)
    data = wire.lookup(parsed, "data")
    if not isinstance(data, list):
        data = parsed
    if not isinstance(data, list):
        return []
    return [d for d in data if isinstance(d, dict)]


# The rc `VmCheck.repo_list` gives a `repo list` that exited 0 without a list on stdout (sysexits EX_DATAERR). Every caller reads rc != 0 as a failed list, so an empty or clipped stdout, or a pending job ticket, no longer reads as a machine with no repositories (vm:check run vmc-11100841-450cef, K2.6).
LIST_UNREADABLE_RC = 65


def list_problem(out: str) -> str:
    """Why `out` is not a `repo list -o json` answer, empty when it is one: an envelope whose `data` is an array, or a bare array."""
    if not out.strip():
        return "stdout is empty"
    parsed = wire.parse(out)
    if parsed is wire.MISSING:
        return "stdout is not JSON"
    if isinstance(parsed, list) or isinstance(wire.lookup(parsed, "data"), list):
        return ""
    return "stdout JSON carries no data array"


def os_matches(image: str, os_id: str, version: str) -> bool:
    """`ubuntu-24.04` against /etc/os-release's `ubuntu 24.04`; `rocky-9` against `rocky 9.4`."""
    distro, _, wanted = image.rpartition("-")
    if not distro:
        return False
    return os_id in (distro, OS_ALIASES.get(distro, distro)) and (
        version == wanted or version.startswith(wanted + ".")
    )


def fork_tags(stamp: str, nonce: str) -> tuple[str, str]:
    return ("%s-%s-%s-a" % (TAG_PREFIX, stamp, nonce), "%s-%s-%s-b" % (TAG_PREFIX, stamp, nonce))


def stamp_age_s(stamp: str, now: float) -> float | None:
    """Seconds since an MMDDHHMM UTC stamp, taking the year that puts it in the past; None for a stamp that is no date."""
    current = datetime.datetime.fromtimestamp(now, datetime.UTC)
    for year in (current.year, current.year - 1):
        try:
            when = datetime.datetime.strptime("%d%s" % (year, stamp), "%Y%m%d%H%M").replace(
                tzinfo=datetime.UTC
            )
        except ValueError:
            continue
        if when.timestamp() <= now + 60:
            return now - when.timestamp()
    return None


def key_state(raw: str) -> tuple[Any, str]:
    """`data.embedded` of a `config ssh show -o json` envelope, or None with what the output was instead: not JSON, JSON that is not an object, a `data` that is not an object (review e9309c59.1: those two JSON shapes were reported as not JSON), or no `data.embedded`."""
    try:
        doc = json.loads(raw)
    except ValueError:
        return None, "its output is not JSON"
    if not isinstance(doc, dict):
        return None, "its JSON is a %s, not an object" % type(doc).__name__
    data = doc.get("data")
    if data is not None and not isinstance(data, dict):
        return None, "its JSON data is a %s, not an object" % type(data).__name__
    embedded = (data or {}).get("embedded")
    return embedded, "" if embedded is not None else "its JSON has no data.embedded"


def renewal_origin(url: str) -> str:
    """The scheme://host[:port] of an account-server URL, "" when it names none (the CLI's `renewalOrigin`, packages/cli/src/services/account/license-batch.ts, keeps an unparsable URL as itself; here it matches nothing)."""
    parsed = urllib.parse.urlsplit(url.strip())
    if not parsed.scheme or not parsed.netloc:
        return ""
    return "%s://%s" % (parsed.scheme, parsed.netloc)


def scan_entries(out: str) -> list[dict[str, Any]] | None:
    """The entries of renet's `repository license-scan --output json` answer (a JSON array, possibly after log lines), None when stdout holds no such array."""
    for i, line in enumerate(out.splitlines()):
        if line.lstrip().startswith("["):
            try:
                data = json.loads("\n".join(out.splitlines()[i:]))
            except ValueError:
                return None
            if isinstance(data, list) and all(isinstance(e, dict) for e in data):
                return data
            return None
    return None


def is_ops_vm_ip(ip: str) -> bool:
    """True only for a dotted IPv4 literal inside OPS_VM_NETWORK/24: a hostname, an IPv6 form or a look-alike such as `192.168.111.11.example.com` is not an ops VM."""
    parts = ip.split(".")
    if len(parts) != 4 or not all(p.isascii() and p.isdigit() and int(p) <= 255 for p in parts):
        return False
    return ".".join(parts[:3]) == OPS_VM_NETWORK


def refusal_line(text: str) -> str:
    """The first line of `text` carrying an AGENT_REFUSALS marker, stripped; "" when none does."""
    for line in text.splitlines():
        if any(m in line for m in AGENT_REFUSALS):
            return line.strip()
    return ""


def first_line(text: str) -> str:
    for line in text.splitlines():
        if line.strip():
            return line.strip()
    return ""


def last_lines(text: str, count: int = 3) -> str:
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    return " | ".join(lines[-count:])


def envelope_errors(out: str) -> str:
    """The error messages of a CLI JSON envelope on stdout, empty when `out` is not one. Its raw tail is the metrics block, which says nothing."""
    try:
        doc = json.loads(out)
    except (ValueError, TypeError):
        return ""
    if not isinstance(doc, dict):
        return ""
    errors = doc.get("errors")
    if not isinstance(errors, list):
        return ""
    msgs = [
        " ".join(str(e.get("message") or e.get("code") or e).split())
        for e in errors
        if isinstance(e, dict)
    ]
    return " | ".join(msgs[:3])


def remote_evidence(res: Result) -> str:
    """A failed remote command's evidence, stderr first: `term connect` puts the remote stderr on stderr and a JSON envelope on stdout, and the envelope's tail filled the 200-byte evidence (2026-10-15). The CLI's own startup lines on stderr go unless nothing else is there, because they filled it ahead of a refusal (2026-11-04), and the envelope gives its error messages rather than its tail. When stderr holds only startup lines, stdout leads, so those lines cannot fill the evidence ahead of the envelope's errors (vm:check run vmc-11100841-450cef)."""
    remote = "\n".join(
        ln for ln in res.err.splitlines() if not ln.lstrip().startswith(CLI_STARTUP_MARKS)
    )
    stdout = envelope_errors(res.out) or last_lines(res.out) or "<empty>"
    if remote.strip():
        return "rc=%d stderr: %s | stdout: %s" % (res.rc, last_lines(remote), stdout)
    return "rc=%d stdout: %s | stderr: %s" % (res.rc, stdout, last_lines(res.err) or "<empty>")


def _renet_binary_missing(why: str) -> bool:
    """Whether an `rdc` failure says the worker has no renet binary at all (a freshly recreated ops VM), as opposed to any other refusal."""
    # GNU env quotes the path with ASCII ' in the C locale and with U+2018/U+2019 in a UTF-8 one
    # (a recreated fleet, 2026-11-12: "env: ‘/usr/lib/rediacc/renet/0.0.0-dev/renet’: No such file").
    return re.search(r"/renet['’]?: No such file or directory", why) is not None


def rdc_failure(res: Result) -> str:
    """Why an `rdc` call failed. With `-o json` the CLI puts its errors in the JSON envelope on stdout and only progress lines on stderr, so a reason read from stderr alone named "Listing repositories..." and dropped `SSH connection error: connect EHOSTUNREACH` (2026-10-14T23:53Z)."""
    try:
        doc = json.loads(res.out)
    except (ValueError, TypeError):
        doc = None
    if isinstance(doc, dict):
        msgs = [
            str(e.get("message") or e.get("code") or e)
            for e in (doc.get("errors") or [])
            if isinstance(e, dict)
        ]
        if msgs:
            return " | ".join(msgs[:3])
        # An envelope with no error entry is data, not a diagnosis; its raw tail would read as one.
        return last_lines(res.err) or "rc=%d with no error in the CLI's JSON envelope" % res.rc
    return last_lines(res.err) or last_lines(res.out)


def failed_assertions(text: str) -> list[str]:
    """`<number> <description>` of every FAIL row in the drill's summary table; empty when there is no summary. The live assertion lines above the summary are not read, so a row is counted once."""
    clean = ANSI_ESCAPE.sub("", text)
    start = clean.rfind(DRILL_SUMMARY_HEADER)
    if start < 0:
        return []
    return ["%s %s" % row for row in DRILL_FAIL_ROW.findall(clean[start:])]


def classify_drill(res: Result) -> tuple[str, str]:
    """(outcome, detail) of one account drill, read from its last summary line: DRILL_FAILED when an assertion failed, DRILL_SKIP for a SKIPPED line or 0 assertions or rc 0 with no summary, DRILL_OK for rc 0 with a positive count and the PASSED line, DRILL_SETUP for anything else (a non-zero rc with no summary is a preflight that stopped the drill)."""
    text = ANSI_ESCAPE.sub("", res.text())
    counts = DRILL_SUMMARY.findall(text)
    total, passed, failed = (int(n) for n in counts[-1]) if counts else (-1, -1, -1)
    if failed > 0:
        # The assertion names, not the tail: the tail is the last failure dump, which on 2026-10-20 was a base64 licence payload.
        names = failed_assertions(text)
        return DRILL_FAILED, "%d of %d assertions failed: %s" % (
            failed,
            total,
            "; ".join(names) if names else last_lines(text),
        )
    if DRILL_SKIPPED.search(text) or total == 0:
        return DRILL_SKIP, "rc=%d, a SKIPPED line or 0 assertions: %s" % (res.rc, last_lines(text))
    if total < 0:
        if res.rc == 0:
            return DRILL_SKIP, "rc=0 with no summary line, so nothing was proven"
        return DRILL_SETUP, "rc=%d with no summary line: %s" % (res.rc, last_lines(text))
    if res.rc != 0 or not DRILL_PASSED.search(text):
        return DRILL_SETUP, "rc=%d, %d assertions and 0 failed, but no PASSED line: %s" % (
            res.rc,
            total,
            last_lines(text),
        )
    return DRILL_OK, "%d assertions passed" % passed


def state_value(text: str, key: str) -> str:
    """The LAST `<key>=` value of a `.account-state` text, as rdc.sh reads it (`grep ... | tail -1`); empty when absent."""
    values = [ln.split("=", 1)[1].strip() for ln in text.splitlines() if ln.startswith(key + "=")]
    return values[-1] if values else ""


def _as_int(value: object) -> int | None:
    text = str(value).strip() if value is not None else ""
    return int(text) if text.isdigit() else None


# --------------------------------------------------------------------------- options


@dataclasses.dataclass
class Options:
    changed: bool = False
    # `--base <ref>` replaces the resolved push base of `--changed`, so a run on `main` (where origin/main is HEAD and nothing differs) can name a tag or commit to diff against.
    base: str = ""
    os_image: str = ""
    parent: str = DEFAULT_PARENT
    machine: str = ""
    wait_s: float = DEFAULT_WAIT_S
    selftest: bool = False
    keep_work: bool = False
    net_base: str = DEFAULT_NET_BASE
    # `--only <id>[,...]` runs P0 plus the named steps alone, to iterate one step without a full run; a run so narrowed writes a run record, never receipt.json, and is never VERIFIED itself (`_finish`). When it names only steps the FAILED receipt of its tree failed or skipped, and keeps that receipt's tree and build identity, its rows merge into that receipt, which is re-judged whole (`_merge_into_failed`, `vm_tier.merge_refusal`).
    only: frozenset[str] = frozenset()
    # `--dry-run` prints what the run would prove (sides, phases, areas and their legs) and touches nothing: no lock, no fleet, no gateway, no receipt.
    dry_run: bool = False
    # `--paths <p>[,...]` (only with `--dry-run`) evaluates the given console-relative paths instead of the diff, to ask what a change WOULD select.
    paths: tuple[str, ...] = ()
    # `--commit <sha>` (agent/plans/PLAN-push-decoupling.md D1.4) runs from the kept ci:quick clone sitting at that ancestor of HEAD, with the clone's own builds and gateway record, and files the receipt archive under the pinned tree. It holds the clone's pid lock (`<clone>.lock`, `hold_clone_lock`) for its whole run and is refused, naming the holder, while another run holds it; with `--changed` it diffs the pinned commit (agent/plans/PLAN-proof-tree.md D4).
    commit: str = ""
    # `--windows-client <ip>` (Tier B, PLAN-windows-lane D14) routes the `vm_check_winclient.ROWS` calls through that Windows VM; `--rdc-exe <path>` stages that rdc.exe there instead of the bundle.
    windows_client: str = ""
    rdc_exe: str = ""
    # `--failed` reads the current receipt (`receipt.json`) and, when it is the FAILED receipt of this very tree, reruns exactly its failed and skipped steps and its failed and skipped external legs through the `--only` path (`failed_rerun_ids`), so the merge can repair the receipt; when it is a NOT_VERIFIED receipt of this tree whose one shortfall is external legs left not-verified (`leg_rerun_refusal`), it reruns exactly those legs; any other receipt is refused by name before any fleet work.
    failed: bool = False
    # `--sides <side>[,...]` narrows the required phases to the named sides (`_narrow_sides`); empty is no narrowing.
    sides: frozenset[str] = frozenset()


def only_step_ids() -> frozenset[str]:
    """The step ids `--only` accepts: every terminal step of `VmCheck._ONLY_DEPS`, and P5. The infra chain (P0-P4) always runs, so it is not nameable."""
    return frozenset(VmCheck._ONLY_DEPS) | {"P5"}


def only_leg_ids() -> frozenset[str]:
    """The `external` leg ids `--only` accepts, so one e2e suite or fleet leg can be iterated without the whole battery."""
    return frozenset(leg.id for _area, leg in external_legs(trigger.AREAS))


def parse_args(argv: Sequence[str], environ: Mapping[str, str] | None = None) -> Options:
    env = os.environ if environ is None else environ
    selftest, keep_work, rest = lib.parse_common_args(list(argv))
    parser = argparse.ArgumentParser(
        prog="npm run vm:check --", description=__doc__.split("\n", 1)[0]
    )
    parser.add_argument("--changed", action="store_true")
    parser.add_argument("--base", default=None)
    parser.add_argument("--os", dest="os_image", default="")
    parser.add_argument("--parent", default=env.get("VM_CHECK_PARENT") or DEFAULT_PARENT)
    parser.add_argument("--machine", default="")
    parser.add_argument("--wait", dest="wait_s", type=float, default=DEFAULT_WAIT_S)
    parser.add_argument("--only", default="")
    parser.add_argument("--failed", action="store_true")
    parser.add_argument("--dry-run", dest="dry_run", action="store_true")
    parser.add_argument("--paths", action="append", default=[])
    parser.add_argument("--commit", default="")
    parser.add_argument("--windows-client", dest="windows_client", default="")
    parser.add_argument("--rdc-exe", dest="rdc_exe", default="")
    parser.add_argument("--sides", default=None)
    ns = parser.parse_args(rest)
    if ns.windows_client:
        try:
            ns.windows_client = vm_check_winclient.parse_ip(ns.windows_client)
        except ValueError as exc:
            parser.error("--windows-client needs a literal IPv4 address: %s" % exc)
        if ns.changed:
            parser.error(
                "--windows-client rides the whole renet battery, so it does not combine with --changed"
            )
        if ns.only:
            parser.error(
                "--windows-client does not combine with --only: its rows merge into no receipt"
            )
    if ns.rdc_exe:
        if not ns.windows_client:
            parser.error(
                "--rdc-exe stages a CLI on the Windows client, so it needs --windows-client"
            )
        if not os.path.isfile(ns.rdc_exe):
            parser.error("--rdc-exe names no file: %s" % ns.rdc_exe)
        ns.rdc_exe = os.path.abspath(ns.rdc_exe)
    ns.commit = ns.commit.strip()
    if ns.commit and ns.dry_run:
        parser.error("--commit pins a run; --dry-run reads the diff and judges nothing")
    # `--commit` with `--changed` diffs the PINNED commit against its own push base (`_evaluate_trigger`, agent/plans/PLAN-proof-tree.md D4).
    paths_ = tuple(p.strip() for chunk in ns.paths for p in chunk.split(",") if p.strip())
    if ns.paths and not paths_:
        parser.error("--paths needs at least one path")
    if paths_ and not ns.dry_run:
        parser.error("--paths only applies with --dry-run")
    if ns.dry_run and ns.only:
        parser.error("--dry-run and --only do not combine: --only is an iteration run")
    if ns.failed and ns.only:
        parser.error(
            "--failed reads its steps from the current receipt, so it does not combine with --only"
        )
    if ns.failed and ns.dry_run:
        parser.error("--failed reruns steps; --dry-run judges nothing")
    if ns.failed and ns.windows_client:
        parser.error(
            "--windows-client does not combine with --failed: its rows merge into no receipt"
        )
    if paths_ and ns.base is not None:
        parser.error("--paths replaces the diff, so --base has nothing to name")
    if ns.base is not None:
        ns.base = ns.base.strip()
    if ns.base is not None and not ns.base:
        parser.error("--base needs a ref")
    if ns.base is not None and not ns.changed:
        parser.error("--base only applies with --changed")
    only = frozenset(s.strip() for s in ns.only.split(",") if s.strip())
    known = only_step_ids() | only_leg_ids()
    unknown = sorted(only - known)
    if unknown:
        parser.error(
            "--only names no step: %s (known: %s)" % (", ".join(unknown), ", ".join(sorted(known)))
        )
    sides: frozenset[str] = frozenset()
    if ns.sides is not None:
        sides = frozenset(s.strip() for s in ns.sides.split(",") if s.strip())
        if not sides:
            parser.error("--sides needs at least one side (%s)" % ", ".join(trigger.SIDES))
        unknown_sides = sorted(sides - set(trigger.SIDES))
        if unknown_sides:
            parser.error(
                "--sides names no side: %s (known: %s)"
                % (", ".join(unknown_sides), ", ".join(trigger.SIDES))
            )
        if only:
            parser.error("--sides narrows a whole run; --only already names its steps")
        if ns.failed:
            parser.error(
                "--failed reads its steps from the current receipt, so it does not combine with --sides"
            )
        if ns.dry_run:
            parser.error("--sides narrows a run; --dry-run judges nothing")
        if ns.windows_client and SIDE_RENET not in sides:
            parser.error("--windows-client rides the renet battery, so --sides must name renet")
    return Options(
        changed=ns.changed,
        base=ns.base or "",
        os_image=ns.os_image,
        parent=ns.parent,
        machine=ns.machine,
        wait_s=ns.wait_s,
        selftest=selftest,
        keep_work=keep_work,
        net_base=env.get("VM_NET_BASE") or DEFAULT_NET_BASE,
        only=only,
        dry_run=ns.dry_run,
        paths=paths_,
        commit=ns.commit,
        windows_client=ns.windows_client,
        rdc_exe=ns.rdc_exe,
        failed=ns.failed,
        sides=sides,
    )


# The one NOT_VERIFIED class a `--failed` or `--only` run may repair: the battery, every required phase and the teardown were proven, and only an external leg could not be judged.
LEG_RERUN_CLASS = "area-not-verified"


def unproven_leg_ids(receipt: Mapping[str, Any]) -> list[str]:
    """The leg ids of the external leg rows of `receipt` that did not pass and whose `outcome` is not-verified (`OUTCOME_NOT_VERIFIED`: the fleet would not come up, a setup command failed, or the suite ran no test), in ledger order, each once. PURE."""
    out: list[str] = []
    for row in receipt.get("steps") or []:
        if not isinstance(row, dict) or row.get("verdict") == "ok":
            continue
        sid = str(row.get("id"))
        leg = sid[len(EXTERNAL_ROW) :]
        if (
            sid.startswith(EXTERNAL_ROW)
            and row.get("outcome") == OUTCOME_NOT_VERIFIED
            and leg not in out
        ):
            out.append(leg)
    return out


def leg_rerun_refusal(receipt: Mapping[str, Any]) -> str | None:
    """Why the NOT_VERIFIED `receipt` takes no `--failed` or `--only` rerun, or None when it does: it ended `area-not-verified` (LEG_RERUN_CLASS) with no stop row, a clean teardown and every required phase run, and every row that is not ok is an external leg row whose outcome is not-verified and whose leg `--only` can name, and every area leg not ok is such an external leg. A real failed assertion makes a receipt FAILED, which keeps the FAILED rules; any other NOT_VERIFIED class (an agent-guard refusal, a teardown that was not clean, a required phase that did not run, a receipt leg such as the backup check) is refused, since no leg rerun can repair it. PURE."""
    tree = str(receipt.get("tree"))[:12]
    if receipt.get("status") != receipt_mod.NOT_VERIFIED:
        return "the receipt of tree %s is %s, not NOT_VERIFIED" % (tree, receipt.get("status"))
    cls = (receipt.get("reason") or {}).get("class")
    if cls != LEG_RERUN_CLASS:
        return (
            "the receipt of tree %s is NOT_VERIFIED %s, and only an %s receipt (every leg but an external one proven) takes a leg rerun; run the whole check"
            % (tree, cls, LEG_RERUN_CLASS)
        )
    rows = [r for r in receipt.get("steps") or [] if isinstance(r, dict)]
    if any(r.get("id") == "--" for r in rows):
        return "the receipt of tree %s stopped part-way (a `--` row); run the whole check" % tree
    if (receipt.get("teardown") or {}).get("ok") is not True:
        return (
            "the receipt of tree %s left resources behind at teardown; run the whole check" % tree
        )
    phases = receipt.get("phases") or {}
    unrun = sorted(
        side
        for side, phase in phases.items()
        if isinstance(phase, dict) and phase.get("required") and not phase.get("ran")
    )
    if unrun:
        return "the receipt of tree %s did not run the required %s phase; run the whole check" % (
            tree,
            " and ".join(unrun),
        )
    legs = unproven_leg_ids(receipt)
    nameable = only_leg_ids()
    other = [
        str(r.get("id"))
        for r in rows
        if r.get("verdict") != "ok"
        and not (
            str(r.get("id")).startswith(EXTERNAL_ROW)
            and r.get("outcome") == OUTCOME_NOT_VERIFIED
            and str(r.get("id"))[len(EXTERNAL_ROW) :] in nameable
        )
    ]
    if other:
        return (
            "the receipt of tree %s has %s, which is not an external leg left not-verified; run the whole check"
            % (tree, ", ".join(dict.fromkeys(other)))
        )
    if not legs:
        return "the receipt of tree %s names no external leg left not-verified" % tree
    stray = [
        "%s/%s (%s %s)" % (area, leg.get("id"), leg.get("kind"), leg.get("status"))
        for area, entry in (receipt.get("areas") or {}).items()
        for leg in (entry or {}).get("legs") or []
        if leg.get("status") != LEG_OK
        and not (
            leg.get("kind") == trigger.LEG_EXTERNAL
            and leg.get("status") == LEG_NOT_VERIFIED
            and leg.get("id") in legs
        )
    ]
    if stray:
        return (
            "the receipt of tree %s has area legs no leg rerun repairs: %s; run the whole check"
            % (tree, "; ".join(stray))
        )
    return None


def leg_merge_refusal(base: dict[str, Any], run: dict[str, Any]) -> str | None:
    """Why the `--only` run record `run` may not merge into the NOT_VERIFIED receipt `base`, or None: `leg_rerun_refusal` admits the base, the run names only legs the base left not-verified (by row id `X.<leg>`), and the run and identity rules of `vm_tier.merge_refusal` hold unchanged (each named row ok, no failed or stop row, a clean teardown, a narrowed-pass reason, and the same tree, inputs, submodules and renet build). PURE."""
    refused = leg_rerun_refusal(base)
    if refused is not None:
        return refused
    named = run.get("only")
    if not (isinstance(named, list) and named and all(isinstance(s, str) for s in named)):
        return "the run record names no --only steps, so it is not a --only run"
    if run.get("runId") == base.get("runId") or any(
        isinstance(e, dict) and e.get("runId") == run.get("runId") for e in base.get("merged") or []
    ):
        return "run %s is already part of this receipt" % run.get("runId")
    repairable = [EXTERNAL_ROW + leg for leg in unproven_leg_ids(base)]
    extra = [s for s in named if s not in repairable]
    if extra:
        return (
            "the --only run names %s, which the NOT_VERIFIED receipt did not leave not-verified (it left %s)"
            % (", ".join(extra), ", ".join(repairable))
        )
    return receipt_mod._run_refusal(run, named, repairable) or receipt_mod._identity_mismatch(
        base, run
    )


def failed_rerun_ids(receipt: Mapping[str, Any] | None, tree: str) -> tuple[frozenset[str], str]:
    """`--failed`: (the `--only` ids to rerun, "") from the current receipt, or (empty, why) when it names nothing this run may rerun. The receipt must be one of `tree` that a `--only` merge takes: a FAILED receipt (`vm_tier.base_refusal`), where every FAIL or skip row becomes its `--only` id (an external leg row `X.<leg>` its leg id) and a row `--only` cannot name refuses the whole rerun by name; or a NOT_VERIFIED receipt whose only unproven rows are external legs left not-verified by infrastructure (`leg_rerun_refusal`), where exactly those legs are rerun. PURE."""
    if receipt is None:
        return frozenset(), "no current vm:check receipt (%s/%s); run the whole check" % (
            receipt_mod.CACHE_DIR,
            receipt_mod.LATEST,
        )
    if receipt.get("tree") != tree:
        return frozenset(), (
            "the current receipt (run %s) is for tree %s, not this tree %s; run the whole check"
            % (receipt.get("runId"), str(receipt.get("tree"))[:12], tree[:12])
        )
    if receipt.get("status") == receipt_mod.NOT_VERIFIED:
        refused = leg_rerun_refusal(receipt)
        if refused is not None:
            return frozenset(), "the current receipt (run %s): %s" % (receipt.get("runId"), refused)
        return frozenset(unproven_leg_ids(receipt)), ""
    if receipt.get("status") != receipt_mod.FAILED:
        return frozenset(), (
            "the current receipt of tree %s (run %s) is %s, and only a FAILED receipt, or a NOT_VERIFIED one whose only unproven rows are external legs left not-verified, names steps to rerun"
            % (tree[:12], receipt.get("runId"), receipt.get("status"))
        )
    refused = receipt_mod.base_refusal(dict(receipt))
    if refused is not None:
        return frozenset(), refused
    steps, legs = only_step_ids(), only_leg_ids()
    ids: set[str] = set()
    stuck: list[str] = []
    for row in receipt.get("steps") or []:
        if not isinstance(row, dict) or row.get("verdict") not in ("FAIL", "skip"):
            continue
        sid = str(row.get("id"))
        if sid in steps:
            ids.add(sid)
        elif sid.startswith(EXTERNAL_ROW) and sid[len(EXTERNAL_ROW) :] in legs:
            ids.add(sid[len(EXTERNAL_ROW) :])
        elif sid not in stuck:
            stuck.append(sid)
    if stuck:
        return frozenset(), (
            "the current receipt failed or skipped %s, which --only cannot rerun; run the whole check"
            % ", ".join(stuck)
        )
    if not ids:
        return frozenset(), "the current receipt names no failed or skipped step to rerun"
    return frozenset(ids), ""


# --------------------------------------------------------------------------- the check


class VmCheck:
    def __init__(
        self,
        root: pathlib.Path,
        opts: Options,
        host: Host,
        account: Account,
        work: pathlib.Path,
        lock: Lock,
        out=None,
        environ: Mapping[str, str] | None = None,
        inputs_fn: Callable[[pathlib.Path], str | None] = trigger.inputs,
        account_modified_fn: Callable[[pathlib.Path], bool | None] = trigger.account_modified,
        account_digest_fn: Callable[[pathlib.Path], str | None] = trigger.account_worktree_digest,
        dirty_fn: Callable[[pathlib.Path, Collection[str]], bool | None] = trigger.console_dirty,
        renet_modified_fn: Callable[[pathlib.Path], bool | None] = lambda root: (
            trigger.submodule_modified(root, trigger.RENET_SUBMODULE)
        ),
        u1_fn: Callable[[VmCheck], None] = upgrade_converge.run,
        extra_fns: Mapping[str, Callable[[VmCheck], None]] | None = None,
        receipt_fn: Callable[[pathlib.Path, str], tuple[bool, str]] = backup_receipt_admits,
        publish_root: pathlib.Path | None = None,
        a1_leg_fn: Callable[
            [pathlib.Path, str, Mapping[str, str]], Mapping[str, receipt_mod.GateCover]
        ] = receipt_mod.a1_leg,
        renet_leg_key_fn: Callable[
            [pathlib.Path, str], Mapping[str, str] | None
        ] = receipt_mod.renet_leg_key,
        vm_legs: str = receipt_mod.VM_LEGS_LOCAL,
    ) -> None:
        self.root = root
        # Where a whole run proves its external legs (module docstring, VM_LEGS): `local`, `compare` or `github`; `main` reads it with `vm_legs_mode`.
        if vm_legs not in receipt_mod.VM_LEGS_MODES:
            raise ValueError(
                "vm_legs is %r, not one of %s" % (vm_legs, "|".join(receipt_mod.VM_LEGS_MODES))
            )
        self.vm_legs = vm_legs
        # The `vmLegs` record: the legs this run left to GitHub, and under `compare` the legs it ran here to compare.
        self.deferred: list[dict[str, Any]] = []
        self.compared: list[dict[str, Any]] = []
        # The renet leg's reuse key at this root from the built binary's sha256 (`renet_reuse`, `vm_tier.renet_leg_key`); a test injects a stub.
        self.renet_leg_key_fn = renet_leg_key_fn
        # Judges the A1 receipt leg (`a1_judge`) against the ci:quick receipts; a test injects a stub.
        self.a1_leg_fn = a1_leg_fn
        # The A1 steps a ci:quick receipt covers (`a1_judge`), and the receipt's `legs` record.
        self.a1_cover: dict[str, receipt_mod.GateCover] = {}
        self.legs: dict[str, dict[str, Any]] = {}
        # A pinned run: the main checkout whose `<tree>.json` archive the push guard reads. `root` is then the kept clone, so every build, script and gateway record is the clone's own.
        self.publish_root = publish_root
        # Judges a `receipt` area leg (the backup-check receipt) for this run's tree; a test injects a stub.
        self.receipt_fn = receipt_fn
        self.opts = opts
        self.host = host
        self.account = account
        self.work = work
        self.lock = lock
        self.out = out if out is not None else sys.stdout
        self.environ = dict(os.environ if environ is None else environ)
        self.inputs_fn = inputs_fn
        self.account_modified_fn = account_modified_fn
        self.account_digest_fn = account_digest_fn
        self.dirty_fn = dirty_fn
        self.renet_modified_fn = renet_modified_fn
        # The live U1 step; a test injects a stub so the fake host never meets U1's own CLI calls (the pure U1 helpers are tested directly).
        self.u1_fn = u1_fn
        # The EXTRA_RENET_STEPS live functions, by step id; a test replaces one with a stub the same way.
        self.extra_fns: dict[str, Callable[[VmCheck], None]] = {
            step_id: fn for step_id, _deps, fn in EXTRA_RENET_STEPS
        }
        self.extra_fns.update(extra_fns or {})
        self.rdc_sh = str(root / "rdc.sh")
        self.renet_bin = root / trigger.RENET_SUBMODULE / "bin" / "renet"
        self.ssh_user = vm_ssh.default_user(self.environ)
        self._disk_tmpdir()
        self.ssh_key = vm_ssh.default_key(self.environ)
        self.bridge_ip = opts.net_base + BRIDGE_SUFFIX
        self.worker_ip = opts.net_base + WORKER_SUFFIX
        # Ledger
        self.steps: list[dict[str, Any]] = []
        self.assertions = 0
        self.failures: list[str] = []
        self.reason: tuple[str, str] | None = None
        # KEEP GOING: the steps that failed or could not judge, by id, with why; a later step whose prerequisites (`_ONLY_DEPS`) name one of them is a skip row, never run (`_guarded`).
        self.broken: dict[str, str] = {}
        self.leftovers: list[str] = []
        # Licence state a P5 sweep could not purge: carried into the T row like a teardown purge, so the run cannot reach VERIFIED over a dead blob.
        self.sweep_leftovers: list[str] = []
        # True once this run moved the config entry of an absent grand into the archive; teardown purges that record.
        self.archived_parent = False
        # True once this run's forks and VS Code connection were torn down ahead of the external legs (`_release_forks`), whose e2e setup may recreate the VMs; T then only adds `release_leftovers`.
        self.forks_released = False
        self.release_leftovers: list[str] = []
        # The account-server pid file an external leg writes (LEG_SERVER_PID_FILE), with its text before the first leg ran: T stops the server of a pid the file came to name during the run (`_stop_leg_servers`).
        self.leg_server_watch: tuple[pathlib.Path, str] | None = None
        self.leg_servers_stopped: list[int] = []
        # Run state
        self.token: str | None = None
        self.account_server = ""
        # True while the token was minted on localhost because no interface sat on the VM network yet (a cold fleet): P2 re-mints it on the bridge address once the fleet is up (`p4_rebind`).
        self.minted_on_loopback = False
        # True once P4 minted on the dev gateway: every later `./rdc.sh` call then runs with RDC_DEV=1.
        self.dev_config = False
        # The host `_mint_on` last routed the token to, so a teardown that has to revive the gateway re-mints on the same address.
        self.mint_host = ""
        self.password: str | None = None
        self.machine_ip = ""
        self.grand_created = False
        self.locked = False
        # True when P0 gave up on the fleet lock (`fleet-busy`): the run judged nothing and a holder may still be running, so `_finish` keeps its record under its run id and never touches receipt.json.
        self.lock_lost = False
        self.fleet_mode = ""
        self.fleet_started = False
        self.fleet_os = ""
        self.ips: list[str] = []
        self.machine = opts.machine
        self.landlock: dict[str, str] = {}
        self.forks: list[dict[str, Any]] = []
        self.guids: dict[str, str] = {}
        self.network_ids: dict[str, str] = {}
        self.connection = ""
        self.renet: dict[str, Any] = {
            "pointer": "",
            "checkout": "",
            "built": "",
            "modified": None,
            "deployed": None,
        }
        self.trigger_info: dict[str, Any] = {
            "base": None,
            "via": "always",
            "hits": [],
            "sides": sorted(trigger.SIDES),
            "areas": [],
        }
        # The areas of `tiers.vm.areas` the change touches (always evaluated against the push base, with or without `--changed`, so a full run cannot skip an area's legs), and their legs' verdicts after the run.
        self.areas: frozenset[str] = frozenset()
        self.area_results: dict[str, dict[str, Any]] = {}
        # The A1 suites run on a worker thread beside P0-P3 (`a1_start`); it only collects results, and the main thread records them at `a1_join`.
        self.a1_thread: threading.Thread | None = None
        self.a1_results: list[tuple[str, str, str | None, Result]] = []
        self.a1_error: Exception | None = None
        # Both phases unless `--changed` narrows them.
        self.phases: dict[str, dict[str, bool]] = {
            side: {"required": True, "ran": False} for side in trigger.SIDES
        }
        self.account_info: dict[str, Any] = {
            "pointer": "",
            "checkout": "",
            "modified": None,
            "gateway": {"mode": None, "port": None, "started": None},
        }
        self.tree = ""
        self.head = ""
        self.inputs: str | None = None
        # The per-phase digests `surfaces.inputs_by` gives (agent/plans/PLAN-proof-tree.md D2), None where this tree's surfaces module has no such function.
        self.inputs_by: dict[str, str] | None = None
        # The per-phase product digests `surfaces.product_by` gives (the phase surfaces without the instrument), recorded as `productBy` so the live recorder can admit a receipt across a drill-script-only edit.
        self.product_by: dict[str, str] | None = None
        self.run_id = ""
        self.started_at = 0.0
        self.started_mono = 0.0
        self.b_stat = ""
        self.tags: tuple[str, str] = ("", "")
        # Tier B's seam (`--windows-client`), None on every other run.
        self.winclient = (
            vm_check_winclient.WindowsClient(self, opts.windows_client, opts.rdc_exe)
            if opts.windows_client
            else None
        )

    # ------------------------------------------------------------------ output

    def _disk_tmpdir(self) -> None:
        """Points TMPDIR at a run directory under the receipt cache (`.ci/cache/vm-check/vm-check-tmp-<stamp>`, never the tmpfs-backed work dir) when /tmp is a tmpfs, for every child (CLI calls, suites, drills): a per-user tmpfs quota (usrquota) made the A1.1 server suite fail with EDQUOT on a native host (2026-11-25). An exported TMPDIR is the caller's choice and stays; an unreadable /proc/mounts is said, and the environment is left as found."""
        if self.environ.get("TMPDIR"):
            return
        try:
            on_tmpfs = tmp_is_tmpfs(self.host.proc_mounts())
        except OSError as exc:
            self.say("        /proc/mounts is unreadable (%s); TMPDIR is left unset" % exc)
            return
        if not on_tmpfs:
            return
        cache = self.root / receipt_mod.CACHE_DIR
        cache.mkdir(parents=True, exist_ok=True)
        # A stamped run directory, removed at exit and swept by the next run when this one is killed (PLAN-host-temp-disposal HT8a).
        self.environ["TMPDIR"] = runtmp.run_dir("vm-check-tmp-", base=str(cache))

    def say(self, text: str = "") -> None:
        print(text, file=self.out)
        self.out.flush()

    def scrub(self, text: str) -> str:
        """`text` with the minted token and the login password removed, should a child or an exception ever echo them."""
        if self.token:
            text = text.replace(self.token, "<token>")
        if self.password:
            text = text.replace(self.password, "<password>")
        return text

    def _clean(self, text: str) -> str:
        """Evidence from a child's output, clipped and scrubbed."""
        return receipt_mod.clip_evidence(" ".join(self.scrub(text).split()))

    def record(
        self,
        step_id: str,
        desc: str,
        ok: bool | None,
        res: Result | None = None,
        evidence: str = "",
        *,
        assertion: bool = False,
        log_path: str = "",
        failed: Sequence[str] = (),
    ) -> bool:
        """One ledger row. `ok` None is a skip; `assertion` counts it towards the verdict's ledger. `log_path` (the kept full output) and `failed` (a drill's failed assertions) are added to the row only when given. A row that did not pass and names no `evidence` takes `remote_evidence(res)`, the stderr tail and the envelope's errors: the evidence is clipped to its first EVIDENCE_MAX bytes, and the head of stdout plus stderr was the CLI's startup lines, which dropped the cause (vm:check run vmc-11100841-450cef, K2.6)."""
        verdict_text = "skip" if ok is None else ("ok" if ok else "FAIL")
        row = {
            "id": step_id,
            "desc": desc,
            "rc": res.rc if res is not None else 0,
            "verdict": verdict_text,
            "ms": res.ms if res is not None else 0,
            "evidence": self._clean(
                evidence or (remote_evidence(res) if res is not None and not ok else "")
            ),
        }
        if log_path:
            row["log"] = log_path
        if failed:
            row["failedAssertions"] = [self.scrub(f) for f in failed]
        self.steps.append(row)
        if assertion and ok is not None:
            self.assertions += 1
            if not ok:
                self.failures.append("%s: %s (%s)" % (step_id, desc, row["evidence"]))
        self.say("  %-5s %-5s %s" % (step_id, verdict_text, desc))
        return bool(ok)

    def check(
        self,
        step_id: str,
        desc: str,
        ok: bool,
        res: Result | None = None,
        evidence: str = "",
        *,
        log_path: str = "",
        failed: Sequence[str] = (),
    ) -> bool:
        return self.record(
            step_id, desc, ok, res, evidence, assertion=True, log_path=log_path, failed=failed
        )

    # ------------------------------------------------------------------ evidence

    def run_dir(self) -> pathlib.Path:
        return receipt_mod.receipt_dir(self.root) / RUNS_DIR / self.run_id

    def keep_log(self, step_id: str, name: str, argv: Sequence[str], res: Result) -> str:
        """Write `res`'s full stdout and stderr (scrubbed) to the run directory and return its path relative to the repo root; empty when it cannot be written, which is said."""
        folder = self.run_dir()
        path = folder / ("%s-%s.log" % (step_id, re.sub(r"[^A-Za-z0-9_.-]+", "-", name)))
        body = "$ %s\nrc=%d ms=%d\n--- stdout\n%s\n--- stderr\n%s\n" % (
            " ".join(argv),
            res.rc,
            res.ms,
            res.out,
            res.err,
        )
        try:
            fresh = not folder.is_dir()
            folder.mkdir(parents=True, exist_ok=True)
            path.write_text(self.scrub(body), encoding="utf-8")
            if fresh:
                self._prune_runs()
        except OSError as exc:
            self.say("        could not keep the output of %s: %s" % (step_id, exc))
            return ""
        return str(path.relative_to(self.root)) if path.is_relative_to(self.root) else str(path)

    def _prune_runs(self) -> None:
        """Keep the newest RUNS_KEEP run directories."""
        runs = self.run_dir().parent
        dirs = sorted(
            (d for d in runs.iterdir() if d.is_dir()), key=lambda d: d.stat().st_mtime, reverse=True
        )
        for old in dirs[RUNS_KEEP:]:
            shutil.rmtree(old, ignore_errors=True)

    # ------------------------------------------------------------------ commands

    def child_env(self) -> dict[str, str]:
        env = dict(self.environ)
        if self.token:
            env["REDIACC_TOKEN"] = self.token
            env["REDIACC_ACCOUNT_SERVER"] = self.account_server
        if self.dev_config:
            env["RDC_DEV"] = "1"
        # A development CLI holds the machine's renet by default (renetHold 'dev', since 2026-11-05), so `repo fork --up` no longer uploads the branch build and V1.1 found the worker on an older renet (2026-11-11). The worker is a development-only ops VM, so the run lifts the hold for its own calls; an explicit REDIACC_NO_PROVISION from the caller is kept.
        env.setdefault("REDIACC_NO_PROVISION", "0")
        return env

    def cli_config_name(self) -> str:
        """The config `child_env()` makes every `./rdc.sh` call read: the dev config once P4 minted, else the one P4 kept for its valid stored token. U1, U2 and K1 seed their throwaway configs from it (`upgrade_converge.seed_throwaway_config`)."""
        return upgrade_converge.run_config_name(self.environ, self.dev_config)

    def drill_env(self) -> dict[str, str]:
        """The environment of an A1 suite or an A2 drill: this process's, never `child_env()`, with DRILL_ENV_SCRUB removed and `.ci` on PYTHONPATH by absolute path."""
        env = {k: v for k, v in self.environ.items() if k not in DRILL_ENV_SCRUB}
        ci = str(self.root / ".ci")
        rest = [p for p in (env.get("PYTHONPATH") or "").split(os.pathsep) if p and p != ci]
        env["PYTHONPATH"] = os.pathsep.join([ci, *rest])
        return env

    def git(self, *args: str, cwd: pathlib.Path | None = None) -> str:
        res = self.host.run(["git", "-C", str(cwd or self.root), *args], env=self.environ)
        return res.out.strip() if res.rc == 0 else ""

    def rdc(
        self,
        *args: str,
        timeout: float | None = None,
        refuse: bool = True,
        extra_env: Mapping[str, str] | None = None,
    ) -> Result:
        """`./rdc.sh <args>` with the child environment, plus `extra_env` for this one call. A refusal by the agent guard raises NotVerifiedError (unless `refuse` is False, as in teardown): it ends the run in P0-P4 and A0, and inside a phase step `_guarded` records it and the run goes on."""
        env = self.child_env()
        env.update(extra_env or {})
        res = self.host.run([self.rdc_sh, *args], env=env, timeout=timeout)
        # In an agent session the CLI writes its error as JSON on stdout, so a refusal is looked for on both streams (vmc-12071538-d68932 read a stdout refusal as a plain step failure).
        refused = refusal_line(res.err) or refusal_line(res.out)
        if refuse and res.rc != 0 and refused:
            raise NotVerifiedError(
                "agent-policy-refused",
                "rdc %s: %s" % (" ".join(args[:3]), refused),
            )
        return res

    def shell(self, fork: str, command: str, extra_env: Mapping[str, str] | None = None) -> Result:
        return self.rdc("term", "connect", fork, "-c", command, extra_env=extra_env)

    def remote_evidence(self, res: Result) -> str:
        return remote_evidence(res)

    def probe(self, command: str) -> Result:
        return self.host.run(
            vm_ssh.ssh_argv(self.ssh_user, self.ssh_key, self.worker_ip, command),
            env=self.environ,
            timeout=60,
        )

    def host_run(
        self,
        argv: Sequence[str],
        env: Mapping[str, str] | None = None,
        timeout: float | None = None,
    ) -> Result:
        """A raw host command for the U1 step (`git archive`, `go build`, an ssh probe), through the same `Host` the tests replace."""
        return self.host.run(argv, env=env if env is not None else self.environ, timeout=timeout)

    def ref(self, tag: str) -> str:
        return "%s:%s" % (self.opts.parent, tag)

    def mount(self, tag: str) -> str:
        return "%s/%s" % (MOUNTS, self.guids.get(tag, "<unknown>"))

    def repo_list(self) -> tuple[Result, list[dict[str, Any]]]:
        """`repo list -m <machine> -o json` and its entries. A list that failed comes back with its rc and no entries; one that exited 0 without a list on stdout (`list_problem`) comes back as LIST_UNREADABLE_RC with the reason as the last stderr line, which `rdc_failure` and `remote_evidence` both read."""
        res = self.rdc("repo", "list", "-m", self.machine, "-o", "json", refuse=False)
        if res.rc != 0 and _renet_binary_missing(rdc_failure(res)):
            # A freshly recreated ops VM has no renet yet, and `repo list` runs through renet, so the first list (P3's leftover check or P5) fails before any step installs one; `machine setup` installs the branch renet, then the list is read again.
            self.say(
                "        %s has no renet binary yet; installing it with ./rdc.sh machine setup %s"
                % (self.machine, self.machine)
            )
            setup = self.rdc("machine", "setup", self.machine, "--yes", timeout=1800)
            if setup.rc != 0:
                raise NotVerifiedError(
                    "fleet-unavailable",
                    "repo list -m %s found no renet binary, and ./rdc.sh machine setup %s failed rc=%d: %s"
                    % (self.machine, self.machine, setup.rc, rdc_failure(setup)),
                )
            res = self.rdc("repo", "list", "-m", self.machine, "-o", "json", refuse=False)
        if res.rc != 0:
            return res, []
        problem = list_problem(res.out)
        if problem:
            unread = "repo list exited 0 but its %s" % problem
            return dataclasses.replace(
                res, rc=LIST_UNREADABLE_RC, err=(res.err + "\n" + unread).strip()
            ), []
        return res, _data_list(res.out)

    # ------------------------------------------------------------------ the run

    def run(self) -> int:
        self.started_at = self.host.now()
        self.started_mono = self.host.monotonic()
        stamp = datetime.datetime.fromtimestamp(self.started_at, datetime.UTC).strftime("%m%d%H%M")
        nonce = secrets.token_hex(3)
        self.tags = fork_tags(stamp, nonce)
        self.run_id = "vmc-%s-%s" % (stamp, nonce)
        self.say("\n=== %s %s ===" % (NAME, self.run_id))
        self.tree = self.git("rev-parse", "HEAD^{tree}")
        self.head = self.git("rev-parse", "HEAD")
        if self.opts.failed:
            current = receipt_mod.read_latest(self.root)
            ids, why = failed_rerun_ids(current, self.tree)
            if why:
                self.say("vm:check: --failed refused before touching any fleet: %s" % why)
                return EXIT_NOT_VERIFIED
            self.opts = dataclasses.replace(self.opts, only=ids)
            self.say(
                "vm:check: --failed reruns %s from receipt %s of tree %s"
                % (", ".join(sorted(ids)), (current or {}).get("runId"), self.tree[:12])
            )
        if self.opts.changed and not self._evaluate_trigger():
            return EXIT_VERIFIED
        if not self.opts.changed and not self.opts.only:
            self._evaluate_areas()
        if self.opts.sides and not self._narrow_sides():
            return EXIT_VERIFIED
        if self.opts.only:
            reason = self._only_refusal()
            if reason:
                self.say("vm:check: --only refused before touching any fleet: %s" % reason)
                return EXIT_NOT_VERIFIED
        reason = self._disk_refusal()
        if reason:
            self.say("vm:check: %s" % reason)
            return EXIT_NOT_VERIFIED
        self.inputs = self.inputs_fn(self.root)
        inputs_by = getattr(trigger, "inputs_by", None)
        self.inputs_by = inputs_by(self.root) if inputs_by is not None else None
        product_by = getattr(trigger, "product_by", None)
        self.product_by = product_by(self.root) if product_by is not None else None
        self._read_account()
        self._note_old_receipts()
        previous = self._install_signals()
        try:
            self._steps()
        except NotVerifiedError as exc:
            self._note_reason(exc.cls, exc.detail)
            self.record("--", "stopped: %s" % exc.cls, False, evidence=exc.detail)
        except RunInterruptedError as exc:
            self._note_reason("interrupted", str(exc), outranks=True)
            self.record("--", "stopped: interrupted", False, evidence=str(exc))
        except CRASHES as exc:
            self._note_reason("crashed", "%s: %s" % (type(exc).__name__, exc), outranks=True)
            log.error("vm:check crashed:\n%s" % self.scrub(traceback.format_exc().rstrip()))
            self.record("--", "stopped: crashed", False, evidence=(self.reason or ("", ""))[1])
        finally:
            self._quiet_signals()
            self._teardown()
            self._restore_signals(previous)
        return self._finish()

    def _note_reason(self, cls: str, detail: str, *, outranks: bool = False) -> None:
        """Record a could-not-judge class. A run that keeps going past one may meet another: the first class stays the run's (unless `outranks`, an interrupt or a crash, which is why the run is incomplete) and every later one is appended to the detail, so no class is lost."""
        detail = self.scrub(detail)
        if self.reason is None:
            self.reason = (cls, detail)
        elif outranks:
            self.reason = (cls, "%s; earlier %s: %s" % (detail, *self.reason))
        else:
            self.reason = (self.reason[0], "%s; then %s: %s" % (self.reason[1], cls, detail))

    def _blocked_by(self, step_id: str) -> str:
        """The broken prerequisite of `step_id` (its `_ONLY_DEPS`), or "": one that failed or could not judge is named before one that was only skipped, so the skip row names the root cause."""
        broken = [dep for dep in self._ONLY_DEPS.get(step_id, ()) if dep in self.broken]
        roots = [dep for dep in broken if not self.broken[dep].startswith(SKIPPED_BROKEN)]
        return (roots or broken or [""])[0]

    def _guarded(self, step_id: str, fn: Callable[..., Any], *args: Any) -> Any:
        """KEEP GOING: run one phase step so a finding in it ends neither the phase nor the run. A step whose prerequisite is broken is recorded as a skip row naming that prerequisite and why, does not run (None), and is broken in turn, so a chain of prerequisites skips to its end. A step that returns False is broken (`failed`); one that raises NotVerifiedError is broken (`could not judge (<class>: ...)`), its class goes to the run's reason, and the run goes on with the steps that do not need it. A RunInterruptedError or a crash still ends the run."""
        dep = self._blocked_by(step_id)
        if dep:
            self.record(step_id, "skipped: needs %s, which %s" % (dep, self.broken[dep]), None)
            # A skipped step is broken too: a later step that names only it would otherwise run without its inputs.
            self.broken[step_id] = "%s (needs %s)" % (SKIPPED_BROKEN, dep)
            return None
        try:
            result = fn(*args)
        except NotVerifiedError as exc:
            self._note_reason(exc.cls, exc.detail)
            self.broken[step_id] = "could not judge (%s: %s)" % (exc.cls, first_line(exc.detail))
            self.record(
                "--",
                "%s could not judge: %s; the run keeps going with the steps that do not need it"
                % (step_id, exc.cls),
                False,
                evidence=exc.detail,
            )
            return False
        if result is False:
            self.broken[step_id] = "failed"
        return result

    def _only_refusal(self) -> str:
        """Why an `--only` run may not start, or "". An `--only` run writes no receipt.json, and its rows go anywhere only through the merge into the receipt of its tree (`_merge_into_failed`): a FAILED one, or a VERIFIED one that deferred every leg the run names under `vm_legs=github` (the command such a run printed, `vm_tier.only_base_refusal`), or a NOT_VERIFIED one whose only unproven rows are external legs left not-verified (`leg_rerun_refusal`), and then only those legs may be named. With no such receipt it would recreate fleets (a named leg's e2e setup runs `ops up --force`) for a result nothing keeps, and an interrupted one leaves the VMs bare (2026-11-18, run 7). There is no iteration flag: the run must be a whole one first."""
        base = receipt_mod.read_archive(self.root, self.tree)
        if base is None:
            return (
                "no receipt is archived for tree %s, so there is nothing to merge this run into; run the whole check first"
                % self.tree[:12]
            )
        named = [EXTERNAL_ROW + s if s in only_leg_ids() else s for s in self.opts.only]
        if (
            base.get("status") == receipt_mod.VERIFIED
            and named
            and set(named) <= set(receipt_mod.deferred_rows(base))
        ):
            # The merge's own admission rule, asked before the fleet (review 355cb905.1): a VERIFIED receipt whose teardown left resources takes no merge.
            return receipt_mod.only_base_refusal(base, named) or ""
        if base.get("status") == receipt_mod.NOT_VERIFIED:
            refused = leg_rerun_refusal(base)
            if refused is not None:
                return refused
            legs = unproven_leg_ids(base)
            extra = sorted(s for s in self.opts.only if s not in legs)
            if extra:
                return (
                    "the NOT_VERIFIED receipt of tree %s takes only a rerun of the external legs it left not-verified (%s), not %s"
                    % (self.tree[:12], ", ".join(legs), ", ".join(extra))
                )
            return ""
        if base.get("status") != receipt_mod.FAILED:
            deferred = receipt_mod.deferred_leg_ids(base)
            return (
                "the receipt of tree %s is %s, and only a FAILED receipt, or a NOT_VERIFIED one whose only unproven rows are external legs left not-verified%s, takes an --only run; run the whole check"
                % (
                    self.tree[:12],
                    base.get("status"),
                    (
                        ", or a VERIFIED one for the legs it deferred under vm_legs (%s)"
                        % ", ".join(sorted(deferred))
                        if deferred
                        else ""
                    ),
                )
            )
        return ""

    def _disk_refusal(self) -> str:
        """Why the external legs this run will reach cannot get their VM disks, or "": renet's `PreflightDiskSpace` made at the start, so a run does not spend its phases before a leg's `ops up` refuses in 0 s (run 6, 2026-11-18)."""
        if self.opts.only:
            named = self.opts.only & only_leg_ids()
            legs = [(a, leg) for a, leg in external_legs(trigger.AREAS) if leg.id in named]
        else:
            legs = self._local_legs()
        if not legs:
            return ""
        disk_dir = self.environ.get("REDIACC_VM_DISK_DIR") or DEFAULT_VM_DISK_DIR
        free, reclaim = self.host.disk_space(disk_dir)
        return disk_preflight(legs, disk_dir, free, reclaim)

    def _evaluate_trigger(self) -> bool:
        """True when the trigger fires (or cannot be evaluated); False after printing the no-op line.

        A pinned run (`--commit <sha> --changed`, agent/plans/PLAN-proof-tree.md D4) resolves its base in the main checkout, whose branch and remote refs the kept clone does not carry, and diffs the PINNED commit: the merge base is that of the pinned commit and the push base, the VERIFIED chain is read below the pinned commit from the main checkout's receipts, and the changed paths are the clone's tree (the pinned commit) against that base. Commits the main checkout landed after the pinned one select nothing here."""
        pinned = self.publish_root is not None
        base_root = self.publish_root if self.publish_root is not None else self.root
        git = trigger.make_git(base_root)
        branch = git(["rev-parse", "--abbrev-ref", "HEAD"])
        if self.opts.base:
            commit = git(["rev-parse", "--verify", "--quiet", f"{self.opts.base}^{{commit}}"])
            if not commit:
                raise SystemExit(
                    "vm:check: --base %s names no commit in this repository" % self.opts.base
                )
            base = trigger.BaseResolution(self.opts.base, "--base", commit, (self.opts.base,), ())
        else:
            base = trigger.push_base(git, branch if branch and branch != "HEAD" else None)
        if pinned and base.merge_base is not None and base.ref:
            # push_base answers the merge base of the main checkout's HEAD; a pinned run needs the pinned commit's.
            base = trigger.BaseResolution(
                base.ref,
                base.via,
                git(["merge-base", self.head, base.ref]),
                base.tried,
                base.warnings,
            )
        for warning in base.warnings:
            self.say("vm:check: %s" % warning)
        if base.merge_base is None:
            self.say(
                "vm:check: no push base resolved (tried %s); running the full check, both phases and every area"
                % ", ".join(base.tried)
            )
            self.areas = frozenset(trigger.AREAS)
            self.trigger_info = {
                "base": None,
                "via": "unresolved",
                "hits": [],
                "sides": sorted(trigger.SIDES),
                "areas": list(trigger.AREAS),
            }
            return True
        verified = None
        if not self.opts.base:
            base, verified = with_verified_base(
                base_root, git, base, tip=self.head if pinned else "HEAD"
            )
        merge_base = base.merge_base
        if merge_base is None:
            raise RuntimeError("a verified base keeps the merge base it was built on")
        changed = trigger.changed_paths(self.root, merge_base, "worktree")
        # A touched change always names a side (a hit carries its side, an unknown range its submodule's); none at all would be a trigger defect, so it costs both phases rather than none.
        sides = set(changed.sides) or set(trigger.SIDES)
        self.areas = changed.areas
        self.trigger_info = {
            "base": base.ref,
            "via": base.via,
            "hits": [*changed.hits, *("unknown " + u for u in changed.unknown)],
            "sides": sorted(sides),
            "areas": [a for a in trigger.AREAS if a in changed.areas],
        }
        if verified is not None:
            self.trigger_info["verifiedBase"] = {"head": verified[0], "tree": verified[1]}
        if not changed.touched:
            self.say(
                "vm:check: no trigger path changed since %s (via %s); nothing to verify"
                % (base.ref, base.via)
            )
            return False
        for side in trigger.SIDES:
            self.phases[side]["required"] = side in sides
        self.say(
            "vm:check: %d trigger path(s) changed since %s (via %s), sides %s:"
            % (len(self.trigger_info["hits"]), base.ref, base.via, ", ".join(sorted(sides)))
        )
        for hit in self.trigger_info["hits"][:10]:
            self.say("  %s" % hit)
        self._say_areas(changed.unmapped)
        return True

    def _narrow_sides(self) -> bool:
        """`--sides`: keep required only the sides the trigger chose AND `--sides` names, and when renet is not named drop the touched areas, so no external leg, disk preflight, receipt leg or area step runs. Records `trigger.narrowed` (`vm_tier`, A NARROWED RECEIPT). False, after saying so, when no required side is left: the run then verifies nothing, as the no-op line does."""
        required = [side for side in trigger.SIDES if self.phases[side]["required"]]
        kept = [side for side in required if side in self.opts.sides]
        if not kept:
            self.say(
                "vm:check: --sides %s names no side this change requires (%s); nothing to verify"
                % (",".join(sorted(self.opts.sides)), ", ".join(required) or "none")
            )
            return False
        for side in trigger.SIDES:
            self.phases[side]["required"] = side in kept
        dropped_areas = (
            [a for a in trigger.AREAS if a in self.areas] if SIDE_RENET not in kept else []
        )
        if dropped_areas:
            self.areas = frozenset()
            self.trigger_info["areas"] = []
        self.trigger_info[receipt_mod.NARROWED] = {
            "sides": sorted(self.opts.sides),
            "dropped": [side for side in required if side not in kept],
            "areas": dropped_areas,
        }
        self.say(
            "vm:check: --sides narrowed to %s; dropped %s%s"
            % (
                ", ".join(kept),
                ", ".join(side for side in required if side not in kept) or "no side",
                "; areas left unjudged: %s" % ", ".join(dropped_areas) if dropped_areas else "",
            )
        )
        return True

    def _say_areas(self, unmapped: Sequence[str]) -> None:
        self.say(
            "vm:check: areas %s%s"
            % (
                ", ".join(a for a in trigger.AREAS if a in self.areas) or "none",
                "; %d renet path(s) in no area get the base battery alone" % len(unmapped)
                if unmapped
                else "",
            )
        )

    def _evaluate_areas(self) -> None:
        """A full run (no `--changed`) still owes the legs of every area the change touches, or a full run would be the way past an area's NOT_VERIFIED. The areas come from the same diff `--changed` reads; an unresolved base in a repository selects every area. A root that is no git repository has no tree to push, and `HEAD^{tree}` keeps such a run from writing a receipt, so its areas are not read."""
        git = trigger.make_git(self.root)
        if not is_repo_root(self.root):
            self.say("vm:check: %s is not a git repository root, so no area is read" % self.root)
            return
        branch = git(["rev-parse", "--abbrev-ref", "HEAD"])
        base = trigger.push_base(git, branch if branch and branch != "HEAD" else None)
        if base.merge_base is None:
            self.areas = frozenset(trigger.AREAS)
            self.say("vm:check: no push base resolved, so every area's legs are owed")
        else:
            changed = trigger.changed_paths(self.root, base.merge_base, "worktree")
            self.areas = changed.areas
            self.say("vm:check: full run; areas read against %s (via %s)" % (base.ref, base.via))
            self._say_areas(changed.unmapped)
        self.trigger_info["areas"] = [a for a in trigger.AREAS if a in self.areas]

    def _read_account(self) -> None:
        """The account pointer, checkout and worktree state the receipt records; an account phase on a checkout that is not the pointer, or modified, is said up front, since its receipt cannot admit a push."""
        info = self.account_info
        info["pointer"] = self.git("rev-parse", "HEAD:%s" % trigger.ACCOUNT_SUBMODULE)
        sub = self.root / trigger.ACCOUNT_SUBMODULE
        # An uninitialized submodule is an empty directory, and git would walk up and answer the console's HEAD.
        info["checkout"] = (
            self.git("rev-parse", "HEAD", cwd=sub) if self.host.exists(str(sub / ".git")) else ""
        )
        info["modified"] = self.account_modified_fn(self.root)
        if not self.phases[SIDE_ACCOUNT]["required"]:
            return
        if not info["checkout"] or info["checkout"] != info["pointer"]:
            self.say(
                "vm:check: the %s checkout %s is not the pointer %s, so this receipt cannot admit a push of the account side (checkout-mismatch)"
                % (
                    trigger.ACCOUNT_SUBMODULE,
                    info["checkout"][:12] or "<none>",
                    info["pointer"][:12] or "<none>",
                )
            )
        if info["modified"] is not False:
            self.say(
                "vm:check: the %s worktree is %s, so this receipt cannot admit a push of the account side (modified-checkout)"
                % (
                    trigger.ACCOUNT_SUBMODULE,
                    "unreadable" if info["modified"] is None else "modified",
                )
            )

    def _note_old_receipts(self) -> None:
        """One line when the receipt folder holds receipts of an earlier schema, which no longer count."""
        old = 0
        for path in receipt_mod.receipt_files(self.root):
            with contextlib.suppress(OSError, ValueError):
                doc = json.loads(path.read_text(encoding="utf-8"))
                if isinstance(doc, dict) and doc.get("schema") != receipt_mod.SCHEMA:
                    old += 1
        if old:
            self.say(
                "vm:check: %d receipt(s) of an earlier schema in %s no longer count; this run writes schema %d"
                % (old, receipt_mod.CACHE_DIR, receipt_mod.SCHEMA)
            )

    # Every terminal (non-infra) step a `--only` run may name, with the extra steps it drags in. The infra chain (P0-P4) always runs under `--only`, since nothing reaches the worker without it.
    _V_WITH_FORKS: ClassVar[tuple[str, ...]] = ("V1.2", "V1.3", "V1.4", "V1.5", "V1.6", "V1.7")
    _ONLY_DEPS: ClassVar[dict[str, tuple[str, ...]]] = only_deps(
        {
            "V1.1": ("P5",),
            "U1": (),
            "A1.1": (),
            "A1.2": (),
            "A1.3": (),
            "A1.4": (),
            "A0": (),
            "A2.1": ("A0",),
            "A2.2": ("A0",),
            "A2.3": ("A0",),
            **dict.fromkeys(_V_WITH_FORKS, ("P5", "V1.1")),
        },
        EXTRA_RENET_STEPS,
    )

    def _only_wants(self, step: str) -> bool:
        """Under `--only`, whether `step` runs: it was named, or a named step drags it in."""
        if step in self.opts.only:
            return True
        return any(step in self._ONLY_DEPS.get(named, ()) for named in self.opts.only)

    def _steps(self) -> None:
        if self.opts.only:
            self._steps_only()
            return
        self._require_receipts()
        self._battery()
        self._external_legs()

    def _require_receipts(self) -> None:
        """Stop before any VM work when a touched area's `receipt` leg cannot pass: the leg is judged last and no step here can produce it, so the run could only end NOT_VERIFIED after all its VM work."""
        for name in trigger.AREAS:
            if name not in self.areas:
                continue
            legs = [leg for leg in trigger.MAP.areas[name].legs if leg.kind == trigger.LEG_RECEIPT]
            if not legs:
                continue
            # The receipt check reads the root and the tree, not the leg, so it runs once per area.
            ok, message = self.receipt_fn(self.root, self.tree)
            if not ok:
                raise NotVerifiedError(
                    "receipt-first",
                    "%s/%s: %s; produce it first with: %s"
                    % (name, legs[0].id, message, " && ".join(legs[0].cmd)),
                )

    def _battery(self) -> None:
        """The base battery: A1, the infra chain, A0, A2 and the renet phase, as the required sides and the touched areas' `vmcheck` legs ask."""
        if self.winclient:
            # Tier B rides fork A of the renet battery, so a run that asks for it proves that phase too; the client must answer before any fleet work.
            self.phases[SIDE_RENET]["required"] = True
            self.winclient.preflight()
        renet = self.phases[SIDE_RENET]["required"]
        account = self.phases[SIDE_ACCOUNT]["required"]
        self.say(
            "vm:check: phases %s"
            % ", ".join(
                "%s %s" % (side, "required" if self.phases[side]["required"] else "not required")
                for side in trigger.SIDES
            )
        )
        # The steps the touched areas' `vmcheck` legs name (the license area names A0 and A2.3): run even when the account side is not required, since the area needs them.
        wanted = area_steps(self.areas)
        area_a2 = frozenset(wanted & set(A2_STEPS))
        if self.areas:
            self.say(
                "vm:check: area legs run here: %s"
                % (", ".join(sorted(wanted)) if wanted else "none beyond the phases")
            )
        # A1 starts before P0 on a worker thread and runs beside the whole battery: the suites need no fleet, so their time hides behind fleet setup, A2 and the renet phase. A red suite never stops the run: its rows are recorded at `a1_join`, the battery's last step, and it makes the run FAILED while the external legs still run (KEEP GOING).
        if account:
            self.a1_start()
        self.p0_lock()
        self.p1_renet()
        # An external leg's e2e global setup licenses its repositories on the local dev gateway (packages/e2e-tests/src/utils/licence.ts ensureAccountToken reads .account-state), so A0 runs for it too, and before P4: a restart rotates the dev passwords the minted token depends on.
        if account or "A0" in wanted or self._local_legs():
            self.a0_gateway()
        # P4 before P2: the account decides which config the fleet, machine and key steps read and write.
        self.p4_account()
        self.p2_fleet()
        self.p4_rebind()
        self.p3_keys()
        if self.winclient:
            self.winclient.p3()
        self.p3_leftovers()
        # A2 and the renet phase run BEFORE the join, beside the A1 worker: neither needs the suites' results, so the fleet never idles while the sequential suites finish (780-1,340 s per full run before the join moved last). The suites are in-memory vitest and `tsc --noEmit` (no port, no database file, no write to the worker), and the preparation lock orders any rebuild a step's `./rdc.sh` needs behind them. A red A1 makes the run FAILED without ending it; its rows are recorded at the join, so they follow the renet phase's.
        # A2 before P5: the license drill deploys bin/renet and P5 re-uploads the same binary; neither rebuilds it.
        # KEEP GOING: a red or unjudged account step no longer ends the run. The A1 thread is always joined (its rows recorded) and the renet phase and the external legs still run, since none of them depends on an account step; the verdict stays FAILED or NOT_VERIFIED on the account finding.
        account_ok = True
        if account:
            account_ok = self._guarded("A2", self.a2_drills) is not False
        if not account and area_a2:
            account_ok = self._guarded("A2", self.a2_drills, area_a2) is not False
        reused = bool(renet) and self.renet_reuse()
        if not account_ok:
            # A2's finding, said before the renet phase: the notice names the renet phase when it runs here (not on an account-only run, not under renet reuse) and the external legs when the touched areas have any.
            self._say_account_finding(
                [
                    *(["the renet phase"] if renet and not reused else []),
                    *(["the external legs"] if self._local_legs() else []),
                ]
            )
        if renet and not reused:
            self._renet_phase()
        # Last, so the suites overlapped everything above. A red suite is said here, naming only the external legs still to run (the renet phase has run); an A2 finding already said it.
        if account and not self.a1_join() and account_ok:
            self._say_account_finding(["the external legs"] if self._local_legs() else [])

    def _say_account_finding(self, still: Sequence[str]) -> None:
        """The KEEP GOING notice: the account phase has a finding, and `still` is what this run will still do."""
        self.say(
            "vm:check: the account phase has a finding; %s"
            % (
                "%s still run%s, since none depends on it"
                % (" and ".join(still), "s" if len(still) == 1 else "")
                if still
                else "nothing else is planned on this run"
            )
        )

    def _renet_phase(self, wants: Callable[[str], bool] | None = None) -> None:
        """P5, the V-steps, U1 and the extra drills, each through `_guarded`: a step whose prerequisite failed is a skip row, every other step runs. `wants` (the `--only` filter) leaves out a step it refuses."""

        def want(step_id: str) -> bool:
            return wants is None or wants(step_id)

        if want("P5"):
            self._guarded("P5", self.p5_parent)
        if want("V1.1"):
            self._guarded("V1.1", self.v1_1_forks)
        for step_id, fn in (
            ("V1.2", self.v1_2_cross_repo),
            ("V1.3", self.v1_3_positive),
            ("V1.4", self.v1_4_isolation),
            ("V1.5", self.v1_5_sync),
            ("V1.6", self.v1_6_vscode),
            ("V1.7", self.v1_7_sftp),
        ):
            if want(step_id):
                self._guarded(step_id, fn)
        # The Windows client's rows ride fork A, so they need V1.1 as V1.2 does.
        client = self.winclient if wants is None else None
        if client and not self._blocked_by("V1.2"):
            client.v_rows()
        if want("U1"):
            self._guarded("U1", self.u1_converge)
        for step_id, _deps, _fn in EXTRA_RENET_STEPS:
            if want(step_id):
                self._guarded(step_id, self.extra_fns[step_id], self)
        if client and not self._blocked_by("V1.2"):
            client.complete()

    def _steps_only(self) -> None:
        """A `--only <ids>` run: the infra chain to reach the worker, then just the named steps (and their declared prerequisites). The verdict path never writes receipt.json for it (`_finish`)."""
        self.say(
            "vm:check: --only %s (iteration run; no receipt.json written)"
            % ", ".join(sorted(self.opts.only))
        )
        account_named = any(s.startswith("A") for s in self.opts.only) or self._only_wants("A0")
        legs_named = self.opts.only & only_leg_ids()
        self.p0_lock()
        self.p1_renet()
        # A leg's e2e global setup licenses its repositories on the local dev gateway, as in `_battery`.
        if account_named or legs_named or self._only_wants("A0"):
            self.a0_gateway()
        self.p4_account()
        self.p2_fleet()
        self.p4_rebind()
        self.p3_keys()
        self.p3_leftovers()
        if account_named:
            self.a1_suites()
            self.a2_drills()
        self._renet_phase(self._only_wants)
        self._external_legs(legs_named)

    # ------------------------------------------------------------------ X: the external legs

    def _local_legs(self) -> list[tuple[str, trigger.Leg]]:
        """The external legs of the touched areas a whole run runs here: all of them, or none under `vm_legs=github`, which leaves them to GitHub (`_external_legs`)."""
        if self.vm_legs == receipt_mod.VM_LEGS_GITHUB:
            return []
        return external_legs(self.areas)

    def _external_legs(self, named: Collection[str] | None = None) -> None:
        """Run every `external` leg of the touched areas (with `named`, the named legs of any area, touched or not: naming a leg is the request to run it), after the base battery and under the same fleet lock: tear this run's forks down first (an e2e global setup may recreate the VMs), bring each leg's fleet up (or reuse it when every ip already runs), run the leg's commands from the console root, record one `X.<leg id>` row, then prove the parent grand is still on the worker and recreate it when it is not. A run whose battery already has a finding still runs them (KEEP GOING): no leg depends on a battery assertion, and one run then names every independent failure instead of one per hour-long run.

        Under `vm_legs=github` a whole run runs none of them: each is recorded as deferred, with the GitHub jobs its area maps to and its local reproduction command, which is printed (module docstring, VM_LEGS). Under `compare` each leg that runs is listed for the ready flip's comparison. A named leg always runs here."""
        if named is None:
            touched = external_legs(self.areas)
            if self.vm_legs == receipt_mod.VM_LEGS_GITHUB:
                self._defer_legs(touched)
                return
            if self.vm_legs == receipt_mod.VM_LEGS_COMPARE:
                self.compared = [
                    {
                        "area": area,
                        "leg": leg.id,
                        "ciJobs": list(trigger.MAP.areas[area].ci_jobs),
                    }
                    for area, leg in touched
                ]
        legs = (
            external_legs(self.areas)
            if named is None
            else [(area, leg) for area, leg in external_legs(trigger.AREAS) if leg.id in named]
        )
        if not legs:
            return
        legs = order_legs(legs)
        if self.failures or self.broken or self.reason is not None:
            # KEEP GOING: a leg needs the fleet P0-P4 brought up (a stop there never reaches here) and its own recipe, never a battery assertion, so it runs; the verdict stays FAILED or NOT_VERIFIED on the battery's finding, and the leg's own row is one more finding or none.
            self.say(
                "vm:check: the base battery has a finding (%s); the external legs still run, since none depends on a battery step"
                % (
                    self.failures[0]
                    if self.failures
                    else "; ".join(sorted(self.broken)) or "a step could not judge"
                )
            )
        self.say(
            "vm:check: external legs run here, after the base battery: %s"
            % ", ".join("%s/%s" % (area, leg.id) for area, leg in legs)
        )
        self.release_leftovers = self._release_forks()
        ran_any = False
        for area, leg in legs:
            ran_any = self._run_external_leg(area, leg) or ran_any
        if ran_any:
            self._restore_parent()

    def _defer_legs(self, legs: Sequence[tuple[str, trigger.Leg]]) -> None:
        """Record `legs` as left to GitHub under `vm_legs=github` and print, for each, the job(s) that stand in for it and the exact local reproduction command."""
        if not legs:
            return
        self.deferred = [
            {
                "area": area,
                "leg": leg.id,
                "ciJobs": list(trigger.MAP.areas[area].ci_jobs),
                "command": receipt_mod.only_command(self.head, leg.id),
            }
            for area, leg in legs
        ]
        self.say(
            "vm:check: vm_legs=github: %d external leg(s) left to GitHub; the ready flip reads their e2e jobs on the PR head"
            % len(self.deferred)
        )
        for entry in self.deferred:
            self.say(
                "  skipped %s/%s (GitHub job(s) %s); run it here with: %s"
                % (entry["area"], entry["leg"], ", ".join(entry["ciJobs"]), entry["command"])
            )

    def _ensure_fleet(self, fleet: trigger.Fleet) -> tuple[str, str]:
        """("", how) when every ip of `fleet` runs, reusing it or bringing it up with its `up` recipe; (why, "") when it cannot be had. Ops VMs are development-only, so bringing a fleet up is never an operator's step; `ops up` without `--force` leaves a running VM alone (renet skipRunningVM), so a superset topology only adds VMs, and a running worker with a disk below its recipe's VM_DSK is recreated once (`ops down` of its group, then the recipe) and measured again. A fleet this check brings up is left up for the next run, unless the base fleet was cold, whose `ops down` in T takes everything down."""
        plans = fleet_up_plans(fleet)
        why, running = self._fleet_running(plans)
        if why:
            return why, ""
        probes = self._probe_disks(fleet, plans, running)
        short = [p for p in probes if p[3] is not None and p[3] < p[1] * GIB]
        recreated = ""
        if short and plans is not None:
            recreated, why = self._recreate(fleet, plans, sorted({p[2] for p in short}))
            if why:
                return why, ""
            why, running = self._fleet_running(plans)
            if why:
                return why, ""
        elif short or any(p[3] is None for p in probes):
            return self._fleet_disk_refusal(fleet, probes, ""), ""
        if set(fleet.ips) <= set(running):
            if recreated:
                # Every recreate path measures again: an `ops down` that exited 0 but left the short VM running reads as a running fleet here, and its disk is still the old one. A recreate only ever runs with a machine-runnable recipe (`short and plans is not None` above), so `recreated` implies `plans`.
                again = self._probe_disks(fleet, plans, running)
                if any(p[3] is None or p[3] < p[1] * GIB for p in again):
                    return self._fleet_disk_refusal(fleet, again, recreated), ""
            self.ips = list(running) if plans is None else self._own_group(plans, running)
            return "", "fleet %s %sreused (%s running)" % (
                fleet.name,
                "recreated for its disks, measured again and " if recreated else "",
                " ".join(fleet.ips),
            )
        missing = [ip for ip in fleet.ips if ip not in running]
        if plans is None:
            return (
                "fleet %s needs %s, which do not run, and its up recipe is not the machine-runnable"
                " shape `[VAR=value ...] ./rdc.sh --config <name> ops up [flags]`, so vm:check cannot bring it up: %s"
                % (fleet.name, " ".join(missing), fleet.up),
                "",
            )
        image = self.opts.os_image or self.environ.get("VM_IMAGE") or ""
        spelled_all: list[str] = []
        total_ms = 0
        for index, (env, plan_args) in enumerate(plans):
            if not [ip for ip in plan_ips(fleet, plans, index) if ip in missing]:
                continue
            args = list(plan_args)
            if image and "--os" not in args:
                args += ["--os", image]
            spelled = spell_recipe(env, args)
            spelled_all.append(spelled)
            self.say(
                "        fleet %s: %s not running; %s" % (fleet.name, " ".join(missing), spelled)
            )
            res = self.rdc(*args, timeout=FLEET_UP_TIMEOUT_S, extra_env=env)
            total_ms += res.ms
            if res.rc != 0:
                return "%s rc=%d after %d s: %s" % (
                    spelled,
                    res.rc,
                    res.ms // 1000,
                    rdc_failure(res),
                ), ""
        spelled = " && ".join(spelled_all)
        running = []
        for env, _args in plans:
            running += lib.running_ips(self.rdc("ops", "status", "-o", "json", extra_env=env).out)
        still = [ip for ip in fleet.ips if ip not in running]
        if still:
            return "%s exited 0 but %s still do not run" % (spelled, " ".join(still)), ""
        if recreated:
            # The recreated fleet is measured once more: a recipe whose VM_DSK does not reach the disk is refused, never looped on.
            again = self._probe_disks(fleet, plans, running)
            if any(p[3] is None or p[3] < p[1] * GIB for p in again):
                return self._fleet_disk_refusal(fleet, again, recreated), ""
        self.ips = self._own_group(plans, running)
        return "", "fleet %s %sbrought up with %s in %d s" % (
            fleet.name,
            "recreated for its disks and " if recreated else "",
            spelled,
            total_ms // 1000,
        )

    def _fleet_running(
        self, plans: Sequence[tuple[dict[str, str], list[str]]] | None
    ) -> tuple[str, list[str]]:
        """(why, []) when an `ops status` fails, else ("", every running ip of every group the recipe names)."""
        running: list[str] = []
        for env in [p[0] for p in plans] if plans is not None else [{}]:
            status = self.rdc("ops", "status", "-o", "json", extra_env=env)
            if status.rc != 0:
                return "ops status rc=%d: %s" % (status.rc, rdc_failure(status)), []
            running += lib.running_ips(status.out)
        return "", running

    def _recreate(
        self,
        fleet: trigger.Fleet,
        plans: Sequence[tuple[dict[str, str], list[str]]],
        groups: Sequence[int],
    ) -> tuple[str, str]:
        """(commands, "") after `ops down` of each recipe group in `groups` (the bring-up that follows is `ops up` with the recipe's own VM_DSK); ("", why) when a down fails. Ops VMs are development-only, so recreating one for its disk is never an operator's step; it happens once per fleet bring-up and the disk is measured again after."""
        spelled: list[str] = []
        for index in groups:
            env, args = plans[index]
            down = [*args[: args.index("ops")], "ops", "down"]
            self.say(
                "        fleet %s: a running disk is below its recipe's VM_DSK; recreating it (%s, then the recipe's ops up)"
                % (fleet.name, spell_recipe(env, down))
            )
            res = self.rdc(*down, timeout=FLEET_UP_TIMEOUT_S, extra_env=env)
            if res.rc != 0:
                return "", "%s rc=%d after %d s: %s" % (
                    spell_recipe(env, down),
                    res.rc,
                    res.ms // 1000,
                    rdc_failure(res),
                )
            spelled.append(spell_recipe(env, down))
        return " && ".join(spelled), ""

    def _probe_disks(
        self,
        fleet: trigger.Fleet,
        plans: Sequence[tuple[dict[str, str], list[str]]] | None,
        running: Sequence[str],
    ) -> list[tuple[str, int, int, int | None, str]]:
        """(ip, VM_DSK GiB, plan index, measured bytes or None, why unmeasured) for each running worker whose plan sets VM_DSK=<N> (one ssh per VM). With no runnable recipe (`plans` is None) the smallest VM_DSK from `loose_disk_floors` is the floor."""
        floors = loose_disk_floors(fleet) if plans is None else disk_floors(fleet, plans)
        probes: list[tuple[str, int, int, int | None, str]] = []
        for ip, gib, index in floors:
            if ip not in running:
                continue
            res = self.host.run(
                vm_ssh.ssh_argv(self.ssh_user, self.ssh_key, ip, PROBE_ROOT_DISK),
                env=self.environ,
                timeout=60,
            )
            size = disk_bytes(res.out) if res.rc == 0 else None
            if size is not None:
                why = ""
            elif res.rc == 0:
                why = "unparseable size: %s" % (last_lines(res.out or res.err) or "<empty output>")
            else:
                why = "ssh rc=%d: %s" % (res.rc, last_lines(res.err or res.out))
            probes.append((ip, gib, index, size, why))
        return probes

    def _fleet_disk_refusal(
        self,
        fleet: trigger.Fleet,
        probes: Sequence[tuple[str, int, int, int | None, str]],
        recreated: str,
    ) -> str:
        """The NOT_VERIFIED reason of a fleet whose disks are short or unmeasured, naming every probed worker's measured size or `unmeasured: <why>`. `recreated` is the `ops down` already run for it ("" when none could be: an unrunnable recipe, or unmeasured disks with no short one), and the sizes lead, since the row's evidence is clipped."""
        report = "; ".join(
            "%s unmeasured: %s" % (ip, why)
            if size is None
            else "%s has %.1f GiB of VM_DSK=%d" % (ip, size / GIB, gib)
            if size < gib * GIB
            else "%s has %.1f GiB, enough for VM_DSK=%d" % (ip, size / GIB, gib)
            for ip, gib, _index, size, why in probes
        )
        short = [p for p in probes if p[3] is not None and p[3] < p[1] * GIB]
        if not short:
            return "fleet-disk-unreadable: %s (fleet %s)" % (report, fleet.name)
        if recreated:
            self.say(
                "        fleet %s recreated with `%s` and still short" % (fleet.name, recreated)
            )
            return "fleet-disk-too-small: fleet %s was recreated once and is still short: %s" % (
                fleet.name,
                report,
            )
        self.say(
            "        fleet %s is not reused: its recipe is not machine-runnable, so vm:check cannot recreate it"
            % fleet.name
        )
        return "fleet-disk-too-small: %s; recreate fleet %s with `%s`" % (
            report,
            fleet.name,
            " && ".join([rdc_ops("down"), fleet.up]),
        )

    @staticmethod
    def _own_group(
        plans: Sequence[tuple[dict[str, str], list[str]]],
        running: Sequence[str],
    ) -> list[str]:
        """The running VMs of the fleet's primary group: later steps of the run address that group, never a further one."""
        others = [p[0]["VM_NET_BASE"] for p in plans[1:] if p[0].get("VM_NET_BASE")]
        return [ip for ip in running if not any(ip.startswith(o + ".") for o in others)]

    def _run_external_leg(self, area: str, leg: trigger.Leg) -> bool:
        """One external leg: its fleet, then each of its commands in order through `bash -c` from the console root, under the suites' scrubbed environment (no minted token, no RDC_DEV: the e2e setup finds the dev gateway through .account-state itself). Every command before the last must exit 0; the last is the e2e run, judged by `classify_e2e`. Returns True when any command ran (the fleet may since have been reset)."""
        row = external_row(leg)
        fleet = trigger.MAP.fleets[leg.fleet]
        what = "%s/%s on fleet %s" % (area, leg.id, fleet.name)
        why, how = self._ensure_fleet(fleet)
        if why:
            self.record(row, "%s: the fleet could not be brought up" % what, False, evidence=why)
            self.steps[-1]["outcome"] = OUTCOME_NOT_VERIFIED
            return False
        self.say("        %s; running %s" % (how, leg.id))
        env = {**self.drill_env(), **recipe_env(fleet)}
        self._watch_leg_server(env)
        root = shlex.quote(str(self.root))
        total_ms = 0
        res = Result(0)
        for index, line in enumerate(leg.cmd):
            argv = ["bash", "-c", "cd %s && %s" % (root, line)]
            res = self.host.run(argv, env=env, timeout=EXTERNAL_TIMEOUT_S)
            total_ms += res.ms
            kept = self.keep_log(row, "%s-%d" % (leg.id, index + 1), argv, res)
            where = " (full output: %s)" % kept if kept else ""
            if index < len(leg.cmd) - 1:
                if res.rc != 0:
                    self.record(
                        row,
                        "%s: setup command %d of %d failed" % (what, index + 1, len(leg.cmd)),
                        False,
                        res,
                        "%s rc=%d: %s%s" % (line, res.rc, last_lines(res.text()), where),
                        log_path=kept,
                    )
                    self.steps[-1]["outcome"] = OUTCOME_NOT_VERIFIED
                    return True
                continue
            outcome, detail, failed = classify_e2e(res)
            desc = "%s (%d s): %s" % (what, total_ms // 1000, outcome)
            if outcome == E2E_NOT_VERIFIED:
                self.record(row, desc, False, res, detail + where, log_path=kept)
                self.steps[-1]["outcome"] = OUTCOME_NOT_VERIFIED
            else:
                ok = outcome == E2E_OK
                self.check(
                    row,
                    desc,
                    ok,
                    res,
                    detail if ok else detail + where,
                    log_path=kept,
                    failed=failed,
                )
                if not ok:
                    for title in failed:
                        self.say("          FAIL %s" % title)
            if kept and outcome != E2E_OK:
                self.say("          full output: %s" % kept)
        return True

    def _restore_parent(self) -> None:
        """After the external legs: re-pin the worker's host keys (a reset recreates the VM), then prove the parent grand is still listed, recreating it with `_create_grand` when an e2e setup removed it, so the next run finds it. A grand that cannot be had is a T leftover, which keeps the run from VERIFIED."""
        self.rdc("machine", "scan-keys", self.machine, refuse=False)
        res, entries = self.repo_list()
        if res.rc != 0:
            note = "parent grand %s unconfirmed after the external legs (repo list rc=%d: %s)" % (
                self.opts.parent,
                res.rc,
                rdc_failure(res),
            )
            self.record(RESTORE_ROW, note, False, res)
            self.sweep_leftovers.append(note)
            return
        names = [str(e.get("name", "")) for e in entries]
        if self.opts.parent in names:
            self.record(
                RESTORE_ROW,
                "parent grand %s still on %s after the external legs"
                % (self.opts.parent, self.machine),
                True,
            )
            return
        ip = self._machine_ip()
        if not is_ops_vm_ip(ip):
            note = "parent grand %s gone from %s (%s, not an ops VM) after the external legs" % (
                self.opts.parent,
                self.machine,
                ip or "address unknown",
            )
            self.record(RESTORE_ROW, note, False)
            self.sweep_leftovers.append(note)
            return
        self.say(
            "        the external legs left no grand %s on %s; recreating it for the next run"
            % (self.opts.parent, self.machine)
        )
        try:
            self._create_grand(
                ip, sorted(n for n in names if n and ":" not in n), [], "", step_id=RESTORE_ROW
            )
        except NotVerifiedError as exc:
            note = "parent grand %s not recreated after the external legs: %s" % (
                self.opts.parent,
                exc.detail,
            )
            self.record(RESTORE_ROW, note, False)
            self.sweep_leftovers.append(note)

    # ------------------------------------------------------------------ P

    def p0_lock(self) -> None:
        session = (self.environ.get("CLAUDE_CODE_SESSION_ID") or "-")[:8]
        try:
            waited = self.lock.acquire(self.host, self.opts.wait_s, session)
        except NotVerifiedError:
            self.lock_lost = True
            raise
        self.locked = True
        self.record("P0", "lock acquired (waited %d s)" % int(waited), True)

    def _read_build(self) -> tuple[str, bool | None]:
        res = self.host.run(["go", "version", "-m", str(self.renet_bin)], env=self.environ)
        return trigger.go_buildinfo(res.out) if res.rc == 0 else ("", None)

    def p1_renet(self) -> None:
        self.renet["pointer"] = self.git("rev-parse", "HEAD:%s" % trigger.RENET_SUBMODULE)
        checkout = self.git("rev-parse", "HEAD", cwd=self.root / trigger.RENET_SUBMODULE)
        self.renet["checkout"] = checkout
        built, modified = self._read_build()
        rebuilt = False
        if not checkout or built != checkout or modified is not False:
            self.say(
                "        renet build %s (modified=%s) is not the checkout %s; rebuilding through ./rdc.sh --version"
                % (built[:12] or "<none>", modified, checkout[:12] or "<none>")
            )
            self.rdc("--version", timeout=1800)
            built, modified = self._read_build()
            rebuilt = True
        self.renet["built"] = built
        self.renet["modified"] = modified
        if not checkout or built != checkout or modified is not False:
            raise NotVerifiedError(
                "renet-build-mismatch",
                "bin/renet carries vcs.revision=%s vcs.modified=%s, the private/renet checkout is %s"
                % (built[:12] or "<none>", modified, checkout[:12] or "<none>"),
            )
        self.record(
            "P1", "renet %s built clean%s" % (built[:12], " (rebuilt)" if rebuilt else ""), True
        )

    def p2_fleet(self) -> None:
        if not self.host.exists("/dev/kvm") or not self.host.which("virsh"):
            raise NotVerifiedError("no-kvm", "/dev/kvm or virsh is missing on this host")
        status = self.rdc("ops", "status", "-o", "json")
        if status.rc != 0:
            raise NotVerifiedError(
                "fleet-unavailable", "ops status rc=%d: %s" % (status.rc, rdc_failure(status))
            )
        running = lib.running_ips(status.out)
        have = {self.bridge_ip in running, self.worker_ip in running}
        if have == {True}:
            self.fleet_mode = REUSED
        elif have == {False}:
            self.fleet_mode = COLD
            self._cold_start()
            running = lib.running_ips(self.rdc("ops", "status", "-o", "json").out)
            if self.bridge_ip not in running or self.worker_ip not in running:
                raise NotVerifiedError(
                    "fleet-unavailable",
                    "ops up --basic exited 0 but %s and %s are not both running"
                    % (self.bridge_ip, self.worker_ip),
                )
        else:
            raise NotVerifiedError(
                "fleet-unavailable",
                "partial fleet: running %s, need %s and %s"
                % (" ".join(running) or "<none>", self.bridge_ip, self.worker_ip),
            )
        self.ips = running
        if self.dev_config:
            self._ensure_dev_machine()
        elif not self.machine:
            machines = _data_list(self.rdc("machine", "list", "-o", "json").out)
            names = [str(m.get("name")) for m in machines if str(m.get("ip")) == self.worker_ip]
            if not names:
                raise NotVerifiedError(
                    "worker-not-in-config",
                    "no machine in the active config has ip %s; register it once: ./rdc.sh machine add <name> --ip %s --user %s"
                    % (self.worker_ip, self.worker_ip, self.ssh_user),
                )
            self.machine = names[0]
            self.machine_ip = self.worker_ip
        self.record(
            "P2",
            "fleet %s (%s), worker %s" % (self.fleet_mode, " ".join(running), self.machine),
            True,
        )

    def _ensure_dev_machine(self) -> None:
        """Find the worker in the dev config, registering it as OPS_WORKER_NAME when the config does not hold it; the operator's default config is never read or written here."""
        listed = self.rdc("machine", "list", "-o", "json")
        if listed.rc != 0:
            # An unreadable dev config ("Decryption failed" against a gateway whose E2E key it does not carry) is the account side, not a missing registration.
            raise NotVerifiedError(
                "account-unavailable",
                "machine list in the dev config rc=%d: %s" % (listed.rc, rdc_failure(listed)),
            )
        machines = _data_list(listed.out)
        if self.machine:
            ips = [str(m.get("ip", "")) for m in machines if str(m.get("name")) == self.machine]
            if not ips:
                raise NotVerifiedError(
                    "worker-not-in-config",
                    "--machine %s is not in the dev config; register it once: ./rdc.sh --dev machine add %s --ip %s --user %s"
                    % (self.machine, self.machine, self.worker_ip, self.ssh_user),
                )
            self.machine_ip = ips[0]
            return
        names = [str(m.get("name")) for m in machines if str(m.get("ip")) == self.worker_ip]
        if names:
            self.machine = names[0]
            self.machine_ip = self.worker_ip
            return
        args = ("machine", "add", OPS_WORKER_NAME, "--ip", self.worker_ip, "--user", self.ssh_user)
        res = self.rdc(*args)
        if res.rc != 0:
            raise NotVerifiedError(
                "worker-not-in-config",
                "the dev config has no machine at %s, and ./rdc.sh --dev %s failed rc=%d: %s"
                % (self.worker_ip, " ".join(args), res.rc, rdc_failure(res)),
            )
        self.machine = OPS_WORKER_NAME
        self.machine_ip = self.worker_ip
        self.say(
            "        the dev config had no machine at %s; registered it as %s"
            % (self.worker_ip, OPS_WORKER_NAME)
        )

    def _cold_start(self) -> None:
        image = self.opts.os_image or self.environ.get("VM_IMAGE") or ""
        args = ops_argv("up", "--basic", *(["--os", image] if image else []))
        # Set before the call, so an interrupt mid-boot still brings the half-started fleet down; a refusal started nothing.
        self.fleet_started = True
        try:
            res = self.rdc(*args, timeout=1800)
        except NotVerifiedError:
            self.fleet_started = False
            raise
        if res.rc != 0:
            raise NotVerifiedError(
                "fleet-unavailable",
                "./rdc.sh %s rc=%d after %d s: %s"
                % (" ".join(args), res.rc, res.ms // 1000, rdc_failure(res)),
            )
        self.say("        cold start: ./rdc.sh %s took %d s" % (" ".join(args), res.ms // 1000))

    def _ensure_cli_key(self) -> None:
        """Give a config with no SSH key the key the ops VMs authorize (2026-10-15: an empty `credentials` made the CLI offer ~/.ssh/id_ed25519, and `repo list` failed `All configured authentication methods failed`). An unreadable `config ssh show` changes nothing and is said; P5's repo list then judges the key."""
        show = self.rdc("config", "ssh", "show", "-o", "json")
        embedded, shape = key_state(show.out)
        if show.rc != 0 or embedded is None:
            why = shape if show.rc == 0 else "rc=%d: %s" % (show.rc, rdc_failure(show))
            self.say(
                "        config ssh show gave no key state (%s); the config is left as it is" % why
            )
            return
        if embedded != "no":
            return
        res = self.rdc("config", "ssh", "set", "--key", self.ssh_key)
        if res.rc != 0:
            raise NotVerifiedError(
                "worker-ssh-key",
                "config ssh set --key %s rc=%d: %s" % (self.ssh_key, res.rc, rdc_failure(res)),
            )
        self.say(
            "        the config had no SSH key; set %s, the key the ops VMs authorize"
            % self.ssh_key
        )

    def p3_keys(self) -> None:
        res = self.rdc("machine", "scan-keys", self.machine)
        if res.rc != 0:
            raise NotVerifiedError(
                "fleet-unavailable",
                "machine scan-keys %s rc=%d: %s" % (self.machine, res.rc, rdc_failure(res)),
            )
        self._ensure_cli_key()
        probe = self.probe(PROBE_OS_RELEASE)
        parts = probe.out.split()
        if probe.rc != 0 or len(parts) < 2:
            raise NotVerifiedError(
                "fleet-unavailable",
                "the worker's /etc/os-release is unreadable over ssh (rc=%d): %s"
                % (probe.rc, last_lines(probe.err)),
            )
        self.fleet_os = "%s-%s" % (parts[0], parts[1])
        if (
            self.opts.os_image
            and self.fleet_mode == REUSED
            and not os_matches(self.opts.os_image, parts[0], parts[1])
        ):
            raise NotVerifiedError(
                "fleet-os-mismatch",
                "--os %s asked, the reused fleet runs %s" % (self.opts.os_image, self.fleet_os),
            )
        self.record("P3", "host keys pinned for %s (%s)" % (self.machine, self.fleet_os), True)

    def p3_leftovers(self) -> None:
        """Refuse a worker that still holds an earlier run's leftovers (`find_fleet_leftovers`), before any step creates anything: NOT_VERIFIED FLEET_LEFTOVERS naming each one and its cleanup command. Nothing is deleted here. An inventory that cannot be read is unchecked, so it refuses too. The leftovers ride into this run's teardown leftovers, so the next run's prior receipt still names them until they are gone."""
        prior = prior_receipt(self.root)
        _refs, prior_lines = receipt_leftover_refs(prior)
        argv = vm_ssh.ssh_argv(
            self.ssh_user,
            self.ssh_key,
            self.worker_ip,
            "sudo sh -c %s" % shlex.quote(inventory_script()),
        )
        res = self.host.run(argv, env=self.environ, timeout=180)
        inventory = parse_inventory(res.out) if res.rc == 0 else None
        if inventory is None:
            raise NotVerifiedError(
                FLEET_LEFTOVERS,
                "the worker's repository and daemon inventory is unreadable (rc=%d: %s), so leftovers of an earlier run are unchecked%s"
                % (
                    res.rc,
                    last_lines(res.err) or last_lines(res.out) or "no output",
                    "; the previous run left: %s" % ", ".join(prior_lines) if prior_lines else "",
                ),
            )
        repos, units = inventory
        listed, entries = self.repo_list()
        if listed.rc != 0:
            # Without the run's own repositories no daemon can be told from an orphan, so the check stops here, with the class P5 would have named.
            raise self._repo_list_refusal(listed)
        p5_sweeps = (
            self._only_wants("P5") if self.opts.only else bool(self.phases[SIDE_RENET]["required"])
        )
        found, exempt = find_fleet_leftovers(
            prior, repos, units, entries, self.opts.parent, self.host.now(), p5_sweeps
        )
        if exempt:
            self.say("        leftover check exempts: %s" % ", ".join(exempt))
        if prior_lines and not found:
            self.say(
                "        the previous run left %d item(s); none remains on %s"
                % (len(prior_lines), self.machine)
            )
        if found:
            self.sweep_leftovers.extend("left by an earlier run: %s" % x.line() for x in found)
            raise NotVerifiedError(FLEET_LEFTOVERS, leftovers_detail(found, self.machine))
        self.record(
            "P3",
            "no leftovers of an earlier run on %s (%d repositories, %d docker units inspected)"
            % (self.machine, len(repos), len(units)),
            True,
        )

    def p4_account(self) -> None:
        stored = self.rdc("plan", "status", "-o", "json")
        if stored.rc == 0 and self._stored_server_is_dev_gateway():
            self.record(
                "P4", "the config's stored token is valid on the dev gateway; nothing minted", True
            )
            return
        if stored.rc == 0:
            self.say(
                "        the config's stored token is valid, but its account server is not the dev gateway; a production token is no proof the gateway works, so a dev token is minted"
            )
        if not self.account.gateway_healthy():
            why = (
                "the stored token is valid but its account server is not the dev gateway"
                if stored.rc == 0
                else "the stored token is refused"
            )
            raise NotVerifiedError(
                "account-unavailable",
                "%s and no healthy dev gateway answers; start one with ./run.sh account dev" % why,
            )
        addr = self.host.vm_net_address(self.opts.net_base) or ""
        self.minted_on_loopback = not addr
        if not addr:
            self.say(
                "        no interface on %s.0/24 yet, so the token is minted on localhost for the fleet steps and re-minted on this host's VM-network address once P2 has the fleet up"
                % self.opts.net_base
            )
        self._mint_on(addr or "localhost")

    def _stored_server_is_dev_gateway(self) -> bool:
        """True when the active config's account server is the dev gateway this run uses: a loopback or VM-network host on the gateway's port."""
        server = self.host.stored_account_server(self.environ)
        if not server:
            return False
        try:
            parsed = urllib.parse.urlsplit(server)
            port = str(parsed.port or "")
        except ValueError:
            return False
        gateway_port = str(self.account.gateway_state().get("port") or "")
        local = {"localhost", "127.0.0.1", "::1"}
        vm_addr = self.host.vm_net_address(self.opts.net_base)
        if vm_addr:
            local.add(vm_addr)
        return bool(gateway_port) and port == gateway_port and (parsed.hostname or "") in local

    def _mint_on(self, host: str) -> None:
        """Mint a token, check it, and route every later CLI call to the gateway at `host`. The CLI names that server on every licence request, and the account stamps the licence's renewalUrl from it, so `host` is the address the worker reaches it at (wire.bridge_host: measured 2026-10-20, the worker reaches http://192.168.111.254:<port> and every blob minted over localhost carried a renewalUrl it could not)."""
        password = secrets.token_urlsafe(24)
        self.password = password
        try:
            token = self.account.mint(password)
        except (lib.GatewayError, OSError) as exc:
            raise NotVerifiedError(
                "account-unavailable", "minting a token for %s failed: %s" % (ACCOUNT_LOGIN, exc)
            ) from None
        server = self.account.server_url(host)
        if not server:
            raise NotVerifiedError(
                "account-unavailable",
                "a token was minted but the dev gateway's address is unknown (no gateway_port in .account-state)",
            )
        self.token = token
        self.account_server = server
        self.dev_config = True
        self.mint_host = host
        self.say(
            "        "
            + "minted a token for %s (scopes %s)" % (ACCOUNT_LOGIN, ",".join(TOKEN_SCOPES))
        )
        check = self.rdc("plan", "status", "-o", "json")
        if check.rc != 0:
            raise NotVerifiedError(
                "account-unavailable",
                "plan status refused the minted token: %s" % rdc_failure(check),
            )
        self.record(
            "P4",
            "token minted for %s on %s (%s), passed as REDIACC_TOKEN only; later CLI calls run under the dev config"
            % (
                ACCOUNT_LOGIN,
                server,
                self.account.subscription_note() or "subscription unreported",
            ),
            True,
        )

    def p4_rebind(self) -> None:
        """After P2: a token P4 minted on localhost is replaced by one minted on the VM-network address, before anything issues a licence. A fleet that is up with no such address is `fleet-unavailable`, since every licence the run issued would carry a renewalUrl the worker cannot reach."""
        if not self.minted_on_loopback:
            return
        addr = self.host.vm_net_address(self.opts.net_base)
        if not addr:
            raise NotVerifiedError(
                "fleet-unavailable",
                "the fleet is up but this host has no address on %s.0/24, so no licence this run issues could renew from the worker"
                % self.opts.net_base,
            )
        self.minted_on_loopback = False
        self._mint_on(addr)

    def _repo_list_refusal(self, res: Result) -> NotVerifiedError:
        """The NOT_VERIFIED a failed `repo list` ends the run with: `worker-ssh-key` naming the key the ops VMs authorize when the worker refused the CLI's key, else `fleet-unavailable`. The CLI's key is first used here (P3's leftover check, then P5)."""
        why = rdc_failure(res)
        return NotVerifiedError(
            "worker-ssh-key" if "authentication methods failed" in why else "fleet-unavailable",
            "repo list -m %s rc=%d: %s%s"
            % (
                self.machine,
                res.rc,
                why,
                "; the worker refused the CLI's SSH key, and the key the ops VMs authorize is "
                "%s (./rdc.sh config ssh set --key %s)" % (self.ssh_key, self.ssh_key)
                if "authentication methods failed" in why
                else "",
            ),
        )

    def p5_parent(self) -> None:
        res, entries = self.repo_list()
        if res.rc != 0:
            raise self._repo_list_refusal(res)
        names = [str(e.get("name", "")) for e in entries]
        # The sweep runs before the grand is judged, so stale forks beside a missing grand go too (review 8b3374e0.2: the create path returned before it).
        swept, sweep = self._sweep_stale_forks(
            names, {str(e.get("name", "")): str(e.get("guid", "")) for e in entries}
        )
        if self.opts.parent not in names:
            grands = sorted(n for n in names if n and ":" not in n)
            ip = self._machine_ip()
            if not is_ops_vm_ip(ip):
                raise NotVerifiedError(
                    "parent-grand-missing",
                    "no grand %s on %s (%s, not the ops VM network %s.0/24; grands present: %s); the operator creates it once, outside agent mode: %s./rdc.sh repo create %s -m %s --size %s%s"
                    % (
                        self.opts.parent,
                        self.machine,
                        ip or "address unknown",
                        OPS_VM_NETWORK,
                        ", ".join(grands) or "none",
                        # A cold run boots fresh VMs and `ops down` removes them, so its worker can never hold the grand (2026-10-15T00:27Z); the fleet comes up first, then the grand is created on it.
                        rdc_ops("up", "--basic") + ", then " if self.fleet_started else "",
                        self.opts.parent,
                        self.machine,
                        GRAND_SIZE,
                        ", and leave the fleet up for vm:check to reuse (this run started it cold, "
                        "and fresh VMs never hold a grand)"
                        if self.fleet_started
                        else "",
                    ),
                )
            self._create_grand(ip, grands, swept, sweep)
            return
        guid = next(
            (str(e.get("guid", "")) for e in entries if str(e.get("name", "")) == self.opts.parent),
            "",
        )
        foreign = self.grand_licence_origin(guid)
        if foreign:
            self._replace_foreign_grand(guid, foreign, names, swept, sweep)
            return
        self.record(
            "P5",
            "parent grand %s present; %d stale fork(s) swept" % (self.opts.parent, len(swept)),
            True,
            evidence=sweep,
        )

    def run_licence_origin(self) -> str:
        """The account-server origin this run's CLI asks for licences, which the account stamps into every licence's renewalUrl: the minted gateway, else the server the config an unflagged `./rdc.sh` reads names; "" when neither parses."""
        return renewal_origin(self.account_server or self.host.stored_account_server(self.environ))

    def grand_licence_origin(self, guid: str) -> str:
        """The origin of the account server the grand's installed licence renews against, when it is not the run's (`run_licence_origin`); "" when it is the run's, the grand has no licence naming one, or the scan cannot be read (said, and the forks then judge the grand)."""
        expected = self.run_licence_origin()
        if not guid or not expected:
            return ""
        res = self.probe(PROBE_LICENSE_SCAN)
        entries = scan_entries(res.out) if res.rc == 0 else None
        if entries is None:
            self.say(
                "        the grand's licence origin is unread (%s rc=%d: %s); the forks judge it"
                % (
                    PROBE_LICENSE_SCAN,
                    res.rc,
                    last_lines(res.err) or last_lines(res.out) or "no output",
                )
            )
            return ""
        origins = {
            renewal_origin(str(e.get("currentRenewalUrl") or ""))
            for e in entries
            if e.get("repositoryGuid") == guid and e.get("currentRenewalUrl")
        }
        foreign = sorted(o for o in origins if o != expected)
        return ", ".join(foreign) if foreign and expected not in origins else ""

    def _replace_foreign_grand(
        self, guid: str, foreign: str, names: Sequence[str], swept: Sequence[str], sweep: str
    ) -> None:
        """Delete a grand another account server licensed, purge its licence state and create it again under this run's credential (ops VM workers only, operator ruling 2026-10-15); anywhere else it is `parent-grand-foreign-licence` naming the commands."""
        expected = self.run_licence_origin()
        ip = self._machine_ip()
        # At once: it is made again under the same name right after, and its week would only take the room.
        delete_args = ("repo", "delete", self.opts.parent, "--now", "-y")
        why = (
            "grand %s (%s) on %s holds a licence from %s, not this run's account server %s, and renet "
            "refuses a fork licensed by another organization than the one its grand is bound to"
            % (self.opts.parent, guid, self.machine, foreign, expected)
        )
        if not is_ops_vm_ip(ip):
            raise NotVerifiedError(
                "parent-grand-foreign-licence",
                "%s; the operator replaces it once, outside agent mode: ./rdc.sh %s, then ./rdc.sh repo create %s -m %s --size %s"
                % (why, " ".join(delete_args), self.opts.parent, self.machine, GRAND_SIZE),
            )
        self.say("        %s; replacing it with ./rdc.sh %s" % (why, " ".join(delete_args)))
        gone = self.rdc(*delete_args, refuse=False, timeout=600)
        if gone.rc != 0:
            raise NotVerifiedError(
                "parent-grand-foreign-licence",
                "%s, and deleting it failed: ./rdc.sh %s rc=%d: %s"
                % (why, " ".join(delete_args), gone.rc, rdc_failure(gone)),
            )
        replaced = "replaced the grand licensed by %s: ./rdc.sh %s rc=0" % (
            foreign,
            " ".join(delete_args),
        )
        unpurged = self.purge_licences([guid], "the replaced grand")
        if unpurged:
            replaced += "; %s" % unpurged
            self.sweep_leftovers.append(unpurged)
        grands = sorted(n for n in names if n and ":" not in n and n != self.opts.parent)
        self._create_grand(ip, grands, swept, "; ".join(e for e in (replaced, sweep) if e))

    def _sweep_stale_forks(
        self, names: Sequence[str], guids: Mapping[str, str] | None = None
    ) -> tuple[list[str], str]:
        """Delete the parent's `vmc-` forks older than STALE_FORK_S, nothing else, and purge the licence state of the ones deleted (`guids` maps a listed name to its guid); returns the deleted names and the evidence line, which is also said when it is not empty."""
        swept: list[str] = []
        kept: list[str] = []
        for name in names:
            parent, _, tag = name.partition(":")
            match = FORK_TAG.match(tag)
            if parent != self.opts.parent or not match:
                continue
            age = stamp_age_s(match.group(1), self.host.now())
            if age is None or age <= STALE_FORK_S:
                continue
            gone = self.rdc("repo", "delete", name, "-y", refuse=False)
            (swept if gone.rc == 0 else kept).append(name)
        evidence = "swept %s" % ", ".join(swept) if swept else ""
        if kept:
            evidence += "; could not delete %s" % ", ".join(kept)
        unpurged = self.purge_licences(
            [(guids or {}).get(name, "") for name in swept], "the swept forks"
        )
        if unpurged:
            evidence += "; %s" % unpurged
            self.sweep_leftovers.append(unpurged)
        evidence = evidence.strip("; ")
        if evidence:
            self.say("        stale forks: %s" % evidence)
        return swept, evidence

    def purge_on_worker(
        self, guids: Sequence[str], extra_env: Mapping[str, str] | None = None
    ) -> Result:
        """Run `lib.purge_license_state_script` on the worker. An ops VM is reached over the check's own ssh, as drills/license.py does: through `rdc term connect -c` the script's renet call is refused to an agent session the operator started without REDIACC_ALLOW_GRAND_REPO, and the verdict then depended on who started the run (vmc-12240610-c6c1f7, 290 of 291 steps ok). Any other machine keeps the CLI and its guard; `extra_env` picks the rdc config and so belongs to that call alone. The ops VMs are the network the CLI's own machine guard exempts (packages/cli/src/utils/agent-guard.ts, assertAgentMachineAccess) and the only one where this check deletes a grand (operator ruling 2026-10-15)."""
        script = lib.purge_license_state_script(guids)
        ip = self._machine_ip()
        if is_ops_vm_ip(ip):
            return self.host.run(
                vm_ssh.ssh_argv(self.ssh_user, self.ssh_key, ip, script),
                env=self.environ,
                timeout=120,
            )
        return self.rdc(
            "term", "connect", self.machine, "-c", script, refuse=False, extra_env=extra_env
        )

    def purge_licences(self, guids: Sequence[str], what: str) -> str:
        """Purge the licence state of deleted repositories on the worker through `purge_on_worker` (`lib.purge_license_state_script`, which proves renet no longer lists each guid first). Returns "" when every guid was purged, else the leftover line. A value that is not a repository guid is said and left alone."""
        valid = [g for g in guids if lib.is_repo_guid(g)]
        odd = [g for g in guids if g and not lib.is_repo_guid(g)]
        if odd:
            self.say(
                "        licence state of %s left alone: %s is not a repository guid"
                % (what, ", ".join(repr(g) for g in odd))
            )
        if not valid or not self.machine:
            return ""
        res = self.purge_on_worker(valid)
        if res.rc == 0:
            return ""
        return "licence state of %s (%s; purge rc=%d: %s)" % (
            what,
            ", ".join(valid),
            res.rc,
            last_lines(res.out) or last_lines(res.err) or "no output",
        )

    def _machine_ip(self) -> str:
        """The worker's configured address: known from P2 when the worker was found by its ip, read from `machine list` when `--machine` named it."""
        if not self.machine_ip:
            machines = _data_list(self.rdc("machine", "list", "-o", "json").out)
            ips = [str(m.get("ip", "")) for m in machines if str(m.get("name")) == self.machine]
            self.machine_ip = ips[0] if ips else ""
        return self.machine_ip

    def _create_grand(
        self,
        ip: str,
        grands: Sequence[str],
        swept: Sequence[str],
        sweep: str,
        step_id: str = "P5",
    ) -> None:
        """Create the missing parent grand on an ops VM worker, under P4's credential; the ops VMs are development-only (operator ruling 2026-10-15), so this is never an operator's step."""
        args = ("repo", "create", self.opts.parent, "-m", self.machine, "--size", GRAND_SIZE)
        credential = "the minted token" if self.token else "the config's stored token"
        self.say(
            "        no grand %s on %s (%s, a development-only ops VM; grands present: %s); creating it with ./rdc.sh %s under %s"
            % (
                self.opts.parent,
                self.machine,
                ip,
                ", ".join(grands) or "none",
                " ".join(args),
                credential,
            )
        )
        res = self.rdc(*args, timeout=1800)
        forgot = ""
        if res.rc != 0 and STALE_CONFIG_ENTRY in rdc_failure(res):
            # The grand is absent on the worker but the config still lists it. `repo delete --archive-config` converges to absent: with the image gone it skips the machine, archives the config entry (freeing the name) and removes the repo's SSH config entry and key.
            first = res
            forget_args = ("repo", "delete", self.opts.parent, "--archive-config", "-y")
            self.say(
                "        config still lists %s though %s has no such grand; forgetting it with ./rdc.sh %s"
                % (self.opts.parent, self.machine, " ".join(forget_args))
            )
            forget = self.rdc(*forget_args, timeout=600)
            if forget.rc != 0 and "is ambiguous" in rdc_failure(forget):
                # Stale `vmc-` fork entries share the base name, so the bare name is refused (measured 2026-11-01). Forget each listed ref by its tag.
                refs = re.findall(
                    r"^\s+- (%s:\S+)" % re.escape(self.opts.parent),
                    rdc_failure(forget),
                    re.MULTILINE,
                )
                # The per-ref deletes clear the whole family, so a bare forget after them finds nothing ("is not in this config") and must not run: the last per-ref result is the verdict.
                for ref in refs:
                    forget = self.rdc("repo", "delete", ref, "--archive-config", "-y", timeout=600)
                    if forget.rc != 0:
                        break
            if forget.rc != 0:
                raise NotVerifiedError(
                    "parent-grand-missing",
                    "no grand %s on %s, the config lists it, and forgetting it failed: ./rdc.sh %s rc=%d: %s (after ./rdc.sh %s rc=%d: %s)"
                    % (
                        self.opts.parent,
                        self.machine,
                        " ".join(forget_args),
                        forget.rc,
                        rdc_failure(forget),
                        " ".join(args),
                        first.rc,
                        rdc_failure(first),
                    ),
                )
            self.archived_parent = True
            forgot = "stale config entry forgotten with ./rdc.sh %s rc=0" % " ".join(forget_args)
            res = self.rdc(*args, timeout=1800)
            if res.rc != 0 and NO_DATASTORE not in rdc_failure(res):
                raise NotVerifiedError(
                    "parent-grand-missing",
                    "no grand %s on %s; ./rdc.sh %s rc=0 forgot the stale config entry, but creating it still failed: ./rdc.sh %s rc=%d: %s"
                    % (
                        self.opts.parent,
                        self.machine,
                        " ".join(forget_args),
                        " ".join(args),
                        res.rc,
                        rdc_failure(res),
                    ),
                )
        if res.rc != 0 and NO_DATASTORE in rdc_failure(res):
            # A fresh ops VM has renet but no BTRFS datastore (2026-10-15 live run); preparing it is the same development-only step as the grand.
            self.say(
                "        %s has no datastore; preparing it with ./rdc.sh machine setup %s"
                % (self.machine, self.machine)
            )
            setup = self.rdc("machine", "setup", self.machine, "--yes", timeout=1800)
            if setup.rc != 0:
                raise NotVerifiedError(
                    "parent-grand-missing",
                    "no grand %s on %s, its datastore is missing, and ./rdc.sh machine setup %s failed rc=%d: %s"
                    % (self.opts.parent, self.machine, self.machine, setup.rc, rdc_failure(setup)),
                )
            res = self.rdc(*args, timeout=1800)
        if res.rc != 0:
            raise NotVerifiedError(
                "parent-grand-missing",
                "no grand %s on %s, and creating it on the ops VM failed: ./rdc.sh %s rc=%d: %s"
                % (self.opts.parent, self.machine, " ".join(args), res.rc, rdc_failure(res)),
            )
        listed, entries = self.repo_list()
        if self.opts.parent not in [str(e.get("name", "")) for e in entries]:
            raise NotVerifiedError(
                "parent-grand-missing",
                "./rdc.sh %s exited 0 but repo list -m %s (rc=%d) does not show %s"
                % (" ".join(args), self.machine, listed.rc, self.opts.parent),
            )
        self.grand_created = True
        self.record(
            step_id,
            "parent grand %s created on %s (ops VM %s) under %s; %d stale fork(s) swept"
            % (self.opts.parent, self.machine, ip, credential, len(swept)),
            True,
            res,
            evidence="; ".join(
                e
                for e in (
                    forgot,
                    "./rdc.sh %s rc=0 in %d s" % (" ".join(args), res.ms // 1000),
                    sweep,
                )
                if e
            ),
        )

    # ------------------------------------------------------------------ A

    def renet_reuse(self) -> bool:
        """PER-LEG REUSE (agent/plans/PLAN-proof-tree.md D8, `vm_tier.renet_leg_key`, `vm_tier.renet_leg_source`): True when a VERIFIED receipt ran the renet phase at this run's key (the sha256 of the `bin/renet` P1 proved and the cli-remote digest with the renet phase's instrument), after recording one ok row per renet phase step naming that receipt, so P5, the V-steps, U1 and the extra drills do not run; `legs.renet` is then `{source: reused, receipt, key}`.
        Otherwise False with `legs.renet = {source: ran, run, key}` (no `key` when none could be computed), and the legs run. A `--windows-client` run always runs them: its client rows ride fork A. A pinned run reads the main checkout's receipts. A key or a receipt store that cannot be read runs the legs and says why: running is never the unsafe direction."""
        sha = self.host.sha256(self.renet_bin) or ""
        try:
            key = self.renet_leg_key_fn(self.root, sha)
        except (trigger.MapError, KeyError, OSError, ValueError) as exc:
            key = None
            self.say("vm:check: renet legs: the reuse key could not be computed (%s)" % exc)
        key = dict(key) if key else None
        if self.winclient:
            source, why = None, "--windows-client runs its client rows on fork A"
        else:
            try:
                source, why = receipt_mod.renet_leg_source(self.publish_root or self.root, key)
            except OSError as exc:
                source, why = None, "the receipts could not be read (%s)" % exc
        if source is None:
            self.legs[receipt_mod.RENET_LEG] = {
                "source": receipt_mod.LEG_RAN,
                "run": self.run_id,
                **({"key": key} if key else {}),
            }
            self.say("vm:check: renet legs run: %s" % why)
            return False
        self.legs[receipt_mod.RENET_LEG] = {
            "source": receipt_mod.LEG_REUSED,
            "receipt": dict(source),
            "key": key,
        }
        self.say(
            "vm:check: renet legs reused from VERIFIED receipt %s (tree %s): renet sha256 %s and cli-remote digest %s unchanged; none of %s runs"
            % (
                source["runId"],
                source["tree"][:12],
                key["renetSha256"][:12] if key else "",
                key["cliRemote"][:12] if key else "",
                ", ".join(PHASE_STEPS[SIDE_RENET]),
            )
        )
        for step_id in PHASE_STEPS[SIDE_RENET]:
            self.check(
                step_id,
                "reused from VERIFIED receipt %s" % source["runId"],
                True,
                None,
                "reused: receipt %s tree %s, same renet sha256 and cli-remote digest"
                % (source["runId"], source["tree"][:12]),
            )
        return True

    def a1_suites(self) -> bool:
        """The four account suites, each an assertion row; True when all exited 0. Under `--only` just the named ones run, and a named step a ci:quick receipt covers (`a1_judge`) is recorded from that receipt."""
        self.a1_judge()
        env = self.suite_env()
        green = True
        for step_id, script, package in ACCOUNT_SUITES:
            if self.opts.only and not self._only_wants(step_id):
                continue
            if step_id in self.a1_cover:
                self._record_cover(step_id, script, package)
                continue
            res = self.host.run(self._suite_argv(script, package), env=env, timeout=SUITE_TIMEOUT_S)
            green = self._record_suite(step_id, script, package, res) and green
        if not green:
            self.say("        an account suite is red")
        return green

    def a1_judge(self) -> None:
        """THE A1 LEG (agent/plans/PLAN-proof-tree.md D1, `vm_tier.a1_leg`), judged per step: each A1 step `tiers.vm.a1_gates` maps (under `--only`, each such step the run wants) whose gate a ci:quick receipt covers at this tree or at byte-equal gate inputs is CARRIED: its suite does not run and its row is recorded from the receipt. Every other suite runs (`suite_env`, VITEST_MAX_WORKERS from the core lease). `legs.A1` is `{source: ci-quick, receipt}` when every mapped step was carried, else `{source: ran, run}` with `carried: {step: tree}` naming the steps a receipt still covered. A pinned run reads the main checkout's receipts. A judge that cannot read its map or the receipts runs every suite and says why: running is never the unsafe direction."""
        self.a1_cover = {}
        try:
            gates = receipt_mod.a1_gates()
            wanted = {
                step: gate
                for step, gate in gates.items()
                if not self.opts.only or self._only_wants(step)
            }
            if not wanted:
                # An `--only` run that names no mapped step (`--only A1.3`) runs no vitest suite, so there is no A1 leg to judge or record: a `ran` record here would replace the base receipt's real one in a merge.
                return
            covers = self.a1_leg_fn(self.publish_root or self.root, self.tree, wanted)
        except (trigger.MapError, OSError, ValueError, ImportError) as exc:
            wanted, covers = {}, {}
            self.say("vm:check: A1: the ci:quick receipt leg could not be judged (%s)" % exc)
        self.a1_cover = {step: covers[step] for step in wanted if covers[step].ok}
        if self.a1_cover:
            self.say(
                "vm:check: A1: carried from ci:quick: %s; those suites do not run"
                % ", ".join(
                    "%s (%s, receipt %s, same %s)" % (step, c.gate, c.receipt[:12], c.how)
                    for step, c in self.a1_cover.items()
                )
            )
        if wanted and len(self.a1_cover) == len(wanted):
            self.legs["A1"] = {
                "source": receipt_mod.LEG_CI_QUICK,
                "receipt": {step: c.receipt for step, c in self.a1_cover.items()},
            }
            return
        self.legs["A1"] = {
            "source": receipt_mod.LEG_RAN,
            "run": self.run_id,
            **(
                {"carried": {step: c.receipt for step, c in self.a1_cover.items()}}
                if self.a1_cover
                else {}
            ),
        }
        self.say(
            "vm:check: A1: the suites run with VITEST_MAX_WORKERS=%s; no ci:quick receipt covers %s"
            % (
                self.suite_env()["VITEST_MAX_WORKERS"],
                "; ".join("%s (%s)" % (step, c.why) for step, c in covers.items() if not c.ok)
                or "them",
            )
        )

    def suite_env(self) -> dict[str, str]:
        """`drill_env` with VITEST_MAX_WORKERS set, never bare: a caller's positive value stays, else the cores this run holds on the machine-wide pool (`CI_RUNNER_CORES`, which `leased_main` exports), else CORE_SLOTS. Unbounded, the account suites took every core beside the fleet's KVM guests and timed out at load 46 (2026-12-03)."""
        env = self.drill_env()
        for key in ("VITEST_MAX_WORKERS", "CI_RUNNER_CORES"):
            raw = (env.get(key) or "").strip()
            if raw.isdigit() and int(raw) > 0:
                env["VITEST_MAX_WORKERS"] = raw
                return env
        env["VITEST_MAX_WORKERS"] = str(CORE_SLOTS)
        return env

    def _record_cover(self, step_id: str, script: str, package: str | None) -> bool:
        """The ok row of an A1 step a ci:quick receipt covers: no suite ran, and the row names the gate and the receipt."""
        cover = self.a1_cover[step_id]
        spelled = "npm %srun %s" % ("--prefix %s " % package if package else "", script)
        return self.check(
            step_id,
            "%s: ci:quick receipt %s, same %s" % (spelled, cover.receipt[:12], cover.how),
            True,
            None,
            "ci-quick %s ok at receipt %s (same %s)" % (cover.gate, cover.receipt[:12], cover.how),
        )

    def _prepare_argv(self) -> list[str]:
        """The A1 thread's first call: the node floor, `ensure_deps` and `ensure_packages_built` of this checkout, each a no-op when its stamp holds."""
        return [
            sys.executable or "python3",
            "-m",
            "rediacc_ci.core.local_common",
            "prepare-node-deps-packages",
        ]

    def _suite_argv(self, script: str, package: str | None) -> list[str]:
        prefix = self.root / package if package else self.root
        return ["npm", "--prefix", str(prefix), "run", script]

    def _record_suite(self, step_id: str, script: str, package: str | None, res: Result) -> bool:
        ok = res.rc == 0
        spelled = "npm %srun %s" % ("--prefix %s " % package if package else "", script)
        self.check(
            step_id,
            "%s (%d s)" % (spelled, res.ms // 1000),
            ok,
            res,
            "" if ok else "rc=%d: %s" % (res.rc, last_lines(res.text())),
            log_path=self.keep_log(step_id, script, ["npm", "run", script], res),
        )
        return ok

    def a1_start(self) -> None:
        """Start the account suites no ci:quick receipt covers (`a1_judge`) on a worker thread. The thread only runs them and keeps each result; every row, a covered one included, is recorded by `a1_join` on the main thread, so the ledger is never written from two threads."""
        self.a1_judge()
        env = self.suite_env()
        to_run = [suite for suite in ACCOUNT_SUITES if suite[0] not in self.a1_cover]

        def collect() -> None:
            try:
                # The dependencies and the shared packages are prepared FIRST, and the suites then run holding the checkout's preparation lock shared: A0's `./run.sh account dev`, running beside them, finds the stamps current, and a rebuild it still needs waits until the suites are done instead of deleting `packages/shared/dist` under a running vitest (worklist #6fbf7fa3, `core.prepare_lock`).
                prep = self.host.run_suite(self._prepare_argv(), env=env, timeout=SUITE_TIMEOUT_S)
                if prep.rc != 0:
                    raise RuntimeError(
                        "preparing the dependencies and shared packages exited %d: %s"
                        % (prep.rc, last_lines(prep.text()))
                    )
                with prepare_lock.held(str(self.root), shared=True):
                    for step_id, script, package in to_run:
                        res = self.host.run_suite(
                            self._suite_argv(script, package), env=env, timeout=SUITE_TIMEOUT_S
                        )
                        self.a1_results.append((step_id, script, package, res))
            except CRASHES as exc:  # reported at the join, never lost in the thread
                self.a1_error = exc

        self.a1_thread = threading.Thread(target=collect, name="vm-check-a1", daemon=True)
        self.a1_thread.start()

    def a1_join(self) -> bool:
        """Wait for the A1 thread and record its rows in ACCOUNT_SUITES order, with the ids and fields of the serial run; True when all four exited 0. A thread that crashed re-raises here. `_battery` calls it last, after the renet phase, so the suites overlap the whole battery."""
        thread, self.a1_thread = self.a1_thread, None
        if thread is None:
            return True
        thread.join()
        if self.a1_error is not None:
            raise RuntimeError(
                "the A1 suite thread crashed: %s: %s"
                % (type(self.a1_error).__name__, self.a1_error)
            )
        expected = len(ACCOUNT_SUITES) - len(self.a1_cover)
        if len(self.a1_results) != expected:
            # The thread died on something CRASHES does not name, with suites still to run: recording the rows that exist would judge the run on an incomplete A1.
            raise RuntimeError(
                "the A1 suite thread ended after %d of %d suites without reporting an error"
                % (len(self.a1_results), expected)
            )
        ran = {step_id: (script, package, res) for step_id, script, package, res in self.a1_results}
        green = True
        for step_id, script, package in ACCOUNT_SUITES:
            if step_id in self.a1_cover:
                self._record_cover(step_id, script, package)
                continue
            green = self._record_suite(step_id, *ran[step_id]) and green
        self.a1_results = []
        if not green:
            self.say(
                "        an account suite is red; the run is FAILED and goes on with the steps that do not need A1"
            )
        return green

    def a1_stop(self) -> None:
        """An early end (a signal, a crash, a step that could not judge): kill the suites' process groups and wait for the thread. Nothing is recorded, since the run judged nothing about A1."""
        thread, self.a1_thread = self.a1_thread, None
        if thread is None:
            return
        self.host.kill_suites()
        thread.join(timeout=30)

    def _publish_pinned(self) -> bool:
        """Copy the clone's `<tree>.json` archive, and only that, into the main checkout's receipt folder, so the push guard finds it there while a newer tree's `receipt.json` stays untouched. False when the copy failed: the push guard then finds no archive, so the caller must not end the run VERIFIED."""
        if self.publish_root is None or not self.tree:
            return True
        name = "%s.json" % self.tree
        source = receipt_mod.receipt_dir(self.root) / name
        target = receipt_mod.receipt_dir(self.publish_root) / name
        try:
            target.parent.mkdir(parents=True, exist_ok=True)
            partial = target.with_name(name + ".partial")
            partial.write_bytes(source.read_bytes())
            os.replace(partial, target)
        except OSError as exc:
            self.say("vm:check: the pinned receipt could not be filed at %s: %s" % (target, exc))
            return False
        self.say("vm:check: pinned receipt filed at %s" % target)
        return True

    @staticmethod
    def _unfiled(status: str, reason: dict[str, str] | None) -> tuple[str, dict[str, str] | None]:
        """A VERIFIED verdict whose pinned receipt could not be filed is NOT_VERIFIED: nothing the push guard reads backs it."""
        if status != receipt_mod.VERIFIED:
            return status, reason
        return receipt_mod.NOT_VERIFIED, {
            "class": "pinned-receipt-not-filed",
            "detail": "the pinned receipt could not be filed in the main checkout, so the push guard would find no archive",
        }

    def _gateway_paths(self) -> tuple[pathlib.Path, pathlib.Path]:
        folder = receipt_mod.receipt_dir(self.root)
        return folder / GATEWAY_RECORD, folder / GATEWAY_LOG

    def _read_gateway_record(self, path: pathlib.Path) -> dict[str, Any] | None:
        try:
            doc = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return None
        return doc if isinstance(doc, dict) else None

    @staticmethod
    def gateway_stale(
        state: Mapping[str, Any], record: Mapping[str, Any] | None, account: str
    ) -> str:
        """Why the running gateway cannot be reused, or "" when it can: it answers, it is the one the record names (same `started` and port), and it was started on the account worktree digest `account`."""
        if not state.get("healthy"):
            return "no healthy dev gateway answers"
        if record is None:
            return "no record of a gateway this runner started"
        now = (str(state.get("started") or ""), str(state.get("port") or ""))
        then = (str(record.get("started") or ""), str(record.get("port") or ""))
        if not now[0] or now != then:
            return (
                "the running gateway (started=%s, port %s) is not the recorded one (started=%s, port %s)"
                % (now[0] or "?", now[1] or "?", then[0] or "?", then[1] or "?")
            )
        if record.get("account") != account:
            return "private/account changed since the recorded gateway started"
        return ""

    def a0_gateway(self) -> None:
        """Reuse the dev gateway only when its record matches the account worktree; otherwise start it, record it and leave it running."""
        record_path, log_path = self._gateway_paths()
        digest = self.account_digest_fn(self.root)
        if digest is None:
            raise NotVerifiedError(
                "account-gateway",
                "the %s worktree is unreadable (not checked out, or git failed), so the gateway's freshness cannot be judged"
                % trigger.ACCOUNT_SUBMODULE,
            )
        state = self.account.gateway_state()
        stale = self.gateway_stale(state, self._read_gateway_record(record_path), digest)
        if not stale:
            mode = GATEWAY_REUSED
            desc = "dev gateway reused on port %s (started=%s; its record matches the account worktree)"
        else:
            mode = GATEWAY_RESTARTED if state.get("healthy") else GATEWAY_STARTED
            self.say(
                "        dev gateway: %s; %s it with ./run.sh account dev (log %s)"
                % (stale, "restarting" if mode == GATEWAY_RESTARTED else "starting", log_path)
            )
            state = self._start_gateway(log_path, state)
            self._write_gateway_record(record_path, state, digest)
            self.say(
                "        dev gateway %s on port %s (was %s): every dev password rotated, and configs pinned to the old port lose their writes"
                % (mode, state.get("port") or "?", state.get("port_before") or "none")
            )
            kept = (
                "left running"
                if gateway_outlives_run(self.root, self.environ)
                else "stopped with the run"
            )
            desc = "dev gateway %s on port %%s (started=%%s), recorded and %s" % (mode, kept)
        self.account_info["gateway"] = {
            "mode": mode,
            "port": _as_int(state.get("port")),
            "started": _as_int(state.get("started")),
        }
        self.record("A0", desc % (state.get("port") or "?", state.get("started") or "?"), True)

    def _start_gateway(self, log_path: pathlib.Path, before: Mapping[str, Any]) -> dict[str, Any]:
        """Start the gateway, detach it (`gateway_outlives_run`; else the teardown stops it, a failed start included), and return its new state; `account-gateway` with the log tail when it does not come up healthy."""
        outlives = gateway_outlives_run(self.root, self.environ)
        try:
            self.account.restart(log_path)
        except (lib.GatewayError, OSError, RuntimeError, subprocess.SubprocessError) as exc:
            if not outlives:
                self.account.own()
            raise NotVerifiedError(
                "account-gateway",
                "./run.sh account dev did not bring a healthy gateway up: %s; log tail: %s"
                % (exc, self._log_tail(log_path)),
            ) from None
        if outlives:
            # Detached before anything else can fail, so the next run reuses it rather than this run's teardown killing it.
            self.account.detach()
        else:
            # A proof tree outside the proof cycle: the drill's teardown stops the gateway's process group on every exit path, also one that replaced a running gateway (`gateway_outlives_run`).
            self.account.own()
            self.say(
                "        dev gateway: %s is a proof tree and this run is not the proof cycle's, so the gateway stops with the run"
                % self.root
            )
        state = dict(self.account.gateway_state())
        if not state.get("healthy") or not state.get("port") or not state.get("started"):
            raise NotVerifiedError(
                "account-gateway",
                "the dev gateway started but does not answer (port %s, started=%s); log tail: %s"
                % (state.get("port") or "?", state.get("started") or "?", self._log_tail(log_path)),
            )
        state["port_before"] = before.get("port") or ""
        return state

    @staticmethod
    def _log_tail(path: pathlib.Path) -> str:
        try:
            return last_lines(path.read_text(errors="replace")) or "<empty log>"
        except OSError as exc:
            return "<no log at %s: %s>" % (path, exc.strerror or exc)

    @staticmethod
    def _write_gateway_record(path: pathlib.Path, state: Mapping[str, Any], account: str) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_name(".%s.%d" % (path.name, os.getpid()))
        tmp.write_text(
            json.dumps(
                {
                    "port": str(state.get("port") or ""),
                    "started": str(state.get("started") or ""),
                    "account": account,
                },
                indent=2,
                sort_keys=True,
            )
            + "\n",
            encoding="utf-8",
        )
        os.replace(tmp, path)

    def drill_argvs(self) -> tuple[tuple[str, str, list[str]], ...]:
        """(step id, drill, argv) of A2, in run order."""
        python = sys.executable or "python3"
        worker = self.machine_ip or self.worker_ip
        return (
            ("A2.1", "universe", [python, "-m", "rediacc_ci.drills.universe", "--no-restart"]),
            ("A2.2", "transfer", [python, "-m", "rediacc_ci.drills.transfer", "--no-restart"]),
            (
                "A2.3",
                "license",
                [
                    python,
                    "-m",
                    "rediacc_ci.drills.license",
                    "--legs",
                    LICENSE_LEGS,
                    "--no-restart",
                    "--seed-repo",
                    "--vm",
                    worker,
                ],
            ),
        )

    def a2_drills(self, subset: Collection[str] | None = None) -> bool:
        """The three account drills, each judged by `classify_drill` (under `--only`, the named ones; with `subset`, the ones an area leg names). False after a failed row; a could-not-judge drill raises once all ran."""
        env = self.drill_env()
        pending: tuple[str, str] | None = None
        green = True
        for step_id, name, argv in self.drill_argvs():
            if self.opts.only and not self._only_wants(step_id):
                continue
            if subset is not None and step_id not in subset:
                continue
            res = self.host.run(argv, env=env, timeout=DRILL_TIMEOUT_S)
            outcome, detail = classify_drill(res)
            desc = "drill %s (%d s): %s" % (name, res.ms // 1000, outcome)
            kept = self.keep_log(step_id, name, argv, res)
            where = " (full output: %s)" % kept if kept else ""
            if outcome in (DRILL_OK, DRILL_FAILED):
                ok = outcome == DRILL_OK
                self.check(
                    step_id,
                    desc,
                    ok,
                    res,
                    "" if ok else "drill %s: %s%s" % (name, detail, where),
                    log_path=kept,
                    failed=failed_assertions(res.text()),
                )
                if not ok:
                    for line in failed_assertions(res.text()):
                        self.say("          FAIL %s" % line)
                    if kept:
                        self.say("          full output: %s" % kept)
                green = green and ok
                continue
            self.record(
                step_id, desc, False, res, "drill %s: %s%s" % (name, detail, where), log_path=kept
            )
            if pending is None:
                pending = (DRILL_CLASSES[outcome], "%s drill %s: %s" % (step_id, name, detail))
        if not green:
            return False
        if pending is not None:
            raise NotVerifiedError(*pending)
        return True

    # ------------------------------------------------------------------ V

    def v1_1_forks(self) -> bool:
        for tag in self.tags:
            self.forks.append({"tag": tag, "guid": "", "created": True, "deleted": False})
            res = self.rdc("repo", "fork", self.opts.parent, "--tag", tag, "--up", timeout=1800)
            if not self.check("V1.1", "fork %s --up" % self.ref(tag), res.rc == 0, res):
                return False
        res, entries = self.repo_list()
        for entry in entries:
            for tag in self.tags:
                if entry.get("name") == self.ref(tag):
                    self.guids[tag] = str(entry.get("guid", ""))
                    nid = entry.get("networkId", entry.get("network_id"))
                    if nid is not None:
                        self.network_ids[tag] = str(nid)
        for fork in self.forks:
            fork["guid"] = self.guids.get(fork["tag"], "")
        if not self.check(
            "V1.1",
            "both forks listed with a guid",
            all(self.guids.get(t) for t in self.tags),
            res,
            evidence="guids %s" % self.guids,
        ):
            return False
        local = {
            h
            for h in (
                self.host.sha256(self.renet_bin),
                self.host.sha256(self.renet_bin.with_name("renet-linux-amd64")),
            )
            if h
        }
        probe = self.probe(PROBE_RENET_HASH)
        deployed = probe.out.split()[0] if probe.rc == 0 and probe.out.split() else ""
        ok = bool(deployed) and deployed in local
        self.renet["deployed"] = self.renet["built"] if ok else None
        self.check(
            "V1.1",
            "the worker runs the renet built at %s" % self.renet["built"][:12],
            ok,
            probe,
            evidence="deployed hash %s" % (deployed[:16] or "<none>"),
        )
        return ok

    def v1_2_cross_repo(self) -> None:
        a, b = self.tags
        target = "%s/%s" % (self.mount(b), GUARDED_FILE)
        stat = "stat -c '%%a %%Y' %s" % shlex.quote(target)
        before = self.shell(self.ref(b), stat)
        self.b_stat = before.out.strip()
        self.check(
            "V1.2",
            "B reads its own %s (stat %s)" % (GUARDED_FILE, self.b_stat or "<none>"),
            before.rc == 0 and bool(self.b_stat),
            before,
        )
        # Visibility: another repo's mount is detached from a session (private repo view), so A cannot even list B's mount.
        listing = self.shell(self.ref(a), "ls -A %s" % shlex.quote(self.mount(b)))
        self.check(
            "V1.2",
            "A cannot list B's mount (not visible to A's session)",
            listing.rc != 0 and listing_refused(listing.text(), self.mount(b)),
            listing,
            evidence=listing.text(),
        )
        # A refused listing does not prove the mount is detached: B's real mount, visible to A with a restrictive mode, refuses `ls` with the stub's own `Permission denied` line (review 52177afc.1). `mountpoint` from A's session must say nothing is mounted there (the stub directory, or no path at all); the printing form, since `-q` answers only with an exit code a failed `term connect` shares.
        probe = self.shell(self.ref(a), "mountpoint %s" % shlex.quote(self.mount(b)))
        self.check(
            "V1.2",
            "A's session has no mount at B's path (mountpoint)",
            probe.rc != 0 and mount_absent(probe.text(), self.mount(b)),
            probe,
            evidence=probe.text(),
        )
        for command in (
            "chmod 0777 %s" % shlex.quote(target),
            "touch -m -d @0 %s" % shlex.quote(target),
        ):
            res = self.shell(self.ref(a), command)
            self.check(
                "V1.2",
                "A: `%s` on B's file fails (read-only, or B's mount not visible)"
                % command.split()[0],
                res.rc != 0 and shell_refused(res.text(), target),
                res,
                evidence=res.text(),
            )
        after = self.shell(self.ref(b), stat)
        self.check(
            "V1.2",
            "B's stat unchanged after A's attempts",
            after.rc == 0 and after.out.strip() == self.b_stat,
            after,
            evidence="before %s after %s" % (self.b_stat, after.out.strip()),
        )

    def v1_3_positive(self) -> None:
        a = self.tags[0]
        ref = self.ref(a)
        mnt = shlex.quote(self.mount(a))
        marker = "vmc-shm-%s" % self.run_id
        for desc, command in (
            ("write ~", "echo vmc > ~/vmc-home"),
            ("write /tmp", "echo vmc > /tmp/vmc-tmp"),
            ("write /dev/shm", "echo vmc > /dev/shm/%s" % marker),
            ("write the mount", "echo vmc > %s/vmc-mount" % mnt),
        ):
            self._positive(ref, desc, command, WRITE_ROW_ENV)
        self._positive(ref, "chmod 600 in the mount", "chmod 600 %s/vmc-mount" % mnt)
        # Both reads are the point of their rows (the session reaches its own daemon), so each names itself to the CLI's dedicated-wrapper guard (lib.raw_read_env).
        self._positive(ref, "docker ps", "docker ps", lib.raw_read_env("docker ps"))
        if self._upload_compose(ref):
            compose_ps = "cd %s && renet compose -- ps" % mnt
            self._positive(ref, "renet compose -- ps", compose_ps, lib.raw_read_env(compose_ps))
        else:
            self.record(
                "V1.3", "A: renet compose -- ps not run: no compose file in the mount", None
            )
        self._positive(
            ref,
            "git commit in the mount",
            "cd %s && rm -rf vmc-git && mkdir vmc-git && cd vmc-git && git init -q && git -c user.email=vm@check -c user.name=vmcheck commit -q --allow-empty -m vmcheck"
            % mnt,
        )
        self._editor_write(ref)

    def _positive(
        self, ref: str, desc: str, command: str, extra_env: Mapping[str, str] | None = None
    ) -> bool:
        res = self.shell(ref, command, extra_env)
        ok = res.rc == 0
        return self.check("V1.3", "A: %s" % desc, ok, res)

    def _upload_compose(self, ref: str) -> bool:
        """The minimal compose file, synced into fork A's mount root; the grand stays as it is."""
        up = self.work / "compose-up"
        up.mkdir(parents=True, exist_ok=True)
        (up / COMPOSE_FILE).write_text(COMPOSE_BODY)
        res = self.rdc("repo", "sync", "upload", ref, "--local", str(up) + "/")
        return self.check(
            "V1.3", "A: %s uploaded into the mount by sync" % COMPOSE_FILE, res.rc == 0, res
        )

    def _editor_write(self, ref: str) -> None:
        probe = self.shell(ref, VI_PROBE)
        if probe.rc == 0 and probe.out.strip():
            self._positive(ref, "vi writes ~/v", VI_WRITE)
            return
        # `command -v` exits 1 for a missing command; any other failure (an ssh drop, a refused shell) established nothing about vi (review 5a9861e8.2).
        if probe.rc != 1:
            self.check(
                "V1.3",
                "A: the vi probe answered (present or absent)",
                False,
                probe,
                "%s rc=%d; %s" % (VI_PROBE, probe.rc, self.remote_evidence(probe)),
            )
            return
        res = self.shell(ref, SED_WRITE, WRITE_ROW_ENV)
        ok = res.rc == 0
        absent = "vi absent on %s (%s rc=%d)" % (self.fleet_os or "the worker", VI_PROBE, probe.rc)
        self.check(
            "V1.3",
            "A: sed -i rewrites ~/v by temp file and rename (vi absent)",
            ok,
            res,
            absent if ok else absent + "; " + self.remote_evidence(res),
        )

    def v1_4_isolation(self) -> None:
        a, b = self.tags
        marker = "vmc-shm-%s" % self.run_id
        res = self.shell(self.ref(b), "ls /dev/shm")
        self.check(
            "V1.4",
            "B's /dev/shm does not show A's marker",
            res.rc == 0 and marker not in res.out.split(),
            res,
            evidence=res.out,
        )
        cgroup = self.shell(self.ref(a), "cat /proc/self/cgroup")
        nid = self.network_ids.get(a)
        wanted = "renet-exec-%s" % nid if nid else "renet-exec-"
        self.check(
            "V1.4",
            "A's cgroup names %s" % wanted,
            cgroup.rc == 0 and wanted in cgroup.out,
            cgroup,
            evidence=cgroup.out,
        )
        detect = self.shell(self.ref(a), "renet sandbox-exec --detect")
        for line in detect.out.splitlines():
            key, _, value = line.partition(":")
            if key.strip().lower() in ("status", "abi"):
                self.landlock[key.strip().lower()] = value.strip()
        self.check(
            "V1.4",
            "renet sandbox-exec --detect (status %s, abi %s)"
            % (self.landlock.get("status", "?"), self.landlock.get("abi", "?")),
            detect.rc == 0 and "status" in self.landlock,
            detect,
            evidence=detect.out,
        )

    def _fixture(self) -> pathlib.Path:
        up = self.work / "sync-up"
        (up / "nested" / "deeper").mkdir(parents=True, exist_ok=True)
        (up / "nested" / "deeper" / "leaf.txt").write_text("vm:check %s\n" % self.run_id)
        secret = up / "private.txt"
        secret.write_text("mode 0600\n")
        secret.chmod(0o600)
        (up / "big.bin").write_bytes(secrets.token_bytes(SYNC_BIG_BYTES))
        link = up / "link"
        if not link.is_symlink():
            link.symlink_to("nested/deeper/leaf.txt")
        return up

    @staticmethod
    def _tree_of(base: pathlib.Path) -> dict[str, str]:
        found: dict[str, str] = {}
        for path in sorted(base.rglob("*")):
            rel = path.relative_to(base).as_posix()
            if path.is_symlink():
                found[rel] = "link:" + os.readlink(path)
            elif path.is_file():
                found[rel] = hashlib.sha256(path.read_bytes()).hexdigest()
        return found

    def v1_5_sync(self) -> None:
        a = self.tags[0]
        up = self._fixture()
        down = self.work / "sync-down"
        down.mkdir(exist_ok=True)
        remote = "vmc-sync-%s" % self.run_id
        res = self.rdc(
            "repo",
            "sync",
            "upload",
            self.ref(a),
            "--local",
            str(up) + "/",
            "--remote",
            remote,
            "--verify",
        )
        if not self.check("V1.5", "sync upload --verify", res.rc == 0, res):
            return
        res = self.rdc(
            "repo", "sync", "download", self.ref(a), "--local", str(down), "--remote", remote
        )
        if not self.check("V1.5", "sync download", res.rc == 0, res):
            return
        sent, got = self._tree_of(up), self._tree_of(down)
        expected = {k: v for k, v in sent.items() if k not in SYNC_DROPPED}
        differ = sorted(k for k in set(expected) | set(got) if expected.get(k) != got.get(k))
        self.check(
            "V1.5",
            "round trip is byte-identical (%d entries; %s left out, never synced)"
            % (len(expected), ", ".join(SYNC_DROPPED)),
            not differ,
            evidence="differ: %s" % ", ".join(differ),
        )
        for name in SYNC_DROPPED:
            target = shlex.quote("%s/%s/%s" % (self.mount(a), remote, name))
            res = self.shell(self.ref(a), "test ! -L %s && test ! -e %s" % (target, target))
            self.check(
                "V1.5",
                "the %s is absent on the remote (a privileged sync carries no symlink)" % name,
                res.rc == 0,
                res,
                "" if res.rc == 0 else self.remote_evidence(res),
            )
        self._sync_ownership()

    def _owner_row(self, a: str, desc: str, rel: str, want: str) -> None:
        """One `stat -c %U:%G` of a path under fork A's mount, through `term connect`, against the owner it must have."""
        target = shlex.quote("%s/%s" % (self.mount(a), rel))
        res = self.shell(self.ref(a), "stat -c %%U:%%G -- %s" % target)
        got = res.out.strip().splitlines()[-1] if res.rc == 0 and res.out.strip() else ""
        self.say("        stat %s: %s" % (rel, got or "<none>"))
        self.check(
            "V1.5",
            "%s: %s is %s" % (desc, rel, want),
            res.rc == 0 and got == want,
            res,
            "owner %s, want %s; %s" % (got or "<none>", want, self.remote_evidence(res)),
        )

    def _sync_ownership(self) -> None:
        """Directories a sync creates on the remote belong to the universal user, and one that already exists keeps its owner (PLAN-sync-remote-file-ownership T4, T6)."""
        a = self.tags[0]
        ref = self.ref(a)
        run = self.run_id
        owned = "%s:%s" % (UNIVERSAL_USER, UNIVERSAL_USER)
        one = self.work / "own-file.txt"
        one.write_text("vm:check %s\n" % run)
        top = "vmc-newdir-%s" % run
        res = self.rdc(
            "repo",
            "sync",
            "upload",
            ref,
            "--local",
            str(one),
            "--remote-file",
            top + "/a/b/c/f.txt",
        )
        if self.check(
            "V1.5", "sync upload --remote-file into three missing levels", res.rc == 0, res
        ):
            for rel in (top, top + "/a", top + "/a/b", top + "/a/b/c"):
                self._owner_row(a, "created by --remote-file", rel, owned)
        tree = self.work / "own-dir"
        tree.mkdir(exist_ok=True)
        (tree / "d.txt").write_text("vm:check %s\n" % run)
        top = "vmc-newtree-%s" % run
        res = self.rdc(
            "repo", "sync", "upload", ref, "--local", str(tree) + "/", "--remote", top + "/a/b/c"
        )
        if self.check("V1.5", "sync upload --remote into three missing levels", res.rc == 0, res):
            for rel in (top, top + "/a", top + "/a/b", top + "/a/b/c"):
                self._owner_row(a, "created by --remote", rel, owned)
        keep = "vmc-keep-%s" % run
        made = self.probe(
            "sudo install -d -o root -g root -m 755 %s"
            % shlex.quote("%s/%s" % (self.mount(a), keep))
        )
        if not self.check(
            "V1.5",
            "a root-owned directory pre-created for the keep row",
            made.rc == 0,
            made,
            "rc=%d stderr: %s" % (made.rc, last_lines(made.err) or "<empty>"),
        ):
            return
        res = self.rdc(
            "repo", "sync", "upload", ref, "--local", str(one), "--remote-file", keep + "/g.txt"
        )
        if self.check(
            "V1.5", "sync upload --remote-file into an existing directory", res.rc == 0, res
        ):
            self._owner_row(a, "an existing directory", keep, "root:root")

    def v1_6_vscode(self) -> None:
        a = self.tags[0]
        res = self.rdc("vscode", "connect", self.ref(a), "--url-only")
        if res.rc != 0 and VSCODE_ABSENT in res.text():
            raise NotVerifiedError(
                "vscode-absent",
                "vscode connect refused before any setup: %s" % first_line(res.text()),
            )
        uri = next(
            (ln.strip() for ln in res.out.splitlines() if ln.strip().startswith(URI_PREFIX)), ""
        )
        if uri:
            self.connection = uri[len(URI_PREFIX) :].split("/", 1)[0]
        if not self.check(
            "V1.6",
            "vscode connect --url-only prints a remote URI",
            res.rc == 0 and bool(self.connection),
            res,
            evidence=uri,
        ):
            return
        server = self.shell(self.ref(a), "test -d %s/.vscode-server" % shlex.quote(self.mount(a)))
        self.check("V1.6", "%s/.vscode-server exists" % self.mount(a), server.rc == 0, server)

    def v1_7_sftp(self) -> None:
        if not self.connection:
            self.record("V1.7", "sftp not run: V1.6 wrote no ssh alias", None)
            return
        config = self._sftp_config()
        if config is None:
            return
        a, b = self.tags
        payload = self.work / "sftp-payload.txt"
        payload.write_text("vm:check sftp %s\n" % self.run_id)
        own = "%s/vmc-sftp" % self.mount(a)
        other_dir = self.mount(b)
        legs = (
            ("put into A's mount succeeds", "put %s %s" % (payload, own), True),
            ("put into B's mount is refused", "put %s %s/vmc-sftp" % (payload, other_dir), False),
            (
                "chmod on B's %s is refused" % GUARDED_FILE,
                "chmod 777 %s/%s" % (other_dir, GUARDED_FILE),
                False,
            ),
        )
        for index, (desc, line, allowed) in enumerate(legs):
            batch = self.work / ("sftp-%d.batch" % index)
            batch.write_text(line + "\n")
            res = self.host.run(
                [*SFTP_BATCH, "-F", str(config), "-b", str(batch), self.connection],
                env=self.environ,
                timeout=120,
            )
            ok = res.rc == 0 if allowed else res.rc != 0 and sftp_refused(res.text(), other_dir)
            self.check("V1.7", "sftp: %s" % desc, ok, res, evidence=res.text())
        after = self.shell(
            self.ref(b), "stat -c '%%a %%Y' %s" % shlex.quote("%s/%s" % (other_dir, GUARDED_FILE))
        )
        self.check(
            "V1.7",
            "B's stat unchanged after the sftp legs",
            after.rc == 0 and after.out.strip() == self.b_stat,
            after,
            evidence="before %s after %s" % (self.b_stat, after.out.strip()),
        )

    def u1_converge(self) -> None:
        """U1: a renet upgrade converges pre-isolation daemons onto the per-network layout (the cross-repo reach the flat layout allowed is asserted by drill I1, not here). The whole step lives in `upgrade_converge.run`, which drives this run's own `./rdc.sh` helpers and ssh probe; a defect it finds is a FAIL row, never papered over."""
        self.u1_fn(self)

    def _sftp_config(self) -> pathlib.Path | None:
        """An ssh config holding only the alias block `vscode connect` wrote, with Windows drive paths spelled for WSL and the identity copied to a 0600 file (a key under /mnt/c reads as 0777, which ssh refuses). None after a failed row when no block or no identity can be read."""
        drive_root = self.host.drive_root()
        searched = self.host.alias_configs(self.environ)
        source: pathlib.Path | None = None
        block: list[str] | None = None
        for path in searched:
            try:
                block = alias_block(path.read_text(errors="replace"), self.connection)
            except OSError:
                continue
            if block is not None:
                source = path
                break
        if source is None or block is None:
            self.check(
                "V1.7",
                "the alias %s is in a %s vscode connect wrote" % (self.connection, ALIAS_CONFIG),
                False,
                evidence="searched %s" % (", ".join(map(str, searched)) or "<no candidate>"),
            )
            return None
        lines = ["Host %s" % self.connection]
        for line in block:
            key, _, value = line.partition(" ")
            if key.lower() == "identityfile":
                identity = pathlib.Path(drive_path(value, drive_root))
                copy = self.work / "sftp_identity"
                try:
                    key_bytes = identity.read_bytes()
                except OSError as exc:
                    self.check(
                        "V1.7",
                        "the alias's identity is readable",
                        False,
                        evidence="%s (from %s): %s" % (identity, source, exc),
                    )
                    return None
                try:
                    # Created 0600 and exclusively, never widened then narrowed: a umask-mode copy of a private key is readable by other local users until a chmod, and an existing file would keep its own mode through O_CREAT (review 5a9861e8.3, f434e6dc.4).
                    copy.unlink(missing_ok=True)
                    fd = os.open(copy, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
                    with os.fdopen(fd, "wb") as out:
                        out.write(key_bytes)
                except OSError as exc:
                    self.check(
                        "V1.7",
                        "the alias's identity is copied into the work directory",
                        False,
                        evidence="%s: %s" % (copy, exc),
                    )
                    return None
                value = str(copy)
            elif key.lower() == "userknownhostsfile":
                value = drive_path(value, drive_root)
                value = '"%s"' % value if " " in value else value
            lines.append("  %s %s" % (key, value.strip()))
        config = self.work / "ssh_config"
        config.write_text("\n".join(lines) + "\n")
        config.chmod(0o600)
        self.check(
            "V1.7",
            "ssh config for %s built from %s" % (self.connection, source),
            True,
            evidence="%d directive(s)" % len(block),
        )
        return config

    # ------------------------------------------------------------------ T

    def _install_signals(self) -> dict[int, Any]:
        def handler(signum: int, _frame: object) -> None:
            raise RunInterruptedError("signal %s" % signal.Signals(signum).name)

        previous: dict[int, Any] = {}
        for sig in (signal.SIGINT, signal.SIGTERM):
            with contextlib.suppress(ValueError):
                previous[sig] = signal.signal(sig, handler)
        return previous

    def _quiet_signals(self) -> None:
        """During teardown a second Ctrl-C must not abandon the forks: it is noted and ignored."""

        def handler(signum: int, _frame: object) -> None:
            log.warn(
                "%s during teardown: ignored until the forks are deleted"
                % signal.Signals(signum).name
            )

        for sig in (signal.SIGINT, signal.SIGTERM):
            with contextlib.suppress(ValueError):
                signal.signal(sig, handler)

    @staticmethod
    def _restore_signals(previous: dict[int, Any]) -> None:
        for sig, old in previous.items():
            with contextlib.suppress(ValueError, TypeError):
                signal.signal(sig, old)

    def _teardown(self) -> None:
        self.a1_stop()
        leftovers: list[str] = list(self.sweep_leftovers)
        try:
            try:
                leftovers.extend(self._teardown_steps())
            except CRASHES as exc:
                leftovers.append("teardown crashed: %s: %s" % (type(exc).__name__, exc))
            finally:
                # The account server an external leg left running is stopped even when the steps above crashed: it holds the tree past the run.
                try:
                    leftovers.extend(self._stop_leg_servers())
                except CRASHES as exc:
                    leftovers.append(
                        "account server stop crashed: %s: %s" % (type(exc).__name__, exc)
                    )
        finally:
            self.lock.release()
            self.locked = False
        # Scrubbed once here, where every leftover leaves for the receipt and the output: a delete's error, a revival's exception or a crash can each echo the token or the per-run password.
        leftovers = [self.scrub(x) for x in leftovers]
        self.leftovers = leftovers
        if (
            not self.forks
            and not self.fleet_started
            and not self.connection
            and not self.leg_servers_stopped
            and not leftovers
        ):
            self.record("T", "nothing to tear down (no fork created, no fleet started)", True)
        elif leftovers:
            self.record(
                "T",
                "teardown left %d item(s)" % len(leftovers),
                False,
                evidence=", ".join(leftovers),
            )
        else:
            self.record("T", "teardown clean", True)

    def _watch_leg_server(self, env: Mapping[str, str]) -> None:
        """Before the first external leg runs, note the account-server pid file it would write (`${RUNNER_TEMP:-/tmp}/LEG_SERVER_PID_FILE` in the leg's own environment, start_account's rule) and the text it holds now, so T can tell a server this run started from one an earlier run recorded."""
        if self.leg_server_watch is not None:
            return
        path = pathlib.Path(env.get("RUNNER_TEMP") or "/tmp") / LEG_SERVER_PID_FILE
        try:
            before = path.read_text().strip()
        except OSError:
            before = ""
        self.leg_server_watch = (path, before)

    def _stop_leg_servers(self) -> list[str]:
        """T: stop the account server an external leg left running, the leftover lines. Only a pid the watched file came to name during this run, whose process still runs from inside this run's root, is stopped (its whole process group, `Host.stop_process_group`): a pid file written by another run or a reused pid is never signalled. Runs on every exit path, an interrupted leg included, since T runs in `finally`."""
        if self.leg_server_watch is None:
            return []
        path, before = self.leg_server_watch
        try:
            now = path.read_text().strip()
        except OSError:
            return []
        if not now.isdigit() or now == before:
            return []
        pid = int(now)
        cwd = self.host.process_cwd(pid)
        if cwd is None:
            return []
        root = str(self.root.resolve())
        if cwd != root and not cwd.startswith(root + os.sep):
            self.say(
                "        teardown: %s names pid %d, which runs from %s, outside %s; not this run's, left alone"
                % (path, pid, cwd, root)
            )
            return []
        why = self.host.stop_process_group(pid)
        if why:
            return ["account server pid %d an external leg started (%s)" % (pid, why)]
        self.say(
            "        teardown: stopped the account server an external leg left running (pid %d, recorded in %s)"
            % (pid, path)
        )
        self.leg_servers_stopped.append(pid)
        return []

    def _revive_gateway_for_teardown(self) -> str | None:
        """Bring the dev gateway back when teardown needs it and it is gone; a leftover note when that fails, else None.

        A stopped run can lose the gateway it started detached: the harness kills by process tree, the `run.sh account dev` wrapper then removes `.account-state`, and every `repo delete` under RDC_DEV=1 fails "no running dev gateway recorded" (2026-10-21, forks vmc-10210020-1b0ebe-a/-b left behind). A restart rotates the dev passwords and may move the port, so the token is minted again on the same host rather than trusted.
        """
        if not (self.dev_config and self.forks) or self.account.gateway_healthy():
            return None
        record_path, log_path = self._gateway_paths()
        try:
            self.account.restart(log_path)
            # The same rule as A0's start (`gateway_outlives_run`): in a proof tree outside the proof cycle the revived gateway stops with the run, never detached to hold the tree after it.
            if gateway_outlives_run(self.root, self.environ):
                self.account.detach()
            else:
                self.account.own()
            digest = self.account_digest_fn(self.root)
            if digest is not None:
                self._write_gateway_record(record_path, self.account.gateway_state(), digest)
            self._mint_on(self.mint_host or "localhost")
        except (
            NotVerifiedError,
            lib.GatewayError,
            OSError,
            RuntimeError,
            subprocess.SubprocessError,
        ) as exc:
            return "dev gateway gone before teardown and not revived (%s)" % exc
        self.say(
            "        teardown: the dev gateway was gone, so it was restarted and the token re-minted before the deletes"
        )
        return None

    def _teardown_steps(self) -> list[str]:
        leftovers: list[str] = list(self.release_leftovers)
        leftovers.extend(self._release_forks())
        self._purge_archived_parent()
        if self.fleet_mode == COLD and self.fleet_started:
            res = self.rdc(*ops_argv("down"), refuse=False, timeout=600)
            if res.rc != 0:
                leftovers.append("cold fleet still up (ops down rc=%d)" % res.rc)
        return leftovers

    def _purge_archived_parent(self) -> None:
        """Purge the archived records of the grand that this run made, each by its guid, so the archive of the config does not grow by one with every rebuilt fleet. The CLI allows an agent that for a record of a test config alone (an ops VM, a test account server); a refusal is said and is no leftover, since the record holds nothing on the worker."""
        if not self.archived_parent:
            return
        since = _iso(self.started_at)[:19]
        listed = self.rdc("repo", "admin", "archive", "list", "-o", "json", refuse=False)
        for entry in _data_list(listed.out):
            is_ours = str(entry.get("deletedAt") or "")[:19] >= since
            guid = str(entry.get("guid") or "")
            if entry.get("name") != self.opts.parent or not is_ours or not guid:
                continue
            res = self.rdc("repo", "admin", "archive", "purge", guid, "-y", refuse=False)
            if res.rc != 0:
                self.say(
                    "        the archived record %s of %s stays in the config: %s"
                    % (guid, self.opts.parent, rdc_failure(res))
                )

    def _release_forks(self) -> list[str]:
        """Tear down this run's VS Code connection and forks and purge the forks' licence state; the leftover lines. Runs once: ahead of the external legs, or in T."""
        if self.forks_released:
            return []
        self.forks_released = True
        leftovers: list[str] = []
        revive_failure = self._revive_gateway_for_teardown()
        if revive_failure:
            leftovers.append(revive_failure)
        if self.connection:
            res = self.rdc("vscode", "cleanup", "-c", self.connection, refuse=False)
            if res.rc != 0:
                leftovers.append("vscode connection %s (cleanup rc=%d)" % (self.connection, res.rc))
        if self.winclient:
            leftovers.extend(self.winclient.teardown())
        delete_errors: dict[str, str] = {}
        for fork in self.forks:
            res = self.rdc("repo", "delete", self.ref(fork["tag"]), "-y", refuse=False)
            fork["deleted"] = res.rc == 0
            if res.rc != 0:
                # The delete's own answer, so a leftover says why it stayed (2026-10-15: a teardown left both forks and the receipt named neither cause).
                delete_errors[self.ref(fork["tag"])] = "delete rc=%d: %s" % (
                    res.rc,
                    rdc_failure(res),
                )
        if self.forks:
            res, entries = self.repo_list()
            names = {str(e.get("name", "")) for e in entries}
            if res.rc != 0:
                # The delete's own error rides along when the list cannot confirm it (review a6e93fb9.1): an unreadable list must not hide why a delete failed.
                leftovers.extend(
                    "fork %s (repo list unreadable%s)"
                    % (
                        self.ref(f["tag"]),
                        "; " + delete_errors[self.ref(f["tag"])]
                        if self.ref(f["tag"]) in delete_errors
                        else "",
                    )
                    for f in self.forks
                )
            for fork in self.forks:
                if self.ref(fork["tag"]) in names:
                    fork["deleted"] = False
                    why = delete_errors.get(self.ref(fork["tag"]), "delete rc=0, still listed")
                    leftovers.append("fork %s (%s)" % (self.ref(fork["tag"]), why))
                elif res.rc == 0:
                    fork["deleted"] = True
            gone = [str(f.get("guid") or "") for f in self.forks if f.get("deleted")]
            leftover = self.purge_licences(gone, "this run's forks")
            if leftover:
                leftovers.append(leftover)
        return leftovers

    # ------------------------------------------------------------------ summary and receipt

    def phase_ran(self, side: str) -> bool:
        """True only when every step of the phase recorded a row and every such row is ok."""
        return phase_ran_in(self.steps, side)

    def _finish(self) -> int:
        for side in trigger.SIDES:
            self.phases[side]["ran"] = self.phase_ran(side)
        status, reason = verdict(
            self.assertions, self.failures, self.reason, self.leftovers, self.phases
        )
        if not self.opts.only:
            self.area_results = judge_areas(
                self.areas,
                self.steps,
                lambda _receipt: self.receipt_fn(self.root, self.tree),
                self.ips if self.fleet_mode else None,
                self.deferred,
            )
            short = area_shortfall(self.area_results)
            if short and status == receipt_mod.VERIFIED:
                # The phases passed, but a touched area's own proof did not run: VERIFIED would claim an area nothing exercised.
                status, reason = (
                    receipt_mod.NOT_VERIFIED,
                    {
                        "class": "area-not-verified",
                        "detail": "%d area leg(s) not proven: %s" % (len(short), "; ".join(short)),
                    },
                )
        if self.opts.only and status == receipt_mod.VERIFIED:
            # An `--only` run judged just the named steps, so it can never stand for the whole check: it is NOT_VERIFIED and writes a run record, never receipt.json, so the push guard never admits it.
            status, reason = (
                receipt_mod.NOT_VERIFIED,
                {
                    "class": "only-partial",
                    "detail": "a --only %s run judges just the named steps, not the whole check"
                    % ", ".join(sorted(self.opts.only)),
                },
            )
        path: pathlib.Path | None = None
        record: dict[str, Any] | None = None
        narrowed: tuple[str, dict[str, Any]] | None = None
        if self.tree and self.inputs and not (self.lock_lost or self.opts.only):
            narrowed = self._narrowed_outcome(status, reason)
        if self.tree and self.inputs and (self.lock_lost or self.opts.only):
            # A lock loser's or an `--only` run's record is for the record only: the holder's receipt.json and tree archive stay as they are. An `--only` run that held the lock may then merge into the FAILED receipt of its tree (`_merge_into_failed`), under the rules of `vm_tier.merge_refusal`.
            fresh = not self.run_dir().is_dir()
            self.run_dir().mkdir(parents=True, exist_ok=True)
            if fresh:
                self._prune_runs()
            record = self._receipt(status, reason)
            path = receipt_mod.write_run_record(self.root, record)
        elif narrowed is not None and narrowed[0] == NARROWED_KEEP:
            # A `--sides` run never replaces a same-tree VERIFIED archive that ran a side it did not: its record goes to runs/ only, and the fuller receipt stays where the guard reads it.
            record = narrowed[1]
            path = receipt_mod.write_run_record(self.root, record)
        elif self.tree and self.inputs:
            # A narrowed pair (`vm_tier.pair`) is written, filed and downgraded exactly as a full run's receipt is.
            written = narrowed[1] if narrowed is not None else self._receipt(status, reason)
            path = receipt_mod.write(self.root, written)
            if not self._publish_pinned():
                status, reason = self._unfiled(status, reason)
                if status != written["status"]:
                    # The receipt on disk must carry the downgrade, or it contradicts the exit code (review ef59d037.2).
                    path = receipt_mod.write(
                        self.root, {**written, "status": status, "reason": reason}
                    )
        else:
            log.error("HEAD^{tree} or the inputs digest is unreadable, so no receipt was written")
            if status == receipt_mod.VERIFIED:
                # A VERIFIED line with no receipt behind it would claim a proof nothing can back.
                status, reason = (
                    receipt_mod.NOT_VERIFIED,
                    {
                        "class": "no-receipt",
                        "detail": "HEAD^{tree} or the inputs digest is unreadable, so no receipt could be written",
                    },
                )
        # A merge is tried before the summary: when it succeeds, its line is this run's verdict, and the narrowed run's own NOT_VERIFIED summary would contradict it (review 3dd946ff.2). A refused merge leaves the run's summary as the verdict.
        if record is not None and self.opts.only and not self.lock_lost:
            merged = self._merge_into_failed(record)
            if merged is not None:
                return EXIT_CODES[merged]
        self._summary(status, reason, path)
        return EXIT_CODES[status]

    def _narrowed_outcome(
        self, status: str, reason: dict[str, str] | None
    ) -> tuple[str, dict[str, Any]] | None:
        """For a `--sides` run whose receipt may not replace the archive of its tree (here, or in the main checkout on a pinned run; `vm_tier.narrowed_replace_refusal`): `(NARROWED_PAIR, receipt)` when every archive that refuses is the same VERIFIED narrowed run of the other side at the same commit, so the two are one full proof (`vm_tier.pair`, A NARROWED PAIR), else `(NARROWED_KEEP, this run's record)` for runs/ only, after saying why. None when nothing refuses, so the run writes its own receipt."""
        if not self.opts.sides:
            return None
        record = self._receipt(status, reason)
        kept: list[tuple[str, dict[str, Any]]] = []
        for root in (self.root, self.publish_root):
            if root is None:
                continue
            existing = receipt_mod.read_archive(root, self.tree)
            why = receipt_mod.narrowed_replace_refusal(existing, record)
            if why and existing is not None:
                kept.append((why, existing))
        if not kept:
            return None
        why, partner = kept[0]
        refusal = receipt_mod.pair_refusal(partner, record)
        if refusal is None and any(e.get("runId") != partner.get("runId") for _w, e in kept[1:]):
            refusal = "the archives here and in the main checkout are different runs"
        if refusal is None:
            self.say(
                "vm:check: run %s and this run are one full proof of %s (the %s phase there, the %s phase here); one paired receipt replaces the archive"
                % (
                    partner.get("runId"),
                    str(self.head)[:12],
                    " and ".join(sorted(receipt_mod.ran_sides(partner))),
                    " and ".join(sorted(receipt_mod.ran_sides(record))),
                )
            )
            return NARROWED_PAIR, receipt_mod.pair(partner, record)
        self.say(
            "vm:check: %s; it does not pair with this run (%s), so this run's record goes to runs/ only"
            % (why, refusal)
        )
        fresh = not self.run_dir().is_dir()
        self.run_dir().mkdir(parents=True, exist_ok=True)
        if fresh:
            self._prune_runs()
        return NARROWED_KEEP, record

    def _merge_into_failed(self, run: dict[str, Any]) -> str | None:
        """V1 of agent/plans/PLAN-vmcheck-incremental.md: merge this `--only` run's record into the FAILED receipt archived for the same tree (or the NOT_VERIFIED one whose only shortfall is external legs left not-verified by infrastructure, `leg_merge_refusal`, or the VERIFIED one whose legs it deferred under `vm_legs=github`, which then defers them no longer), then judge the merged ledger with the verdict, phases and area legs a full run uses. Writes the merged receipt and returns its status when it is VERIFIED or still FAILED; returns None, writing nothing, when `vm_tier.merge_refusal` (or `leg_merge_refusal`) refuses or the merged ledger would be NOT_VERIFIED (a step the FAILED run never reached, an area leg it never ran)."""
        base = receipt_mod.read_archive(self.root, self.tree)
        if base is None:
            self.say(
                "  --only merge: no receipt is archived for tree %s, so nothing takes this run"
                % self.tree[:12]
            )
            return None
        # A NOT_VERIFIED base is taken only when its one shortfall is external legs left not-verified by infrastructure (`leg_merge_refusal`); a FAILED base keeps `vm_tier.merge_refusal`.
        if base.get("status") == receipt_mod.NOT_VERIFIED:
            refusal = leg_merge_refusal(base, run)
        else:
            refusal = receipt_mod.merge_refusal(base, run)
        if refusal is not None:
            self.say("  --only merge refused: %s" % refusal)
            return None
        areas = list((base.get("trigger") or {}).get("areas") or [])
        unknown = [a for a in areas if a not in trigger.AREAS]
        if unknown:
            self.say(
                "  --only merge refused: the %s receipt names areas this map does not know (%s); run the whole check"
                % (base.get("status"), ", ".join(map(str, unknown)))
            )
            return None
        steps = receipt_mod.merge_steps(base["steps"], run["steps"], frozenset(run["only"]))
        phases = {
            side: {
                "required": bool((base["phases"].get(side) or {}).get("required")),
                "ran": phase_ran_in(steps, side),
            }
            for side in trigger.SIDES
        }
        failures = [
            "%s: %s (%s)" % (r.get("id"), r.get("desc", ""), r.get("evidence", ""))
            for r in steps
            if r.get("verdict") == "FAIL"
        ]
        assertions = sum(1 for r in steps if r.get("verdict") in ("ok", "FAIL"))
        status, reason = verdict(assertions, failures, None, [], phases)
        fleet = base.get("fleet") or {}
        # A leg this run proved here is deferred no longer.
        still = [
            e
            for e in receipt_mod.deferred_legs(base)
            if EXTERNAL_ROW + str(e["leg"]) not in run["only"]
        ]
        results = judge_areas(
            frozenset(areas),
            steps,
            lambda _receipt: self.receipt_fn(self.root, self.tree),
            list(fleet.get("ips") or []) if fleet.get("mode") else None,
            still,
        )
        short = area_shortfall(results)
        if short and status == receipt_mod.VERIFIED:
            status, reason = (
                receipt_mod.NOT_VERIFIED,
                {
                    "class": "area-not-verified",
                    "detail": "%d area leg(s) not proven: %s" % (len(short), "; ".join(short)),
                },
            )
        if status == receipt_mod.NOT_VERIFIED:
            self.say(
                "  --only merge not written: the merged ledger would be NOT_VERIFIED (%s: %s); the %s receipt of tree %s stays, so run the whole check"
                % (
                    reason["class"] if reason else "?",
                    reason["detail"] if reason else "",
                    base.get("status"),
                    self.tree[:12],
                )
            )
            return None
        merged = {
            **base,
            "status": status,
            "reason": reason,
            "steps": steps,
            "phases": phases,
            "areas": results,
            "merged": [*(base.get("merged") or []), receipt_mod.merge_entry(run)],
        }
        if isinstance(base.get(receipt_mod.VM_LEGS), dict):
            merged[receipt_mod.VM_LEGS] = {**base[receipt_mod.VM_LEGS], "deferred": still}
        # A leg this run judged (`a1_judge` under `--only A1.x`) replaces the base's record of it; `legs.A1.receipt` names the steps it covers.
        legs = {**(base.get("legs") or {}), **(run.get("legs") or {})}
        if legs:
            merged["legs"] = legs
        path = receipt_mod.write(self.root, merged)
        if not self._publish_pinned():
            status, reason = self._unfiled(status, reason)
            if status != merged["status"]:
                # A NOT_VERIFIED receipt carries no merged steps, so the FAILED receipt this run started from is restored: the disk never reads VERIFIED for a run that exits NOT_VERIFIED (review ef59d037.3).
                path = receipt_mod.write(self.root, base)
        self.say(
            "  --only %s merged into the %s receipt of tree %s (run %s): now %s%s"
            % (
                ", ".join(sorted(run["only"])),
                base.get("status"),
                self.tree[:12],
                base.get("runId"),
                status,
                "" if reason is None else " (%s)" % reason["detail"],
            )
        )
        self.say(
            "  receipt: %s"
            % (path.relative_to(self.root) if path.is_relative_to(self.root) else path)
        )
        return status

    def _receipt(self, status: str, reason: dict[str, str] | None) -> dict[str, Any]:
        finished = self.host.now()
        surfaces = sorted(
            set().union(
                *(
                    trigger.MAP.phases[side]
                    for side, phase in self.phases.items()
                    if phase["required"]
                )
            )
        )
        renet = {
            "built": self.renet["built"],
            "modified": self.renet["modified"],
            "sha256": trigger.sha256_file(self.renet_bin),
            "deployed": self.renet["deployed"],
        }
        return {
            "tier": receipt_mod.TIER,
            "schema": receipt_mod.SCHEMA,
            "status": status,
            "reason": reason,
            "tree": self.tree,
            "head": self.head,
            "dirty": self.dirty_fn(self.root, surfaces),
            "inputs": self.inputs,
            # Absent when `surfaces.inputs_by` is not there or gave nothing (None or an empty map): a receipt without `inputsBy` is judged whole-tier (D2).
            **({"inputsBy": self.inputs_by} if self.inputs_by else {}),
            **({receipt_mod.PRODUCT_BY: self.product_by} if self.product_by else {}),
            "surfaces": surfaces,
            "submodules": {
                trigger.RENET_SUBMODULE: {
                    "pointer": self.renet["pointer"],
                    "checkout": self.renet["checkout"],
                    "modified": self.renet_modified_fn(self.root),
                },
                trigger.ACCOUNT_SUBMODULE: {
                    k: self.account_info[k] for k in ("pointer", "checkout", "modified")
                },
            },
            "renet": renet,
            "trigger": dict(self.trigger_info),
            "phases": {side: dict(phase) for side, phase in self.phases.items()},
            "areas": {
                name: {"legs": [dict(leg) for leg in entry["legs"]]}
                for name, entry in self.area_results.items()
            },
            "gateway": dict(self.account_info["gateway"]),
            "fleet": {
                "mode": self.fleet_mode or None,
                "os": self.fleet_os or None,
                "ips": list(self.ips),
                "landlock": dict(self.landlock),
            },
            "forks": [dict(f) for f in self.forks],
            "steps": [dict(s) for s in self.steps],
            "teardown": {"ok": not self.leftovers, "leftovers": list(self.leftovers)},
            "runId": self.run_id,
            "runDir": (
                str(self.run_dir().relative_to(self.root))
                if self.run_id and self.run_dir().is_dir()
                else None
            ),
            # The steps an `--only` run named, which `vm_tier.merge_refusal` reads; absent on a full run.
            # An external leg is named by its leg id and recorded by its row id (`X.<leg>`), the id a merge matches against the FAILED receipt's rows.
            **(
                {
                    "only": sorted(
                        EXTERNAL_ROW + s if s in only_leg_ids() else s for s in self.opts.only
                    )
                }
                if self.opts.only
                else {}
            ),
            # How the A1 leg (`a1_judge`) and the renet leg (`renet_reuse`) were proven; absent when the run reached neither.
            **({"legs": {k: dict(v) for k, v in self.legs.items()}} if self.legs else {}),
            # Where the external legs were proven (module docstring, VM_LEGS); an `--only` run names its legs and defers none.
            receipt_mod.VM_LEGS: {
                "mode": self.vm_legs,
                "deferred": [dict(e) for e in self.deferred],
                "compared": [dict(e) for e in self.compared],
            },
            "startedAt": _iso(self.started_at),
            "finishedAt": _iso(finished),
            "wallMs": int((self.host.monotonic() - self.started_mono) * 1000),
        }

    def _summary(
        self, status: str, reason: dict[str, str] | None, path: pathlib.Path | None
    ) -> None:
        self.say("\n=== %s summary ===" % NAME)
        self.say("  %-5s %-6s %s" % ("##", "RESULT", "STEP"))
        for row in self.steps:
            self.say("  %-5s %-6s %s" % (row["id"], row["verdict"], row["desc"]))
        if not any(r["id"].startswith("A") for r in self.steps):
            self.say("  %-5s %-6s %s" % ("--", "skip", "A1-A2 not run"))
        if not any(r["id"].startswith("V") for r in self.steps):
            self.say("  %-5s %-6s %s" % ("--", "skip", "V1.1-V1.7 not run"))
        self.say(
            "  %d assertion(s), %d failed; phases: %s"
            % (
                self.assertions,
                len(self.failures),
                ", ".join(
                    "%s %s"
                    % (
                        side,
                        ("ran" if phase["ran"] else "NOT RUN")
                        if phase["required"]
                        else "not required",
                    )
                    for side, phase in sorted(self.phases.items())
                ),
            )
        )
        for name, entry in self.area_results.items():
            for leg in entry["legs"]:
                self.say("  area %s/%s %s: %s" % (name, leg["id"], leg["status"], leg["detail"]))
        gateway = self.account_info["gateway"]
        if gateway["mode"]:
            self.say(
                "  dev gateway: %s on port %s, left running for the next run"
                % (gateway["mode"], gateway["port"])
            )
        if status == receipt_mod.VERIFIED:
            self.say("  vm:check VERIFIED")
        elif reason is not None:
            label = "FAILED" if status == receipt_mod.FAILED else "NOT VERIFIED"
            self.say("  vm:check %s (%s): %s" % (label, reason["class"], reason["detail"]))
            if status == receipt_mod.NOT_VERIFIED:
                # Teardown runs after the assertions, so a run that only failed to clean up did judge the VMs.
                judged = (
                    "%d assertion(s) ran, and the run still does not count" % self.assertions
                    if self.assertions
                    else "Nothing on the VMs was judged"
                )
                self.say("  %s. The push guard treats this tree as NOT verified." % judged)
        if path is not None:
            self.say(
                "  receipt: %s (status %s, tree %s, renet %s)"
                % (
                    path.relative_to(self.root) if path.is_relative_to(self.root) else path,
                    status,
                    self.tree[:12],
                    str(self.renet.get("built") or "")[:12] or "<none>",
                )
            )
            if self.lock_lost:
                self.say(
                    "  this run never held the fleet lock, so %s and the tree archives were left as they were"
                    % receipt_mod.LATEST
                )


# --------------------------------------------------------------------------- dry run


def plan_lines(changed: trigger.Changed | None, sides: Collection[str]) -> list[str]:
    """The run a change would get, as lines: the phases and their steps, then each touched area with every leg (what vm:check runs, judges, or reports NOT_VERIFIED with its fleet and commands), its suites and its CI jobs. `changed` None is a run with no diff read."""
    lines: list[str] = []
    areas = changed.areas if changed is not None else frozenset()
    lines.append("  always: %s" % ", ".join(INFRA_STEPS))
    for side in trigger.SIDES:
        state = "required" if side in sides else "not required"
        lines.append("  phase %s %s: %s" % (side, state, ", ".join(PHASE_STEPS[side])))
    if changed is not None and changed.unmapped:
        lines.append(
            "  %d renet path(s) in no area (base battery alone): %s"
            % (len(changed.unmapped), ", ".join(changed.unmapped[:5]))
        )
    extra = sorted(area_steps(areas) - {s for side in sides for s in PHASE_STEPS[side]})
    if extra:
        lines.append("  area steps run beyond the required phases: %s" % ", ".join(extra))
    owed: list[str] = []
    for name in trigger.AREAS:
        if name not in areas:
            continue
        area = trigger.MAP.areas[name]
        lines.append("  area %s: %s" % (name, area.what))
        for leg in area.legs:
            if leg.kind == trigger.LEG_VMCHECK:
                lines.append(
                    "    leg %s RUNS steps %s: %s" % (leg.id, ", ".join(leg.steps), leg.what)
                )
            elif leg.kind == trigger.LEG_RECEIPT:
                lines.append(
                    "    leg %s JUDGES the %s receipt (%s); produce it with: %s"
                    % (leg.id, leg.receipt, leg.what, " && ".join(leg.cmd))
                )
                owed.append(
                    "%s/%s (unless the %s receipt admits the tree)" % (name, leg.id, leg.receipt)
                )
            elif fleet_up_plan(trigger.MAP.fleets[leg.fleet]) is not None:
                lines.append(
                    "    leg %s RUNS after the base battery on its own fleet: %s; %s"
                    % (leg.id, leg.what, external_detail(leg, None))
                )
            else:
                lines.append(
                    "    leg %s CANNOT RUN here (fleet %s's up recipe is not machine-runnable),"
                    " reported NOT_VERIFIED: %s; %s"
                    % (leg.id, leg.fleet, leg.what, external_detail(leg, None))
                )
                owed.append("%s/%s" % (name, leg.id))
        lines.extend("    suite %s" % suite for suite in area.suites)
        lines.append("    ci jobs: %s" % ", ".join(area.ci_jobs))
    lines.append(
        "  areas: %s; best verdict: %s"
        % (
            ", ".join(a for a in trigger.AREAS if a in areas) or "none",
            "VERIFIED" if not owed else "NOT_VERIFIED area-not-verified, owed %s" % "; ".join(owed),
        )
    )
    return lines


def with_verified_base(
    root: pathlib.Path,
    git: Callable[[Sequence[str]], str | None],
    base: trigger.BaseResolution,
    tip: str = "HEAD",
) -> tuple[trigger.BaseResolution, tuple[str, str] | None]:
    """V2 of agent/plans/PLAN-vmcheck-incremental.md: the base `--changed` diffs against when no `--base` is given. That is the newest commit in `base.merge_base..HEAD` whose own receipt the push guard admits (`surfaces.newest_verified_base` with `vm_tier.verified_base_admits`), so a batch after a VERIFIED run selects only what changed since it; with no such commit, `base` itself. The second value is that (commit, tree), which the receipt records as `trigger.verifiedBase`: the guard admits a side this run skips only through it (`vm_tier.admit`'s chain)."""
    if base.merge_base is None:
        return base, None
    verified = trigger.newest_verified_base(
        git, base.merge_base, receipt_mod.verified_base_admits(root, base.merge_base), tip=tip
    )
    if verified is None:
        return base, None
    return (
        trigger.BaseResolution(
            verified[0],
            "the newest VERIFIED receipt on the branch, tree %s" % verified[1][:12],
            verified[0],
            base.tried,
            base.warnings,
        ),
        verified,
    )


def dry_run(root: pathlib.Path, opts: Options, out=None) -> int:
    """`--dry-run`: print what the run would prove and touch nothing (no lock, no fleet, no gateway, no receipt). Exit 0 when the plan was read; 2 when the diff could not be read at all, since a plan over an unreadable change would be a guess."""
    stream = out if out is not None else sys.stdout

    def say(text: str) -> None:
        print(text, file=stream)

    say("=== %s --dry-run (nothing runs: no lock, no fleet, no gateway, no receipt) ===" % NAME)
    changed: trigger.Changed | None
    if opts.paths:
        changed = trigger.changed_from_paths(opts.paths)
        say("vm:check: --paths %d given, %d trigger path(s)" % (len(opts.paths), len(changed.hits)))
    else:
        git = trigger.make_git(root)
        if not is_repo_root(root):
            say("vm:check: %s is not a git repository root, so no change can be read" % root)
            return 2
        branch = git(["rev-parse", "--abbrev-ref", "HEAD"])
        if opts.base:
            commit = git(["rev-parse", "--verify", "--quiet", f"{opts.base}^{{commit}}"])
            if not commit:
                raise SystemExit(
                    "vm:check: --base %s names no commit in this repository" % opts.base
                )
            base = trigger.BaseResolution(opts.base, "--base", commit, (opts.base,), ())
        else:
            base = trigger.push_base(git, branch if branch and branch != "HEAD" else None)
            if opts.changed and base.merge_base is not None:
                base, _verified = with_verified_base(root, git, base)
        if base.merge_base is None:
            say(
                "vm:check: no push base resolved (tried %s): both phases and every area"
                % ", ".join(base.tried)
            )
            changed = trigger.Changed(
                hits=(), sides=frozenset(trigger.SIDES), areas=frozenset(trigger.AREAS)
            )
        else:
            changed = trigger.changed_paths(root, base.merge_base, "worktree")
            say(
                "vm:check: %d trigger path(s) changed since %s (via %s)"
                % (len(changed.hits) + len(changed.unknown), base.ref, base.via)
            )
    for hit in changed.hits[:20]:
        say("  %s" % hit)
    if len(changed.hits) > 20:
        say("  ... and %d more" % (len(changed.hits) - 20))
    for unknown in changed.unknown:
        say("  unknown %s" % unknown)
    if (opts.changed or opts.paths) and not changed.touched:
        say(
            "vm:check: no trigger path changed; a real run would verify nothing and write no receipt"
        )
        return 0
    if opts.changed or opts.paths:
        sides = set(changed.sides) or set(trigger.SIDES)
    else:
        sides = set(trigger.SIDES)
        say("vm:check: no --changed, so both phases are required")
    for line in plan_lines(changed, sides):
        say(line)
    return 0


# --------------------------------------------------------------------------- selftest and entry


def selftest(out=None) -> int:
    """The planted control: one failing assertion through `verdict`. Always non-zero; the message says whether the instrument noticed."""
    stream = out if out is not None else sys.stdout
    status, _ = verdict(1, ["SELFTEST: planted failure (this run MUST exit non-zero)"], None, [])
    empty, _ = verdict(0, [], None, [])
    if status == receipt_mod.FAILED and empty != receipt_mod.VERIFIED:
        print("  vm:check selftest fired as designed (exit is non-zero on purpose)", file=stream)
    else:
        print(
            "  vm:check SELFTEST DID NOT FIRE: a planted failure came out %s and an empty ledger %s, so this instrument is not measuring anything"
            % (status, empty),
            file=stream,
        )
    return EXIT_FAILED


# These start no gateway and write no receipt, so a lease may run them.
LEASE_SAFE_FLAGS = frozenset({"--selftest", "--dry-run", "-h", "--help"})


def lease_refusal(root: pathlib.Path, argv: Sequence[str]) -> str | None:
    """Why a run may not start from `root`, or None. Judged before the arguments, so an arg error in a main checkout proves the refusal let it through."""
    if LEASE_SAFE_FLAGS.intersection(argv):
        return None
    paths.on_sys_path(paths.hooks_stop_dir(paths.CI_DIR.parent))
    main_tree = importlib.import_module("wl_core").lease_main(root)
    if main_tree is None:
        return None
    return (
        "%s: REFUSED: %s is a lease of %s, and full gates run only in the main checkout at landing: a run restarts the shared dev gateway, and the push guards read the receipt from there. Land the commits, then run npm run vm:check in %s. --dry-run and --selftest stay allowed in a lease."
        % (NAME, root, main_tree, main_tree)
    )


def land_in_progress(live: pathlib.Path) -> str | None:
    """What landing is moving the checkout `live` right now, or None. Read the way the land code marks one: `<git-common-dir>/rediacc-land.lock` naming a live land verb (`land_preflight.land_holder_alive`), a check-phase marker of a live landing (`land_phase.checks_live`), or a land-queue batch running (the drainer holds its lock and an entry has started with no `batch` result yet; a queue batch may run its gates without the land lock). Raises OSError when git cannot name the common dir in time."""
    common = land_phase.common_dir(live)
    if not common.is_dir():
        return None
    lock = common / land_phase.LOCK_NAME
    try:
        words = lock.read_text(encoding="utf-8").split(None, 1)
    except OSError:
        words = []
    if words and words[0].isdigit() and land_preflight.land_holder_alive(int(words[0])):
        return "a land holds %s (pid %s, %s)" % (
            lock,
            words[0],
            words[1].strip() if len(words) > 1 else "no label",
        )
    checks = land_phase.checks_live(common)
    if checks:
        return "a landing is in its check phase (%s)" % ", ".join(
            "pid %d %s" % (pid, label or "unreadable marker") for pid, label in checks
        )
    if land_queue._drainer_alive(common):
        with land_queue._flock(common / land_queue.QUEUE_LOCK):
            entries = land_queue.fold(common)
        running = [n for n, e in entries.items() if e["state"] == "running" and "batch_rc" not in e]
        if running:
            return "the land-queue drainer runs batch %s (log %s)" % (
                ",".join(str(n) for n in running),
                land_queue.log_path(common, running[0]),
            )
    return None


def land_refusal(
    live: pathlib.Path,
    opts: argparse.Namespace | Options,
    land_fn: Callable[[pathlib.Path], str | None],
) -> str | None:
    """Why an unpinned run may not start while a land moves `live`, or None (operator ruling #de3281fb, 2026-12-21). An unpinned run reads the tree once at its start and builds the CLI again on later `rdc` calls, so picks landed mid-run leave every later call waiting on a stale build stamp and a receipt naming a tree the run did not prove. A pinned run (`--commit`) builds only the kept clone and is never refused. A reading that cannot be taken lets the run through with a warning: the refusal guards soundness, and an unreadable common dir is no land."""
    if opts.commit:
        return None
    try:
        why = land_fn(live)
    except (OSError, RuntimeError) as exc:
        log.warn(
            "%s: cannot tell whether a land runs in %s (%s); running unpinned" % (NAME, live, exc)
        )
        return None
    if why is None:
        return None
    return (
        "%s: REFUSED: %s, and an unpinned run builds from %s, which the land moves under it: later rdc calls would build moved code and the receipt would name a tree the run never proved. "
        "Run it pinned beside the land: ./run.sh worktree proof cycle --me <me> --at green --targets vm (from the proof tree), or npm run vm:check -- --commit <sha>."
        % (NAME, why, live)
    )


def kept_clone_dir(live: pathlib.Path, environ: Mapping[str, str]) -> pathlib.Path:
    """Where `ci:quick` keeps the clone of `live` (`cloneDirFor`, scripts/ci-runner/quick-clone.ts): `CI_QUICK_CLONE_DIR`, else `<cache>/rediacc/ci-quick-clones/<basename>-<sha8 of the real path>`."""
    override = environ.get("CI_QUICK_CLONE_DIR")
    if override:
        return pathlib.Path(override).resolve()
    base = environ.get("XDG_CACHE_HOME") or str(
        pathlib.Path(environ.get("HOME") or "~").expanduser() / ".cache"
    )
    real = live.resolve()
    key = hashlib.sha256(str(real).encode()).hexdigest()[:8]
    return pathlib.Path(base) / "rediacc" / "ci-quick-clones" / ("%s-%s" % (real.name, key))


def proof_tree_pin(live: pathlib.Path, sha: str) -> pathlib.Path | str | None:
    """The proof tree as its own pinned clone: `live` when it is the proof tree (`worktree_proof.is_proof_tree`), its HEAD is `sha`, and it is as clean as `prepareClone` leaves a kept clone (quick-clone.ts: an empty `git status --porcelain` and the commit's tree), submodules included, checked here because no setup step ran. A refusal when the tree sits at `sha` but is not clean, and None when the seam does not apply, so the kept clone answers."""
    worktree_proof = importlib.import_module("rediacc_ci.dev.worktree_proof")
    if not worktree_proof.is_proof_tree(live):
        return None
    git = trigger.make_git(live)
    if git(["rev-parse", "HEAD"]) != sha:
        return None
    # `--ignore-submodules=none` outranks a `submodule.<name>.ignore` setting, so a moved or dirty submodule always shows.
    status = git(["status", "--porcelain", "--ignore-submodules=none", "--untracked-files=normal"])
    if status is None:
        return "the proof tree %s sits at %s, but its status cannot be read" % (live, sha[:12])
    if status:
        rows = status.split("\n")
        return (
            "the proof tree %s sits at %s but is not clean (%s%s); a pinned run proves the commit's tree only"
            % (
                live,
                sha[:12],
                " | ".join(rows[:3]),
                ", and %d more" % (len(rows) - 3) if len(rows) > 3 else "",
            )
        )
    subs = git(["submodule", "status", "--recursive"])
    if subs is None:
        return "the proof tree %s sits at %s, but its submodule status cannot be read" % (
            live,
            sha[:12],
        )
    off = [row.strip() for row in subs.split("\n") if row[:1] in ("+", "U")]
    if off:
        return "the proof tree %s sits at %s but is not clean: submodule off its gitlink (%s)" % (
            live,
            sha[:12],
            " | ".join(off[:3]),
        )
    if git(["rev-parse", "HEAD^{tree}"]) != git(["rev-parse", "%s^{tree}" % sha]):
        return "the proof tree %s did not reach the tree of %s" % (live, sha[:12])
    return live


def resolve_pin(
    live: pathlib.Path, spec: str, environ: Mapping[str, str]
) -> tuple[pathlib.Path, str] | str:
    """`(clone, full sha)` for `--commit <spec>`, or why it cannot run. The commit must be HEAD or an ancestor of it in `live`, and the kept clone must already sit at it (`npm run ci:quick -- --commit <sha>` puts it there), so this run builds nothing but the clone's own tree. The proof tree whose HEAD is the commit is its own clone (`proof_tree_pin`) unless `CI_QUICK_CLONE_DIR` names one."""
    git = trigger.make_git(live)
    sha = git(["rev-parse", "--verify", "--quiet", "%s^{commit}" % spec])
    if not sha:
        return "--commit %s names no commit in %s" % (spec, live)
    if git(["merge-base", "--is-ancestor", sha, "HEAD"]) is None:
        return "--commit %s (%s) is not an ancestor of HEAD in %s" % (spec, sha[:12], live)
    if not environ.get("CI_QUICK_CLONE_DIR"):
        own = proof_tree_pin(live, sha)
        if own is not None:
            return own if isinstance(own, str) else (own, sha)
    clone = kept_clone_dir(live, environ)
    at = trigger.make_git(clone)(["rev-parse", "HEAD"]) if clone.is_dir() else None
    if at != sha:
        return (
            "the kept clone %s sits at %s, not at %s; run npm run ci:quick -- --commit %s first, which moves it there"
            % (clone, at[:12] if at else "no commit", sha[:12], sha[:12])
        )
    return clone, sha


def clone_lock_path(clone: pathlib.Path) -> pathlib.Path:
    """`<clone>.lock`, the pid lock `ci:quick` takes on the kept clone (quick-clone.ts `acquireLock`)."""
    return clone.with_name(clone.name + ".lock")


def _pid_alive(pid: int) -> bool:
    """quick-clone.ts `pidAlive`: signal 0 answers; EPERM means a live process of another user. A pid of 0 or below names no process: `kill` would signal this process group (0) or a group or every process (negative), and answer "alive" for a lock no process holds."""
    if pid <= 0:
        return False
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


# A kept-clone lock that names no pid (empty, not JSON, no int pid) is a run between its O_EXCL create and its write for at most this long; older, it is a run killed in that window, and stale.
GARBLED_LOCK_GRACE_S = 60


def hold_clone_lock(clone: pathlib.Path, pid: int | None = None) -> pathlib.Path | str:
    """Take the kept clone's pid lock for a pinned run (agent/plans/PLAN-proof-tree.md D4), in the format and with the takeover rule of quick-clone.ts `acquireLock`: one O_EXCL create writes `{pid, at}`, and a holder whose pid is gone is renamed aside and removed, as is a lock that names no pid (empty or garbled) once it is older than GARBLED_LOCK_GRACE_S (a run killed between the create and the write). Returns the lock path, or why it is held (naming the holder), never waiting: a pinned run that cannot hold the clone would judge a tree `ci:quick` may reset under it. While the lock is held, `ci:quick` on this checkout waits for it (up to its own 90 minute bound)."""
    path = clone_lock_path(clone)
    pid = os.getpid() if pid is None else pid
    path.parent.mkdir(parents=True, exist_ok=True)
    for _attempt in range(3):
        try:
            fd = os.open(str(path), os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o644)
        except FileExistsError:
            pass
        else:
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                stamp = datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%S.000Z")
                handle.write(json.dumps({"pid": pid, "at": stamp}))
            return path
        try:
            holder = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            holder = None
        held_pid = holder.get("pid") if isinstance(holder, dict) else None
        named = isinstance(held_pid, int) and not isinstance(held_pid, bool)
        if not named:
            try:
                age = time.time() - path.stat().st_mtime
            except FileNotFoundError:
                continue
            except OSError as exc:
                return "the kept clone lock %s names no pid and cannot be read (%s)" % (path, exc)
            if age < GARBLED_LOCK_GRACE_S:
                return (
                    "the kept clone lock %s names no pid yet (%d s old, under the %d s write window); another run may be writing it, so run again"
                    % (path, int(age), GARBLED_LOCK_GRACE_S)
                )
        if not named or not isinstance(held_pid, int) or not _pid_alive(held_pid):
            stale = path.with_name("%s.stale-%d" % (path.name, pid))
            with contextlib.suppress(OSError):
                path.rename(stale)
                stale.unlink()
            continue
        return (
            "the kept clone %s is held by pid %s since %s (%s); a pinned run needs it for its whole run, so wait for that run to end"
            % (
                clone,
                held_pid if held_pid is not None else "unknown",
                holder.get("at", "?") if isinstance(holder, dict) else "?",
                path,
            )
        )
    return (
        "the kept clone lock %s changed hands three times while this run took it; run again" % path
    )


def release_clone_lock(path: pathlib.Path, pid: int | None = None) -> None:
    """Remove the lock only while it still names this process, so a takeover by another run is never undone."""
    pid = os.getpid() if pid is None else pid
    try:
        holder = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return
    if isinstance(holder, dict) and holder.get("pid") == pid:
        with contextlib.suppress(OSError):
            path.unlink()


def clone_environ(
    environ: Mapping[str, str], live: pathlib.Path, clone: pathlib.Path
) -> dict[str, str]:
    """`environ` with every path naming the live tree rewritten to the clone and npm's own variables dropped (`cloneEnv`, quick-clone.ts), so no call quietly reads the live checkout."""
    out: dict[str, str] = {}
    named = re.compile(re.escape(str(live)) + r"(?=$|[/:])")
    for key, value in environ.items():
        if key.startswith("npm_") or key == "INIT_CWD":
            continue
        out[key] = named.sub(str(clone), value)
    out["PWD"] = str(clone)
    return out


def main(
    argv: Sequence[str],
    *,
    pin_fn: Callable[
        [pathlib.Path, str, Mapping[str, str]], tuple[pathlib.Path, str] | str
    ] = resolve_pin,
    root: pathlib.Path | None = None,
    host: Host | None = None,
    account: Account | None = None,
    lock: Lock | None = None,
    out=None,
    environ: Mapping[str, str] | None = None,
    inputs_fn: Callable[[pathlib.Path], str | None] = trigger.inputs,
    account_modified_fn: Callable[[pathlib.Path], bool | None] = trigger.account_modified,
    account_digest_fn: Callable[[pathlib.Path], str | None] = trigger.account_worktree_digest,
    dirty_fn: Callable[[pathlib.Path, Collection[str]], bool | None] = trigger.console_dirty,
    renet_modified_fn: Callable[[pathlib.Path], bool | None] = lambda root: (
        trigger.submodule_modified(root, trigger.RENET_SUBMODULE)
    ),
    u1_fn: Callable[[VmCheck], None] = upgrade_converge.run,
    extra_fns: Mapping[str, Callable[[VmCheck], None]] | None = None,
    receipt_fn: Callable[[pathlib.Path, str], tuple[bool, str]] = backup_receipt_admits,
    a1_leg_fn: Callable[
        [pathlib.Path, str, Mapping[str, str]], Mapping[str, receipt_mod.GateCover]
    ] = receipt_mod.a1_leg,
    renet_leg_key_fn: Callable[
        [pathlib.Path, str], Mapping[str, str] | None
    ] = receipt_mod.renet_leg_key,
    vm_legs_fn: Callable[[pathlib.Path], tuple[str, list[str]]] | None = None,
    land_fn: Callable[[pathlib.Path], str | None] = land_in_progress,
) -> int:
    refusal = lease_refusal(root or paths.repo_root(), argv)
    if refusal is not None:
        log.error(refusal)
        return EXIT_FAILED
    opts = parse_args(argv, environ)
    if opts.selftest:
        return selftest(out)
    if opts.dry_run:
        return dry_run(root or paths.repo_root(), opts, out)
    live = root or paths.repo_root()
    refusal = land_refusal(live, opts, land_fn)
    if refusal is not None:
        log.error(refusal)
        return EXIT_LAND_RUNNING
    # The setting is the main checkout's, also for a pinned run: the operator's current choice, not the one at the pinned commit.
    vm_legs, problems = (vm_legs_fn or vm_legs_mode)(live)
    for problem in problems:
        log.warn("%s: %s" % (NAME, problem))
    run_root = live
    publish_root: pathlib.Path | None = None
    clone_lock: pathlib.Path | None = None
    if opts.commit:
        env_now = os.environ if environ is None else environ
        pin = pin_fn(live, opts.commit, env_now)
        if isinstance(pin, str):
            log.error("%s: REFUSED: %s" % (NAME, pin))
            return EXIT_FAILED
        # A pinned run holds the kept clone's lock for its whole run (agent/plans/PLAN-proof-tree.md D4), so `ci:quick` cannot reset the clone under it, and a second pinned run is refused naming the holder. The pin is read again under the lock: the clone may have moved between the first read and the take.
        held = hold_clone_lock(pin[0])
        if isinstance(held, str):
            log.error("%s: REFUSED: %s" % (NAME, held))
            return EXIT_FAILED
        clone_lock = held
        again = pin_fn(live, opts.commit, env_now)
        if again != pin:
            release_clone_lock(clone_lock)
            log.error(
                "%s: REFUSED: the kept clone moved while this run took its lock (%s)"
                % (NAME, again if isinstance(again, str) else again[1][:12])
            )
            return EXIT_FAILED
        run_root, _sha = pin
        publish_root = live
        environ = clone_environ(env_now, live, run_root)
    try:
        return _main_run(
            opts,
            live,
            run_root,
            publish_root,
            _sha if opts.commit else "",
            host=host,
            account=account,
            lock=lock,
            out=out,
            environ=environ,
            inputs_fn=inputs_fn,
            account_modified_fn=account_modified_fn,
            account_digest_fn=account_digest_fn,
            dirty_fn=dirty_fn,
            renet_modified_fn=renet_modified_fn,
            u1_fn=u1_fn,
            extra_fns=extra_fns,
            receipt_fn=receipt_fn,
            a1_leg_fn=a1_leg_fn,
            renet_leg_key_fn=renet_leg_key_fn,
            vm_legs=vm_legs,
        )
    finally:
        if clone_lock is not None:
            release_clone_lock(clone_lock)


def _main_run(
    opts: Options,
    live: pathlib.Path,
    run_root: pathlib.Path,
    publish_root: pathlib.Path | None,
    _sha: str,
    *,
    host: Host | None,
    account: Account | None,
    lock: Lock | None,
    out: Any,
    environ: Mapping[str, str] | None,
    inputs_fn: Callable[[pathlib.Path], str | None],
    account_modified_fn: Callable[[pathlib.Path], bool | None],
    account_digest_fn: Callable[[pathlib.Path], str | None],
    dirty_fn: Callable[[pathlib.Path, Collection[str]], bool | None],
    renet_modified_fn: Callable[[pathlib.Path], bool | None],
    u1_fn: Callable[[VmCheck], None],
    extra_fns: Mapping[str, Callable[[VmCheck], None]] | None,
    receipt_fn: Callable[[pathlib.Path, str], tuple[bool, str]],
    a1_leg_fn: Callable[
        [pathlib.Path, str, Mapping[str, str]], Mapping[str, receipt_mod.GateCover]
    ],
    renet_leg_key_fn: Callable[[pathlib.Path, str], Mapping[str, str] | None],
    vm_legs: str = receipt_mod.VM_LEGS_LOCAL,
) -> int:
    """`main` after the pin and the clone lock: the drill, the run and its teardown."""
    drill = lib.Drill("vmcheck", keep_work=opts.keep_work, stdout=out)
    if opts.commit:
        # The gateway record (`.account-state`), `run.sh account dev` and the gateway's environment are the clone's own; the main checkout's gateway is never read or restarted.
        drill.root = run_root
        drill.commit = _sha
        drill._original_env = clone_environ(drill._original_env, live, run_root)
    drill.init()
    check = VmCheck(
        root=run_root,
        publish_root=publish_root,
        opts=opts,
        host=host or Host(),
        account=account or DrillAccount(drill),
        work=drill.work if drill.work is not None else pathlib.Path(drill.root),
        lock=lock or Lock(lock_path(environ)),
        out=out,
        environ=environ,
        inputs_fn=inputs_fn,
        account_modified_fn=account_modified_fn,
        account_digest_fn=account_digest_fn,
        dirty_fn=dirty_fn,
        renet_modified_fn=renet_modified_fn,
        u1_fn=u1_fn,
        extra_fns=extra_fns,
        receipt_fn=receipt_fn,
        a1_leg_fn=a1_leg_fn,
        renet_leg_key_fn=renet_leg_key_fn,
        vm_legs=vm_legs,
    )
    try:
        return check.run()
    finally:
        drill.teardown()


# The cores a run holds on the machine-wide pool (`core_lease`) while its battery and drills run. The suites, forks and drills of one run keep several cores busy for tens of minutes, and a run that took none was one of the uncounted loads behind load 134 on 24 cores of 2026-11-24 while `core_lease.py status` showed 24 of 24 tokens free (host_slots, PR-TASK 79b7e92e). Four is a quarter of the pool the tests use and a sixth of a 24-core host: enough that a second lease client sees the run, little enough that a writer wave still fits beside it.
CORE_SLOTS = 4
# How long a run waits for its tokens. Past it the run goes ahead and says so, since a long ci:quick holding the pool must not stall a verdict that needs a fleet this run already waited for under `--wait`.
CORE_SLOT_WAIT_S = 900.0


def leased_main(argv: Sequence[str], **kwargs: Any) -> int:
    """`main`, run holding `CORE_SLOTS` tokens of the machine-wide core pool. A read-only invocation (`LEASE_SAFE_FLAGS`) takes none, and a run already under a held lease (`CI_CORE_LEASE_HELD=1`) takes nothing and waits for nothing, as `host_slots.host_slot` defines."""
    if LEASE_SAFE_FLAGS.intersection(argv):
        return main(argv, **kwargs)
    environ = kwargs.get("environ")
    env = os.environ if environ is None else environ
    stack = contextlib.ExitStack()
    slot = None
    try:
        slot = stack.enter_context(
            host_slots.host_slot(
                CORE_SLOTS, label="vm:check", timeout=CORE_SLOT_WAIT_S, environ=env
            )
        )
    except TimeoutError as exc:
        log.warn("%s: %s; going ahead without the tokens" % (NAME, exc))
    grant = slot.env if slot is not None else {}
    with stack:
        # The suites and drills this run starts inherit the grant, so a pytest wrapper under them does not lease the pool a second time.
        before = dict(os.environ)
        os.environ.update(grant)
        try:
            return main(argv, **kwargs)
        finally:
            for key in grant:
                if key in before:
                    os.environ[key] = before[key]
                else:
                    os.environ.pop(key, None)


if __name__ == "__main__":
    sys.exit(leased_main(sys.argv[1:]))

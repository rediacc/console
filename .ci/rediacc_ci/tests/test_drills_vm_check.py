"""`rediacc_ci.drills.vm_check`: the whole flow driven through a fake host and a fake account, so no case reaches a VM.

`World` answers every command the check issues (git, go, `./rdc.sh`, the ssh probes, `sftp -b`, the four A1 npm suites and the three A2 drills) from an in-memory fleet and scripted `(rc, stdout)` answers. `FakeAccount` is the dev gateway, with the A0 verbs `gateway_state`, `restart` and `detach`; the A0 record lives under tmp_path. Each verdict class is produced by bending one thing in that world. The MUTANTS are source edits of the module; each one must turn its scenario red, which proves the scenario can fail, and each scenario also passes on the real module.
"""

from __future__ import annotations

import contextlib
import fcntl
import hashlib
import importlib.util
import io
import json
import os
import pathlib
import re
import shlex
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
import types
import uuid
from types import SimpleNamespace
from typing import TYPE_CHECKING, Any, cast

import pytest

from rediacc_ci import paths, runtmp, well_known
from rediacc_ci.core import ops_fleet, prepare_lock, run_verbs
from rediacc_ci.drills import vm_check
from rediacc_ci.proof import vm_tier as receipt_mod
from rediacc_ci.well_known import ACCOUNT_DEFAULT_ORIGIN, DATASTORE_PATH

if TYPE_CHECKING:
    from collections.abc import Callable

TREE = "a" * 40
HEAD = "e" * 40
PTR = "c" * 40
APTR = "b" * 40
HASH = "f" * 64
DIGEST = "d" * 64
ADIGEST = "9" * 64
OTHER_ADIGEST = "8" * 64
GATEWAY_PORT = "48123"
GATEWAY_STARTED = "1792000000"
DRILL_ENV_SCRUB = ("REDIACC_TOKEN", "REDIACC_ACCOUNT_SERVER", "RDC_DEV", "DRILL_EXPECT_NO_KEYRING")
DRILL_NAMES = ("universe", "transfer", "license")
A_STEPS = ("A1.1", "A1.2", "A1.3", "A1.4", "A0", "A2.1", "A2.2", "A2.3")
EXTRA_IDS = tuple(step_id for step_id, _deps, _fn in vm_check.EXTRA_RENET_STEPS)
V_STEPS = ("P5", "V1.1", "V1.2", "V1.3", "V1.4", "V1.5", "V1.6", "V1.7", "U1", *EXTRA_IDS)


def stub_u1(check: Any) -> None:
    """The U1 step a fake-driven run gets: one ok assertion row and no VM call. The live step is `upgrade_converge.run`, and its CLI-free helpers are tested directly in test_drills_upgrade_converge.py."""
    check.check("U1", "stub U1: a renet upgrade converges the fleet", True)


def _stub_extra(step_id: str) -> Any:
    def stub(check: Any) -> None:
        check.check(step_id, "stub %s" % step_id, True)

    return stub


# Every EXTRA_RENET_STEPS drill a fake-driven run gets: one ok row each and no VM call. The live steps' CLI-free helpers are tested in their own test modules (test_drills_tenant_isolation.py).
STUB_EXTRA = {step_id: _stub_extra(step_id) for step_id in EXTRA_IDS}


def e2e_output(**statuses: str) -> str:
    """An e2e run's stdout as TextFileReporter logs it: one line per finished test, then the summary path and the skip sentinel. With no argument, two passed tests."""
    tests = statuses or {"reachable": "passed", "push_pull": "passed"}
    lines = [
        "[2026-11-01T08:42:%02d.000Z] 11-multi-machine.test.ts > Multi-Machine > %s (0.3s, %s)"
        % (n, title, status)
        for n, (title, status) in enumerate(tests.items())
    ]
    skipped = sum(1 for s in tests.values() if s == "skipped")
    lines += [
        "[TextFileReporter] Summary: /repo/packages/e2e-tests/reports/bridge-logs/summary.txt",
        "[TextFileReporter] E2E_SKIPPED=%d" % skipped,
    ]
    return "\n".join(lines) + "\n"


def drill_passed(name: str, count: int = 12) -> tuple[int, str]:
    """A drill's real PASSED tail, colour escapes included (lib.Drill.summary on a tty)."""
    return (
        0,
        "  %d assertions: %d passed, 0 failed  (3s)\n  \x1b[0;32mdrill %s PASSED\x1b[0m\n"
        % (count, count, name),
    )


TOKEN = "tok-PLANTED-7f3a9c2e1b5d4a60"
NET = "192.168.111"
# The CLI's redirect pattern (packages/cli/src/utils/repo-context-guard.ts FILE_WRITE_PATTERNS).
# The V1.3 rows whose raw read is their point (the session reaches its own daemon); `renet compose -- ps` is matched by suffix, after the `cd <mount> &&`.
RAW_READS = frozenset({"docker ps"})
FILE_WRITE = re.compile(r"\b(cat|echo|printf|base64)\b[^|;&]*>>?\s*(?!/dev/null\b)(?!&)\S")
BRIDGE = NET + ".1"
WORKER = NET + ".11"
PROD_IP = "203.0.113.7"
# This host's address on the VM network (wire.bridge_host), the one the worker reaches the gateway at; the minted token must name it.
HOST_ADDR = NET + ".254"
GATEWAY = "http://%s:48123" % HOST_ADDR
TOKEN_REQUIRED = (
    "Subscription token required. Either set REDIACC_SUBSCRIPTION_TOKEN env var, "
    "or run `rdc auth login` in your terminal."
)
PARENT = "vmcheck-base"
# 2026-10-14T18:00:00Z
NOW = 1792000800.0

MUTANTS = {
    "only-writes-receipt-json": (
        "        if self.tree and self.inputs and (self.lock_lost or self.opts.only):\n",
        "        if self.tree and self.inputs and self.lock_lost:\n",
    ),
    "skip-teardown": ("            self._teardown()\n", "            pass\n"),
    "pass-on-zero-steps": ("    if assertions == 0:\n", "    if False:\n"),
    "print-token": (
        '% (ACCOUNT_LOGIN, ",".join(TOKEN_SCOPES))\n',
        '% (token, ",".join(TOKEN_SCOPES))\n',
    ),
    "down-reused-fleet": (
        "        if self.fleet_mode == COLD and self.fleet_started:\n",
        "        if self.fleet_mode:\n",
    ),
    "create-on-any-worker": (
        "            if not is_ops_vm_ip(ip):\n",
        "            if False:\n",
    ),
    "mint-under-default-config": (
        "        self.dev_config = True\n",
        "        self.dev_config = False\n",
    ),
    # The 2026-10-15 V-step harness defects, one mutant per rule.
    "skip-write-guard-globally": (
        '            env["RDC_DEV"] = "1"\n',
        '            env["RDC_DEV"] = "1"\n        env[SKIP_FILE_WRITE_GUARD] = "1"\n',
    ),
    "write-guard-not-passed": (
        "            self._positive(ref, desc, command, WRITE_ROW_ENV)\n",
        "            self._positive(ref, desc, command)\n",
    ),
    "raw-read-not-passed": (
        '        self._positive(ref, "docker ps", "docker ps", lib.raw_read_env("docker ps"))\n',
        '        self._positive(ref, "docker ps", "docker ps")\n',
    ),
    "raw-read-compose-not-passed": (
        '            self._positive(ref, "renet compose -- ps", compose_ps, lib.raw_read_env(compose_ps))\n',
        '            self._positive(ref, "renet compose -- ps", compose_ps)\n',
    ),
    "refusal-on-stderr-only": (
        "        refused = refusal_line(res.err) or refusal_line(res.out)\n",
        "        refused = refusal_line(res.err)\n",
    ),
    "evidence-stdout-first": (
        '                evidence or (remote_evidence(res) if res is not None and not ok else "")\n',
        '                evidence or (res.text() if res is not None and not ok else "")\n',
    ),
    "no-compose-upload": (
        "        if self._upload_compose(ref):\n",
        "        if True:\n",
    ),
    "vi-assumed": (
        "        if probe.rc == 0 and probe.out.strip():\n",
        "        if True:\n",
    ),
    "link-expected-back": (
        "        expected = {k: v for k, v in sent.items() if k not in SYNC_DROPPED}\n",
        "        expected = dict(sent)\n",
    ),
    "sftp-alias-from-home": (
        '                [*SFTP_BATCH, "-F", str(config), "-b", str(batch), self.connection],\n',
        '                [*SFTP_BATCH, "-b", str(batch), self.connection],\n',
    ),
    "sftp-identity-not-copied": (
        "                value = str(copy)\n",
        "                value = str(identity)\n",
    ),
    "sftp-no-drive-translation": (
        "                identity = pathlib.Path(drive_path(value, drive_root))\n",
        "                identity = pathlib.Path(value)\n",
    ),
    "sftp-failure-not-denial": (
        "    if not path:\n        return False\n",
        "    if True:\n        return False\n",
    ),
    "file-write-refusal-unknown": ('    "File write detected",\n', ""),
    # PLAN-account-vm-check.md AV4: one mutant per account-phase rule.
    "skip-account-phase": (
        '        account = self.phases[SIDE_ACCOUNT]["required"]\n',
        "        account = False\n",
    ),
    "skipped-drill-passes": (
        '        return DRILL_SKIP, "rc=%d, a SKIPPED line or 0 assertions: %s" % (res.rc, last_lines(text))\n',
        '        return DRILL_OK, "rc=%d, a SKIPPED line or 0 assertions: %s" % (res.rc, last_lines(text))\n',
    ),
    "reuse-stale-gateway": (
        '        if record.get("account") != account:\n',
        "        if False:\n",
    ),
    "drill-env-leaks-token": (
        "        env = {k: v for k, v in self.environ.items() if k not in DRILL_ENV_SCRUB}\n",
        "        env = self.child_env()\n",
    ),
    "renet-steps-on-account-only": (
        '        renet = self.phases[SIDE_RENET]["required"]\n',
        "        renet = True\n",
    ),
}


def strip_config(args: list[str]) -> list[str]:
    """`args` without a leading `--config <name>`, as the CLI reads the verb after it."""
    return args[2:] if args[:1] == ["--config"] and len(args) > 1 else list(args)


class World(vm_check.Host):
    """An in-memory fleet answering every command the check issues."""

    def __init__(self, root: pathlib.Path, **over: Any) -> None:
        self.root = root
        self.rdc_path = str(root / "rdc.sh")
        self.running = list(over.pop("running", (BRIDGE, WORKER)))
        self.kvm = over.pop("kvm", True)
        # (free bytes, reclaimable VM-disk bytes) of the VM disk directory; a roomy host unless a test plants less.
        self.disk = over.pop("disk", (10**15, {}))
        self.built = over.pop("built", PTR)
        self.modified = over.pop("modified", False)
        self.rebuild_fixes = over.pop("rebuild_fixes", True)
        self.ops_up_rc = over.pop("ops_up_rc", 0)
        # This host's address on the VM network, None while no interface sits on it; `vm_net_after_up` is the address once `ops up` ran (a cold fleet creates the bridge).
        self.vm_net_addr = over.pop("vm_net_addr", HOST_ADDR)
        self.vm_net_after_up = over.pop("vm_net_after_up", HOST_ADDR)
        # Two configs, as on the host: the operator's default one and the dev one `./rdc.sh` selects under RDC_DEV=1. `machines` and `cli_key` describe the default config; the dev config starts as a freshly seeded dev.json (no machine, no key) unless `dev_machines` and `dev_key` say otherwise.
        self.machines = over.pop("machines", [{"name": "vm11", "ip": WORKER}])
        self.dev_machines = list(over.pop("dev_machines", ()))
        # A `machine list` refusal in the dev config only, e.g. "Decryption failed".
        self.dev_list_err = over.pop("dev_list_err", "")
        self.os_release = over.pop("os_release", "ubuntu 24.04")
        self.stored_ok = over.pop("stored_ok", False)
        # /proc/mounts as the host reads it: /tmp on the root disk unless a test mounts a tmpfs there; `mounts_error` makes the read fail.
        self.mounts = over.pop("mounts", "/dev/sda1 / ext4 rw 0 0\n")
        self.mounts_error = over.pop("mounts_error", "")
        # The account server the default config names; the dev gateway unless a test plants a production origin.
        self.stored_server = over.pop("stored_server", "http://localhost:%s" % GATEWAY_PORT)
        self.repos: dict[str, str] = {g: "guid-" + g for g in over.pop("grands", (PARENT,))}
        # The worker's renet lists the grands; an `extra_repos` entry is a config entry only (the P5 sweep's input), and a leftover on the worker is planted with `worker_extra`.
        self.worker_grands = set(self.repos)
        # True: forks (made here or listed as extra repos) get real UUID guids (renet's shape), so T and the P5 sweep purge their licence state; `purge_rc` and `purge_out` are that purge's answer, and `purges` the scripts it was sent.
        self.uuid_forks = over.pop("uuid_forks", False)
        for name in over.pop("extra_repos", ()):
            self.repos[name] = (
                str(uuid.uuid5(uuid.NAMESPACE_OID, name))
                if self.uuid_forks
                else "guid-" + name.replace(":", "-")
            )
        self.ro_breach = over.pop("ro_breach", False)
        # What A's session finds at B's mount path: "absent" (nothing there), "stub" (the detached mount's stub directory, mode 000, no mountpoint), "restricted" (B's real mount, visible with a restrictive mode: `ls` refuses with the stub's exact line, and `mountpoint` says it is one) or "denied-elsewhere" (`ls` fails with `Permission denied` on another path, not B's mount).
        self.b_mount = over.pop("b_mount", "absent")
        self.purge_rc = over.pop("purge_rc", 0)
        self.purge_out = over.pop("purge_out", "PURGED\n")
        self.purges: list[str] = []
        self.vscode = over.pop("vscode", True)
        self.refuse_fork = over.pop("refuse_fork", False)
        self.undeletable_suffix = over.pop("undeletable_suffix", "")
        # A delete that answers rc 0 and leaves the fork listed, and a repo list that fails once any delete ran (review a6e93fb9.2).
        self.sticky_suffix = over.pop("sticky_suffix", "")
        self.list_fails_after_delete = over.pop("list_fails_after_delete", False)
        self.deleted_any = False
        self.crash_on = over.pop("crash_on", "")
        self.signal_on = over.pop("signal_on", "")
        # A1's worker thread holds `suite_gate_step` until `suite_gate` opens (3 s at most), so a test can see A1 in flight.
        self.suite_gate: threading.Event | None = over.pop("suite_gate", None)
        self.suite_gate_step = over.pop("suite_gate_step", "A1.1")
        self.suite_started = threading.Event()
        self.suite_held_done = threading.Event()
        self.killed_suites = 0
        # The exit of the A1 thread's preparation call (`_prepare_argv`).
        self.prepare_rc = over.pop("prepare_rc", 0)
        # None: sftp-server's real answer to a refused leg, the bare `Failure` status line naming the path (2026-10-15 live run); a string replaces it.
        self.sftp_refusal = over.pop("sftp_refusal", None)
        # The live ops VM image: the CLI's file-write guard refuses `echo x > f` through `term connect` unless REDIACC_SKIP_FILE_WRITE_GUARD=1 (False: a CLI that no longer honours the variable), vi is absent, and the grand holds no compose file.
        self.write_guard_honours_skip = over.pop("write_guard_honours_skip", True)
        # The CLI's dedicated-wrapper guard (agent-guard.ts assertNotDedicatedWrapper, since c8fa5cbacc) refuses V1.3's `docker ps` and `renet compose -- ps` in an agent session, on stdout as the live run vmc-12071538-d68932 saw it, unless REDIACC_DRILL_RAW_READ names the command by its sha256 (False: a CLI that no longer honours the marker).
        self.dedicated_guard_honours_marker = over.pop("dedicated_guard_honours_marker", True)
        self.vi = over.pop("vi", False)
        # The vi probe's exit when vi is absent: 1 is `command -v` saying so, anything else a probe that failed.
        self.vi_probe_rc = over.pop("vi_probe_rc", 1)
        # A planted remote failure for `chmod 600` in the mount: (stdout, stderr), stdout being the CLI's JSON envelope.
        self.chmod_fail = over.pop("chmod_fail", None)
        # "wsl": `vscode connect` writes the alias into the Windows home under the drive mounts with C:/ paths and a 0777 key, as getSSHHome() does on WSL; "linux": into $HOME with a 0600 key.
        self.alias_home = over.pop("alias_home", "wsl")
        # False: `vscode connect` printed its URI but wrote no alias block.
        self.alias_written = over.pop("alias_written", True)
        # True: a sync that carries symlinks across, the confinement property V1.5 asserts lost.
        self.sync_keeps_links = over.pop("sync_keeps_links", False)
        # Directory owners by (fork tag, path under the mount); an absent entry is whatever the sync created. `root_parents` plants the bug: a sync that leaves the directories it creates root-owned.
        self.owners: dict[tuple[str, str], str] = {}
        self.root_parents = over.pop("root_parents", False)
        self.written: set[str] = set()
        self.minted_check_err = over.pop("minted_check_err", "")
        # The `repo create` answer: rc and the CLI's JSON error message when it fails.
        self.create_rc = over.pop("create_rc", 0)
        self.create_err = over.pop("create_err", "")
        # True: the local config still lists the grand although the worker has none (`ops down` destroyed the VM); `repo create` then refuses "already exists in config" until `repo delete --archive-config` archives the entry. `forget_rc` is that delete's answer.
        self.config_has_parent = over.pop("config_has_parent", False)
        self.forget_rc = over.pop("forget_rc", 0)
        self.forget_keeps = over.pop("forget_keeps", False)
        # The archive of the config, and the refusal of a purge in it.
        self.archive: list[dict[str, str]] = list(over.pop("archive", ()))
        self.purge_err = over.pop("purge_err", "")
        # Stale fork entries sharing the grand's name: a bare forget is refused as ambiguous while any remains, and finds nothing ("is not in this config") once the family is gone.
        self.stale_fork_refs = list(over.pop("stale_fork_refs", ()))
        # True: the ambiguity refusal lists no refs at all.
        self.stale_refs_unlisted = over.pop("stale_refs_unlisted", False)
        # False: the worker has no BTRFS datastore until `machine setup` runs; `setup_rc` is that command's answer.
        self.datastore = over.pop("datastore", True)
        self.setup_rc = over.pop("setup_rc", 0)
        # A refusal text for `repo list` until `machine setup` runs (a freshly recreated ops VM has no renet binary).
        self.list_refusal = over.pop("list_refusal", "")
        self.gateway = over.pop("gateway", GATEWAY)
        # Further addresses the same gateway answers at (its loopback one), for the cold-fleet path that mints on localhost first.
        self.gateways = {self.gateway, *over.pop("also_gateways", ())}
        # "yes" (the config holds a key the VMs authorize), "no" (empty credentials) or "wrong" (a key they reject).
        self.cli_key = over.pop("cli_key", "yes")
        self.dev_key = over.pop("dev_key", "no")
        self.key_set: list[str] = []
        # The config each `config ssh set` and `machine add` wrote, in call order.
        self.written_in: list[str] = []
        self.add_rc = over.pop("add_rc", 0)
        # "ok", "fail" (show exits non-zero), "nodata" (show exits 0 with no data.embedded), "notjson", or the JSON of the wrong shape "array" ([]) and "datastr" ({"data": "x"}).
        self.key_show = over.pop("key_show", "ok")
        # The A1 suites by step id and the A2 drills by name: scripted (rc, stdout); absent is a green answer.
        self.suites: dict[str, tuple[int, str]] = dict(over.pop("suites", {}))
        self.drills: dict[str, tuple[int, str]] = dict(over.pop("drills", {}))
        # The private/account checkout: initialized or not, and its HEAD.
        self.account_checked_out = over.pop("account_checked_out", True)
        self.account_checkout = over.pop("account_checkout", APTR)
        # The external legs' `bash -c` commands: the first scripted (rc, stdout) whose key is a substring of the command answers it; an unscripted `create_e2e_env` exits 0 and an unscripted e2e run passes two tests. `e2e_resets` plants an e2e global setup that recreates the worker, taking every repo with it.
        self.external: dict[str, tuple[int, str]] = dict(over.pop("external", {}))
        self.e2e_resets = over.pop("e2e_resets", False)
        self.bash_cmds: list[str] = []
        # A side effect of an external leg's `bash -c` command before it is answered (it may write the account-server pid file, or raise as a signal would).
        self.on_bash: Any = over.pop("on_bash", None)
        # The processes T may stop (`Host.process_cwd`, `Host.stop_process_group`): a pid's working directory, every group stop asked for, and the reason a stop fails ("" stops it).
        self.proc_cwds: dict[int, str] = dict(over.pop("proc_cwds", {}))
        self.stopped_groups: list[int] = []
        self.stop_refusal: str = over.pop("stop_refusal", "")
        # The worker's own inventory (P3's leftover check): renet lists the grands the config holds, each with an active daemon, plus `worker_extra` repositories (renet's `list repositories --json` shape) and `worker_units` ({network id: ACTIVE state}) an earlier run left; `inventory_rc` fails the probe.
        self.worker_extra: list[dict[str, Any]] = list(over.pop("worker_extra", ()))
        self.worker_units: dict[int, str] = dict(over.pop("worker_units", {}))
        self.inventory_rc = over.pop("inventory_rc", 0)
        self.inventory_probes = 0
        # Root disk bytes by VM ip for `PROBE_ROOT_DISK` (absent: 100 GiB; None: the probe fails).
        self.disks: dict[str, int | str | None] = dict(over.pop("disks", {}))
        # The disks a recreated fleet has after `ops down` + `ops up` (None: the recipe's VM_DSK does not reach them, so they stay as they were).
        self.disks_after_down: dict[str, int | None] | None = over.pop("disks_after_down", None)
        # The renewalUrl of the grand's installed licence as `PROBE_LICENSE_SCAN` reports it (None: a licence naming none), and that probe's rc (non-zero: unreadable).
        self.grand_renewal_url: str | None = over.pop("grand_renewal_url", None)
        self.license_scan_rc = over.pop("license_scan_rc", 0)
        self.license_scans = 0
        assert not over, over
        self.store = root / "remote-store"
        self.mnt = root / "mnt"
        self.calls: list[list[str]] = []
        self.forked: list[str] = []
        self.envs: list[dict[str, str]] = []
        self.mono = 0.0

    # ------------------------------------------------------------------ Host

    def exists(self, path: str) -> bool:
        if path == "/dev/kvm":
            return self.kvm
        if path.endswith("private/account/.git"):
            return self.account_checked_out
        return os.path.exists(path)

    def which(self, name: str) -> str | None:
        return "/usr/bin/virsh" if name == "virsh" and self.kvm else None

    def sha256(self, path: pathlib.Path) -> str | None:
        return HASH if path.name == "renet" else None

    def drive_root(self) -> str:
        return str(self.mnt)

    def stored_account_server(self, _environ: Any) -> str:
        return self.stored_server

    def proc_mounts(self) -> str:
        if self.mounts_error:
            raise OSError(self.mounts_error)
        return self.mounts

    def vm_net_address(self, net_base: str) -> str | None:
        assert net_base == NET
        return self.vm_net_addr

    def now(self) -> float:
        return NOW

    def monotonic(self) -> float:
        self.mono += 0.001
        return self.mono

    def sleep(self, seconds: float) -> None:
        self.mono += seconds

    def disk_space(self, _disk_dir: str) -> tuple[int, dict[int, int]]:
        return self.disk

    def kill_suites(self) -> None:
        self.killed_suites += 1

    def run_suite(self, argv, env=None, timeout=None) -> vm_check.Result:
        """The A1 worker thread's entry: the same answers as `run`, with `suite_gate` (when set) held until it opens or 3 s pass."""
        argv = list(argv)
        step = next((s for s, script, _p in vm_check.ACCOUNT_SUITES if argv[4:5] == [script]), "")
        if self.suite_gate is not None and step == self.suite_gate_step:
            self.suite_started.set()
            self.suite_gate.wait(3)
            self.suite_held_done.set()
        return self.run(argv, env, timeout)

    def run(self, argv, env=None, timeout=None) -> vm_check.Result:
        del timeout
        argv = list(argv)
        self.calls.append(argv)
        self.envs.append(dict(env or {}))
        joined = " ".join(argv)
        if self.crash_on and self.crash_on in joined:
            raise RuntimeError("planted crash")
        if self.signal_on and self.signal_on in joined:
            os.kill(os.getpid(), signal.SIGTERM)
        if argv[0] == "git":
            if argv[2].endswith("private/renet"):
                return vm_check.Result(0, PTR + "\n")
            if argv[2].endswith("private/account"):
                return vm_check.Result(0, self.account_checkout + "\n")
            return self._git(argv[3:])
        if argv[0] == "npm":
            step = next(s for s, script, _p in vm_check.ACCOUNT_SUITES if script == argv[4])
            rc, out = self.suites.get(step, (0, "suite %s green\n" % argv[4]))
            return vm_check.Result(rc, out, "", 61000)
        if argv[1:3] == ["-m", "rediacc_ci.core.local_common"]:
            # The A1 thread's preparation (`_prepare_argv`).
            return vm_check.Result(
                self.prepare_rc, "", "prepare failed\n" if self.prepare_rc else ""
            )
        if argv[1:2] == ["-m"] and argv[2].startswith("rediacc_ci.drills."):
            name = argv[2].rsplit(".", 1)[1]
            rc, out = self.drills.get(name, drill_passed(name))
            return vm_check.Result(rc, out, "", 42000)
        if argv[0] == "go":
            # P1 runs after P0: a held A1 suite opens here.
            if self.suite_gate is not None:
                self.suite_gate.set()
            text = "\tbuild\tvcs.revision=%s\n\tbuild\tvcs.modified=%s\n" % (
                self.built,
                "true" if self.modified else "false",
            )
            return vm_check.Result(0, text)
        if argv[0] == "ssh":
            if argv[-1] == vm_check.PROBE_RENET_HASH:
                return vm_check.Result(0, HASH + "\n")
            if argv[-1] == vm_check.PROBE_OS_RELEASE:
                return vm_check.Result(0, self.os_release + "\n")
            if "repository license-status --all-datastores" in argv[-1]:
                self.purges.append(argv[-1])
                return vm_check.Result(self.purge_rc, self.purge_out)
            if argv[-1] == vm_check.PROBE_ROOT_DISK:
                size = self.disks.get(argv[-2].rsplit("@", 1)[-1], 100 * vm_check.GIB)
                if size is None:
                    return vm_check.Result(255, "", "ssh: connect to host: No route to host")
                if isinstance(size, str):
                    return vm_check.Result(0, size + "\n")
                return vm_check.Result(0, "%d\n" % size)
            if argv[-1] == "sudo sh -c %s" % shlex.quote(vm_check.inventory_script()):
                return self._inventory()
            if argv[-1] == vm_check.PROBE_LICENSE_SCAN:
                return self._license_scan()
            if argv[-1].startswith("sudo install -d -o root -g root -m 755 "):
                path = shlex.split(argv[-1])[-1]
                guid, rel = path[len(vm_check.MOUNTS) + 1 :].split("/", 1)
                tag = next(n for n, g in self.repos.items() if g == guid).split(":", 1)[1]
                (self.store / tag / rel).mkdir(parents=True, exist_ok=True)
                self.owners[(tag, rel)] = "root:root"
                return vm_check.Result(0)
            return vm_check.Result(255, "", "unexpected probe")
        if argv[0] == "sftp":
            return self._sftp(argv)
        if argv[:2] == ["bash", "-c"]:
            return self._bash(argv[2])
        if argv[0] == self.rdc_path:
            return self._rdc(argv[1:], env or {})
        return vm_check.Result(127, "", "unknown command %s" % argv[0])

    # ------------------------------------------------------------------ answers

    def _git(self, args: list[str]) -> vm_check.Result:
        answers: dict[tuple[str, ...], str] = {
            ("rev-parse", "HEAD^{tree}"): TREE,
            ("rev-parse", "HEAD"): HEAD,
            ("rev-parse", "HEAD:private/renet"): PTR,
            ("rev-parse", "HEAD:private/account"): APTR,
        }
        return vm_check.Result(0, answers.get(tuple(args), PTR) + "\n")

    def guid(self, tag: str) -> str:
        return self.repos.get("%s:%s" % (PARENT, tag), "")

    @staticmethod
    def config_of(env: dict[str, str]) -> str:
        """The config `./rdc.sh` selects: RDC_DEV=1 is the dev one, anything else the default."""
        return "dev" if env.get("RDC_DEV") == "1" else "default"

    def _machines(self, env: dict[str, str]) -> list[dict[str, str]]:
        return self.dev_machines if self.config_of(env) == "dev" else self.machines

    def _key(self, env: dict[str, str]) -> str:
        return self.dev_key if self.config_of(env) == "dev" else self.cli_key

    def _rdc(self, args: list[str], env: dict[str, str]) -> vm_check.Result:
        ok = vm_check.Result(0)
        args = strip_config(args)
        head = tuple(args[:2])
        if args == ["--version"]:
            if self.rebuild_fixes:
                self.built, self.modified = PTR, False
            return ok
        if head == ("ops", "status"):
            vms = [{"ip": ip, "status": "running"} for ip in self.running]
            return vm_check.Result(0, json.dumps({"success": True, "data": {"vms": vms}}))
        if head == ("ops", "up"):
            if self.ops_up_rc:
                return vm_check.Result(
                    self.ops_up_rc, "", "booting\nlibvirt: domain failed to start"
                )
            # `--basic` is the bridge and worker .11; otherwise VM_WORKERS (renet's default "11 12") and VM_CEPH_NODES. Without --force a running VM is left alone, so the set only grows.
            if "--basic" in args:
                ids = ["11"]
            else:
                ids = (env.get("VM_WORKERS") or "11 12").split()
                ids += (env.get("VM_CEPH_NODES") or "").split()
            wanted = [BRIDGE, *("%s.%s" % (NET, i) for i in ids)]
            self.running = [*self.running, *(ip for ip in wanted if ip not in self.running)]
            self.vm_net_addr = self.vm_net_after_up
            return ok
        if head == ("ops", "down"):
            self.running = []
            if self.disks_after_down is not None:
                self.disks = dict(self.disks_after_down)
            return ok
        if head == ("machine", "list"):
            if self.dev_list_err and self.config_of(env) == "dev":
                return self._json_error(1, self.dev_list_err)
            return vm_check.Result(0, json.dumps({"success": True, "data": self._machines(env)}))
        if head == ("machine", "add"):
            if self.add_rc:
                return self._json_error(self.add_rc, "config is locked")
            self.written_in.append(self.config_of(env))
            self._machines(env).append({"name": args[2], "ip": args[args.index("--ip") + 1]})
            return ok
        if head == ("machine", "scan-keys"):
            if args[2] not in [m["name"] for m in self._machines(env)]:
                return vm_check.Result(1, "", 'Machine "%s" not found' % args[2])
            return ok
        if head == ("machine", "setup"):
            if self.setup_rc:
                return self._json_error(self.setup_rc, "renet install failed")
            self.datastore = True
            self.list_refusal = ""
            return ok
        if head == ("plan", "status"):
            if self._undecryptable(env):
                return vm_check.Result(1, "", "Decryption failed")
            if self.stored_ok or (self._minted(env) and not self.minted_check_err):
                return vm_check.Result(0, '{"success":true}')
            return vm_check.Result(1, "", self.minted_check_err or "Unauthorized")
        if head == ("repo", "create"):
            # The CLI's provisioning pre-flight: a token from the env or the config, checked on the server it names.
            if self._undecryptable(env):
                return self._json_error(1, "Decryption failed")
            if not (self.stored_ok or self._minted(env)):
                return self._json_error(2, TOKEN_REQUIRED)
            if self.config_has_parent and args[2] == PARENT:
                return self._json_error(1, 'Repository "%s" already exists in config' % args[2])
            if not self.datastore:
                return self._json_error(
                    1,
                    "Machine '%s' datastore at %s is not BTRFS (found: ). Run 'rdc machine setup <name>' to initialize the BTRFS datastore."
                    % (WORKER, well_known.DATASTORE_PATH),
                )
            if self.create_rc:
                return self._json_error(self.create_rc, self.create_err)
            self.repos[args[2]] = "guid-" + args[2]
            return vm_check.Result(0, json.dumps({"success": True, "data": {"name": args[2]}}))
        if head == ("config", "ssh") and args[2:3] == ["show"]:
            if self.key_show == "fail":
                return vm_check.Result(1, "", "config is locked")
            if self.key_show == "nodata":
                return vm_check.Result(0, json.dumps({"success": True, "data": {}}))
            if self.key_show == "notjson":
                return vm_check.Result(0, "config ssh: ok\n")
            if self.key_show == "array":
                return vm_check.Result(0, "[]")
            if self.key_show == "datastr":
                return vm_check.Result(0, json.dumps({"success": True, "data": "x"}))
            embedded = "no" if self._key(env) == "no" else "yes"
            return vm_check.Result(0, json.dumps({"success": True, "data": {"embedded": embedded}}))
        if head == ("config", "ssh") and args[2:3] == ["set"]:
            self.key_set.append(args[args.index("--key") + 1])
            self.written_in.append(self.config_of(env))
            if self.config_of(env) == "dev":
                self.dev_key = "yes"
            else:
                self.cli_key = "yes"
            return ok
        if head == ("repo", "list") and self._key(env) != "yes":
            envelope = {
                "success": False,
                "errors": [
                    {
                        "code": "LOCAL_EXECUTION_FAILED",
                        "message": "SSH connection error: All configured authentication methods failed",
                    }
                ],
            }
            return vm_check.Result(1, json.dumps(envelope), "Listing repositories...\n")
        if head == ("repo", "list") and self.list_refusal:
            return self._json_error(1, self.list_refusal)
        if head == ("repo", "list") and self.list_fails_after_delete and self.deleted_any:
            return vm_check.Result(1, "", "list unavailable")
        if head == ("repo", "list"):
            return vm_check.Result(0, json.dumps({"success": True, "data": self._repo_data()}))
        if head == ("repo", "fork"):
            if self.refuse_fork:
                return vm_check.Result(
                    1, "", 'Cannot create a new grand repository "x" in agent mode.\nmore'
                )
            name = "%s:%s" % (args[2], args[4])
            self.repos[name] = (
                str(uuid.uuid5(uuid.NAMESPACE_OID, args[4]))
                if self.uuid_forks
                else "guid-" + args[4]
            )
            self.forked.append(args[4])
            return ok
        if list(args[:3]) == ["repo", "admin", "archive"]:
            if args[3] == "list":
                return vm_check.Result(0, json.dumps(self.archive))
            if self.purge_err:
                return vm_check.Result(1, "", self.purge_err)
            self.archive = [r for r in self.archive if r["guid"] != args[4]]
            return ok
        if head == ("repo", "delete") and "--archive-config" in args:
            if self.forget_rc:
                return vm_check.Result(self.forget_rc, "", "forget refused")
            if self.stale_fork_refs and args[2] == PARENT:
                listing = (
                    ""
                    if self.stale_refs_unlisted
                    else "".join("\n  - %s" % r for r in self.stale_fork_refs)
                )
                msg = 'Repository "%s" is ambiguous:%s' % (PARENT, listing)
                return vm_check.Result(
                    1, json.dumps({"success": False, "errors": [{"message": msg}]})
                )
            if args[2] in self.stale_fork_refs:
                self.stale_fork_refs.remove(args[2])
                self.config_has_parent = False
                return ok
            if args[2] == PARENT and not self.config_has_parent:
                return vm_check.Result(1, "", 'Repository "%s" is not in this config' % PARENT)
            self.config_has_parent = self.forget_keeps
            return ok
        if head == ("repo", "delete"):
            self.deleted_any = True
            if self.undeletable_suffix and args[2].endswith(self.undeletable_suffix):
                return vm_check.Result(1, "", "device busy")
            if self.sticky_suffix and args[2].endswith(self.sticky_suffix):
                return ok
            self.repos.pop(args[2], None)
            return ok
        if head == ("term", "connect"):
            if ":" not in args[2]:
                # What the CLI answers an agent session without REDIACC_ALLOW_GRAND_REPO: the purge of an ops VM goes over ssh (purge_on_worker).
                return vm_check.Result(
                    2, "", 'Direct "renet repository" is not allowed in agent mode.\n'
                )
            return self._shell(args[2], args[4], env)
        if args[:3] == ["repo", "sync", "upload"] and "--remote-file" in args:
            local = pathlib.Path(args[args.index("--local") + 1])
            rel = args[args.index("--remote-file") + 1]
            self._create_parents(args[3], rel.rsplit("/", 1)[0])
            shutil.copy(local, self.store / args[3].split(":", 1)[1] / rel)
            return ok
        if args[:3] == ["repo", "sync", "upload"] and "--remote" in args:
            self._create_parents(args[3], args[args.index("--remote") + 1])
        if args[:3] == ["repo", "sync", "upload"]:
            local = pathlib.Path(args[args.index("--local") + 1])
            # A privileged sync passes --no-links and the renet gateway refuses symlinks, so none lands.
            shutil.copytree(
                local,
                self._remote_dir(args[3], args),
                symlinks=True,
                ignore=lambda d, names: (
                    []
                    if self.sync_keeps_links
                    else [n for n in names if os.path.islink(os.path.join(d, n))]
                ),
                dirs_exist_ok=True,
            )
            return ok
        if args[:3] == ["repo", "sync", "download"]:
            local = pathlib.Path(args[args.index("--local") + 1])
            shutil.copytree(
                self._remote_dir(args[3], args), local, symlinks=True, dirs_exist_ok=True
            )
            return ok
        if head == ("vscode", "connect"):
            if not self.vscode:
                return vm_check.Result(
                    1,
                    "",
                    "VS Code not found.\n\nPlease install from: https://code.visualstudio.com/",
                )
            alias = "rediacc-default-vm11-" + args[2].replace(":", "-")
            if self.alias_written:
                self._write_alias(alias, env)
            return vm_check.Result(0, "%s%s/mnt/rediacc/mounts/x\n" % (vm_check.URI_PREFIX, alias))
        return ok

    def process_cwd(self, pid: int) -> str | None:
        return self.proc_cwds.get(pid)

    def stop_process_group(self, pid: int) -> str:
        self.stopped_groups.append(pid)
        if not self.stop_refusal:
            self.proc_cwds.pop(pid, None)
        return self.stop_refusal

    def _bash(self, command: str) -> vm_check.Result:
        self.bash_cmds.append(command)
        if self.on_bash is not None:
            self.on_bash(command)
        for key, (rc, out) in self.external.items():
            if key in command:
                return vm_check.Result(rc, out, "", 1000)
        if "rediacc_ci.env.create_e2e_env" in command:
            return vm_check.Result(0, "", "-> Creating E2E test environment\n", 100)
        if "rediacc_ci.testrun.e2e" in command:
            if self.e2e_resets:
                self.repos.clear()
            return vm_check.Result(0, e2e_output(), "", 90000)
        return vm_check.Result(127, "", "unscripted bash command: %s" % command)

    def _inventory(self) -> vm_check.Result:
        self.inventory_probes += 1
        if self.inventory_rc:
            return vm_check.Result(self.inventory_rc, "", "sudo: renet: command not found")
        repos: list[dict[str, Any]] = [
            {"name": e["guid"], "repo_name": e["name"], "network_id": int(e["networkId"])}
            for e in self._repo_data()
            if e["name"] in self.worker_grands
        ]
        units = {int(r["network_id"]): "active" for r in repos}
        repos += self.worker_extra
        units.update(self.worker_units)
        out = "\n".join(
            [
                vm_check.INVENTORY_REPOS_BEGIN,
                json.dumps(repos, indent=2),
                vm_check.INVENTORY_REPOS_END,
                *(
                    # What the script's awk prints: the unit and its ACTIVE column.
                    "UNIT rediacc-docker-%d.service %s" % (n, st)
                    for n, st in sorted(units.items())
                ),
                vm_check.INVENTORY_DONE,
            ]
        )
        return vm_check.Result(0, out + "\n")

    def _license_scan(self) -> vm_check.Result:
        """renet's `repository license-scan --output json`: a log line on stdout, then one entry per repository, the grand's carrying `grand_renewal_url`."""
        self.license_scans += 1
        if self.license_scan_rc:
            return vm_check.Result(self.license_scan_rc, "", "sudo: a password is required")
        entries = []
        for name, guid in sorted(self.repos.items()):
            entry: dict[str, Any] = {"repositoryGuid": guid, "requestedSizeGb": 2}
            if name == PARENT and self.grand_renewal_url:
                entry["currentRenewalUrl"] = self.grand_renewal_url
            entries.append(entry)
        return vm_check.Result(
            0, 'time="x" level=info msg="Licensed to: vm-check"\n' + json.dumps(entries) + "\n"
        )

    def _repo_data(self) -> list[dict[str, str]]:
        return [
            {"name": n, "guid": g, "networkId": "29%02d" % i}
            for i, (n, g) in enumerate(sorted(self.repos.items()))
        ]

    def _minted(self, env: dict[str, str]) -> bool:
        """The minted token counts only on the gateway that minted it, read under the dev config that carries that gateway's E2E key."""
        return (
            env.get("REDIACC_TOKEN") == TOKEN
            and env.get("REDIACC_ACCOUNT_SERVER") in self.gateways
            and self.config_of(env) == "dev"
        )

    def _undecryptable(self, env: dict[str, str]) -> bool:
        """The live 05:4xZ failure: a dev-gateway response read under the default config, whose E2E key is the production server's."""
        return env.get("REDIACC_ACCOUNT_SERVER") == self.gateway and self.config_of(env) != "dev"

    @staticmethod
    def _json_error(rc: int, message: str) -> vm_check.Result:
        envelope = {"success": False, "errors": [{"code": "ERROR", "message": message}]}
        return vm_check.Result(rc, json.dumps(envelope), "Creating repository...\n")

    def _create_parents(self, ref: str, rel: str) -> None:
        """Every missing level of `rel` is created and takes the owner the sync gives it; an existing level keeps its own."""
        tag = ref.split(":", 1)[1]
        parts = rel.strip("/").split("/")
        for i in range(1, len(parts) + 1):
            sub = "/".join(parts[:i])
            if not (self.store / tag / sub).exists():
                self.owners[(tag, sub)] = "root:root" if self.root_parents else "rediacc:rediacc"
        (self.store / tag / rel).mkdir(parents=True, exist_ok=True)

    def _remote_dir(self, ref: str, args: list[str]) -> pathlib.Path:
        """A repo's mount in the fake store; `--remote` absent is the mount root, as in buildSyncRemotePaths."""
        sub = args[args.index("--remote") + 1] if "--remote" in args else ""
        return self.store / ref.split(":", 1)[1] / sub

    def _write_alias(self, alias: str, env: dict[str, str]) -> None:
        if self.alias_home == "wsl":
            ssh_dir = self.mnt / "c" / "Users" / "dev" / ".ssh"
            spelled = "C:/Users/dev/.ssh"
            mode = 0o777
        else:
            ssh_dir = pathlib.Path(env["HOME"]) / ".ssh"
            spelled = str(ssh_dir)
            mode = 0o600
        ssh_dir.mkdir(parents=True, exist_ok=True)
        key = ssh_dir / "rediacc_key"
        key.write_text("PRIVATE KEY\n")
        key.chmod(mode)
        block = (
            "Host %s\n  HostName %s\n  User rediacc\n  Port 22\n"
            "  IdentityFile %s/rediacc_key\n  UserKnownHostsFile %s/known_hosts_rediacc\n"
            "  IdentitiesOnly yes\n  SetEnv REDIACC_REPOSITORY=x\n\n"
            % (alias, WORKER, spelled, spelled)
        )
        (ssh_dir / vm_check.ALIAS_CONFIG).write_text(block)

    def _shell(self, ref: str, command: str, env: dict[str, str]) -> vm_check.Result:
        tag = ref.split(":", 1)[1]
        mine = self.guid(tag)
        if command in RAW_READS or command.endswith("renet compose -- ps"):
            named = (
                env.get(vm_check.lib.DRILL_RAW_READ) == hashlib.sha256(command.encode()).hexdigest()
            )
            if not (named and self.dedicated_guard_honours_marker):
                program = "renet" if "renet" in command else "docker"
                return vm_check.Result(
                    2,
                    'Agents cannot run "%s" this way: the command only wraps a read that has a dedicated rdc command.\n\nRun this instead:\n  rdc machine status --containers\n'
                    % program,
                    "\u2192 Preparing CLI development build\n",
                )
        skip = env.get(vm_check.SKIP_FILE_WRITE_GUARD) == "1" and self.write_guard_honours_skip
        if FILE_WRITE.search(command) and not skip:
            return vm_check.Result(
                1,
                json.dumps({"success": False, "errors": [{"code": "VALIDATION", "message": "x"}]}),
                "File write detected (redirect). Use rdc repo sync instead:\n"
                "  rdc repo sync upload <repo-ref> --local FILE --remote PATH\n",
            )
        foreign = [g for n, g in self.repos.items() if g != mine and g in command]
        if command.startswith(("chmod 0777", "touch -m")) and foreign and not self.ro_breach:
            return vm_check.Result(1, "", "chmod: changing permissions: Read-only file system")
        if command.startswith("ls -A ") and foreign:
            if self.ro_breach:
                return vm_check.Result(0, ".rediacc.json\n")
            path = shlex.split(command)[-1]
            if self.b_mount in ("stub", "restricted"):
                return vm_check.Result(
                    2, "", "ls: cannot open directory '%s': Permission denied" % path
                )
            if self.b_mount == "denied-elsewhere":
                return vm_check.Result(
                    2, "", "ls: cannot open directory '/srv/other': Permission denied"
                )
            return vm_check.Result(
                2, "", "ls: cannot access '%s': No such file or directory" % path
            )
        if command.startswith("mountpoint ") and foreign:
            path = shlex.split(command)[-1]
            if self.ro_breach or self.b_mount == "restricted":
                return vm_check.Result(0, "%s is a mountpoint\n" % path)
            if self.b_mount in ("stub", "denied-elsewhere"):
                return vm_check.Result(1, "%s is not a mountpoint\n" % path)
            return vm_check.Result(32, "", "mountpoint: %s: No such file or directory" % path)
        written = re.fullmatch(r"echo vmc > (\S+)", command)
        if written:
            self.written.add(written.group(1))
            return vm_check.Result(0)
        if command.startswith("chmod 600 "):
            if self.chmod_fail:
                return vm_check.Result(1, *self.chmod_fail)
            path = command.split(" ", 2)[2]
            if path not in self.written:
                return vm_check.Result(
                    1, "", "chmod: cannot access '%s': No such file or directory" % path
                )
            return vm_check.Result(0)
        if command.endswith("renet compose -- ps"):
            if not (self.store / tag / vm_check.COMPOSE_FILE).is_file():
                return vm_check.Result(1, "", "Error: no compose file found")
            return vm_check.Result(0, "NAME IMAGE COMMAND SERVICE CREATED STATUS PORTS\n")
        if command == vm_check.VI_PROBE:
            return (
                vm_check.Result(0, "/usr/bin/vi\n")
                if self.vi
                else vm_check.Result(self.vi_probe_rc)
            )
        if command == vm_check.VI_WRITE:
            return vm_check.Result(0) if self.vi else vm_check.Result(127, "", "vi: not found")
        if command.startswith("test ! -L "):
            path = shlex.split(command)[3]
            rel = path.split("%s/%s/" % (vm_check.MOUNTS, mine), 1)[1]
            local = self.store / tag / rel
            return vm_check.Result(1 if local.is_symlink() or local.exists() else 0)
        if command.startswith("stat -c %U:%G -- "):
            path = shlex.split(command)[-1]
            rel = path.split("%s/%s/" % (vm_check.MOUNTS, mine), 1)[1]
            owner = self.owners.get((tag, rel))
            if owner is None:
                return vm_check.Result(
                    1, "", "stat: cannot statx '%s': No such file or directory" % path
                )
            return vm_check.Result(0, owner + "\n")
        if command.startswith("stat "):
            return vm_check.Result(0, "644 1700000000\n")
        if command == "ls /dev/shm":
            return vm_check.Result(0, "\n")
        if command == "cat /proc/self/cgroup":
            mine_nid = next(e["networkId"] for e in self._repo_data() if e["name"] == ref)
            return vm_check.Result(0, "0::/renet-exec-%s.scope\n" % mine_nid)
        if command == "renet sandbox-exec --detect":
            return vm_check.Result(0, "Status: enforced\nABI: 6\n")
        return vm_check.Result(0)

    def _sftp(self, argv: list[str]) -> vm_check.Result:
        alias = argv[-1]
        if "-F" not in argv:
            # A plain `sftp <alias>` reads ~/.ssh/config, which never holds the alias.
            return vm_check.Result(
                255,
                "",
                "ssh: Could not resolve hostname %s: Name or service not known\r\nConnection closed"
                % alias,
            )
        config = pathlib.Path(argv[argv.index("-F") + 1]).read_text()
        block = vm_check.alias_block(config, alias) or []
        identity = next((ln.split(" ", 1)[1] for ln in block if ln.startswith("IdentityFile ")), "")
        key = pathlib.Path(identity)
        if not identity or not key.is_file() or key.stat().st_mode & 0o077:
            return vm_check.Result(
                255, "", 'Load key "%s": bad permissions\nConnection closed' % identity
            )
        line = pathlib.Path(argv[argv.index("-b") + 1]).read_text().strip()
        echo = "sftp> %s\n" % line
        a = self.guid(next(t for t in self.forked if t.endswith("-a")))
        if line.startswith("put") and "/%s/" % a in line:
            return vm_check.Result(0, echo)
        if self.sftp_refusal is not None:
            return vm_check.Result(1, echo, self.sftp_refusal)
        verb = "dest open" if line.startswith("put") else "remote setstat"
        return vm_check.Result(1, echo, '%s "%s": Failure' % (verb, line.split()[-1]))

    # ------------------------------------------------------------------ views

    def rdc_calls(self) -> list[list[str]]:
        """Every `./rdc.sh` argv with a leading `--config <name>` removed, so an absence check (`c[:2] == ["ops", "up"]`) still sees a configured call; `raw_rdc_calls` keeps it."""
        return [strip_config(c) for c in self.raw_rdc_calls()]

    def raw_rdc_calls(self) -> list[list[str]]:
        return [c[1:] for c in self.calls if c[0] == self.rdc_path]

    def suite_calls(self) -> list[tuple[list[str], dict[str, str]]]:
        """Every A1 npm argv and A2 drill argv, with its environment."""
        return [
            (c, e)
            for c, e in zip(self.calls, self.envs, strict=True)
            if c[0] == "npm" or (c[1:2] == ["-m"] and c[2].startswith("rediacc_ci.drills."))
        ]

    def drill_calls(self) -> list[list[str]]:
        return [c for c, _e in self.suite_calls() if c[0] != "npm"]

    def npm_calls(self) -> list[list[str]]:
        return [c for c, _e in self.suite_calls() if c[0] == "npm"]

    def forks_left(self) -> list[str]:
        return [n for n in self.repos if ":vmc-" in n]


class FakeAccount:
    def __init__(
        self,
        healthy: bool = True,
        token: str = TOKEN,
        mint_error: str = "",
        server: str | None = None,
        started: str = GATEWAY_STARTED,
        restart_error: str = "",
        healthy_after_restart: bool = True,
    ) -> None:
        self.mint_error = mint_error
        self.server = server
        self.password = ""
        self.healthy = healthy
        self.token = token
        self.minted = 0
        # Every host `server_url` was asked for, in order.
        self.hosts: list[str] = []
        self.note = "subscription kept (3 of 2000 issuances used this month)"
        # The A0 side: `.account-state`'s started= and gateway_port=, and what restart and detach were asked.
        self.port = GATEWAY_PORT
        self.started = started
        self.restart_error = restart_error
        self.healthy_after_restart = healthy_after_restart
        self.restarts: list[pathlib.Path] = []
        self.detached = 0
        # How often the run left the gateway to the drill's teardown (`own`), in a proof tree outside the proof cycle.
        self.owned = 0

    def gateway_healthy(self) -> bool:
        return self.healthy

    def gateway_state(self) -> dict[str, Any]:
        return {"healthy": self.healthy, "port": self.port, "started": self.started}

    def restart(self, log_path: pathlib.Path) -> None:
        self.restarts.append(log_path)
        log_path.parent.mkdir(parents=True, exist_ok=True)
        log_path.write_text("> account dev\nstarting gateway\nlistening on %s\n" % self.port)
        if self.restart_error:
            log_path.write_text("> account dev\nError: CRYPTO_KEYS is not set\nexit 1\n")
            raise vm_check.lib.GatewayError(self.restart_error)
        self.started = str(int(self.started or "0") + 600)
        self.healthy = self.healthy_after_restart

    def detach(self) -> None:
        self.detached += 1

    def own(self) -> None:
        self.owned += 1

    def mint(self, password: str) -> str:
        assert len(password) >= 24
        self.minted += 1
        self.password = password
        if self.mint_error:
            raise OSError(self.mint_error % password)
        return self.token

    def subscription_note(self) -> str:
        return self.note

    def server_url(self, host: str) -> str:
        """The gateway at `host`, as DrillAccount spells it; `server` replaces the answer."""
        self.hosts.append(host)
        if self.server is not None:
            return self.server
        return "http://%s:%s" % (host, GATEWAY_PORT)


@pytest.fixture(autouse=True)
def _tmp_workdirs(tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch) -> None:
    work = tmp_path / "tmp"
    work.mkdir()
    monkeypatch.setattr(tempfile, "tempdir", str(work))
    monkeypatch.delenv("DRILL_KEEP_WORK", raising=False)


# The real settings reader, kept before the fixture below replaces it in every case.
REAL_VM_LEGS_MODE = vm_check.vm_legs_mode


@pytest.fixture(autouse=True)
def _vm_legs_local(monkeypatch: pytest.MonkeyPatch) -> None:
    """Every case drives `main` under `vm_legs=local`, so an external leg of a touched area runs on the fake fleet: these cases test the legs themselves. The fixture roots carry no agent/plans/QUEUE.md, so the real reader would answer the default `github` and defer every leg. The `vm_legs` cases below set their own mode, and `test_vm_legs_mode_reads_the_queue_settings` drives the real reader."""
    monkeypatch.setattr(vm_check, "vm_legs_mode", lambda _root: (receipt_mod.VM_LEGS_LOCAL, []))


def run_check(
    tmp_path: pathlib.Path,
    world: World,
    *argv: str,
    m: types.ModuleType = vm_check,
    account: FakeAccount | None = None,
    env: dict[str, str] | None = None,
    modified: bool | None = False,
    digest: str | None = ADIGEST,
    inputs: str | None = DIGEST,
    **extra: Any,
) -> tuple[int, str, dict[str, Any]]:
    out = io.StringIO()
    environ = {
        "HOME": str(tmp_path / "home"),
        "PATH": os.environ.get("PATH", ""),
        "VM_NET_BASE": NET,
        # The account-server pid file an external leg writes (`vm_check.LEG_SERVER_PID_FILE`) lives here, never in the host's /tmp.
        "RUNNER_TEMP": str(tmp_path / "runner-temp"),
        **(env or {}),
    }
    rc = m.main(
        [*argv, "--keep-work", "--wait", "0"],
        root=world.root,
        host=world,
        account=account or FakeAccount(),
        lock=m.Lock(tmp_path / "vm-check.lock"),
        out=out,
        environ=environ,
        inputs_fn=lambda _root: inputs,
        account_modified_fn=lambda _root: modified,
        dirty_fn=lambda _root, _surfaces: False,
        renet_modified_fn=lambda _root: False,
        account_digest_fn=lambda _root: digest,
        u1_fn=stub_u1,
        extra_fns=STUB_EXTRA,
        **extra,
    )
    latest = world.root / receipt_mod.CACHE_DIR / receipt_mod.LATEST
    receipt = json.loads(latest.read_text()) if latest.exists() else {}
    # Case 12: every receipt a run leaves is one the guard can read.
    if receipt:
        assert receipt_mod.validate(receipt) == [], receipt_mod.validate(receipt)
    return rc, out.getvalue(), receipt


def make_world(tmp_path: pathlib.Path, **over: Any) -> World:
    root = tmp_path / "repo"
    root.mkdir(exist_ok=True)
    return World(root, **over)


def lock_is_free(tmp_path: pathlib.Path) -> bool:
    fd = os.open(tmp_path / "vm-check.lock", os.O_RDWR | os.O_CREAT, 0o600)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        return False
    finally:
        os.close(fd)
    return True


# --------------------------------------------------------------------------- scenarios shared with the mutants


def scenario_crash_mid_v13(m: types.ModuleType, tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path, crash_on="docker ps")
    rc, out, receipt = run_check(tmp_path, world, m=m)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt
    assert receipt["reason"]["class"] == "crashed"
    deletes = [c for c in world.rdc_calls() if c[:2] == ["repo", "delete"]]
    assert len(deletes) == 2, world.rdc_calls()
    assert world.forks_left() == []
    assert all(f["deleted"] for f in receipt["forks"])
    assert lock_is_free(tmp_path)


def scenario_zero_assertions_is_not_verified(m: types.ModuleType, _tmp_path: pathlib.Path) -> None:
    status, reason = m.verdict(0, [], None, [])
    assert status == receipt_mod.NOT_VERIFIED
    assert reason["class"] == "no-assertions"


def scenario_token_never_written(
    m: types.ModuleType, tmp_path: pathlib.Path, capsys: pytest.CaptureFixture[str] | None = None
) -> None:
    world = make_world(tmp_path)
    account = FakeAccount()
    rc, out, receipt = run_check(tmp_path, world, m=m, account=account)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert account.minted == 1
    assert TOKEN not in out
    if capsys is not None:
        captured = capsys.readouterr()
        assert TOKEN not in captured.out
        assert TOKEN not in captured.err
    for argv in world.calls:
        assert all(TOKEN not in a for a in argv), argv
    rdc_envs = [e for c, e in zip(world.calls, world.envs, strict=True) if c[0] == world.rdc_path]
    assert any(e.get("REDIACC_TOKEN") == TOKEN for e in rdc_envs)
    assert TOKEN not in json.dumps(receipt)
    for path in tmp_path.rglob("*"):
        if path.is_file() and not path.is_symlink():
            assert TOKEN.encode() not in path.read_bytes(), path


def scenario_reused_fleet_is_never_downed(m: types.ModuleType, tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path)
    rc, out, receipt = run_check(tmp_path, world, m=m)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert receipt["fleet"]["mode"] == vm_check.REUSED
    assert not [c for c in world.rdc_calls() if c[:2] == ["ops", "down"]]
    assert not [c for c in world.rdc_calls() if c[:2] == ["ops", "up"]]
    assert world.running == [BRIDGE, WORKER]


NON_OPS_MACHINES = [{"name": "vm11", "ip": WORKER}, {"name": "prod-1", "ip": PROD_IP}]


def scenario_a_non_ops_worker_never_gets_a_grand_created(
    m: types.ModuleType, tmp_path: pathlib.Path
) -> None:
    world = make_world(tmp_path, grands=("other-grand",), machines=NON_OPS_MACHINES, stored_ok=True)
    rc, out, receipt = run_check(tmp_path, world, "--machine", "prod-1", m=m)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "parent-grand-missing", receipt["reason"]
    assert not [c for c in world.rdc_calls() if c[:2] == ["repo", "create"]]
    assert "the operator creates it once" in receipt["reason"]["detail"]
    assert PROD_IP in receipt["reason"]["detail"]


def scenario_minted_token_runs_under_the_dev_config(
    m: types.ModuleType, tmp_path: pathlib.Path
) -> None:
    """The 05:4xZ failure, rebuilt: a token minted on the dev gateway is checked under the default config, whose E2E key is production's, and `plan status` fails "Decryption failed"."""
    world = make_world(tmp_path)
    rc, out, receipt = run_check(tmp_path, world, m=m)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert receipt["status"] == receipt_mod.VERIFIED


def _rows(receipt: dict[str, Any], step: str) -> list[dict[str, Any]]:
    return [r for r in receipt["steps"] if r["id"] == step]


def scenario_only_write_rows_skip_the_file_write_guard(
    m: types.ModuleType, tmp_path: pathlib.Path
) -> None:
    """2026-10-15: every `echo vmc > ...` row was refused "File write detected (redirect)". The override rides those rows' children alone."""
    world = make_world(tmp_path)
    rc, out, receipt = run_check(tmp_path, world, m=m)
    assert rc == vm_check.EXIT_VERIFIED, out
    carried = []
    for args, env in _rdc_envs(world):
        has = env.get(vm_check.SKIP_FILE_WRITE_GUARD) == "1"
        is_write = args[:2] == ["term", "connect"] and bool(FILE_WRITE.search(args[4]))
        assert has == is_write, (args, has)
        carried += [args[4]] if has else []
    assert len(carried) == 5, carried
    for desc in (
        "write ~",
        "write /tmp",
        "write /dev/shm",
        "write the mount",
        "chmod 600 in the mount",
    ):
        assert [r["verdict"] for r in _rows(receipt, "V1.3") if r["desc"] == "A: " + desc] == ["ok"]


def scenario_remote_stderr_reaches_the_evidence(
    m: types.ModuleType, tmp_path: pathlib.Path
) -> None:
    envelope = json.dumps({"success": False, "errors": [{"code": "REMOTE", "message": "x" * 300}]})
    world = make_world(
        tmp_path,
        chmod_fail=(
            envelope,
            "chmod: changing permissions of 'vmc-mount': Operation not permitted",
        ),
    )
    rc, out, receipt = run_check(tmp_path, world, m=m)
    assert rc == vm_check.EXIT_FAILED, out
    row = next(r for r in _rows(receipt, "V1.3") if r["desc"] == "A: chmod 600 in the mount")
    assert row["verdict"] == "FAIL"
    assert "Operation not permitted" in row["evidence"], row


def scenario_compose_file_is_uploaded_into_fork_a_only(
    m: types.ModuleType, tmp_path: pathlib.Path
) -> None:
    """2026-10-15: the empty grand made `renet compose -- ps` say "no compose file found"."""
    world = make_world(tmp_path)
    rc, out, receipt = run_check(tmp_path, world, m=m)
    assert rc == vm_check.EXIT_VERIFIED, out
    uploads = [
        c
        for c in world.rdc_calls()
        if c[:3] == ["repo", "sync", "upload"] and "--remote" not in c and "--remote-file" not in c
    ]
    assert len(uploads) == 1, uploads
    assert uploads[0][3] == "%s:%s" % (PARENT, world.forked[0]), uploads
    assert world.forked[0].endswith("-a")
    assert not (world.store / PARENT).exists(), "the grand is never written"
    rows = {r["desc"]: r["verdict"] for r in _rows(receipt, "V1.3")}
    assert rows["A: renet compose -- ps"] == "ok", rows


def scenario_vi_absent_writes_with_sed_and_says_so(
    m: types.ModuleType, tmp_path: pathlib.Path
) -> None:
    """2026-10-15: the ops VM image (Ubuntu 24.04) ships no vi."""
    world = make_world(tmp_path, vi=False)
    rc, out, receipt = run_check(tmp_path, world, m=m)
    assert rc == vm_check.EXIT_VERIFIED, out
    commands = [c[4] for c in world.rdc_calls() if c[:2] == ["term", "connect"]]
    assert vm_check.VI_WRITE not in commands
    assert vm_check.SED_WRITE in commands
    row = next(r for r in _rows(receipt, "V1.3") if "sed -i" in r["desc"])
    assert row["verdict"] == "ok"
    assert "vi absent on ubuntu-24.04" in row["evidence"], row


def scenario_the_link_is_left_out_and_absent_on_the_remote(
    m: types.ModuleType, tmp_path: pathlib.Path
) -> None:
    """2026-10-15: `differ: link`; a privileged sync passes --no-links and the gateway refuses symlinks."""
    world = make_world(tmp_path)
    rc, out, receipt = run_check(tmp_path, world, m=m)
    assert rc == vm_check.EXIT_VERIFIED, out
    rows = {r["desc"]: r["verdict"] for r in _rows(receipt, "V1.5")}
    assert rows["round trip is byte-identical (3 entries; link left out, never synced)"] == "ok", (
        rows
    )
    assert (
        rows["the link is absent on the remote (a privileged sync carries no symlink)"] == "ok"
    ), rows


def scenario_sftp_runs_on_the_alias_config_vscode_wrote(
    m: types.ModuleType, tmp_path: pathlib.Path
) -> None:
    """2026-10-15: plain `sftp <alias>` never read config_rediacc, which on WSL sits in the Windows home with C:/ paths and a 0777 key."""
    world = make_world(tmp_path)
    rc, out, receipt = run_check(tmp_path, world, m=m)
    assert rc == vm_check.EXIT_VERIFIED, out
    legs = [c for c in world.calls if c[0] == "sftp"]
    assert len(legs) == 3, legs
    for argv in legs:
        assert "-q" not in argv
        config = pathlib.Path(argv[argv.index("-F") + 1])
        text = config.read_text()
        assert "C:/" not in text, text
        assert "UserKnownHostsFile %s/c/Users/dev/.ssh/known_hosts_rediacc" % world.mnt in text, (
            text
        )
        assert "SetEnv REDIACC_REPOSITORY=x" in text, text
        identity = text.split("IdentityFile ", 1)[1].split("\n", 1)[0]
        assert oct(os.stat(identity).st_mode & 0o777) == oct(0o600), identity
    assert all(r["verdict"] == "ok" for r in _rows(receipt, "V1.7")), _rows(receipt, "V1.7")


def scenario_sftp_failure_status_on_b_is_a_refusal(
    m: types.ModuleType, tmp_path: pathlib.Path
) -> None:
    """2026-10-15: sftp-server answers a refused put with `dest open "...": Failure` and a refused chmod with `remote setstat "...": Failure`."""
    world = make_world(tmp_path)
    rc, out, receipt = run_check(tmp_path, world, m=m)
    assert rc == vm_check.EXIT_VERIFIED, out
    refused = [r for r in _rows(receipt, "V1.7") if "refused" in r["desc"]]
    assert [r["verdict"] for r in refused] == ["ok", "ok"], refused


def scenario_only_raw_read_rows_name_themselves(
    m: types.ModuleType, tmp_path: pathlib.Path
) -> None:
    """vmc-12071538-d68932 (2026-12-07): V1.3's `docker ps` and `renet compose -- ps` were refused by the CLI's dedicated-wrapper guard. Each row's child alone carries REDIACC_DRILL_RAW_READ, naming its own command."""
    world = make_world(tmp_path)
    rc, out, receipt = run_check(tmp_path, world, m=m)
    assert rc == vm_check.EXIT_VERIFIED, out
    carried = []
    for args, env in _rdc_envs(world):
        marker = env.get(vm_check.lib.DRILL_RAW_READ)
        if marker is None:
            continue
        assert args[:2] == ["term", "connect"], args
        assert marker == hashlib.sha256(args[4].encode()).hexdigest(), args
        carried.append(args[4])
    assert carried[:1] == ["docker ps"], carried
    assert len(carried) == 2, carried
    assert carried[1].endswith("renet compose -- ps"), carried
    for desc in ("docker ps", "renet compose -- ps"):
        assert [r["verdict"] for r in _rows(receipt, "V1.3") if r["desc"] == "A: " + desc] == ["ok"]


def scenario_an_unhonoured_raw_read_marker_is_agent_policy_refused(
    m: types.ModuleType, tmp_path: pathlib.Path
) -> None:
    """The CLI writes its refusal on stdout in an agent session; vmc-12071538-d68932 read it as a plain FAILED step because only stderr was searched."""
    world = make_world(tmp_path, dedicated_guard_honours_marker=False)
    rc, out, receipt = run_check(tmp_path, world, m=m)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "agent-policy-refused", receipt["reason"]
    assert 'Agents cannot run "docker"' in receipt["reason"]["detail"], receipt["reason"]
    assert world.forks_left() == []


def scenario_an_unhonoured_write_override_is_agent_policy_refused(
    m: types.ModuleType, tmp_path: pathlib.Path
) -> None:
    world = make_world(tmp_path, write_guard_honours_skip=False)
    rc, out, receipt = run_check(tmp_path, world, m=m)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "agent-policy-refused", receipt["reason"]
    assert "File write detected" in receipt["reason"]["detail"]
    assert world.forks_left() == []


def account_only_world(tmp_path: pathlib.Path, **over: Any) -> World:
    """A real git tree whose only change is an account-side console path (D5: license.py selects the account phase)."""
    root = fixture_repo(tmp_path)
    drills = root / ".ci/rediacc_ci/drills"
    drills.mkdir(parents=True)
    (drills / "license.py").write_text("# changed\n")
    return World(root, **over)


def renet_only_world(tmp_path: pathlib.Path, **over: Any) -> World:
    """A real git tree whose only change is a renet-side console path."""
    root = fixture_repo(tmp_path)
    remote = root / "packages/cli/src/remote"
    remote.mkdir(parents=True)
    (remote / "sync.ts").write_text("export {};\n")
    return World(root, **over)


def _ids(receipt: dict[str, Any]) -> list[str]:
    return [s["id"] for s in receipt["steps"]]


def scenario_account_only_runs_the_account_phase_and_no_renet_step(
    m: types.ModuleType, tmp_path: pathlib.Path
) -> None:
    """Case 2: an account-only `--changed` runs A1, A0 and A2, creates and forks nothing, and its receipt admits the account side."""
    world = account_only_world(tmp_path)
    rc, out, receipt = run_check(tmp_path, world, "--changed", m=m)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert receipt["trigger"]["sides"] == ["account"], receipt["trigger"]
    assert receipt["phases"] == {
        "account": {"required": True, "ran": True},
        "renet": {"required": False, "ran": False},
    }, receipt["phases"]
    calls = world.rdc_calls()
    assert not [c for c in calls if c[:2] in (["repo", "fork"], ["repo", "create"])], calls
    ids = _ids(receipt)
    for step in A_STEPS:
        assert [r["verdict"] for r in _rows(receipt, step)] == ["ok"], (step, ids)
    assert not [i for i in ids if i in V_STEPS], ids
    # P1 still ran, so the receipt's renet build is the pointer.
    renet_sub = receipt["submodules"]["private/renet"]
    assert receipt["renet"]["built"] == renet_sub["pointer"] == PTR
    account_sub = receipt["submodules"]["private/account"]
    assert account_sub["pointer"] == account_sub["checkout"] == APTR
    assert account_sub["modified"] is False
    assert receipt["tier"] == "vm"
    assert receipt["schema"] == 3
    assert receipt["surfaces"] == ["account"]
    assert receipt_mod.admit(world.root, TREE, DIGEST, {"account"}).ok
    refused = receipt_mod.admit(world.root, TREE, DIGEST, {"renet", "account"})
    assert refused.code == "phase-missing", refused


def scenario_a_skipped_drill_is_not_verified(m: types.ModuleType, tmp_path: pathlib.Path) -> None:
    """Case 7: universe exits 0 with SKIPPED, which proved nothing."""
    tail = "  \x1b[1;33mdrill universe SKIPPED\x1b[0m (0 assertions ran, so nothing was proven)\n"
    skipped = (0, "  0 assertions: 0 passed, 0 failed  (0s)\n" + tail)
    world = make_world(tmp_path, drills={"universe": skipped})
    rc, out, receipt = run_check(tmp_path, world, m=m)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "account-drill-skipped", receipt["reason"]
    assert "A2.1 drill universe" in receipt["reason"]["detail"], receipt["reason"]
    assert receipt["phases"]["account"]["ran"] is False
    # All three drills ran, and the renet steps still followed (KEEP GOING: they need no drill).
    assert len(world.drill_calls()) == 3, world.drill_calls()
    assert [c for c in world.rdc_calls() if c[:2] == ["repo", "fork"]]


def write_gateway_record(root: pathlib.Path, account: str, started: str = GATEWAY_STARTED) -> None:
    folder = root / receipt_mod.CACHE_DIR
    folder.mkdir(parents=True, exist_ok=True)
    (folder / vm_check.GATEWAY_RECORD).write_text(
        json.dumps({"port": GATEWAY_PORT, "started": started, "account": account})
    )


def read_gateway_record(root: pathlib.Path) -> dict[str, Any]:
    return json.loads((root / receipt_mod.CACHE_DIR / vm_check.GATEWAY_RECORD).read_text())


def scenario_a_gateway_older_than_the_account_worktree_is_restarted(
    m: types.ModuleType, tmp_path: pathlib.Path
) -> None:
    """Case 8, restarted: the running gateway is the recorded one, but private/account changed since it started, so it serves old code."""
    world = make_world(tmp_path)
    write_gateway_record(world.root, OTHER_ADIGEST)
    account = FakeAccount()
    rc, out, receipt = run_check(tmp_path, world, m=m, account=account)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert len(account.restarts) == 1, account.restarts
    assert account.restarts[0] == world.root / receipt_mod.CACHE_DIR / vm_check.GATEWAY_LOG
    assert account.detached == 1
    gateway = receipt["gateway"]
    assert gateway["mode"] == "restarted", gateway
    assert gateway["started"] == int(GATEWAY_STARTED) + 600, gateway
    assert gateway["port"] == int(GATEWAY_PORT), gateway
    assert "private/account changed since the recorded gateway started" in out, out
    assert "every dev password rotated" in out, out
    assert read_gateway_record(world.root) == {
        "port": GATEWAY_PORT,
        "started": str(int(GATEWAY_STARTED) + 600),
        "account": ADIGEST,
    }


def scenario_no_drill_or_suite_env_carries_a_credential(
    m: types.ModuleType, tmp_path: pathlib.Path
) -> None:
    """Case 9: an inherited credential, the dev-config switch and a declared keyring skip are planted in the parent environment; none reaches a suite or a drill, and the minted token is in no byte written."""
    planted = {
        "REDIACC_TOKEN": "inherited-planted-token",
        "REDIACC_ACCOUNT_SERVER": "http://elsewhere.invalid:1",
        "RDC_DEV": "1",
        "DRILL_EXPECT_NO_KEYRING": "declared by the parent",
    }
    world = make_world(tmp_path)
    rc, out, receipt = run_check(tmp_path, world, m=m, env=planted)
    assert rc == vm_check.EXIT_VERIFIED, out
    children = world.suite_calls()
    assert len(children) == 7, [c for c, _e in children]
    for argv, env in children:
        leaked = [k for k in DRILL_ENV_SCRUB if k in env]
        assert not leaked, (argv, leaked)
        assert TOKEN not in json.dumps(env), argv
        assert env["PYTHONPATH"].split(os.pathsep)[0] == str(world.root / ".ci"), env["PYTHONPATH"]
    # The minted token still reached rdc, and nowhere else.
    assert any(e.get("REDIACC_TOKEN") == TOKEN for _a, e in _rdc_envs(world))
    assert TOKEN not in out
    assert TOKEN not in json.dumps(receipt)
    for path in tmp_path.rglob("*"):
        if path.is_file() and not path.is_symlink():
            assert TOKEN.encode() not in path.read_bytes(), path


def scenario_only_writes_no_receipt_json(m: types.ModuleType, tmp_path: pathlib.Path) -> None:
    """A `--only` run judges just the named steps, so it must write a run record, never receipt.json."""
    world = make_world(tmp_path, stored_ok=True)
    plant_failed_archive(tmp_path)
    out = io.StringIO()
    environ = {
        "HOME": str(tmp_path / "home"),
        "PATH": os.environ.get("PATH", ""),
        "VM_NET_BASE": NET,
    }
    m.main(
        ["--only", "U1", "--keep-work", "--wait", "0"],
        root=world.root,
        host=world,
        account=FakeAccount(),
        lock=m.Lock(tmp_path / "vm-check.lock"),
        out=out,
        environ=environ,
        inputs_fn=lambda _root: DIGEST,
        account_modified_fn=lambda _root: False,
        dirty_fn=lambda _root, _surfaces: False,
        renet_modified_fn=lambda _root: False,
        account_digest_fn=lambda _root: ADIGEST,
        u1_fn=lambda check: check.check("U1", "stub U1", True),
        extra_fns=STUB_EXTRA,
    )
    latest = world.root / receipt_mod.CACHE_DIR / receipt_mod.LATEST
    assert not latest.exists(), "a --only run must not write receipt.json"


SCENARIOS = {
    "only-writes-receipt-json": scenario_only_writes_no_receipt_json,
    "skip-account-phase": scenario_account_only_runs_the_account_phase_and_no_renet_step,
    "renet-steps-on-account-only": scenario_account_only_runs_the_account_phase_and_no_renet_step,
    "skipped-drill-passes": scenario_a_skipped_drill_is_not_verified,
    "reuse-stale-gateway": scenario_a_gateway_older_than_the_account_worktree_is_restarted,
    "drill-env-leaks-token": scenario_no_drill_or_suite_env_carries_a_credential,
    "skip-write-guard-globally": scenario_only_write_rows_skip_the_file_write_guard,
    "raw-read-not-passed": scenario_only_raw_read_rows_name_themselves,
    "raw-read-compose-not-passed": scenario_only_raw_read_rows_name_themselves,
    "refusal-on-stderr-only": scenario_an_unhonoured_raw_read_marker_is_agent_policy_refused,
    "write-guard-not-passed": scenario_only_write_rows_skip_the_file_write_guard,
    "evidence-stdout-first": scenario_remote_stderr_reaches_the_evidence,
    "no-compose-upload": scenario_compose_file_is_uploaded_into_fork_a_only,
    "vi-assumed": scenario_vi_absent_writes_with_sed_and_says_so,
    "link-expected-back": scenario_the_link_is_left_out_and_absent_on_the_remote,
    "sftp-alias-from-home": scenario_sftp_runs_on_the_alias_config_vscode_wrote,
    "sftp-identity-not-copied": scenario_sftp_runs_on_the_alias_config_vscode_wrote,
    "sftp-no-drive-translation": scenario_sftp_runs_on_the_alias_config_vscode_wrote,
    "sftp-failure-not-denial": scenario_sftp_failure_status_on_b_is_a_refusal,
    "file-write-refusal-unknown": scenario_an_unhonoured_write_override_is_agent_policy_refused,
    "create-on-any-worker": scenario_a_non_ops_worker_never_gets_a_grand_created,
    "mint-under-default-config": scenario_minted_token_runs_under_the_dev_config,
    "skip-teardown": scenario_crash_mid_v13,
    "pass-on-zero-steps": scenario_zero_assertions_is_not_verified,
    "print-token": scenario_token_never_written,
    "down-reused-fleet": scenario_reused_fleet_is_never_downed,
}


def load_mutant(name: str, where: pathlib.Path) -> types.ModuleType:
    """The module with one source edit applied, imported from a copy under `where`."""
    source = pathlib.Path(vm_check.__file__).read_text()
    old, new = MUTANTS[name]
    assert source.count(old) == 1, "mutant %s no longer matches exactly one place" % name
    module_name = "vm_check_mutant_%s" % name.replace("-", "_")
    path = where / ("%s.py" % module_name)
    path.write_text(source.replace(old, new))
    spec = importlib.util.spec_from_file_location(module_name, path)
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[module_name] = module
    spec.loader.exec_module(module)
    return module


# --------------------------------------------------------------------------- the flow


def test_an_unreadable_inputs_digest_writes_no_receipt_and_never_verifies(
    tmp_path: pathlib.Path,
) -> None:
    """efed615f.1: a receipt carries a sha256 `inputs`, and `receipt.validate` refuses a null one, so a run whose digest is unreadable writes nothing the push guard could read (an `inputs: null` file was unreadable and backed no escape either). It must still exit non-zero, never VERIFIED, and leave no receipt.json or run record."""
    world = make_world(tmp_path, stored_ok=True)
    rc, out, receipt = run_check(tmp_path, world, inputs=None)
    assert rc == vm_check.EXIT_NOT_VERIFIED
    assert "vm:check VERIFIED" not in out
    assert receipt == {}
    cache = world.root / receipt_mod.CACHE_DIR
    # A cache directory that was never created holds no receipt either (review bd830f6f.4: spelled out, not as a conditional expression).
    receipts = list(cache.rglob("receipt.json")) if cache.exists() else []
    assert receipts == []


def test_a_clean_run_is_verified_and_its_receipt_admits_the_tree(tmp_path: pathlib.Path) -> None:
    world = make_world(
        tmp_path,
        extra_repos=(
            "%s:vmc-10141500-abcdef-a" % PARENT,
            "%s:vmc-10141750-abcdef-b" % PARENT,
            "other:vmc-10141500-abcdef-a",
            "%s:keepme" % PARENT,
        ),
    )
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert "vm:check VERIFIED" in out
    assert receipt
    assert receipt_mod.validate(receipt) == []
    assert receipt["status"] == receipt_mod.VERIFIED
    assert receipt["renet"] == {"built": PTR, "modified": False, "sha256": "", "deployed": PTR}
    assert receipt["submodules"]["private/renet"] == {
        "pointer": PTR,
        "checkout": PTR,
        "modified": False,
    }
    assert receipt["dirty"] is False
    assert receipt["inputs"] == DIGEST
    assert receipt["fleet"]["landlock"] == {"status": "enforced", "abi": "6"}
    assert receipt["teardown"] == {"ok": True, "leftovers": []}
    # Case 3: no --changed runs both phases, and the receipt admits either side and both.
    assert receipt["trigger"]["sides"] == ["account", "renet"]
    assert receipt["phases"] == {
        "account": {"required": True, "ran": True},
        "renet": {"required": True, "ran": True},
    }
    for sides in ({"renet"}, {"account"}, {"renet", "account"}):
        assert receipt_mod.admit(world.root, TREE, DIGEST, sides).ok, sides
    ids = _ids(receipt)
    assert {"P0", "P1", "P2", "P3", "P4", *A_STEPS, *V_STEPS, "T"} <= set(ids)
    # Run order: A0 after P1 and before P4; A2 and the renet phase run beside the A1 worker and their rows come first; A1's rows are recorded at the join, the battery's last step (the suites themselves run beside P0-P3, A2 and the renet phase).
    order = [
        ids.index(s)
        for s in (
            "P0",
            "P1",
            "A0",
            "P4",
            "P2",
            "P3",
            "A2.1",
            "A2.3",
            "P5",
            "U1",
            "A1.1",
            "A1.2",
            "A1.3",
            "A1.4",
        )
    ]
    assert order == sorted(order), ids
    assert receipt["phases"]["account"]["ran"] is True
    # P5 swept only the parent's stale fork; the fresh one, the other parent's and a non-vmc tag stay.
    deleted = [c[2] for c in world.rdc_calls() if c[:2] == ["repo", "delete"]]
    assert deleted[0] == "%s:vmc-10141500-abcdef-a" % PARENT
    assert "%s:vmc-10141750-abcdef-b" % PARENT in world.repos
    assert "other:vmc-10141500-abcdef-a" in world.repos
    assert "%s:keepme" % PARENT in world.repos
    # This run's two forks are gone, the vscode alias cleaned, the lock free.
    assert [f for f in world.repos if f.startswith(PARENT + ":vmc-1014180")] == []
    assert any(c[:2] == ["vscode", "cleanup"] for c in world.rdc_calls())
    assert lock_is_free(tmp_path)
    # Nothing touched the agent-mode variables.
    for env in world.envs:
        for name in ("REDIACC_AGENT", "CLAUDECODE"):
            assert name not in env
        assert not [k for k in env if k.startswith("REDIACC_ALLOW_")]


def plant_failed_archive(tmp_path: pathlib.Path) -> None:
    """Leave the FAILED archive of TREE a `--only` run needs (a red full run, whose receipt.json is then removed so a test sees only what its own run writes)."""
    rc, out = run_merge(tmp_path, make_world(tmp_path, ro_breach=True))
    assert rc == vm_check.EXIT_FAILED, out
    root = make_world(tmp_path).root
    (root / receipt_mod.CACHE_DIR / receipt_mod.LATEST).unlink()
    assert receipt_mod.read_archive(root, TREE) is not None


def _run_only(tmp_path: pathlib.Path, world: World, only: str) -> tuple[int, str, dict[str, Any]]:
    plant_failed_archive(tmp_path)
    out = io.StringIO()
    environ = {
        "HOME": str(tmp_path / "home"),
        "PATH": os.environ.get("PATH", ""),
        "VM_NET_BASE": NET,
    }
    recorded: list[str] = []

    def stub(check: Any) -> None:
        recorded.append("U1")
        check.check("U1", "stub U1", True)

    rc = vm_check.main(
        ["--only", only, "--keep-work", "--wait", "0"],
        root=world.root,
        host=world,
        account=FakeAccount(),
        lock=vm_check.Lock(tmp_path / "vm-check.lock"),
        out=out,
        environ=environ,
        inputs_fn=lambda _root: DIGEST,
        account_modified_fn=lambda _root: False,
        dirty_fn=lambda _root, _surfaces: False,
        renet_modified_fn=lambda _root: False,
        account_digest_fn=lambda _root: ADIGEST,
        u1_fn=stub,
        extra_fns=STUB_EXTRA,
    )
    latest = world.root / receipt_mod.CACHE_DIR / receipt_mod.LATEST
    receipt = json.loads(latest.read_text()) if latest.exists() else {}
    return rc, out.getvalue(), receipt


def test_only_u1_runs_the_infra_and_u1_and_writes_no_receipt_json(tmp_path: pathlib.Path) -> None:
    """`--only U1` runs P0-P4 plus U1, skips P5 and the V-steps, and writes a run record, never receipt.json, so it can never be VERIFIED."""
    world = make_world(tmp_path, stored_ok=True)
    _rc, out, receipt = _run_only(tmp_path, world, "U1")
    assert receipt == {}, "no receipt.json"
    assert not (world.root / receipt_mod.CACHE_DIR / receipt_mod.LATEST).exists()
    assert "--only U1" in out
    assert "vm:check VERIFIED" not in out
    ids = [ln.split()[0] for ln in out.splitlines() if ln.strip().startswith(("P", "U1"))]
    assert "U1" in ids
    # No P5, no V-steps, no account suites.
    assert not [c for c in world.rdc_calls() if c[:2] == ["repo", "fork"]]
    assert not world.npm_calls()


def test_only_an_account_step_runs_just_that_step_and_what_it_drags_in(
    tmp_path: pathlib.Path,
) -> None:
    """`--only A1.1` runs the one suite, not all four and not the drills (review accb48d9.4)."""
    world = make_world(tmp_path, stored_ok=True)
    _rc, _out, _ = _run_only(tmp_path, world, "A1.1")
    assert len(world.npm_calls()) == 1, world.npm_calls()
    assert not world.drill_calls(), world.drill_calls()


def test_only_a_drill_runs_that_drill_alone(tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path, stored_ok=True)
    _run_only(tmp_path, world, "A2.2")
    assert len(world.drill_calls()) == 1, world.drill_calls()
    assert not world.npm_calls()


@pytest.mark.parametrize("typo", ["u1", "V1.9", "U1,nope"])
def test_only_refuses_an_id_that_names_no_step(
    typo: str, capsys: pytest.CaptureFixture[str]
) -> None:
    """A typo must not silently run just the infra chain (review accb48d9.5)."""
    with pytest.raises(SystemExit) as stopped:
        vm_check.parse_args(["--only", typo], {})
    assert stopped.value.code == 2
    assert "names no step" in capsys.readouterr().err


def test_only_writes_a_run_record_under_its_run_id(tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path, stored_ok=True)
    rc, out, _ = _run_only(tmp_path, world, "U1")
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    runs = list((world.root / receipt_mod.CACHE_DIR / receipt_mod.RUNS_DIR).glob("vmc-*"))
    records = [p / "receipt.json" for p in runs if (p / "receipt.json").exists()]
    assert records, "a run record under the run id"
    doc = json.loads(records[0].read_text())
    # Never VERIFIED: either the named set left a required phase un-run, or (every phase run)
    # the explicit `only-partial` downgrade.
    assert doc["status"] == receipt_mod.NOT_VERIFIED, doc
    assert doc["reason"]["class"] in ("phase-not-run", "only-partial"), doc["reason"]


def test_only_v13_drags_in_p5_and_v11(tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path, stored_ok=True)
    _rc, text, _ = _run_only(tmp_path, world, "V1.3")
    assert "P5" in text
    assert "V1.1" in text
    assert "V1.3" in text
    # V1.3 forks exist (V1.1 ran); U1 was not named, so the stub U1 row is absent.
    assert [c for c in world.rdc_calls() if c[:2] == ["repo", "fork"]]
    assert "stub U1" not in text


def test_a_writable_neighbour_fails_v12_and_still_tears_down(tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path, ro_breach=True)
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_FAILED, out
    assert receipt["status"] == receipt_mod.FAILED
    assert receipt["reason"]["class"] == "step-failed"
    assert receipt["reason"]["detail"].startswith("V1.2")
    assert world.forks_left() == []
    assert not receipt_mod.admit(world.root, TREE, DIGEST, {"renet"}).ok


def test_an_exception_mid_v13_still_deletes_both_forks_and_releases_the_lock(
    tmp_path: pathlib.Path,
) -> None:
    scenario_crash_mid_v13(vm_check, tmp_path)


def test_a_reused_fleet_never_receives_ops_down(tmp_path: pathlib.Path) -> None:
    scenario_reused_fleet_is_never_downed(vm_check, tmp_path)


def test_the_minted_token_is_absent_from_every_byte_written(
    tmp_path: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    scenario_token_never_written(vm_check, tmp_path, capsys)


def test_a_refused_minted_token_check_never_echoes_the_token(tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path, minted_check_err="bad credential %s rejected" % TOKEN)
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "account-unavailable"
    assert "refused the minted token" in receipt["reason"]["detail"]
    assert TOKEN not in out
    assert TOKEN not in json.dumps(receipt)


def test_a_failed_mint_never_echoes_the_password(tmp_path: pathlib.Path) -> None:
    account = FakeAccount(mint_error="login failed for password %s")
    world = make_world(tmp_path)
    rc, out, receipt = run_check(tmp_path, world, account=account)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "account-unavailable"
    assert account.password
    assert account.password not in out
    assert account.password not in json.dumps(receipt)


def test_a_negative_sftp_leg_needs_a_denial_not_just_a_non_zero_exit(
    tmp_path: pathlib.Path,
) -> None:
    world = make_world(tmp_path, sftp_refusal="Connection closed")
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_FAILED, out
    refused = [
        s
        for s in receipt["steps"]
        if s["id"] == "V1.7" and "refused" in s["desc"] and s["verdict"] == "FAIL"
    ]
    assert len(refused) == 2, receipt["steps"]


def test_a_key_copy_that_cannot_be_written_names_the_work_directory(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Review bf6289c7.2: a write error on the identity copy is its own row, not "the alias's identity is readable"."""
    real_open = vm_check.os.open

    def failing_open(path, flags, *args, **kwargs):
        if str(path).endswith("sftp_identity"):
            raise OSError(28, "No space left on device")
        return real_open(path, flags, *args, **kwargs)

    monkeypatch.setattr(vm_check.os, "open", failing_open)
    world = make_world(tmp_path)
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_FAILED, out
    rows = [s for s in receipt["steps"] if s["id"] == "V1.7" and s["verdict"] == "FAIL"]
    assert [s["desc"] for s in rows] == ["the alias's identity is copied into the work directory"]
    assert "No space left on device" in rows[0]["evidence"]


def test_a_failed_ssh_login_is_not_a_refusal(tmp_path: pathlib.Path) -> None:
    ssh_failure = (
        "rediacc@10.0.0.7: Permission denied (publickey,password,keyboard-interactive).\n"
        "Connection closed"
    )
    world = make_world(tmp_path, sftp_refusal=ssh_failure)
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_FAILED, out
    refused = [
        s
        for s in receipt["steps"]
        if s["id"] == "V1.7" and "refused" in s["desc"] and s["verdict"] == "FAIL"
    ]
    assert len(refused) == 2, receipt["steps"]


# The searches run in a child under a generous deadline: a linear pattern answers in milliseconds even on a loaded runner, while a backtracking one does not finish "a" * 40 in hours, so the deadline separates the two without timing a single call against a tight bound.
LINEAR_DEADLINE_S = 60
LINEAR_CHILD = (
    "import re, sys\n"
    "pat = re.compile(sys.argv[1], re.IGNORECASE)\n"
    "for tail in ('a' * 40, 'a-' * 2000, 'ab,' * 2000, 'a' * 20000, '-,' * 2000):\n"
    "    if pat.search('user@host: Permission denied (' + tail):\n"
    "        sys.exit('matched an unterminated list: ' + tail[:8])\n"
    "print('linear')\n"
)


def test_ssh_auth_failure_pattern_is_linear_on_an_unterminated_method_list() -> None:
    try:
        proc = subprocess.run(
            [sys.executable, "-I", "-c", LINEAR_CHILD, vm_check.SSH_AUTH_FAILURE.pattern],
            capture_output=True,
            text=True,
            timeout=LINEAR_DEADLINE_S,
            check=False,
        )
    except subprocess.TimeoutExpired:
        pytest.fail(
            "SSH_AUTH_FAILURE backtracks: an unterminated method list did not finish in %d s"
            % LINEAR_DEADLINE_S
        )
    assert proc.returncode == 0, proc.stderr
    assert proc.stdout.strip() == "linear", proc.stdout
    assert vm_check.SSH_AUTH_FAILURE.search(
        "u@h: Permission denied (publickey,gssapi-keyex,gssapi-with-mic,password)."
    )
    assert vm_check.SSH_AUTH_FAILURE.search("Permission denied (keyboard-interactive).")


# The method-list grammar the backtracking pattern accepted, kept small enough for it to answer at once: words of letters and hyphens, each optionally followed by a comma.
BACKTRACKING_METHOD_LIST = r"permission denied \((?:[a-z-]+,?)+\)"


def _short_lists(alphabet: str, longest: int) -> list[str]:
    out = [""]
    frontier = [""]
    for _ in range(longest):
        frontier = [s + c for s in frontier for c in alphabet]
        out += frontier
    return out


def test_ssh_auth_failure_accepts_every_method_list_the_old_grammar_did() -> None:
    old = re.compile(BACKTRACKING_METHOD_LIST, re.IGNORECASE)
    lists = _short_lists("a-,", 6)
    differ = [
        body
        for body in lists
        if bool(old.fullmatch("permission denied (%s)" % body))
        != bool(vm_check.SSH_AUTH_FAILURE.fullmatch("permission denied (%s)" % body))
    ]
    assert not differ, differ[:10]
    for line in ("u@h: Permission denied (publickey,).", "u@h: Permission denied (-x)."):
        assert vm_check.SSH_AUTH_FAILURE.search(line), line
        assert not vm_check.sftp_refused(line), line
    for line in ("u@h: Permission denied ().", "u@h: Permission denied (a,,b)."):
        assert not vm_check.SSH_AUTH_FAILURE.search(line), line


def test_sftp_refused_keeps_a_server_refusal_whose_path_has_a_local_segment() -> None:
    assert vm_check.sftp_refused('dest open "/srv/local/x": Failure', "/srv/local")
    assert vm_check.sftp_refused('remote open("/usr/local/x"): Permission denied')
    assert not vm_check.sftp_refused('local open "/tmp/src": No such file or directory')


def test_sftp_refused_tells_a_server_refusal_from_an_ssh_login_failure() -> None:
    assert vm_check.sftp_refused('remote open("/mnt/x"): Permission denied')
    assert vm_check.sftp_refused('Couldn\'t setstat on "/x": Operation not permitted')
    assert vm_check.sftp_refused("remote open: Read-only file system")
    # The private repo view: the server says the other repo's file is not there.
    assert vm_check.sftp_refused(
        f'Couldn\'t setstat on "{DATASTORE_PATH}/mounts/g/.rediacc.json": No such file or directory'
    )
    assert vm_check.sftp_refused(
        f'remote open("{DATASTORE_PATH}/mounts/g/vmc-sftp"): No such file or directory'
    )
    # A missing LOCAL source is the client's own error, never the server confining A.
    assert not vm_check.sftp_refused(
        'Couldn\'t open local file "/tmp/vmc-src" for reading: No such file or directory'
    )
    # ssh's own client-side warning is never a server refusal.
    assert not vm_check.sftp_refused(
        "Warning: Identity file /home/u/.ssh/id_x not accessible: No such file or directory."
    )
    assert not vm_check.sftp_refused("u@h: Permission denied (publickey).")
    assert not vm_check.sftp_refused("Received disconnect: Too many authentication failures")
    assert not vm_check.sftp_refused("Connection closed")
    assert not vm_check.sftp_refused("")
    assert vm_check.sftp_refused(
        'u@h: Permission denied (publickey).\nremote open("/x"): Permission denied'
    )


def test_shell_refused_needs_the_target_path_for_a_not_visible_answer() -> None:
    t = DATASTORE_PATH + "/mounts/g/.rediacc.json"
    assert vm_check.shell_refused(
        "chmod: changing permissions of '%s': Read-only file system" % t, t
    )
    assert vm_check.shell_refused("chmod: cannot access '%s': No such file or directory" % t, t)
    # ssh's identity-file warning is not the server's answer.
    assert not vm_check.shell_refused(
        "Warning: Identity file /h/.ssh/id_x not accessible: No such file or directory.", t
    )
    # An unrelated missing path is not either.
    assert not vm_check.shell_refused("touch: cannot touch '/other': No such file or directory", t)
    assert not vm_check.shell_refused("", t)


def test_sftp_denial_is_linear_on_a_long_server_line() -> None:
    # CPU time, not wall clock: at load 48 (a fleet run beside the suite, 2026-12-03) the wall-clock bound flaked while the regex itself took milliseconds.
    line = "Couldn't x " * 4000 + 'on "/p" '
    started = time.process_time()
    assert not vm_check.sftp_refused(line)
    assert time.process_time() - started < 2.0


def test_a_valid_stored_token_mints_nothing_and_keeps_the_default_config(
    tmp_path: pathlib.Path,
) -> None:
    world = make_world(tmp_path, stored_ok=True)
    account = FakeAccount()
    rc, out, _ = run_check(tmp_path, world, account=account)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert account.minted == 0
    assert all("REDIACC_TOKEN" not in e for e in world.envs)
    assert all("RDC_DEV" not in e for e in world.envs), (
        "a stored token never selects the dev config"
    )
    assert world.dev_machines == []
    assert "dev" not in world.written_in
    assert ["machine", "scan-keys", "vm11"] in world.rdc_calls()


def test_a_valid_stored_production_token_takes_the_dev_config_path(
    tmp_path: pathlib.Path,
) -> None:
    """A production token stored in the default config is no proof the dev gateway works: P4 mints and P2 registers the worker in the dev config."""
    world = make_world(
        tmp_path,
        stored_ok=True,
        stored_server=ACCOUNT_DEFAULT_ORIGIN,
        machines=[{"name": "prod-1", "ip": PROD_IP}],
    )
    account = FakeAccount()
    rc, out, _ = run_check(tmp_path, world, account=account)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert account.minted == 1
    assert any(e.get("RDC_DEV") == "1" for e in world.envs)
    assert "dev" in world.written_in


def _rdc_envs(world: World) -> list[tuple[list[str], dict[str, str]]]:
    return [
        (c[1:], e) for c, e in zip(world.calls, world.envs, strict=True) if c[0] == world.rdc_path
    ]


def test_a_minted_token_runs_every_later_cli_call_under_the_dev_config(
    tmp_path: pathlib.Path,
) -> None:
    """2026-10-15T05:4xZ: the token minted on the dev gateway met the default config's production E2E key and `plan status` failed "Decryption failed"."""
    world = make_world(tmp_path)
    default_machines = [dict(m) for m in world.machines]
    rc, out, _ = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    calls = _rdc_envs(world)
    first_status = next(i for i, (a, _e) in enumerate(calls) if a[:2] == ["plan", "status"])
    # The stored-token probe reads the default config; everything after it reads the dev one.
    assert "RDC_DEV" not in calls[first_status][1]
    later = calls[first_status + 1 :]
    assert later
    assert all(e.get("RDC_DEV") == "1" for _a, e in later), [
        a for a, e in later if e.get("RDC_DEV") != "1"
    ]
    # The dev config got the worker and the key the ops VMs authorize; the default config is untouched.
    assert [
        "machine",
        "add",
        vm_check.OPS_WORKER_NAME,
        "--ip",
        WORKER,
        "--user",
        vm_check.vm_ssh.default_user({"HOME": str(tmp_path / "home")}),
    ] in [a for a, _e in later]
    assert ["machine", "scan-keys", vm_check.OPS_WORKER_NAME] in [a for a, _e in later]
    assert world.written_in == ["dev", "dev"], world.written_in
    assert world.dev_key == "yes"
    assert world.cli_key == "yes"
    assert world.machines == default_machines
    assert "registered it as %s" % vm_check.OPS_WORKER_NAME in out, out


def test_a_dev_config_already_holding_the_worker_registers_nothing(
    tmp_path: pathlib.Path,
) -> None:
    world = make_world(tmp_path, dev_machines=[{"name": "vm11", "ip": WORKER}], dev_key="yes")
    rc, out, _ = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert not [c for c in world.rdc_calls() if c[:2] == ["machine", "add"]]
    assert world.key_set == []
    assert ["machine", "scan-keys", "vm11"] in world.rdc_calls()


def test_a_machine_named_and_present_in_the_dev_config_is_used_as_is(
    tmp_path: pathlib.Path,
) -> None:
    world = make_world(tmp_path, dev_machines=[{"name": "devw", "ip": WORKER}], dev_key="yes")
    rc, out, _ = run_check(tmp_path, world, "--machine", "devw")
    assert rc == vm_check.EXIT_VERIFIED, out
    assert not [c for c in world.rdc_calls() if c[:2] == ["machine", "add"]]
    assert ["machine", "scan-keys", "devw"] in world.rdc_calls()
    assert _creates(world) == []


def test_an_unreadable_dev_config_is_account_unavailable_not_a_registration(
    tmp_path: pathlib.Path,
) -> None:
    world = make_world(tmp_path, dev_list_err="Decryption failed")
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "account-unavailable", receipt["reason"]
    assert "rc=1: Decryption failed" in receipt["reason"]["detail"]
    assert "machine add" not in receipt["reason"]["detail"]
    assert not [c for c in world.rdc_calls() if c[:2] == ["machine", "add"]]


def test_a_failed_dev_registration_is_worker_not_in_config(tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path, add_rc=1)
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "worker-not-in-config", receipt["reason"]
    detail = receipt["reason"]["detail"]
    assert "./rdc.sh --dev machine add %s" % vm_check.OPS_WORKER_NAME in detail, detail
    assert "rc=1: config is locked" in detail, detail
    assert TOKEN not in out


def test_a_machine_named_but_absent_from_the_dev_config_names_the_command(
    tmp_path: pathlib.Path,
) -> None:
    world = make_world(tmp_path)
    rc, out, receipt = run_check(tmp_path, world, "--machine", "vm11")
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "worker-not-in-config", receipt["reason"]
    assert "./rdc.sh --dev machine add vm11 --ip %s" % WORKER in receipt["reason"]["detail"]
    assert not [c for c in world.rdc_calls() if c[:2] == ["machine", "add"]]


def test_the_non_ops_scenario_is_green_unmutated(tmp_path: pathlib.Path) -> None:
    """A mutant scenario that fails for another reason proves nothing, so each one also passes on the real module."""
    scenario_a_non_ops_worker_never_gets_a_grand_created(vm_check, tmp_path)


def test_a_cold_fleet_is_started_with_the_image_and_brought_down(tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path, running=())
    rc, out, receipt = run_check(tmp_path, world, "--os", "ubuntu-24.04")
    assert rc == vm_check.EXIT_VERIFIED, out
    assert receipt["fleet"]["mode"] == vm_check.COLD
    calls = world.rdc_calls()
    assert ["ops", "up", "--basic", "--os", "ubuntu-24.04"] in calls
    # The fleet verbs name the dev config, never the production default an unflagged ./rdc.sh reads.
    raw = world.raw_rdc_calls()
    assert ops_fleet.ops_argv("up", "--basic", "--os", "ubuntu-24.04") in raw
    assert raw[-1] == ops_fleet.ops_argv("down")
    assert calls[-1] == ["ops", "down"]
    assert world.running == []


def test_zero_assertions_is_never_verified(tmp_path: pathlib.Path) -> None:
    scenario_zero_assertions_is_not_verified(vm_check, tmp_path)


def hold_lock(tmp_path: pathlib.Path) -> int:
    fd = os.open(tmp_path / "vm-check.lock", os.O_RDWR | os.O_CREAT, 0o600)
    fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
    os.pwrite(fd, json.dumps({"pid": 4242, "session": "peer0001", "since": "x"}).encode(), 0)
    return fd


NOT_VERIFIED_CASES: dict[str, dict[str, Any]] = {
    "renet-build-mismatch": {"modified": True, "rebuild_fixes": False},
    "no-kvm": {"kvm": False},
    "fleet-unavailable": {"running": (BRIDGE,)},
    "fleet-os-mismatch": {"os_release": "ubuntu 22.04"},
    "worker-not-in-config": {"machines": [], "stored_ok": True},
    "account-unavailable": {},
    "parent-grand-missing": {
        "grands": ("other-grand",),
        "machines": NON_OPS_MACHINES,
        "stored_ok": True,
    },
    "agent-policy-refused": {"refuse_fork": True},
    "vscode-absent": {"vscode": False},
    "teardown-failed": {"undeletable_suffix": "-b"},
    "interrupted": {"signal_on": "cat /proc/self/cgroup"},
}


def test_a_teardown_leftover_names_the_delete_error_and_the_run_says_it_judged(
    tmp_path: pathlib.Path,
) -> None:
    """2026-10-15 live: a teardown left both forks and the receipt named neither cause, and the summary claimed nothing was judged after 32 assertions ran."""
    world = make_world(tmp_path, undeletable_suffix="-b")
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "teardown-failed"
    assert "delete rc=1: device busy" in receipt["reason"]["detail"], receipt["reason"]
    assert "assertion(s) ran, and the run still does not count" in out, out
    assert "Nothing on the VMs was judged" not in out, out


class _GatewayDiesBeforeTeardown(FakeAccount):
    """P4 asks `gateway_healthy` once; the second ask is teardown's, by which time a stopped run's gateway is gone (2026-10-21)."""

    def __init__(self, *, revive_error: str = "", remint_error: str = "") -> None:
        super().__init__()
        self.revive_error = revive_error
        self.remint_error = remint_error
        self.healthy_calls = 0

    def gateway_healthy(self) -> bool:
        self.healthy_calls += 1
        if self.healthy_calls == 2:
            self.healthy = False
            self.restart_error = self.revive_error
            self.mint_error = self.remint_error
        return self.healthy


def test_teardown_revives_a_gateway_that_died_and_deletes_the_forks(tmp_path: pathlib.Path) -> None:
    account = _GatewayDiesBeforeTeardown()
    world = make_world(tmp_path)
    rc, out, receipt = run_check(tmp_path, world, account=account)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert account.healthy_calls == 2, account.healthy_calls
    assert len(account.restarts) >= 1, account.restarts
    assert account.minted == 2, (
        "the token is re-minted after the revival, never trusted across a restart"
    )
    assert "teardown: the dev gateway was gone" in out, out
    assert receipt["teardown"] == {"ok": True, "leftovers": []}


def test_a_gateway_teardown_cannot_revive_is_a_named_leftover(tmp_path: pathlib.Path) -> None:
    account = _GatewayDiesBeforeTeardown(revive_error="gateway did not come up")
    world = make_world(tmp_path)
    rc, out, receipt = run_check(tmp_path, world, account=account)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "teardown-failed"
    assert any(
        "dev gateway gone before teardown and not revived (gateway did not come up)" in x
        for x in receipt["teardown"]["leftovers"]
    ), receipt["teardown"]


def test_a_revived_gateway_that_refuses_the_new_token_is_a_named_leftover(
    tmp_path: pathlib.Path,
) -> None:
    account = _GatewayDiesBeforeTeardown(remint_error="login refused (%s)")
    world = make_world(tmp_path)
    rc, out, receipt = run_check(tmp_path, world, account=account)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert len(account.restarts) >= 1, "the restart ran before the mint failed"
    left = receipt["teardown"]["leftovers"]
    assert any("dev gateway gone before teardown and not revived" in x for x in left), left
    assert account.password not in out, "the per-run password never reaches the output"
    assert account.password not in json.dumps(receipt), "nor the receipt"


def test_a_live_gateway_is_not_restarted_by_teardown(tmp_path: pathlib.Path) -> None:
    account = FakeAccount()
    world = make_world(tmp_path)
    rc, out, _receipt = run_check(tmp_path, world, account=account)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert account.minted == 1, account.minted
    assert "teardown: the dev gateway was gone" not in out, out


def test_a_delete_that_answers_rc0_and_stays_listed_is_named(tmp_path: pathlib.Path) -> None:
    """Review a6e93fb9.2: a fork the delete reported gone but the list still shows is a leftover with its own wording."""
    world = make_world(tmp_path, sticky_suffix="-b")
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "teardown-failed"
    assert any("-b (delete rc=0, still listed)" in x for x in receipt["teardown"]["leftovers"]), (
        receipt["teardown"]
    )


def test_an_unreadable_list_still_names_the_delete_error(tmp_path: pathlib.Path) -> None:
    """Review a6e93fb9.1: when the repo list fails after the deletes, each leftover still carries its delete's own error."""
    world = make_world(tmp_path, undeletable_suffix="-b", list_fails_after_delete=True)
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    left = receipt["teardown"]["leftovers"]
    assert any("-b (repo list unreadable; delete rc=1: device busy)" in x for x in left), left
    assert any(x.endswith("-a (repo list unreadable)") for x in left), left


@pytest.mark.parametrize("cls", sorted(NOT_VERIFIED_CASES))
def test_each_not_verified_class(tmp_path: pathlib.Path, cls: str) -> None:
    over = dict(NOT_VERIFIED_CASES[cls])
    argv: list[str] = []
    account = FakeAccount()
    if cls == "fleet-os-mismatch":
        argv = ["--os", "ubuntu-24.04"]
    if cls == "account-unavailable":
        # A0 heals an unhealthy gateway on a both-phase run, so the refusal comes from the mint; the renet-only path with no gateway is its own test.
        account = FakeAccount(mint_error="login refused (%s)")
    if cls == "parent-grand-missing":
        argv = ["--machine", "prod-1"]
    world = make_world(tmp_path, **over)
    rc, out, receipt = run_check(tmp_path, world, *argv, account=account)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["status"] == receipt_mod.NOT_VERIFIED
    assert receipt["reason"]["class"] == cls, receipt["reason"]
    assert "NOT VERIFIED (%s)" % cls in out
    assert lock_is_free(tmp_path)
    if cls == "teardown-failed":
        assert receipt["teardown"]["ok"] is False
        assert any("-b (delete rc=1: device busy)" in x for x in receipt["teardown"]["leftovers"])
    else:
        assert world.forks_left() == []
    if cls == "renet-build-mismatch":
        assert ["--version"] in world.rdc_calls()
    if cls == "parent-grand-missing":
        assert "other-grand" in receipt["reason"]["detail"]
        assert not [c for c in world.rdc_calls() if c[:2] == ["repo", "create"]]
    if cls == "agent-policy-refused":
        assert "agent mode" in receipt["reason"]["detail"]


def run_busy(tmp_path: pathlib.Path) -> tuple[int, str, World]:
    """One run that loses the fleet lock to a peer holding it (pid 4242, session peer0001)."""
    fd = hold_lock(tmp_path)
    try:
        world = make_world(tmp_path)
        rc, out, _ = run_check(tmp_path, world)
    finally:
        os.close(fd)
    return rc, out, world


def run_record(world: World, out: str) -> tuple[pathlib.Path, dict[str, Any]]:
    """The record a run archived under its own run id, found from the run id its banner printed."""
    found = re.search(r"=== \S+ (vmc-\d{8}-[0-9a-f]{6}) ===", out)
    assert found, out
    path = receipt_mod.receipt_dir(world.root) / "runs" / found.group(1) / receipt_mod.LATEST
    assert path.is_file(), out
    record = json.loads(path.read_text())
    assert receipt_mod.validate(record) == [], receipt_mod.validate(record)
    return path, record


def receipt_bytes(world: World) -> dict[str, bytes]:
    """receipt.json and every tree archive, by name, as raw bytes."""
    return {p.name: p.read_bytes() for p in receipt_mod.receipt_files(world.root)}


def test_fleet_busy_names_the_holder_and_creates_nothing(tmp_path: pathlib.Path) -> None:
    rc, out, world = run_busy(tmp_path)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    _, receipt = run_record(world, out)
    assert receipt["reason"]["class"] == "fleet-busy"
    assert "pid 4242, session peer0001" in receipt["reason"]["detail"]
    assert world.rdc_calls() == []
    assert "nothing to tear down" in out


def test_a_fleet_busy_run_leaves_a_verified_receipt_byte_identical(tmp_path: pathlib.Path) -> None:
    """VC7(a), 2026-10-20: a busy loser (`--wait 5`, vmc-10201456-eec456) rewrote receipt.json while the holder still ran; had it finished last, the holder's VERIFIED receipt would have been replaced."""
    rc, out, receipt = run_check(tmp_path, make_world(tmp_path))
    assert rc == vm_check.EXIT_VERIFIED, out
    assert receipt["status"] == receipt_mod.VERIFIED
    before = receipt_bytes(make_world(tmp_path))
    assert sorted(before) == sorted([receipt_mod.LATEST, TREE + ".json"])
    rc, out, world = run_busy(tmp_path)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt_bytes(world) == before


def test_a_fleet_busy_run_archives_its_own_record_under_its_run_id_and_says_where(
    tmp_path: pathlib.Path,
) -> None:
    rc, out, world = run_busy(tmp_path)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    path, record = run_record(world, out)
    assert record["status"] == receipt_mod.NOT_VERIFIED
    assert record["reason"]["class"] == "fleet-busy"
    assert record["tree"] == TREE
    assert record["runDir"] == str(path.parent.relative_to(world.root))
    assert str(path.relative_to(world.root)) in out
    assert "never held the fleet lock" in out
    # Nothing a later push is judged by: no receipt.json, no tree archive.
    assert receipt_mod.receipt_files(world.root) == []


def test_a_lock_holder_still_writes_receipt_json_after_a_busy_loser(tmp_path: pathlib.Path) -> None:
    _, busy_out, _ = run_busy(tmp_path)
    _, loser = run_record(make_world(tmp_path), busy_out)
    rc, out, receipt = run_check(tmp_path, make_world(tmp_path))
    assert rc == vm_check.EXIT_VERIFIED, out
    assert receipt["status"] == receipt_mod.VERIFIED
    assert receipt["runId"] != loser["runId"]
    archived = receipt_mod.read_archive(make_world(tmp_path).root, TREE)
    assert archived is not None
    assert archived["runId"] == receipt["runId"]


def test_the_guard_admits_the_push_after_a_busy_loser_ran_later(tmp_path: pathlib.Path) -> None:
    rc, out, _ = run_check(tmp_path, make_world(tmp_path))
    assert rc == vm_check.EXIT_VERIFIED, out
    root = make_world(tmp_path).root
    assert receipt_mod.admit(root, TREE, DIGEST, {"renet", "account"}).ok
    run_busy(tmp_path)
    got = receipt_mod.admit(root, TREE, DIGEST, {"renet", "account"})
    assert (got.ok, got.code) == (True, "ok"), got.message


def test_a_failed_cold_start_quotes_the_exit_and_downs_what_it_started(
    tmp_path: pathlib.Path,
) -> None:
    world = make_world(tmp_path, running=(), ops_up_rc=3)
    rc, _, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_NOT_VERIFIED
    assert receipt["reason"]["class"] == "fleet-unavailable"
    assert "rc=3" in receipt["reason"]["detail"]
    assert "domain failed to start" in receipt["reason"]["detail"]
    assert world.rdc_calls()[-1] == ["ops", "down"]


def test_the_selftest_fires_and_touches_nothing(tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path)
    rc, out, receipt = run_check(tmp_path, world, "--selftest")
    assert rc != 0
    assert "selftest fired as designed" in out
    assert receipt == {}
    assert world.calls == []


def test_the_selftest_reports_an_instrument_that_does_not_fire(tmp_path: pathlib.Path) -> None:
    mutant = load_mutant("pass-on-zero-steps", tmp_path)
    out = io.StringIO()
    assert mutant.selftest(out) != 0
    assert "SELFTEST DID NOT FIRE" in out.getvalue()


# --------------------------------------------------------------------------- --changed against a real git tree


def git(root: pathlib.Path, *args: str) -> str:
    return subprocess.run(
        ["git", "-C", str(root), *args], check=True, capture_output=True, text=True
    ).stdout.strip()


def fixture_repo(tmp_path: pathlib.Path) -> pathlib.Path:
    root = tmp_path / "repo"
    root.mkdir()
    git(root, "init", "-q", "-b", "main")
    git(root, "config", "user.email", "t@t")
    git(root, "config", "user.name", "t")
    (root / "README.md").write_text("x\n")
    git(root, "add", "README.md")
    git(root, "commit", "-q", "-m", "init")
    git(root, "update-ref", "refs/remotes/origin/main", "HEAD")
    return root


def test_changed_with_no_hit_prints_the_no_op_line_and_writes_no_receipt(
    tmp_path: pathlib.Path,
) -> None:
    root = fixture_repo(tmp_path)
    (root / "docs.md").write_text("only docs\n")
    world = World(root)
    rc, out, receipt = run_check(tmp_path, world, "--changed")
    assert rc == 0
    assert (
        "vm:check: no trigger path changed since origin/main (via origin/<branch>); nothing to verify"
        in out
    )
    assert receipt == {}
    assert not (root / receipt_mod.CACHE_DIR).exists()
    assert world.rdc_calls() == []
    assert lock_is_free(tmp_path)


def test_changed_with_a_hit_runs_and_records_the_hits(tmp_path: pathlib.Path) -> None:
    root = fixture_repo(tmp_path)
    remote = root / "packages/cli/src/remote"
    remote.mkdir(parents=True)
    (remote / "sync.ts").write_text("export {};\n")
    world = World(root)
    rc, out, receipt = run_check(tmp_path, world, "--changed")
    assert rc == vm_check.EXIT_VERIFIED, out
    assert receipt["trigger"]["base"] == "origin/main"
    assert receipt["trigger"]["hits"] == ["packages/cli/src/remote/sync.ts"]
    assert receipt["trigger"]["sides"] == ["renet"]


def test_base_overrides_the_push_base_and_is_recorded(tmp_path: pathlib.Path) -> None:
    """On main origin/main is HEAD, so --changed alone sees nothing; --base <tag> diffs against the tag."""
    root = fixture_repo(tmp_path)
    git(root, "tag", "v2.4.0")
    remote = root / "packages/cli/src/remote"
    remote.mkdir(parents=True)
    (remote / "sync.ts").write_text("export {};\n")
    git(root, "add", "packages")
    git(root, "commit", "-q", "-m", "hit")
    git(root, "update-ref", "refs/remotes/origin/main", "HEAD")
    world = World(root)
    rc, out, receipt = run_check(tmp_path, world, "--changed")
    assert rc == 0, out
    assert receipt == {}
    world = World(root)
    rc, out, receipt = run_check(tmp_path, world, "--changed", "--base", "v2.4.0")
    assert rc == vm_check.EXIT_VERIFIED, out
    assert receipt["trigger"]["base"] == "v2.4.0"
    assert receipt["trigger"]["via"] == "--base"
    assert receipt["trigger"]["hits"] == ["packages/cli/src/remote/sync.ts"]
    assert receipt_mod.validate(receipt) == []


def test_base_naming_an_unknown_ref_is_refused_loudly(tmp_path: pathlib.Path) -> None:
    root = fixture_repo(tmp_path)
    world = World(root)
    with pytest.raises(SystemExit) as exc:
        run_check(tmp_path, world, "--changed", "--base", "v9.9.9")
    assert "--base v9.9.9 names no commit" in str(exc.value)
    assert world.rdc_calls() == []


def test_base_without_changed_is_a_usage_error() -> None:
    with pytest.raises(SystemExit):
        vm_check.parse_args(["--base", "v2.4.0"], {})


@pytest.mark.parametrize(
    "argv", [["--changed", "--base", ""], ["--base", ""], ["--changed", "--base", "  "]]
)
def test_an_empty_base_is_a_usage_error_not_the_push_base(argv: list[str]) -> None:
    with pytest.raises(SystemExit):
        vm_check.parse_args(argv, {})


def test_a_padded_base_ref_is_stripped_before_it_is_used() -> None:
    options = vm_check.parse_args(["--changed", "--base", "  v2.4.0 "], {})
    assert options.base == "v2.4.0"


# --------------------------------------------------------------------------- the account phase (PLAN-account-vm-check.md AV4)


def test_a_renet_only_change_runs_no_suite_and_no_drill(tmp_path: pathlib.Path) -> None:
    """Case 1."""
    world = renet_only_world(tmp_path)
    account = FakeAccount()
    rc, out, receipt = run_check(tmp_path, world, "--changed", account=account)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert world.suite_calls() == []
    assert receipt["phases"] == {
        "account": {"required": False, "ran": False},
        "renet": {"required": True, "ran": True},
    }
    assert not [i for i in _ids(receipt) if i.startswith("A")], _ids(receipt)
    assert receipt["gateway"] == {"mode": None, "port": None, "started": None}
    assert account.restarts == []
    assert "A1-A2 not run" in out
    assert receipt_mod.admit(world.root, TREE, DIGEST, {"renet"}).ok
    refused = receipt_mod.admit(world.root, TREE, DIGEST, {"account"})
    assert refused.code == "phase-missing", refused


def test_a_renet_only_run_with_no_gateway_and_no_stored_token_is_account_unavailable(
    tmp_path: pathlib.Path,
) -> None:
    """The renet phase alone never starts a gateway; P4 still says it needs one."""
    world = renet_only_world(tmp_path)
    account = FakeAccount(healthy=False)
    rc, out, receipt = run_check(tmp_path, world, "--changed", account=account)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "account-unavailable", receipt["reason"]
    assert account.restarts == []


def test_an_account_only_change_is_verified_with_the_account_phase_alone(
    tmp_path: pathlib.Path,
) -> None:
    """Case 2."""
    scenario_account_only_runs_the_account_phase_and_no_renet_step(vm_check, tmp_path)


def test_a_red_suite_fails_the_run_and_the_renet_phase_still_runs(
    tmp_path: pathlib.Path,
) -> None:
    """Case 4, restated for keep-going: the suites run beside P0-P3 and A2, and a red suite no longer ends the run at the join: the renet phase depends on no account step, so P5 and every renet step run and record their rows, the run still ends FAILED on the red suite, and T tears the forks down. CONTROL: with the old early return at the join, no P5 row exists and this test fails."""
    world = make_world(
        tmp_path, suites={"A1.1": (1, "running 412 tests\nFAIL src/licenses.test.ts\n3 failed\n")}
    )
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_FAILED, out
    assert receipt["status"] == receipt_mod.FAILED
    detail = receipt["reason"]["detail"]
    assert detail.startswith("A1.1: npm run check:ci-account-server (61 s)"), detail
    assert "rc=1: running 412 tests | FAIL src/licenses.test.ts | 3 failed" in detail, detail
    # All four suites ran and are recorded in order, at the join after the renet phase.
    a1 = [r for r in receipt["steps"] if r["id"].startswith("A1")]
    assert [r["id"] for r in a1] == ["A1.1", "A1.2", "A1.3", "A1.4"]
    assert [r["verdict"] for r in a1] == ["FAIL", "ok", "ok", "ok"]
    ids = _ids(receipt)
    assert {"P0", "P1", "P2", "P3"} <= set(ids)
    assert ids.index("P3") < ids.index("A2.1") < ids.index("A1.1")
    assert len(world.drill_calls()) == 3
    assert set(V_STEPS) <= set(ids), ids
    assert all(r["verdict"] == "ok" for r in receipt["steps"] if r["id"] in V_STEPS)
    assert receipt["phases"]["renet"]["ran"] is True
    assert max(ids.index(s) for s in V_STEPS) < ids.index("A1.1"), ids
    # The renet phase has already run when the join sees the red suite, so the notice names nothing still to run (this world has no external leg).
    assert "the account phase has a finding; nothing else is planned on this run" in out, out
    assert "T" in ids
    assert world.forks_left() == []
    assert receipt["phases"]["account"]["ran"] is False
    assert lock_is_free(tmp_path)


def test_a1_starts_before_p0_returns_and_is_still_running_when_it_does(
    tmp_path: pathlib.Path,
) -> None:
    """V2's control: on the serial order A1 had finished before P0 began, so no suite was in flight when the lock was taken; on the thread, A1.1 is still held open at that moment and P1's first call opens it."""
    gate = threading.Event()
    world = make_world(tmp_path, suite_gate=gate)
    seen: dict[str, bool] = {}

    class WatchedLock(vm_check.Lock):
        def acquire(self, host: Any, wait_s: float, session: str) -> float:
            seen["started"] = world.suite_started.wait(3)
            seen["in_flight"] = not world.suite_held_done.is_set()
            return super().acquire(host, wait_s, session)

    out = io.StringIO()
    rc = vm_check.main(
        ["--keep-work", "--wait", "0"],
        root=world.root,
        host=world,
        account=FakeAccount(),
        lock=WatchedLock(tmp_path / "vm-check.lock"),
        out=out,
        environ={
            "HOME": str(tmp_path / "home"),
            "PATH": os.environ.get("PATH", ""),
            "VM_NET_BASE": NET,
        },
        inputs_fn=lambda _root: DIGEST,
        account_modified_fn=lambda _root: False,
        dirty_fn=lambda _root, _surfaces: False,
        renet_modified_fn=lambda _root: False,
        account_digest_fn=lambda _root: ADIGEST,
        u1_fn=stub_u1,
        extra_fns=STUB_EXTRA,
    )
    assert rc == vm_check.EXIT_VERIFIED, out.getvalue()
    assert seen == {"started": True, "in_flight": True}


def test_a2_runs_before_the_a1_join_and_a_failing_join_still_fails_the_battery(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """V3: A2 overlaps the A1 worker, so `a2_drills` is called while the thread is still unjoined. CONTROL: with a green A1 the order is a2 then join then P5; a red join ends the run FAILED even though A2 was green, and P5 still runs (it depends on no account step)."""
    events: list[str] = []
    real_join = vm_check.VmCheck.a1_join
    real_a2 = vm_check.VmCheck.a2_drills

    def watched_join(self: Any) -> bool:
        events.append("join")
        return real_join(self)

    def watched_a2(self: Any, *args: Any) -> bool:
        events.append("a2:thread_unjoined=%s" % (self.a1_thread is not None))
        return real_a2(self, *args)

    monkeypatch.setattr(vm_check.VmCheck, "a1_join", watched_join)
    monkeypatch.setattr(vm_check.VmCheck, "a2_drills", watched_a2)
    rc, out, receipt = run_check(tmp_path, make_world(tmp_path))
    assert rc == vm_check.EXIT_VERIFIED, out
    assert events == ["a2:thread_unjoined=True", "join"], events
    events.clear()
    red = make_world(tmp_path, suites={"A1.3": (2, "error TS2304\n")})
    rc, out, receipt = run_check(tmp_path, red)
    assert rc == vm_check.EXIT_FAILED, out
    assert events == ["a2:thread_unjoined=True", "join"], events
    ids = _ids(receipt)
    assert {"A2.1", "A2.2", "A2.3", "A1.3"} <= set(ids)
    assert "P5" in ids
    assert receipt["phases"]["account"]["ran"] is False


class PrepareLockProbeWorld(World):
    """A world whose A1.1 call tries the checkout's preparation lock exclusive without waiting, the way a builder beside A1 would, and records whether it got in."""

    def __init__(self, root: pathlib.Path, **over: Any) -> None:
        super().__init__(root, **over)
        self.builder_got_in: list[bool] = []

    def run_suite(self, argv, env=None, timeout=None) -> vm_check.Result:
        if list(argv)[4:5] == ["check:ci-account-server"]:
            fd = os.open(prepare_lock.lock_path(str(self.root)), os.O_RDWR | os.O_CREAT, 0o600)
            try:
                fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
                self.builder_got_in.append(True)
            except BlockingIOError:
                self.builder_got_in.append(False)
            finally:
                os.close(fd)
        return super().run_suite(argv, env, timeout)


def test_a1_prepares_the_checkout_first_and_runs_the_suites_holding_the_prepare_lock_shared(
    tmp_path: pathlib.Path,
) -> None:
    """Worklist #6fbf7fa3: A0's `./run.sh account dev` rebuilt `packages/shared/dist` while A1.1's vitest imported it. The thread now prepares first, then holds `core.prepare_lock` shared across the suites, so an exclusive builder cannot get in while a suite runs. CONTROL: once A1 is done, the same lock is free."""
    root = tmp_path / "repo"
    root.mkdir()
    world = PrepareLockProbeWorld(root)
    rc, out, _receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    a1_calls = [
        c
        for c in world.calls
        if c[1:3] == ["-m", "rediacc_ci.core.local_common"] or c[:1] == ["npm"]
    ]
    assert a1_calls[0][1:] == [
        "-m",
        "rediacc_ci.core.local_common",
        "prepare-node-deps-packages",
    ], a1_calls
    assert [c[4] for c in a1_calls[1:]] == [script for _s, script, _p in vm_check.ACCOUNT_SUITES]
    assert world.builder_got_in == [False], "an exclusive builder got the lock while A1.1 ran"
    with prepare_lock.held(str(world.root), shared=False, wait_s=1):
        pass


def test_a1_preparation_that_fails_runs_no_suite_and_ends_the_run_crashed(
    tmp_path: pathlib.Path,
) -> None:
    world = make_world(tmp_path, prepare_rc=1)
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "crashed", receipt["reason"]
    assert "preparing the dependencies and shared packages exited 1" in out + json.dumps(receipt)
    assert not [c for c in world.calls if c[:1] == ["npm"]], "a suite ran on an unprepared checkout"
    assert lock_is_free(tmp_path)


def test_a_signal_during_the_run_kills_the_suites_and_still_tears_down(
    tmp_path: pathlib.Path,
) -> None:
    # The signal lands in P2, before A1 is joined: the suites' groups are killed, no A1 row is recorded.
    world = make_world(tmp_path, signal_on="ops status")
    rc, _out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_NOT_VERIFIED
    assert receipt["reason"]["class"] == "interrupted"
    assert world.killed_suites == 1
    assert not [i for i in _ids(receipt) if i.startswith("A1")]
    assert "T" in _ids(receipt)


def test_the_real_host_kills_a_suites_whole_process_group(tmp_path: pathlib.Path) -> None:
    """A suite that spawns a child (as npm does) loses both when `kill_suites` runs, not just the leader."""
    host = vm_check.Host()
    pidfile = tmp_path / "child.pid"
    script = "sleep 60 & echo $! > %s; wait" % shlex.quote(str(pidfile))
    box: list[vm_check.Result] = []
    thread = threading.Thread(
        target=lambda: box.append(host.run_suite(["bash", "-c", script], timeout=60))
    )
    thread.start()
    deadline = time.monotonic() + 10
    while not pidfile.exists() and time.monotonic() < deadline:
        time.sleep(0.02)
    assert pidfile.exists()
    child = int(pidfile.read_text())
    host.kill_suites()
    thread.join(10)
    assert not thread.is_alive()
    assert box[0].rc != 0
    for _ in range(100):
        try:
            os.kill(child, 0)
        except ProcessLookupError:
            break
        time.sleep(0.05)
    else:
        pytest.fail("the suite's child outlived kill_suites")


def test_the_suites_run_from_their_packages(tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path)
    rc, out, _receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    root = str(world.root)
    account = str(world.root / "private/account")
    assert world.npm_calls() == [
        ["npm", "--prefix", root, "run", "check:ci-account-server"],
        ["npm", "--prefix", root, "run", "check:ci-test-account-web"],
        ["npm", "--prefix", account, "run", "typecheck"],
        ["npm", "--prefix", account, "run", "typecheck:web"],
    ]


def test_a_failed_license_assertion_is_failed_naming_the_drill(tmp_path: pathlib.Path) -> None:
    """Case 5."""
    failed = (1, "  10 assertions: 9 passed, 1 failed  (40s)\n  drill license FAILED\n")
    world = make_world(tmp_path, drills={"license": failed})
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_FAILED, out
    detail = receipt["reason"]["detail"]
    assert detail.startswith("A2.3: drill license"), detail
    assert "1 of 10 assertions failed" in detail, detail
    # A red account phase no longer stops the renet steps: they depend on none of it.
    assert set(V_STEPS) <= set(_ids(receipt)), _ids(receipt)
    assert world.forks_left() == []


def test_a_drill_that_stops_in_its_preflight_is_account_drill_setup(
    tmp_path: pathlib.Path,
) -> None:
    """Case 6: transfer's missing keyring is a SystemExit(1) before any summary."""
    world = make_world(
        tmp_path,
        drills={"transfer": (1, "-- Setup: two isolated config directories\n   keyring probe\n")},
    )
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "account-drill-setup", receipt["reason"]
    assert "A2.2 drill transfer: rc=1 with no summary line" in receipt["reason"]["detail"]
    # The license drill still ran after it, the A1 rows were still recorded at the join (run vmc-12050505-46e357 lost them), and the renet side still ran: none of it depends on the transfer drill. CONTROL: with the drill's NotVerifiedError stopping the run, no A1 row and no fork exist.
    assert len(world.drill_calls()) == 3
    assert [i for i in _ids(receipt) if i.startswith("A1")] == ["A1.1", "A1.2", "A1.3", "A1.4"]
    assert [c for c in world.rdc_calls() if c[:2] == ["repo", "fork"]]
    assert receipt["phases"]["renet"]["ran"] is True
    assert receipt["status"] == receipt_mod.NOT_VERIFIED


def test_a_skipped_drill_is_account_drill_skipped(tmp_path: pathlib.Path) -> None:
    """Case 7."""
    scenario_a_skipped_drill_is_not_verified(vm_check, tmp_path)


def test_a_failed_drill_outranks_a_skipped_one(tmp_path: pathlib.Path) -> None:
    world = make_world(
        tmp_path,
        drills={
            "universe": (0, "  0 assertions: 0 passed, 0 failed  (0s)\n  drill universe SKIPPED\n"),
            "license": (1, "  4 assertions: 3 passed, 1 failed  (9s)\n"),
        },
    )
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_FAILED, out
    assert receipt["reason"]["detail"].startswith("A2.3"), receipt["reason"]


def test_with_no_record_the_gateway_is_started_recorded_and_left_running(
    tmp_path: pathlib.Path,
) -> None:
    """Case 8, started: nothing answers and no record exists."""
    world = make_world(tmp_path)
    account = FakeAccount(healthy=False)
    rc, out, receipt = run_check(tmp_path, world, account=account)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert len(account.restarts) == 1
    assert account.detached == 1
    assert receipt["gateway"]["mode"] == "started"
    assert read_gateway_record(world.root)["account"] == ADIGEST
    assert "no healthy dev gateway answers; starting it" in out, out
    assert "dev gateway: started on port %s, left running" % GATEWAY_PORT in out, out


def test_in_a_proof_tree_outside_the_proof_cycle_the_started_gateway_stops_with_the_run(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Worklist #3439da4f: a gateway A0 started and detached in the proof tree outlived the run by a day and made the next proof cycle refuse its freeze. Outside the proof cycle a proof-tree run leaves it to the drill's teardown, which stops its process group. CONTROL: under the proof cycle (`PROOF_CYCLE_ENV`), which stops it when the cycle ends, it is detached for the cycle's next run."""
    monkeypatch.setattr(vm_check, "is_proof_tree_at", lambda _root: True)
    world = make_world(tmp_path)
    account = FakeAccount(healthy=False)
    rc, out, _receipt = run_check(tmp_path, world, account=account)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert (account.detached, account.owned) == (0, 1)
    assert "is not the proof cycle's, so the gateway stops with the run" in out, out
    assert "recorded and stopped with the run" in out, out
    world = make_world(tmp_path)
    account = FakeAccount(healthy=False)
    rc, out, _receipt = run_check(
        tmp_path, world, account=account, env={vm_check.PROOF_CYCLE_ENV: "1"}
    )
    assert rc == vm_check.EXIT_VERIFIED, out
    assert (account.detached, account.owned) == (1, 0)


def test_a_failed_gateway_start_in_a_proof_tree_is_left_to_the_teardown(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(vm_check, "is_proof_tree_at", lambda _root: True)
    world = make_world(tmp_path)
    account = FakeAccount(healthy=False, restart_error="exit 1")
    rc, out, receipt = run_check(tmp_path, world, account=account)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "account-gateway"
    assert (account.detached, account.owned) == (0, 1)


def test_the_drill_account_own_makes_the_teardown_stop_a_replacing_gateway() -> None:
    """`own` clears `gateway_preexisted`, which would make `lib.Drill.teardown` detach the replacement instead of stopping it."""
    drill = vm_check.lib.Drill("vmcheck", stdout=io.StringIO())
    drill.gateway_preexisted = True
    vm_check.DrillAccount(drill).own()
    assert drill.gateway_preexisted is False


def test_a_matching_record_reuses_the_gateway(tmp_path: pathlib.Path) -> None:
    """Case 8, reused: the running gateway is the recorded one and the account worktree is unchanged."""
    world = make_world(tmp_path)
    write_gateway_record(world.root, ADIGEST)
    account = FakeAccount()
    rc, out, receipt = run_check(tmp_path, world, account=account)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert account.restarts == []
    assert account.detached == 0
    assert receipt["gateway"] == {
        "mode": "reused",
        "port": int(GATEWAY_PORT),
        "started": int(GATEWAY_STARTED),
    }
    assert [r["desc"] for r in _rows(receipt, "A0")] == [
        "dev gateway reused on port %s (started=%s; its record matches the account worktree)"
        % (GATEWAY_PORT, GATEWAY_STARTED)
    ]


def test_a_gateway_another_writer_restarted_is_restarted_once(tmp_path: pathlib.Path) -> None:
    """Case 8, restarted: the record names an earlier start, so the running gateway is not provably fresh (D4)."""
    world = make_world(tmp_path)
    write_gateway_record(world.root, ADIGEST, started="1791999000")
    account = FakeAccount()
    rc, out, receipt = run_check(tmp_path, world, account=account)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert len(account.restarts) == 1
    assert receipt["gateway"]["mode"] == "restarted"
    assert "is not the recorded one (started=1791999000" in out, out


def test_a_gateway_older_than_the_account_worktree_is_restarted(tmp_path: pathlib.Path) -> None:
    """Case 8, restarted (the reuse-stale-gateway scenario)."""
    scenario_a_gateway_older_than_the_account_worktree_is_restarted(vm_check, tmp_path)


@pytest.mark.parametrize(
    ("account_kwargs", "digest", "says"),
    [
        (
            {"restart_error": "the dev gateway exited during startup"},
            ADIGEST,
            "CRYPTO_KEYS is not set",
        ),
        ({"healthy": False, "healthy_after_restart": False}, ADIGEST, "does not answer"),
        ({}, None, "worktree is unreadable"),
    ],
)
def test_a_gateway_that_cannot_be_proven_fresh_is_account_gateway(
    tmp_path: pathlib.Path, account_kwargs: dict[str, Any], digest: str | None, says: str
) -> None:
    """Case 8, account-gateway: a failed start (with the log tail), a start that never answers, and an account worktree the freshness key cannot read."""
    world = make_world(tmp_path)
    account = FakeAccount(**account_kwargs)
    rc, out, receipt = run_check(tmp_path, world, account=account, digest=digest)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "account-gateway", receipt["reason"]
    assert says in receipt["reason"]["detail"], receipt["reason"]
    assert "NOT VERIFIED (account-gateway)" in out
    # Stopped before any fleet step, and no record names a gateway that is not fresh.
    assert not [c for c in world.rdc_calls() if c[:2] == ["ops", "status"]]
    assert not (world.root / receipt_mod.CACHE_DIR / vm_check.GATEWAY_RECORD).exists()
    assert lock_is_free(tmp_path)


def test_no_drill_or_suite_env_carries_a_credential(tmp_path: pathlib.Path) -> None:
    """Case 9."""
    scenario_no_drill_or_suite_env_carries_a_credential(vm_check, tmp_path)


def test_the_drill_argvs_are_exact(tmp_path: pathlib.Path) -> None:
    """Case 10."""
    world = make_world(tmp_path)
    rc, out, _receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    calls = world.drill_calls()
    assert [c[1:] for c in calls] == [
        ["-m", "rediacc_ci.drills.universe", "--no-restart"],
        ["-m", "rediacc_ci.drills.transfer", "--no-restart"],
        [
            "-m",
            "rediacc_ci.drills.license",
            "--legs",
            "c,d,e,f",
            "--no-restart",
            "--seed-repo",
            "--vm",
            "192.168.111.11",
        ],
    ]
    assert calls[0][0] == sys.executable


def test_a_required_phase_whose_steps_never_ran_is_phase_not_run(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Case 11: A2 planted to do nothing and report success, so the account phase never reaches its drills."""
    monkeypatch.setattr(vm_check.VmCheck, "a2_drills", lambda _self: True)
    world = make_world(tmp_path)
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "phase-not-run", receipt["reason"]
    assert "account" in receipt["reason"]["detail"], receipt["reason"]
    assert receipt["phases"]["account"] == {"required": True, "ran": False}
    assert receipt["phases"]["renet"] == {"required": True, "ran": True}
    assert "account NOT RUN" in out, out


def _class_of(verdict: tuple[str, dict[str, str] | None]) -> str:
    reason = verdict[1]
    assert reason is not None, verdict
    return reason["class"]


def test_verdict_orders_phase_not_run_after_reason_and_before_no_assertions() -> None:
    both = {"renet": {"required": True, "ran": True}, "account": {"required": True, "ran": False}}
    assert _class_of(vm_check.verdict(3, [], None, [], both)) == "phase-not-run"
    assert _class_of(vm_check.verdict(0, [], None, [], both)) == "phase-not-run"
    assert _class_of(vm_check.verdict(3, [], ("fleet-busy", "x"), [], both)) == "fleet-busy"
    assert vm_check.verdict(3, ["V1.2: x"], None, [], both)[0] == receipt_mod.FAILED
    # A phase that is not required may stay unrun; one that ran needs nothing more.
    renet_only = {
        "renet": {"required": True, "ran": True},
        "account": {"required": False, "ran": False},
    }
    assert vm_check.verdict(3, [], None, [], renet_only) == (receipt_mod.VERIFIED, None)
    assert _class_of(vm_check.verdict(0, [], None, [], renet_only)) == "no-assertions"


@pytest.mark.parametrize(
    ("rc", "out", "outcome"),
    [
        (0, drill_passed("universe")[1], vm_check.DRILL_OK),
        (0, "  3 assertions: 3 passed, 0 failed  (1s)\n  drill x PASSED\n", vm_check.DRILL_OK),
        (1, "  3 assertions: 2 passed, 1 failed  (1s)\n  drill x FAILED\n", vm_check.DRILL_FAILED),
        # A failed count wins even over an rc 0 that should not happen.
        (0, "  3 assertions: 2 passed, 1 failed  (1s)\n", vm_check.DRILL_FAILED),
        (
            0,
            "  0 assertions: 0 passed, 0 failed  (0s)\n  drill x SKIPPED (0 ran)\n",
            vm_check.DRILL_SKIP,
        ),
        (0, "  0 assertions: 0 passed, 0 failed  (0s)\n", vm_check.DRILL_SKIP),
        (0, "config-storage enrollment: SKIPPED BY DECLARATION\n", vm_check.DRILL_SKIP),
        (0, "", vm_check.DRILL_SKIP),
        (1, "No usable OS keyring\n", vm_check.DRILL_SETUP),
        (2, "", vm_check.DRILL_SETUP),
        (1, "  3 assertions: 3 passed, 0 failed  (1s)\n  drill x PASSED\n", vm_check.DRILL_SETUP),
        (0, "  3 assertions: 3 passed, 0 failed  (1s)\n", vm_check.DRILL_SETUP),
        # The last summary is the drill's own; an earlier one quoted in its output is not.
        (
            0,
            "  1 assertions: 0 passed, 1 failed\n  5 assertions: 5 passed, 0 failed\n  drill x PASSED\n",
            vm_check.DRILL_OK,
        ),
    ],
)
def test_classify_drill(rc: int, out: str, outcome: str) -> None:
    assert vm_check.classify_drill(vm_check.Result(rc, out))[0] == outcome


def test_an_account_checkout_off_its_pointer_is_said_and_its_receipt_does_not_admit(
    tmp_path: pathlib.Path,
) -> None:
    world = account_only_world(tmp_path, account_checkout="1" * 40)
    rc, out, receipt = run_check(tmp_path, world, "--changed", modified=True)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert "is not the pointer %s" % APTR[:12] in out, out
    assert "worktree is modified" in out, out
    assert receipt["submodules"]["private/account"] == {
        "pointer": APTR,
        "checkout": "1" * 40,
        "modified": True,
    }
    assert receipt_mod.admit(world.root, TREE, DIGEST, {"account"}).code == "checkout-mismatch"


def test_an_uninitialized_account_submodule_records_no_checkout(tmp_path: pathlib.Path) -> None:
    """git -C on an empty submodule directory would answer the console's HEAD."""
    world = make_world(tmp_path, account_checked_out=False)
    rc, out, receipt = run_check(tmp_path, world, modified=None)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert receipt["submodules"]["private/account"]["checkout"] == ""
    assert receipt["submodules"]["private/account"]["modified"] is None
    assert not [c for c in world.calls if c[0] == "git" and c[2].endswith("private/account")]
    assert receipt_mod.admit(world.root, TREE, DIGEST, {"account"}).code == "checkout-mismatch"


def test_receipts_of_an_earlier_schema_are_said_to_no_longer_count(tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path)
    folder = world.root / receipt_mod.CACHE_DIR
    folder.mkdir(parents=True)
    (folder / ("0" * 40 + ".json")).write_text(json.dumps({"schema": 1, "status": "VERIFIED"}))
    rc, out, _receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert "1 receipt(s) of an earlier schema in .ci/cache/vm-check no longer count" in out, out
    (tmp_path / "again").mkdir()
    world2 = make_world(tmp_path / "again")
    rc, out, _receipt = run_check(tmp_path / "again", world2)
    assert "earlier schema" not in out, out


# --------------------------------------------------------------------------- mutants


@pytest.mark.parametrize("name", sorted(MUTANTS))
def test_each_mutant_turns_its_scenario_red(tmp_path: pathlib.Path, name: str) -> None:
    mutant_dir = tmp_path / "mutant"
    mutant_dir.mkdir()
    mutant = load_mutant(name, mutant_dir)
    try:
        with pytest.raises(AssertionError):
            SCENARIOS[name](mutant, tmp_path)
    finally:
        sys.modules.pop(mutant.__name__, None)


# --------------------------------------------------------------------------- helpers


@pytest.mark.parametrize(
    ("image", "os_id", "version", "ok"),
    [
        ("ubuntu-24.04", "ubuntu", "24.04", True),
        ("ubuntu-24.04", "ubuntu", "22.04", False),
        ("rocky-9", "rocky", "9.4", True),
        ("oracle-9", "ol", "9.3", True),
        ("debian-13", "ubuntu", "13", False),
        ("noversion", "ubuntu", "24.04", False),
    ],
)
def test_os_matches(image: str, os_id: str, version: str, ok: bool) -> None:
    assert vm_check.os_matches(image, os_id, version) is ok


def test_fork_tags_fit_the_label_grammar() -> None:
    for tag in vm_check.fork_tags("10141800", "abcdef"):
        assert vm_check.FORK_TAG.match(tag)
        assert len(tag) <= 63
        assert tag == tag.lower()


def test_stamp_age_takes_the_year_that_puts_the_stamp_in_the_past() -> None:
    assert vm_check.stamp_age_s("10141700", NOW) == 3600
    # 31 Dec read on 14 Oct is last year's.
    age = vm_check.stamp_age_s("12312300", NOW)
    assert age is not None
    assert age > 200 * 86400
    assert vm_check.stamp_age_s("13401200", NOW) is None


def test_lock_path_prefers_an_owned_runtime_dir(tmp_path: pathlib.Path) -> None:
    assert vm_check.lock_path({"XDG_RUNTIME_DIR": str(tmp_path)}) == tmp_path / vm_check.LOCK_NAME
    fallback = vm_check.lock_path({"XDG_RUNTIME_DIR": str(tmp_path / "absent")})
    assert fallback.name in (vm_check.LOCK_NAME, "rediacc-vm-check-%d.lock" % os.getuid())


def test_the_npm_script_and_the_drill_table_name_this_module() -> None:
    root = paths.repo_root()
    scripts = json.loads((root / "package.json").read_text())["scripts"]
    assert scripts["vm:check"] == "PYTHONPATH=.ci python3 -m rediacc_ci.drills.vm_check"
    assert run_verbs.DRILL_MODULES["vmcheck"] == "rediacc_ci.drills.vm_check"
    assert "id: 'vm:check'" in (root / "scripts/ci-runner/manifest.ts").read_text()


def test_an_rdc_failure_is_named_by_its_json_error_not_its_progress_lines() -> None:
    """`-o json` puts the error on stdout and progress on stderr; the reason read stderr alone (2026-10-14T23:53Z)."""
    envelope = json.dumps(
        {
            "success": False,
            "errors": [{"code": "LOCAL_EXECUTION_FAILED", "message": "SSH connection error"}],
        }
    )
    res = vm_check.Result(1, envelope, 'Starting CLI\nListing repositories on "w"...\n')
    assert vm_check.rdc_failure(res) == "SSH connection error"
    assert vm_check.rdc_failure(vm_check.Result(1, "", "a\nb\nboom\n")) == "a | b | boom"
    assert vm_check.rdc_failure(vm_check.Result(1, "plain failure\n", "")) == "plain failure"
    empty = vm_check.Result(3, json.dumps({"success": False, "data": {"x": 1}}), "")
    assert vm_check.rdc_failure(empty) == "rc=3 with no error in the CLI's JSON envelope"


def test_a_config_with_no_ssh_key_gets_the_key_the_vms_authorize(tmp_path: pathlib.Path) -> None:
    """Empty credentials made the CLI offer ~/.ssh/id_ed25519 and repo list fail auth (2026-10-15)."""
    world = make_world(tmp_path, cli_key="no", stored_ok=True)
    rc, out, _receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert len(world.key_set) == 1, world.key_set
    assert world.written_in == ["default"], world.written_in
    assert world.key_set[0].endswith("/.renet/staging/.ssh/id_rsa"), world.key_set
    assert "the config had no SSH key; set %s," % world.key_set[0] in out, out


def test_a_config_holding_another_key_is_not_overwritten_and_names_the_fix(
    tmp_path: pathlib.Path,
) -> None:
    world = make_world(tmp_path, cli_key="wrong", stored_ok=True)
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert world.key_set == [], "a config with a key of its own is never overwritten"
    assert "NOT VERIFIED (worker-ssh-key)" in out, out
    assert "All configured authentication methods failed" in out, out
    assert "config ssh set --key" in out, out
    assert receipt.get("status") == "NOT_VERIFIED", receipt


def test_a_cold_run_missing_the_grand_on_another_worker_says_to_leave_a_warm_fleet(
    tmp_path: pathlib.Path,
) -> None:
    """A cold run's fresh VMs never hold the grand, and `ops down` removes them (2026-10-15T00:27Z); off the ops network the step stays the operator's."""
    world = make_world(tmp_path, running=(), grands=(), machines=NON_OPS_MACHINES, stored_ok=True)
    rc, out, _receipt = run_check(tmp_path, world, "--machine", "prod-1")
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert "NOT VERIFIED (parent-grand-missing)" in out, out
    assert "leave the fleet up for vm:check to reuse" in out, out
    assert "ops up --basic, then ./rdc.sh repo create" in out, out
    (tmp_path / "warm").mkdir(exist_ok=True)
    warm = make_world(tmp_path / "warm", grands=(), machines=NON_OPS_MACHINES, stored_ok=True)
    rc, out, _receipt = run_check(tmp_path / "warm", warm, "--machine", "prod-1")
    assert "NOT VERIFIED (parent-grand-missing)" in out, out
    assert "leave the fleet up" not in out, out


def _creates(world: World) -> list[list[str]]:
    return [c for c in world.rdc_calls() if c[:2] == ["repo", "create"]]


@pytest.mark.parametrize("stored_ok", [False, True])
def test_a_missing_grand_on_the_ops_worker_is_created_and_the_run_is_verified(
    tmp_path: pathlib.Path, stored_ok: bool
) -> None:
    """Operator ruling 2026-10-15: the ops VMs are development-only, so creating the grand there is the check's own step."""
    world = make_world(tmp_path, grands=(), stored_ok=stored_ok)
    account = FakeAccount()
    rc, out, receipt = run_check(tmp_path, world, account=account)
    assert rc == vm_check.EXIT_VERIFIED, out
    # A minted token runs under the dev config, where the worker is registered as ops-worker.
    worker = "vm11" if stored_ok else vm_check.OPS_WORKER_NAME
    assert _creates(world) == [["repo", "create", PARENT, "-m", worker, "--size", "2G"]]
    assert PARENT in world.repos
    assert account.minted == (0 if stored_ok else 1)
    credential = "the config's stored token" if stored_ok else "the minted token"
    assert (
        "creating it with ./rdc.sh repo create %s -m %s --size 2G under %s"
        % (
            PARENT,
            worker,
            credential,
        )
        in out
    ), out
    rows = [r for r in receipt["steps"] if r["id"] == "P5"]
    assert len(rows) == 1, rows
    assert rows[0]["verdict"] == "ok"
    assert "created on %s (ops VM %s)" % (worker, WORKER) in rows[0]["desc"], rows[0]
    assert "operator" not in out
    assert TOKEN not in out
    assert TOKEN not in json.dumps(receipt)


STALE_FORK = "%s:vmc-10141500-abcdef-a" % PARENT
FRESH_FORK = "%s:vmc-10141750-abcdef-b" % PARENT


def test_stale_forks_beside_a_missing_grand_are_swept_when_it_is_created(
    tmp_path: pathlib.Path,
) -> None:
    """Review 8b3374e0.2: the create path returned before the sweep, so a stale fork beside a missing grand survived the run."""
    world = make_world(tmp_path, grands=(), extra_repos=(STALE_FORK, FRESH_FORK))
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert len(_creates(world)) == 1
    deleted = [c[2] for c in world.rdc_calls() if c[:2] == ["repo", "delete"]]
    assert deleted[0] == STALE_FORK, deleted
    assert STALE_FORK not in world.repos
    assert FRESH_FORK in world.repos
    rows = [r for r in receipt["steps"] if r["id"] == "P5"]
    assert len(rows) == 1, rows
    assert "created on" in rows[0]["desc"], rows[0]
    assert "1 stale fork(s) swept" in rows[0]["desc"], rows[0]
    assert "stale forks: swept %s" % STALE_FORK in out, out


def test_stale_forks_beside_a_missing_grand_are_swept_when_its_create_fails(
    tmp_path: pathlib.Path,
) -> None:
    world = make_world(
        tmp_path,
        grands=(),
        extra_repos=(STALE_FORK, FRESH_FORK),
        create_rc=1,
        create_err="Machine slot limit reached for this plan",
    )
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "parent-grand-missing"
    assert STALE_FORK not in world.repos
    assert FRESH_FORK in world.repos


def test_a_cold_ops_run_creates_the_grand_and_still_downs_its_fleet(tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path, running=(), grands=())
    rc, out, _receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert len(_creates(world)) == 1
    assert world.rdc_calls()[-1] == ["ops", "down"]
    assert "leave the fleet up" not in out, out


def test_a_failed_grand_create_is_not_verified_and_names_the_cli_error(
    tmp_path: pathlib.Path,
) -> None:
    world = make_world(
        tmp_path, grands=(), create_rc=1, create_err="Machine slot limit reached for this plan"
    )
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "parent-grand-missing"
    detail = receipt["reason"]["detail"]
    assert "creating it on the ops VM failed" in detail, detail
    assert "rc=1: Machine slot limit reached for this plan" in detail, detail
    assert "Creating repository..." not in detail, detail
    assert world.forks_left() == []
    assert not [c for c in world.rdc_calls() if c[:2] == ["repo", "fork"]]


def _forgets(world: World) -> list[list[str]]:
    return [c for c in world.rdc_calls() if c[:2] == ["repo", "delete"] and "--archive-config" in c]


def test_a_grand_only_in_config_is_forgotten_then_created(tmp_path: pathlib.Path) -> None:
    """VC7(b), 2026-10-20: `ops down` destroyed the VM, the config kept the grand, and `repo create` refused 'already exists in config'."""
    world = make_world(tmp_path, grands=(), config_has_parent=True)
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert _forgets(world) == [["repo", "delete", PARENT, "--archive-config", "-y"]]
    assert len(_creates(world)) == 2
    assert PARENT in world.repos
    row = next(r for r in receipt["steps"] if r["id"] == "P5")
    assert row["verdict"] == "ok"
    assert "stale config entry forgotten" in row["evidence"], row


ARCHIVED = (
    {"name": PARENT, "tag": "latest", "guid": "g-ours", "deletedAt": "2999-01-01T00:00:00.000Z"},
    {"name": PARENT, "tag": "latest", "guid": "g-older", "deletedAt": "2020-01-01T00:00:00.000Z"},
    {"name": "other", "tag": "latest", "guid": "g-other", "deletedAt": "2999-01-01T00:00:00.000Z"},
)


def _purges(world: World) -> list[list[str]]:
    return [c for c in world.rdc_calls() if c[:4] == ["repo", "admin", "archive", "purge"]]


def test_the_record_of_a_forgotten_grand_is_purged_again_and_no_other(
    tmp_path: pathlib.Path,
) -> None:
    """2026-12-25: every rebuilt fleet left one more archived record with a disk key of its own in the config."""
    world = make_world(tmp_path, grands=(), config_has_parent=True, archive=ARCHIVED)
    rc, out, _receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert _purges(world) == [["repo", "admin", "archive", "purge", "g-ours", "-y"]]
    assert [r["guid"] for r in world.archive] == ["g-older", "g-other"]


def test_a_refused_purge_is_said_and_costs_no_verdict(tmp_path: pathlib.Path) -> None:
    world = make_world(
        tmp_path, grands=(), config_has_parent=True, archive=ARCHIVED, purge_err="only a person"
    )
    rc, out, _receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert "g-ours" in out
    assert "only a person" in out


def test_a_run_that_archived_nothing_reads_no_archive(tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path, archive=ARCHIVED)
    run_check(tmp_path, world)
    assert not [c for c in world.rdc_calls() if c[:3] == ["repo", "admin", "archive"]]


def test_every_rdc_call_lifts_the_development_renet_hold(tmp_path: pathlib.Path) -> None:
    """2026-11-11: a development CLI holds the machine's renet, so `repo fork --up` left the worker on an older build and V1.1 failed; the run lifts the hold for its own calls."""
    world = make_world(tmp_path)
    rc, out, _receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    calls = [(c, e) for c, e in zip(world.calls, world.envs, strict=True) if c[0] == world.rdc_path]
    assert any(c[1:3] == ["repo", "fork"] for c, _e in calls), "no fork call recorded"
    held = [c for c, e in calls if e.get("REDIACC_NO_PROVISION") != "0"]
    assert not held, held


def test_an_explicit_no_provision_from_the_caller_is_kept(tmp_path: pathlib.Path) -> None:
    """Review 33cb8381.1: the run lifts only the default hold; a caller's REDIACC_NO_PROVISION=1 reaches every rdc call."""
    world = make_world(tmp_path)
    rc, out, _receipt = run_check(tmp_path, world, env={"REDIACC_NO_PROVISION": "1"})
    assert rc == vm_check.EXIT_VERIFIED, out
    envs = [e for c, e in zip(world.calls, world.envs, strict=True) if c[0] == world.rdc_path]
    assert envs
    assert all(e.get("REDIACC_NO_PROVISION") == "1" for e in envs)


def test_an_ambiguous_forget_deletes_each_ref_and_never_reruns_the_bare_forget(
    tmp_path: pathlib.Path,
) -> None:
    """2026-11-10: the per-ref deletes cleared the family, then a for-else reran the bare forget, which answered 'is not in this config' and failed P5."""
    refs = ["%s:vmc-a" % PARENT, "%s:vmc-b" % PARENT]
    world = make_world(tmp_path, grands=(), config_has_parent=True, stale_fork_refs=refs)
    rc, out, _receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert [c[2] for c in _forgets(world)] == [PARENT, *refs]
    assert PARENT in world.repos


def test_an_ambiguous_forget_listing_no_refs_is_not_verified_and_names_the_ambiguity(
    tmp_path: pathlib.Path,
) -> None:
    """Review b852fc5a.1: with no parseable ref there is nothing to delete by tag, so the refusal itself is the verdict."""
    world = make_world(
        tmp_path,
        grands=(),
        config_has_parent=True,
        stale_fork_refs=["%s:vmc-a" % PARENT],
        stale_refs_unlisted=True,
    )
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "parent-grand-missing"
    assert "is ambiguous" in receipt["reason"]["detail"], receipt["reason"]
    assert [c[2] for c in _forgets(world)] == [PARENT]


def test_a_grand_present_on_the_worker_is_never_forgotten(tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path, config_has_parent=True)
    rc, out, _receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert _forgets(world) == []
    assert _creates(world) == []


FOREIGN_RENEWAL = "http://%s:4801/account/api/v1/licenses/renew" % HOST_ADDR


def test_a_grand_licensed_by_another_gateway_is_replaced_before_any_fork(
    tmp_path: pathlib.Path,
) -> None:
    """2026-12-21 (vmc-12212014-d97864): the grand held a licence from the main checkout's gateway, the run's forks one from the proof tree's, and renet refused every fork's up phase as bound to another organization."""
    world = make_world(tmp_path, grand_renewal_url=FOREIGN_RENEWAL, uuid_forks=True)
    old_guid = str(uuid.uuid5(uuid.NAMESPACE_OID, PARENT))
    world.repos[PARENT] = old_guid
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    calls = world.rdc_calls()
    delete = calls.index(["repo", "delete", PARENT, "--now", "-y"])
    create = calls.index(["repo", "create", PARENT, "-m", vm_check.OPS_WORKER_NAME, "--size", "2G"])
    first_fork = next(i for i, c in enumerate(calls) if c[:2] == ["repo", "fork"])
    assert delete < create < first_fork, calls
    assert any(old_guid in script for script in world.purges), world.purges
    assert "holds a licence from http://%s:4801" % HOST_ADDR in out, out
    rows = [r for r in receipt["steps"] if r["id"] == "P5"]
    assert len(rows) == 1, rows
    assert rows[0]["verdict"] == "ok", rows
    assert "replaced the grand licensed by http://%s:4801" % HOST_ADDR in rows[0]["evidence"], rows


@pytest.mark.parametrize(
    "over",
    [
        {"grand_renewal_url": GATEWAY + "/account/api/v1/licenses/renew"},
        {"grand_renewal_url": None},
        {"grand_renewal_url": FOREIGN_RENEWAL, "license_scan_rc": 1},
    ],
    ids=["same-gateway", "no-renewal-url", "unreadable-scan"],
)
def test_a_grand_licensed_by_this_run_or_unread_is_kept(
    tmp_path: pathlib.Path, over: dict[str, Any]
) -> None:
    world = make_world(tmp_path, **over)
    rc, out, _receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert world.license_scans == 1
    assert ["repo", "delete", PARENT, "--now", "-y"] not in world.rdc_calls()
    assert _creates(world) == []
    if over.get("license_scan_rc"):
        assert "the grand's licence origin is unread" in out, out


def test_a_foreign_licensed_grand_off_the_ops_network_is_the_operators(
    tmp_path: pathlib.Path,
) -> None:
    world = make_world(
        tmp_path, grand_renewal_url=FOREIGN_RENEWAL, machines=NON_OPS_MACHINES, stored_ok=True
    )
    world.stored_server = GATEWAY
    rc, out, receipt = run_check(tmp_path, world, "--machine", "prod-1")
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "parent-grand-foreign-licence", receipt["reason"]
    assert "./rdc.sh repo delete %s --now -y" % PARENT in receipt["reason"]["detail"]
    assert ["repo", "delete", PARENT, "--now", "-y"] not in world.rdc_calls()


def test_a_failed_delete_of_a_foreign_licensed_grand_is_not_verified(
    tmp_path: pathlib.Path,
) -> None:
    world = make_world(tmp_path, grand_renewal_url=FOREIGN_RENEWAL, undeletable_suffix=PARENT)
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "parent-grand-foreign-licence", receipt["reason"]
    assert "device busy" in receipt["reason"]["detail"]
    assert _creates(world) == []


def test_renewal_origin_and_scan_entries() -> None:
    assert vm_check.renewal_origin("http://h:1/a/b") == "http://h:1"
    assert vm_check.renewal_origin("not a url") == ""
    assert vm_check.scan_entries('log\n[{"repositoryGuid": "g"}]\n') == [{"repositoryGuid": "g"}]
    assert vm_check.scan_entries("no array") is None
    assert vm_check.scan_entries("[1, 2]") is None
    assert vm_check.scan_entries("[broken") is None


def test_a_missing_grand_absent_from_config_is_created_without_a_forget(
    tmp_path: pathlib.Path,
) -> None:
    world = make_world(tmp_path, grands=())
    rc, out, _receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert _forgets(world) == []


def test_a_failed_forget_is_not_verified_and_names_both_commands(tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path, grands=(), config_has_parent=True, forget_rc=1)
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "parent-grand-missing"
    detail = receipt["reason"]["detail"]
    assert "forgetting it failed" in detail, detail
    assert "--archive-config" in detail, detail
    assert "forget refused" in detail, detail
    assert "already exists in config" in detail, detail
    assert "repo create" in detail, detail
    assert len(_creates(world)) == 1


def test_a_create_still_failing_after_the_forget_names_both_commands(
    tmp_path: pathlib.Path,
) -> None:
    # The archive answers rc 0 but the entry stays: the second create refuses again.
    world = make_world(tmp_path, grands=(), config_has_parent=True, forget_keeps=True)
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    detail = receipt["reason"]["detail"]
    assert "forgot the stale config entry, but creating it still failed" in detail, detail
    assert "--archive-config" in detail, detail
    assert "already exists in config" in detail, detail


def test_a_worker_without_a_datastore_is_set_up_then_the_grand_is_created(
    tmp_path: pathlib.Path,
) -> None:
    """The 2026-10-15 live run: repo create refused 'datastore at /mnt/rediacc is not BTRFS' on a fresh ops VM."""
    world = make_world(tmp_path, grands=(), datastore=False)
    rc, out, _receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    worker = vm_check.OPS_WORKER_NAME
    setups = [c for c in world.rdc_calls() if c[:2] == ["machine", "setup"]]
    assert setups == [["machine", "setup", worker, "--yes"]], setups
    assert len(_creates(world)) == 2
    assert PARENT in world.repos


def test_a_stale_config_entry_on_a_worker_without_a_datastore_is_forgotten_set_up_and_created(
    tmp_path: pathlib.Path,
) -> None:
    """After the forget, the second create's NO_DATASTORE refusal still reaches `machine setup` instead of ending the run."""
    world = make_world(tmp_path, grands=(), config_has_parent=True, datastore=False)
    rc, out, _receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert len(_forgets(world)) == 1
    setups = [c for c in world.rdc_calls() if c[:2] == ["machine", "setup"]]
    assert setups == [["machine", "setup", vm_check.OPS_WORKER_NAME, "--yes"]], setups
    assert PARENT in world.repos


def test_a_failed_datastore_setup_is_not_verified_and_names_it(tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path, grands=(), datastore=False, setup_rc=1)
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "parent-grand-missing"
    assert "machine setup %s failed rc=1" % vm_check.OPS_WORKER_NAME in receipt["reason"]["detail"]
    assert len(_creates(world)) == 1


def test_a_minted_token_sent_to_the_wrong_server_never_creates(tmp_path: pathlib.Path) -> None:
    """The 05:00Z failure, rebuilt: a dev-minted token without its gateway is no credential, and P4 says so before P5 tries a create."""
    world = make_world(tmp_path, grands=())
    rc, out, receipt = run_check(
        tmp_path, world, account=FakeAccount(server=well_known.ACCOUNT_DEFAULT_ORIGIN)
    )
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "account-unavailable", receipt["reason"]
    assert _creates(world) == []


def test_the_minted_token_rides_with_its_gateway(tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path)
    rc, out, _ = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    rdc_envs = [e for c, e in zip(world.calls, world.envs, strict=True) if c[0] == world.rdc_path]
    minted = [e for e in rdc_envs if e.get("REDIACC_TOKEN") == TOKEN]
    assert minted
    assert all(e.get("REDIACC_ACCOUNT_SERVER") == GATEWAY for e in minted)


LOOPBACK_GATEWAY = "http://localhost:%s" % GATEWAY_PORT


def _issuing_envs(world: World) -> list[dict[str, str]]:
    """The environment of every call that makes the CLI issue a licence: the grand's create and the forks."""
    return [e for c, e in _rdc_envs(world) if c[:2] in (["repo", "create"], ["repo", "fork"])]


def test_the_token_names_the_gateway_at_the_address_the_worker_reaches(
    tmp_path: pathlib.Path,
) -> None:
    """Worklist #efddc775: minted over localhost, every fork's and the grand's blob carried a renewalUrl the worker cannot reach. The token names the gateway at this host's VM-network address, so that address is what the account stamps."""
    world = make_world(tmp_path, grands=())
    account = FakeAccount()
    rc, out, receipt = run_check(tmp_path, world, account=account)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert account.hosts == [HOST_ADDR]
    assert account.minted == 1
    issuing = _issuing_envs(world)
    assert len(issuing) == 3, [c for c, _e in _rdc_envs(world)]
    assert {e.get("REDIACC_ACCOUNT_SERVER") for e in issuing} == {GATEWAY}
    p4 = [r for r in receipt["steps"] if r["id"] == "P4"]
    assert len(p4) == 1
    assert GATEWAY in p4[0]["desc"]
    assert "subscription kept" in p4[0]["desc"]


def test_a_cold_fleet_mints_on_localhost_then_on_the_bridge_before_any_issuance(
    tmp_path: pathlib.Path,
) -> None:
    """No interface on the VM network before `ops up`: the token P4 mints on localhost serves the fleet steps only, and is replaced by one minted on the bridge address right after P2."""
    world = make_world(
        tmp_path, running=(), vm_net_addr=None, also_gateways=(LOOPBACK_GATEWAY,), grands=()
    )
    account = FakeAccount()
    rc, out, receipt = run_check(tmp_path, world, account=account)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert account.hosts == ["localhost", HOST_ADDR]
    assert account.minted == 2
    assert "re-minted on this host's VM-network address" in out
    issuing = _issuing_envs(world)
    assert issuing
    assert {e.get("REDIACC_ACCOUNT_SERVER") for e in issuing} == {GATEWAY}
    p4 = [r["desc"] for r in receipt["steps"] if r["id"] == "P4"]
    assert len(p4) == 2
    assert LOOPBACK_GATEWAY in p4[0]
    assert GATEWAY in p4[1]


def test_a_fleet_up_with_no_vm_network_address_never_issues(tmp_path: pathlib.Path) -> None:
    world = make_world(
        tmp_path,
        running=(),
        vm_net_addr=None,
        vm_net_after_up=None,
        also_gateways=(LOOPBACK_GATEWAY,),
        grands=(),
    )
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "fleet-unavailable"
    assert "no licence this run issues could renew" in receipt["reason"]["detail"]
    assert _issuing_envs(world) == []


def _subscription(**over: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "id": "sub-1",
        "planCode": vm_check.ACCOUNT_PLAN,
        "status": "inactive",
        "expiresAt": None,
        "repoLicenseIssuances": {"used": 12, "limit": 2000},
        "maxActivations": 5,
        "machines": {
            "covered": 25,
            "counted": 1,
            "newMachines": 2,
            "newAtOnce": 25,
            "allWait": False,
        },
    }
    body.update(over)
    return body


@pytest.mark.parametrize(
    ("over", "why"),
    [
        ({}, ""),
        ({"status": "active"}, ""),
        ({"expiresAt": "2027-01-01T00:00:00Z"}, ""),
        ({"id": ""}, "no subscription"),
        ({"planCode": "COMMUNITY"}, "plan COMMUNITY"),
        ({"status": "suspended"}, "status suspended"),
        ({"status": "grace"}, "status grace"),
        ({"expiresAt": "2026-01-01T00:00:00Z"}, "expired at"),
        ({"expiresAt": "soon"}, "unreadable expiresAt"),
        ({"repoLicenseIssuances": {"used": 1960, "limit": 2000}}, "1960 of 2000"),
        ({"repoLicenseIssuances": None}, "no repoLicenseIssuances"),
        (
            {"machines": {"newMachines": 25, "newAtOnce": 25, "allWait": False}},
            "no new machine fits (25 of 25)",
        ),
        (
            {"machines": {"covered": 25, "counted": 26, "allWait": True}},
            "new work waits on all machines",
        ),
    ],
)
def test_subscription_reuse_refusal(over: dict[str, Any], why: str) -> None:
    got = vm_check.subscription_reuse_refusal(_subscription(**over), NOW)
    assert (got == "") if not why else (why in got), got


def test_a_404_answer_is_no_subscription() -> None:
    assert vm_check.subscription_reuse_refusal({"error": "No subscription linked"}, NOW)
    assert vm_check.subscription_reuse_refusal(None, NOW) == "no subscription"


class _MintDrill:
    """The lib.Drill surface DrillAccount uses, answering `/portal/subscription` with `body`."""

    def __init__(self, body: Any, port: str = GATEWAY_PORT) -> None:
        self.body = body
        self.port = port
        self.gateway_port_cached = ""
        self.ensured: list[str] = []
        self.minted_for: list[str] = []

    def gateway_port(self) -> str:
        return self.port

    def api_base(self) -> str:
        return "http://127.0.0.1:%s/account/api/v1" % GATEWAY_PORT

    def account_ensure_login(self, email: str, password: str) -> None:
        assert email == vm_check.ACCOUNT_LOGIN
        assert password

    def account_session(self, _email: str, _password: str, _jar: Any) -> bool:
        return True

    def _request(self, method: str, url: str, data: Any, _jar: Any) -> str:
        assert (method, url, data) == ("GET", self.api_base() + "/portal/subscription", None)
        return json.dumps(self.body)

    def account_ensure_subscription(self, email: str, plan: str) -> None:
        assert email == vm_check.ACCOUNT_LOGIN
        self.ensured.append(plan)
        self.body = _subscription(id="sub-new", repoLicenseIssuances={"used": 0, "limit": 2000})

    def account_subscription_id(self, _jar: Any) -> str:
        return str(self.body["id"])

    def account_mint_token(self, _jar: Any, subscription: str, name: str, scopes: list[str]) -> str:
        assert name == vm_check.MINT_LABEL
        assert scopes == list(vm_check.TOKEN_SCOPES)
        self.minted_for.append(subscription)
        return "tok"


def _drill_account(drill: _MintDrill) -> vm_check.DrillAccount:
    return vm_check.DrillAccount(cast("vm_check.lib.Drill", drill))


def test_mint_keeps_a_subscription_that_can_carry_the_run() -> None:
    drill = _MintDrill(_subscription())
    account = _drill_account(drill)
    assert account.mint("p" * 24) == "tok"
    assert drill.ensured == []
    assert drill.minted_for == ["sub-1"]
    assert account.subscription_note() == "subscription kept (12 of 2000 issuances used this month)"


def test_mint_recreates_a_subscription_short_of_issuances() -> None:
    drill = _MintDrill(_subscription(repoLicenseIssuances={"used": 1999, "limit": 2000}))
    account = _drill_account(drill)
    assert account.mint("p" * 24) == "tok"
    assert drill.ensured == [vm_check.ACCOUNT_PLAN]
    assert drill.minted_for == ["sub-new"]
    assert account.subscription_note().startswith("subscription recreated (1999 of 2000")


def test_mint_creates_the_subscription_a_login_lacks() -> None:
    drill = _MintDrill({"error": "No subscription linked"})
    account = _drill_account(drill)
    account.mint("p" * 24)
    assert drill.ensured == [vm_check.ACCOUNT_PLAN]
    assert drill.minted_for == ["sub-new"]


@pytest.mark.parametrize(
    ("host", "port", "want"),
    [
        (HOST_ADDR, GATEWAY_PORT, GATEWAY),
        ("localhost", GATEWAY_PORT, LOOPBACK_GATEWAY),
        ("", GATEWAY_PORT, ""),
        (HOST_ADDR, "", ""),
    ],
)
def test_drill_account_server_url_names_the_host(host: str, port: str, want: str) -> None:
    assert _drill_account(_MintDrill(None, port=port)).server_url(host) == want


def test_an_unknown_gateway_address_is_account_unavailable(tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path)
    rc, out, receipt = run_check(tmp_path, world, account=FakeAccount(server=""))
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "account-unavailable"
    assert "address is unknown" in receipt["reason"]["detail"]


@pytest.mark.parametrize(
    ("ip", "ok"),
    [
        ("192.168.111.11", True),
        ("192.168.111.1", True),
        ("192.168.112.11", False),
        ("203.0.113.7", False),
        ("192.168.111.11.example.com", False),
        ("192.168.111", False),
        ("192.168.111.256", False),
        ("192.168.111.x", False),
        ("", False),
        ("::ffff:192.168.111.11", False),
    ],
)
def test_is_ops_vm_ip(ip: str, ok: bool) -> None:
    assert vm_check.is_ops_vm_ip(ip) is ok


@pytest.mark.parametrize(
    ("key_show", "says"),
    [
        ("fail", "config ssh show gave no key state (rc=1: config is locked)"),
        ("nodata", "config ssh show gave no key state (its JSON has no data.embedded)"),
        ("notjson", "config ssh show gave no key state (its output is not JSON)"),
        ("array", "config ssh show gave no key state (its JSON is a list, not an object)"),
        ("datastr", "config ssh show gave no key state (its JSON data is a str, not an object)"),
    ],
)
def test_an_unreadable_key_state_changes_nothing_and_p5_judges(
    tmp_path: pathlib.Path, key_show: str, says: str
) -> None:
    world = make_world(tmp_path, key_show=key_show, stored_ok=True)
    rc, out, _receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert world.key_set == [], "an unreadable key state must not set a key"
    assert says in out, out


@pytest.mark.parametrize(
    ("raw", "state"),
    [
        ('{"data": {"embedded": "no"}}', ("no", "")),
        ('{"data": {}}', (None, "its JSON has no data.embedded")),
        ('{"data": null}', (None, "its JSON has no data.embedded")),
        ("{}", (None, "its JSON has no data.embedded")),
        ("[]", (None, "its JSON is a list, not an object")),
        ('"x"', (None, "its JSON is a str, not an object")),
        ('{"data": "x"}', (None, "its JSON data is a str, not an object")),
        ('{"data": []}', (None, "its JSON data is a list, not an object")),
        ("config ssh: ok", (None, "its output is not JSON")),
        ("", (None, "its output is not JSON")),
    ],
)
def test_key_state_tells_not_json_from_json_of_the_wrong_shape(
    raw: str, state: tuple[Any, str]
) -> None:
    """Review e9309c59.1: `[]` and `{"data": "x"}` are JSON, and were reported as not JSON."""
    assert vm_check.key_state(raw) == state


def test_an_unreadable_key_state_on_a_keyless_config_sets_nothing_and_p5_names_the_key(
    tmp_path: pathlib.Path,
) -> None:
    """Review edb5f14e.2: with a config that really has no key, the early return must set nothing, so the run reaches P5 and stops at the ssh refusal with the fix named."""
    world = make_world(tmp_path, key_show="fail", cli_key="no", stored_ok=True)
    rc, out, _receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert world.key_set == [], "an unreadable key state must not set a key"
    assert "NOT VERIFIED (worker-ssh-key)" in out, out
    assert "config ssh set --key" in out, out


# --------------------------------------------------------------------------- the 2026-10-15 V-step harness defects


@pytest.mark.parametrize("name", sorted(set(SCENARIOS) - {"pass-on-zero-steps"}))
def test_each_mutant_scenario_is_green_unmutated(tmp_path: pathlib.Path, name: str) -> None:
    """A mutant scenario that fails for another reason proves nothing, so each one also passes on the real module."""
    SCENARIOS[name](vm_check, tmp_path)


def test_a_present_vi_is_used_and_sed_is_not(tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path, vi=True)
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    commands = [c[4] for c in world.rdc_calls() if c[:2] == ["term", "connect"]]
    assert vm_check.VI_WRITE in commands
    assert vm_check.SED_WRITE not in commands
    assert [r["verdict"] for r in _rows(receipt, "V1.3") if r["desc"] == "A: vi writes ~/v"] == [
        "ok"
    ]


def test_sync_created_directories_are_owned_and_existing_ones_keep_their_owner(
    tmp_path: pathlib.Path,
) -> None:
    world = make_world(tmp_path)
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    rows = {r["desc"]: r["verdict"] for r in _rows(receipt, "V1.5")}
    run = receipt.get("run_id", "")
    owned = [d for d in rows if d.startswith("created by --remote")]
    assert len(owned) == 8, rows
    assert all(rows[d] == "ok" for d in owned), rows
    kept = [d for d in rows if d.startswith("an existing directory") and d.endswith("root:root")]
    assert len(kept) == 1, (rows, run)
    assert rows[kept[0]] == "ok", (rows, run)


def test_a_root_owned_new_directory_fails_v15(tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path, root_parents=True)
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_FAILED, out
    failed = [r["desc"] for r in _rows(receipt, "V1.5") if r["verdict"] == "FAIL"]
    assert any(d.startswith("created by --remote-file") for d in failed), failed
    assert any(d.startswith("created by --remote:") for d in failed), failed
    assert not any(d.startswith("an existing directory") for d in failed), failed


def test_a_symlink_that_reaches_the_remote_fails_v15(tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path, sync_keeps_links=True)
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_FAILED, out
    failed = [r["desc"] for r in _rows(receipt, "V1.5") if r["verdict"] == "FAIL"]
    assert "the link is absent on the remote (a privileged sync carries no symlink)" in failed, (
        failed
    )


def test_a_linux_alias_in_home_is_found_too(tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path, alias_home="linux")
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    built = next(r for r in _rows(receipt, "V1.7") if r["desc"].startswith("ssh config for"))
    assert str(tmp_path / "home" / ".ssh" / vm_check.ALIAS_CONFIG) in built["desc"], built


def test_a_missing_alias_block_fails_v17_naming_where_it_looked(tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path, alias_written=False)
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_FAILED, out
    row = next(r for r in _rows(receipt, "V1.7") if r["verdict"] == "FAIL")
    assert "is in a config_rediacc" in row["desc"], row
    assert "searched" in row["evidence"], row
    assert not [c for c in world.calls if c[0] == "sftp"]


def test_sftp_refused_reads_failure_status_lines_only_for_the_named_path() -> None:
    b = well_known.DATASTORE_PATH + "/mounts/guid-b"
    assert vm_check.sftp_refused('dest open "%s/vmc-sftp": Failure' % b, b)
    assert vm_check.sftp_refused('remote setstat "%s/.rediacc.json": Failure' % b, b)
    assert vm_check.sftp_refused('sftp> put x\nremote setstat "%s": Failure\n' % b, b)
    # Another path, a prefix look-alike, no path, and connection-level failures are not refusals.
    a = well_known.DATASTORE_PATH + "/mounts/guid-a"
    assert not vm_check.sftp_refused('dest open "%s/x": Failure' % a, b)
    assert not vm_check.sftp_refused('dest open "%sx/y": Failure' % b, b)
    assert not vm_check.sftp_refused('dest open "%s/x": Failure' % b)
    assert not vm_check.sftp_refused("Connection closed", b)
    assert not vm_check.sftp_refused(
        "ssh: Could not resolve hostname rediacc-x: Name or service not known\r\nConnection closed",
        b,
    )
    assert not vm_check.sftp_refused("u@h: Permission denied (publickey).\nConnection closed", b)


@pytest.mark.parametrize(
    ("value", "spelled"),
    [
        ("C:/Users/dev/.ssh/k", "/mnt/c/Users/dev/.ssh/k"),
        ('"D:\\Users\\a b\\.ssh\\k"', "/mnt/d/Users/a b/.ssh/k"),
        ("/home/dev/.ssh/k", "/home/dev/.ssh/k"),
        ("~/.ssh/k", "~/.ssh/k"),
    ],
)
def test_drive_path_spells_windows_drives_for_wsl(value: str, spelled: str) -> None:
    assert vm_check.drive_path(value) == spelled


def test_a_failed_vi_probe_is_a_failed_row_not_an_absence(tmp_path: pathlib.Path) -> None:
    """Review 5a9861e8.2: an ssh failure answering the probe (rc 255) established nothing about vi, so no sed fallback runs and nothing claims vi is absent."""
    world = make_world(tmp_path, vi=False, vi_probe_rc=255)
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_FAILED, out
    rows = [s for s in receipt["steps"] if "vi probe answered" in s["desc"]]
    assert len(rows) == 1
    assert rows[0]["verdict"] == "FAIL"
    assert not [s for s in receipt["steps"] if "vi absent" in s["desc"]]


def test_a_vi_probe_that_exits_0_with_nothing_is_a_failed_row(tmp_path: pathlib.Path) -> None:
    """Review f434e6dc.3: `command -v vi` printing nothing at rc 0 answered neither present nor absent, so it is a failed row and no sed fallback claims vi absent."""
    world = make_world(tmp_path, vi=False, vi_probe_rc=0)
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_FAILED, out
    assert [s["verdict"] for s in receipt["steps"] if "vi probe answered" in s["desc"]] == ["FAIL"]
    assert not [s for s in receipt["steps"] if "vi absent" in s["desc"]]


def test_alias_block_finds_a_later_pattern_and_stops_at_match() -> None:
    """Review 5a9861e8.4: a Host line lists several patterns, and a Match block's directives are not the alias's."""
    text = "Host other want\n  HostName 2\nMatch host x\n  User root\n"
    assert vm_check.alias_block(text, "want") == ["HostName 2"]


def test_alias_block_reads_only_the_named_host() -> None:
    text = "Host other\n  HostName 1\n\nHost want extra\n  HostName 2\n\n  # note\n  Port 22\nHost z\n  X 1\n"
    assert vm_check.alias_block(text, "want") == ["HostName 2", "Port 22"]
    assert vm_check.alias_block(text, "missing") is None
    assert vm_check.alias_block(text, "z") == ["X 1"]


# --------------------------------------------------------------------------- licence state of deleted forks


def test_teardown_purges_the_licence_state_of_this_runs_deleted_forks(
    tmp_path: pathlib.Path,
) -> None:
    """renet keeps a deleted repo's blobs and `license renew` retries every one: on 2026-10-20 21 of 22 blobs on the ops worker were vm:check forks deleted days before."""
    world = make_world(tmp_path, uuid_forks=True, extra_repos=[STALE_FORK])
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    stale = world.repos.get(STALE_FORK) or str(uuid.uuid5(uuid.NAMESPACE_OID, STALE_FORK))
    forks = [f["guid"] for f in receipt["forks"]]
    assert len(world.purges) == 2, world.purges
    # The P5 sweep purges the stale fork it deleted; T purges this run's two forks, and nothing else.
    assert stale in world.purges[0]
    assert all(g in world.purges[1] for g in forks)
    assert world.repos["%s" % PARENT] not in "".join(world.purges)
    assert receipt["teardown"] == {"ok": True, "leftovers": []}


def test_a_purge_that_keeps_a_guid_is_a_teardown_leftover(tmp_path: pathlib.Path) -> None:
    world = make_world(
        tmp_path, uuid_forks=True, purge_rc=1, purge_out="KEPT x: renet still lists it\n"
    )
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "teardown-failed"
    assert "licence state of this run's forks" in receipt["reason"]["detail"]
    assert "KEPT x" in receipt["reason"]["detail"]


def test_a_sweep_purge_that_fails_is_a_teardown_leftover(tmp_path: pathlib.Path) -> None:
    """A stale fork whose licence blob the P5 sweep could not purge keeps the run off VERIFIED, as a teardown purge does."""
    world = make_world(
        tmp_path,
        uuid_forks=True,
        extra_repos=[STALE_FORK],
        purge_rc=1,
        purge_out="KEPT x: renet still lists it\n",
    )
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "teardown-failed"
    assert "licence state of the swept forks" in receipt["reason"]["detail"]


def test_a_fork_guid_that_is_not_a_uuid_is_left_alone_and_said(tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path)
    rc, out, _receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert world.purges == []
    assert "is not a repository guid" in out


# --------------------------------------------------------------------------- drill evidence

LICENSE_FAILED_OUT = (
    "  01  PASS  the installed blob carries a renewalUrl\n"
    "  02  FAIL  the machine can reach that URL (a localhost baseUrl would fail here)\n"
    "\n=== drill license summary ===\n"
    "  ##   RESULT ASSERTION\n"
    "  01   PASS   the installed blob carries a renewalUrl\n"
    "  02   \x1b[0;31mFAIL\x1b[0m   the machine can reach that URL (a localhost baseUrl would fail here)\n"
    "  03   FAIL   the machine holds no rdc config and no account token\n"
    "  -------------------------------------------------------------\n"
    "  3 assertions: 1 passed, 2 failed  (41s)\n"
    "  drill license FAILED\n"
)
PAYLOAD_TAIL = '    | {"license":{"payload":"eyJ2ZXJzaW9uIjoyLCJzdWJzY3JpcHRpb25JZCI6IjFm"}}\n'


def test_failed_assertions_reads_only_the_summary_table() -> None:
    assert vm_check.failed_assertions(LICENSE_FAILED_OUT) == [
        "02 the machine can reach that URL (a localhost baseUrl would fail here)",
        "03 the machine holds no rdc config and no account token",
    ]
    assert vm_check.failed_assertions("  02  FAIL  x\n") == []


def test_a_failed_drill_names_its_assertions_not_the_last_dump() -> None:
    """2026-10-20: the detail was the tail of the last failure dump, a base64 licence payload."""
    outcome, detail = vm_check.classify_drill(vm_check.Result(1, LICENSE_FAILED_OUT, PAYLOAD_TAIL))
    assert outcome == vm_check.DRILL_FAILED
    assert detail.startswith("2 of 3 assertions failed: 02 the machine can reach that URL")
    assert "03 the machine holds no rdc config" in detail
    assert "payload" not in detail


def test_a_failed_drill_keeps_its_full_output_and_the_receipt_names_the_assertions(
    tmp_path: pathlib.Path,
) -> None:
    world = make_world(tmp_path, drills={"license": (1, LICENSE_FAILED_OUT)})
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_FAILED, out
    row = next(r for r in receipt["steps"] if r["id"] == "A2.3")
    assert row["failedAssertions"] == [
        "02 the machine can reach that URL (a localhost baseUrl would fail here)",
        "03 the machine holds no rdc config and no account token",
    ]
    log_file = world.root / row["log"]
    assert log_file.is_file()
    assert "drill license summary" in log_file.read_text()
    assert row["log"].startswith(receipt["runDir"] + "/")
    assert receipt["runDir"] == "%s/runs/%s" % (receipt_mod.CACHE_DIR, receipt["runId"])
    assert "FAIL 02 the machine can reach that URL" in out
    assert "02 the machine can reach that URL" in receipt["reason"]["detail"]
    # Every suite and drill keeps its log, green ones included.
    assert all(r.get("log") for r in receipt["steps"] if r["id"] in ("A1.1", "A2.1", "A2.2"))


def test_the_kept_log_is_scrubbed_of_the_minted_token(tmp_path: pathlib.Path) -> None:
    world = make_world(
        tmp_path, drills={"universe": (0, "echo %s\n" % TOKEN + drill_passed("universe")[1])}
    )
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    row = next(r for r in receipt["steps"] if r["id"] == "A2.1")
    text = (world.root / row["log"]).read_text()
    assert TOKEN not in text
    assert "<token>" in text


def test_only_the_newest_run_directories_are_kept(tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path)
    runs = world.root / receipt_mod.CACHE_DIR / vm_check.RUNS_DIR
    for i in range(vm_check.RUNS_KEEP + 5):
        old = runs / ("vmc-old-%02d" % i)
        old.mkdir(parents=True)
        os.utime(old, (1000 + i, 1000 + i))
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    kept = sorted(d.name for d in runs.iterdir())
    assert len(kept) == vm_check.RUNS_KEEP
    assert receipt["runId"] in kept
    assert "vmc-old-00" not in kept


def test_the_gateway_record_is_not_counted_as_an_old_receipt(tmp_path: pathlib.Path) -> None:
    """Review 2fa7d53d.1: gateway.json has no schema key and was counted as an earlier-schema receipt."""
    world = make_world(tmp_path)
    folder = world.root / receipt_mod.CACHE_DIR
    folder.mkdir(parents=True)
    (folder / vm_check.GATEWAY_RECORD).write_text(
        json.dumps({"port": str(well_known.ACCOUNT_DEV_PORT), "started": "1"})
    )
    rc, out, _receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert "earlier schema" not in out, out


def test_p1_reads_the_one_bin_renet(tmp_path: pathlib.Path) -> None:
    """P1's `go version -m` reads the one licensed `bin/renet` (agent/plans/PLAN-production-key-only.md Design 6); there is no other build directory to read."""
    world = make_world(tmp_path)
    rc, out, _receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    read = [c[3] for c in world.calls if c[:3] == ["go", "version", "-m"]]
    assert read, "P1 never read the binary's build info"
    assert all(p.endswith("/private/renet/bin/renet") for p in read), read


# ----------------------------------------------------------------------------- external area legs


def run_areas(
    tmp_path: pathlib.Path,
    monkeypatch: pytest.MonkeyPatch,
    world: World,
    areas: set[str],
) -> tuple[int, str, dict[str, Any]]:
    """A run on `world` whose trigger is set by hand: the renet side required, the account side not, and `areas` touched (the fake root is no git repository, so no diff names them)."""

    def trigger(self: vm_check.VmCheck) -> bool:
        self.areas = frozenset(areas)
        self.phases[vm_check.SIDE_ACCOUNT]["required"] = False
        self.trigger_info = {
            "base": "origin/main",
            "via": "test",
            "hits": ["private/renet/x.go"],
            "sides": ["renet"],
            "areas": [a for a in vm_check.trigger.AREAS if a in areas],
        }
        return True

    monkeypatch.setattr(vm_check.VmCheck, "_evaluate_trigger", trigger)
    return run_check(tmp_path, world, "--changed")


def _leg(receipt: dict[str, Any], area: str, leg_id: str) -> dict[str, Any]:
    return next(leg for leg in receipt["areas"][area]["legs"] if leg["id"] == leg_id)


def _call_index(world: World, pred: Any) -> int:
    return next(i for i, c in enumerate(world.calls) if pred(c))


TWO_WORKERS = [BRIDGE, WORKER, NET + ".12"]


def test_an_external_leg_is_run_and_its_pass_credits_the_area(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The multi-vm leg's two-worker fleet is not up (only .1 and .11 run): the check brings it up with the recipe's `./rdc.sh ops up`, writes the e2e env, runs suite 11 after the base battery and after its own forks are gone, and the pass makes the run VERIFIED."""
    world = make_world(tmp_path)
    rc, out, receipt = run_areas(tmp_path, monkeypatch, world, {"multi-vm"})
    assert rc == vm_check.EXIT_VERIFIED, out
    leg = _leg(receipt, "multi-vm", "multi-machine-11")
    assert leg["status"] == "ok", leg
    assert "2 test(s) passed" in leg["detail"]
    row = _rows(receipt, "X.multi-machine-11")[0]
    assert row["verdict"] == "ok"
    assert row["log"].endswith(".log")
    # The fleet came up with the recipe's topology: a full `ops up` (no --basic), and .12 now runs.
    ups = [c for c in world.rdc_calls() if c[:2] == ["ops", "up"]]
    assert ups == [["ops", "up"]], ups
    assert set(TWO_WORKERS) <= set(receipt["fleet"]["ips"])
    # Both commands ran, the env first, from the console root.
    assert len(world.bash_cmds) == 2
    assert "rediacc_ci.env.create_e2e_env" in world.bash_cmds[0]
    assert '--vm-workers "11 12"' in world.bash_cmds[0]
    assert "--test 11-multi-machine --fail-on-skip" in world.bash_cmds[1]
    assert all(c.startswith("cd %s && " % shlex.quote(str(world.root))) for c in world.bash_cmds)
    # After the whole battery, and after this run's forks were deleted.
    first_bash = _call_index(world, lambda c: c[:2] == ["bash", "-c"])
    last_delete = max(
        i
        for i, c in enumerate(world.calls)
        if c[0] == world.rdc_path and c[1:3] == ["repo", "delete"]
    )
    assert last_delete < first_bash
    ids = _ids(receipt)
    assert ids.index("X.multi-machine-11") > max(ids.index(s) for s in V_STEPS)
    assert world.forks_left() == []
    # The suite never sees the minted token or the dev-config switch.
    bash_envs = [e for c, e in zip(world.calls, world.envs, strict=True) if c[:2] == ["bash", "-c"]]
    assert bash_envs
    assert all(not set(DRILL_ENV_SCRUB) & set(e) for e in bash_envs)
    # A0 ran for the leg's licensing even though the account side is not required.
    assert "A0" in ids
    assert _rows(receipt, "XR")[0]["verdict"] == "ok"
    assert receipt["status"] == receipt_mod.VERIFIED


def test_a_failing_external_leg_fails_the_area_and_names_the_test(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    failing = e2e_output(reachable="passed", push_pull="failed")
    world = make_world(tmp_path, running=TWO_WORKERS, external={"11-multi-machine": (1, failing)})
    rc, out, receipt = run_areas(tmp_path, monkeypatch, world, {"multi-vm"})
    assert rc == vm_check.EXIT_FAILED, out
    assert receipt["status"] == receipt_mod.FAILED
    assert "X.multi-machine-11" in receipt["reason"]["detail"]
    leg = _leg(receipt, "multi-vm", "multi-machine-11")
    assert leg["status"] == "failed", leg
    assert "1 of 2 test(s) failed" in leg["detail"]
    assert "--test 11-multi-machine" in leg["detail"]
    row = _rows(receipt, "X.multi-machine-11")[0]
    assert row["verdict"] == "FAIL"
    assert any("push_pull" in f for f in row["failedAssertions"])
    # A fleet already up is reused, never started again.
    assert not [c for c in world.rdc_calls() if c[:2] == ["ops", "up"]]


def test_a_fleet_that_cannot_be_brought_up_is_a_real_not_verified(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The base fleet runs, so only the leg's `ops up` is tried, and it fails: the leg is NOT_VERIFIED naming the command and its error, the suite never runs, and nothing is skipped quietly."""
    world = make_world(tmp_path, ops_up_rc=1)
    rc, out, receipt = run_areas(tmp_path, monkeypatch, world, {"multi-vm"})
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "area-not-verified"
    assert "multi-vm/multi-machine-11" in receipt["reason"]["detail"]
    leg = _leg(receipt, "multi-vm", "multi-machine-11")
    assert leg["status"] == "not-verified", leg
    assert "the fleet could not be brought up" in leg["detail"]
    assert "./rdc.sh --config dev ops up rc=1" in leg["detail"]
    assert "domain failed to start" in leg["detail"]
    assert world.bash_cmds == []
    assert receipt["phases"]["renet"]["ran"] is True


def test_a_fleet_whose_recipe_is_not_runnable_is_not_verified_and_the_other_leg_still_runs(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A prose recipe is NOT_VERIFIED, saying so, and the area's other leg still runs. No live fleet has one any more (see the next test), so the case is planted."""
    prose = vm_check.trigger.Fleet("second-group", ("192.168.112.5",), "boot group B by hand")
    monkeypatch.setitem(vm_check.trigger.MAP.fleets, "second-group", prose)
    world = make_world(tmp_path, running=TWO_WORKERS)
    rc, out, receipt = run_areas(tmp_path, monkeypatch, world, {"migrate"})
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert _leg(receipt, "migrate", "cli-migrate-23")["status"] == "ok"
    dual = _leg(receipt, "migrate", "dual-group-18")
    assert dual["status"] == "not-verified", dual
    assert "not the machine-runnable shape" in dual["detail"]
    assert "migrate/dual-group-18" in receipt["reason"]["detail"]
    assert "migrate/cli-migrate-23" not in receipt["reason"]["detail"]


def test_an_e2e_setup_that_resets_the_worker_gets_the_parent_grand_recreated(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    world = make_world(tmp_path, running=TWO_WORKERS, e2e_resets=True)
    rc, out, receipt = run_areas(tmp_path, monkeypatch, world, {"multi-vm"})
    assert rc == vm_check.EXIT_VERIFIED, out
    restore = _rows(receipt, "XR")
    assert len(restore) == 1, restore
    assert restore[0]["verdict"] == "ok", restore
    assert "created" in restore[0]["desc"]
    assert PARENT in world.repos
    first_bash = _call_index(world, lambda c: c[:2] == ["bash", "-c"])
    create = _call_index(world, lambda c: c[0] == world.rdc_path and c[1:3] == ["repo", "create"])
    assert create > first_bash
    # The worker's host keys are pinned again before the grand is looked for: a reset recreates the VM.
    assert [c for c in world.calls[first_bash:create] if c[1:3] == ["machine", "scan-keys"]]


def test_an_e2e_run_that_passed_no_test_is_not_verified(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    world = make_world(
        tmp_path, running=TWO_WORKERS, external={"11-multi-machine": (0, "Running 0 tests\n")}
    )
    rc, out, receipt = run_areas(tmp_path, monkeypatch, world, {"multi-vm"})
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    leg = _leg(receipt, "multi-vm", "multi-machine-11")
    assert leg["status"] == "not-verified"
    assert "no test reported passed" in leg["detail"]


def test_a_failed_env_write_is_not_verified_and_the_suite_never_runs(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    world = make_world(
        tmp_path, running=TWO_WORKERS, external={"create_e2e_env": (1, "budget exceeded\n")}
    )
    rc, out, receipt = run_areas(tmp_path, monkeypatch, world, {"multi-vm"})
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    leg = _leg(receipt, "multi-vm", "multi-machine-11")
    assert leg["status"] == "not-verified"
    assert "setup command 1 of 2 failed" in leg["detail"]
    assert len(world.bash_cmds) == 1


def test_a_battery_failure_still_runs_the_external_legs(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Keep-going: an external leg depends on no battery assertion (its fleet comes from P0-P4 and its own recipe), so a red V-step no longer skips it; the leg's own row is judged and the run stays FAILED on the V-step. CONTROL: with the old skip, no bash command runs and the leg is not-run."""
    world = make_world(tmp_path, running=TWO_WORKERS, ro_breach=True)
    rc, out, receipt = run_areas(tmp_path, monkeypatch, world, {"multi-vm"})
    assert rc == vm_check.EXIT_FAILED, out
    assert len(world.bash_cmds) == 2, world.bash_cmds
    assert "the external legs still run" in out, out
    assert _rows(receipt, "X.multi-machine-11")[0]["verdict"] == "ok"
    assert _leg(receipt, "multi-vm", "multi-machine-11")["status"] == "ok"
    assert receipt["status"] == receipt_mod.FAILED


def test_one_run_records_every_independent_failure(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Tonight's chain in one run: a red account suite, a red V-step and a red external leg are three independent findings, and the receipt holds a FAIL row for each, with the reason naming the first and counting the rest. CONTROL: a run that stops at its first red records only A1.1."""
    failing = e2e_output(reachable="passed", push_pull="failed")
    world = make_world(
        tmp_path,
        running=TWO_WORKERS,
        ro_breach=True,
        suites={"A1.1": (1, "FAIL a.test.ts\n1 failed\n")},
        external={"11-multi-machine": (1, failing)},
    )

    def trigger(self: vm_check.VmCheck) -> bool:
        self.areas = frozenset({"multi-vm"})
        self.trigger_info = {
            "base": "origin/main",
            "via": "test",
            "hits": ["private/renet/x.go", "private/account/src/x.ts"],
            "sides": ["account", "renet"],
            "areas": ["multi-vm"],
        }
        return True

    monkeypatch.setattr(vm_check.VmCheck, "_evaluate_trigger", trigger)
    rc, out, receipt = run_check(tmp_path, world, "--changed")
    assert rc == vm_check.EXIT_FAILED, out
    failed = [r["id"] for r in receipt["steps"] if r["verdict"] == "FAIL"]
    assert "A1.1" in failed, failed
    assert any(i.startswith("V1.") for i in failed), failed
    assert "X.multi-machine-11" in failed, failed
    detail = receipt["reason"]["detail"]
    assert "more failed:" in detail, detail
    assert "X.multi-machine-11" in detail, detail


def test_a_failed_v11_skips_only_the_steps_that_need_the_forks(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """V1.2-V1.7 and the extra drills that drag V1.1 in need the forks V1.1 failed to make, so each is a skip row naming V1.1; U1 and the extra drills that need only P5 still run. CONTROL: the old early return records no U1 row and no skip row."""

    def red_forks(self: vm_check.VmCheck) -> bool:
        return self.check("V1.1", "fork refused (planted)", False, evidence="planted")

    monkeypatch.setattr(vm_check.VmCheck, "v1_1_forks", red_forks)
    world = make_world(tmp_path)
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_FAILED, out
    needs_forks = [
        s for s in V_STEPS if s not in ("P5", "V1.1") and "V1.1" in vm_check.VmCheck._ONLY_DEPS[s]
    ]
    assert {"V1.2", "V1.7"} <= set(needs_forks), needs_forks
    for step in needs_forks:
        rows = _rows(receipt, step)
        assert [r["verdict"] for r in rows] == ["skip"], (step, rows)
        assert "needs V1.1, which failed" in rows[0]["desc"], rows
    independent = [s for s in V_STEPS if s not in needs_forks and s not in ("P5", "V1.1")]
    assert "U1" in independent
    for step in independent:
        assert [r["verdict"] for r in _rows(receipt, step)] == ["ok"], step
    assert receipt["reason"]["detail"].startswith("V1.1: fork refused (planted)"), receipt


def test_a_missing_parent_skips_its_dependents_and_runs_the_rest(tmp_path: pathlib.Path) -> None:
    """P5 cannot judge (no grand on a non-ops worker): every step that needs P5 is a skip row naming it, U1 still runs, and the run stays NOT_VERIFIED parent-grand-missing. CONTROL: a run stopped by P5 records no U1 row."""
    world = make_world(tmp_path, **NOT_VERIFIED_CASES["parent-grand-missing"])
    rc, out, receipt = run_check(tmp_path, world, "--machine", "prod-1")
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "parent-grand-missing"
    assert [r["verdict"] for r in _rows(receipt, "U1")] == ["ok"], _ids(receipt)
    assert [r["verdict"] for r in _rows(receipt, "V1.1")] == ["skip"]
    assert (
        "needs P5, which could not judge (parent-grand-missing" in _rows(receipt, "V1.1")[0]["desc"]
    )


@pytest.mark.parametrize(
    ("up", "want"),
    [
        ("./rdc.sh --config dev ops up --basic", ({}, ["--config", "dev", "ops", "up", "--basic"])),
        ("./rdc.sh --config dev ops up", ({}, ["--config", "dev", "ops", "up"])),
        (
            "VM_WORKERS='11 12' VM_CEPH_NODES='21 22 23' ./rdc.sh --config dev ops up",
            (
                {"VM_WORKERS": "11 12", "VM_CEPH_NODES": "21 22 23"},
                ["--config", "dev", "ops", "up"],
            ),
        ),
        (
            "./rdc.sh --config dev ops up --os ubuntu-24.04",
            ({}, ["--config", "dev", "ops", "up", "--os", "ubuntu-24.04"]),
        ),
        # A bare `./rdc.sh ops up` runs under the production default config (review c124eedc.2).
        ("./rdc.sh ops up", None),
        ("./rdc.sh ops up --basic, then group B as ct-tests.yml does", None),
        ("private/renet/bin/renet ops up --force", None),
        ("./rdc.sh ops down", None),
        ("./rdc.sh ops up --os", None),
        ("./rdc.sh ops up; rm -rf /", None),
        ("VM_WORKERS='11 ./rdc.sh ops up", None),
    ],
)
def test_fleet_up_plan_admits_only_the_runnable_shape(up: str, want: Any) -> None:
    fleet = vm_check.trigger.Fleet("f", (BRIDGE,), up)
    assert vm_check.fleet_up_plan(fleet) == want


def test_every_mapped_fleet_is_runnable() -> None:
    """The live map: a prose recipe leaves an area vm:check can never verify, which the push guard then refuses."""
    unrunnable = sorted(
        name
        for name, f in vm_check.trigger.MAP.fleets.items()
        if vm_check.fleet_up_plans(f) is None
    )
    assert unrunnable == []


def test_a_fleet_recipe_owns_its_subnet_and_the_plain_recipe_the_rest() -> None:
    fleet = vm_check.trigger.MAP.fleets["second-group"]
    plans = vm_check.fleet_up_plans(fleet)
    assert plans is not None
    assert vm_check.plan_ips(fleet, plans, 0) == ["192.168.111.1", "192.168.111.11"]
    assert vm_check.plan_ips(fleet, plans, 1) == ["192.168.112.5", "192.168.112.51"]


def _disk_probes(world: World) -> list[str]:
    return [
        c[-2].rsplit("@", 1)[-1]
        for c in world.calls
        if c[0] == "ssh" and c[-1] == vm_check.PROBE_ROOT_DISK
    ]


def _sized_two_workers(monkeypatch: pytest.MonkeyPatch, up: str) -> None:
    fleet = vm_check.trigger.Fleet("two-workers", tuple(TWO_WORKERS), up)
    monkeypatch.setitem(vm_check.trigger.MAP.fleets, "two-workers", fleet)


def _lifecycle(world: World) -> list[list[str]]:
    return [c for c in world.rdc_calls() if c[:2] in (["ops", "up"], ["ops", "down"])]


@pytest.mark.parametrize("size", [18 * vm_check.GIB, int(47.9 * vm_check.GIB)])
def test_a_running_fleet_with_smaller_disks_than_its_vm_dsk_is_recreated_once_and_runs_the_leg(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, size: int
) -> None:
    """Fleet run 12 ran suite 31 into `insufficient disk space` on a worker created at the default size, and a refusal left the fleet as it was, so the leg could never go green by itself. The ops VMs are development-only: vm:check recreates the fleet with the recipe's VM_DSK once, measures again and runs the leg."""
    _sized_two_workers(monkeypatch, "VM_DSK=48 ./rdc.sh --config dev ops up")
    world = make_world(
        tmp_path,
        running=TWO_WORKERS,
        disks={WORKER: size},
        disks_after_down={WORKER: 48 * vm_check.GIB, NET + ".12": 48 * vm_check.GIB},
    )
    rc, out, receipt = run_areas(tmp_path, monkeypatch, world, {"multi-vm"})
    assert rc == vm_check.EXIT_VERIFIED, out
    assert _leg(receipt, "multi-vm", "multi-machine-11")["status"] == "ok"
    assert "recreating it" in out
    assert "fleet two-workers recreated for its disks and brought up with" in out
    assert [c[:2] for c in _lifecycle(world)] == [["ops", "down"], ["ops", "up"]]
    # Measured before the recreate (both workers) and again after it (both).
    assert sorted(_disk_probes(world)) == sorted([WORKER, NET + ".12"] * 2)


def test_a_fleet_whose_disks_stay_short_after_the_recreate_is_refused_naming_every_size(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The recreate happens once: a recipe whose VM_DSK does not reach the disk ends NOT_VERIFIED naming each worker's measured size, the adequate one too (`.12` was not the short one)."""
    _sized_two_workers(monkeypatch, "VM_DSK=48 ./rdc.sh --config dev ops up")
    world = make_world(
        tmp_path,
        running=TWO_WORKERS,
        disks={WORKER: 18 * vm_check.GIB, NET + ".12": 60 * vm_check.GIB},
    )
    rc, out, receipt = run_areas(tmp_path, monkeypatch, world, {"multi-vm"})
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "area-not-verified"
    leg = _leg(receipt, "multi-vm", "multi-machine-11")
    assert leg["status"] == "not-verified", leg
    assert "fleet-disk-too-small" in leg["detail"]
    assert "was recreated once" in leg["detail"]
    assert "VM_DSK=48 ./rdc.sh --config dev ops down" in out
    assert "%s has 18.0 GiB of VM_DSK=48" % WORKER in leg["detail"]
    assert NET + ".12 has 60.0 GiB, enough for VM_DSK=48" in leg["detail"]
    assert world.bash_cmds == []
    assert [c[:2] for c in _lifecycle(world)] == [["ops", "down"], ["ops", "up"]]


def test_a_failed_ops_down_for_a_short_disk_names_its_failure(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _sized_two_workers(monkeypatch, "VM_DSK=48 ./rdc.sh --config dev ops up")
    world = make_world(tmp_path, running=TWO_WORKERS, disks={WORKER: 18 * vm_check.GIB})
    real = world._rdc

    def failing(args: list[str], env: dict[str, str]) -> vm_check.Result:
        if tuple(strip_config(args)[:2]) == ("ops", "down"):
            return vm_check.Result(4, "", "virsh: domain busy")
        return real(args, env)

    monkeypatch.setattr(world, "_rdc", failing)
    rc, out, receipt = run_areas(tmp_path, monkeypatch, world, {"multi-vm"})
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    leg = _leg(receipt, "multi-vm", "multi-machine-11")
    assert "ops down rc=4" in leg["detail"]
    assert "domain busy" in leg["detail"]


def test_a_running_fleet_whose_disks_meet_vm_dsk_is_reused(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _sized_two_workers(monkeypatch, "VM_DSK=48 ./rdc.sh --config dev ops up")
    world = make_world(
        tmp_path,
        running=TWO_WORKERS,
        disks={WORKER: 48 * vm_check.GIB, NET + ".12": 48 * vm_check.GIB},
    )
    rc, out, receipt = run_areas(tmp_path, monkeypatch, world, {"multi-vm"})
    assert rc == vm_check.EXIT_VERIFIED, out
    assert _leg(receipt, "multi-vm", "multi-machine-11")["status"] == "ok"
    assert "fleet two-workers reused" in out
    assert "recreating it" not in out
    assert _lifecycle(world) == []
    # One probe per worker; the bridge is not a worker.
    assert sorted(_disk_probes(world)) == sorted([WORKER, NET + ".12"])


SUPERSET = [*TWO_WORKERS, NET + ".21", NET + ".22", NET + ".23"]


def test_a_superset_fleet_already_running_is_reused_when_its_disks_are_big_enough(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Finding #162202f1: the 6-VM fleet left by the ceph legs runs every VM of a smaller fleet, so the leg runs on its own VMs and the extra VMs are left alone."""
    _sized_two_workers(monkeypatch, "VM_DSK=48 ./rdc.sh --config dev ops up")
    disks = dict.fromkeys(SUPERSET, 48 * vm_check.GIB)
    world = make_world(tmp_path, running=SUPERSET, disks=disks)
    rc, out, receipt = run_areas(tmp_path, monkeypatch, world, {"multi-vm"})
    assert rc == vm_check.EXIT_VERIFIED, out
    assert _leg(receipt, "multi-vm", "multi-machine-11")["status"] == "ok"
    assert "fleet two-workers reused" in out
    assert not [c for c in world.rdc_calls() if c[:2] in (["ops", "up"], ["ops", "down"])]


def test_a_superset_fleet_missing_a_needed_vm_is_still_brought_up(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """CONTROL: running VMs that are not the ones the leg needs (.12 is missing) do not stand in for it, so the leg fails when `ops up` fails."""
    _sized_two_workers(monkeypatch, "./rdc.sh --config dev ops up")
    running = [BRIDGE, WORKER, NET + ".21", NET + ".22"]
    world = make_world(tmp_path, running=running, ops_up_rc=1)
    rc, out, receipt = run_areas(tmp_path, monkeypatch, world, {"multi-vm"})
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    leg = _leg(receipt, "multi-vm", "multi-machine-11")
    assert leg["status"] == "not-verified", leg
    assert "the fleet could not be brought up" in leg["detail"]
    assert world.bash_cmds == []


def test_a_superset_fleet_with_a_small_disk_on_a_needed_vm_is_recreated(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The ceph fleet's workers carry the default disk (19.5 GiB), below VM_DSK=48 (fleet run 17's worker legs): the fleet is recreated by the recipe, whose own VMs then run the leg."""
    _sized_two_workers(monkeypatch, "VM_DSK=48 ./rdc.sh --config dev ops up")
    disks = dict.fromkeys(SUPERSET, 48 * vm_check.GIB)
    disks[WORKER] = int(19.5 * vm_check.GIB)
    world = make_world(
        tmp_path,
        running=SUPERSET,
        disks=disks,
        disks_after_down=dict.fromkeys(SUPERSET, 48 * vm_check.GIB),
    )
    rc, out, _receipt = run_areas(tmp_path, monkeypatch, world, {"multi-vm"})
    assert rc == vm_check.EXIT_VERIFIED, out
    assert [c[:2] for c in _lifecycle(world)] == [["ops", "down"], ["ops", "up"]]


def test_a_fleet_with_an_unrunnable_recipe_still_has_its_disks_probed(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A recipe outside the machine-runnable shape gives no plan, but its VM_DSK=<N> is still a floor for the running workers."""
    _sized_two_workers(monkeypatch, "VM_DSK=48 ./rdc.sh ops up; echo done")
    assert vm_check.fleet_up_plans(vm_check.trigger.MAP.fleets["two-workers"]) is None
    world = make_world(tmp_path, running=TWO_WORKERS, disks={WORKER: 18 * vm_check.GIB})
    rc, out, receipt = run_areas(tmp_path, monkeypatch, world, {"multi-vm"})
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    leg = _leg(receipt, "multi-vm", "multi-machine-11")
    assert "fleet-disk-too-small" in leg["detail"]
    assert "%s has 18.0 GiB of VM_DSK=48" % WORKER in leg["detail"]
    assert NET + ".12 has 100.0 GiB, enough for VM_DSK=48" in leg["detail"]
    assert "recreate fleet two-workers with" in leg["detail"]
    # No runnable recipe: nothing to recreate it with, so vm:check runs no ops command.
    assert _lifecycle(world) == []
    assert sorted(_disk_probes(world)) == sorted([WORKER, NET + ".12"])


def test_the_root_disk_probe_never_reads_a_filesystem_size() -> None:
    """`df` reports the root filesystem, below the disk it sits on: a worker built at exactly VM_DSK would read under it."""
    assert "df " not in vm_check.PROBE_ROOT_DISK
    assert "lsblk -b -n -s" in vm_check.PROBE_ROOT_DISK


def test_the_root_disk_probe_reads_a_btrfs_source_and_the_smallest_backing_disk() -> None:
    """findmnt prints a btrfs root as `/dev/vdaN[/subvol]`, which lsblk refuses, and `lsblk -s` lists every disk under an LVM root: the probe drops the subvolume suffix and keeps the smallest disk."""
    assert "findmnt -n -v -o SOURCE /" in vm_check.PROBE_ROOT_DISK
    assert "sort -n | head -n 1" in vm_check.PROBE_ROOT_DISK
    assert "tail" not in vm_check.PROBE_ROOT_DISK


def test_a_fleet_whose_recipe_sets_no_vm_dsk_is_reused_without_a_disk_probe(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Every real recipe that brings up 192.168.111.11 now sets VM_DSK=48, so the no-VM_DSK case is a recipe of the test's own.
    _sized_two_workers(monkeypatch, "./rdc.sh --config dev ops up")
    world = make_world(tmp_path, running=TWO_WORKERS, disks={WORKER: 18 * vm_check.GIB})
    rc, out, receipt = run_areas(tmp_path, monkeypatch, world, {"multi-vm"})
    assert rc == vm_check.EXIT_VERIFIED, out
    assert _leg(receipt, "multi-vm", "multi-machine-11")["status"] == "ok"
    assert _disk_probes(world) == []


def test_an_unreadable_root_disk_is_not_taken_for_a_big_one(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _sized_two_workers(monkeypatch, "VM_DSK=48 ./rdc.sh --config dev ops up")
    world = make_world(tmp_path, running=TWO_WORKERS, disks={WORKER: None})
    rc, out, receipt = run_areas(tmp_path, monkeypatch, world, {"multi-vm"})
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    leg = _leg(receipt, "multi-vm", "multi-machine-11")
    assert "fleet-disk-unreadable" in leg["detail"]
    assert "No route to host" in leg["detail"]
    assert "%s unmeasured: ssh rc=255" % WORKER in leg["detail"]
    assert _lifecycle(world) == []
    assert world.bash_cmds == []


@pytest.mark.parametrize(
    ("out", "want"),
    [
        ("51539607552\n", 51539607552),
        ("   51539607552 \n", 51539607552),
        ("lsblk: /dev/vda: not a block device\n", None),
        ("", None),
    ],
)
def test_the_root_disk_probe_answer_is_read_as_bytes(out: str, want: int | None) -> None:
    assert vm_check.disk_bytes(out) == want


def test_disk_floors_cover_the_workers_of_each_vm_dsk_plan_only() -> None:
    fleet = vm_check.trigger.Fleet(
        "f",
        ("192.168.111.1", "192.168.111.11", "192.168.112.5", "192.168.112.51"),
        "./rdc.sh --config dev ops up --basic",
        ("VM_DSK=64 VM_NET_BASE=192.168.112 VM_BRIDGE=5 ./rdc.sh --config dev ops up",),
    )
    plans = vm_check.fleet_up_plans(fleet)
    assert plans is not None
    assert vm_check.disk_floors(fleet, plans) == [("192.168.112.51", 64, 1)]
    live = vm_check.fleet_up_plans(vm_check.trigger.MAP.fleets["worker"])
    assert live is not None
    assert vm_check.disk_floors(vm_check.trigger.MAP.fleets["worker"], live) == [
        ("192.168.111.11", 48, 0)
    ]


@pytest.mark.parametrize("leg_id", ["k8s-15", "k8s-ceph-16", "k8s-multinode-17-24"])
def test_a_kube_leg_turns_k8s_mode_on_as_its_ci_job_does(leg_id: str) -> None:
    """CI sets K8S_MODE=1 at job level; without it every kube test skips. A leg gets it from `--k8s`, which writes it to the e2e .env Playwright loads."""
    legs = {leg.id: leg for leg in vm_check.trigger.MAP.areas["kube"].legs}
    assert "--k8s" in legs[leg_id].cmd[0]


def test_the_multi_machine_leg_resets_so_no_earlier_leg_decides_its_mesh() -> None:
    """dual-group-18 resets worker 11 with one worker in its topology, which drops 12 from the worker's SSH config; a leg skipping the reset then skips its transfer tests."""
    legs = {leg.id: leg for leg in vm_check.trigger.MAP.areas["multi-vm"].legs}
    assert not [c for c in legs["multi-machine-11"].cmd if "BRIDGE_TEST_SKIP_RESET" in c]


def test_the_multinode_leg_excludes_the_licensing_tier_ci_excludes() -> None:
    legs = {leg.id: leg for leg in vm_check.trigger.MAP.areas["kube"].legs}
    assert '--grep-invert "licensing on the fleet"' in legs["k8s-multinode-17-24"].cmd[1]


def test_the_suite_23_leg_turns_on_the_project_that_collects_it() -> None:
    legs = {leg.id: leg for leg in vm_check.trigger.MAP.areas["migrate"].legs}
    assert legs["cli-migrate-23"].cmd[1].startswith("CLI_SUITE=1 ")


def test_classify_e2e_reads_the_last_attempt_and_refuses_an_empty_or_setup_failed_run() -> None:
    result = vm_check.Result
    # A retried test that passed on its second attempt: rc 0 and the last line wins.
    retried = e2e_output(flaky="failed") + e2e_output(flaky="passed")
    assert vm_check.classify_e2e(result(0, retried))[0] == "ok"
    # A global setup that threw: rc 1 and no test line at all.
    outcome, detail, _ = vm_check.classify_e2e(result(1, "Setup failed: Error: VM reset failed\n"))
    assert outcome == "not-verified"
    assert "stopped before its tests" in detail
    # The zero-skip gate: rc 1 with a skipped test and no failed one.
    outcome, detail, _ = vm_check.classify_e2e(result(1, e2e_output(a="passed", b="skipped")))
    assert outcome == "not-verified"
    assert "1 test(s) skipped under --fail-on-skip" in detail
    # A timed-out test is a failure, whatever the exit code says.
    outcome, _detail, failed = vm_check.classify_e2e(
        result(0, e2e_output(a="passed", b="timedOut"))
    )
    assert outcome == "failed"
    assert failed
    assert failed[0].endswith("> b")
    # Colour escapes do not hide a result line.
    coloured = "\x1b[32m" + e2e_output() + "\x1b[0m"
    assert vm_check.classify_e2e(result(0, coloured))[0] == "ok"


def test_classify_e2e_names_a_refused_reset_not_the_zero_skip_gate_it_passed() -> None:
    """The 2026-12-08 ceph-workers-13-14 leg: the bridge setup's soft reset was refused by renet's disk check in about a second, the zero-skip gate then PASSED, and the detail blamed that gate and showed only its pass line."""
    text = (
        "Step 1: Performing VM soft reset...\n"
        "[renet:err] cluster startup failed: Refusing to provision: VM disk directory /x has 63.3 GiB"
        " free (short by 2.3 GiB).\n"
        "Setup failed: Error: VM reset failed - cannot proceed with tests\n"
        "[TextFileReporter] Summary: reports/bridge-ceph-workers-logs/summary.txt\n"
        "[TextFileReporter] E2E_SKIPPED=0\n"
    )
    err = "Running E2E tests (workers: 1)...\nZero-skip gate: 0 skipped tests\nE2E tests failed\n"
    outcome, detail, _ = vm_check.classify_e2e(vm_check.Result(1, text, err))
    assert outcome == "not-verified"
    assert "zero-skip" not in detail, detail
    assert "stopped before its tests" in detail, detail
    assert "Refusing to provision" in detail, detail
    # The gate's own refusals still read as the gate.
    refusal = "Zero-skip gate: 2 test(s) were SKIPPED (must be 0)."
    outcome, detail, _ = vm_check.classify_e2e(vm_check.Result(1, "", refusal + "\n"))
    assert "the zero-skip gate refused the run" in detail, detail


def test_classify_e2e_names_a_run_that_ended_without_its_end_marker() -> None:
    """The 2026-12-12 k8s-15 leg: the last test line passed, the process vanished, and the gate failed closed on the missing sentinel; the detail blamed a refused skip and quoted the passing line."""
    gate = (
        "Zero-skip gate ON but no E2E_SKIPPED sentinel found (TextFileReporter missing?)."
        " Failing closed."
    )
    outcome, detail, _ = vm_check.classify_e2e(
        vm_check.Result(1, e2e_output(a="passed"), "--- stderr\n" + gate + "\n")
    )
    assert outcome == "not-verified"
    assert "ended without its end marker" in detail, detail
    assert "no E2E_SKIPPED sentinel found" in detail, detail
    assert "Failing closed" in detail, detail
    assert "refused" not in detail, detail
    # Control: a real skip keeps the skip wording, sentinel or not.
    outcome, detail, _ = vm_check.classify_e2e(
        vm_check.Result(1, e2e_output(a="passed", b="skipped"), "")
    )
    assert "1 test(s) skipped under --fail-on-skip" in detail, detail


def test_only_accepts_an_external_leg_and_still_refuses_an_unknown_name(capsys):
    assert "cli-migrate-23" in vm_check.only_leg_ids()
    assert vm_check.parse_args(["--only", "cli-migrate-23"], {}).only == {"cli-migrate-23"}
    with pytest.raises(SystemExit):
        vm_check.parse_args(["--only", "no-such-leg"], {})
    assert "names no step" in capsys.readouterr().err


def _receipt_stub(areas: set[str], receipt_fn: Any) -> Any:
    return SimpleNamespace(
        areas=frozenset(areas), root=pathlib.Path("."), tree="t", receipt_fn=receipt_fn
    )


def test_a_receipt_leg_that_cannot_pass_stops_the_run_before_any_vm_work():
    stale = _receipt_stub({"backup"}, lambda _root, _tree: (False, "stale-gitlink"))
    with pytest.raises(vm_check.NotVerifiedError) as refused:
        vm_check.VmCheck._require_receipts(stale)
    assert refused.value.cls == "receipt-first"
    assert "stale-gitlink" in refused.value.detail
    assert "./run.sh drill backup" in refused.value.detail


def test_a_good_receipt_or_an_untouched_area_lets_the_run_start():
    calls = []

    def good(_root: pathlib.Path, _tree: str) -> tuple[bool, str]:
        calls.append(1)
        return True, "VERIFIED"

    vm_check.VmCheck._require_receipts(_receipt_stub({"backup"}, good))
    assert calls == [1]
    vm_check.VmCheck._require_receipts(
        _receipt_stub({"kube"}, lambda _root, _tree: (False, "stale-gitlink"))
    )


def _order_stub(only: set[str]) -> Any:
    """A VmCheck stand-in whose every phase records its name, so the ORDER `_steps` and `_steps_only` call them in is what a test reads."""
    calls: list[tuple[str, Any]] = []

    def rec(name: str) -> Any:
        def call(*args: Any) -> bool:
            calls.append((name, args[0] if args else None))
            return True

        return call

    stub = SimpleNamespace(opts=SimpleNamespace(only=only), calls=calls, areas=frozenset())
    for name in (
        "_require_receipts",
        "_battery",
        "_external_legs",
        "p0_lock",
        "p1_renet",
        "a0_gateway",
        "p4_account",
        "p2_fleet",
        "p4_rebind",
        "p3_keys",
        "p3_leftovers",
        "_renet_phase",
    ):
        setattr(stub, name, rec(name))
    stub.say = lambda _text: None
    stub._only_wants = lambda _step: False
    return stub


def test_steps_checks_the_receipts_before_the_battery_and_the_external_legs():
    stub = _order_stub(set())
    vm_check.VmCheck._steps(stub)
    assert [name for name, _ in stub.calls] == ["_require_receipts", "_battery", "_external_legs"]


def test_a_named_leg_runs_through_the_external_legs_with_exactly_that_leg():
    leg = "cli-migrate-23"
    stub = _order_stub({leg})
    stub._steps_only = lambda: vm_check.VmCheck._steps_only(stub)
    vm_check.VmCheck._steps(stub)
    names = [name for name, _ in stub.calls]
    assert "_require_receipts" not in names
    assert names[-1] == "_external_legs"
    assert stub.calls[-1][1] == {leg}
    assert names.index("p3_keys") < names.index("_external_legs")
    # The whole infra chain runs in its own order before the legs: lock, renet, gateway (a leg is named, so its e2e setup needs it), account, fleet, rebind, keys.
    chain = ["p0_lock", "p1_renet", "a0_gateway", "p4_account", "p2_fleet", "p4_rebind", "p3_keys"]
    assert [n for n in names if n in chain] == chain
    # The leftover check runs on an `--only` run too, right after the keys and before any step.
    assert names.index("p3_keys") < names.index("p3_leftovers") < names.index("_external_legs")


# --------------------------------------------------------------------------- fleet leftovers (finding fb978446)

# Run 6's leftovers (vmc-11060530-b46557) as its receipt recorded them, and the two repositories they left on the worker, which made run 7's converge report stale_unhandled.
RUN6_FORK = "285f6dc4-42c9-4138-9c52-983b74172d29"
RUN6_GRAND = "643b9a9d-1111-4222-8333-944455556666"
RUN6_RECEIPT: dict[str, Any] = {
    "teardown": {
        "ok": False,
        "leftovers": [
            "U2 licence state (%s, 755b641e-480f-4870-8130-c993ac5483c6) not purged (rc=1)"
            % RUN6_FORK,
            "U2 grand u2base-b46557 not deleted (rc=1)",
        ],
    },
    "forks": [],
}
GRAND_GUID = "11111111-2222-4333-8444-555555555555"
GRAND_REPO = {"name": GRAND_GUID, "repo_name": PARENT, "network_id": 2880}
GRAND_ENTRY = {"name": PARENT, "guid": GRAND_GUID, "networkId": "2880"}


def _delete_cmd(guid: str, nid: int) -> str:
    return (
        "sudo renet repository delete --name %s --force --stop-docker --datastore %s --network-id %d"
        % (guid, DATASTORE_PATH, nid)
    )


def test_prior_receipt_leftovers_still_on_the_worker_are_named_with_their_commands() -> None:
    repos = [
        GRAND_REPO,
        {"name": RUN6_FORK, "repo_name": "", "network_id": 31744},
        {"name": RUN6_GRAND, "repo_name": "u2base-b46557", "network_id": 31680},
    ]
    found, exempt = vm_check.find_fleet_leftovers(
        RUN6_RECEIPT, repos, {2880: "active", 31744: "active"}, [GRAND_ENTRY], PARENT, NOW
    )
    assert exempt == []
    lines = [x.line() for x in found]
    assert len(found) == 2, lines
    # The fork carries no mirrored name: only the prior receipt's guid can name it.
    assert any(_delete_cmd(RUN6_FORK, 31744) in x and "previous run" in x for x in lines), lines
    assert any(_delete_cmd(RUN6_GRAND, 31680) in x for x in lines), lines
    detail = vm_check.leftovers_detail(found, "ops-worker")
    assert "2 leftover(s)" in detail
    assert _delete_cmd(RUN6_FORK, 31744) in detail


def test_an_empty_prior_receipt_and_only_the_grand_find_nothing() -> None:
    for prior in (None, {}, {"teardown": {"ok": True, "leftovers": []}, "forks": []}):
        found, exempt = vm_check.find_fleet_leftovers(
            prior, [GRAND_REPO], {2880: "active"}, [GRAND_ENTRY], PARENT, NOW
        )
        assert (found, exempt) == ([], []), prior


def test_a_repository_named_like_a_word_of_the_leftover_text_is_left_alone() -> None:
    """RUN6_RECEIPT's text holds the words `grand`, `state` and `licence`; a worker repository of that name is not a name the receipt gave."""
    words = ("grand", "state", "licence")
    repos = [GRAND_REPO] + [
        {"name": "%08d-2222-4333-8444-555555555555" % i, "repo_name": w, "network_id": 3100 + i}
        for i, w in enumerate(words)
    ]
    entries = [GRAND_ENTRY] + [
        {"name": w, "guid": r["name"], "networkId": str(r["network_id"])}
        for w, r in zip(words, repos[1:], strict=True)
    ]
    found, _exempt = vm_check.find_fleet_leftovers(RUN6_RECEIPT, repos, {}, entries, PARENT, NOW)
    assert found == [], [x.line() for x in found]


def test_a_leftover_line_a_run_recorded_is_found_again_by_its_guid_whatever_the_name() -> None:
    """The receipt's leftover lines come from `Leftover.line`, whose command carries the guid, so a worker repository with a bare non-harness name is still found by guid when a prior receipt recorded it."""
    guid = "99999999-2222-4333-8444-555555555555"
    left = vm_check.Leftover("repository mail", "left behind", guid, 3008)
    receipt = {"teardown": {"ok": False, "leftovers": [left.line()]}, "forks": []}
    refs, lines = vm_check.receipt_leftover_refs(receipt)
    assert guid in refs
    assert lines == [left.line()]
    repos = [GRAND_REPO, {"name": guid, "repo_name": "mail", "network_id": 3008}]
    entries = [GRAND_ENTRY, {"name": "mail", "guid": guid, "networkId": "3008"}]
    found, _exempt = vm_check.find_fleet_leftovers(
        receipt, repos, {2880: "active", 3008: "active"}, entries, PARENT, NOW
    )
    assert [x.guid for x in found] == [guid]


def test_a_repository_neither_named_nor_of_this_harness_is_left_alone() -> None:
    repos = [GRAND_REPO, {"name": RUN6_GRAND, "repo_name": "mail", "network_id": 3008}]
    entries = [GRAND_ENTRY, {"name": "mail", "guid": RUN6_GRAND, "networkId": "3008"}]
    found, _exempt = vm_check.find_fleet_leftovers(
        None, repos, {2880: "active", 3008: "active"}, entries, PARENT, NOW
    )
    assert found == []


def test_harness_named_repositories_count_without_any_prior_receipt() -> None:
    names = (
        "%s:vmc-10141750-abcdef-b" % PARENT,
        "u1base-abcdef",
        "u2base-abcdef:u2r",
        "k1-vmc-10141750-abcdef:k1b",
        "l1-vmc-10141750-abcdef-f",
    )
    repos = [
        {"name": str(uuid.uuid5(uuid.NAMESPACE_OID, n)), "repo_name": n, "network_id": 4000 + i}
        for i, n in enumerate(names)
    ]
    found, _exempt = vm_check.find_fleet_leftovers(None, repos, {}, [], PARENT, NOW)
    assert sorted(x.network_id or 0 for x in found) == [4000, 4001, 4002, 4003, 4004]
    # A name that only shares a prefix is not this harness's.
    near = [{"name": RUN6_GRAND, "repo_name": "u2base-notahex", "network_id": 5000}]
    assert vm_check.find_fleet_leftovers(None, near, {}, [], PARENT, NOW)[0] == []


def test_a_stale_config_fork_is_left_to_the_p5_sweep_and_said() -> None:
    stale = "%s:vmc-10141500-abcdef-a" % PARENT
    fresh = "%s:vmc-10141750-abcdef-b" % PARENT
    repos = [
        {"name": RUN6_FORK, "repo_name": stale, "network_id": 6000},
        {"name": RUN6_GRAND, "repo_name": fresh, "network_id": 6001},
    ]
    entries = [
        {"name": stale, "guid": RUN6_FORK, "networkId": "6000"},
        {"name": fresh, "guid": RUN6_GRAND, "networkId": "6001"},
    ]
    found, exempt = vm_check.find_fleet_leftovers(
        None, repos, {6000: "active", 6001: "active"}, entries, PARENT, NOW
    )
    assert [x.guid for x in found] == [RUN6_GRAND]
    assert exempt == ["%s (left to the P5 sweep, older than 3600 s)" % stale]


def test_a_stale_config_fork_is_a_leftover_when_this_run_does_not_sweep() -> None:
    """P5 is skipped on an account-only run and on an `--only` run that does not name it, so nothing would delete the fork."""
    stale = "%s:vmc-10141500-abcdef-a" % PARENT
    repos = [{"name": RUN6_FORK, "repo_name": stale, "network_id": 6000}]
    entries = [{"name": stale, "guid": RUN6_FORK, "networkId": "6000"}]
    found, exempt = vm_check.find_fleet_leftovers(
        None, repos, {6000: "active"}, entries, PARENT, NOW, p5_sweeps=False
    )
    assert [x.guid for x in found] == [RUN6_FORK]
    assert exempt == []


def test_a_live_daemon_no_config_repository_owns_is_a_leftover() -> None:
    found, _exempt = vm_check.find_fleet_leftovers(
        None,
        [GRAND_REPO],
        {2880: "active", 31744: "active", 31808: "inactive"},
        [GRAND_ENTRY],
        PARENT,
        NOW,
    )
    assert [x.network_id for x in found] == [31744]
    assert found[0].line().endswith("sudo systemctl disable --now rediacc-docker-31744")


def test_parse_inventory_needs_its_markers() -> None:
    body = (
        f"{vm_check.INVENTORY_REPOS_BEGIN}\nnull\n{vm_check.INVENTORY_REPOS_END}\n"
        "UNIT rediacc-docker-31744.service active\n"
        "UNIT rediacc-docker-x.service active"
    )
    assert vm_check.parse_inventory(body) is None
    assert vm_check.parse_inventory(body + "\n" + vm_check.INVENTORY_DONE + "\n") == (
        [],
        {31744: "active"},
    )
    broken = body.replace("null", "{not json") + "\n" + vm_check.INVENTORY_DONE
    assert vm_check.parse_inventory(broken) is None


def test_the_fleet_leftovers_class_is_not_verified_exit_77() -> None:
    status, reason = vm_check.verdict(3, [], (vm_check.FLEET_LEFTOVERS, "x"), [])
    assert status == receipt_mod.NOT_VERIFIED
    assert reason == {"class": "fleet-leftovers", "detail": "x"}
    assert vm_check.EXIT_CODES[status] == vm_check.EXIT_NOT_VERIFIED == 77


def test_a_clean_worker_records_the_inventory_it_inspected(tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path)
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert world.inventory_probes == 1
    rows = [r["desc"] for r in receipt["steps"] if r["id"] == "P3"]
    assert any("no leftovers of an earlier run on ops-worker (1 repositories" in d for d in rows), (
        rows
    )


def test_a_run_refuses_the_leftovers_its_predecessor_left_until_they_are_gone(
    tmp_path: pathlib.Path,
) -> None:
    world = make_world(tmp_path, uuid_forks=True, undeletable_suffix="-b")
    rc, out, first = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert first["reason"]["class"] == "teardown-failed"
    (left,) = world.forks_left()
    nid = next(int(e["networkId"]) for e in world._repo_data() if e["name"] == left)
    # The worker still holds the fork, without a mirrored name: only the receipt names it.
    world.worker_extra = [{"name": world.repos[left], "repo_name": "", "network_id": nid}]
    world.undeletable_suffix = ""
    forked_before = len([c for c in world.rdc_calls() if c[:2] == ["repo", "fork"]])

    rc, out, second = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert second["reason"]["class"] == vm_check.FLEET_LEFTOVERS, second["reason"]
    assert _delete_cmd(world.repos[left], nid) in second["reason"]["detail"]
    assert "NOT VERIFIED (fleet-leftovers)" in out
    # Refused, never deleted, and nothing of this run made: no fork, the leftover still there.
    assert len([c for c in world.rdc_calls() if c[:2] == ["repo", "fork"]]) == forked_before
    assert left in world.repos
    assert lock_is_free(tmp_path)
    # The refusal carries the leftover forward, so the next run still names it.
    assert any(world.repos[left] in x for x in second["teardown"]["leftovers"])
    rc, out, third = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert third["reason"]["class"] == vm_check.FLEET_LEFTOVERS

    # The operator ran the command: the worker no longer holds it, and the run goes ahead.
    world.worker_extra = []
    del world.repos[left]
    _rc, out, fourth = run_check(tmp_path, world)
    assert (fourth["reason"] or {}).get("class") != vm_check.FLEET_LEFTOVERS, out
    assert "none remains on ops-worker" in out
    rows = [r for r in fourth["steps"] if r["id"] == "P3"]
    assert any("no leftovers of an earlier run" in r["desc"] for r in rows), rows
    assert any(r["id"] == "P5" for r in fourth["steps"]), out


def test_an_orphan_daemon_on_the_worker_refuses_the_run(tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path, worker_units={31744: "active"})
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == vm_check.FLEET_LEFTOVERS
    assert "sudo systemctl disable --now rediacc-docker-31744" in receipt["reason"]["detail"]
    assert world.forks_left() == []


def test_an_unreadable_inventory_is_unchecked_not_clean(tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path, inventory_rc=1)
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == vm_check.FLEET_LEFTOVERS
    assert "unchecked" in receipt["reason"]["detail"]
    assert "renet: command not found" in receipt["reason"]["detail"]
    assert world.forks_left() == []


def test_legs_whose_fleet_sizes_the_disk_run_before_the_resetting_legs() -> None:
    """Fleet run 13 lost both worker legs: the ceph and k3s legs' e2e setup reset every VM with `ops up --force` at the default disk before the worker legs ran, so the worker VM was 19.5 GiB of VM_DSK=48. Legs on a VM_DSK fleet now run first, map order kept within each group."""
    legs = vm_check.external_legs(vm_check.trigger.AREAS)
    ordered = vm_check.order_legs(legs)
    sized = [
        "VM_DSK" in vm_check.recipe_env(vm_check.trigger.MAP.fleets[leg.fleet])
        for _, leg in ordered
    ]
    assert any(sized), "the live map has no VM_DSK fleet, so this control proves nothing"
    assert sized == sorted(sized, reverse=True), [leg.id for _, leg in ordered]
    # A multiset check by equality, so two legs that share an id cannot tie-order differently.
    unplaced = list(legs)
    for al in ordered:
        unplaced.remove(al)
    assert not unplaced
    keep = [
        al
        for al in legs
        if "VM_DSK" in vm_check.recipe_env(vm_check.trigger.MAP.fleets[al[1].fleet])
    ]
    expected = sorted(keep, key=lambda al: not vm_check.leg_skips_reset(al[1]))
    assert [al for al in ordered if al in keep] == expected


def test_a_leg_runs_under_its_fleet_recipe_environment() -> None:
    """The worker fleet's recipe is `VM_DSK=48 ./rdc.sh ops up --basic`; a leg on it carries VM_DSK=48 into its e2e setup, whose `ops up --force` reads the size only from the environment. A fleet whose recipe sets nothing adds nothing."""
    fleets = vm_check.trigger.MAP.fleets
    assert vm_check.recipe_env(fleets["worker"]) == {"VM_DSK": "48"}
    assert vm_check.recipe_env(fleets["two-workers"]) == {"VM_DSK": "48"}


def test_a_sized_leg_that_skips_the_reset_runs_before_a_sized_leg_that_resets() -> None:
    """Fleet run 14: k8s-15 (resets the worker) ran before backup-large-2g (BRIDGE_TEST_SKIP_RESET=1) and left the datastore 9.4 GB free of the 13.2 GB the 12G repository needs. Within the VM_DSK group the reuse legs now come first."""
    ordered = [
        leg for _, leg in vm_check.order_legs(vm_check.external_legs(vm_check.trigger.AREAS))
    ]
    ids = [leg.id for leg in ordered]
    assert "backup-large-2g" in ids, ids
    assert "k8s-15" in ids, ids
    assert vm_check.leg_skips_reset(ordered[ids.index("backup-large-2g")])
    assert not vm_check.leg_skips_reset(ordered[ids.index("k8s-15")])
    assert ids.index("backup-large-2g") < ids.index("k8s-15"), ids


def _fake_leg(leg_id: str, *cmd: str) -> Any:
    return SimpleNamespace(id=leg_id, fleet="worker", cmd=list(cmd))


def test_the_skip_reset_mark_counts_only_as_a_leading_env_assignment() -> None:
    """A leg that merely mentions BRIDGE_TEST_SKIP_RESET=1, or sets =10, is not a reuse leg; a `cd x &&` prefix and other env words before the mark still are."""
    assert vm_check.leg_skips_reset(_fake_leg("a", "BRIDGE_TEST_SKIP_RESET=1 npx playwright test"))
    assert vm_check.leg_skips_reset(
        _fake_leg("a", "cd e2e && VM_DSK=48 BRIDGE_TEST_SKIP_RESET=1 npx x")
    )
    assert not vm_check.leg_skips_reset(_fake_leg("a", "echo BRIDGE_TEST_SKIP_RESET=1 is unset"))
    assert not vm_check.leg_skips_reset(_fake_leg("a", "npx x # BRIDGE_TEST_SKIP_RESET=1"))
    assert not vm_check.leg_skips_reset(_fake_leg("a", "BRIDGE_TEST_SKIP_RESET=10 npx x"))
    # A `#` inside a word is no comment: the mark after it still counts.
    assert vm_check.leg_skips_reset(
        _fake_leg("a", "URL=http://h/#x BRIDGE_TEST_SKIP_RESET=1 npx x")
    )
    assert not vm_check.leg_skips_reset(_fake_leg("a", "npx x"))


def test_the_skip_reset_mark_ignores_quotes_and_comments_and_reads_env_and_export() -> None:
    assert not vm_check.leg_skips_reset(_fake_leg("a", 'echo "x; BRIDGE_TEST_SKIP_RESET=1 y"'))
    assert not vm_check.leg_skips_reset(_fake_leg("a", "# note; BRIDGE_TEST_SKIP_RESET=1 npx x"))
    assert not vm_check.leg_skips_reset(_fake_leg("a", 'echo "unterminated'))
    assert vm_check.leg_skips_reset(_fake_leg("a", "export BRIDGE_TEST_SKIP_RESET=1 && npx x"))
    assert vm_check.leg_skips_reset(_fake_leg("a", "env BRIDGE_TEST_SKIP_RESET=1 npx x"))
    assert vm_check.leg_skips_reset(_fake_leg("a", "npx a | cat; BRIDGE_TEST_SKIP_RESET=1 npx x"))


def test_the_skip_reset_mark_is_not_read_from_quoted_or_option_prefixed_words() -> None:
    assert not vm_check.leg_skips_reset(
        _fake_leg("a", 'cd e2e && "BRIDGE_TEST_SKIP_RESET=1" npx x')
    )
    assert not vm_check.leg_skips_reset(_fake_leg("a", "'BRIDGE_TEST_SKIP_RESET=1' npx x"))
    assert not vm_check.leg_skips_reset(_fake_leg("a", 'echo "" BRIDGE_TEST_SKIP_RESET=1 npx x'))
    assert vm_check.leg_skips_reset(_fake_leg("a", 'NOTE="ab" BRIDGE_TEST_SKIP_RESET=1 npx x'))
    # Unsupported prefixes: a quoted value holding a space, a leading redirection or an env option ends the prefix, so the leg counts as resetting.
    assert not vm_check.leg_skips_reset(_fake_leg("a", 'NOTE="a b" BRIDGE_TEST_SKIP_RESET=1 npx x'))
    assert not vm_check.leg_skips_reset(
        _fake_leg("a", "2>/dev/null BRIDGE_TEST_SKIP_RESET=1 npx x")
    )
    assert not vm_check.leg_skips_reset(_fake_leg("a", "env -i BRIDGE_TEST_SKIP_RESET=1 npx x"))
    # A control operator or the mark INSIDE a quoted value is part of that one word, never a second command.
    assert not vm_check.leg_skips_reset(
        _fake_leg("a", 'NOTE="a; BRIDGE_TEST_SKIP_RESET=1 b" npx x')
    )
    assert not vm_check.leg_skips_reset(
        _fake_leg("a", "NOTE='a && BRIDGE_TEST_SKIP_RESET=1' npx x")
    )
    assert vm_check.leg_skips_reset(_fake_leg("a", 'NOTE="a;b" BRIDGE_TEST_SKIP_RESET=1 npx x'))
    assert vm_check._command_tokens('NOTE="a; b" npx x') == ['NOTE="a; b"', "npx", "x"]
    assert vm_check._command_tokens("a&&b | c;d") == ["a", "&&", "b", "|", "c", ";", "d"]


def test_reuse_legs_outside_the_sized_group_keep_map_order(monkeypatch: pytest.MonkeyPatch) -> None:
    """Only the VM_DSK group puts reuse legs first; elsewhere a reuse leg does not jump ahead of resetting legs."""
    monkeypatch.setattr(vm_check, "recipe_env", lambda _fleet: {})
    monkeypatch.setattr(vm_check.trigger, "MAP", SimpleNamespace(fleets={"worker": object()}))
    legs = [
        ("x", _fake_leg("a", "npx a")),
        ("y", _fake_leg("b", "BRIDGE_TEST_SKIP_RESET=1 npx b")),
    ]
    assert [al[1].id for al in vm_check.order_legs(cast("Any", legs))] == ["a", "b"]


def test_an_external_leg_command_runs_under_its_fleet_recipe_environment(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The leg's `bash -c` receives the fleet recipe's VM_DSK, so its e2e setup resets the fleet at the recipe's disk size and not the default."""
    _sized_two_workers(monkeypatch, "VM_DSK=48 ./rdc.sh --config dev ops up")
    world = make_world(tmp_path, running=TWO_WORKERS)
    run_areas(tmp_path, monkeypatch, world, {"multi-vm"})
    bash_envs = [e for c, e in zip(world.calls, world.envs, strict=True) if c[:2] == ["bash", "-c"]]
    assert len(bash_envs) == 2
    assert all(e.get("VM_DSK") == "48" for e in bash_envs), [e.get("VM_DSK") for e in bash_envs]


# --------------------------------------------------------------------------- V1: an --only run merges into the FAILED receipt of its tree


def _failing_extra(step_id: str) -> Any:
    def stub(check: Any) -> None:
        check.check(step_id, "stub %s" % step_id, False, evidence="planted %s failure" % step_id)

    return stub


def run_merge(
    tmp_path: pathlib.Path, world: World, *argv: str, fail: tuple[str, ...] = ()
) -> tuple[int, str]:
    """One run through `main` against `world` with the stub extra steps, those named in `fail` planted red. Returns (exit code, output)."""
    out = io.StringIO()
    extra = {**STUB_EXTRA, **{step_id: _failing_extra(step_id) for step_id in fail}}
    rc = vm_check.main(
        [*argv, "--keep-work", "--wait", "0"],
        root=world.root,
        host=world,
        account=FakeAccount(),
        lock=vm_check.Lock(tmp_path / "vm-check.lock"),
        out=out,
        environ={
            "HOME": str(tmp_path / "home"),
            "PATH": os.environ.get("PATH", ""),
            "VM_NET_BASE": NET,
        },
        inputs_fn=lambda _root: DIGEST,
        account_modified_fn=lambda _root: False,
        dirty_fn=lambda _root, _surfaces: False,
        renet_modified_fn=lambda _root: False,
        account_digest_fn=lambda _root: ADIGEST,
        u1_fn=stub_u1,
        extra_fns=extra,
    )
    return rc, out.getvalue()


def archived(world: World, tree: str = TREE) -> dict[str, Any]:
    got = receipt_mod.read_archive(world.root, tree)
    assert got is not None, "no readable archive for tree %s" % tree[:12]
    return got


def test_mandatory_steps_are_the_infra_chain_vm_check_runs() -> None:
    """The merge's mandatory set is the infra chain every run takes: a drift here would let a P-step failure merge."""
    assert set(receipt_mod.MANDATORY_STEPS) == set(vm_check.INFRA_STEPS)
    assert not set(receipt_mod.UNMERGEABLE_ROWS) & vm_check.only_step_ids()


def test_a_passing_only_of_the_failed_step_makes_the_failed_receipt_verified(
    tmp_path: pathlib.Path,
) -> None:
    rc, out = run_merge(tmp_path, make_world(tmp_path, ro_breach=True))
    assert rc == vm_check.EXIT_FAILED, out
    before = archived(make_world(tmp_path))
    assert before["status"] == receipt_mod.FAILED
    assert receipt_mod.failed_step_ids(before) == ["V1.2"]
    assert not receipt_mod.admit(make_world(tmp_path).root, TREE, DIGEST, {"renet"}).ok

    world = make_world(tmp_path)
    rc, out = run_merge(tmp_path, world, "--only", "V1.2")
    assert rc == vm_check.EXIT_VERIFIED, out
    assert "--only V1.2 merged into the FAILED receipt" in out, out
    # Review 3dd946ff.2: a merging run prints the merge verdict only, not its own narrowed NOT_VERIFIED summary first.
    assert "NOT_VERIFIED" not in out, out
    after = archived(world)
    assert receipt_mod.validate(after) == []
    assert after["status"] == receipt_mod.VERIFIED
    assert after["reason"] is None
    assert after["runId"] == before["runId"]
    assert [e["steps"] for e in after["merged"]] == [["V1.2"]]
    assert all(r["verdict"] == "ok" for r in after["steps"] if r["id"] == "V1.2")
    # Every row the base had but V1.2 is kept as it was, in place.
    keep = [r for r in before["steps"] if r["id"] != "V1.2"]
    assert [r for r in after["steps"] if r["id"] != "V1.2"] == keep
    assert after["phases"]["renet"] == {"required": True, "ran": True}
    latest = world.root / receipt_mod.CACHE_DIR / receipt_mod.LATEST
    assert json.loads(latest.read_text()) == after
    assert receipt_mod.admit(world.root, TREE, DIGEST, {"renet", "account"}).ok


def test_a_partial_only_leaves_the_receipt_failed_and_a_second_completes_it(
    tmp_path: pathlib.Path,
) -> None:
    k2 = EXTRA_IDS[-1]
    rc, out = run_merge(tmp_path, make_world(tmp_path, ro_breach=True), fail=(k2,))
    assert rc == vm_check.EXIT_FAILED, out
    assert receipt_mod.failed_step_ids(archived(make_world(tmp_path))) == ["V1.2", k2]

    rc, out = run_merge(tmp_path, make_world(tmp_path), "--only", "V1.2", fail=(k2,))
    assert rc == vm_check.EXIT_FAILED, out
    # Review 2665cf79.1: a merge that stays FAILED names its result once, with no narrowed NOT_VERIFIED summary first.
    assert "merged into the FAILED receipt" in out, out
    assert "NOT_VERIFIED" not in out, out
    partial = archived(make_world(tmp_path))
    assert partial["status"] == receipt_mod.FAILED
    assert partial["reason"]["detail"].startswith(k2), partial["reason"]
    assert receipt_mod.failed_step_ids(partial) == [k2]
    assert receipt_mod.validate(partial) == []
    assert not receipt_mod.admit(make_world(tmp_path).root, TREE, DIGEST, {"renet"}).ok

    rc, out = run_merge(tmp_path, make_world(tmp_path), "--only", k2)
    assert rc == vm_check.EXIT_VERIFIED, out
    done = archived(make_world(tmp_path))
    assert done["status"] == receipt_mod.VERIFIED
    assert [e["steps"] for e in done["merged"]] == [["V1.2"], [k2]]


def test_an_only_at_another_tree_merges_into_nothing(tmp_path: pathlib.Path) -> None:
    """The only FAILED receipt is of another tree: the run at TREE finds no archive of its own tree, and the other tree's receipt is left as it was."""
    run_merge(tmp_path, make_world(tmp_path, ro_breach=True))
    world = make_world(tmp_path)
    failed = archived(world)
    other = "1" * 40
    folder = world.root / receipt_mod.CACHE_DIR
    (folder / f"{TREE}.json").unlink()
    receipt_mod.write(world.root, {**failed, "tree": other})
    rc, out = run_merge(tmp_path, world, "--only", "V1.2")
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert "no receipt is archived for tree %s" % TREE[:12] in out, out
    assert receipt_mod.read_archive(world.root, TREE) is None
    assert archived(world, other) == {**failed, "tree": other}


def test_an_only_naming_a_step_the_receipt_did_not_fail_is_refused(tmp_path: pathlib.Path) -> None:
    run_merge(tmp_path, make_world(tmp_path, ro_breach=True))
    world = make_world(tmp_path)
    rc, out = run_merge(tmp_path, world, "--only", "V1.2,V1.3")
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert "--only merge refused: the --only run names V1.3" in out, out
    assert archived(world)["status"] == receipt_mod.FAILED
    assert "merged" not in archived(world)


def test_an_only_that_fails_again_is_not_merged(tmp_path: pathlib.Path) -> None:
    run_merge(tmp_path, make_world(tmp_path, ro_breach=True))
    world = make_world(tmp_path, ro_breach=True)
    rc, out = run_merge(tmp_path, world, "--only", "V1.2")
    assert rc == vm_check.EXIT_FAILED, out
    assert "--only merge refused: the --only run has a failed row (V1.2)" in out, out
    assert "merged" not in archived(world)


def test_an_only_under_another_renet_build_is_not_merged(tmp_path: pathlib.Path) -> None:
    run_merge(tmp_path, make_world(tmp_path, ro_breach=True))
    world = make_world(tmp_path)
    failed = archived(world)
    failed["renet"] = {**failed["renet"], "sha256": HASH}
    receipt_mod.write(world.root, failed)
    rc, out = run_merge(tmp_path, world, "--only", "V1.2")
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert "is not the one the FAILED receipt was judged with" in out, out
    assert archived(world) == failed


class _StaleRenetWorld(World):
    """The worker answers a renet hash that is not the local build's, so V1.1 FAILS and the run stops before V1.2."""

    def run(self, argv, env=None, timeout=None) -> vm_check.Result:
        if list(argv[:1]) == ["ssh"] and argv[-1] == vm_check.PROBE_RENET_HASH:
            return vm_check.Result(0, "0" * 64 + "\n")
        return super().run(argv, env=env, timeout=timeout)


def test_a_failure_that_stopped_the_battery_never_merges_to_verified(
    tmp_path: pathlib.Path,
) -> None:
    """V1.1 FAILED, so V1.2 to the extra steps that need its forks are skip rows: a passing V1.1 alone leaves those skip rows in the ledger, which is NOT_VERIFIED, so nothing is written and the FAILED receipt stays. A skip row never merges a run to VERIFIED."""
    root = tmp_path / "repo"
    root.mkdir()
    rc, out = run_merge(tmp_path, _StaleRenetWorld(root))
    assert rc == vm_check.EXIT_FAILED, out
    world = make_world(tmp_path)
    before = archived(world)
    assert receipt_mod.failed_step_ids(before) == ["V1.1"]
    assert [r["verdict"] for r in _rows(before, "V1.2")] == ["skip"]
    rc, out = run_merge(tmp_path, world, "--only", "V1.1")
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert "--only merge not written: the merged ledger would be NOT_VERIFIED (phase-not-run" in out
    assert archived(world) == before
    assert not receipt_mod.admit(world.root, TREE, DIGEST, {"renet"}).ok


def test_a_red_a1_run_keeps_going_so_a_green_only_a1_merges_to_verified(
    tmp_path: pathlib.Path,
) -> None:
    """KEEP GOING: a red A1 suite no longer ends the run at the join, so A2 and every renet step recorded their ok rows, and a green `--only A1.1` (the one failed step rerun) merges into a ledger that is then whole: VERIFIED, and the push guard admits the tree. CONTROL: the old stop at the join left no renet row, and the same merge stayed NOT_VERIFIED."""
    red = make_world(tmp_path, suites={"A1.1": (1, "FAIL x\n1 failed\n")})
    rc, out = run_merge(tmp_path, red)
    assert rc == vm_check.EXIT_FAILED, out
    world = make_world(tmp_path)
    assert receipt_mod.failed_step_ids(archived(world)) == ["A1.1"]
    rc, out = run_merge(tmp_path, world, "--only", "A1.1")
    assert rc == vm_check.EXIT_VERIFIED, out
    assert "now VERIFIED" in out, out
    assert receipt_mod.admit(world.root, TREE, DIGEST, {"account"}).ok


def test_a_verified_receipt_takes_no_merge(tmp_path: pathlib.Path) -> None:
    run_merge(tmp_path, make_world(tmp_path))
    world = make_world(tmp_path)
    before = archived(world)
    rc, out = run_merge(tmp_path, world, "--only", "V1.2")
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert "--only refused before touching any fleet" in out, out
    assert "is VERIFIED, and only a FAILED receipt, or a NOT_VERIFIED one" in out, out
    assert archived(world) == before


def test_the_only_run_record_names_its_steps(tmp_path: pathlib.Path) -> None:
    plant_failed_archive(tmp_path)
    world = make_world(tmp_path)
    _rc, out = run_merge(tmp_path, world, "--only", "U1")
    runs = world.root / receipt_mod.CACHE_DIR / receipt_mod.RUNS_DIR
    records = [json.loads(p.read_text()) for p in runs.glob("vmc-*/receipt.json")]
    assert [r["only"] for r in records] == [["U1"]], out
    assert all(receipt_mod.validate(r) == [] for r in records)


def test_only_without_a_failed_receipt_refuses_before_any_fleet_step(
    tmp_path: pathlib.Path,
) -> None:
    """Defect d4083e06.2: an `--only` run with no receipt to merge into must not take the lock, start a gateway or run a leg's `ops up --force`."""
    world = make_world(tmp_path)
    rc, out = run_merge(tmp_path, world, "--only", "cli-migrate-23")
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert "--only refused before touching any fleet" in out, out
    assert "no receipt is archived for tree aaaaaaaaaaaa" in out, out
    assert world.rdc_calls() == [], world.rdc_calls()
    assert not any("ops" in c and "up" in c for c in world.rdc_calls())
    assert lock_is_free(tmp_path)
    runs = world.root / receipt_mod.CACHE_DIR / receipt_mod.RUNS_DIR
    assert not list(runs.glob("vmc-*")), "a refused run leaves no record"


def test_only_with_a_failed_receipt_is_not_refused(tmp_path: pathlib.Path) -> None:
    """The control of the refusal: with the FAILED receipt of the tree in place the same kind of run starts."""
    plant_failed_archive(tmp_path)
    _rc, out = run_merge(tmp_path, make_world(tmp_path), "--only", "V1.2")
    assert "refused before touching any fleet" not in out, out
    assert "iteration run" in out, out


# --------------------------------------------------------------------------- the disk preflight (defect d4083e06.1)


def _ceph_legs() -> list[tuple[str, Any]]:
    return [
        (a, leg)
        for a, leg in vm_check.external_legs(vm_check.trigger.AREAS)
        if leg.fleet in ("ceph", "ceph-workers")
    ]


def test_the_ceph_workers_fleet_needs_the_86_gib_renet_refused_on() -> None:
    """Run 6's refusal said 86.0 GiB for six VMs: bridge 8 + 5 x VM_DSK 48 + 3 ceph disks x 32, a quarter of it."""
    legs = [(a, leg) for a, leg in _ceph_legs() if leg.fleet == "ceph-workers"]
    assert legs
    assert vm_check.leg_disk_need(legs[0][1]) == 86 * vm_check.GIB


def test_the_disk_preflight_refuses_with_renets_numbers_and_the_cleanup_hint() -> None:
    legs = _ceph_legs()
    gib = vm_check.GIB
    msg = vm_check.disk_preflight(
        legs, "/var/lib/libvirt/images/rediacc-vms", int(45.9 * gib), {1: int(24.4 * gib)}
    )
    assert "45.9 GiB free" in msg, msg
    assert "24.4 GiB more" in msg, msg
    assert "about 86.0 GiB" in msg, msg
    assert "short by 15.7 GiB" in msg, msg
    assert "ops down" in msg, msg
    assert "REDIACC_VM_DISK_DIR" in msg, msg


def test_the_disk_preflight_admits_a_roomy_directory() -> None:
    """The control: the same legs with enough free space (or reclaim) are not refused."""
    legs = _ceph_legs()
    gib = vm_check.GIB
    assert vm_check.disk_preflight(legs, "/d", 90 * gib, {}) == ""
    assert vm_check.disk_preflight(legs, "/d", 50 * gib, {11: 40 * gib}) == ""
    assert vm_check.disk_preflight([], "/d", 0, {}) == ""


def test_the_disk_preflight_refuses_where_renet_refused_the_k8s_multinode_leg() -> None:
    """The 2026-12-14 proof-cycle refusal: "VM disk directory /var/lib/libvirt/images/rediacc-vms has 55.4 GiB free, and the VM disks this run replaces free 22.9 GiB more, but this run needs about 86.0 GiB (short by 7.8 GiB)". renet credits only the disks of the VMs the run recreates (`reclaimedDiskBytes(created)`); the disks of another group's VMs (bridge 5, worker 51) in the same directory free nothing for it."""
    legs = [
        (a, leg)
        for a, leg in vm_check.external_legs(vm_check.trigger.AREAS)
        if leg.id == "k8s-multinode-17-24"
    ]
    assert legs
    gib = vm_check.GIB
    # renet printed rounded values; these unrounded ones print the same (55.36 + 22.86 + 7.78 = 86.0).
    own = {1: 3.0, 11: 3.8, 12: 3.5, 21: 4.2, 22: 4.2, 23: 4.16}
    assert round(sum(own.values()), 2) == 22.86
    reclaim = {vm: int(size * gib) for vm, size in own.items()}
    reclaim.update({5: 5 * gib, 51: 4 * gib})
    msg = vm_check.disk_preflight(
        legs, "/var/lib/libvirt/images/rediacc-vms", int(55.36 * gib), reclaim
    )
    assert "55.4 GiB free" in msg, msg
    assert "22.9 GiB more" in msg, msg
    assert "about 86.0 GiB" in msg, msg
    assert "short by 7.8 GiB" in msg, msg


def _run_disk(tmp_path: pathlib.Path, world: World, *argv: str) -> tuple[int, str]:
    out = io.StringIO()
    rc = vm_check.main(
        [*argv, "--keep-work", "--wait", "0"],
        root=world.root,
        host=world,
        account=FakeAccount(),
        lock=vm_check.Lock(tmp_path / "vm-check.lock"),
        out=out,
        environ={
            "HOME": str(tmp_path / "home"),
            "PATH": os.environ.get("PATH", ""),
            "VM_NET_BASE": NET,
        },
        inputs_fn=lambda _root: DIGEST,
        account_modified_fn=lambda _root: False,
        dirty_fn=lambda _root, _surfaces: False,
        renet_modified_fn=lambda _root: False,
        account_digest_fn=lambda _root: ADIGEST,
        u1_fn=stub_u1,
        extra_fns=STUB_EXTRA,
    )
    return rc, out.getvalue()


def test_a_changed_run_refuses_a_full_disk_before_any_phase(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Through `main`: a run whose touched areas reach the ceph legs stops before the lock or any VM command when the disk cannot hold the fleet; a roomy host runs them."""
    gib = vm_check.GIB
    world = make_world(tmp_path, disk=(int(45.9 * gib), {1: int(24.4 * gib)}))
    rc, out, receipt = run_areas(tmp_path, monkeypatch, world, {"ceph"})
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt == {}, "a refused run writes no receipt"
    assert "Refusing to start: VM disk directory" in out, out
    assert "about 86.0 GiB" in out, out
    assert world.rdc_calls() == []
    assert lock_is_free(tmp_path)
    roomy = make_world(tmp_path, disk=(200 * gib, {}))
    _rc, out, _receipt = run_areas(tmp_path, monkeypatch, roomy, {"ceph"})
    assert "Refusing to start" not in out, out
    assert roomy.rdc_calls(), "the roomy run reached the fleet"


def test_an_only_leg_run_refuses_a_full_disk_and_a_roomy_one_starts(tmp_path: pathlib.Path) -> None:
    gib = vm_check.GIB
    plant_failed_archive(tmp_path)
    world = make_world(tmp_path, disk=(int(45.9 * gib), {1: int(24.4 * gib)}))
    rc, out = _run_disk(tmp_path, world, "--only", "ceph-08-09-12c")
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert "Refusing to start: VM disk directory" in out, out
    assert world.rdc_calls() == []
    # Control: the same run on a roomy host gets past the preflight.
    roomy = make_world(tmp_path, disk=(200 * gib, {}))
    _rc, out = _run_disk(tmp_path, roomy, "--only", "ceph-08-09-12c")
    assert "Refusing to start" not in out, out
    assert "iteration run" in out, out


# --------------------------------------------------------------------------- V2: --changed diffs against the newest VERIFIED tree on the branch


CLI_A = "packages/cli/src/remote/sync.ts"
CLI_B = "packages/cli/src/remote/sftp.ts"


def _commit_cli(root: pathlib.Path, rel: str, text: str) -> str:
    path = root / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)
    git(root, "add", rel)
    git(root, "commit", "-q", "-m", "touch %s" % rel)
    return git(root, "rev-parse", "HEAD")


def plant_verified(root: pathlib.Path, commit: str, **over: Any) -> dict[str, Any]:
    """A VERIFIED renet-side receipt for `commit`'s real tree and real inputs digest, written through the receipt module."""
    tree = git(root, "rev-parse", "%s^{tree}" % commit)
    receipt: dict[str, Any] = {
        "tier": "vm",
        "schema": receipt_mod.SCHEMA,
        "status": receipt_mod.VERIFIED,
        "reason": None,
        "tree": tree,
        "head": commit,
        "dirty": False,
        "inputs": vm_check.trigger.inputs(root, tree),
        "surfaces": ["cli-remote", "renet"],
        "submodules": {
            "private/renet": {"pointer": PTR, "checkout": PTR, "modified": False},
            "private/account": {"pointer": APTR, "checkout": APTR, "modified": False},
        },
        "renet": {"built": PTR, "modified": False, "sha256": HASH, "deployed": PTR},
        "trigger": {"base": "origin/main", "via": "x", "hits": [], "sides": ["renet"]},
        "phases": {
            "renet": {"required": True, "ran": True},
            "account": {"required": False, "ran": False},
        },
        "gateway": {"mode": None, "port": None, "started": None},
        "fleet": {"mode": "reused", "os": "ubuntu", "ips": [], "landlock": {}},
        "forks": [],
        "steps": [{"id": "V1.2", "desc": "x", "rc": 0, "verdict": "ok", "ms": 1, "evidence": ""}],
        "teardown": {"ok": True, "leftovers": []},
        "runId": "planted-%s" % commit[:8],
        "startedAt": "2026-11-09T00:00:00Z",
        "finishedAt": "2026-11-09T00:01:00Z",
        "wallMs": 60000,
    }
    receipt.update(over)
    receipt_mod.write(root, receipt)
    return receipt


def _base_of(root: pathlib.Path) -> tuple[Any, tuple[str, str] | None]:
    g = vm_check.trigger.make_git(root)
    return vm_check.with_verified_base(root, g, vm_check.trigger.push_base(g, "main"))


def test_with_no_verified_receipt_changed_diffs_against_the_push_base(
    tmp_path: pathlib.Path,
) -> None:
    root = fixture_repo(tmp_path)
    seed = git(root, "rev-parse", "HEAD")
    _commit_cli(root, CLI_A, "a\n")
    base, verified = _base_of(root)
    assert verified is None
    assert base.merge_base == seed
    assert base.ref == "origin/main"


def test_a_verified_receipt_on_the_branch_becomes_the_base(tmp_path: pathlib.Path) -> None:
    root = fixture_repo(tmp_path)
    first = _commit_cli(root, CLI_A, "a\n")
    plant_verified(root, first)
    _commit_cli(root, CLI_B, "b\n")
    base, verified = _base_of(root)
    assert verified == (first, git(root, "rev-parse", "%s^{tree}" % first))
    assert base.merge_base == first
    assert "newest VERIFIED receipt" in str(base.via)


def test_the_newest_of_two_verified_receipts_is_the_base(tmp_path: pathlib.Path) -> None:
    root = fixture_repo(tmp_path)
    first = _commit_cli(root, CLI_A, "a\n")
    plant_verified(root, first)
    second = _commit_cli(root, CLI_B, "b\n")
    plant_verified(root, second)
    _commit_cli(root, CLI_A, "a2\n")
    _base, verified = _base_of(root)
    assert verified is not None
    assert verified[0] == second


@pytest.mark.parametrize(
    "over",
    [
        {"status": receipt_mod.FAILED, "reason": {"class": "step-failed", "detail": "V1.2"}},
        {"renet": {"built": "0" * 40, "modified": False, "sha256": HASH, "deployed": PTR}},
        {"dirty": True},
        {
            "phases": {
                "renet": {"required": False, "ran": False},
                "account": {"required": True, "ran": True},
            },
            "surfaces": ["account"],
            "trigger": {"base": "origin/main", "via": "x", "hits": [], "sides": ["account"]},
        },
    ],
    ids=["failed", "build-mismatch", "dirty", "account-only"],
)
def test_a_receipt_the_guard_would_refuse_is_never_the_base(
    tmp_path: pathlib.Path, over: dict[str, Any]
) -> None:
    root = fixture_repo(tmp_path)
    first = _commit_cli(root, CLI_A, "a\n")
    plant_verified(root, first, **over)
    _commit_cli(root, CLI_B, "b\n")
    base, verified = _base_of(root)
    assert verified is None
    assert base.ref == "origin/main"


def test_changed_after_a_verified_run_selects_only_what_changed_since_it(
    tmp_path: pathlib.Path,
) -> None:
    root = fixture_repo(tmp_path)
    first = _commit_cli(root, CLI_A, "a\n")
    plant_verified(root, first)
    _commit_cli(root, CLI_B, "b\n")
    world = World(root)
    rc, out, receipt = run_check(tmp_path, world, "--changed")
    assert rc == vm_check.EXIT_VERIFIED, out
    assert receipt["trigger"]["base"] == first
    assert receipt["trigger"]["hits"] == [CLI_B]
    assert receipt["trigger"]["verifiedBase"] == {
        "head": first,
        "tree": git(root, "rev-parse", "%s^{tree}" % first),
    }


def test_changed_with_nothing_since_the_verified_run_is_a_no_op(tmp_path: pathlib.Path) -> None:
    root = fixture_repo(tmp_path)
    first = _commit_cli(root, CLI_A, "a\n")
    plant_verified(root, first)
    (root / "docs.md").write_text("docs\n")
    world = World(root)
    rc, out, _receipt = run_check(tmp_path, world, "--changed")
    assert rc == 0, out
    assert "no trigger path changed since %s" % first in out, out
    assert world.rdc_calls() == []


def test_an_explicit_base_is_never_replaced_by_a_verified_one(tmp_path: pathlib.Path) -> None:
    root = fixture_repo(tmp_path)
    git(root, "tag", "v0")
    first = _commit_cli(root, CLI_A, "a\n")
    plant_verified(root, first)
    _commit_cli(root, CLI_B, "b\n")
    world = World(root)
    rc, out, receipt = run_check(tmp_path, world, "--changed", "--base", "v0")
    assert rc == vm_check.EXIT_VERIFIED, out
    assert receipt["trigger"]["base"] == "v0"
    assert "verifiedBase" not in receipt["trigger"]
    assert sorted(receipt["trigger"]["hits"]) == sorted([CLI_A, CLI_B])


def test_a_missing_renet_binary_is_told_apart_from_other_refusals():
    """A freshly recreated ops VM has no renet, and P5 installs it with machine setup; any other repo-list refusal keeps its own verdict."""
    fresh = "Failed to start a detached job on 'ops-worker': env: '/usr/lib/rediacc/renet/0.0.0-dev/renet': No such file or directory"
    assert vm_check._renet_binary_missing(fresh)
    # GNU env under a UTF-8 locale quotes with U+2018/U+2019 (a recreated fleet, 2026-11-12).
    assert vm_check._renet_binary_missing(
        "Failed to start a detached job on 'ops-worker': env: \u2018/usr/lib/rediacc/renet/0.0.0-dev/renet\u2019: No such file or directory"
    )
    # The binary path unquoted, as a plain `exec` failure prints it.
    assert vm_check._renet_binary_missing(
        "/usr/lib/rediacc/renet/0.0.0-dev/renet: No such file or directory"
    )
    assert not vm_check._renet_binary_missing("SSH connection error: connect EHOSTUNREACH")
    assert not vm_check._renet_binary_missing(
        "open %s/config.json: No such file or directory" % well_known.ETC_DIR
    )
    # An unrelated file under a renet path, or a path that only starts with renet, is not the missing binary.
    assert not vm_check._renet_binary_missing(
        "open '/var/lib/rediacc/renet/state.json': No such file or directory"
    )
    assert not vm_check._renet_binary_missing(
        "env: '/opt/renet-repos/x': No such file or directory"
    )


RENET_GONE = "Failed to start a detached job on 'ops-worker': env: '/usr/lib/rediacc/renet/0.0.0-dev/renet': No such file or directory"


def test_a_missing_renet_binary_is_installed_once_then_the_list_is_read_again(
    tmp_path: pathlib.Path,
) -> None:
    """P3's leftover check lists first and P5 after it; the one `machine setup` serves both and the run goes on."""
    world = make_world(tmp_path, list_refusal=RENET_GONE)
    rc, out, _receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    setups = [c for c in world.rdc_calls() if c[:2] == ["machine", "setup"]]
    assert setups == [["machine", "setup", vm_check.OPS_WORKER_NAME, "--yes"]], setups


def test_a_failed_renet_install_ends_the_list_as_fleet_unavailable(tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path, list_refusal=RENET_GONE, setup_rc=1)
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "fleet-unavailable"
    assert "found no renet binary" in receipt["reason"]["detail"]


def test_an_unrelated_list_refusal_never_runs_machine_setup(tmp_path: pathlib.Path) -> None:
    world = make_world(
        tmp_path, list_refusal="open '/var/lib/rediacc/renet/state.json': No such file or directory"
    )
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert not [c for c in world.rdc_calls() if c[:2] == ["machine", "setup"]]
    assert "state.json" in receipt["reason"]["detail"]


class _UnlistedError(Exception):
    """An exception the collector's CRASHES tuple does not name."""


class DyingSuiteWorld(World):
    def run_suite(self, argv, env=None, timeout=None) -> vm_check.Result:
        if list(argv)[4:5] == ["check:ci-account-server"]:
            raise _UnlistedError("planted")
        return super().run_suite(argv, env, timeout)


@pytest.mark.filterwarnings("ignore::pytest.PytestUnhandledThreadExceptionWarning")
def test_an_a1_thread_that_dies_on_an_unlisted_exception_fails_the_join_and_records_no_a1_row(
    tmp_path: pathlib.Path,
) -> None:
    """f28c7b8f.2: the join sees fewer results than suites and no recorded error, and fails instead of reporting only the rows that exist. The join ends the battery, so P5 has run beside the thread; the run is still not VERIFIED and carries no A1 row."""
    root = tmp_path / "repo"
    root.mkdir()
    world = DyingSuiteWorld(root)
    rc, out, receipt = run_check(tmp_path, world)
    assert rc != vm_check.EXIT_VERIFIED, out
    assert "the A1 suite thread ended after 0 of 4 suites" in out
    assert not [s for s in _ids(receipt) if s.startswith("A1.")], _ids(receipt)


def test_only_a1_runs_just_the_named_suite_on_the_serial_path(tmp_path: pathlib.Path) -> None:
    """f28c7b8f.3: `--only A1.2` goes through `a1_suites`, which filters, and starts no A1 thread."""
    world = make_world(tmp_path)
    _run_only(tmp_path, world, "A1.2")
    wanted = [script for step, script, _p in vm_check.ACCOUNT_SUITES if step == "A1.2"]
    assert [c[4] for c in world.npm_calls()] == wanted
    assert len(world.npm_calls()) == 1


# ---- the disk preflight's production probe and its plan arithmetic (fe1ccb29) ----


def test_the_host_disk_probe_counts_reclaimable_disks_and_reads_a_missing_dir_at_its_parent(
    tmp_path: pathlib.Path,
) -> None:
    """fe1ccb29.2: `World` overrides `disk_space`, so the real probe runs here against a real directory."""
    disks = tmp_path / "vms" / "nested"
    disks.mkdir(parents=True)
    (disks / "rediacc-vm-sys.ubuntu24.04.11.qcow2").write_bytes(b"x" * 8192)
    (tmp_path / "vms" / "rediacc-vm-ceph-disk.ubuntu24.04.21.qcow2").write_bytes(b"y" * 8192)
    (disks / "rediacc-vm-seed.ubuntu24.04.11.img").write_bytes(b"s" * 8192)
    (disks / "unrelated.img").write_bytes(b"z" * 8192)
    free, reclaim = vm_check.Host.disk_space(cast("Any", SimpleNamespace()), str(tmp_path / "vms"))
    assert free > 0
    assert set(reclaim) == {11, 21}, reclaim
    assert reclaim[11] >= 8192
    assert reclaim[21] >= 8192
    # Control: the unrelated file is not credited, so a directory holding only it reclaims nothing.
    other = tmp_path / "other"
    other.mkdir()
    (other / "unrelated.img").write_bytes(b"z" * 8192)
    assert vm_check.Host.disk_space(cast("Any", SimpleNamespace()), str(other))[1] == {}
    # A directory that does not exist is read at its nearest existing parent and reclaims nothing.
    free_missing, reclaim_missing = vm_check.Host.disk_space(
        cast("Any", SimpleNamespace()), str(tmp_path / "absent" / "deeper")
    )
    assert free_missing > 0
    assert reclaim_missing == {}


def test_the_host_disk_probe_skips_a_file_that_vanishes_and_counts_the_rest(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Review 45f61995.1: a disk that disappears between the walk and its stat is skipped alone; the count goes on. Control: without the vanishing file both disks are counted."""
    vms = tmp_path / "vms"
    vms.mkdir()
    (vms / "rediacc-vm-sys.ubuntu24.04.11.qcow2").write_bytes(b"x" * 8192)
    (vms / "rediacc-vm-ceph-disk.ubuntu24.04.21.qcow2").write_bytes(b"y" * 8192)
    _, both = vm_check.Host.disk_space(cast("Any", SimpleNamespace()), str(vms))
    assert set(both) == {11, 21}
    real_stat = pathlib.Path.stat

    def stat(self: pathlib.Path, *args: Any, **kwargs: Any) -> Any:
        if self.name == "rediacc-vm-sys.ubuntu24.04.11.qcow2":
            raise FileNotFoundError(self.name)
        return real_stat(self, *args, **kwargs)

    monkeypatch.setattr(pathlib.Path, "stat", stat)
    _, one = vm_check.Host.disk_space(cast("Any", SimpleNamespace()), str(vms))
    assert set(one) == {21}


def test_plan_disk_need_arithmetic_for_basic_other_bridges_and_overrides() -> None:
    """fe1ccb29.3: each branch of the plan, from renet's DISK_FILL_RATIO of every virtual disk."""
    gib = vm_check.GIB
    assert vm_check.plan_disk_need({}, []) == int((8 + 16 * 5 + 32 * 3) * 0.25 * gib)
    assert vm_check.plan_disk_need({}, ["--basic"]) == int((8 + 16) * 0.25 * gib)
    assert vm_check.plan_disk_need({"VM_BRIDGE": "2"}, []) == int(8 * 0.25 * gib)
    other_bridge = {"VM_BRIDGE": "2", "VM_WORKERS": "21"}
    assert vm_check.plan_disk_need(other_bridge, []) == int((8 + 16) * 0.25 * gib)
    env = {"VM_DSK": "10", "VM_CEPH_DISK_SIZE": "20", "VM_WORKERS": "11", "VM_CEPH_NODES": "21 22"}
    assert vm_check.plan_disk_need(env, []) == int((8 + 10 * 3 + 20 * 2) * 0.25 * gib)


# --------------------------------------------------------------------------- --commit: a pinned run from the kept clone (PLAN-push-decoupling R5)


def _pinned_run(
    tmp_path: pathlib.Path,
    before: Callable[[pathlib.Path], object] | None = None,
    **extra: Any,
) -> tuple[int, str, World, pathlib.Path, pathlib.Path]:
    live = tmp_path / "live"
    clone = tmp_path / "clone"
    live.mkdir()
    clone.mkdir()
    if before is not None:
        before(live)
    (live / ".account-state").write_text("gateway_port=4111\n")
    world = World(clone)
    out = io.StringIO()
    environ = {
        "HOME": str(tmp_path / "home"),
        "PATH": "%s/node_modules/.bin:/usr/bin" % live,
        "CLAUDE_PROJECT_DIR": str(live),
        "npm_config_user_agent": "npm",
        "VM_NET_BASE": NET,
    }
    rc = vm_check.main(
        ["--commit", "abc1234", "--keep-work", "--wait", "0"],
        pin_fn=lambda _live, _spec, _env: (clone, HEAD),
        root=live,
        host=world,
        account=FakeAccount(),
        lock=vm_check.Lock(tmp_path / "vm-check.lock"),
        out=out,
        environ=environ,
        inputs_fn=lambda _root: DIGEST,
        account_modified_fn=lambda _root: False,
        dirty_fn=lambda _root, _surfaces: False,
        renet_modified_fn=lambda _root: False,
        account_digest_fn=lambda _root: ADIGEST,
        u1_fn=stub_u1,
        extra_fns=STUB_EXTRA,
        **extra,
    )
    return rc, out.getvalue(), world, live, clone


def test_a_pinned_run_builds_and_reads_only_clone_paths_and_files_the_receipt_under_the_tree(
    tmp_path: pathlib.Path,
) -> None:
    rc, out, world, live, clone = _pinned_run(tmp_path)
    assert rc == vm_check.EXIT_VERIFIED, out
    # Every rdc call, the renet build check and the CLI build go through the clone's own files.
    assert world.rdc_calls()
    leaked = [c for c in world.calls if str(live) in " ".join(c)]
    assert not leaked, leaked
    for env in world.envs:
        assert not [v for v in env.values() if str(live) in v]
        assert not [k for k in env if k.startswith("npm_")]
    # The receipt: the clone holds its own latest, the main checkout gets only the pinned tree's archive.
    archive = live / receipt_mod.CACHE_DIR / ("%s.json" % TREE)
    assert archive.is_file()
    assert json.loads(archive.read_text())["tree"] == TREE
    assert not (live / receipt_mod.CACHE_DIR / receipt_mod.LATEST).exists()
    assert (clone / receipt_mod.CACHE_DIR / receipt_mod.LATEST).is_file()
    # The main checkout's gateway record and state are untouched.
    assert not (live / receipt_mod.CACHE_DIR / vm_check.GATEWAY_RECORD).exists()
    assert (live / ".account-state").read_text() == "gateway_port=4111\n"


def test_a_pinned_receipt_that_cannot_be_filed_ends_the_run_not_verified(
    tmp_path: pathlib.Path,
) -> None:
    """9387f6ba.1: a failed copy into the main checkout left VERIFIED and EXIT_VERIFIED with no archive for the push guard. A plain file where the receipt folder's first component goes makes the copy raise OSError."""

    def block(live: pathlib.Path) -> None:
        (live / pathlib.PurePath(receipt_mod.CACHE_DIR).parts[0]).write_text("not a folder")

    rc, out, _world, live, _clone = _pinned_run(tmp_path, before=block)
    assert "could not be filed" in out, out
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert "vm:check VERIFIED" not in out, out
    assert not (live / receipt_mod.CACHE_DIR / ("%s.json" % TREE)).exists()
    # ef59d037.2: the receipt the clone keeps carries the downgrade, so it never contradicts the exit code.
    kept = json.loads((_clone / receipt_mod.CACHE_DIR / receipt_mod.LATEST).read_text())
    assert kept["status"] == receipt_mod.NOT_VERIFIED, kept["status"]
    assert kept["reason"]["class"] == "pinned-receipt-not-filed", kept["reason"]


def test_a_pinned_only_merge_files_the_receipt_in_the_main_checkout(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """9387f6ba.2: the merge path of an `--only` run calls `_publish_pinned` after writing the merged receipt, and a failed filing downgrades its VERIFIED."""
    calls: list[str] = []
    answers = iter([True, False])

    def publish(_self: Any) -> bool:
        calls.append("publish")
        return next(answers)

    monkeypatch.setattr(vm_check.VmCheck, "_publish_pinned", publish)
    rc, out = run_merge(tmp_path, make_world(tmp_path, ro_breach=True))
    assert rc == vm_check.EXIT_FAILED, out
    calls.clear()
    world_merge = make_world(tmp_path)
    rc, out = run_merge(tmp_path, world_merge, "--only", "V1.2")
    assert calls == ["publish"], calls
    # The second answer is False, so the merge's VERIFIED is downgraded.
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    # ef59d037.3: the unfiled merge leaves the FAILED receipt on disk, never the merged VERIFIED one.
    assert archived(world_merge)["status"] == receipt_mod.FAILED
    assert not archived(world_merge).get("merged")
    assert vm_check.VmCheck._unfiled(receipt_mod.VERIFIED, None)[0] == receipt_mod.NOT_VERIFIED
    assert vm_check.VmCheck._unfiled(receipt_mod.FAILED, None) == (receipt_mod.FAILED, None)


def test_a_pin_that_cannot_run_is_refused_before_the_lock_or_the_fleet(
    tmp_path: pathlib.Path,
) -> None:
    world = make_world(tmp_path)
    out = io.StringIO()
    rc = vm_check.main(
        ["--commit", "abc1234", "--keep-work", "--wait", "0"],
        pin_fn=lambda _live, _spec, _env: "the kept clone sits at nothing",
        root=world.root,
        host=world,
        account=FakeAccount(),
        lock=vm_check.Lock(tmp_path / "vm-check.lock"),
        out=out,
        environ={"HOME": str(tmp_path / "home"), "VM_NET_BASE": NET},
    )
    assert rc == vm_check.EXIT_FAILED
    assert world.calls == []
    assert lock_is_free(tmp_path)


def test_a_lease_is_still_refused_with_or_without_a_pin(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    main_tree = tmp_path / "main"
    fake = SimpleNamespace(lease_main=lambda _root: main_tree)
    real = vm_check.importlib.import_module
    monkeypatch.setattr(
        vm_check.importlib, "import_module", lambda n: fake if n == "wl_core" else real(n)
    )
    for argv in (["--commit", "abc1234"], []):
        refusal = vm_check.lease_refusal(tmp_path / "lease", argv)
        assert refusal is not None
        assert "is a lease of" in refusal
    assert vm_check.lease_refusal(tmp_path / "lease", ["--dry-run"]) is None


def test_the_fleet_lock_file_name_is_unchanged() -> None:
    assert vm_check.LOCK_NAME == "rediacc-vm-check.lock"
    assert vm_check.lock_path({"XDG_RUNTIME_DIR": "/nonexistent-dir"}).name in {
        "rediacc-vm-check.lock",
        "rediacc-vm-check-%d.lock" % os.getuid(),
    }


def test_commit_does_not_combine_with_dry_run() -> None:
    with pytest.raises(SystemExit):
        vm_check.parse_args(["--commit", "abc1234", "--dry-run"], {})
    assert vm_check.parse_args(["--commit", " abc1234 "], {}).commit == "abc1234"
    assert vm_check.parse_args([], {}).commit == ""


# --------------------------------------------------------------------------- PT2: --commit with --changed, holding the kept clone (agent/plans/PLAN-proof-tree.md D4)


def test_commit_combines_with_changed() -> None:
    """PT2 case 1, the parse half. Its control: the old refusal ("--commit judges the whole pinned tree") restored makes this raise SystemExit."""
    opts = vm_check.parse_args(["--commit", "abc1234", "--changed"], {})
    assert opts.commit == "abc1234"
    assert opts.changed is True


def _vcs(cwd: pathlib.Path, *args: str) -> str:
    return subprocess.run(
        ["git", "-C", str(cwd), "-c", "user.email=t@t", "-c", "user.name=t", *args],
        check=True,
        capture_output=True,
        text=True,
    ).stdout.strip()


def _commit_file(repo: pathlib.Path, rel: str, text: str) -> str:
    path = repo / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)
    _vcs(repo, "add", rel)
    _vcs(repo, "commit", "-q", "-m", rel)
    return _vcs(repo, "rev-parse", "HEAD")


def test_a_pinned_changed_run_selects_phases_from_the_pinned_diff(tmp_path: pathlib.Path) -> None:
    """PT2 case 1, the trigger half: the pinned commit touches only the CLI remote code (renet side); the main checkout's later commit touches packages/shared/src (account side). The pinned run diffs the pinned commit against its push base in the main checkout, so only the renet phase is required."""
    live = tmp_path / "live"
    live.mkdir()
    _vcs(live, "init", "-q", "-b", "work")
    base = _commit_file(live, "README.md", "base\n")
    _vcs(live, "update-ref", "refs/remotes/origin/work", base)
    pinned = _commit_file(live, "packages/cli/src/remote/pinned.ts", "export const p = 1;\n")
    _commit_file(live, "packages/shared/src/later.ts", "export const l = 1;\n")
    clone = tmp_path / "clone"
    subprocess.run(["git", "clone", "-q", str(live), str(clone)], check=True)
    _vcs(clone, "checkout", "-q", "--detach", pinned)
    world = World(clone)
    check = _bare_check(
        tmp_path,
        world,
        opts=vm_check.Options(changed=True, commit=pinned),
        publish_root=live,
    )
    check.head = pinned
    check.tree = _vcs(clone, "rev-parse", "HEAD^{tree}")
    assert check._evaluate_trigger() is True
    assert check.phases["renet"]["required"] is True
    assert check.phases["account"]["required"] is False, check.trigger_info
    assert check.trigger_info["sides"] == ["renet"]
    assert check.trigger_info["hits"] == ["packages/cli/src/remote/pinned.ts"], check.trigger_info
    assert check.trigger_info["base"] == "origin/work"


def test_a_pinned_commit_already_below_the_push_base_selects_nothing(
    tmp_path: pathlib.Path,
) -> None:
    """The merge base is the PINNED commit's, not the main checkout HEAD's. Its control: with push_base's HEAD merge base kept, the clone's tree (the pinned commit) is diffed against the later pushed commit, the removal of packages/shared/src/later.ts reads as an account hit, and the trigger fires."""
    live = tmp_path / "live"
    live.mkdir()
    _vcs(live, "init", "-q", "-b", "work")
    _commit_file(live, "README.md", "base\n")
    pinned = _commit_file(live, "packages/cli/src/remote/pinned.ts", "export const p = 1;\n")
    later = _commit_file(live, "packages/shared/src/later.ts", "export const l = 1;\n")
    _vcs(live, "update-ref", "refs/remotes/origin/work", later)
    clone = tmp_path / "clone"
    subprocess.run(["git", "clone", "-q", str(live), str(clone)], check=True)
    _vcs(clone, "checkout", "-q", "--detach", pinned)
    check = _bare_check(
        tmp_path,
        World(clone),
        opts=vm_check.Options(changed=True, commit=pinned),
        publish_root=live,
    )
    check.head = pinned
    check.tree = _vcs(clone, "rev-parse", "HEAD^{tree}")
    assert check._evaluate_trigger() is False, check.trigger_info


def test_a_second_pinned_run_while_the_clone_lock_is_held_is_refused_naming_the_holder(
    tmp_path: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """PT2 case 2: a live holder (another pinned run, or ci:quick in the clone) refuses the run before the lock, the fleet or the gateway is touched, and leaves the holder's lock as it was."""
    holder = subprocess.Popen(["sleep", "30"])
    body = json.dumps({"pid": holder.pid, "at": "2026-12-03T14:00:00.000Z"})
    try:

        def plant(_live: pathlib.Path) -> None:
            (tmp_path / "clone.lock").write_text(body)

        rc, out, world, _live, _clone = _pinned_run(tmp_path, before=plant)
    finally:
        holder.kill()
        holder.wait()
    assert rc == vm_check.EXIT_FAILED, out
    err = capsys.readouterr().err
    assert "held by pid %d since 2026-12-03T14:00:00.000Z" % holder.pid in err, err
    assert world.calls == []
    assert (tmp_path / "clone.lock").read_text() == body
    assert lock_is_free(tmp_path)


def test_a_pinned_run_holds_the_clone_lock_for_its_whole_run_and_releases_it(
    tmp_path: pathlib.Path,
) -> None:
    """The lock names this process while the run's steps run, and is gone after; a lock left by a dead pid is taken over."""
    dead = subprocess.Popen(["true"])
    dead.wait()
    lock_file = tmp_path / "clone.lock"
    seen: list[Any] = []

    class Watched(World):
        def run(self, argv, env=None, timeout=None) -> vm_check.Result:
            if not seen:
                seen.append(json.loads(lock_file.read_text())["pid"])
            return super().run(argv, env, timeout)

    live = tmp_path / "live"
    clone = tmp_path / "clone"
    live.mkdir()
    clone.mkdir()
    (live / ".account-state").write_text("gateway_port=4111\n")
    lock_file.write_text(json.dumps({"pid": dead.pid, "at": "x"}))
    world = Watched(clone)
    out = io.StringIO()
    rc = vm_check.main(
        ["--commit", "abc1234", "--keep-work", "--wait", "0"],
        pin_fn=lambda _live, _spec, _env: (clone, HEAD),
        root=live,
        host=world,
        account=FakeAccount(),
        lock=vm_check.Lock(tmp_path / "vm-check.lock"),
        out=out,
        environ={"HOME": str(tmp_path / "home"), "VM_NET_BASE": NET},
        inputs_fn=lambda _root: DIGEST,
        account_modified_fn=lambda _root: False,
        dirty_fn=lambda _root, _surfaces: False,
        renet_modified_fn=lambda _root: False,
        account_digest_fn=lambda _root: ADIGEST,
        u1_fn=stub_u1,
        extra_fns=STUB_EXTRA,
    )
    assert rc == vm_check.EXIT_VERIFIED, out.getvalue()
    assert seen == [os.getpid()]
    assert not lock_file.exists()


def test_a_clone_that_moves_while_the_lock_is_taken_is_refused(tmp_path: pathlib.Path) -> None:
    answers = iter([(tmp_path / "clone", HEAD), (tmp_path / "clone", "9" * 40)])
    (tmp_path / "clone").mkdir()
    rc = vm_check.main(
        ["--commit", "abc1234", "--keep-work", "--wait", "0"],
        pin_fn=lambda _live, _spec, _env: next(answers),
        root=tmp_path,
        host=make_world(tmp_path),
        account=FakeAccount(),
        lock=vm_check.Lock(tmp_path / "vm-check.lock"),
        out=io.StringIO(),
        environ={"HOME": str(tmp_path / "home"), "VM_NET_BASE": NET},
    )
    assert rc == vm_check.EXIT_FAILED
    assert not (tmp_path / "clone.lock").exists()


@pytest.mark.parametrize("pid", [0, -1, -4242])
def test_a_clone_lock_naming_pid_zero_or_a_negative_pid_is_stale(
    tmp_path: pathlib.Path, pid: int
) -> None:
    """Review 78d676c7.2: `os.kill(0, 0)` signals the caller's own process group and a negative pid a whole group, so either answers "alive" and the lock was never taken over. No process has such a pid, so the lock is stale and taken. CONTROL: a lock naming this live process is refused (test_release_never_removes_a_lock_another_process_took)."""
    assert vm_check._pid_alive(pid) is False
    path = vm_check.clone_lock_path(tmp_path / "clone")
    path.write_text(json.dumps({"pid": pid, "at": "x"}))
    assert vm_check.hold_clone_lock(tmp_path / "clone", pid=os.getpid()) == path
    assert json.loads(path.read_text())["pid"] == os.getpid()


def test_release_never_removes_a_lock_another_process_took(tmp_path: pathlib.Path) -> None:
    path = vm_check.clone_lock_path(tmp_path / "clone")
    assert path == tmp_path / "clone.lock"
    assert vm_check.hold_clone_lock(tmp_path / "clone", pid=os.getpid()) == path
    assert "held by pid %d" % os.getpid() in str(vm_check.hold_clone_lock(tmp_path / "clone"))
    path.write_text(json.dumps({"pid": 1, "at": "x"}))
    vm_check.release_clone_lock(path)
    assert path.exists()


@pytest.mark.parametrize("body", ["", "{not json", "[]"])
def test_an_old_unreadable_clone_lock_is_taken_over(tmp_path: pathlib.Path, body: str) -> None:
    """Review 78d676c7.1: a run killed between the O_EXCL create and the write leaves an empty or garbled lock that names no pid; once it is older than the write window it is stale and taken over, instead of refusing every later pinned run with `held by pid unknown`."""
    path = vm_check.clone_lock_path(tmp_path / "clone")
    path.write_text(body)
    old = time.time() - vm_check.GARBLED_LOCK_GRACE_S - 5
    os.utime(path, (old, old))
    assert vm_check.hold_clone_lock(tmp_path / "clone", pid=os.getpid()) == path
    assert json.loads(path.read_text())["pid"] == os.getpid()


def test_a_fresh_unreadable_clone_lock_is_left_to_its_writer(tmp_path: pathlib.Path) -> None:
    """The control: a lock that names no pid yet but is younger than the write window may be a run between its create and its write, so it is refused naming that, never taken over."""
    path = vm_check.clone_lock_path(tmp_path / "clone")
    path.write_text("")
    got = vm_check.hold_clone_lock(tmp_path / "clone", pid=os.getpid())
    assert isinstance(got, str), got
    assert "names no pid yet" in got, got
    assert path.read_text() == ""


# --------------------------------------------------------------------------- PT4: the receipt carries inputsBy (agent/plans/PLAN-proof-tree.md D2)


def test_a_receipt_carries_inputs_by_when_surfaces_gives_it(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    by = {"renet": "1" * 64, "account": "2" * 64}
    monkeypatch.setattr(vm_check.trigger, "inputs_by", lambda _root: dict(by), raising=False)
    world = make_world(tmp_path)
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert receipt["inputsBy"] == by
    assert receipt["inputs"] == DIGEST


def test_a_receipt_has_no_inputs_by_without_the_function(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delattr(vm_check.trigger, "inputs_by", raising=False)
    rc, out, receipt = run_check(tmp_path, make_world(tmp_path))
    assert rc == vm_check.EXIT_VERIFIED, out
    assert "inputsBy" not in receipt


@pytest.mark.parametrize("gave", [None, {}])
def test_a_receipt_has_no_inputs_by_when_the_function_gives_nothing(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, gave: Any
) -> None:
    """Review 71c7e56c.1: `inputs_by` present but answering None or an empty map gave nothing, so the receipt carries no `inputsBy` and is judged whole-tier. CONTROL: test_a_receipt_carries_inputs_by_when_surfaces_gives_it."""
    monkeypatch.setattr(vm_check.trigger, "inputs_by", lambda _root: gave, raising=False)
    rc, out, receipt = run_check(tmp_path, make_world(tmp_path))
    assert rc == vm_check.EXIT_VERIFIED, out
    assert "inputsBy" not in receipt, receipt.get("inputsBy")


def test_a_receipt_carries_product_by_beside_inputs_by(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """INSTRUMENT-STALE ADMISSION: the receipt records `surfaces.product_by` as `productBy`, so the live recorder can admit it across a drill-script-only edit."""
    product = {"renet": "3" * 64, "account": "4" * 64}
    monkeypatch.setattr(vm_check.trigger, "product_by", lambda _root: dict(product))
    rc, out, receipt = run_check(tmp_path, make_world(tmp_path))
    assert rc == vm_check.EXIT_VERIFIED, out
    assert receipt[vm_check.receipt_mod.PRODUCT_BY] == product
    monkeypatch.setattr(vm_check.trigger, "product_by", lambda _root: None)
    _rc, _out, bare = run_check(tmp_path, make_world(tmp_path))
    assert vm_check.receipt_mod.PRODUCT_BY not in bare


def test_kept_clone_dir_follows_the_ci_quick_formula(tmp_path: pathlib.Path) -> None:
    live = tmp_path / "live"
    live.mkdir()
    key = hashlib.sha256(str(live.resolve()).encode()).hexdigest()[:8]
    got = vm_check.kept_clone_dir(live, {"XDG_CACHE_HOME": str(tmp_path / "c")})
    assert got == tmp_path / "c" / "rediacc" / "ci-quick-clones" / ("live-%s" % key)
    assert vm_check.kept_clone_dir(live, {"CI_QUICK_CLONE_DIR": str(tmp_path / "x")}) == (
        tmp_path / "x"
    )


def test_resolve_pin_refuses_a_clone_not_at_the_commit_and_a_non_ancestor(
    tmp_path: pathlib.Path,
) -> None:
    def vcs(cwd: pathlib.Path, *args: str) -> str:
        return subprocess.run(
            ["git", "-C", str(cwd), "-c", "user.email=t@t", "-c", "user.name=t", *args],
            check=True,
            capture_output=True,
            text=True,
        ).stdout.strip()

    live = tmp_path / "live"
    live.mkdir()
    vcs(live, "init", "-q")
    for name in ("a", "b"):
        (live / name).write_text(name)
        vcs(live, "add", name)
        vcs(live, "commit", "-q", "-m", name)
    first = vcs(live, "rev-parse", "HEAD~1")
    tip = vcs(live, "rev-parse", "HEAD")
    clone = tmp_path / "clone"
    subprocess.run(["git", "clone", "-q", str(live), str(clone)], check=True)
    env = {"CI_QUICK_CLONE_DIR": str(clone)}
    vcs(clone, "checkout", "-q", "--detach", first)
    assert vm_check.resolve_pin(live, first, env) == (clone, first)
    assert "sits at" in str(vm_check.resolve_pin(live, tip, env))
    assert "names no commit" in str(vm_check.resolve_pin(live, "f" * 40, env))
    vcs(live, "checkout", "-q", "--detach", first)
    assert "not an ancestor" in str(vm_check.resolve_pin(live, tip, env))


TMPFS_MOUNTS = "/dev/sda1 / ext4 rw 0 0\ntmpfs /tmp tmpfs rw,usrquota 0 0\n"


def _tmpdirs(world: World) -> set[str | None]:
    return {e.get("TMPDIR") for e in world.envs}


def test_a_tmpfs_tmp_gives_every_child_a_disk_tmpdir(tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path, mounts=TMPFS_MOUNTS)
    rc, out, _ = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    dirs = _tmpdirs(world)
    assert len(dirs) == 1, dirs
    (chosen,) = dirs
    assert chosen
    cache = world.root / receipt_mod.CACHE_DIR
    assert pathlib.Path(chosen).parent == cache
    assert pathlib.Path(chosen).name.startswith("vm-check-tmp-")
    assert pathlib.Path(chosen).is_dir()


def test_the_disk_tmpdir_is_removed_at_exit_and_a_dead_one_is_swept(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    registered: list[tuple[Any, tuple[Any, ...], dict[str, Any]]] = []
    monkeypatch.setattr(
        "rediacc_ci.runtmp.atexit.register",
        lambda fn, *a, **kw: registered.append((fn, a, kw)),
    )
    world = make_world(tmp_path, mounts=TMPFS_MOUNTS)
    cache = world.root / receipt_mod.CACHE_DIR
    cache.mkdir(parents=True, exist_ok=True)
    dead = subprocess.Popen(["true"])
    dead.wait()
    stale = cache / runtmp.stamp("vm-check-tmp-", dead.pid)
    stale.mkdir()
    rc, out, _ = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    (chosen,) = _tmpdirs(world)
    assert chosen
    assert pathlib.Path(chosen).is_dir()
    assert not stale.exists(), "the next run sweeps a killed run's directory"
    assert [a[0] for _, a, _ in registered] == [chosen], registered
    for fn, a, kw in registered:
        fn(*a, **kw)
    assert not pathlib.Path(chosen).exists(), "the exit handler removes the run directory"


def test_a_disk_tmp_leaves_tmpdir_unset(tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path)
    rc, out, _ = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert _tmpdirs(world) == {None}


def test_an_exported_tmpdir_wins_over_the_tmpfs_rule(tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path, mounts=TMPFS_MOUNTS)
    rc, out, _ = run_check(tmp_path, world, env={"TMPDIR": "/var/tmp/mine"})
    assert rc == vm_check.EXIT_VERIFIED, out
    assert _tmpdirs(world) == {"/var/tmp/mine"}


def test_an_unreadable_proc_mounts_is_named_and_leaves_tmpdir_unset(
    tmp_path: pathlib.Path,
) -> None:
    world = make_world(tmp_path, mounts_error="Permission denied")
    rc, out, _ = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert "/proc/mounts is unreadable (Permission denied)" in out, out
    assert _tmpdirs(world) == {None}


def test_tmp_is_tmpfs_follows_the_longest_mount_point() -> None:
    assert vm_check.tmp_is_tmpfs(TMPFS_MOUNTS)
    assert not vm_check.tmp_is_tmpfs("/dev/sda1 / ext4 rw 0 0\n")
    assert not vm_check.tmp_is_tmpfs("tmpfs /run tmpfs rw 0 0\n/dev/sda1 / ext4 rw 0 0\n")
    assert not vm_check.tmp_is_tmpfs(TMPFS_MOUNTS + "/dev/sdb1 /tmp ext4 rw 0 0\n")
    assert not vm_check.tmp_is_tmpfs("tmpfs /tmpx tmpfs rw 0 0\n/dev/sda1 / ext4 rw 0 0\n")


def test_a_stored_dev_token_on_the_wrong_gateway_port_is_not_the_dev_gateway(
    tmp_path: pathlib.Path,
) -> None:
    """e8cecd5e.2: a loopback server on another port is no proof; P4 mints."""
    world = make_world(tmp_path, stored_ok=True, stored_server="http://localhost:1")
    account = FakeAccount()
    rc, out, _ = run_check(tmp_path, world, account=account)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert account.minted == 1


def test_a_stored_token_on_the_vm_network_address_is_the_dev_gateway(
    tmp_path: pathlib.Path,
) -> None:
    """e8cecd5e.2 control: the VM-network address on the gateway port keeps the stored token."""
    world = make_world(
        tmp_path, stored_ok=True, stored_server="http://%s:%s" % (HOST_ADDR, GATEWAY_PORT)
    )
    account = FakeAccount()
    rc, out, _ = run_check(tmp_path, world, account=account)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert account.minted == 0


class _GatewayNeverHealthyForP4(FakeAccount):
    """A0 sees a running gateway (`gateway_state`); P4's own health ask fails."""

    def gateway_healthy(self) -> bool:
        return False


def test_a_valid_token_on_a_foreign_server_with_no_gateway_does_not_call_the_token_refused(
    tmp_path: pathlib.Path,
) -> None:
    """e8cecd5e.1: the token was accepted; only its server is wrong."""
    world = make_world(tmp_path, stored_ok=True, stored_server=ACCOUNT_DEFAULT_ORIGIN)
    rc, out, receipt = run_check(tmp_path, world, account=_GatewayNeverHealthyForP4())
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    detail = json.dumps(receipt["reason"])
    assert "stored token is valid but its account server is not the dev gateway" in detail
    assert "is refused" not in detail


def test_a_refused_stored_token_with_no_gateway_still_says_refused(tmp_path: pathlib.Path) -> None:
    world = make_world(tmp_path, stored_ok=False)
    rc, out, receipt = run_check(tmp_path, world, account=_GatewayNeverHealthyForP4())
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert "the stored token is refused and no healthy dev gateway" in json.dumps(receipt["reason"])


# --------------------------------------------------------------------------- PT1: A1 as a ci:quick receipt leg (agent/plans/PLAN-proof-tree.md D1)

A1_GATES = {"A1.1": "check:ci-account-server", "A1.2": "check:ci-test-account-web"}
VITEST_SCRIPTS = ("check:ci-account-server", "check:ci-test-account-web")


def _ci_quick_receipt(
    root: pathlib.Path, head_tree: str, verdicts: dict[str, str] | None = None
) -> None:
    """A schema 2 ci:quick receipt archived under `head_tree`, with the A1 gates judged `verdicts` (default ok)."""
    verdicts = verdicts or dict.fromkeys(A1_GATES.values(), "ok")
    doc = {
        "schema": 2,
        "headTree": head_tree,
        "whole": True,
        "exitCode": 0,
        "gates": {
            gate: {
                "inputHash": "1" * 64,
                "defHash": "2" * 64,
                "filesHash": "3" * 64,
                "inputs": {"globs": ["private/account"], "files": [], "scripts": [gate]},
                "verdict": verdict,
            }
            for gate, verdict in verdicts.items()
        },
    }
    folder = root / receipt_mod.CI_QUICK_ARCHIVE
    folder.mkdir(parents=True, exist_ok=True)
    (folder / ("%s.json" % head_tree)).write_text(json.dumps(doc))


def _npm_scripts(world: World) -> list[str]:
    return [c[4] for c in world.calls if c[:1] == ["npm"]]


def test_the_a1_gate_map_names_the_two_vitest_gates() -> None:
    assert receipt_mod.a1_gates() == A1_GATES


def test_a_ci_quick_receipt_at_this_tree_proves_a1_and_starts_no_vitest(
    tmp_path: pathlib.Path,
) -> None:
    """PT1 case 1. Its control: with `a1_judge` back to running every suite (the A1 leg judged as before), A1.1 and A1.2 run and `legs` is absent, so this test fails."""
    world = make_world(tmp_path)
    _ci_quick_receipt(world.root, TREE)
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert receipt.get("legs", {}).get("A1") == {
        "source": "ci-quick",
        "receipt": {"A1.1": TREE, "A1.2": TREE},
    }, receipt.get("legs")
    ran = _npm_scripts(world)
    assert not set(VITEST_SCRIPTS) & set(ran), ran
    # The typechecks are in no ci:quick gate of the same scope, so they still run.
    assert ran == ["typecheck", "typecheck:web"], ran
    a1 = {r["id"]: r for r in receipt["steps"] if r["id"].startswith("A1")}
    assert list(a1) == ["A1.1", "A1.2", "A1.3", "A1.4"]
    assert all(r["verdict"] == "ok" for r in a1.values()), a1
    assert "ci:quick receipt %s, same tree" % TREE[:12] in a1["A1.1"]["desc"], a1["A1.1"]
    assert "ci-quick check:ci-account-server ok" in a1["A1.1"]["evidence"], a1["A1.1"]
    assert receipt["phases"]["account"]["ran"] is True
    assert "A1: carried from ci:quick: A1.1 (check:ci-account-server" in out, out


def test_without_a_ci_quick_receipt_the_suites_run_with_vitest_max_workers(
    tmp_path: pathlib.Path,
) -> None:
    """PT1 case 2: no receipt, so all four suites run, never bare: VITEST_MAX_WORKERS is the run's core grant."""
    world = make_world(tmp_path)
    rc, out, receipt = run_check(tmp_path, world, env={"CI_RUNNER_CORES": "4"})
    assert rc == vm_check.EXIT_VERIFIED, out
    assert receipt["legs"]["A1"] == {"source": "ran", "run": receipt["runId"]}
    assert _npm_scripts(world) == [s for _id, s, _p in vm_check.ACCOUNT_SUITES]
    suite_envs = [e for c, e in zip(world.calls, world.envs, strict=True) if c[:1] == ["npm"]]
    assert [e.get("VITEST_MAX_WORKERS") for e in suite_envs] == ["4"] * 4, suite_envs
    assert "A1: the suites run with VITEST_MAX_WORKERS=4" in out, out


def _bare_check(tmp_path: pathlib.Path, world: World, **over: Any) -> vm_check.VmCheck:
    environ = {"TMPDIR": str(tmp_path), **over.pop("environ", {})}
    return vm_check.VmCheck(
        root=world.root,
        opts=over.pop("opts", vm_check.Options()),
        host=world,
        account=FakeAccount(),
        work=tmp_path,
        lock=vm_check.Lock(tmp_path / "l"),
        out=io.StringIO(),
        environ=environ,
        **over,
    )


def test_suite_env_is_never_bare(tmp_path: pathlib.Path) -> None:
    """A caller's VITEST_MAX_WORKERS stays; else the core grant; else CORE_SLOTS. A zero or junk value is not a bound."""
    world = make_world(tmp_path)

    def env_of(environ: dict[str, str]) -> str:
        return _bare_check(tmp_path, world, environ=environ).suite_env()["VITEST_MAX_WORKERS"]

    assert env_of({"VITEST_MAX_WORKERS": "3", "CI_RUNNER_CORES": "8"}) == "3"
    assert env_of({"CI_RUNNER_CORES": "8"}) == "8"
    assert env_of({}) == str(vm_check.CORE_SLOTS)
    assert env_of({"VITEST_MAX_WORKERS": "0", "CI_RUNNER_CORES": "junk"}) == str(
        vm_check.CORE_SLOTS
    )


def test_a_mismatched_gate_input_hash_runs_the_suites(tmp_path: pathlib.Path) -> None:
    """PT1 case 3: a green receipt at ANOTHER tree whose recorded input hashes are not what this tree hashes to covers nothing, so the suites run."""
    world = make_world(tmp_path)
    _ci_quick_receipt(world.root, "9" * 40)
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert receipt["legs"]["A1"]["source"] == "ran"
    assert set(VITEST_SCRIPTS) <= set(_npm_scripts(world))
    assert "no ci:quick receipt covers A1.1 (receipt 999999999999:" in out, out


def test_a_green_gate_is_carried_and_only_the_red_one_runs(tmp_path: pathlib.Path) -> None:
    """Per-step carry: a ci:quick receipt at this tree judged A1.1's gate ok and A1.2's red, so A1.1 is carried from the receipt and only A1.2's suite (plus the two typechecks) runs; the red one is still run, never carried. CONTROL: with the leg judged whole again (one red gate runs both suites), check:ci-account-server is among the scripts run and `carried` is absent, so this test fails."""
    world = make_world(tmp_path)
    _ci_quick_receipt(
        world.root, TREE, {"check:ci-account-server": "ok", "check:ci-test-account-web": "fail"}
    )
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert receipt["legs"]["A1"] == {
        "source": "ran",
        "run": receipt["runId"],
        "carried": {"A1.1": TREE},
    }, receipt["legs"]
    assert _npm_scripts(world) == ["check:ci-test-account-web", "typecheck", "typecheck:web"]
    a1 = {r["id"]: r for r in receipt["steps"] if r["id"].startswith("A1")}
    assert list(a1) == ["A1.1", "A1.2", "A1.3", "A1.4"]
    assert "ci:quick receipt %s, same tree" % TREE[:12] in a1["A1.1"]["desc"], a1["A1.1"]
    assert "judged check:ci-test-account-web fail" in out, out
    assert "A1: carried from ci:quick: A1.1 (check:ci-account-server" in out, out


def test_a_red_carried_candidate_still_fails_the_run(tmp_path: pathlib.Path) -> None:
    """Nothing that should fail may pass: the suite a receipt does not carry runs, and its red row fails the run even though the other step was carried."""
    world = make_world(tmp_path, suites={"A1.2": (1, "FAIL web.test.ts\n1 failed\n")})
    _ci_quick_receipt(
        world.root, TREE, {"check:ci-account-server": "ok", "check:ci-test-account-web": "fail"}
    )
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_FAILED, out
    assert receipt["reason"]["detail"].startswith("A1.2: npm run check:ci-test-account-web"), out


def test_a_changed_input_of_one_gate_reruns_just_that_suite(tmp_path: pathlib.Path) -> None:
    """The silent control of the carry: A1.2's gate is ok at this tree, while A1.1's only ok verdict is at another tree whose recorded input hashes this tree does not reproduce (an input changed), so A1.1 runs and A1.2 is carried."""
    world = make_world(tmp_path)
    _ci_quick_receipt(world.root, "9" * 40, {"check:ci-account-server": "ok"})
    _ci_quick_receipt(world.root, TREE, {"check:ci-test-account-web": "ok"})
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert receipt["legs"]["A1"]["carried"] == {"A1.2": TREE}, receipt["legs"]
    assert "check:ci-account-server" in _npm_scripts(world)
    assert "check:ci-test-account-web" not in _npm_scripts(world)


def test_a_pinned_run_judges_a1_against_the_main_checkouts_receipts(
    tmp_path: pathlib.Path,
) -> None:
    """ci:quick files its receipts in the main checkout, so a pinned run (root = the kept clone) reads them there."""
    rc, out, world, _live, clone = _pinned_run(
        tmp_path, before=lambda live: _ci_quick_receipt(live, TREE)
    )
    assert rc == vm_check.EXIT_VERIFIED, out
    kept = json.loads((clone / receipt_mod.CACHE_DIR / receipt_mod.LATEST).read_text())
    assert kept["legs"]["A1"]["source"] == "ci-quick", kept.get("legs")
    assert not set(VITEST_SCRIPTS) & set(_npm_scripts(world))


def test_a_judge_that_cannot_read_runs_the_suites_and_says_why(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Running is never the unsafe direction: an unreadable map or receipt store runs the suites, loudly."""

    def broken() -> dict[str, str]:
        raise OSError("map unreadable")

    monkeypatch.setattr(receipt_mod, "a1_gates", broken)
    world = make_world(tmp_path)
    _ci_quick_receipt(world.root, TREE)
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert "the ci:quick receipt leg could not be judged (map unreadable)" in out, out
    assert receipt["legs"]["A1"]["source"] == "ran"
    assert set(VITEST_SCRIPTS) <= set(_npm_scripts(world))


def test_an_only_a1_run_records_a_covered_step_from_the_receipt(tmp_path: pathlib.Path) -> None:
    """`--only A1.1` (the serial `a1_suites` of the merge path) applies the same leg: a covered step is recorded from the receipt and its suite does not run."""
    world = make_world(tmp_path)
    check = _bare_check(tmp_path, world, opts=vm_check.Options(only=frozenset({"A1.1"})))
    check.tree = TREE
    check.run_id = "vmc-x"
    _ci_quick_receipt(world.root, TREE)
    assert check.a1_suites() is True
    assert _npm_scripts(world) == []
    assert [r["id"] for r in check.steps] == ["A1.1"]
    assert check.legs["A1"] == {"source": "ci-quick", "receipt": {"A1.1": TREE}}


# --------------------------------------------------------------------------- PT13: per-leg reuse (agent/plans/PLAN-proof-tree.md D8)

ACCOUNT_TREE = "7" * 40
OTHER_HASH = "6" * 64
CLI_DIGEST = "c1" * 32
# The whole-tier digest after an account-only commit: every account surface is in it, so it moves.
ACCOUNT_MOVED_DIGEST = "5" * 64
RENET_STEPS = vm_check.PHASE_STEPS[vm_check.SIDE_RENET]


class LegWorld(World):
    """A World whose tree and renet binary hash are set per run: `tree` is HEAD^{tree} and `renet_hash` is both the local binary's sha256 and the hash the worker reports, so V1.1's deploy check holds at either."""

    def __init__(self, root: pathlib.Path, tree: str = TREE, renet_hash: str = HASH) -> None:
        super().__init__(root)
        self.tree_id = tree
        self.renet_hash = renet_hash

    def sha256(self, path: pathlib.Path) -> str | None:
        return self.renet_hash if path.name == "renet" else None

    def run(self, argv, env=None, timeout=None) -> vm_check.Result:
        if argv[0] == "ssh" and argv[-1] == vm_check.PROBE_RENET_HASH:
            self.calls.append(list(argv))
            self.envs.append(dict(env or {}))
            return vm_check.Result(0, self.renet_hash + "\n")
        return super().run(argv, env, timeout)

    def _git(self, args: list[str]) -> vm_check.Result:
        if tuple(args) == ("rev-parse", "HEAD^{tree}"):
            return vm_check.Result(0, self.tree_id + "\n")
        return super()._git(args)


def leg_key(_root: pathlib.Path, sha: str) -> dict[str, str] | None:
    """The renet leg key of a fixture tree: the binary's sha256 and a cli-remote digest no account commit moves."""
    return {"renetSha256": sha, "cliRemote": CLI_DIGEST} if sha else None


def _forks(world: World) -> list[list[str]]:
    return [c for c in world.rdc_calls() if c[:2] == ["repo", "fork"]]


def _first_renet_run(tmp_path: pathlib.Path, key_fn: Any) -> dict[str, Any]:
    world = LegWorld(make_world(tmp_path).root)
    rc, out, receipt = run_check(tmp_path, world, renet_leg_key_fn=key_fn)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert len(_forks(world)) == 2, world.rdc_calls()
    return receipt


def keyed_on_leg_inputs(_inputs: str) -> Any:
    return leg_key


def keyed_on_whole_tier(inputs: str) -> Any:
    """The control's key: the binary's sha256 beside the whole-tier `inputs` digest of the run, which every account surface is in."""
    return lambda _root, sha: {"renetSha256": sha, "cliRemote": inputs} if sha else None


def scenario_account_only_commit_reuses_the_renet_legs(
    tmp_path: pathlib.Path, key_for: Any = keyed_on_leg_inputs
) -> None:
    """PT13 case 1: after a VERIFIED full run, an account-only commit moves the tree and the whole-tier digest but neither the renet binary nor the cli-remote digest, so every renet and client leg is reused from that receipt and only the account legs run. `key_for(inputs)` is the leg key function of a run whose whole-tier digest is `inputs`."""
    first = _first_renet_run(tmp_path, key_for(DIGEST))
    assert first["legs"]["renet"] == {
        "source": "ran",
        "run": first["runId"],
        "key": key_for(DIGEST)(tmp_path, HASH),
    }, first["legs"]
    world = LegWorld(make_world(tmp_path).root, tree=ACCOUNT_TREE)
    rc, out, receipt = run_check(
        tmp_path,
        world,
        inputs=ACCOUNT_MOVED_DIGEST,
        renet_leg_key_fn=key_for(ACCOUNT_MOVED_DIGEST),
    )
    assert rc == vm_check.EXIT_VERIFIED, out
    assert receipt["tree"] == ACCOUNT_TREE
    assert _forks(world) == [], "a reused renet phase forks nothing: %s" % world.rdc_calls()
    assert receipt["legs"]["renet"] == {
        "source": "reused",
        "receipt": {"runId": first["runId"], "tree": TREE},
        "key": {"renetSha256": HASH, "cliRemote": CLI_DIGEST},
    }, receipt["legs"]
    rows = {r["id"]: r for r in receipt["steps"]}
    for step in RENET_STEPS:
        assert rows[step]["verdict"] == "ok", rows.get(step)
        # A reused leg names its source receipt.
        assert first["runId"] in rows[step]["desc"], rows[step]
        assert TREE[:12] in rows[step]["evidence"], rows[step]
    assert [r["id"] for r in receipt["steps"] if r["id"] in RENET_STEPS] == list(RENET_STEPS)
    # Only the account legs ran: every account step has a row, and its suites and drills were called.
    assert set(A_STEPS) <= set(rows), sorted(rows)
    assert _npm_scripts(world) == [s for _id, s, _p in vm_check.ACCOUNT_SUITES]
    assert receipt["phases"]["renet"] == {"required": True, "ran": True}
    assert receipt["phases"]["account"] == {"required": True, "ran": True}
    assert "renet legs reused from VERIFIED receipt %s" % first["runId"] in out, out


def test_an_account_only_commit_reuses_every_renet_and_client_leg(tmp_path: pathlib.Path) -> None:
    scenario_account_only_commit_reuses_the_renet_legs(tmp_path)


def test_the_control_keyed_on_the_whole_tier_digest_runs_every_leg(
    tmp_path: pathlib.Path,
) -> None:
    """PT13's control: reuse keyed on the whole-tier `inputs` digest, which an account-only commit moves, runs every renet leg again, so case 1 fails under it."""
    with pytest.raises(AssertionError, match="a reused renet phase forks nothing"):
        scenario_account_only_commit_reuses_the_renet_legs(tmp_path, keyed_on_whole_tier)


def test_a_changed_renet_sha256_runs_the_renet_legs(tmp_path: pathlib.Path) -> None:
    """PT13 case 2: a rebuilt renet binary is a new key, so the renet legs run and the receipt records them as ran under the new key."""
    first = _first_renet_run(tmp_path, leg_key)
    world = LegWorld(make_world(tmp_path).root, tree=ACCOUNT_TREE, renet_hash=OTHER_HASH)
    rc, out, receipt = run_check(
        tmp_path, world, inputs=ACCOUNT_MOVED_DIGEST, renet_leg_key_fn=leg_key
    )
    assert rc == vm_check.EXIT_VERIFIED, out
    assert len(_forks(world)) == 2, world.rdc_calls()
    assert receipt["legs"]["renet"] == {
        "source": "ran",
        "run": receipt["runId"],
        "key": {"renetSha256": OTHER_HASH, "cliRemote": CLI_DIGEST},
    }
    assert not [r for r in receipt["steps"] if first["runId"] in r["desc"]]
    assert "renet legs run: " in out, out
    assert "another renet sha256" in out, out


def test_a_changed_cli_remote_digest_runs_the_renet_legs(tmp_path: pathlib.Path) -> None:
    _first_renet_run(tmp_path, leg_key)
    world = LegWorld(make_world(tmp_path).root, tree=ACCOUNT_TREE)
    rc, out, receipt = run_check(
        tmp_path,
        world,
        inputs=ACCOUNT_MOVED_DIGEST,
        renet_leg_key_fn=lambda _root, sha: {"renetSha256": sha, "cliRemote": "c2" * 32},
    )
    assert rc == vm_check.EXIT_VERIFIED, out
    assert len(_forks(world)) == 2
    assert receipt["legs"]["renet"]["source"] == "ran"
    assert "cli-remote digest" in out, out


def test_a_failed_run_is_never_a_source(tmp_path: pathlib.Path) -> None:
    """Only a VERIFIED receipt is a source: a run that ran the renet legs but FAILED an account suite leaves them to be run again."""
    world = LegWorld(make_world(tmp_path).root)
    world.suites["A1.3"] = (1, "error TS2304\n")
    rc, out, receipt = run_check(tmp_path, world, renet_leg_key_fn=leg_key)
    assert rc == vm_check.EXIT_FAILED, out
    world = LegWorld(make_world(tmp_path).root, tree=ACCOUNT_TREE)
    rc, out, receipt = run_check(
        tmp_path, world, inputs=ACCOUNT_MOVED_DIGEST, renet_leg_key_fn=leg_key
    )
    assert rc == vm_check.EXIT_VERIFIED, out
    assert len(_forks(world)) == 2
    assert receipt["legs"]["renet"]["source"] == "ran"


def test_an_unreadable_key_runs_the_renet_legs_and_records_no_key(tmp_path: pathlib.Path) -> None:
    """Running is never the unsafe direction: no key (no binary hash, an unreadable digest) runs the legs, and a receipt with no key can never be a source."""
    _first_renet_run(tmp_path, leg_key)
    world = LegWorld(make_world(tmp_path).root, tree=ACCOUNT_TREE)
    rc, out, receipt = run_check(
        tmp_path, world, inputs=ACCOUNT_MOVED_DIGEST, renet_leg_key_fn=lambda _r, _s: None
    )
    assert rc == vm_check.EXIT_VERIFIED, out
    assert len(_forks(world)) == 2
    assert receipt["legs"]["renet"] == {"source": "ran", "run": receipt["runId"]}
    assert "no renet leg key" in out, out


def test_a_pinned_run_reuses_the_renet_legs_from_the_main_checkouts_receipt(
    tmp_path: pathlib.Path,
) -> None:
    """The proof tree's pinned run files its receipts in the main checkout, so its source receipt is read there, never in the kept clone."""
    (tmp_path / "seed").mkdir()
    (tmp_path / "pin").mkdir()
    first = _first_renet_run(tmp_path / "seed", leg_key)
    rc, out, world, _live, clone = _pinned_run(
        tmp_path / "pin",
        before=lambda live: receipt_mod.write(live, first),
        renet_leg_key_fn=leg_key,
    )
    assert rc == vm_check.EXIT_VERIFIED, out
    assert _forks(world) == [], world.rdc_calls()
    kept = json.loads((clone / receipt_mod.CACHE_DIR / receipt_mod.LATEST).read_text())
    assert kept["legs"]["renet"]["source"] == "reused"
    assert kept["legs"]["renet"]["receipt"] == {"runId": first["runId"], "tree": TREE}


def test_v1_2_requires_b_mount_to_be_invisible_to_a() -> None:
    """V1.2 reads A's listing of B's mount: a refused, path-naming answer is the row's pass, a listing that succeeds is its failure."""
    b = "%s/guid-b" % vm_check.MOUNTS
    assert vm_check.shell_refused("ls: cannot access '%s': No such file or directory" % b, b)
    assert not vm_check.shell_refused("ls: cannot access '/other': No such file or directory", b)


def test_v1_2_listing_accepts_the_stub_directory_refusal_naming_b_mount() -> None:
    """The live refusal is `ls: cannot open directory '<mount>': Permission denied` inside a GENERAL_ERROR envelope; a listing that succeeds or a refusal naming another path stays a failure."""
    b = "%s/guid-b" % vm_check.MOUNTS
    env = '{ "message": "SSH exited with code 2: ls: cannot open directory \'%s\': Permission denied" }'
    assert vm_check.listing_refused(env % b, b)
    assert not vm_check.listing_refused(env % "/other", b)
    assert not vm_check.listing_refused("", b)
    assert not vm_check.shell_refused(env % b, b)


def test_v1_2_listing_permission_denied_counts_only_in_the_stub_shape() -> None:
    """Only `ls: cannot open directory '<B mount>': Permission denied`, the exact quoted path, is the stub refusal; a `Permission denied` on a path under B's mount, on a sibling mount whose name starts with B's, or in any other wording is not."""
    b = "%s/guid-b" % vm_check.MOUNTS
    env = '{ "message": "SSH exited with code 2: %s" }'
    stub = "ls: cannot open directory '%s': Permission denied" % b
    assert vm_check.listing_refused(env % stub, b)
    assert vm_check.listing_refused(stub + "\n", b)
    for other in (
        "ls: cannot open directory '%s/data': Permission denied" % b,
        "ls: cannot open directory '%s2': Permission denied" % b,
        "ls: cannot access '%s/.rediacc.json': Permission denied" % b,
        "sudo: unable to open %s: Permission denied" % b,
        "Permission denied (publickey). %s" % b,
    ):
        assert not vm_check.listing_refused(env % other, b), other


def test_v1_2_visibility_row_fails_when_a_can_list_b(tmp_path: pathlib.Path) -> None:
    rc, out = run_merge(tmp_path, make_world(tmp_path, ro_breach=True))
    assert rc != 0
    assert "cannot list B's mount" in out, out


# --------------------------------------------------------------------------- the proof tree as its own pinned clone (working-tree design section 6)


def _proof_git(cwd: pathlib.Path, *args: str) -> str:
    return subprocess.run(
        [
            "git",
            "-C",
            str(cwd),
            "-c",
            "user.email=t@t",
            "-c",
            "user.name=t",
            "-c",
            "protocol.file.allow=always",
            *args,
        ],
        check=True,
        capture_output=True,
        text=True,
    ).stdout.strip()


def _proof_world(
    tmp_path: pathlib.Path, reason: str = "proof"
) -> tuple[pathlib.Path, pathlib.Path, str]:
    """A main checkout with one submodule and two commits, and a linked tree locked with `reason` at the tip, its submodule initialised. Returns (main, tree, tip)."""
    sub = tmp_path / "sub"
    sub.mkdir()
    _proof_git(sub, "init", "-q")
    (sub / "s").write_text("s")
    _proof_git(sub, "add", "s")
    _proof_git(sub, "commit", "-q", "-m", "s")
    main = tmp_path / "main"
    main.mkdir()
    _proof_git(main, "init", "-q")
    (main / "a").write_text("a")
    _proof_git(main, "add", "a")
    _proof_git(main, "commit", "-q", "-m", "a")
    _proof_git(main, "submodule", "add", "-q", str(sub), "mod")
    _proof_git(main, "commit", "-q", "-m", "mod")
    tip = _proof_git(main, "rev-parse", "HEAD")
    tree = tmp_path / "main-proof"
    _proof_git(
        main, "worktree", "add", "-q", "--detach", "--lock", "--reason", reason, str(tree), tip
    )
    _proof_git(tree, "submodule", "update", "-q", "--init")
    return main, tree, tip


def _no_kept_clone(tmp_path: pathlib.Path) -> dict[str, str]:
    return {"XDG_CACHE_HOME": str(tmp_path / "cache"), "HOME": str(tmp_path / "home")}


def test_a_clean_proof_tree_at_the_pin_is_its_own_clone(tmp_path: pathlib.Path) -> None:
    _main, tree, tip = _proof_world(tmp_path)
    assert vm_check.resolve_pin(tree, tip, _no_kept_clone(tmp_path)) == (tree, tip)
    assert vm_check.resolve_pin(tree, tip[:10], _no_kept_clone(tmp_path)) == (tree, tip)


def test_a_dirty_proof_tree_is_refused_naming_the_path(tmp_path: pathlib.Path) -> None:
    _main, tree, tip = _proof_world(tmp_path)
    (tree / "a").write_text("changed")
    got = vm_check.resolve_pin(tree, tip, _no_kept_clone(tmp_path))
    assert isinstance(got, str), got
    assert "not clean" in got, got
    # The porcelain row itself: the bare " a" is also in the fixed text "; a pinned run proves".
    assert "( M a)" in got, got


def test_an_untracked_path_in_the_proof_tree_is_refused(tmp_path: pathlib.Path) -> None:
    _main, tree, tip = _proof_world(tmp_path)
    (tree / "stray").write_text("x")
    got = vm_check.resolve_pin(tree, tip, _no_kept_clone(tmp_path))
    assert isinstance(got, str), got
    assert "not clean" in got, got
    assert "stray" in got, got


def test_a_proof_submodule_off_its_gitlink_is_refused(tmp_path: pathlib.Path) -> None:
    _main, tree, tip = _proof_world(tmp_path)
    (tree / "mod" / "t").write_text("t")
    _proof_git(tree / "mod", "add", "t")
    _proof_git(tree / "mod", "commit", "-q", "-m", "t")
    got = vm_check.resolve_pin(tree, tip, _no_kept_clone(tmp_path))
    assert isinstance(got, str), got
    assert "not clean" in got, got
    assert " mod" in got, got


def test_a_submodule_row_off_its_gitlink_is_refused_past_a_clean_status(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # `git status --ignore-submodules=none` already shows a moved submodule, so the porcelain branch answers first in a real tree; a status that reads clean beside a `+` row pins the `submodule status` branch on its own.
    _main, tree, tip = _proof_world(tmp_path)
    real = vm_check.trigger.make_git

    def make_git(cwd: pathlib.Path) -> Callable[[list[str]], str | None]:
        inner = real(cwd)

        def git(args: list[str]) -> str | None:
            if args[:1] == ["status"]:
                return ""
            if args[:2] == ["submodule", "status"]:
                return "+%s mod (heads/main)" % ("1" * 40)
            return inner(args)

        return git

    monkeypatch.setattr(vm_check.trigger, "make_git", make_git)
    got = vm_check.resolve_pin(tree, tip, _no_kept_clone(tmp_path))
    assert isinstance(got, str), got
    assert "submodule off its gitlink (+%s mod" % ("1" * 40) in got, got


def test_a_proof_submodule_with_dirty_content_is_refused(tmp_path: pathlib.Path) -> None:
    _main, tree, tip = _proof_world(tmp_path)
    (tree / "mod" / "s").write_text("changed")
    got = vm_check.resolve_pin(tree, tip, _no_kept_clone(tmp_path))
    assert isinstance(got, str), got
    assert "not clean" in got, got
    assert " mod" in got, got


def test_a_submodule_ignore_setting_cannot_hide_a_dirty_submodule(tmp_path: pathlib.Path) -> None:
    _main, tree, tip = _proof_world(tmp_path)
    _proof_git(tree, "config", "submodule.mod.ignore", "all")
    (tree / "mod" / "s").write_text("changed")
    got = vm_check.resolve_pin(tree, tip, _no_kept_clone(tmp_path))
    assert isinstance(got, str), got
    assert "not clean" in got, got
    assert " mod" in got, got


def test_a_tree_locked_for_another_reason_still_needs_the_kept_clone(
    tmp_path: pathlib.Path,
) -> None:
    _main, tree, tip = _proof_world(tmp_path, reason="lease")
    got = vm_check.resolve_pin(tree, tip, _no_kept_clone(tmp_path))
    assert isinstance(got, str), got
    assert "kept clone" in got, got
    assert "sits at no commit" in got, got


def test_a_proof_tree_pinned_below_its_head_still_needs_the_kept_clone(
    tmp_path: pathlib.Path,
) -> None:
    _main, tree, _tip = _proof_world(tmp_path)
    first = _proof_git(tree, "rev-parse", "HEAD~1")
    got = vm_check.resolve_pin(tree, first, _no_kept_clone(tmp_path))
    assert isinstance(got, str), got
    assert "kept clone" in got, got


def test_an_explicit_clone_dir_wins_over_the_proof_tree(tmp_path: pathlib.Path) -> None:
    main, tree, tip = _proof_world(tmp_path)
    clone = tmp_path / "seated"
    subprocess.run(["git", "clone", "-q", str(main), str(clone)], check=True)
    _proof_git(clone, "checkout", "-q", "--detach", tip)
    env = {**_no_kept_clone(tmp_path), "CI_QUICK_CLONE_DIR": str(clone)}
    assert vm_check.resolve_pin(tree, tip, env) == (clone, tip)


# --------------------------------------------------------------------------- --failed: rerun just what the current receipt failed or skipped


@pytest.mark.parametrize(
    ("other", "message"),
    [
        (["--only", "V1.2"], "--failed reads its steps from the current receipt"),
        (["--dry-run"], "--failed reruns steps; --dry-run judges nothing"),
        (["--windows-client", "192.168.111.30"], "--windows-client does not combine with --failed"),
    ],
)
def test_failed_parses_and_refuses_what_it_cannot_combine_with(
    capsys: pytest.CaptureFixture[str], other: list[str], message: str
) -> None:
    """Each pairing is refused by its own --failed rule, read from the parser's message, so another parser error firing first does not pass the test (review c5a643f3.2)."""
    assert vm_check.parse_args(["--failed"], {}).failed is True
    assert vm_check.parse_args([], {}).failed is False
    with pytest.raises(SystemExit):
        vm_check.parse_args(["--failed", *other], {})
    err = capsys.readouterr().err
    assert message in err, err


def _receipt_with(rows: list[tuple[str, str]], **over: Any) -> dict[str, Any]:
    return {
        "status": receipt_mod.FAILED,
        "tree": TREE,
        "runId": "vmc-base",
        "reason": {"class": "step-failed", "detail": "x"},
        "teardown": {"ok": True, "leftovers": []},
        "steps": [{"id": sid, "verdict": verdict, "desc": sid} for sid, verdict in rows],
        **over,
    }


def test_failed_rerun_ids_maps_failed_and_skipped_rows_to_only_ids() -> None:
    """A FAIL or skip row of a nameable step is rerun by its id; a failed external leg row `X.<leg>` by its leg id; ok rows and the infra chain are not rerun."""
    receipt = _receipt_with(
        [
            ("P0", "ok"),
            ("A1.1", "FAIL"),
            ("V1.1", "FAIL"),
            ("V1.2", "skip"),
            ("U1", "ok"),
            ("X.multi-machine-11", "FAIL"),
            ("XR", "ok"),
            ("T", "ok"),
        ]
    )
    ids, why = vm_check.failed_rerun_ids(receipt, TREE)
    assert why == "", why
    assert ids == frozenset({"A1.1", "V1.1", "V1.2", "multi-machine-11"}), ids


@pytest.mark.parametrize(
    ("receipt", "want"),
    [
        (None, "no current vm:check receipt"),
        (
            _receipt_with([("V1.2", "FAIL")], tree="9" * 40),
            "is for tree 999999999999, not this tree",
        ),
        (_receipt_with([("V1.2", "ok")], status=receipt_mod.VERIFIED), "is VERIFIED"),
        (_receipt_with([("XR", "FAIL")]), "XR, which --only cannot rerun"),
        (_receipt_with([("V1.2", "FAIL"), ("--", "FAIL")]), "stopped part-way"),
    ],
)
def test_failed_rerun_ids_refuses_by_name(receipt: dict[str, Any] | None, want: str) -> None:
    ids, why = vm_check.failed_rerun_ids(receipt, TREE)
    assert ids == frozenset()
    assert want in why, why


def test_failed_reruns_only_the_red_suite_and_merges_to_verified(tmp_path: pathlib.Path) -> None:
    """End to end: a red A1.1 makes the receipt FAILED; `--failed` reruns A1.1 alone (no other suite, no fork) through `--only`, and the merge makes the receipt VERIFIED. CONTROL: a plain `--only` with no ids is refused, so the ids came from the receipt."""
    red = make_world(tmp_path, suites={"A1.1": (1, "FAIL x\n1 failed\n")})
    rc, out = run_merge(tmp_path, red)
    assert rc == vm_check.EXIT_FAILED, out
    world = make_world(tmp_path)
    rc, out = run_merge(tmp_path, world, "--failed")
    assert rc == vm_check.EXIT_VERIFIED, out
    assert "--failed reruns A1.1 from receipt" in out, out
    assert _npm_scripts(world) == ["check:ci-account-server"], _npm_scripts(world)
    assert not [c for c in world.rdc_calls() if c[:2] == ["repo", "fork"]]
    assert receipt_mod.admit(world.root, TREE, DIGEST, {"account"}).ok


def test_failed_reruns_a_failed_step_and_the_steps_it_skipped(tmp_path: pathlib.Path) -> None:
    """V1.1 failed, so V1.2-V1.7 and the extra drills that need its forks are skip rows; `--failed` reruns V1.1 and every skipped step, and the merge (which takes a skipped step as repairable) makes the receipt VERIFIED. CONTROL: `--only V1.1` alone stays NOT_VERIFIED (test_a_failure_that_stopped_the_battery_never_merges_to_verified)."""
    root = tmp_path / "repo"
    root.mkdir()
    rc, out = run_merge(tmp_path, _StaleRenetWorld(root))
    assert rc == vm_check.EXIT_FAILED, out
    base = archived(make_world(tmp_path))
    skipped = sorted(r["id"] for r in base["steps"] if r["verdict"] == "skip")
    needs_forks = sorted(
        s for s in V_STEPS if s not in ("P5", "V1.1") and "V1.1" in vm_check.VmCheck._ONLY_DEPS[s]
    )
    assert skipped == needs_forks, (skipped, needs_forks)
    assert {"V1.2", "V1.7"} <= set(skipped)
    world = make_world(tmp_path)
    rc, out = run_merge(tmp_path, world, "--failed")
    assert rc == vm_check.EXIT_VERIFIED, out
    # The rerun is exactly V1.1 and the steps it skipped, read from the run's own line and record (review c5a643f3.3).
    assert "--failed reruns %s from receipt" % ", ".join(sorted(["V1.1", *skipped])) in out, out
    merged = archived(world)["merged"][-1]
    assert merged["steps"] == sorted(["V1.1", *skipped]), merged
    assert receipt_mod.admit(world.root, TREE, DIGEST, {"renet"}).ok


def test_failed_on_a_verified_tree_is_refused_before_any_fleet_work(tmp_path: pathlib.Path) -> None:
    run_merge(tmp_path, make_world(tmp_path))
    world = make_world(tmp_path)
    rc, out = run_merge(tmp_path, world, "--failed")
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert "--failed refused before touching any fleet" in out, out
    assert "is VERIFIED" in out, out
    assert world.rdc_calls() == []


# --------------------------------------------------------------------------- review findings 882a9d3e and 656e5b07


def test_a_step_whose_prerequisite_was_skipped_is_skipped_too(tmp_path: pathlib.Path) -> None:
    """Review 882a9d3e.2: a two-level chain A <- B <- C, where C names only B. A failed, so B is skipped; C must be skipped as well (it needs B's inputs), naming B. CONTROL: D needs nothing and still runs."""
    check = _bare_check(tmp_path, make_world(tmp_path))
    cast("Any", check)._ONLY_DEPS = {"B": ("A",), "C": ("B",), "D": ()}
    check.broken["A"] = "failed"
    ran: list[str] = []

    def step(name: str) -> Any:
        def fn() -> bool:
            ran.append(name)
            return check.check(name, "ran %s" % name, True)

        return fn

    for name in ("B", "C", "D"):
        check._guarded(name, step(name))
    assert ran == ["D"], ran
    rows = {r["id"]: r for r in check.steps}
    assert rows["B"]["verdict"] == "skip"
    assert rows["C"]["verdict"] == "skip", rows["C"]
    assert "needs B, which was skipped" in rows["C"]["desc"], rows["C"]
    assert rows["D"]["verdict"] == "ok"


def test_the_keep_going_notice_on_an_account_only_run_names_no_renet_phase(
    tmp_path: pathlib.Path,
) -> None:
    """Review 882a9d3e.3: an account-only run with a red suite runs no renet phase and no external leg, so the notice says nothing else is planned. CONTROL: a both-sides run says the renet phase still runs (test_a_red_suite_fails_the_run_and_the_renet_phase_still_runs)."""
    world = account_only_world(tmp_path, suites={"A1.1": (1, "FAIL x\n1 failed\n")})
    rc, out, _receipt = run_check(tmp_path, world, "--changed")
    assert rc == vm_check.EXIT_FAILED, out
    assert "the account phase has a finding; nothing else is planned on this run" in out, out
    assert "the renet phase" not in out.split("account phase has a finding", 1)[1].splitlines()[0]


def test_a_recreate_that_leaves_the_fleet_running_is_measured_again(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Review 656e5b07.1: `ops down` exits 0 but the short VM keeps running, so `ops status` reads every ip running after the recreate; the disks are measured again and the still-short disk is refused, never reused. CONTROL: a running fleet whose disks meet VM_DSK is reused (test_a_running_fleet_whose_disks_meet_vm_dsk_is_reused)."""
    _sized_two_workers(monkeypatch, "VM_DSK=48 ./rdc.sh --config dev ops up")
    world = make_world(tmp_path, running=TWO_WORKERS, disks={WORKER: 18 * vm_check.GIB})
    real = world._rdc

    def sticky_down(args: list[str], env: dict[str, str]) -> vm_check.Result:
        if tuple(strip_config(args)[:2]) == ("ops", "down"):
            return vm_check.Result(0, "")
        return real(args, env)

    monkeypatch.setattr(world, "_rdc", sticky_down)
    rc, out, receipt = run_areas(tmp_path, monkeypatch, world, {"multi-vm"})
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    leg = _leg(receipt, "multi-vm", "multi-machine-11")
    assert "fleet-disk-too-small" in leg["detail"], leg
    assert "was recreated once" in leg["detail"], leg
    assert "reused" not in leg["detail"], leg
    assert world.bash_cmds == []
    assert _disk_probes(world).count(WORKER) == 2, _disk_probes(world)


def test_an_unparseable_disk_size_is_named_as_such(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Review 656e5b07.2: ssh exits 0 with text that is no size; the refusal says `unparseable size: <text>`, never `ssh rc=0`."""
    _sized_two_workers(monkeypatch, "VM_DSK=48 ./rdc.sh --config dev ops up")
    world = make_world(tmp_path, running=TWO_WORKERS, disks={WORKER: "lsblk: not found"})
    rc, out, receipt = run_areas(tmp_path, monkeypatch, world, {"multi-vm"})
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    leg = _leg(receipt, "multi-vm", "multi-machine-11")
    assert "%s unmeasured: unparseable size: lsblk: not found" % WORKER in leg["detail"], leg
    assert "ssh rc=0" not in leg["detail"], leg


# --------------------------------------------------------------------------- review 52177afc.1: V1.2 proves B's mount is not mounted in A's session


def _mount_rows(receipt: dict[str, Any]) -> list[dict[str, Any]]:
    return [r for r in _rows(receipt, "V1.2") if "mountpoint" in r["desc"]]


def test_a_real_b_mount_with_a_restrictive_mode_fails_v12(tmp_path: pathlib.Path) -> None:
    """Review 52177afc.1: B's real mount visible to A with a restrictive mode refuses `ls` with the stub's exact line, so the listing row alone passes; `mountpoint` from A's session says it IS a mountpoint, and V1.2 fails. CONTROL: test_the_detached_stub_passes_v12_through_mountpoint."""
    world = make_world(tmp_path, b_mount="restricted")
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_FAILED, out
    rows = _mount_rows(receipt)
    assert [r["verdict"] for r in rows] == ["FAIL"], rows
    assert "is a mountpoint" in rows[0]["evidence"], rows
    assert receipt["reason"]["detail"].startswith("V1.2"), receipt["reason"]


@pytest.mark.parametrize("b_mount", ["stub", "absent"])
def test_the_detached_stub_passes_v12_through_mountpoint(
    tmp_path: pathlib.Path, b_mount: str
) -> None:
    """The control: the detached stub (`is not a mountpoint`) and a path A cannot see at all (`No such file or directory`) both pass the mountpoint row, and the run is VERIFIED."""
    world = make_world(tmp_path, b_mount=b_mount)
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert [r["verdict"] for r in _mount_rows(receipt)] == ["ok"], _rows(receipt, "V1.2")


@pytest.mark.parametrize(
    ("text", "want"),
    [
        (f"{DATASTORE_PATH}/mounts/b is not a mountpoint\n", True),
        (f"mountpoint: {DATASTORE_PATH}/mounts/b: No such file or directory", True),
        (f"{DATASTORE_PATH}/mounts/b is a mountpoint\n", False),
        (f"{DATASTORE_PATH}/mounts/b2 is not a mountpoint\n", False),
        (f"{DATASTORE_PATH}/mounts/b/x is not a mountpoint\n", False),
        ("", False),
        ('{ "success": false, "command": "term connect" }', False),
    ],
)
def test_mount_absent_reads_only_a_positive_answer_for_the_exact_path(
    text: str, want: bool
) -> None:
    assert vm_check.mount_absent(text, f"{DATASTORE_PATH}/mounts/b") is want


def test_an_only_run_that_wants_no_vitest_suite_writes_no_a1_leg(tmp_path: pathlib.Path) -> None:
    """Review f8785b6f.1: `--only A1.3` wants no step the A1 gate map names, so no vitest suite is judged or run; the run records no `legs.A1` (a merge would otherwise replace the base receipt's real ci-quick record with a false `ran` one) and claims no receipt is missing. CONTROL: `--only A1.1` still records its leg (test_an_only_a1_run_records_a_covered_step_from_the_receipt)."""
    world = make_world(tmp_path)
    check = _bare_check(tmp_path, world, opts=vm_check.Options(only=frozenset({"A1.3"})))
    check.tree = TREE
    check.run_id = "vmc-x"
    assert check.a1_suites() is True
    assert _npm_scripts(world) == ["typecheck"], _npm_scripts(world)
    assert "A1" not in check.legs, check.legs
    assert "no ci:quick receipt covers" not in cast("Any", check.out).getvalue(), cast(
        "Any", check.out
    ).getvalue()


def test_an_only_renet_step_run_never_consults_renet_reuse(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Review a3c01f19.1: an `--only V1.2` run asks to run V1.2, so it must never take the renet rows from an earlier VERIFIED receipt. `renet_reuse` is planted to answer "reused" and record the call; the run never calls it and V1.2 forks and runs. CONTROL: a full run does consult it (the PT13 reuse tests)."""
    asked: list[str] = []

    real = vm_check.VmCheck.renet_reuse

    def planted(self: vm_check.VmCheck) -> bool:
        # The full run `_run_only` plants first is not the run under test: it reuses nothing.
        if not self.opts.only:
            return real(self)
        asked.append("renet_reuse")
        return True

    monkeypatch.setattr(vm_check.VmCheck, "renet_reuse", planted)
    world = make_world(tmp_path, stored_ok=True)
    _rc, text, _ = _run_only(tmp_path, world, "V1.2")
    assert asked == [], asked
    assert [c for c in world.rdc_calls() if c[:2] == ["repo", "fork"]]
    assert "reused from VERIFIED receipt" not in text


def _listing_row(receipt: dict[str, Any]) -> dict[str, Any]:
    rows = [r for r in _rows(receipt, "V1.2") if r["desc"].startswith("A cannot list B's mount")]
    assert len(rows) == 1, _rows(receipt, "V1.2")
    return rows[0]


def test_the_v12_listing_row_passes_on_the_stub_refusal_of_b_mount_itself(
    tmp_path: pathlib.Path,
) -> None:
    """Review 52177afc.2, the row itself rather than the helper: A's `ls` of B's mount exits non-zero with `Permission denied` on B's mount path (the detached stub), and the V1.2 listing row is ok and keeps that line as evidence."""
    world = make_world(tmp_path, b_mount="stub")
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    row = _listing_row(receipt)
    assert row["verdict"] == "ok", row
    assert "Permission denied" in row["evidence"], row


def test_the_v12_listing_row_fails_on_a_permission_denied_elsewhere(tmp_path: pathlib.Path) -> None:
    """The control: `Permission denied` on another path (not B's mount) is no refusal of B's mount, so the listing row FAILs and the run is FAILED on V1.2, although `ls` exited non-zero and `mountpoint` says nothing is mounted."""
    world = make_world(tmp_path, b_mount="denied-elsewhere")
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_FAILED, out
    assert _listing_row(receipt)["verdict"] == "FAIL", _listing_row(receipt)
    assert receipt["reason"]["detail"].startswith("V1.2: A cannot list B's mount"), receipt[
        "reason"
    ]


class SuiteWaitsForForksWorld(World):
    """A world whose A1.1 suite blocks until V1.1 has started (5 s at most) and records whether it saw it, so a battery that joins A1 before the renet phase leaves the suite waiting out its timeout."""

    def __init__(self, root: pathlib.Path, **over: Any) -> None:
        super().__init__(root, **over)
        self.v1_1_started = threading.Event()
        self.suite_saw_forks: list[bool] = []

    def run_suite(self, argv, env=None, timeout=None) -> vm_check.Result:
        if list(argv)[4:5] == ["check:ci-account-server"]:
            self.suite_saw_forks.append(self.v1_1_started.wait(5))
        return super().run_suite(argv, env, timeout)


def test_a1_joins_at_the_end_of_the_battery_so_the_suites_overlap_the_renet_phase(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Rank 3 of the 2026-12-08 proof-cycle consultation: `a1_join` ran before `renet_reuse` and `_renet_phase`, so the fleet idled while the sequential account suites finished (780-1,340 s per full run). The join now ends `_battery`, so A1.1 is still running when V1.1 starts. CONTROL: with the join before the renet phase, the suite waits out its 5 s and records False. The rows and the verdict are the same as before, only their order moves."""
    world = SuiteWaitsForForksWorld(tmp_path / "repo")
    (tmp_path / "repo").mkdir(exist_ok=True)
    real_v11 = vm_check.VmCheck.v1_1_forks
    events: list[str] = []

    def watched_v11(self: Any, *args: Any) -> Any:
        events.append("v1.1:thread_unjoined=%s" % (self.a1_thread is not None))
        world.v1_1_started.set()
        return real_v11(self, *args)

    monkeypatch.setattr(vm_check.VmCheck, "v1_1_forks", watched_v11)
    rc, out, receipt = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    assert world.suite_saw_forks == [True], world.suite_saw_forks
    assert events == ["v1.1:thread_unjoined=True"], events
    ids = _ids(receipt)
    assert {"A1.1", "A1.2", "A1.3", "A1.4", "A2.1", "P5", "V1.1", "U1"} <= set(ids), ids
    # The A1 rows now follow the renet phase's.
    assert max(i for i, s in enumerate(ids) if s == "U1") < min(
        i for i, s in enumerate(ids) if s.startswith("A1.")
    ), ids


# --------------------------------------------------------------------------- --sides: narrow the required phases


def test_sides_parses_and_refuses_what_it_cannot_narrow() -> None:
    assert vm_check.parse_args(["--sides", "account"], {}).sides == {"account"}
    assert vm_check.parse_args(["--sides", "renet, account"], {}).sides == {"account", "renet"}
    assert vm_check.parse_args([], {}).sides == frozenset()
    for argv in (
        ["--sides", "moon"],
        ["--sides", ","],
        ["--sides", "account", "--only", "V1.2"],
        ["--sides", "account", "--failed"],
        ["--sides", "account", "--dry-run"],
        ["--sides", "account", "--windows-client", "192.168.111.50"],
    ):
        with pytest.raises(SystemExit):
            vm_check.parse_args(argv, {})


def run_sides(
    tmp_path: pathlib.Path,
    monkeypatch: pytest.MonkeyPatch,
    world: World,
    areas: set[str],
    *argv: str,
) -> tuple[int, str, dict[str, Any]]:
    """A `--changed` run on `world` whose trigger is set by hand: both sides required and `areas` touched."""

    def trigger(self: vm_check.VmCheck) -> bool:
        self.areas = frozenset(areas)
        self.trigger_info = {
            "base": "origin/main",
            "via": "test",
            "hits": ["private/renet/x.go", "private/account/x.ts"],
            "sides": ["account", "renet"],
            "areas": [a for a in vm_check.trigger.AREAS if a in areas],
        }
        return True

    monkeypatch.setattr(vm_check.VmCheck, "_evaluate_trigger", trigger)
    return run_check(tmp_path, world, "--changed", *argv)


def test_sides_account_runs_no_renet_phase_no_area_leg_and_records_the_narrowing(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Rank 1 of the 2026-12-08 proof-cycle consultation, the vm:check half: `--sides account` on a change that touched both sides and the ceph and backup areas runs the account phase alone: no renet step, no external leg, no disk preflight, no backup receipt leg, and the receipt records what it dropped. The receipt admits an account push and is phase-missing for a renet one. CONTROL: the same run without `--sides` refuses the full disk before any phase."""
    gib = vm_check.GIB
    tight = (int(45.9 * gib), {1: int(24.4 * gib)})
    world = make_world(tmp_path, disk=tight)
    rc, out, receipt = run_sides(tmp_path, monkeypatch, world, {"ceph", "backup"})
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert "Refusing to start: VM disk directory" in out, out
    world = make_world(tmp_path, disk=tight)
    rc, out, receipt = run_sides(
        tmp_path, monkeypatch, world, {"ceph", "backup"}, "--sides", "account"
    )
    assert rc == vm_check.EXIT_VERIFIED, out
    assert "narrowed to account" in out, out
    ids = _ids(receipt)
    assert {"A1.1", "A1.4", "A2.1"} <= set(ids), ids
    assert not set(V_STEPS) & set(ids), ids
    assert not [s for s in ids if s.startswith("X.")], ids
    assert receipt["phases"] == {
        "account": {"required": True, "ran": True},
        "renet": {"required": False, "ran": False},
    }
    assert receipt["trigger"]["sides"] == ["account", "renet"]
    assert receipt["trigger"]["areas"] == []
    assert receipt["trigger"]["narrowed"] == {
        "sides": ["account"],
        "dropped": ["renet"],
        "areas": ["ceph", "backup"],
    }
    assert receipt.get("areas", {}) == {}
    assert receipt_mod.admit(world.root, TREE, DIGEST, {"account"}).ok
    assert receipt_mod.admit(world.root, TREE, DIGEST, {"renet"}).code == "phase-missing"


def test_sides_renet_keeps_the_areas_and_drops_the_account_phase(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    world = make_world(tmp_path)
    rc, out, receipt = run_sides(tmp_path, monkeypatch, world, set(), "--sides", "renet")
    assert rc == vm_check.EXIT_VERIFIED, out
    ids = _ids(receipt)
    assert "V1.1" in ids
    assert not [s for s in ids if s.startswith("A1.")], ids
    assert receipt["trigger"]["narrowed"] == {
        "sides": ["renet"],
        "dropped": ["account"],
        "areas": [],
    }
    assert receipt["phases"]["account"] == {"required": False, "ran": False}


def test_sides_naming_no_required_side_verifies_nothing_and_touches_no_fleet(
    tmp_path: pathlib.Path,
) -> None:
    world = account_only_world(tmp_path)
    rc, out, receipt = run_check(tmp_path, world, "--changed", "--sides", "renet")
    assert rc == vm_check.EXIT_VERIFIED, out
    assert "names no side this change requires" in out, out
    assert receipt == {}
    assert world.rdc_calls() == []


def test_a_sides_run_never_replaces_a_same_tree_verified_archive_that_ran_more_sides(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A full VERIFIED run archives TREE with both phases; a later `--sides account` run of the same tree keeps its record under runs/ and leaves receipt.json and the archive byte-identical. CONTROL: with no archive the narrowed run writes both (test_sides_account_runs_no_renet_phase_no_area_leg_and_records_the_narrowing)."""
    world = make_world(tmp_path)
    rc, out, full = run_check(tmp_path, world)
    assert rc == vm_check.EXIT_VERIFIED, out
    folder = world.root / receipt_mod.CACHE_DIR
    archive = folder / ("%s.json" % TREE)
    before = (archive.read_bytes(), (folder / receipt_mod.LATEST).read_bytes())
    world = make_world(tmp_path)
    rc, out, latest = run_sides(tmp_path, monkeypatch, world, set(), "--sides", "account")
    assert rc == vm_check.EXIT_VERIFIED, out
    assert "ran the renet phase this narrowed run did not, so it stays" in out, out
    assert (archive.read_bytes(), (folder / receipt_mod.LATEST).read_bytes()) == before
    assert latest["runId"] == full["runId"]
    records = list((folder / receipt_mod.RUNS_DIR).glob("*/receipt.json"))
    narrowed = [json.loads(p.read_text()) for p in records]
    assert [r["trigger"].get("narrowed", {}).get("sides") for r in narrowed] == [["account"]]


def test_an_account_run_then_a_renet_run_of_one_commit_pair_into_one_full_receipt(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Operator ruling ASKED:2026-12-09T08:20Z (worklist #a618a72d): `--sides account`, then `--sides renet` on the same commit, write one paired receipt that admits both sides, as a full run does. CONTROL: the account run alone is phase-missing for renet."""
    world = make_world(tmp_path)
    rc, out, first = run_sides(tmp_path, monkeypatch, world, set(), "--sides", "account")
    assert rc == vm_check.EXIT_VERIFIED, out
    assert receipt_mod.admit(world.root, TREE, DIGEST, {"renet"}).code == "phase-missing"
    world = make_world(tmp_path)
    rc, out, latest = run_sides(tmp_path, monkeypatch, world, set(), "--sides", "renet")
    assert rc == vm_check.EXIT_VERIFIED, out
    assert "are one full proof" in out, out
    assert [e["runId"] for e in latest["paired"]] == [first["runId"], latest["paired"][1]["runId"]]
    assert "narrowed" not in latest["trigger"]
    assert latest["phases"]["account"]["ran"]
    assert latest["phases"]["renet"]["ran"]
    archive = json.loads((world.root / receipt_mod.CACHE_DIR / ("%s.json" % TREE)).read_text())
    assert archive == latest
    assert receipt_mod.admit(world.root, TREE, DIGEST, {"account", "renet"}).ok
    assert receipt_mod.full_proof(latest, latest["head"])[0]


def test_a_renet_run_of_another_commit_does_not_pair_with_the_account_archive(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The archived account run proved another commit of the same tree: no pair, the renet record goes to runs/ only, and the archive stays."""
    world = make_world(tmp_path)
    rc, out, first = run_sides(tmp_path, monkeypatch, world, set(), "--sides", "account")
    assert rc == vm_check.EXIT_VERIFIED, out
    folder = world.root / receipt_mod.CACHE_DIR
    archive = folder / ("%s.json" % TREE)
    moved = {**first, "head": "7" * 40}
    archive.write_text(json.dumps(moved), encoding="utf-8")
    (folder / receipt_mod.LATEST).write_text(json.dumps(moved), encoding="utf-8")
    before = archive.read_bytes()
    world = make_world(tmp_path)
    rc, out, latest = run_sides(tmp_path, monkeypatch, world, set(), "--sides", "renet")
    assert rc == vm_check.EXIT_VERIFIED, out
    assert "different commits" in out, out
    assert "runs/ only" in out, out
    assert archive.read_bytes() == before
    assert "paired" not in latest
    assert receipt_mod.admit(world.root, TREE, DIGEST, {"renet"}).code == "phase-missing"


# ----------------------------------------------------------------------------- the account server an external leg leaves


def _plant_leg_server(
    tmp_path: pathlib.Path, world: World, pid: int, *, before: str = ""
) -> pathlib.Path:
    """The leg's e2e command writes the account-server pid file as `start_account` does (the server runs from private/account of this run's root); `before` is the file's text before the run."""
    # The name `rediacc_ci.testrun.start_account.run` writes, spelled out so the test does not lean on the module under test.
    pid_file = tmp_path / "runner-temp" / "account-for-e2e.pid"
    pid_file.parent.mkdir(parents=True, exist_ok=True)
    if before:
        pid_file.write_text(before + "\n")

    def write(command: str) -> None:
        if "rediacc_ci.testrun.e2e" in command:
            pid_file.write_text("%d\n" % pid)
            world.proc_cwds[pid] = str(world.root.resolve() / "private" / "account")

    world.on_bash = write
    return pid_file


def test_teardown_stops_the_account_server_an_external_leg_left_running(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """2026-12-10: leg backup-large-2g's `start_backup_plane` left `npm exec tsx src/entry/node.ts` (PORT=4900) running in its own session after the run ended, holding the proof tree, and the next proof cycle's freeze refused. T stops the process group of the pid the leg recorded."""
    world = make_world(tmp_path)
    _plant_leg_server(tmp_path, world, 4242)
    rc, out, receipt = run_areas(tmp_path, monkeypatch, world, {"multi-vm"})
    assert rc == vm_check.EXIT_VERIFIED, out
    assert world.stopped_groups == [4242], out
    assert "stopped the account server an external leg left running (pid 4242" in out, out
    assert receipt["teardown"] == {"ok": True, "leftovers": []}
    assert _rows(receipt, "T")[0]["desc"] == "teardown clean"


def test_teardown_stops_the_leg_server_after_an_interrupt_mid_leg(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """SIGINT or SIGTERM during the leg raises RunInterruptedError there; T still runs in `finally` and stops the server the leg already recorded."""
    world = make_world(tmp_path)
    pid_file = _plant_leg_server(tmp_path, world, 5151)
    planted = world.on_bash

    def interrupted(command: str) -> None:
        planted(command)
        if pid_file.is_file() and "rediacc_ci.testrun.e2e" in command:
            raise vm_check.RunInterruptedError("signal SIGTERM")

    world.on_bash = interrupted
    rc, out, receipt = run_areas(tmp_path, monkeypatch, world, {"multi-vm"})
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "interrupted", receipt["reason"]
    assert world.stopped_groups == [5151], out


def test_a_leg_server_that_will_not_stop_is_a_teardown_leftover(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    world = make_world(tmp_path, stop_refusal="process group 4242 of pid 4242 still runs")
    _plant_leg_server(tmp_path, world, 4242)
    rc, out, receipt = run_areas(tmp_path, monkeypatch, world, {"multi-vm"})
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "teardown-failed", receipt["reason"]
    assert any("account server pid 4242" in x for x in receipt["teardown"]["leftovers"]), receipt


def test_teardown_leaves_a_pid_file_this_run_did_not_write_and_a_server_outside_its_root(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """CONTROL: the pid the file named before the run is an earlier run's, and a pid running from another tree is not this run's; neither is signalled."""
    world = make_world(tmp_path)
    _plant_leg_server(tmp_path, world, 4242, before="4242")
    rc, out, _receipt = run_areas(tmp_path, monkeypatch, world, {"multi-vm"})
    assert rc == vm_check.EXIT_VERIFIED, out
    assert world.stopped_groups == [], out
    world = make_world(tmp_path)
    pid_file = _plant_leg_server(tmp_path, world, 6363)
    pid_file.unlink(missing_ok=True)

    def elsewhere(command: str) -> None:
        if "rediacc_ci.testrun.e2e" in command:
            pid_file.write_text("6363\n")
            world.proc_cwds[6363] = "/home/someone/other-tree/private/account"

    world.on_bash = elsewhere
    rc, out, _receipt = run_areas(tmp_path, monkeypatch, world, {"multi-vm"})
    assert rc == vm_check.EXIT_VERIFIED, out
    assert world.stopped_groups == [], out
    assert "outside" in out, out
    assert "left alone" in out, out


def _run_with_a_real_leg_server(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, *, kill: bool
) -> tuple[subprocess.Popen[bytes], str]:
    """A whole run whose external leg leaves a REAL process (a session leader, as `npx tsx` is) named in the account-server pid file. The world's teardown stop is the real `Host.stop_process_group` when `kill`, and a planted no-op when not. Returns the child and the run's output; the caller kills the child."""
    child = subprocess.Popen(["sleep", "300"], start_new_session=True)
    world = make_world(tmp_path)
    _plant_leg_server(tmp_path, world, child.pid)
    real = vm_check.Host()
    monkeypatch.setattr(
        world, "stop_process_group", lambda pid: real.stop_process_group(pid) if kill else ""
    )
    _rc, out, _receipt = run_areas(tmp_path, monkeypatch, world, {"multi-vm"})
    return child, out


def _gone(child: subprocess.Popen[bytes]) -> bool:
    try:
        child.wait(timeout=5)
    except subprocess.TimeoutExpired:
        return False
    return True


def test_the_account_server_an_external_leg_spawned_has_exited_when_the_drill_ends(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Regression gate (worklist #45f1e06a): the other teardown tests read the fake's `stopped_groups`. Here the leg's server is a real process and the assertion is that it has exited when the run returns. Red when the teardown stop is skipped (the planted-defect test below shows the child still running)."""
    child, out = _run_with_a_real_leg_server(tmp_path, monkeypatch, kill=True)
    try:
        assert _gone(child), "the leg's server outlived the drill: " + out
    finally:
        with contextlib.suppress(ProcessLookupError):
            os.killpg(child.pid, signal.SIGKILL)
        child.wait(timeout=10)


def test_a_teardown_that_skips_the_stop_leaves_the_leg_server_running_and_the_gate_sees_it(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Planted defect for the test above: with the teardown's stop skipped the real child is still running after the run, which is the state the gate asserts against."""
    child, _out = _run_with_a_real_leg_server(tmp_path, monkeypatch, kill=False)
    try:
        assert not _gone(child)
    finally:
        with contextlib.suppress(ProcessLookupError):
            os.killpg(child.pid, signal.SIGKILL)
        child.wait(timeout=10)


def test_host_stop_process_group_stops_a_real_session_and_its_grandchild(
    tmp_path: pathlib.Path,
) -> None:
    """The real `Host.stop_process_group` on a real process: a session leader (`npx`'s place) with a grandchild (the server's), recorded by the grandchild's pid as `start_account` records the listener. Both are gone after the stop."""
    marker = tmp_path / "grandchild.pid"
    leader = subprocess.Popen(
        ["bash", "-c", 'sleep 300 & echo $! > "$1"; wait', "bash", str(marker)],
        start_new_session=True,
    )
    try:
        for _ in range(100):
            if marker.is_file() and marker.read_text().strip():
                break
            time.sleep(0.05)
        grandchild = int(marker.read_text().strip())
        assert os.getpgid(grandchild) == leader.pid
        assert vm_check.Host().stop_process_group(grandchild) == ""
        leader.wait(timeout=10)
        with pytest.raises(ProcessLookupError):
            os.killpg(leader.pid, 0)
    finally:
        with contextlib.suppress(ProcessLookupError):
            os.killpg(leader.pid, signal.SIGKILL)
    assert vm_check.Host().stop_process_group(grandchild) == "", "a pid already gone is no leftover"


def test_a_gateway_teardown_revives_in_a_proof_tree_stops_with_the_run(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The revival honours `gateway_outlives_run` as A0's start does: in a proof tree outside the proof cycle it is left to the drill's teardown (`own`), never detached to hold the tree. CONTROL: under the proof cycle it is detached."""
    monkeypatch.setattr(vm_check, "is_proof_tree_at", lambda _root: True)
    account = _GatewayDiesBeforeTeardown()
    rc, out, _receipt = run_check(tmp_path, make_world(tmp_path), account=account)
    assert rc == vm_check.EXIT_VERIFIED, out
    # A0 started it (no record of a gateway this runner started) and teardown revived it: both are this run's.
    assert len(account.restarts) == 2, account.restarts
    assert "teardown: the dev gateway was gone" in out, out
    assert (account.detached, account.owned) == (0, 2)
    account = _GatewayDiesBeforeTeardown()
    rc, out, _receipt = run_check(
        tmp_path, make_world(tmp_path), account=account, env={vm_check.PROOF_CYCLE_ENV: "1"}
    )
    assert rc == vm_check.EXIT_VERIFIED, out
    assert len(account.restarts) == 2, account.restarts
    assert (account.detached, account.owned) == (2, 0)


# ----------------------------------------------------------------------------- a leg left unproven by infrastructure (PR-TASK a43284ad)


def _not_verified_receipt(rows: list[dict[str, Any]], **over: Any) -> dict[str, Any]:
    """A NOT_VERIFIED receipt as a full run leaves it when every leg but one external leg was proven: `area-not-verified`, a clean teardown, the renet phase run."""
    return {
        "status": receipt_mod.NOT_VERIFIED,
        "tree": TREE,
        "runId": "vmc-base",
        "reason": {"class": "area-not-verified", "detail": "1 area leg(s) not proven"},
        "teardown": {"ok": True, "leftovers": []},
        "phases": {
            "renet": {"required": True, "ran": True},
            "account": {"required": False, "ran": False},
        },
        "steps": rows,
        "areas": {
            "multi-vm": {
                "legs": [
                    {
                        "id": "multi-machine-11",
                        "kind": "external",
                        "status": "not-verified",
                        "detail": "x",
                    }
                ]
            }
        },
        **over,
    }


_NV_LEG = {
    "id": "X.multi-machine-11",
    "verdict": "FAIL",
    "outcome": "not-verified",
    "desc": "multi-vm/multi-machine-11 on fleet two-workers: the fleet could not be brought up",
}
_OK_ROWS = [{"id": s, "verdict": "ok", "desc": s} for s in ("P0", "P1", "V1.1", "U1")]


def test_a_not_verified_receipt_whose_only_shortfall_is_an_infra_leg_is_rerun_and_merges_to_verified(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """vm:check vmc-12100154-955c6c: every leg proven but one, whose two-workers fleet refused to start ("Refusing to start VMs: the 21504 MB they need ..."), so the receipt is NOT_VERIFIED `area-not-verified`. `--failed` reruns exactly that leg (no battery step, no fork) and the merge makes the receipt VERIFIED, one the push guard admits."""
    rc, out, receipt = run_areas(
        tmp_path, monkeypatch, make_world(tmp_path, ops_up_rc=1), {"multi-vm"}
    )
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert receipt["reason"]["class"] == "area-not-verified", receipt["reason"]
    assert _rows(receipt, "X.multi-machine-11")[0]["outcome"] == "not-verified"
    # The guard reads it as no admission, so the push stays blocked.
    assert not receipt_mod.admit(tmp_path / "repo", TREE, DIGEST, {"renet"}).ok
    world = make_world(tmp_path, running=TWO_WORKERS)
    rc, out, _record = run_check(tmp_path, world, "--failed")
    assert rc == vm_check.EXIT_VERIFIED, out
    assert "--failed reruns multi-machine-11 from receipt %s" % receipt["runId"] in out, out
    assert "merged into the NOT_VERIFIED receipt of tree" in out, out
    assert not [c for c in world.rdc_calls() if c[:2] == ["repo", "fork"]], "no battery step reran"
    assert len(world.bash_cmds) == 2, world.bash_cmds
    merged = archived(world)
    assert merged["status"] == receipt_mod.VERIFIED, merged["reason"]
    assert merged["reason"] is None
    assert merged["merged"][-1]["steps"] == ["X.multi-machine-11"], merged["merged"]
    assert _leg(merged, "multi-vm", "multi-machine-11")["status"] == "ok"
    # The merged receipt is one the push guard reads with no new field: it validates and admits.
    assert receipt_mod.validate(merged) == [], receipt_mod.validate(merged)
    assert set(merged) - set(receipt) == {"merged"}, set(merged) - set(receipt)
    assert receipt_mod.admit(world.root, TREE, DIGEST, {"renet"}).ok


def test_only_names_just_the_legs_a_not_verified_receipt_left_unproven(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """`--only` on that NOT_VERIFIED receipt takes the unproven leg and nothing else: a battery step is refused before any fleet work. CONTROL: the leg itself starts."""
    run_areas(tmp_path, monkeypatch, make_world(tmp_path, ops_up_rc=1), {"multi-vm"})
    world = make_world(tmp_path, running=TWO_WORKERS)
    rc, out = run_merge(tmp_path, world, "--only", "V1.2")
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert "--only refused before touching any fleet" in out, out
    assert (
        "takes only a rerun of the external legs it left not-verified (multi-machine-11), not V1.2"
        in out
    ), out
    assert world.rdc_calls() == []
    world = make_world(tmp_path, running=TWO_WORKERS)
    rc, out = run_merge(tmp_path, world, "--only", "multi-machine-11")
    assert "refused before touching any fleet" not in out, out
    assert rc == vm_check.EXIT_VERIFIED, out


def test_a_not_verified_receipt_for_a_non_leg_reason_stays_refused_before_any_fleet_work(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The same receipt with another NOT_VERIFIED class (an agent-guard refusal) is not a leg shortfall: `--failed` and `--only` refuse it by name and touch nothing."""
    _rc, _out, receipt = run_areas(
        tmp_path, monkeypatch, make_world(tmp_path, ops_up_rc=1), {"multi-vm"}
    )
    receipt["reason"] = {"class": "agent-policy-refused", "detail": "refused: grand repo"}
    receipt_mod.write(tmp_path / "repo", receipt)
    for argv in (("--failed",), ("--only", "multi-machine-11")):
        world = make_world(tmp_path, running=TWO_WORKERS)
        rc, out = run_merge(tmp_path, world, *argv)
        assert rc == vm_check.EXIT_NOT_VERIFIED, out
        assert "refused before touching any fleet" in out, out
        assert "NOT_VERIFIED agent-policy-refused" in out, out
        assert world.rdc_calls() == [], world.rdc_calls()


@pytest.mark.parametrize(
    ("receipt", "want"),
    [
        (
            _not_verified_receipt([*_OK_ROWS, _NV_LEG], reason={"class": "teardown-failed"}),
            "NOT_VERIFIED teardown-failed",
        ),
        (
            _not_verified_receipt([*_OK_ROWS, _NV_LEG], reason={"class": "phase-not-run"}),
            "NOT_VERIFIED phase-not-run",
        ),
        (
            _not_verified_receipt(
                [*_OK_ROWS, _NV_LEG], teardown={"ok": False, "leftovers": ["fork x"]}
            ),
            "left resources behind",
        ),
        (
            _not_verified_receipt(
                [*_OK_ROWS, _NV_LEG, {"id": "--", "verdict": "FAIL", "desc": "stopped"}]
            ),
            "stopped part-way",
        ),
        (
            _not_verified_receipt(
                [*_OK_ROWS, _NV_LEG],
                phases={"renet": {"required": True, "ran": False}, "account": {}},
            ),
            "did not run the required renet phase",
        ),
        (
            _not_verified_receipt(
                [*_OK_ROWS, {"id": "V1.2", "verdict": "skip", "desc": "skipped"}, _NV_LEG]
            ),
            "has V1.2, which is not an external leg left not-verified",
        ),
        (
            _not_verified_receipt([*_OK_ROWS, {**_NV_LEG, "outcome": None}]),
            "has X.multi-machine-11, which is not an external leg left not-verified",
        ),
        (_not_verified_receipt(list(_OK_ROWS)), "names no external leg left not-verified"),
        (
            _not_verified_receipt(
                [*_OK_ROWS, _NV_LEG],
                areas={
                    "backup": {
                        "legs": [
                            {
                                "id": "backup-drills",
                                "kind": "receipt",
                                "status": "not-verified",
                                "detail": "x",
                            }
                        ]
                    }
                },
            ),
            "backup/backup-drills (receipt not-verified)",
        ),
    ],
)
def test_leg_rerun_refusal_keeps_every_refusal_that_guards_correctness(
    receipt: dict[str, Any], want: str
) -> None:
    why = vm_check.leg_rerun_refusal(receipt)
    assert why is not None, receipt
    assert want in why, why
    ids, said = vm_check.failed_rerun_ids(receipt, TREE)
    assert ids == frozenset()
    assert want in said, said


def test_leg_rerun_refusal_admits_one_infra_leg_and_failed_rerun_ids_names_it() -> None:
    """CONTROL of the refusals above: the same receipt with nothing but the not-verified leg is admitted, and `--failed` names that leg alone."""
    receipt = _not_verified_receipt([*_OK_ROWS, _NV_LEG, {"id": "T", "verdict": "ok"}])
    assert vm_check.leg_rerun_refusal(receipt) is None
    assert vm_check.failed_rerun_ids(receipt, TREE) == (frozenset({"multi-machine-11"}), "")


def test_a_failed_receipt_with_a_not_verified_leg_keeps_the_failed_rules() -> None:
    """A real failed assertion mixed with a leg left not-verified makes the receipt FAILED: `--failed` takes it under the FAILED rules (every FAIL and skip row, the leg included), never the leg-only path, and the merge is `vm_tier.merge_refusal`'s."""
    receipt = _receipt_with(
        [("P0", "ok"), ("V1.2", "FAIL"), ("X.multi-machine-11", "FAIL"), ("T", "ok")]
    )
    receipt["steps"][2]["outcome"] = "not-verified"
    assert vm_check.failed_rerun_ids(receipt, TREE) == (
        frozenset({"V1.2", "multi-machine-11"}),
        "",
    )
    assert "is FAILED, not NOT_VERIFIED" in (vm_check.leg_rerun_refusal(receipt) or "")
    assert "is FAILED, not NOT_VERIFIED" in (vm_check.leg_merge_refusal(receipt, {}) or "")


def test_leg_merge_refusal_holds_the_run_and_identity_rules() -> None:
    """The run side of a leg merge: a named row the base did not leave not-verified, a run whose leg row is not ok, and a run on another renet build are each refused by name."""
    base = _not_verified_receipt([*_OK_ROWS, _NV_LEG], inputs=DIGEST, dirty=False, submodules={})
    run = {
        "runId": "vmc-run",
        "tree": TREE,
        "inputs": DIGEST,
        "dirty": False,
        "submodules": {},
        "status": receipt_mod.NOT_VERIFIED,
        "reason": {"class": "only-partial"},
        "teardown": {"ok": True, "leftovers": []},
        "only": ["X.multi-machine-11"],
        "steps": [{"id": "X.multi-machine-11", "verdict": "ok"}],
    }
    extra = vm_check.leg_merge_refusal(base, {**run, "only": ["V1.2"]})
    assert "names V1.2, which the NOT_VERIFIED receipt did not leave not-verified" in (extra or "")
    red = vm_check.leg_merge_refusal(
        base, {**run, "steps": [{"id": "X.multi-machine-11", "verdict": "skip"}]}
    )
    assert "rows are not all ok" in (red or ""), red
    again = vm_check.leg_merge_refusal(base, {**run, "runId": "vmc-base"})
    assert "already part of this receipt" in (again or ""), again


# ----------------------------------------------------------------------------- vm_legs (agent/plans/PLAN-local-load-github-feed.md R3, box LG5)

GITHUB_CMD = "npm run vm:check -- --commit %s --only multi-machine-11"


def _mode(monkeypatch: pytest.MonkeyPatch, mode: str) -> None:
    monkeypatch.setattr(vm_check, "vm_legs_mode", lambda _root: (mode, []))


def test_vm_legs_mode_reads_the_queue_settings(tmp_path: pathlib.Path) -> None:
    """The real reader: no QUEUE.md is the default `github`; a fence line is read; a bad value is `github` and a problem."""
    assert REAL_VM_LEGS_MODE(tmp_path) == (receipt_mod.VM_LEGS_GITHUB, [])
    queue = tmp_path / "agent" / "plans" / "QUEUE.md"
    queue.parent.mkdir(parents=True)
    queue.write_text(
        "# Plan queue\n\n## Settings\n\n```stop-hook\neffort: on\nvm_legs: local\n```\n\n## Promoted\n",
        encoding="utf-8",
    )
    assert REAL_VM_LEGS_MODE(tmp_path) == (receipt_mod.VM_LEGS_LOCAL, [])
    queue.write_text(queue.read_text(encoding="utf-8").replace("local", "remote"), encoding="utf-8")
    mode, problems = REAL_VM_LEGS_MODE(tmp_path)
    assert mode == receipt_mod.VM_LEGS_GITHUB
    assert any("expected local|compare|github" in p for p in problems), problems


def test_vm_legs_mode_fails_closed_to_local_when_the_reader_will_not_import(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Review 355cb905.2: a settings reader that cannot load answers no setting, so every external leg runs here (`local`), never the permissive `github`, and the failure is named. CONTROL: the same root with the reader importable answers the default `github`."""
    assert REAL_VM_LEGS_MODE(tmp_path) == (receipt_mod.VM_LEGS_GITHUB, [])
    real = vm_check.importlib.import_module

    def broken(name: str, *args: Any, **kw: Any) -> Any:
        if name == "wl_planqueue":
            raise ImportError("planted: no module named wl_planqueue")
        return real(name, *args, **kw)

    monkeypatch.setattr(vm_check.importlib, "import_module", broken)
    mode, problems = REAL_VM_LEGS_MODE(tmp_path)
    assert mode == receipt_mod.VM_LEGS_LOCAL
    assert len(problems) == 1, problems
    assert "planted: no module named wl_planqueue" in problems[0]
    assert "every external leg runs here" in problems[0]


def test_vm_legs_local_skips_no_external_leg(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """`local` keeps every external leg of the touched areas: each runs here and records its `X.<leg>` row, and nothing is deferred."""
    _mode(monkeypatch, receipt_mod.VM_LEGS_LOCAL)
    world = make_world(tmp_path)
    rc, out, receipt = run_areas(tmp_path, monkeypatch, world, {"multi-vm"})
    assert rc == vm_check.EXIT_VERIFIED, out
    legs = vm_check.external_legs({"multi-vm"})
    assert legs
    for _area, leg in legs:
        assert _rows(receipt, vm_check.external_row(leg)), leg.id
    assert receipt["vmLegs"] == {"mode": "local", "deferred": [], "compared": []}
    assert "left to GitHub" not in out
    assert world.bash_cmds, "no leg command ran"


def test_vm_legs_github_defers_the_external_leg_and_prints_its_command(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """`github` runs no external leg: the run is VERIFIED on its battery, the leg is recorded as deferred with its area's GitHub jobs and the local command, and the command is printed. CONTROL: the same world under `local` ran the leg (the case above)."""
    _mode(monkeypatch, receipt_mod.VM_LEGS_GITHUB)
    world = make_world(tmp_path)
    rc, out, receipt = run_areas(tmp_path, monkeypatch, world, {"multi-vm"})
    assert rc == vm_check.EXIT_VERIFIED, out
    assert world.bash_cmds == []
    assert not _rows(receipt, "X.multi-machine-11")
    command = GITHUB_CMD % receipt["head"]
    assert receipt["vmLegs"] == {
        "mode": "github",
        "deferred": [
            {
                "area": "multi-vm",
                "leg": "multi-machine-11",
                "ciJobs": list(vm_check.trigger.MAP.areas["multi-vm"].ci_jobs),
                "command": command,
            }
        ],
        "compared": [],
    }
    leg = _leg(receipt, "multi-vm", "multi-machine-11")
    assert leg["status"] == vm_check.LEG_DEFERRED, leg
    assert command in leg["detail"]
    assert "run it here with: %s" % command in out, out
    # The push guard's reader admits it; the ready flip's stand-in judges the deferred leg.
    assert receipt_mod.admit(world.root, TREE, DIGEST, {"renet"}).ok
    refused = receipt_mod.admit(
        world.root,
        TREE,
        DIGEST,
        {"renet"},
        stand_in=lambda r: receipt_mod.stand_in_refusal(r, {}),
    )
    assert refused.code == "legs-deferred", refused
    assert command in refused.message, refused


def test_the_printed_only_command_runs_cold_and_ends_the_deferral(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The `--only <leg>` a `github` run printed is admitted with no FAILED receipt (`_only_refusal`), runs the leg, and merges into the VERIFIED receipt, which then defers nothing. CONTROL: `--only` of a step the receipt did not defer is still refused."""
    _mode(monkeypatch, receipt_mod.VM_LEGS_GITHUB)
    world = make_world(tmp_path)
    rc, out, _receipt = run_areas(tmp_path, monkeypatch, world, {"multi-vm"})
    assert rc == vm_check.EXIT_VERIFIED, out
    before = archived(world)
    assert receipt_mod.deferred_leg_ids(before) == {"multi-machine-11"}
    refused_rc, refused = run_merge(tmp_path, world, "--only", "V1.2")
    assert refused_rc == vm_check.EXIT_NOT_VERIFIED, refused
    assert "or a VERIFIED one for the legs it deferred under vm_legs (multi-machine-11)" in refused
    assert archived(world) == before
    rc, out = run_merge(tmp_path, world, "--only", "multi-machine-11")
    assert rc == vm_check.EXIT_VERIFIED, out
    assert "--only refused" not in out, out
    assert "merged into the VERIFIED receipt" in out, out
    after = archived(world)
    assert after["status"] == receipt_mod.VERIFIED
    assert receipt_mod.deferred_legs(after) == []
    assert [r["verdict"] for r in _rows(after, "X.multi-machine-11")] == ["ok"]
    assert _leg(after, "multi-vm", "multi-machine-11")["status"] == "ok"
    assert receipt_mod.validate(after) == []
    assert receipt_mod.admit(
        world.root, TREE, DIGEST, {"renet"}, stand_in=lambda _r: "never asked"
    ).ok


def test_an_only_run_of_a_deferred_leg_is_refused_before_the_fleet_when_teardown_left_resources(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Review 355cb905.1: a VERIFIED receipt whose teardown left resources takes no `--only` merge, so the `--only <leg>` run is refused before any fleet work (`_only_refusal` asks `vm_tier.only_base_refusal`), not after an `ops up --force`. CONTROL: the same receipt with a clean teardown starts the leg (the case above)."""
    _mode(monkeypatch, receipt_mod.VM_LEGS_GITHUB)
    world = make_world(tmp_path)
    rc, out, _receipt = run_areas(tmp_path, monkeypatch, world, {"multi-vm"})
    assert rc == vm_check.EXIT_VERIFIED, out
    dirty = {**archived(world), "teardown": {"ok": False, "leftovers": ["fork x"]}}
    receipt_mod.write(world.root, dirty)
    calls = len(world.calls)
    rc, out = run_merge(tmp_path, world, "--only", "multi-machine-11")
    assert rc == vm_check.EXIT_NOT_VERIFIED, out
    assert "--only refused before touching any fleet" in out, out
    assert "teardown left resources behind" in out, out
    assert not [c for c in world.calls[calls:] if c[:2] == ["bash", "-c"]], "no leg ran"
    assert archived(world) == dirty


def test_vm_legs_compare_runs_the_leg_and_lists_it_for_the_ready_flip(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _mode(monkeypatch, receipt_mod.VM_LEGS_COMPARE)
    world = make_world(tmp_path)
    rc, out, receipt = run_areas(tmp_path, monkeypatch, world, {"multi-vm"})
    assert rc == vm_check.EXIT_VERIFIED, out
    assert _rows(receipt, "X.multi-machine-11")[0]["verdict"] == "ok"
    assert receipt["vmLegs"]["mode"] == "compare"
    assert receipt["vmLegs"]["deferred"] == []
    assert [e["leg"] for e in receipt["vmLegs"]["compared"]] == ["multi-machine-11"]
    said = receipt_mod.compare_disagreements(receipt, {"e2e_workers": receipt_mod.JOB_RED})
    assert said, said
    assert "passed on the local VMs" in said[0]


def test_the_purge_takes_ssh_on_an_ops_vm_and_the_guarded_cli_anywhere_else() -> None:
    """The verdict must not depend on who started the session, and only the test network leaves the CLI's guard (review 39050f18)."""
    guid = "bc5c037b-3737-4c76-a17e-a71d2a0fe420"

    def purge(ip: str) -> tuple[list[list[str]], list[tuple]]:
        ssh_calls: list[list[str]] = []
        rdc_calls: list[tuple] = []

        def ssh(argv: list[str], **_kw: Any) -> vm_check.Result:
            ssh_calls.append(list(argv))
            return vm_check.Result(0, "PURGED\n")

        def rdc(*args: str, **kw: Any) -> vm_check.Result:
            rdc_calls.append((args, kw))
            return vm_check.Result(0, "PURGED\n")

        ctx: Any = types.SimpleNamespace(
            machine="worker", ssh_user="u", ssh_key="k", environ={}, rdc=rdc
        )
        ctx.host = types.SimpleNamespace(run=ssh)
        ctx._machine_ip = lambda: ip
        res = vm_check.VmCheck.purge_on_worker(ctx, [guid], extra_env={"REDIACC_CONFIG": "u2"})
        assert res.rc == 0
        return ssh_calls, rdc_calls

    ssh_calls, rdc_calls = purge("192.168.111.11")
    assert [c[0] for c in ssh_calls] == ["ssh"]
    assert guid in ssh_calls[0][-1]
    assert rdc_calls == []
    for other in ("203.0.113.7", "192.168.111.11.example.com", ""):
        ssh_calls, rdc_calls = purge(other)
        assert ssh_calls == [], other
        [(args, kw)] = rdc_calls
        assert args[:4] == ("term", "connect", "worker", "-c")
        assert guid in args[4]
        assert kw == {"refuse": False, "extra_env": {"REDIACC_CONFIG": "u2"}}

"""Legs g, h and i of the license drill: what must never stop, shown on real machines (PLAN-license-machines.md LM12).

    ./run.sh drill license --seed-repo --legs g,h,i

  g  A MACHINE IS SWITCHED OFF HARD AND ITS APP IS BACK ELSEWHERE AT ONCE. The app is backed up, its machine loses power, and the backup is restored to a second machine although no new machine fits the plan. New work there stays refused, so it is the restore that passes and not the limit that is open.
  h  THE RELEASED VERSION 4.0.1 AGAINST THIS SERVER. The published `rdc` 4.0.1 sets the machine up with the renet inside it, as a customer has it who never updated. On an extra machine, past day 30, its licenses renew and its app restarts; new work is refused with the server's own words.
  i  EVERY APP RESTARTS PAST DAY 30 WITH NO SERVER TO ASK. New work waits on all machines, the account server is stopped, the machine's clock stands 45 days ahead, and the license of the copy has ended. The apps are stopped and started, and then the machine is reset like after a power cut.

The three are not in the default set: they cut the power of a machine, install an older renet and move a clock. They run only on the ops VMs. The dates of the account are moved in the database of this run's own server (`ops.machine_dates`), and the notices are written there as sent, because no drill waits an hour for the server's pass.

WHAT IS PUT BACK, whatever happens (`restore`): the machine runs again; its clock is right and synchronized; `chain-state.json` is the one from before, since renet refuses a clock that went back behind the latest time it has seen; the current renet is installed. An app a leg made and did not get to delete is deleted at the end of the run (`clear`), whichever leg ended early. A machine that cannot be put right ends the run before that, and each app still on it is named.

WHICH RENET WAS PROVED. The run names the sha256 of the renet on the machine before the first leg, and at the end every machine it used must run that very file: a build in between would otherwise prove a binary the run never named.
"""

from __future__ import annotations

import contextlib
import hashlib
import os
import platform
import secrets
import shlex
import sqlite3
import subprocess
import time
from typing import TYPE_CHECKING, Any, NoReturn

from rediacc_ci import log
from rediacc_ci.core import https
from rediacc_ci.core.ops_fleet import rdc_ops
from rediacc_ci.drills import lib, released_4_0_1, vm_check, wire
from rediacc_ci.drills.down_before_kill import mount_path
from rediacc_ci.ops import machine_dates
from rediacc_ci.ops.free_to_registered import q, sql_literal
from rediacc_ci.well_known import RELEASES_ORIGIN

if TYPE_CHECKING:
    import pathlib
    from collections.abc import Callable

    from rediacc_ci.drills.license import License

LEGS = ("g", "h", "i")
APP, COPY, COPY_TAG = "drill-repo", "drill-repo:drill-copy", "drill-copy"
RESTORED, REFUSED, OLD_APP = "drill-restored", "drill-refused", "drill-old-app"
MACHINE, MACHINE2 = "drill-lic-1", "drill-lic-2"
LOG_FILE, NOTE_FILE = "drill-up.log", "drill-note.txt"

OLD_VERSION = "4.0.1"
OLD_CONFIG = "drill-old"
# The published file, by the checksum its release manifest named on 2026-12-23.
OLD_SHA256 = "5d142e9eb1327ec22416d4e48334c49d54c2bd79cfab77f35b9f546820b6bd47"

STORE_PORT, STORE_KEY = "9100", "configadmin"
STORE_BUCKET, STORE_REGION = "rediacc-backups-drill-probe", "us-east-1"

NO_ANSWER = "no answer"

CLOCK_DAYS = 45
DAY_S = 86400
CHAIN_STATE = lib.LICENSE_ROOT + "/chain-state.json"
CLOCK_KEEP = "/var/lib/rediacc/drill-clock"
BOOT_WAIT_S, APP_WAIT_S, POLL_S = 300, 420, 5
# The refusal once all machines wait. rdc drops its code, and the old version prints the server's own sentence,
# so this is the part that both wordings have.
NEW_WORK_WAITS = "on all machines since"


class LegError(RuntimeError):
    """The leg cannot go on; the message is its failed assertion."""


def rediaccfile() -> str:
    """An app without an image to pull: each start adds one line, so a start is something that can be counted."""
    return (
        "#!/bin/bash\n"
        "up() {\n"
        '  echo "up $(date +%%s)" >> "$REDIACC_WORKING_DIR/%s"\n'
        "}\n"
        "down() { :; }\n" % LOG_FILE
    )


def starts_script(guid: str) -> str:
    """Prints how often the app has started; 0 while it is not mounted."""
    path = shlex.quote("%s/%s" % (mount_path(guid), LOG_FILE))
    return "sudo grep -c '^up ' %s 2>/dev/null || true" % path


def clock_ahead_script(days: int) -> str:
    """Keep the license chain's state, then set the clock `days` ahead. `timedatectl set-time` sets the hardware clock too, so the time holds over a reset. A copy an interrupted run left is the older, right one and is never overwritten."""
    return (
        "set -eu\n"
        "sudo mkdir -p %(keep)s\n"
        "if [ ! -e %(keep)s/kept ]; then\n"
        "  if sudo test -e %(state)s; then sudo cp -p %(state)s %(keep)s/chain-state.json; fi\n"
        "  sudo touch %(keep)s/kept\n"
        "fi\n"
        "sudo timedatectl set-ntp false\n"
        "sudo timedatectl set-time \"$(date -d '+%(days)d days' '+%%F %%T')\"\n"
        "date +%%s\n" % {"keep": CLOCK_KEEP, "state": CHAIN_STATE, "days": days}
    )


def clock_back_script(epoch: int) -> str:
    """Set the clock to `epoch` and synchronize it, then put the chain's state back. That order: a check in between then fails instead of raising the mark again. Does nothing on a machine whose clock no leg moved."""
    return (
        "set -eu\n"
        "sudo test -e %(keep)s/kept || { echo UNTOUCHED; exit 0; }\n"
        "sudo timedatectl set-ntp false\n"
        "sudo timedatectl set-time \"$(date -d @%(epoch)d '+%%F %%T')\"\n"
        "sudo timedatectl set-ntp true\n"
        "if sudo test -e %(keep)s/chain-state.json; then sudo cp -p %(keep)s/chain-state.json %(state)s; "
        "else sudo rm -f %(state)s; fi\n"
        "sudo rm -rf %(keep)s\n"
        "echo RESTORED\n" % {"keep": CLOCK_KEEP, "state": CHAIN_STATE, "epoch": epoch}
    )


def domain_of(ip: str) -> str:
    """The libvirt name `renet ops` gives the VM at `ip`."""
    return "rediacc" + ip.rsplit(".", 1)[-1]


def snapshot_ids(value: object) -> list[str]:
    """Every `snapshotId` in a parsed answer, in its order."""
    if isinstance(value, dict):
        own = [value["snapshotId"]] if isinstance(value.get("snapshotId"), str) else []
        return own + [found for child in value.values() for found in snapshot_ids(child)]
    if isinstance(value, list):
        return [found for child in value for found in snapshot_ids(child)]
    return []


def fetch_old_cli(
    target: pathlib.Path,
    sha256: str = OLD_SHA256,
    open_url: Callable[..., Any] = https.urlopen,
) -> pathlib.Path:
    """The published `rdc` 4.0.1, downloaded once. A file with another checksum is deleted and never run."""
    url = "%s/cli/v%s/rdc-linux-x64" % (RELEASES_ORIGIN, OLD_VERSION)
    if not target.is_file():
        target.parent.mkdir(parents=True, exist_ok=True)
        partial = target.with_suffix(".partial")
        with contextlib.closing(open_url(url, timeout=600)) as answer, partial.open("wb") as out:
            while block := answer.read(1 << 20):
                out.write(block)
        partial.rename(target)
    with target.open("rb") as handle:
        found = hashlib.file_digest(handle, "sha256").hexdigest()
    if found != sha256:
        target.unlink()
        raise LegError("%s has sha256 %s, not the released %s" % (url, found, sha256))
    target.chmod(0o755)
    return target


# What ends a leg, and never the run.
STOPS = (LegError, machine_dates.RefusalError, sqlite3.Error)


class MachineLegs:
    def __init__(self, lic: License) -> None:
        self.lic, self.d, self.o = lic, lic.d, lic.o
        self.copy_guid = self.restored_guid = self.old_guid = ""
        self.old_cli: pathlib.Path | None = None
        self.old_renet = self.powered_off = self.clock_moved = self.server_stopped = False
        self.over = False
        # guid -> (its machine, the command that deletes it, that command's environment), for every app a leg made.
        self.made: dict[str, tuple[str, list[str], dict[str, str]]] = {}
        self.renet_named = ""
        self.used: list[str] = [self.o.vm_ip]

    def wanted(self) -> bool:
        return any(self.o.enabled(leg) for leg in LEGS)

    # ------------------------------------------------------------------ setup

    @property
    def database(self) -> str:
        return str(self.lic.work / "drill-account.db")

    def preflight(self) -> None:
        """Refuse before anything starts. The legs power off, downgrade and re-date machines, so only an ops VM will do."""
        if not self.wanted():
            return
        self.d.step("Preflight: legs g, h and i")
        self.d.note(
            "they cut power, install the released renet and move a clock, and put it all back"
        )
        hosts = [self.o.vm_ip, *([self.o.vm2_ip] if self.o.enabled("g") else [])]
        for host in hosts:
            if not vm_check.is_ops_vm_ip(host):
                self.refuse("%s is not an ops VM, and these legs cut power and move clocks" % host)
        if not self.o.restart_gateway:
            self.refuse("--no-restart: these legs need a server of their own, with its own data")
        if self.o.enabled("h") and platform.machine() not in ("x86_64", "AMD64"):
            self.refuse("leg h runs the published linux-x64 file, and this host is another kind")
        for host in hosts:
            if self.virsh("domstate", domain_of(host)) != "running":
                self.refuse("%s (%s) does not run; %s" % (domain_of(host), host, rdc_ops("up")))
            uuid = self.virsh("domuuid", domain_of(host))
            _, seen = self.lic.ssh_out(host, "sudo cat /sys/class/dmi/id/product_uuid")
            if not uuid or uuid.lower() != seen.strip().lower():
                self.refuse(
                    "%s is not the machine %s of libvirt here (%s, %s)"
                    % (host, domain_of(host), uuid or "no id", seen.strip() or "no answer")
                )
        self.d.note("machines: " + ", ".join("%s = %s" % (domain_of(h), h) for h in hosts))

    def refuse(self, why: str) -> NoReturn:
        log.error("Legs g, h and i: %s." % why)
        raise SystemExit(1)

    def gateway_extra(self) -> dict[str, str]:
        """What this run's account server gets beside its usual environment: a database of its own, whose dates may be moved, and a backup store the machines reach."""
        if not self.wanted():
            return {}
        return {
            "DATABASE_PATH": self.database,
            "BACKUP_MAINTENANCE_INTERVAL_MS": "0",
            "ACCOUNT_BACKUP_S3_ENDPOINT": self.store_url(),
            "ACCOUNT_BACKUP_S3_BUCKET": STORE_BUCKET,
            "ACCOUNT_BACKUP_S3_ACCESS_KEY_ID": self.store_keys()[0],
            "ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY": self.store_keys()[1],
        }

    def store_url(self) -> str:
        return "http://%s:%s" % (self.d.host, os.environ.get("RUSTFS_PORT") or STORE_PORT)

    @staticmethod
    def store_keys() -> tuple[str, str]:
        return (
            os.environ.get("CONFIG_R2_ACCESS_KEY_ID") or STORE_KEY,
            os.environ.get("CONFIG_R2_SECRET_ACCESS_KEY") or STORE_KEY,
        )

    def setup_store(self) -> None:
        url = "%s/%s" % (self.store_url(), STORE_BUCKET)
        key, secret = self.store_keys()
        headers = wire.sigv4_headers("PUT", url, b"", STORE_REGION, key, secret)
        code, _ = wire.http_call("PUT", url, b"", headers, json_body=False)
        self.must(code in (200, 409), "the backup store has its bucket (HTTP %d)" % code)

    def prepare(self) -> None:
        """This run's app starts and leaves a line; for leg i it also starts by itself, and has a copy."""
        self.d.step("Setup for legs g, h and i: an app whose starts can be counted")
        self.deploy([self.lic.rdc], self.d.cli_env(), APP)
        self.must(self.starts(self.lic.repo_guid) >= 1, "the app runs, and its start is counted")
        if not self.o.enabled("i"):
            return
        self.ok("repo", "admin", "autostart", "enable", APP)
        self.copy_guid = self.added(
            self.o.vm_ip,
            lambda: self.ok("repo", "fork", APP, "--tag", COPY_TAG, "--up"),
            "the copy",
        )
        self.made[self.copy_guid] = (
            self.o.vm_ip,
            [self.lic.rdc, "repo", "delete", COPY, "-y"],
            self.d.cli_env(),
        )

    # ------------------------------------------------------------------ plumbing

    def must(self, held: bool, what: str) -> None:
        """An assertion the rest of the leg stands on."""
        self.d.assert_equal("True", str(held), what)
        if not held:
            raise LegError(what)

    def ok(self, *args: str) -> None:
        self.run_ok([self.lic.rdc, *args], self.d.cli_env())

    def run_ok(self, argv: list[str], env: dict[str, str], stdin: str | None = None) -> None:
        code, out = self.call(argv, env, stdin)
        name = " ".join(argv[1:4])
        self.lic.capture(name, out)
        self.must(code == 0, "`%s` succeeds (exit %d)" % (name, code))

    def call(
        self, argv: list[str], env: dict[str, str], stdin: str | None = None
    ) -> tuple[int, str]:
        """(exit code, both streams) of a command that never waits for an answer."""
        done = self.process(argv, env, stdin)
        return done.returncode, done.stdout + done.stderr

    def answer(self, argv: list[str], env: dict[str, str]) -> object:
        """The parsed JSON of a command, `wire.MISSING` when it failed. Only stdout is the answer: the CLI writes its progress to stderr, and the two together are not JSON."""
        done = self.process(argv, env)
        if done.returncode != 0:
            self.lic.capture(" ".join(argv[1:4]), done.stdout + done.stderr)
            return wire.MISSING
        return wire.parse(done.stdout)

    def process(
        self, argv: list[str], env: dict[str, str], stdin: str | None = None
    ) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            argv,
            input=stdin or "",
            capture_output=True,
            text=True,
            env=env,
            check=False,
            cwd=self.d.root,
        )

    def refused(self, argv: list[str], env: dict[str, str], says: str, what: str) -> None:
        host = self.o.vm2_ip if MACHINE2 in argv else self.o.vm_ip
        before = self.lic.status_guids(host)
        code, out = self.call(argv, env)
        if code == 0:
            # It was not refused, so there is an app now, and it goes like the others.
            for guid in self.lic.status_guids(host) - before:
                self.made[guid] = (host, [argv[0], "repo", "delete", REFUSED, "-y"], env)
        self.lic.capture(what, out)
        text = " ".join(out.split())
        self.must(code != 0 and says in text, "%s is refused: %s" % (what, says))

    def virsh(self, *args: str) -> str:
        """The answer of libvirt on this host; empty when it refuses."""
        done = subprocess.run(
            ["virsh", "-q", "-c", "qemu:///system", *args],
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            check=False,
        )
        return done.stdout.strip() if done.returncode == 0 else ""

    def wait(self, held: Callable[[], bool], seconds: int) -> bool:
        end = time.monotonic() + seconds
        while not held():
            if time.monotonic() >= end:
                return False
            time.sleep(POLL_S)
        return True

    def answers(self, host: str) -> bool:
        return self.lic.ssh_out(host, "true")[0] == 0

    def starts(self, guid: str, host: str = "") -> int:
        _, out = self.lic.ssh_out(host or self.o.vm_ip, starts_script(guid))
        return int(out.strip()) if out.strip().isdigit() else 0

    def added(self, host: str, act: Callable[[], None], what: str) -> str:
        """The guid of the one repository `act` adds to `host`."""
        before = self.lic.status_guids(host)
        act()
        new = sorted(self.lic.status_guids(host) - before)
        self.must(len(new) == 1, "%s is one new repository on %s" % (what, host))
        return new[0]

    def deploy(self, cli: list[str], env: dict[str, str], app: str) -> None:
        files = self.lic.work / ("files-" + app)
        files.mkdir(exist_ok=True)
        (files / "Rediaccfile").write_text(rediaccfile(), encoding="utf-8")
        (files / NOTE_FILE).write_text(secrets.token_hex(16) + "\n", encoding="utf-8")
        self.run_ok([*cli, "repo", "sync", "upload", app, "--local", str(files) + "/"], env)
        self.run_ok([*cli, "repo", "up", app], env)

    def rows(self, sql: str) -> list[dict]:
        return machine_dates.sqlite_rows(self.database)(sql)

    def view(self) -> dict:
        found = wire.lookup(wire.parse(self.lic.license_status()), "machines")
        if not isinstance(found, dict):
            raise LegError("the server names no machines")
        return found

    def machine_id(self, host: str) -> str:
        return self.lic.ssh_out(host, "sudo %s machine-id" % self.o.vm_renet)[1].strip()

    def over_the_plan(self) -> None:
        """Bring the account past day 30 with the machine under test as an extra one, once per run."""
        if self.over:
            return
        sub = sql_literal(self.lic.subscription_id)
        self.lic.activate_repo_for(secrets.token_hex(32))
        self.lic.patch_subscription({"orderMachines": 1})
        machine_dates.age(self.rows, self.lic.subscription_id, 8)
        self.rows(
            q(
                "UPDATE subscription_activations SET chosen_extra = 1 WHERE subscription_id = $s AND machine_id = $m",
                s=sub,
                m=sql_literal(self.machine_id(self.o.vm_ip)),
            )
        )
        self.must(int(self.view().get("extra") or 0) >= 1, "the account is over its plan")
        self.rows(
            q(
                "UPDATE subscriptions SET over_notices = 3, over_notified_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = $s",
                s=sub,
            )
        )
        machine_dates.age(self.rows, self.lic.subscription_id, 31)
        view = self.view()
        mine = self.machine_id(self.o.vm_ip)
        states = {m.get("machineId"): m.get("state") for m in view.get("machines", [])}
        self.must(view.get("allWait") is True, "it is past day 30: new work waits on all machines")
        self.must(states.get(mine) == "extra", "the machine under test is an extra one")
        self.over = True

    # ------------------------------------------------------------------ leg g

    def leg_g_power_cut_and_restore(self) -> None:
        d, o, lic = self.d, self.o, self.lic
        d.step("Leg g: a machine loses power, and its app is back on another one at once")
        self.used.append(o.vm2_ip)
        lic.cli("machine", "setup", MACHINE2, "--yes")
        self.setup_store()
        self.ok("backup", "snapshot", APP)
        found = snapshot_ids(
            self.answer([lic.rdc, "backup", "manifests", APP, "-o", "json"], d.cli_env())
        )
        self.must(bool(found), "the backup is in the store")
        _, note = lic.ssh_out(o.vm_ip, "sudo cat %s/%s" % (mount_path(lic.repo_guid), NOTE_FILE))
        self.must(len(note.strip()) == 32, "the app's own data can be read before")
        started = self.starts(lic.repo_guid)

        lic.patch_subscription({"orderNewMachines": max(1, lic.new_machines())})
        self.refused(
            [lic.rdc, "repo", "create", REFUSED, "-m", MACHINE2, "--size", "1G"],
            d.cli_env(),
            "Restoring your own data works here all the same",
            "a new app on the second machine",
        )

        self.powered_off = True
        self.virsh("destroy", domain_of(o.vm_ip))
        self.must(
            self.virsh("domstate", domain_of(o.vm_ip)) == "shut off" and not self.answers(o.vm_ip),
            "the first machine is off",
        )
        begun = time.monotonic()
        self.restored_guid = self.added(
            o.vm2_ip,
            lambda: self.ok(
                # A backup is named with the machine it was made on: <app>@<machine>.
                *("backup", "restore", "%s@%s" % (APP, MACHINE)),
                *("--at", found[0], "--as", RESTORED),
                *("-m", MACHINE2, "--up", "-y"),
            ),
            "the restored app",
        )
        self.made[self.restored_guid] = (
            o.vm2_ip,
            [lic.rdc, "repo", "delete", RESTORED, "--now", "-y"],
            d.cli_env(),
        )
        d.note("restored in %d s with its machine off" % (time.monotonic() - begun))
        _, back = lic.ssh_out(
            o.vm2_ip, "sudo cat %s/%s" % (mount_path(self.restored_guid), NOTE_FILE)
        )
        self.must(back == note, "it holds the same data")
        self.must(self.starts(self.restored_guid, o.vm2_ip) > started, "and it runs")

        lic.patch_subscription({"orderNewMachines": None})
        self.power_on()
        self.must(self.answers(o.vm_ip), "the first machine is back")
        self.remove(self.restored_guid)

    def power_on(self) -> None:
        if self.virsh("domstate", domain_of(self.o.vm_ip)) == "shut off":
            self.virsh("start", domain_of(self.o.vm_ip))
        self.powered_off = not self.wait(lambda: self.answers(self.o.vm_ip), BOOT_WAIT_S)

    def remove(self, guid: str) -> None:
        """Delete an app a leg made, with its license state. The released version puts its own renet on the machine whenever it runs there, so the current one follows it, and only that one answers the purge."""
        host, argv, env = self.made[guid]
        if argv[0] != self.lic.rdc:
            self.old_renet = True
        self.run_ok(argv, env)
        if self.old_renet:
            self.current_renet()
        self.purge(host, guid)
        del self.made[guid]

    def clear(self) -> None:
        """Delete what legs that ended early left. A copy left behind also blocks the removal of the seeded app, whose name then fits two."""
        for guid in list(self.made):
            try:
                self.remove(guid)
            except STOPS as exc:
                left = "app %s on %s (%s)" % (guid, self.made[guid][0], exc)
                log.error("LEFT BEHIND: %s" % left)
                self.d.assert_equal("", left, "every app a leg made is gone")

    def purge(self, host: str, guid: str) -> None:
        code, out = self.lic.ssh_out(
            host, "bash -s", stdin=lib.purge_license_state_script([guid], self.o.vm_renet)
        )
        self.lic.capture("purge the license state of %s on %s" % (guid, host), out)
        self.d.code = code
        self.d.assert_exit(0, "its license state is gone from %s" % host)

    # ------------------------------------------------------------------ leg h

    def old_env(self) -> dict[str, str]:
        """The old version has its own settings. It may replace the development renet of this machine, which it refuses anywhere else."""
        home = self.lic.work / "old-xdg"
        home.mkdir(exist_ok=True)
        env = {**self.d.cli_env(), "XDG_CONFIG_HOME": str(home), "REDIACC_ALLOW_DOWNGRADE": "1"}
        env.pop("REDIACC_CONFIG", None)
        return env

    def leg_h_old_version(self) -> None:
        d, o, lic = self.d, self.o, self.lic
        d.step("Leg h: the released version %s against this server" % OLD_VERSION)
        self.old_cli = fetch_old_cli(
            d.root / ".ci" / "cache" / "drills" / ("rdc-" + OLD_VERSION), OLD_SHA256
        )
        old, env = [str(self.old_cli)], self.old_env()
        self.run_ok(
            [
                *old,
                "config",
                "init",
                OLD_CONFIG,
                "--server",
                lic.server_url,
                "--ssh-key",
                o.ssh_key,
            ],
            env,
        )
        env["REDIACC_CONFIG"] = OLD_CONFIG
        self.run_ok(
            [*old, *released_4_0_1.LOGIN, "--token", "-", "--server", lic.server_url],
            env,
            stdin=lic.api_token,
        )
        self.run_ok([*old, "machine", "add", MACHINE, "--ip", o.vm_ip, "--user", o.ssh_user], env)
        self.old_renet = True
        self.run_ok([*old, "machine", "setup", MACHINE], env)
        _, version = lic.ssh_out(o.vm_ip, "%s version" % o.vm_renet)
        self.must(OLD_VERSION in version, "the machine runs renet %s" % OLD_VERSION)

        create = [*old, "repo", "create", OLD_APP, "-m", MACHINE, "--size", "1G"]
        self.old_guid = self.added(
            o.vm_ip, lambda: self.run_ok(create, env), "an app the old version makes"
        )
        self.made[self.old_guid] = (o.vm_ip, [*old, "repo", "delete", OLD_APP, "-y"], env)
        self.deploy(old, env, OLD_APP)
        started = self.starts(self.old_guid)

        self.over_the_plan()
        lic.ssh_run(o.vm_ip, "sudo %s license renew --force --output json" % o.vm_renet)
        d.assert_exit(0, "the old renet's renewal exits 0 on an extra machine past day 30")
        results = lic.stdout_field("results")
        answers = {
            r.get("repositoryGuid"): r.get("outcome")
            for r in (results if isinstance(results, list) else [])
            if isinstance(r, dict)
        }
        self.must(answers.get(self.old_guid) == "renewed", "and its license is renewed")

        self.run_ok([*old, "repo", "down", OLD_APP], env)
        self.run_ok([*old, "repo", "up", OLD_APP], env)
        self.must(self.starts(self.old_guid) > started, "its app stops and starts")
        self.refused(
            [*old, "repo", "create", REFUSED, "-m", MACHINE, "--size", "1G"],
            env,
            NEW_WORK_WAITS,
            "a new app made with the old version",
        )

        self.remove(self.old_guid)

    def current_renet(self) -> None:
        self.lic.cli("machine", "setup", MACHINE, "--yes")
        _, version = self.lic.ssh_out(self.o.vm_ip, "%s version" % self.o.vm_renet)
        self.must(OLD_VERSION not in version, "the current renet is back on the machine")
        self.old_renet = False

    # ------------------------------------------------------------------ leg i

    def leg_i_restart_without_a_server(self) -> None:
        d, o, lic = self.d, self.o, self.lic
        d.step("Leg i: past day 30, with no server to ask, every app restarts")
        self.over_the_plan()
        self.refused(
            [lic.rdc, "repo", "create", REFUSED, "-m", MACHINE, "--size", "1G"],
            d.cli_env(),
            NEW_WORK_WAITS,
            "a new app",
        )
        both = {"the app": lic.repo_guid, "its copy": self.copy_guid}

        self.server_stopped = True
        d.stop_gateway()
        d.wait_gateway_down()
        code, _ = lic.ssh_out(
            o.vm_ip, "curl -s -m 5 -o /dev/null %s/health" % shlex.quote(lic.server_url)
        )
        self.must(code != 0, "the machine reaches no account server")
        self.clock_moved = True
        code, _ = lic.ssh_out(o.vm_ip, "bash -s", stdin=clock_ahead_script(CLOCK_DAYS))
        self.must(code == 0 and self.is_ahead(), "its clock stands %d days ahead" % CLOCK_DAYS)
        states = {e.get("repositoryGuid"): e.get("status") for e in lic.status_entries(o.vm_ip)}
        self.must(states.get(self.copy_guid) == "expired", "the license of the copy has ended")

        before = {name: self.starts(guid) for name, guid in both.items()}
        self.ok("repo", "down", "--all", "-m", MACHINE, "--unmount", "-y")
        self.ok("repo", "up", "--all", "--include-forks", "-m", MACHINE, "-y")
        for name, guid in both.items():
            self.must(self.starts(guid) > before[name], "%s stops and starts" % name)

        before = {name: self.starts(guid) for name, guid in both.items()}
        _, boot = lic.ssh_out(o.vm_ip, "cat /proc/sys/kernel/random/boot_id")
        # The count needs the start above on the disk; a line written seconds before a power cut can be lost.
        self.must(lic.ssh_out(o.vm_ip, "sudo sync")[0] == 0, "the starts so far are on the disk")
        self.virsh("reset", domain_of(o.vm_ip))
        self.must(
            self.wait(lambda: self.rebooted(boot), BOOT_WAIT_S), "the machine starts after a reset"
        )
        self.must(self.is_ahead(), "and its clock is still ahead")
        self.must(
            self.wait(lambda: self.starts(lic.repo_guid) > before["the app"], APP_WAIT_S),
            "the app starts by itself",
        )
        # A copy never starts by itself, with or without a license.
        self.ok("repo", "up", COPY)
        self.must(self.starts(self.copy_guid) > before["its copy"], "its copy starts too")

        self.clock_back()
        self.must(not self.clock_moved, "the clock is right again")
        self.server_back()
        lic.ssh_run(o.vm_ip, "sudo %s license renew --force --output json" % o.vm_renet)
        self.must(
            any(r.get("outcome") == "renewed" for r in lic.mine(lic.stdout_field("results"))),
            "once the server is back the license renews",
        )
        self.remove(self.copy_guid)
        self.ok("repo", "admin", "autostart", "disable", APP)

    def is_ahead(self) -> bool:
        _, out = self.lic.ssh_out(self.o.vm_ip, "date +%s")
        return out.strip().isdigit() and int(out) > time.time() + (CLOCK_DAYS - 1) * DAY_S

    def rebooted(self, boot: str) -> bool:
        code, now = self.lic.ssh_out(self.o.vm_ip, "cat /proc/sys/kernel/random/boot_id")
        return code == 0 and now != boot

    def clock_back(self) -> None:
        code, _ = self.lic.ssh_out(
            self.o.vm_ip, "bash -s", stdin=clock_back_script(int(time.time()))
        )
        self.clock_moved = code != 0

    def server_back(self) -> None:
        self.d.restart_gateway()
        self.server_stopped = False
        url = self.d.server_url()
        self.must(url == self.lic.server_url, "the account server is back at its address")

    # ------------------------------------------------------------------ the run

    def renet_sha(self, host: str) -> str:
        """The sha256 of the renet `host` runs, through its links; `no answer` when there is none."""
        code, out = self.lic.ssh_out(host, 'sha256sum "$(command -v %s)"' % self.o.vm_renet)
        return out.split()[0] if code == 0 and out.split() else NO_ANSWER

    def same_renet(self) -> None:
        for host in self.used:
            self.d.assert_equal(
                self.renet_named, self.renet_sha(host), "%s runs the renet this run named" % host
            )

    def run(self) -> None:
        """The chosen legs. A leg that cannot go on ends there with its failed assertion; the machine is put right before the next one, and a machine that cannot be put right ends the run."""
        if not self.wanted():
            return
        legs = (
            ("g", self.leg_g_power_cut_and_restore),
            ("h", self.leg_h_old_version),
            ("i", self.leg_i_restart_without_a_server),
        )
        self.renet_named = self.renet_sha(self.o.vm_ip)
        self.d.note("renet under test: sha256 %s" % self.renet_named)
        try:
            self.must(self.renet_named != NO_ANSWER, "the renet under test has a sha256 to name")
            self.prepare()
        except STOPS as exc:
            log.error("legs g, h and i did not start: %s" % exc)
            self.clear()
            return
        for leg, act in legs:
            if not self.o.enabled(leg):
                continue
            try:
                act()
            except STOPS as exc:
                log.error("leg %s ended early: %s" % (leg, exc))
                if not self.over:
                    self.lic.patch_subscription({"orderNewMachines": None})
                left = self.restore()
                if left:
                    for guid, (host, _, _) in self.made.items():
                        log.error("LEFT BEHIND: app %s on %s" % (guid, host))
                    self.d.assert_equal("", "; ".join(left), "the machine is as it was before")
                    return
        self.clear()
        self.same_renet()

    def restore(self) -> list[str]:
        """Put back what a leg that ended early changed on the machines; the answer names what is still wrong."""
        left: list[str] = []
        steps: tuple[tuple[str, Callable[[], None], str], ...] = (
            ("powered_off", self.power_on, "%s is switched off" % domain_of(self.o.vm_ip)),
            (
                "clock_moved",
                self.clock_back,
                "the clock of %s is wrong; its license state is kept in %s"
                % (self.o.vm_ip, CLOCK_KEEP),
            ),
            ("server_stopped", self.server_back, "the account server is stopped"),
            ("old_renet", self.current_renet, "%s runs renet %s" % (self.o.vm_ip, OLD_VERSION)),
        )
        for flag, act, wrong in steps:
            if not getattr(self, flag):
                continue
            try:
                act()
            except (*STOPS, OSError, lib.GatewayError, SystemExit) as exc:
                log.warn("putting back failed: %s" % exc)
            if getattr(self, flag):
                left.append(wrong)
        for what in left:
            log.error("LEFT BEHIND: %s" % what)
        return left

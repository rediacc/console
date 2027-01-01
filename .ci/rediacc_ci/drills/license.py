"""Port of `scripts/drills/license.sh` (1071 lines): the live licensing battery, on real machines.

    PYTHONPATH=.ci python3 -m rediacc_ci.drills.license [--legs a,b,c,d,e,f,g,h,i] [--selftest] [--no-restart] [--seed-repo] [--vm <ip>] [--vm2 <ip>] [--ssh-user <u>] [--ssh-key <p>] [--keep-work]

THIS ONE COSTS REAL RESOURCES, so it says so before it does anything and refuses to start when the machines are not already there. It never provisions them: bringing up VMs is minutes of the operator's hardware.

LEGS, one licensing claim each. a: a DATASTORE FORK NEEDS ITS OWN LICENCE AND COUNTS NOTHING (the fork's datastoreId is re-minted, so the repo inside reads `missing` and is issued its own licence, the parent's is untouched; the setups count one per app and machine a month, and the copy is the same app on the same machine). b: a PLAIN MIGRATION KEEPS THE LICENCE (`datastore attach --to` carries the descriptor, and so the identity, along; `repo migrate` moves the repo out of its datastore, and there a new licence is right). c: RENEWAL FROM A CREDENTIAL-LESS MACHINE (the installed blob carries its own renewalUrl and its signature is the credential). d: RENEWAL REFUSAL ON A LAPSED SUBSCRIPTION, with the code surfaced. e: THE NEW MACHINES AT ONCE (past the number the plan allows a further new machine is refused and nothing is recorded, every renewal succeeds, and giving a new machine back frees its place at once). f: THE DTO BOUNDARY (chainHash, and on a delegated deployment delegationCert, survive the HTTP response, with a planted-strip control). g, h and i: a machine that loses power, the released version 4.0.1, and a restart past day 30 without a server (`license_machines`).

COST. Legs b through e need the basic cluster (b needs the second worker, so the cluster is `ops up` without the Ceph trio at least); leg a needs Ceph (the full cluster); leg f needs no machine. The preflight reports which legs the machines present can support and refuses the rest by name.

REUSE. The VM-less form of leg a is `rediacc_ci.private.license_e2e` scenarios S8a-S8e: the cheap control. If a leg fails here and its S8 twin passes there, the difference is the machine, not the licence logic.

SELFTEST. `--selftest` plants one assertion that cannot pass and stops before any VM work.

RULE T: WHERE THIS DELIBERATELY DIFFERS FROM THE BASH (each pinned by a test in `tests/test_drills_backup_license.py`).

  1. THE GATEWAY DOES NOT INHERIT THE SANDBOX. The bash exported `XDG_CONFIG_HOME`, `REDIACC_CONFIG` and the rest into its own environment before it restarted the gateway, so the gateway's secret loader looked for the Bitwarden token under the throwaway config home (see `rediacc_ci.drills.lib`). They reach only the `rdc` commands under test here.
  2. NO `curl`, `node` AND `uuidgen`. HTTP is `urllib`, JSON expressions are Python, ids are `secrets`/`uuid`; the preflight no longer demands the three tools.
  3. THE MAX SEQUENCE OF AN EMPTY RESULT LIST IS 0. `Math.max(...[])` is `-Infinity`, which the bash then compared against 0 and accepted as a fresh sequence; `renewed_sequence` answers 0 and the assertion fails, as it should.
  4. A FAILED RESTORE OF THE SUBSCRIPTION IS REPORTED. The bash teardown discarded both the output and the exit code of the patch that puts the cap and the status back (`>/dev/null 2>&1 || true`), so a drill that left the subscription suspended said nothing; the failure is a warning naming what was left behind.
  5. A TRANSPORT FAILURE ENDS THE DRILL WITH ITS CAUSE (`OSError` naming the method and URL) where a failed `curl` in a pipeline stage was swallowed and read as an empty field.
  6. CEPH IS ASKED OF THE WORKERS. The bash decided Ceph was available because VM .21 was running, which a default `ops up` satisfies with bare OS images that carry no client; leg a then died on `rbd: command not found`. `.21` running stays the first refusal, and `preflight_ceph` then requires `/etc/ceph/ceph.conf` and an `rbd` binary on each worker the selected legs use.
  7. LEGS C-E ASSERT ON A LICENCE THIS RUN ISSUED, AND `--seed-repo` ISSUES IT ON THE BASIC FLEET. Every run mints its own login and subscription, so a licence some earlier run left on the worker belongs to another (often deleted) subscription and was issued against whatever address that run used: suspending THIS run's subscription cannot refuse it, its machine never claims a slot on this subscription, and on 2026-10-20 every such blob carried `http://localhost:4800`, which the worker cannot reach (vm:check runs vmc-10201012-3423b9, vmc-10201020-c4d45a, vmc-10201024-439377: assertions 02, 05-07, 09, 10, 14, 16 and 17 failed on a reused grand). The bash reused "the licensed repo already on the machine"; the port never does. Leg a issues the licence in-run when it is selected; otherwise `--seed-repo` runs leg a's issuance step (`repo create drill-repo -m drill-lic-1 --size 1G`) against the bridge-advertised gateway and asserts exit 0. It acts only when `--vm` is on the ops VM network (`vm_check.is_ops_vm_ip`, development-only machines per .claude/agents/ops-vms.md); without either, legs c-e are refused by name.
  8. EVERY MACHINE-SIDE READ IS SCOPED TO THIS RUN'S REPOSITORY GUID. The guid is the one entry `repository license-status` gains across the issuing create. The bash read `find ... | head -1` (ANY blob in the store) for the renewalUrl and `results[*]` across every blob for the renewal outcomes, so a stale blob of a deleted repo decided the leg. The installed blob is read by its exact path (`<store>/repos/<guid>/` or `<store>/datastores/*/repos/<guid>/`), it must be issued to THIS run's subscription, and the renewal assertions read only this guid's result; the other blobs' outcomes are printed as a note.
  9. THE DRILL REMOVES WHAT IT SEEDED. At the end the seeded repo is deleted (`repo delete drill-repo --now -y`) and its licence state purged with `lib.purge_license_state_script`, which proves the guid is gone from renet's own enumeration first; both are assertions. Nothing outside this run's guid is touched. The bash left the repo and, through renet keeping a deleted repo's blobs, a blob that every later renewal retried.
 10. "NO RDC CONFIG" MEANS NO FILE. The bash tested `test ! -e ~/.config/rediacc`, so an empty directory (one sat on the ops worker since 2026-10-15) read as a config. The machine holds no config when no FILE exists under `/root/.config/rediacc` or `~/.config/rediacc`; the files found are printed.
"""

from __future__ import annotations

import base64
import contextlib
import http.cookiejar
import json
import os
import secrets
import shutil
import subprocess
import sys
import uuid
from typing import TYPE_CHECKING

from rediacc_ci import log
from rediacc_ci.core.ops_fleet import rdc_ops
from rediacc_ci.drills import lib, license_machines, vm_check, vm_ssh, wire
from rediacc_ci.release import renet_key_gate

if TYPE_CHECKING:
    import pathlib

KNOWN_LEGS = ["a", "b", "c", "d", "e", "f", "g", "h", "i"]
# Legs g, h and i cut power, install an older renet and move a clock (drills/license_machines.py), so they run only when named.
DEFAULT_LEGS = "a,b,c,d,e,f"
USAGE = (
    "Usage: ./run.sh drill license [--legs a,b,c,d,e,f] [--selftest] "
    "[--no-restart] [--seed-repo] [--vm <ip>] [--vm2 <ip>] [--ssh-user <u>] [--ssh-key <p>]"
)
DRILL_PASSWORD = "DrillLicense123!"
# The licences this drill's subscription starts with, seeded explicitly rather than inherited from the dev server's default.
START_LICENCES = 3
# A fleet-lock wait of at least this many seconds makes the drill read the VM preflights again (`run_all`).
FLEET_REWAIT_S = 1.0
CONFIG_NAME = "drill-license"
MACHINE_NAME = "drill-lic-1"
MACHINE2_NAME = "drill-lic-2"
DATASTORE_NAME = "drill-ds"
FORK_TAG = "remeter"
REPO_NAME = "drill-repo"
# Exit 0 only when no FILE sits under either config home (Rule T 10); the files found are printed, so a failure names them.
NO_CONFIG_PROBE = (
    'found=$(sudo find /root/.config/rediacc "$HOME/.config/rediacc" -type f 2>/dev/null); '
    'printf "%s\n" "$found"; test -z "$found"'
)
# Prints what is missing and exits 1, so a refusal names the gap rather than a bare exit code.
CEPH_CLIENT_PROBE = (
    "test -f /etc/ceph/ceph.conf || { echo 'no /etc/ceph/ceph.conf'; exit 1; }; "
    "command -v rbd >/dev/null || { echo 'no rbd binary'; exit 1; }"
)


class Options:
    def __init__(self) -> None:
        self.restart_gateway = True
        self.seed_repo = False
        self.legs = DEFAULT_LEGS
        self.net_base = os.environ.get("VM_NET_BASE") or "192.168.111"
        self.vm_ip = self.net_base + ".11"
        self.vm2_ip = self.net_base + ".12"
        # The provisioned user and the one key the VMs authorize; see `vm_ssh` for why neither is ~/.ssh's default.
        self.ssh_user = vm_ssh.default_user()
        self.ssh_key = vm_ssh.default_key()
        # `renet` (in PATH) is the CLI's own default for a provisioned machine.
        self.vm_renet = os.environ.get("DRILL_RENET_PATH") or "renet"

    def enabled(self, leg: str) -> bool:
        return leg in self.legs.split(",")

    def needs_vm(self) -> bool:
        """True when any selected leg touches a machine. Leg f is the only one that does not, so `--legs f` skips every VM-shaped precondition."""
        return any(self.enabled(leg) for leg in "abcdeghi")


def parse_args(argv: list[str], opts: Options) -> int | None:
    i = 0
    while i < len(argv):
        arg = argv[i]
        if arg == "--no-restart":
            opts.restart_gateway = False
        elif arg == "--seed-repo":
            opts.seed_repo = True
        elif arg in ("--legs", "--vm", "--vm2", "--ssh-user", "--ssh-key"):
            i += 1
            value = argv[i] if i < len(argv) else ""
            if arg == "--legs":
                opts.legs = value
            elif arg == "--vm":
                opts.vm_ip = value
            elif arg == "--vm2":
                opts.vm2_ip = value
            elif arg == "--ssh-user":
                opts.ssh_user = value
            else:
                opts.ssh_key = value
        else:
            log.error("Unknown option: %s" % arg)
            print(USAGE, file=sys.stderr)
            return 2
        i += 1
    return None


def renewed_sequence(results: object) -> int:
    """The highest `newSequence` among renewal results, 0 for none (Rule T 3)."""
    if not isinstance(results, list):
        return 0
    return max([int(r.get("newSequence") or 0) for r in results if isinstance(r, dict)] or [0])


def _result_any(results: object, key: str, value: str) -> bool:
    return isinstance(results, list) and any(
        isinstance(r, dict) and r.get(key) == value for r in results
    )


def _result_none(results: object, key: str, value: str) -> bool:
    return isinstance(results, list) and all(
        isinstance(r, dict) and r.get(key) != value for r in results
    )


PRECLEAN_QUIET = "is not registered on this machine"
"""The one renet error the pre-clean expects: the datastore is not on this machine (a fresh VM, or a previous run that cleaned up after itself). Every other failure is reported."""


_REPORT = (
    "fail=0\n"
    "report() {\n"
    '    printf \'%(who)s FAILED: %%s (rc=%%s)\\n\' "$1" "$2" >&2\n'
    "    printf '%%s\\n' \"$3\" | grep -v '^[[:space:]]*$' | tail -n 3 | sed 's/^/    /' >&2\n"
    "    fail=1\n"
    "}\n"
    "step() {\n"
    '    out=$("$@" 2>&1) && return 0\n'
    "    rc=$?\n"
    "    case \"$out\" in *'%(quiet)s'*) return 0 ;; esac\n"
    '    report "$*" "$rc" "$out"\n'
    "}\n"
)
_WIPE_LICENCES = (
    "step sudo rm -rf /var/lib/rediacc/license/repos \\\n"
    "    /var/lib/rediacc/license/datastores \\\n"
    "    /var/lib/rediacc/license/failed \\\n"
    "    /var/lib/rediacc/license/renew-state.json \\\n"
    "    /var/lib/rediacc/license/chain-state.json\n"
)
# The fork before its parent. `delete_apps` is what a caller does to the parent's repositories before it is detached.
_REMOVE_DATASTORES = (
    "errf=$(mktemp)\n"
    "trap 'rm -f \"$errf\"' EXIT\n"
    'list=$(sudo %(renet)s datastore list --json 2>"$errf") || { report \'datastore list --json\' "$?" "$(cat "$errf")"; exit 1; }\n'
    "for ds in %(ds)s:%(tag)s %(ds)s; do\n"
    "    row=$(printf '%%s' \"$list\" | python3 -c \"import json,sys; d=next((d for d in json.load(sys.stdin) if d.get('name')=='$ds'),None); print('' if d is None else d.get('state','?')+' '+d.get('mountPath',''))\" 2>&1) || { report \"read $ds from the datastore list\" \"$?\" \"$row\"; continue; }\n"
    '    [ -n "$row" ] || continue\n'
    '    read -r state mount <<< "$row"\n'
    '    if [ "$state" = attached ]; then\n'
    '        listing=$(sudo %(renet)s repository list --datastore "$mount" --json 2>"$errf") || { report "repository list --datastore $mount" "$?" "$(cat "$errf")"; listing=\'[]\'; }\n'
    "        repos=$(printf '%%s' \"$listing\" | python3 -c \"import json,sys; [print(r['name'], r.get('network_id',0)) for r in json.load(sys.stdin) if r.get('mounted')]\" 2>&1) || { report \"read the mounted repos in $mount\" \"$?\" \"$repos\"; repos=''; }\n"
    "        while read -r guid nid; do\n"
    '            [ -n "$guid" ] || continue\n'
    '            step sudo %(renet)s repository unmount --name "$guid" --network-id "$nid" --datastore "$mount" --stop-docker --force\n'
    '        done <<< "$repos"\n'
    "    fi\n"
    '    if [ "$ds" != "${ds%%:*}" ]; then\n'
    '        step sudo %(renet)s datastore detach --name "$ds" --discard\n'
    "        continue\n"
    "    fi\n"
    "%(delete_apps)s"
    '    [ "$state" = attached ] && step sudo %(renet)s datastore detach --name "$ds"\n'
    '    step sudo %(renet)s datastore delete --name "$ds"\n'
    "done\n"
)
_DELETE_APPS = (
    '    if [ "$state" = attached ]; then\n'
    "        apps=$(printf '%%s' \"$listing\" | python3 -c \"import json,sys; [print(r['name'], r.get('network_id',0)) for r in json.load(sys.stdin) if not r['name'].startswith('.')]\" 2>&1) || { report \"read the repos in $mount\" \"$?\" \"$apps\"; apps=''; }\n"
    "        while read -r guid nid; do\n"
    '            [ -n "$guid" ] || continue\n'
    '            step sudo %(renet)s repository delete --name "$guid" --network-id "$nid" --datastore "$mount" --force --stop-docker\n'
    '        done <<< "$apps"\n'
    "    fi\n"
)
# Whatever still names the datastore after renet's own delete is said and fails the script, its boot unit included: removing that here would hide a delete that leaves it.
_SAY_WHAT_IS_LEFT = (
    "for scope in %(scopes)s; do\n"
    '    for dir in "$licences/datastores/$scope/repos" "$licences/datastores/$scope"; do\n'
    '        sudo test ! -d "$dir" || step sudo rmdir "$dir"\n'
    "    done\n"
    "done\n"
    'left=$(sudo %(renet)s datastore list --json 2>"$errf") || report \'datastore list --json\' "$?" "$(cat "$errf")"\n'
    'case "$left" in *\'"%(ds)s"\'* | *\'"%(ds)s:\'*) report "a datastore of the drill is still registered" 1 "$left" ;; esac\n'
    'left=$(sudo grep -lsE "/mnt/rediacc-ds/%(ds)s([-/ ]|$)" "$units"/rediacc-*.service)\n'
    '[ -z "$left" ] || report "a unit still names the datastore" 1 "$left"\n'
)


def preclean_script(renet: str) -> str:
    """The machine-side pre-clean of leg a. The installed licence store is machine-local and SURVIVES every datastore this drill deletes, so a machine that has run the drill before holds blobs for repos and datastores that no longer exist; legs c-e are only deterministic on a machine whose licences all belong to THIS run. Mounted repos inside a drill datastore are unmounted first (a datastore with a mounted repo refuses to detach), the fork is discarded with `detach --discard` before the parent, and the parent is detached (when attached) and deleted.

    SILENT ONLY ON THE EXPECTED. Every step used to end in `>/dev/null 2>&1`, so after a VM crash left drill-ds registered but held detached, the parent's delete failed for a reason nobody saw and the NEXT step, `datastore create`, failed with "already exists". Now a step that fails with anything but `PRECLEAN_QUIET` prints `PRECLEAN FAILED: <command> (rc=N)` and the tail of its output on stderr, and the script exits 1; the caller reports it before the create it would otherwise break."""
    return (_REPORT + _WIPE_LICENCES + _REMOVE_DATASTORES + "exit $fail\n") % {
        "ds": DATASTORE_NAME,
        "tag": FORK_TAG,
        "renet": renet,
        "quiet": PRECLEAN_QUIET,
        "who": "PRECLEAN",
        "delete_apps": "",
    }


def cleanup_script(
    renet: str,
    guid: str,
    scopes: list[str],
    units: str = "/etc/systemd/system",
    licences: str = lib.LICENSE_ROOT,
) -> str:
    """What removes on one machine everything legs a and b made: the fork, the app in the datastore with its container unit, the datastore with its image and boot unit, and this app's licences (`guid`, in the datastore identities `scopes`). Other apps' licences stay. A step that fails is reported like the pre-clean's, and so is anything still there at the end."""
    bad = [v for v in [guid, *scopes] if v and not lib.is_repo_guid(v)]
    if bad:
        raise ValueError("not an id: %s" % ", ".join(repr(v) for v in bad))
    values = {
        "ds": DATASTORE_NAME,
        "tag": FORK_TAG,
        "renet": renet,
        "quiet": PRECLEAN_QUIET,
        "who": "CLEANUP",
        "scopes": " ".join(v for v in scopes if v),
    }
    purge = ""
    if guid:
        # In a shell of its own: the shared script ends with `exit`.
        purge = "purged=$(\n%s) || report 'purge the licences of %s' 1 \"$purged\"\n" % (
            lib.purge_license_state_script([guid], renet),
            guid,
        )
    return (
        (_REPORT % values)
        + ("units='%s'\nlicences='%s'\n" % (units, licences))
        + (_REMOVE_DATASTORES % {**values, "delete_apps": _DELETE_APPS % values})
        + purge
        + (_SAY_WHAT_IS_LEFT % values)
        + "exit $fail\n"
    )


def _go_buildinfo(binary: str) -> str:
    """`go version -m <binary>`, empty when the binary is missing or is not a Go binary."""
    try:
        return subprocess.run(
            ["go", "version", "-m", binary], capture_output=True, text=True, check=False
        ).stdout
    except OSError:
        return ""


class LicenseDrill(lib.Drill):
    """`lib.Drill` plus the environment only this run's account server receives, for the legs that need a database and a backup store of their own."""

    gateway_extra: dict[str, str]

    def gateway_env(self) -> dict[str, str]:
        return {**super().gateway_env(), **getattr(self, "gateway_extra", {})}


class License:
    def __init__(self, drill: lib.Drill, opts: Options) -> None:
        self.d = drill
        self.o = opts
        self.rdc = str(drill.root / "rdc.sh")
        self.email = lib.run_email("license")
        self.server_url = ""
        self.api_token = ""
        self.subscription_id = ""
        self.jar: http.cookiejar.CookieJar | None = None
        self.admin_jar: http.cookiejar.CookieJar | None = None
        self.ceph_vms_running = False
        self.ceph_available = False
        self.subscription_lapsed = False
        self.order_set = False
        # This run's licensed repository on --vm: set by leg a's create or by --seed-repo, and the scope of every machine-side read.
        self.repo_guid = ""
        self.seeded = False
        self.seed_removed = False
        # Leg a's datastore, its fork and the app in it exist from its create on; `datastore_ids` are the identities their licences are filed under.
        self.datastore_made = False
        self.datastore_ids: list[str] = []
        self.machine_legs = license_machines.MachineLegs(self)

    @property
    def work(self) -> pathlib.Path:
        if self.d.work is None:
            raise RuntimeError("self.d.work is not set")
        return self.d.work

    # ------------------------------------------------------------------ plumbing

    def ssh_argv(self, host: str, command: str) -> list[str]:
        """`ssh` with EXACTLY one identity (`vm_ssh.ssh_argv`): without that, OpenSSH quietly tries the agent, ~/.ssh/config and its default identities after the -i key is refused, so the drill's own SSH could connect with a different key than the one it handed the CLI. That divergence is what made the first live run so confusing."""
        return vm_ssh.ssh_argv(self.o.ssh_user, self.o.ssh_key, host, command)

    def ssh_out(self, host: str, command: str, stdin: str | None = None) -> tuple[int, str]:
        """(exit code, stdout) of a remote command, stderr discarded (the bash `2>/dev/null` before a pipe)."""
        proc = subprocess.run(
            self.ssh_argv(host, command),
            input=stdin,
            capture_output=True,
            text=True,
            check=False,
        )
        return proc.returncode, proc.stdout

    def ssh_run(self, host: str, command: str) -> None:
        self.d.run(self.ssh_argv(host, command))

    def cli(self, *args: str) -> None:
        self.d.setup_run([self.rdc, *args])

    def api_base(self) -> str:
        return self.d.api_base()

    def bearer(self) -> dict[str, str]:
        return {"Authorization": "Bearer %s" % self.api_token}

    def capture(self, description: str, body: str) -> None:
        """Stage a captured HTTP body as if `run` had produced it, so the JSON assertions and the failure dump work unchanged."""
        self.d.last_cmd = description
        if self.d.stdout_file is None or self.d.stderr_file is None:
            raise RuntimeError("Drill.init() must run first")
        self.d.stdout_file.write_text(body)
        self.d.stderr_file.write_text("")
        self.d.code = 0

    def aj(self, path: str, expected: object, desc: str) -> None:
        self.d.assert_equal(wire.jstr(expected), lib.json_get(self.d.stdout_text(), path), desc)

    def av(self, value: object, expected: object, desc: str) -> None:
        self.d.assert_equal(wire.jstr(expected), wire.jstr(value), desc)

    def stdout_field(self, path: str) -> object:
        return wire.lookup(wire.parse(self.d.stdout_text()), path)

    def patch_subscription(self, patch: dict) -> str:
        if self.admin_jar is None:
            raise RuntimeError("self.admin_jar is not set")
        return self.d.account_patch_subscription(self.admin_jar, self.subscription_id, patch)

    # ------------------------------------------------------------------ cost and preflight

    def announce_cost(self) -> None:
        base = self.o.net_base
        self.d.out.write(
            "\n  This drill runs against the ops VM cluster. It does NOT provision anything.\n\n"
            "    legs b,c,d,e   need the BASIC cluster   %(basic)s\n"
            "                   2 VMs: %(b)s.1 (bridge) + %(b)s.11 (worker)\n"
            "                   about 4 GB RAM and 16 GB disk each\n\n"
            "    leg  a         needs the FULL cluster   %(full)s\n"
            "                   6 VMs including the three Ceph nodes %(b)s.21/.22/.23\n"
            "                   about 24 GB RAM and ~190 GB disk in total\n"
            "                   (a datastore fork is RBD-only; a local-backend fork is\n"
            "                    refused outright, so leg a cannot run without Ceph)\n\n"
            "    leg  f         needs no VM at all: it is an HTTP-boundary assertion\n\n"
            "  VMs persist across sessions and are torn down only by %(down)s.\n"
            "  Selected legs: %(legs)s\n\n"
            % {
                "b": base,
                "legs": self.o.legs,
                "basic": rdc_ops("up", "--basic"),
                "full": rdc_ops("up"),
                "down": rdc_ops("down"),
            }
        )
        self.d.out.flush()

    def preflight_tools(self) -> None:
        d, o = self.d, self.o
        d.step("Preflight: tools")
        ok = True
        if not shutil.which("ssh"):
            log.error("Missing required tool: ssh (openssh-client)")
            ok = False
        if o.needs_vm() and not os.path.isfile(o.ssh_key):
            log.error("SSH key not found at %s (override with --ssh-key)" % o.ssh_key)
            ok = False
        if not ok:
            raise SystemExit(1)
        d.note("ssh user=%s key=%s" % (o.ssh_user, o.ssh_key))

    def preflight_ssh(self) -> None:
        """Prove THIS key authenticates to the machine, before any setup step depends on it: the CLI's failure here is a single unhelpful line emitted from deep inside `machine setup`."""
        d, o = self.d, self.o
        if not o.needs_vm():
            return
        d.step("Preflight: the SSH key actually authenticates")
        code, _ = self.ssh_out(o.vm_ip, "true")
        if code == 0:
            d.note(
                "authenticated to %s as %s with %s"
                % (o.vm_ip, o.ssh_user, os.path.basename(o.ssh_key))
            )
            return
        log.error("Cannot authenticate to %s as %s using %s." % (o.vm_ip, o.ssh_user, o.ssh_key))
        log.error("This is the key 'renet ops' provisions the VMs with; if you rebuilt them")
        log.error("with a different one, pass it:  ./run.sh drill license --ssh-key <path>")
        log.error(
            "A plain 'ssh' may still succeed here while this fails, because OpenSSH falls back"
        )
        log.error("to your other default identities, and the CLI does not.")
        raise SystemExit(1)

    def agent_override_blocked_message(self, missing: list[str]) -> None:
        log.error("This drill's selected legs are blocked in agent mode. Missing override(s):")
        for item in missing:
            log.error("    %s" % item)
        log.error("")
        log.error("These verbs provision and tear down real infrastructure, so an agent cannot")
        log.error("authorize them itself, and an override exported from inside the session is")
        log.error("rejected on purpose.")
        log.error("")
        log.error("  To run them:  export the variable(s) in YOUR terminal BEFORE starting the")
        log.error("                agent session, or run this drill directly as the operator.")
        log.error("  To skip them: ./run.sh drill license --legs c,d,e,f   (needs a licensed")
        log.error("                repo already on the machine), or --legs f (no VM at all).")

    def preflight_agent_overrides(self) -> None:
        """Both guards (REDIACC_ALLOW_CLUSTER_OPS for datastore verbs, REDIACC_ALLOW_GRAND_REPO for grand-repo verbs) are ancestry-verified: the OPERATOR exports them before the agent session starts. Both missing vars are reported at once, because discovering them one failed run at a time is two wasted cluster runs."""
        d, o = self.d, self.o
        d.step("Preflight: agent-mode authorization")
        if not _agent_session():
            d.note("not an agent session: these guards do not apply")
            return
        missing: list[str] = []
        if o.enabled("a") or o.enabled("b"):
            if not os.environ.get("REDIACC_ALLOW_CLUSTER_OPS"):
                missing.append(
                    "REDIACC_ALLOW_CLUSTER_OPS=*  (leg a: datastore create/fork, leg b: datastore attach)"
                )
            if not os.environ.get("REDIACC_ALLOW_GRAND_REPO"):
                missing.append(
                    "REDIACC_ALLOW_GRAND_REPO=*   (leg a: repo create, leg b: repo down)"
                )
        if o.enabled("h") and not os.environ.get("REDIACC_ALLOW_GRAND_REPO"):
            missing.append(
                "REDIACC_ALLOW_GRAND_REPO=*   (leg h: the released version asks for it on every machine)"
            )
        if not missing:
            d.note(
                "required overrides are present (the CLI still verifies they predate this session)"
            )
            return
        self.agent_override_blocked_message(missing)
        raise SystemExit(1)

    def ensure_repo_present(self) -> None:
        """Legs b-e operate on a licensed repository THIS run issued (Rule T 7): leg a creates it, `--seed-repo` creates it on an ops VM, and nothing else will do, since a repo an earlier run left belongs to another subscription."""
        o = self.o
        if o.enabled("a"):
            return
        if o.seed_repo and not o.enabled("b"):
            if vm_check.is_ops_vm_ip(o.vm_ip):
                self.seed_licensed_repo()
                return
            log.error(
                "--seed-repo creates the repo only on an ops VM (%s.x); %s is not one, so it is left alone."
                % (vm_check.OPS_VM_NETWORK, o.vm_ip)
            )
        log.error(
            "Legs b-e operate on a licensed repository this run issued, and %s has none." % o.vm_ip
        )
        log.error(
            "Every run mints its own subscription, so a repo an earlier run left cannot stand in."
        )
        log.error("Run leg a in the same invocation:  ./run.sh drill license --legs a,%s" % o.legs)
        raise SystemExit(1)

    def status_entries(self, host: str) -> list[dict]:
        """Every entry of `repository license-status --all-datastores` on `host` (stdout only); empty when it is not a JSON array."""
        _, out = self.ssh_out(
            host,
            "sudo %s repository license-status --all-datastores --output json" % self.o.vm_renet,
        )
        parsed = wire.parse(out)
        return [e for e in parsed if isinstance(e, dict)] if isinstance(parsed, list) else []

    def status_guids(self, host: str) -> set[str]:
        return {
            wire.jstr(e["repositoryGuid"])
            for e in self.status_entries(host)
            if e.get("repositoryGuid")
        }

    def learn_repo_guid(self, before: set[str], desc: str) -> None:
        """The issuing create added exactly one repository to the machine: its guid becomes the scope of every later machine-side read. Anything but exactly one new guid is a failed assertion, and the scope stays empty, so the legs after it fail rather than read a stranger's blob."""
        d = self.d
        added = sorted(self.status_guids(self.o.vm_ip) - before)
        d.last_cmd = (
            "renet repository license-status --all-datastores on %s (after the create)"
            % self.o.vm_ip
        )
        d.assert_equal("1", str(len(added)), "%s (new: %s)" % (desc, ", ".join(added) or "none"))
        self.repo_guid = added[0] if len(added) == 1 else ""
        if self.repo_guid:
            d.note("this run's licensed repository: %s" % self.repo_guid)

    def license_blob_guids(self, host: str) -> set[str] | None:
        """The repository guids that hold an installed licence blob under `lib.LICENSE_ROOT/repos` on `host`, or None when the listing itself failed. A failed create rolls the repo back, so `license-status` stops listing it, but the blob it installed stays; only this listing sees it. An absent directory is an empty set (nothing installed), not a failure, so None always means "unknown"."""
        root = "%s/repos" % lib.LICENSE_ROOT
        code, out = self.ssh_out(
            host, "if sudo test -d %(r)s; then sudo ls -1 %(r)s; fi" % {"r": root}
        )
        if code != 0:
            return None
        return {line.strip() for line in out.splitlines() if lib.is_repo_guid(line.strip())}

    def purge_failed_seed(self, before_blobs: set[str] | None) -> None:
        """A create that failed after issuance left a blob for a repo that no longer exists, and every later `renew` tries it (Rule T 9). Purge each new blob guid through the same proof-before-deletion script the removal step uses; a purge failure is reported, not asserted, because the create's own failure is already the finding. When either listing failed nothing is purged: an unknown baseline would hand every pre-existing blob on the host to the purge as if this create had left it."""
        o = self.o
        after = self.license_blob_guids(o.vm_ip)
        if before_blobs is None or after is None:
            self.capture(
                "licence blob listing failed on %s; nothing purged (baseline known: %s)"
                % (o.vm_ip, before_blobs is not None),
                "",
            )
            return
        orphans = sorted(after - before_blobs)
        if not orphans:
            return
        code, out = self.ssh_out(
            o.vm_ip, "bash -s", stdin=lib.purge_license_state_script(orphans, o.vm_renet)
        )
        self.capture(
            "purge the licence blobs the failed create left on %s (rc %d)" % (o.vm_ip, code), out
        )

    def seed_licensed_repo(self) -> None:
        """Leg a's issuance step on its own, for a basic fleet (Rule T 7): the repo is created on the machine's default datastore, no Ceph, against the gateway address the machine can reach (`setup_gateway_address`)."""
        d = self.d
        d.step("Seeding the licensed repo on %s (--seed-repo)" % self.o.vm_ip)
        before = self.status_guids(self.o.vm_ip)
        before_blobs = self.license_blob_guids(self.o.vm_ip)
        d.run([self.rdc, "repo", "create", REPO_NAME, "-m", MACHINE_NAME, "--size", "1G"])
        d.assert_exit(0, "a repo is created on the machine (issuance happens here)")
        if d.code != 0:
            self.purge_failed_seed(before_blobs)
            return
        self.seeded = True
        self.learn_repo_guid(before, "the create added exactly one repository to the machine")

    def remove_seeded_repo(self) -> None:
        """Delete the repo `--seed-repo` created and purge its licence state (Rule T 9), both asserted; a no-op when nothing was seeded or it is already gone."""
        d, o = self.d, self.o
        if not self.seeded or self.seed_removed:
            return
        d.step("Removing the seeded repo and its licence state")
        self.seed_removed = True
        d.run([self.rdc, "repo", "delete", REPO_NAME, "--now", "-y"])
        d.assert_exit(0, "the seeded repo is deleted")
        if not self.repo_guid:
            return
        code, out = self.ssh_out(
            o.vm_ip, "bash -s", stdin=lib.purge_license_state_script([self.repo_guid], o.vm_renet)
        )
        self.capture("purge the licence state of %s on %s" % (self.repo_guid, o.vm_ip), out)
        d.code = code
        d.assert_exit(0, "its licence state is purged once renet no longer lists it")

    def preflight_vms(self) -> None:
        """Which cluster is actually up, and therefore which legs can run."""
        d, o = self.d, self.o
        d.step("Preflight: ops VM availability")
        proc = subprocess.run(
            [self.rdc, "ops", "status", "-o", "json"],
            capture_output=True,
            text=True,
            env=d.probe_env(),
            check=False,
        )
        if proc.returncode != 0:
            log.error("Could not read ops status. Is renet built and libvirt reachable?")
            raise SystemExit(1)
        running = lib.running_ips(proc.stdout)
        d.note("running VMs: %s" % (" ".join(running) or "<none>"))
        if o.needs_vm() and o.vm_ip not in running:
            log.error("Worker VM %s is not running, and legs a-e need it." % o.vm_ip)
            log.error("Provision it first:  %s" % rdc_ops("up", "--basic"))
            log.error("Or run only the VM-less leg:  ./run.sh drill license --legs f")
            raise SystemExit(1)
        if o.enabled("b") and o.vm2_ip not in running:
            log.error(
                "Leg b (migration) needs a SECOND machine at %s, which is not running." % o.vm2_ip
            )
            log.error("Provision the full cluster:  %s" % rdc_ops("up"))
            raise SystemExit(1)
        # The Ceph VMs being up is necessary, not sufficient: `preflight_ceph` asks the workers, after the ssh preflight has proved the key.
        self.ceph_vms_running = ("%s.21" % o.net_base) in running
        if o.enabled("a") and not self.ceph_vms_running:
            log.error(
                "Leg a (datastore fork re-meters) needs Ceph, and %s.21 is not running."
                % o.net_base
            )
            log.error(
                "A local-backend datastore fork is refused by design, so this leg cannot be faked."
            )
            log.error("Provision the full cluster:  %s" % rdc_ops("up"))
            log.error("Or drop the leg:            ./run.sh drill license --legs b,c,d,e,f")
            raise SystemExit(1)
        if not self.ceph_vms_running:
            d.note("ceph available: no")

    def ceph_client_gap(self, host: str) -> str:
        """What `host` lacks to drive RBD ('' when nothing): the WORKER is the machine that runs `rbd map`, so it is the one to ask. HEALTH_OK and VM liveness are both silent about client distribution; on 2026-08-16 a worker whose `ceph-common` install was killed sat under a HEALTH_OK cluster and the suite died minutes later on "can't open ceph.conf"."""
        code, out = self.ssh_out(host, CEPH_CLIENT_PROBE)
        if code == vm_ssh.SSH_FAILED:
            return "ssh to it failed (exit %d), so its Ceph client could not be checked" % code
        if code != 0:
            return out.strip() or "the Ceph client probe exited %d" % code
        return ""

    def preflight_ceph(self) -> None:
        """Ceph is usable only where the workers carry `/etc/ceph/ceph.conf` and an `rbd` binary. Leg b ferries leg a's RBD datastore to the second worker, so that worker is asked too when leg b runs."""
        d, o = self.d, self.o
        if not o.needs_vm() or not self.ceph_vms_running:
            return
        d.step("Preflight: the Ceph client on the workers")
        workers = [o.vm_ip, *([o.vm2_ip] if o.enabled("b") else [])]
        gaps = [(host, self.ceph_client_gap(host)) for host in workers]
        gaps = [(host, gap) for host, gap in gaps if gap]
        self.ceph_available = not gaps
        if self.ceph_available:
            d.note("ceph available: yes (client on %s)" % " ".join(workers))
            return
        if o.enabled("a"):
            log.error("Leg a (datastore fork re-meters) needs the Ceph client on the workers,")
            log.error("and the Ceph VMs being up does not provide it:")
            for host, gap in gaps:
                log.error("    %s: %s" % (host, gap))
            log.error(
                "Provision Ceph with its client distribution (a stray PROVISION_CEPH_CLUSTER=false"
            )
            log.error("in a parent .env otherwise wins):")
            log.error("    PROVISION_CEPH_CLUSTER=1 VM_CEPH_NODES='21 22 23' %s" % rdc_ops("up"))
            log.error("Or drop the leg:            ./run.sh drill license --legs b,c,d,e,f")
            raise SystemExit(1)
        d.note("ceph available: no (%s)" % "; ".join("%s: %s" % (host, gap) for host, gap in gaps))

    # ------------------------------------------------------------------ setup

    def setup_sandbox(self) -> None:
        d = self.d
        d.step("Setup: isolated config directory")
        home = self.work / "xdg"
        (home / "rediacc").mkdir(parents=True, exist_ok=True)
        d.extra_env["XDG_CONFIG_HOME"] = str(home)
        d.extra_env["REDIACC_CONFIG"] = CONFIG_NAME
        # See the universe drill: unpinned, a drill measures the json surface while describing the human one.
        d.extra_env["REDIACC_DEFAULT_OUTPUT"] = "table"

    def setup_gateway_address(self) -> None:
        """Advertise the gateway at an address the MACHINES can reach, not just this workstation: a license blob's renewalUrl is stamped from the Host header of the request that issued it, so issuing over 127.0.0.1 hands every machine a URL pointing at itself and `renet license renew` on the VM fails with connection refused. The workstation's own address on the VM network is reachable from BOTH sides, and an API token binds to the first host it is used with. Leg f alone needs no VM, so it keeps the loopback default."""
        d, o = self.d, self.o
        if not o.needs_vm():
            return
        host = wire.bridge_host(o.net_base)
        if not host:
            log.error("No interface on the %s.0/24 VM network, so no address the" % o.net_base)
            log.error("machines could reach this gateway at. The ops bridge (renet<N>) is created")
            log.error("by %s; without it leg c cannot be honest about renewal." % rdc_ops("up"))
            raise SystemExit(1)
        d.host = host
        d.note("gateway advertised at %s (reachable from the VMs and from here)" % d.host)

    def setup_gateway(self) -> None:
        d = self.d
        if isinstance(d, LicenseDrill):
            d.gateway_extra = self.machine_legs.gateway_extra()
        if self.o.restart_gateway:
            d.restart_gateway()
        else:
            d.step("Reusing the running dev gateway (--no-restart)")
            if not d.gateway_alive():
                log.error("No healthy dev gateway. Start one: ./run.sh account dev")
                raise SystemExit(1)
            d.gateway_port_cached = d.gateway_port()
        self.server_url = d.server_url()
        d.note("account server: %s" % self.server_url)

    def setup_account(self) -> None:
        d = self.d
        d.step("Setup: dev subscription and API token")
        d.account_ensure_login(self.email, DRILL_PASSWORD)
        d.account_ensure_subscription(self.email, "PROFESSIONAL", START_LICENCES)
        self.jar = http.cookiejar.MozillaCookieJar(str(self.work / "cookies.txt"))
        if not d.account_session(self.email, DRILL_PASSWORD, self.jar):
            raise SystemExit(1)
        self.subscription_id = d.account_subscription_id(self.jar)
        self.api_token = d.account_mint_token(
            self.jar,
            self.subscription_id,
            "drill-license",
            ["license:read", "license:activate", "subscription:read", "backup:read"],
        )
        d.note("subscription %s" % self.subscription_id)
        # A separate root+elevated session for the admin edits legs d and e need.
        self.admin_jar = http.cookiejar.MozillaCookieJar(str(self.work / "admin-cookies.txt"))
        if not d.account_admin_session(self.email, DRILL_PASSWORD, self.admin_jar):
            raise SystemExit(1)

    def renet_binary(self) -> str:
        """The renet this drill deploys, named by path so no PATH lookup can swap it. Every build is the licensed one baking the account key (agent/plans/PLAN-production-key-only.md Design 6)."""
        return str(self.d.root / "private" / "renet" / "bin" / "renet")

    def verify_renet_key(self) -> None:
        """Prove the binaries bake an account key BEFORE deploying them. A keyless renet fails every leg with an error that reads like a licensing bug ("public key not configured"). All three binaries are read: the host one and both Linux ones `machine setup` may upload."""
        d = self.d
        d.step("Setup: the local renet build bakes the account key")
        renet_dir = d.root / "private" / "renet" / "bin"
        binaries = [
            self.renet_binary(),
            *(str(renet_dir / ("renet-linux-%s" % arch)) for arch in ("amd64", "arm64")),
        ]
        for binary in binaries:
            info = _go_buildinfo(binary)
            if not info:
                log.error("Cannot read build info from %s (missing or not a Go binary)." % binary)
                log.error("Build it: ./rdc.sh --version")
                raise SystemExit(1)
            if not renet_key_gate.parse_build_info(info).key:
                log.error("The renet at %s bakes no account public key, so every" % binary)
                log.error("validation fails. Rebuild: ./rdc.sh --version (after ./run.sh setup).")
                raise SystemExit(1)
        d.note("baked account key confirmed (%d binaries)" % len(binaries))

    def setup_config(self) -> None:
        d, o = self.d, self.o
        d.step("Setup: config, machines and auth login")
        self.cli(
            "config",
            "init",
            CONFIG_NAME,
            "--server",
            self.server_url,
            "--renet-path",
            self.renet_binary(),
        )
        # config init above was the first CLI invocation, so the build has happened by now; prove its key before machine setup deploys it.
        self.verify_renet_key()
        # Runs one command against the fresh config before anything else tunnels. It no longer repairs a missing E2E key: `config init` saves the key, and the CLI refuses, by name, a non-production server it holds no key for.
        self.cli("config", "current", "-o", "json")
        self.cli("config", "ssh", "set", "--key", o.ssh_key)
        # `--token -` reads the token from stdin, so it never enters argv (worklist #773eccc5).
        self.d.setup_run(
            [self.rdc, "auth", "login", "--token", "-", "--server", self.server_url],
            stdin_text=self.api_token,
        )
        # `rdc machine add` also writes an SSH alias into the user's real home (on WSL, into the WINDOWS home), which no sandbox here can contain: reported, unavoidable for a drill that must drive a registered machine.
        self.cli("machine", "add", MACHINE_NAME, "--ip", o.vm_ip, "--user", o.ssh_user)
        if o.enabled("b") or o.enabled("g"):
            self.cli("machine", "add", MACHINE2_NAME, "--ip", o.vm2_ip, "--user", o.ssh_user)
        # Setup steps, not assertions: as assertions they produced a cascade (the provisioning failure reported once, then the renet-on-PATH check failing too with empty streams). `setup_run` aborts on the FIRST failure with both streams printed.
        self.cli("machine", "setup", MACHINE_NAME, "--yes")
        d.setup_run(self.ssh_argv(o.vm_ip, "command -v %s" % o.vm_renet))
        d.note("renet provisioned on %s" % o.vm_ip)

    def teardown_hook(self) -> None:
        """Put the machines right after legs g to i (`license_machines.restore`), then restore anything the drill changed on the SUBSCRIPTION, because those edits outlive the work directory: a suspended subscription or a cap of 1 left behind makes the next run fail for a reason that has nothing to do with what it tests. A repo `--seed-repo` created and the run did not get to remove (`remove_seeded_repo`) is deleted here too, with its licence state, and a failure is a warning; so is what legs a and b made (`remove_datastore`). The VMs themselves are deliberately NOT torn down: they are the operator's."""
        self.machine_legs.restore()
        self.remove_datastore()
        if self.seeded and not self.seed_removed:
            # The run stopped before its own removal step; the fixture still goes, reported rather than asserted.
            self.seed_removed = True
            proc = subprocess.run(
                [self.rdc, "repo", "delete", REPO_NAME, "--now", "-y"],
                capture_output=True,
                text=True,
                env=self.d.cli_env(),
                check=False,
            )
            if proc.returncode != 0:
                log.warn("teardown: repo delete %s failed (exit %d)" % (REPO_NAME, proc.returncode))
            elif not self.repo_guid:
                log.warn(
                    "teardown: the seeded repo is deleted but its guid was never isolated, so its licence state was NOT purged; the blob stays on %s until `renet license` state is cleaned by hand"
                    % self.o.vm_ip
                )
            else:
                code, out = self.ssh_out(
                    self.o.vm_ip,
                    "bash -s",
                    stdin=lib.purge_license_state_script([self.repo_guid], self.o.vm_renet),
                )
                if code != 0:
                    log.warn(
                        "teardown: purging the licence state of %s failed: %s"
                        % (self.repo_guid, out.strip())
                    )
        if self.admin_jar is None or not self.subscription_id:
            return
        if self.subscription_lapsed or self.order_set:
            try:
                self.patch_subscription({"status": "active", "orderNewMachines": None})
            except OSError as exc:
                log.warn(
                    "teardown: restoring the subscription (status=active, no order numbers) failed: %s"
                    % exc
                )

    # ------------------------------------------------------------------ shared probes

    def repo_status(self, host: str, field: str) -> str:
        """One field of THIS run's repository's licence status (Rule T 8): the entry of `repository license-status` whose repositoryGuid is `repo_guid`, stdout only; empty when the guid is unknown or not listed. The bash took the first entry, which on a machine holding any other repository is a stranger's."""
        if not self.repo_guid:
            return ""
        entry = next(
            (e for e in self.status_entries(host) if e.get("repositoryGuid") == self.repo_guid), {}
        )
        return wire.jstr(entry.get(field, wire.MISSING))

    def meter_snapshot(self) -> str:
        """The subscription-side counters, as one line, so a leg can assert on the DELTA rather than on an absolute nobody can predict."""
        _, text = wire.http_call("GET", "%s/portal/subscription" % self.api_base(), jar=self.jar)
        parsed = wire.parse(text)
        used = wire.lookup(parsed, "repoLicenseIssuances.effectiveUsed")
        machines = wire.lookup(parsed, "machines.newMachines")
        return "%s:%s" % (_js_text(used), _js_text(machines))

    def license_status(self) -> str:
        return wire.http_call("GET", "%s/licenses/status" % self.api_base(), headers=self.bearer())[
            1
        ]

    def activate_repo_for(self, machine_id: str) -> str:
        """Issue a repo licence for a machine over raw HTTP and return the whole response."""
        body = {
            "machineId": machine_id,
            "repositoryGuid": str(uuid.uuid4()),
            "kind": "grand",
            "requestedSizeGb": 1,
            "purpose": "new",
        }
        return wire.http_call(
            "POST", "%s/licenses/activate-repo" % self.api_base(), wire.compact(body), self.bearer()
        )[1]

    def renew_blob_for(self, machine_id: str, activated: str) -> str:
        """Present an installed blob back to /licenses/renew as that machine would: the credential-less path leg c drives through renet, reached here over HTTP because the machine in question is synthetic."""
        license_blob = wire.lookup(wire.parse(activated), "license")
        body = wire.compact(
            {
                "license": None if license_blob is wire.MISSING else license_blob,
                "machineId": machine_id,
            }
        )
        return wire.http_call("POST", "%s/licenses/renew" % self.api_base(), body)[1]

    # ------------------------------------------------------------------ leg a

    def claimed_machine_ids(self) -> list[str]:
        """The machine ids this drill's subscription has an activation row for."""
        parsed = wire.parse(self.license_status())
        machines = wire.lookup(parsed, "machines.machines")
        if not isinstance(machines, list):
            return []
        return sorted(
            wire.jstr(m.get("machineId"))
            for m in machines
            if isinstance(m, dict) and m.get("machineId")
        )

    def assert_meter_baseline(self) -> None:
        """THE STARTING METER IS A PRECONDITION, NOT AN OBSERVATION. Each run mints its own user and subscription, so the meter starts empty by construction and the only way to hold more than the one machine under test is for that machine to have been counted under a SECOND id.
        That happened on 2026-10-01 (first run on a fresh Ceph fleet: activations 2, not 1; the account DB showed the repo's first issuance by 42e1cfb3..., the reissue a minute later by c99b905a..., the id `sudo renet machine-id` reports for the VM). Two causes were found and fixed at the root: renet's `GetMachineID` hashed the MAC of every non-blocklisted interface, so a transient veth/tap/bridge moved the id (it now counts only device-backed Ethernet with a permanent address, read from sysfs), and the CLI fell back to a NON-ROOT `renet machine-id`, which hashes without the root-only product_uuid (that fallback is gone and renet refuses the non-root read).
        Leg e counts the new machines from here, so the baseline is still asserted here, where the cause is in sight, and a mismatch names the foreign ids."""
        d, o = self.d, self.o
        _, own = self.ssh_out(o.vm_ip, "sudo %s machine-id" % o.vm_renet)
        own = own.strip()
        claimed = self.claimed_machine_ids()
        foreign = [m for m in claimed if m != own]
        if foreign:
            d.note("machine under test (sudo renet machine-id on %s): %s" % (o.vm_ip, own or "?"))
            for machine in claimed:
                d.note(
                    "  claimed on the subscription: %s%s"
                    % (machine, "" if machine == own else "   <-- FOREIGN")
                )
            d.note("a foreign id on a fresh subscription is the machine under test counted under")
            d.note("a second id (a renet older than the sysfs NIC filter, or a non-root read of")
            d.note(
                "`renet machine-id`), not a second machine; legs e and f assume exactly one here"
            )
        d.last_cmd = "GET /licenses/status (machines claimed before the fork)"
        d.assert_equal(
            own,
            ",".join(claimed),
            "the subscription's meter holds exactly this machine (no phantom claim)",
        )

    def leg_a_preclean(self) -> None:
        o = self.o
        hosts = [o.vm_ip]
        # Only when leg b is in play: the preflight proves VM2 is running for that leg and for no other, and an unreachable host here would abort the drill for a step that is pure hygiene.
        if o.enabled("b"):
            hosts.append(o.vm2_ip)
        for host in hosts:
            proc = subprocess.run(
                self.ssh_argv(host, "bash -s"),
                input=preclean_script(o.vm_renet),
                capture_output=True,
                text=True,
                check=False,
            )
            self.report_preclean(host, proc.returncode, proc.stderr)

    def report_preclean(self, host: str, code: int, stderr: str) -> None:
        """A pre-clean that did not finish clean is said out loud, with renet's own words, BEFORE the `datastore create` it would otherwise break with a bare "already exists". It stays a warning, not an assertion: the pre-clean is hygiene, and the step it guards asserts on its own."""
        if code == 0:
            return
        log.warn(
            "leg a pre-clean on %s did not finish clean (exit %d); what it could not remove may fail the datastore create below:"
            % (host, code)
        )
        for line in stderr.strip().splitlines() or ["<no stderr; ssh itself may have failed>"]:
            log.warn("  %s" % line)

    def datastore_entry(self, name: str, host: str = "") -> dict:
        _, out = self.ssh_out(
            host or self.o.vm_ip, "sudo %s datastore list --json" % self.o.vm_renet
        )
        parsed = wire.parse(out)
        if isinstance(parsed, list):
            for entry in parsed:
                if isinstance(entry, dict) and entry.get("name") == name:
                    return entry
        return {}

    def fork_status(self, mount: str) -> str:
        _, out = self.ssh_out(
            self.o.vm_ip,
            "sudo %s repository license-status --datastore %s --output json"
            % (self.o.vm_renet, mount),
        )
        parsed = wire.parse(out)
        first = parsed[0] if isinstance(parsed, list) and parsed else {}
        return wire.jstr(first.get("status")) if isinstance(first, dict) else ""

    def leg_a_fork_remeters(self) -> None:
        d, o = self.d, self.o
        d.step("Leg a: a forked datastore needs its own licence and counts no further setup")
        self.leg_a_preclean()

        # From here on something may exist, a create that fails half way included.
        self.datastore_made = True
        # The ops provisioner creates pool rediacc_rbd_pool, not the rbd default.
        d.run(
            [
                self.rdc,
                "datastore",
                "create",
                DATASTORE_NAME,
                "-m",
                MACHINE_NAME,
                "--size",
                "10G",
                "--backend",
                "rbd",
                "--pool",
                "rediacc_rbd_pool",
            ]
        )
        # The preflight catches the common case from here, but it cannot evaluate the CLI's ancestry check on an override that IS set. If the CLI refuses, report the precondition rather than a bare assertion failure.
        if "blocked in agent mode" in d.stderr_text():
            self.datastore_made = False
            self.agent_override_blocked_message(
                ["REDIACC_ALLOW_CLUSTER_OPS=*  (rejected by the CLI's ancestry check)"]
            )
            raise SystemExit(1)
        d.assert_exit(0, "a Ceph-backed datastore is created")

        # A newly created datastore is DETACHED by design; attach before use.
        d.run([self.rdc, "datastore", "attach", DATASTORE_NAME, "--to", MACHINE_NAME])
        d.assert_exit(0, "the datastore is attached to the machine")

        # Exactly ONE placement flag: --machine (docker, default datastore) XOR --datastore (named datastore).
        existing = self.status_guids(o.vm_ip)
        d.run(
            [
                self.rdc,
                "repo",
                "create",
                REPO_NAME,
                "--datastore",
                DATASTORE_NAME,
                "--size",
                "1G",
                "--debug",
            ]
        )
        d.assert_exit(0, "a repo is created inside it (issuance happens here)")
        self.learn_repo_guid(existing, "the create added exactly one repository to the machine")

        parent_status = self.repo_status(o.vm_ip, "status")
        parent_ds = self.repo_status(o.vm_ip, "datastoreId")
        d.last_cmd = "renet repository license-status --all-datastores (parent)"
        d.assert_equal("valid", parent_status, "the parent repo's licence is valid")
        d.assert_not_equal("", parent_ds, "and it is scoped to a real datastoreId")
        self.datastore_ids = [parent_ds]

        self.assert_meter_baseline()
        before = self.meter_snapshot()

        d.run(
            [
                self.rdc,
                "datastore",
                "fork",
                DATASTORE_NAME,
                "--tag",
                FORK_TAG,
                "--attach-to",
                MACHINE_NAME,
                "--writes",
                "local",
            ]
        )
        d.assert_exit(0, "the datastore is forked")

        entry = self.datastore_entry("%s:%s" % (DATASTORE_NAME, FORK_TAG))
        fork_ds = wire.jstr(entry.get("datastoreId"))
        self.datastore_ids.append(fork_ds)
        d.last_cmd = "renet datastore list --json"
        d.assert_not_equal(
            parent_ds,
            fork_ds,
            "the clone carries a NEWLY minted datastoreId (fork time is the stamp point)",
        )

        # The fork's mount is NOT /mnt/rediacc-ds/<name>:<tag>: renet mounts a fork at <parent>-<tag> (hyphen). Read the real path from the registry rather than deriving it; a wrong path makes license-status answer [] and every status read after it an empty string.
        fork_mount = wire.jstr(entry.get("mountPath"))
        status = self.fork_status(fork_mount)
        d.last_cmd = "renet repository license-status (fork)"
        d.assert_equal(
            "missing", status, "the repo inside the clone reads 'missing' under the new scope (S8b)"
        )

        d.run([self.rdc, "plan", "refresh", "-m", MACHINE_NAME])
        d.assert_exit(0, "a refresh reissues for the new scope")

        status = self.fork_status(fork_mount)
        d.last_cmd = "renet repository license-status (fork, after reissue)"
        d.assert_equal("valid", status, "the fork's own licence is now valid (S8c)")

        d.assert_equal(
            "valid",
            self.repo_status(o.vm_ip, "status"),
            "and the PARENT's licence is still valid (S8d: the fork did not steal it)",
        )

        self.assert_fork_counts_nothing(before)

    def assert_fork_counts_nothing(self, before: str) -> None:
        """The setups count one per (app, machine) a month (`claimRepoLicenseIssuanceSlot` in private/account), and a datastore fork keeps the app's guid and its machine, so its licence is a second paper for a setup already counted. Machines are counted, not copies. THE CONTROL: a new app on the same machine moves the setups by exactly one and the machines by none; without it a counter that stands still would pass. That app is a row of this run's own subscription and nothing on any machine, so there is nothing to clean up."""
        d = self.d
        after = self.meter_snapshot()
        d.last_cmd = "GET /portal/subscription (setups:new machines, after the fork's licence)"
        d.assert_equal(before, after, "the copy's licence counts no further setup and no machine")
        machine_ids = self.claimed_machine_ids()
        if len(machine_ids) != 1:
            d.last_cmd = "GET /licenses/status (machines claimed after the fork)"
            d.assert_equal("one machine", ", ".join(machine_ids), "control: only this machine")
            return
        self.activate_repo_for(machine_ids[0])
        setups, _, machines = before.partition(":")
        want = "%d:%s" % (int(setups) + 1, machines) if setups.isdigit() else "a number of setups"
        d.last_cmd = "GET /portal/subscription (after a new app on the same machine)"
        d.assert_equal(
            want,
            self.meter_snapshot(),
            "control: a new app on the same machine counts exactly one setup and no machine",
        )

    def remove_datastore(self) -> list[str]:
        """Remove what legs a and b made on both machines; the answer names what is still there. The datastore comes home first, since only the machine that made the app has its container unit. A machine that holds the datastore goes before one that only remembers it: the first removes the image, the second its record."""
        o, d = self.o, self.d
        if not self.datastore_made:
            return []
        self.datastore_made = False
        hosts = [o.vm_ip, o.vm2_ip] if o.enabled("b") else [o.vm_ip]
        held = {h: self.datastore_entry(DATASTORE_NAME, h).get("state") for h in hosts}
        if held[o.vm_ip] != "attached" and any(held.values()):
            attach = [self.rdc, "datastore", "attach", DATASTORE_NAME, "--to", MACHINE_NAME]
            proc = subprocess.run(
                attach, capture_output=True, text=True, env=d.cli_env(), check=False
            )
            if proc.returncode != 0:
                log.warn("the datastore did not come home (exit %d)" % proc.returncode)
            held = {h: self.datastore_entry(DATASTORE_NAME, h).get("state") for h in hosts}
        script = cleanup_script(
            o.vm_renet, self.repo_guid, [i for i in self.datastore_ids if lib.is_repo_guid(i)]
        )
        left = []
        for host in sorted(hosts, key=lambda h: held[h] != "attached"):
            proc = subprocess.run(
                self.ssh_argv(host, "bash -s"),
                input=script,
                capture_output=True,
                text=True,
                check=False,
            )
            if proc.returncode != 0:
                left.append("the drill's datastore on %s" % host)
                log.error("LEFT BEHIND: %s (exit %d)" % (left[-1], proc.returncode))
                for line in proc.stderr.strip().splitlines() or ["<no stderr; ssh itself failed>"]:
                    log.error("  %s" % line)
        return left

    def clear_datastore(self) -> None:
        """`remove_datastore` at the end of a run that got there, as an assertion."""
        if not self.datastore_made:
            return
        self.d.step("Removing the datastore, its fork and the app in it")
        left = ", ".join(self.remove_datastore())
        self.d.last_cmd = "the cleanup script on every machine legs a and b used"
        self.d.assert_equal("", left, "everything legs a and b made is gone")

    # ------------------------------------------------------------------ leg b

    def leg_b_migration_does_not_remeter(self) -> None:
        """WHAT "MIGRATION" MEANS HERE. A repo-level `repo migrate` is a backup_push of the repo IMAGE: the licence blobs stay behind and the peer vault gives the target its DEFAULT datastore, so the repo lands in a different scope by construction and re-metering there is correct. The claim 02-licensing-design.md §2 makes is about DATASTORE migration, "same datastore, new node: identity travels with the datastore", and the verb for that is `datastore attach --to <other machine>`. The descriptor rides inside the image, so its identity arrives unchanged and nothing re-mints.

        The assertion is EQUALITY OF THE ID, not "the licence still validates": a PRE-IDENTITY datastore gets a fresh id minted on its first read-write plain attach, every repo inside re-scopes and reissues, and "still validates" would sail through that silent re-meter. The relocation is undone at the end because legs c-e read the machine this drill set up."""
        d, o = self.d, self.o
        d.step("Leg b: relocating the datastore keeps its identity")
        # A datastore with a mounted repo inside refuses to detach, and the relocation detaches implicitly, so the repo comes down first. Setup for the claim, not part of it.
        d.setup_run([self.rdc, "repo", "down", REPO_NAME, "--unmount"])

        before_ds = self.repo_status(o.vm_ip, "datastoreId")
        before_meter = self.meter_snapshot()
        d.last_cmd = "renet repository license-status --all-datastores on %s" % o.vm_ip
        d.assert_not_equal("", before_ds, "the datastore has an identity to travel with")

        d.run([self.rdc, "datastore", "attach", DATASTORE_NAME, "--to", MACHINE2_NAME])
        d.assert_exit(0, "the datastore relocates to the second machine")

        after_ds = self.repo_status(o.vm2_ip, "datastoreId")
        d.last_cmd = "renet repository license-status --all-datastores on %s" % o.vm2_ip
        d.assert_equal(
            before_ds,
            after_ds,
            "the datastoreId travelled with the descriptor: no datastore re-mint",
        )

        after_meter = self.meter_snapshot()
        d.last_cmd = "GET /portal/subscription (meter after the relocation)"
        d.assert_equal(
            before_meter,
            after_meter,
            "and the subscription's meter did not move (%s): no re-metering" % before_meter,
        )

        # Put it back where legs c-e (and the next run's leg a preclean) expect it.
        d.run([self.rdc, "datastore", "attach", DATASTORE_NAME, "--to", MACHINE_NAME])
        d.assert_exit(0, "the datastore relocates back to the first machine")

        # The DETACHED relocation is a different code path: with nothing holding the datastore there is no current holder to ferry its registry row from, so the CLI has to remember who held it last. Both halves are exercised because only the pair proves it.
        d.run([self.rdc, "datastore", "detach", DATASTORE_NAME])
        d.assert_exit(0, "the datastore detaches, holding no machine at all")

        d.run([self.rdc, "datastore", "attach", DATASTORE_NAME, "--to", MACHINE2_NAME])
        d.assert_exit(
            0, "a DETACHED datastore still attaches elsewhere (ferried from its last holder)"
        )

        after_ds = self.repo_status(o.vm2_ip, "datastoreId")
        d.last_cmd = (
            "renet repository license-status --all-datastores on %s (after the detached move)"
            % o.vm2_ip
        )
        d.assert_equal(
            before_ds,
            after_ds,
            "and it arrives with the same identity: a detached move re-meters nothing either",
        )

        d.run([self.rdc, "datastore", "attach", DATASTORE_NAME, "--to", MACHINE_NAME])
        d.assert_exit(0, "the datastore comes home again")

    # ------------------------------------------------------------------ leg c

    def installed_blobs(self) -> list[str]:
        """The paths of this run's repository's installed blobs (Rule T 8): `<store>/repos/<guid>/*.json` and `<store>/datastores/*/repos/<guid>/*.json`, never any other repository's."""
        if not self.repo_guid:
            return []
        if not lib.is_repo_guid(self.repo_guid):
            # A guid that is not one would be spliced into a remote `find`; an empty answer here would read as "no blobs", so it is refused by name.
            raise RuntimeError(
                "installed_blobs: repo guid %r is not a repository guid" % self.repo_guid
            )
        _, out = self.ssh_out(
            self.o.vm_ip,
            "sudo find %s -type f -name '*.json' -path '*/repos/%s/*'"
            % (lib.LICENSE_ROOT, self.repo_guid),
        )
        return sorted(line.strip() for line in out.splitlines() if line.strip())

    def installed_payload(self, path: str) -> dict:
        """The decoded payload of the blob at `path`; empty when it cannot be read or decoded."""
        _, out = self.ssh_out(self.o.vm_ip, "sudo cat '%s'" % path)
        payload = wire.lookup(wire.parse(out), "payload")
        if not isinstance(payload, str):
            return {}
        try:
            decoded = json.loads(base64.b64decode(payload).decode())
        except (ValueError, UnicodeDecodeError):
            return {}
        return decoded if isinstance(decoded, dict) else {}

    def mine(self, results: object) -> list[dict]:
        """This run's repository's entries among renewal results (Rule T 8)."""
        if not isinstance(results, list) or not self.repo_guid:
            return []
        return [
            r for r in results if isinstance(r, dict) and r.get("repositoryGuid") == self.repo_guid
        ]

    def note_others(self, results: object) -> None:
        """The outcomes of every OTHER blob the renewal touched, said once so a machine full of stale blobs is visible without deciding the leg."""
        if not isinstance(results, list):
            return
        others: dict[str, int] = {}
        for r in results:
            if isinstance(r, dict) and r.get("repositoryGuid") != self.repo_guid:
                key = wire.jstr(r.get("outcome"))
                others[key] = others.get(key, 0) + 1
        if others:
            self.d.note(
                "other licences on the machine also answered (not this run's, not asserted): %s"
                % ", ".join("%s=%d" % kv for kv in sorted(others.items()))
            )

    def leg_c_credentialless_renewal(self) -> None:
        d, o = self.d, self.o
        d.step("Leg c: renewal driven only by the installed blob")
        # The blob is the credential AND the address book. If it carries no renewalUrl, or the machine cannot reach the one it carries, renewal cannot work: a finding about the deployment, asserted rather than worked around.
        paths = self.installed_blobs()
        d.last_cmd = "sudo find %s -path '*/repos/%s/*' on %s" % (
            lib.LICENSE_ROOT,
            self.repo_guid or "<no guid>",
            o.vm_ip,
        )
        d.assert_equal(
            "1",
            str(len(paths)),
            "this run's repository has exactly one installed blob (%s)"
            % (", ".join(paths) or "none"),
        )
        payload = self.installed_payload(paths[0]) if len(paths) == 1 else {}
        d.last_cmd = "read the installed blob %s on %s" % (paths[0] if paths else "<none>", o.vm_ip)
        d.assert_equal(
            self.subscription_id or "<no subscription>",
            wire.jstr(payload.get("subscriptionId", "")),
            "and it was issued to THIS run's subscription",
        )
        url = wire.jstr(payload.get("renewalUrl", ""))
        d.assert_not_equal(
            "", url, "the installed blob carries a renewalUrl (%s)" % (url or "none")
        )

        health = url.removesuffix("/licenses/renew")
        self.ssh_run(
            o.vm_ip,
            "curl -sf -m 5 -o /dev/null '%s/health' || curl -sf -m 5 -o /dev/null '%s'"
            % (health, url),
        )
        d.assert_exit(0, "the machine can reach that URL (a localhost baseUrl would fail here)")

        self.ssh_run(o.vm_ip, NO_CONFIG_PROBE)
        d.assert_exit(0, "the machine holds no rdc config and no account token (no file)")

        self.ssh_run(o.vm_ip, "sudo %s license renew --force --output json" % o.vm_renet)
        d.assert_exit(0, "renet license renew exits 0")
        results = self.stdout_field("results")
        self.note_others(results)
        mine = self.mine(results)
        self.av(_result_any(mine, "outcome", "renewed"), True, "this run's licence was renewed")
        self.av(
            bool(mine) and _result_none(mine, "outcome", "error"),
            True,
            "and its renewal did not error",
        )

        seq = renewed_sequence(mine)
        d.assert_not_equal("0", str(seq), "the renewed blob carries a fresh sequence (%d)" % seq)

    # ------------------------------------------------------------------ leg d

    def leg_d_refusal_on_lapse(self) -> None:
        d, o = self.d, self.o
        d.step("Leg d: renewal refuses, by name, once the subscription has lapsed")
        # A plan that ran out. A stop is another thing: it has a form of its own, with a reason and a mail.
        # This leg runs on the VM fleet only and was not run since `suspended` became `expired` here (2026-12-29). The server's half, that the renewal of an expired plan is refused as SUBSCRIPTION_LAPSED, is held by private/account/tests/integration/license-renew.test.ts ("refuses a lapsed subscription"), and the patch itself by leg k of the backup drill.
        self.patch_subscription({"status": "expired"})
        self.subscription_lapsed = True
        d.note("subscription expired")

        self.ssh_run(o.vm_ip, "sudo %s license renew --force --output json" % o.vm_renet)
        d.assert_exit(0, "renew still exits 0: one dead repo must not stop every other backup")
        mine = self.mine(self.stdout_field("results"))
        self.av(
            _result_any(mine, "outcome", "refused"),
            True,
            "the refusal is reported per repository",
        )
        self.av(
            _result_any(mine, "code", "SUBSCRIPTION_LAPSED"),
            True,
            "and carries the exact refusal code, not a generic failure",
        )

        self.patch_subscription({"status": "active"})
        self.subscription_lapsed = False
        d.note("subscription restored to active")

    # ------------------------------------------------------------------ leg e

    def new_machines(self) -> int:
        """How many machines of the subscription are in their first days, as the account server counts them."""
        count = wire.lookup(wire.parse(self.license_status()), "machines.newMachines")
        return count if isinstance(count, int) else -1

    def leg_e_new_machines_at_once(self) -> None:
        """A drill cannot wait the 7 days after which a machine counts, so the machines over the plan are proven against the server's clock in private/account/tests/integration/license-machines.test.ts. What a real run can reach is the number of NEW machines at once. An order names it here (`orderNewMachines`), one above what the run already uses, so the next machine is the last that fits. The machines are activated over raw HTTP: the claim under test is the count, not renet."""
        d, o = self.d, self.o
        d.step(
            "Leg e: a further new machine is refused, renewals are not, and giving one back frees its place"
        )
        before = self.new_machines()
        limit = before + 1
        self.patch_subscription({"orderNewMachines": limit})
        self.order_set = True
        d.note("the order allows %d new machines at once; %d in use" % (limit, before))

        second, third = secrets.token_hex(32), secrets.token_hex(32)
        activated = self.activate_repo_for(second)
        d.last_cmd = "POST /licenses/activate-repo (the last new machine that fits)"
        d.assert_equal(
            "string",
            wire.typeof(wire.lookup(wire.parse(activated), "license.payload")),
            "the last new machine that fits gets its licence",
        )

        self.capture("POST /licenses/activate-repo (one more)", self.activate_repo_for(third))
        self.aj("code", "NEW_MACHINES_REACHED", "one more new machine is refused, by name")
        d.last_cmd = "GET /licenses/status (after the refusal)"
        self.av(
            third in self.claimed_machine_ids(), False, "and the refused machine is not recorded"
        )

        self.ssh_run(o.vm_ip, "sudo %s license renew --force --output json" % o.vm_renet)
        d.assert_exit(0, "renew exits 0 while no new machine fits")
        self.av(
            _result_any(self.mine(self.stdout_field("results")), "outcome", "renewed"),
            True,
            "renewal SUCCEEDS: a machine that runs is never refused for the count",
        )
        self.capture(
            "POST /licenses/renew (the last new machine)", self.renew_blob_for(second, activated)
        )
        d.assert_equal(
            "string",
            wire.typeof(self.stdout_field("license.payload")),
            "the newest machine renews as well",
        )

        self.capture(
            "POST /licenses/machines/:id/remove (by the login that added it)",
            wire.http_call(
                "POST",
                "%s/licenses/machines/%s/remove" % (self.api_base(), second),
                "{}",
                self.bearer(),
            )[1],
        )
        self.aj("newMachines", before, "giving a new machine back frees its place at once")
        again = self.activate_repo_for(third)
        d.last_cmd = "POST /licenses/activate-repo (after the place is free)"
        d.assert_equal(
            "string",
            wire.typeof(wire.lookup(wire.parse(again), "license.payload")),
            "and the refused machine now gets its licence",
        )

        self.patch_subscription({"orderNewMachines": None})
        self.order_set = False

    # ------------------------------------------------------------------ leg f

    def leg_f_dto_boundary(self) -> None:
        """The response airlock used to strip chainHash and delegationCert from every licence response, and every existing assertion about those fields ran at the SERVICE layer, where the airlock does not exist. So this leg reads the raw HTTP body, and ships a planted-strip control so that a pass cannot come from a check that is incapable of failing."""
        d = self.d
        d.step("Leg f: chainHash and delegationCert survive the HTTP boundary")
        machine_id = secrets.token_hex(32)
        body = self.activate_repo_for(machine_id)
        self.capture("POST /licenses/activate-repo (raw HTTP)", body)

        # The signed blob is nested under `license` in the activate-repo response.
        self.at_stdout("license.payload", "string", "the response carries a payload")
        self.at_stdout("license.signature", "string", "and a signature")
        self.at_stdout(
            "license.chainHash",
            "string",
            "and chainHash SURVIVES the response airlock (this is the field it used to strip)",
        )

        # Planted-strip control: the same assertion against a body with the field removed must report it missing. Without this, "chainHash is a string" could be passing because the check never looks.
        # A refusal body (`{"error": ...}`) or a non-JSON one has no `license` to strip; the three assertions above already reported it as a failure, so the control degrades to an empty object instead of crashing the drill with a raw traceback.
        parsed_body = wire.parse(body)
        stripped = parsed_body if isinstance(parsed_body, dict) else {}
        if isinstance(stripped.get("license"), dict):
            stripped["license"].pop("chainHash", None)
            stripped["license"].pop("delegationCert", None)
        (self.work / "stripped.json").write_text(wire.compact(stripped))
        stripped_type = wire.typeof(wire.lookup(stripped, "license.chainHash"))
        d.last_cmd = "planted-strip control"
        d.assert_equal(
            "undefined",
            stripped_type,
            "planted-strip control: with chainHash removed the same check sees it gone",
        )

        cert_type = wire.typeof(self.stdout_field("license.delegationCert"))
        if cert_type == "undefined":
            d.note("this account server is not a delegated (on-premise) deployment, so it")
            d.note("attaches no delegationCert. The chainHash half of the boundary is proven")
            d.note("above; to prove the delegationCert half, point the drill at a server")
            d.note("started from src/entry/on-premise.ts with DELEGATION_CERT_PATH set.")
            d.last_cmd = "POST /licenses/activate-repo (non-delegated server)"
            d.assert_equal(
                "undefined",
                cert_type,
                "non-delegated server: no delegationCert to strip (delegated half NOT covered)",
            )
        else:
            d.last_cmd = "POST /licenses/activate-repo (delegated server)"
            d.assert_equal(
                "string",
                cert_type,
                "delegationCert SURVIVES the response airlock on a delegated deployment",
            )

    def at_stdout(self, path: str, expected_type: str, desc: str) -> None:
        self.d.assert_equal(expected_type, wire.typeof(self.stdout_field(path)), desc)

    # ------------------------------------------------------------------ main

    def run_all(self) -> int:
        o, d = self.o, self.d
        self.announce_cost()
        d.selftest_probe()
        if d.selftest:
            self.setup_sandbox()
            d.note("selftest mode: stopping before any VM or server work")
            return d.summary()

        # Preflight BEFORE the sandbox exports: preflight_vms runs `rdc ops status`, a full CLI invocation, and the CLI auto-creates the config named by REDIACC_CONFIG on startup. With the export in place first, that auto-creation races the later `config init` and it dies with "already exists" (found live 2026-08-04).
        self.preflight_tools()
        self.preflight_vms()
        self.preflight_ssh()
        self.preflight_ceph()
        self.preflight_agent_overrides()
        self.machine_legs.preflight()
        # The fleet lock after the read-only preflights and before the first VM write: `machine setup` uploads renet to the worker that vm:check, the e2e-local setup and `./rdc.sh ops` also drive. The preflights stay outside it, so a refusal there never waits on a running vm:check.
        if o.needs_vm() and not d.hold_fleet("legs %s on %s" % (o.legs, o.vm_ip)):
            return 1
        # A wait for a running vm:check can span minutes in which it rebuilt or stopped VMs, so the preflights above would describe a fleet that is gone. After a real wait the VM, ssh and ceph facts are read again, still before the first VM write.
        if o.needs_vm() and d.fleet_waited >= FLEET_REWAIT_S:
            d.note("waited %ds for the fleet; re-checking the VM preflights" % int(d.fleet_waited))
            self.preflight_vms()
            self.preflight_ssh()
            self.preflight_ceph()
        self.setup_sandbox()
        self.setup_gateway_address()
        self.setup_gateway()
        self.setup_account()

        if o.needs_vm():
            self.setup_config()
            self.ensure_repo_present()

        for leg, fn in (
            ("a", self.leg_a_fork_remeters),
            ("b", self.leg_b_migration_does_not_remeter),
            ("c", self.leg_c_credentialless_renewal),
            ("d", self.leg_d_refusal_on_lapse),
            ("e", self.leg_e_new_machines_at_once),
            ("f", self.leg_f_dto_boundary),
        ):
            if o.enabled(leg):
                fn()
        self.machine_legs.run()
        self.remove_seeded_repo()
        self.clear_datastore()
        return d.summary()


def _agent_session() -> bool:
    """True when any agent-mode marker is set (the five the bash tested)."""
    return bool(
        os.environ.get("REDIACC_AGENT")
        or os.environ.get("CLAUDECODE")
        or os.environ.get("GEMINI_CLI")
        or os.environ.get("COPILOT_CLI")
        or os.environ.get("CURSOR_TRACE_ID")
    )


def _js_text(value: object) -> str:
    """String concatenation of a parsed-JSON value the way JavaScript prints it (`undefined` for an absent field)."""
    if value is wire.MISSING:
        return "undefined"
    return "null" if value is None else wire.jstr(value)


def main(argv: list[str]) -> int:
    selftest, keep_work, rest = lib.parse_common_args(argv)
    opts = Options()
    code = parse_args(rest, opts)
    if code is not None:
        return code
    drill = LicenseDrill("license", selftest=selftest, keep_work=keep_work)
    # This drill targets only the disposable local ops VMs, so a renet built from a dirty private/renet tree may be uploaded to them.
    drill.extra_env["REDIACC_ALLOW_DIRTY_RENET"] = "1"
    drill.init()
    license_drill = License(drill, opts)
    rc = 1
    try:
        rc = license_drill.run_all()
    except SystemExit as exc:
        rc = int(exc.code) if isinstance(exc.code, int) else 1
        if rc != 0:
            drill.abort("the drill stopped before its assertions finished (exit %d)" % rc)
    except (lib.GatewayError, OSError) as exc:
        log.error(str(exc))
        rc = drill.abort("the drill stopped before its assertions finished: %s" % exc)
    finally:
        with contextlib.suppress(Exception):
            license_drill.teardown_hook()
        drill.teardown()
    return rc


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

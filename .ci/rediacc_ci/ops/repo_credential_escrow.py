"""Keep a copy of the disk keys of hostinger's apps in the operator's own Bitwarden vault (agent/plans/PLAN-hostinger-to-bench.md Design 6, box L4).

    ./run.sh escrow                  compare, ask once, write what is new or changed, read it back
    ./run.sh escrow --check          compare only
    ./run.sh escrow status --names   which apps are newer than the last copy; no key and no vault, an agent may run it

THE TWO SIDES. The config side is every tag of every repository the rdc config `eu-bench` places on `hostinger`, directly or through a local datastore anchored there. The other side is one existing item of the Bitwarden vault, reached through the `bw` CLI: one hidden custom field per key, named `rediacc key <repository>:<tag> (since <date>)`, its value `guid=<GUID> key=<credential>`.

A PERSON RUNS IT, NEVER AN AGENT. The CLI refuses to show an agent a repository credential: `config field get --reveal` (packages/cli/src/commands/config/field.ts `checkFieldReveal`), `config edit --dump --reveal` and `config show --reveal` all refuse, and no override exists. Every verb that reads credentials takes the same stand, before anything is read: an agent marker in this process or in any ancestor refuses, by the rule of packages/cli/src/utils/agent-guard.ts `isAgentEnvironment`. The config reader asks that very function again in its own process. A command an agent session starts carries the marker, a line typed at the prompt of that session included, so the tool runs in a separate terminal window. A stdin that is not a terminal is refused too.

THE READ. `config field get --reveal` prints to a terminal only, and this tool never prints a credential, so the reader child (READER, run by tsx) loads the config through the CLI's own config service, which unseals and pulls it as any command does, and hands the one machine's records to this process over a pipe. It appends a `reveal_granted` row to the config audit log naming the pointers read.

FIELDS ARE ONLY EVER ADDED. A changed key becomes a new field with its own date, the newest date is the key in use, and the older field stays as the history. No field is renamed, rewritten or removed, for a reason beyond history: a Bitwarden client that finds a hidden field gone or changed under its name pushes the old value into the item's password history, which holds five entries, so the operator's own old passwords would fall out (libs/common/src/vault/services/cipher.service.ts `updateModelfromExistingCipher`, `adjustPasswordHistoryLength`, read at cli-v2026.8.0). For the same reason an item in which two hidden fields share a name and differ in value is refused.

THE REST OF THE ITEM stays as it was. The item is fetched again right before the edit and must equal the first reading, and the read-back after the edit must equal it too, the added fields and the revision date aside. The edit carries the revision date that was read, so the server refuses it when another device saved the item in between (CipherService.cs `ValidateCipherLastKnownRevisionDate`).

NO KEY LEAVES THIS PROCESS except to `bw edit item`, on its stdin. The vault's session stays in memory and in the environment of the `bw` children. What a `bw` child wrote is never shown: a known failure is named in a sentence of this tool, any other one as unknown. The output of a config reader that failed is withheld whole. Keys are compared by a BLAKE2b digest keyed with random bytes made for the run, and no digest is printed.

THE VAULT is unlocked with `bw unlock --raw` on the terminal when it is locked, and locked again at the end, after an error, Ctrl-C or a closed window as well. One that was open in this shell before (BW_SESSION) stays open.

THE LOCAL FILE `rediacc-escrow/state.json` in the config home holds the id of the chosen item, and the names and the minute of the last good copy.

Exit 0 when Bitwarden holds every key of the config (or, for `status --names`, no app is newer than the copy), 1 on a refusal, a failure or a difference, 2 on a usage error. A kept key the config no longer has is named and is no difference.
"""

from __future__ import annotations

import argparse
import base64
import contextlib
import hashlib
import hmac
import json
import os
import pathlib
import re
import secrets
import select
import signal
import subprocess
import sys
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Any

from rediacc_ci import log, paths

if TYPE_CHECKING:
    from collections.abc import Callable, Iterator, Mapping

CONFIG = "eu-bench"
MACHINE = "hostinger"
FIELDS = ("repositoryGuid", "credential")
MASK = "<redacted>"

# How the entry is looked for the first time; the chosen item's id is remembered.
SEARCH_WORDS = ("hpanel", "hostinger")
PREFIX = "rediacc key "
FIELD_NAME = re.compile(
    r"rediacc key (?P<tag>.+) \(since (?P<day>\d{4}-\d\d-\d\d)(?: no (?P<no>\d+))?\)"
)
FIELD_VALUE = re.compile(r"guid=(?P<guid>\S+) key=(?P<key>.+)")
HIDDEN = 1

# The server's limits, all counted after encryption: CipherFieldModel.cs (name 1000, value 5000) and CipherRequestModel.cs (`Data`, the only bound on an item as a whole). No limit on the number of fields is documented.
NAME_LIMIT = 1000
VALUE_LIMIT = 5000
ITEM_LIMIT = 500_000
# Room for a cipher format longer than the present one.
CIPHER_MARGIN = 100

UNLOCK_TRIES = 3
BW_TIMEOUT = 180
# BW_* switches change what `bw` prints and returns; only the place of its data is taken over from the shell.
BW_KEPT = ("BITWARDENCLI_APPDATA_DIR",)
STOP_SIGNALS = (signal.SIGINT, signal.SIGTERM, signal.SIGHUP)

# packages/cli/src/utils/agent-environment.ts AGENT_ENV_VARS and CURSOR_TRACE_ID.
AGENT_MARKERS = ("REDIACC_AGENT", "CLAUDECODE", "GEMINI_CLI", "COPILOT_CLI")
AGENT_TRACE = "CURSOR_TRACE_ID"
MAX_WALK_DEPTH = 64
# An inherited selection must not point the reader at another server or config.
DROPPED = ("RDC_DEV", "REDIACC_CONFIG", "REDIACC_TOKEN", "REDIACC_ACCOUNT_SERVER")

AGENT_REFUSAL = (
    "refused: this tool reads repository credentials, which the CLI never shows an agent, "
    "so a person runs it in a terminal window that no agent session started"
)

# argv: <repository root> <machine>. One JSON line on stdout: the records, or `error` with an error class name and never a message. placedOn mirrors packages/cli/src/commands/config-import-machine.ts.
READER = r"""
(async () => {
  const [root, machine] = process.argv.slice(-2);
  const { pathToFileURL } = await import('node:url');
  const load = (rel) => import(pathToFileURL(`${root}/packages/cli/src/${rel}`).href);
  const answer = (value) => new Promise((done) => process.stdout.write(`\n${JSON.stringify(value)}\n`, done));
  try {
    const { isAgentEnvironment } = await load('utils/agent-guard.ts');
    if (isAgentEnvironment()) {
      await answer({ error: 'agent' });
      process.exit(3);
    }
    const { configService } = await load('services/config/config-resources.ts');
    const { auditLog } = await load('services/core/audit-log.ts');
    const config = await configService.getCurrent();
    const resources = config?.resources ?? {};
    const placedOn = (family) => {
      const placement = family.placement;
      if (!placement) return false;
      if ('machine' in placement) return placement.machine === machine;
      const backend = resources.datastores?.[placement.datastore]?.backend;
      return backend?.kind === 'local' && backend.machine === machine;
    };
    const records = {};
    const unplaced = [];
    const pointers = [];
    for (const [name, family] of Object.entries(resources.repositories ?? {})) {
      if (!family.placement) unplaced.push(name);
      if (!placedOn(family)) continue;
      for (const [tag, record] of Object.entries(family.tags ?? {})) {
        records[`${name}:${tag}`] = {
          repositoryGuid: record.repositoryGuid,
          credential: record.credential,
        };
        pointers.push(`/resources/repositories/${name}/tags/${tag}/credential`);
      }
    }
    const base = process.env.XDG_CONFIG_HOME ?? `${process.env.HOME ?? ''}/.config`;
    auditLog(`${base}/rediacc`, {
      command: 'repo_credential_escrow',
      paths: pointers,
      outcome: 'reveal_granted',
      configId: config?.id,
      configVersion: config?.version,
    });
    await answer({ records, unplaced });
    process.exit(0);
  } catch (error) {
    await answer({ error: error instanceof Error ? error.constructor.name : 'unknown' });
    process.exit(1);
  }
})();
"""


class EscrowError(Exception):
    """A refusal or failure; the message carries names and counts only, and the run exits 1."""


class ItemNotFoundError(EscrowError):
    """The vault has no item with the remembered id."""


Entries = dict[str, dict[str, str]]
Item = dict[str, Any]


@dataclass(frozen=True)
class ConfigSide:
    entries: Entries
    # Tags with no credential in the config: nothing to keep for them.
    bare: list[str] = field(default_factory=list)
    # Repositories the config places nowhere, which may or may not live on the machine.
    unplaced: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class Kept:
    """What an item holds of this tool's fields."""

    # The newest key of each tag. A tag whose newest field cannot be read is in `versions` only.
    entries: Entries
    # Every tag's newest (day, number).
    versions: dict[str, tuple[str, int]]
    older: int
    # Field names that carry the prefix and are not readable, by name or by value.
    unreadable: list[str]


@dataclass(frozen=True)
class Diff:
    missing: list[str]
    stale: list[str]
    extra: list[str]
    # The stale ones whose repositoryGuid differs: another repository now has that name.
    replaced: list[str]


@dataclass(frozen=True)
class Seams:
    """What touches the outside; the tests replace each one."""

    env: Mapping[str, str]
    agent: Callable[[], bool]
    terminal: Callable[[], bool]
    read_config: Callable[[], ConfigSide]
    read_names: Callable[[], list[str]]
    ask: Callable[[str], str]
    now: Callable[[], datetime]
    state: pathlib.Path
    bw: tuple[str, ...] = ("bw",)


def _marked(env: Mapping[str, str]) -> bool:
    return any(env.get(name) == "1" for name in AGENT_MARKERS) or bool(env.get(AGENT_TRACE))


def _owner(process: pathlib.Path) -> int | None:
    """The uid that owns a `/proc/<pid>` directory, or None when it cannot be told."""
    try:
        return process.stat().st_uid
    except OSError:
        return None


def _user_manager(process: pathlib.Path, parent: int) -> bool:
    """Whether PROCESS is the `systemd --user` of the desktop session: started by pid 1, by its name and its command line."""
    try:
        name = (process / "comm").read_text(encoding="utf-8", errors="replace").strip()
        argv = (process / "cmdline").read_bytes().split(b"\0")
    except OSError:
        return False
    return parent == 1 and name == "systemd" and argv[1:2] == [b"--user"]


def _transient_unit(process: pathlib.Path, transient: pathlib.Path) -> bool:
    """Whether PROCESS runs in a service `systemd-run` made, or in a unit that cannot be told. Such a command does not carry the environment of the session that started it.

    systemd keeps the file of every such unit in TRANSIENT, whatever name the caller chose. A scope is left out: its command stays a child of the session that made it, so the walk has met that session already, and a window of a desktop is mostly a scope of its own.

    WHAT THIS CANNOT DO. A process of the same user can pose as a person if it sets out to: it can delete that file, or type into an open window. The check keeps an agent session from running the tool as it runs any other command. What holds beyond it is that no verb prints a key and that the vault asks a person for the password.
    """
    try:
        path = (process / "cgroup").read_text(encoding="utf-8", errors="replace").strip()
        made = {one.name for one in transient.iterdir()}
    except OSError:
        return True
    unit = path.rsplit("/", 1)[-1]
    return not unit or (unit.endswith(".service") and unit in made)


def _units_folder() -> pathlib.Path:
    """Where the user's systemd keeps the units made at run time."""
    return pathlib.Path("/run/user/%d/systemd/transient" % os.getuid())


def is_agent(
    env: Mapping[str, str],
    proc_root: str = "/proc",
    pid: int | None = None,
    transient: pathlib.Path | None = None,
) -> bool:
    """True when ENV or the exec-time environment of this process or an ancestor carries an agent marker (packages/cli/src/utils/process-ancestry.ts), or when the ancestry cannot be followed to its top.

    Stricter than the CLI's walk, which ends at the first process it cannot read: this tool reads every credential at once. The environment of a root process (`sshd`, `login`, `sudo`) is closed to it, so the walk goes on past it by `stat`, which every user may read: root needs no tool to read these credentials. The user's own `systemd --user` is closed as well and stands above every terminal window of a desktop, so it counts as known, unless what it started is a `systemd-run` service. Any other closed environment, or a `stat` that cannot be read, leaves an ancestor unknown, and unknown is refused.
    """
    if _marked(env):
        return True
    current = os.getpid() if pid is None else pid
    units = transient or _units_folder()
    below: pathlib.Path | None = None
    for _ in range(MAX_WALK_DEPTH):
        if current <= 1:
            return False
        base = pathlib.Path(proc_root) / str(current)
        try:
            stat = (base / "stat").read_text(encoding="utf-8", errors="replace")
            parent = int(stat[stat.rindex(")") + 2 :].split()[1])
        except (OSError, ValueError, IndexError):
            return True
        try:
            raw = (base / "environ").read_bytes().decode("utf-8", "replace")
        except OSError:
            desktop = (
                below is not None
                and _user_manager(base, parent)
                and not _transient_unit(below, units)
            )
            if _owner(base) != 0 and not desktop:
                return True
            raw = ""
        if _marked(dict(item.split("=", 1) for item in raw.split("\0") if "=" in item)):
            return True
        below, current = base, parent
    return True


def redact(text: str, values: list[str]) -> str:
    """TEXT with every value, and its JSON-escaped form, replaced. The longest go first, so a value inside another leaves no remainder."""
    forms = {form for v in values if v for form in (v, json.dumps(v)[1:-1])}
    for form in sorted(forms, key=len, reverse=True):
        text = text.replace(form, MASK)
    return text


def _cli_env(env: Mapping[str, str]) -> dict[str, str]:
    """ENV for a child that reads the config: no other config selected, and nothing of the vault."""
    return {k: v for k, v in env.items() if k not in DROPPED and not k.startswith("BW_")}


def parse_config_side(answer: object) -> ConfigSide:
    """The reader's answer as a ConfigSide; EscrowError when it is not one."""
    records = answer.get("records") if isinstance(answer, dict) else None
    if not isinstance(answer, dict) or not isinstance(records, dict):
        raise EscrowError("the config reader gave no usable answer")
    entries: Entries = {}
    bare: list[str] = []
    for name, record in records.items():
        guid = record.get("repositoryGuid") if isinstance(record, dict) else None
        credential = record.get("credential") if isinstance(record, dict) else None
        if not isinstance(guid, str) or not guid:
            raise EscrowError("the config holds no repositoryGuid for %s" % name)
        if isinstance(credential, str) and credential:
            entries[name] = {"repositoryGuid": guid, "credential": credential}
        else:
            bare.append(name)
    return ConfigSide(entries, sorted(bare), sorted(str(n) for n in answer.get("unplaced") or []))


def read_config(
    env: Mapping[str, str],
    root: pathlib.Path | None = None,
    argv0: tuple[str, ...] | None = None,
) -> ConfigSide:
    """The config side, through the READER child."""
    root = paths.repo_root() if root is None else root
    tsx = argv0 or (str(paths.repo_root() / "node_modules" / ".bin" / "tsx"),)
    child = _cli_env(env)
    child["REDIACC_CONFIG"] = CONFIG
    try:
        proc = subprocess.run(
            [*tsx, "-e", READER, str(root), MACHINE],
            env=child,
            cwd=str(root),
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            check=False,
        )
    except OSError as exc:
        raise EscrowError("cannot run the config reader: %s" % type(exc).__name__) from None
    lines = proc.stdout.strip().splitlines()
    try:
        answer = json.loads(lines[-1]) if lines else None
    except ValueError:
        answer = None
    if proc.returncode != 0:
        reason = answer.get("error") if isinstance(answer, dict) else None
        if reason == "agent":
            raise EscrowError(AGENT_REFUSAL)
        raise EscrowError(
            "reading the %s config failed (exit %d, %s); its output is withheld because it may "
            "quote a credential. `./rdc.sh --config %s config current` shows whether the config opens"
            % (CONFIG, proc.returncode, reason or "no answer", CONFIG)
        )
    side = parse_config_side(answer)
    # A pull that fell back to the local copy says so on stderr, and that matters here.
    shown = redact(proc.stderr, [e["credential"] for e in side.entries.values()]).strip()
    if shown:
        print(shown, file=sys.stderr)
    return side


def placed_names(answer: object) -> list[str]:
    """`<repository>:<tag>` of every tag on the machine, from what `config field get --pointer /resources -o json` shows without `--reveal`. The placement rule is READER's."""
    data = answer.get("data") if isinstance(answer, dict) else None
    resources = data.get("value") if isinstance(data, dict) else None
    if not isinstance(resources, dict):
        raise EscrowError("the %s config gave no usable list of apps" % CONFIG)
    datastores = resources.get("datastores") or {}

    def placed(placement: dict[str, str]) -> bool:
        if "machine" in placement:
            return placement["machine"] == MACHINE
        backend = datastores.get(placement.get("datastore"), {}).get("backend") or {}
        return backend.get("kind") == "local" and backend.get("machine") == MACHINE

    return sorted(
        "%s:%s" % (name, tag)
        for name, family in (resources.get("repositories") or {}).items()
        if placed(family.get("placement") or {})
        for tag in family.get("tags") or {}
    )


def read_names(env: Mapping[str, str], argv0: tuple[str, ...] | None = None) -> list[str]:
    """The machine's tags by name, read the way any session may."""
    rdc = argv0 or (str(paths.repo_root() / "rdc.sh"),)
    argv = [*rdc, "--config", CONFIG, "config", "field", "get", "--pointer", "/resources"]
    try:
        proc = subprocess.run(
            [*argv, "-o", "json"],
            env=_cli_env(env),
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            check=False,
        )
        answer = json.loads(proc.stdout) if proc.returncode == 0 else None
    except (OSError, ValueError):
        answer = None
    if answer is None:
        raise EscrowError(
            "the app names could not be read; `./rdc.sh --config %s config current` shows whether "
            "the config opens" % CONFIG
        )
    return placed_names(answer)


# The vault.


def _bw_reason(stderr: str) -> str:
    """Why a `bw` child failed, in this tool's words. Its own words are never shown, since they may quote the item."""
    text = stderr.lower()
    for marks, reason in (
        (
            ("out of date",),
            "the entry was changed on another device meanwhile, nothing was written",
        ),
        (("maximum encrypted value length",), "a value is too long for Bitwarden"),
        (("vault is locked",), "the vault is locked"),
        (("not logged in",), "nobody is logged in; `bw login` does that"),
        (
            ("fetch failed", "enotfound", "econn", "etimedout", "eai_again", "network"),
            "Bitwarden's server cannot be reached",
        ),
    ):
        if any(mark in text for mark in marks):
            return reason
    return "it gave no reason this tool knows; its output is withheld because it may quote a key"


def _held_off(_number: int, _frame: object) -> None:
    """A stop signal that this process passes over. Not SIG_IGN: an ignored signal stays ignored across exec, and `bw lock` could then be ended by its time limit only."""


class Vault:
    """The `bw` CLI. The session key lives in this object and in the environment of its children."""

    def __init__(self, env: Mapping[str, str], bw: tuple[str, ...]) -> None:
        self._bw = bw
        self._session = env.get("BW_SESSION", "")
        self._env = {k: v for k, v in env.items() if not k.startswith("BW_") or k in BW_KEPT}

    def _child_env(self) -> dict[str, str]:
        return {**self._env, "BW_SESSION": self._session} if self._session else dict(self._env)

    def _run(
        self,
        *args: str,
        stdin: str | None = None,
        own_group: bool = False,
        timeout: float | None = None,
    ) -> subprocess.CompletedProcess[str]:
        timeout = BW_TIMEOUT if timeout is None else timeout
        try:
            return subprocess.run(
                [*self._bw, "--nointeraction", *args],
                env=self._child_env(),
                input="" if stdin is None else stdin,
                capture_output=True,
                text=True,
                check=False,
                timeout=timeout,
                start_new_session=own_group,
            )
        except subprocess.TimeoutExpired:
            raise EscrowError("`bw %s` gave no answer in %d s" % (args[0], timeout)) from None
        except OSError as exc:
            raise EscrowError(
                "the Bitwarden CLI `bw` cannot be started: %s" % type(exc).__name__
            ) from None

    def _json(self, what: str, *args: str) -> Any:
        proc = self._run(*args)
        if proc.returncode != 0:
            if "not found" in proc.stderr.lower():
                raise ItemNotFoundError("%s failed: not found" % what)
            raise EscrowError("%s failed: %s" % (what, _bw_reason(proc.stderr)))
        try:
            return json.loads(proc.stdout)
        except ValueError:
            raise EscrowError("%s failed: `bw` gave no JSON" % what) from None

    @contextlib.contextmanager
    def opened(self) -> Iterator[None]:
        """The vault open for the block, and as it was before after it."""
        doc = self._json("asking for the state of the vault", "status")
        status = doc.get("status") if isinstance(doc, dict) else None
        if status == "unlocked":
            yield
            return
        if status != "locked":
            raise EscrowError("nobody is logged in to Bitwarden here; `bw login` does that")
        done = False
        try:
            self._unlock()
            yield
            done = True
        finally:
            locked = self._lock()
            if locked:
                log.info("Bitwarden is locked again")
            else:
                log.error("the vault could NOT be locked again; `bw lock` does it by hand")
        if done and not locked:
            raise EscrowError("the run itself ended well")

    def _unlock(self) -> None:
        log.step("Bitwarden is locked; `bw` asks for the master password:")
        for _ in range(UNLOCK_TRIES):
            # stdin and stderr stay the terminal, where `bw` asks; stdout is the session key.
            try:
                proc = subprocess.run(
                    [*self._bw, "unlock", "--raw"],
                    env=self._child_env(),
                    stdout=subprocess.PIPE,
                    text=True,
                    check=False,
                )
            except OSError as exc:
                raise EscrowError(
                    "the Bitwarden CLI `bw` cannot be started: %s" % type(exc).__name__
                ) from None
            if proc.returncode == 0 and proc.stdout.strip():
                self._session = proc.stdout.strip()
                return
            log.warn("Bitwarden did not open")
        raise EscrowError("the vault stayed locked after %d tries" % UNLOCK_TRIES)

    def _lock(self) -> bool:
        """Lock, True when it worked, with the stop signals held off: the child sits in its own session, so a second Ctrl-C does not reach it."""
        before: dict[signal.Signals, Any] = {}
        held = False
        while not held:
            # A signal that lands before it is held off must not skip the lock.
            with contextlib.suppress(KeyboardInterrupt):
                for number in STOP_SIGNALS:
                    before.setdefault(number, signal.getsignal(number))
                    signal.signal(number, _held_off)
                held = True
        try:
            return self._run("lock", own_group=True).returncode == 0
        except EscrowError:
            return False
        finally:
            self._session = ""
            for number, handler in before.items():
                signal.signal(number, handler)

    def sync(self) -> None:
        proc = self._run("sync")
        if proc.returncode != 0:
            raise EscrowError(
                "fetching the vault's latest state failed: %s" % _bw_reason(proc.stderr)
            )

    def search(self, word: str, *, trash: bool = False) -> list[Item]:
        """The entries that hold WORD in the name, the user name, the host of an address or the notes; `bw` does not look into fields. Without `trash` the trash and the archive are left out."""
        where = ("--trash",) if trash else ()
        found = self._json("searching the vault", "list", "items", "--search", word, *where)
        if not isinstance(found, list):
            raise EscrowError("searching the vault failed: `bw` gave no list")
        return found

    def item(self, item_id: str) -> Item:
        doc = self._json("reading the entry", "get", "item", item_id)
        if not isinstance(doc, dict) or doc.get("id") != item_id:
            raise EscrowError("reading the entry failed: `bw` gave another item")
        return doc

    def _write(self, item: Item, *args: str) -> str:
        # The form `bw encode` makes. ASCII JSON, so no character is changed on the way.
        body = base64.b64encode(json.dumps(item).encode("ascii")).decode("ascii")
        proc = self._run(*args, stdin=body)
        if proc.returncode != 0:
            raise EscrowError("writing the entry failed: %s" % _bw_reason(proc.stderr))
        return proc.stdout

    def edit(self, item: Item) -> None:
        self._write(item, "edit", "item", item["id"])

    def create(self, item: Item) -> str:
        """Make ITEM and return its id."""
        try:
            made = json.loads(self._write(item, "create", "item"))["id"]
        except (ValueError, TypeError, KeyError):
            made = None
        if not isinstance(made, str) or not made:
            raise EscrowError("the entry was made, but `bw` did not say which one it is")
        return made


# The local file.


def state_path(env: Mapping[str, str]) -> pathlib.Path:
    # Not in `rediacc/`, where every JSON file is a config.
    base = env.get("XDG_CONFIG_HOME") or os.path.join(env.get("HOME", ""), ".config")
    return pathlib.Path(base) / "rediacc-escrow" / "state.json"


def load_state(path: pathlib.Path) -> dict[str, Any]:
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return doc if isinstance(doc, dict) else {}


def save_state(path: pathlib.Path, **values: Any) -> None:
    """Merge VALUES into the file: ids, names and times only."""
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    fresh = path.with_suffix(".new")
    fresh.write_text(json.dumps({**load_state(path), **values}, indent=2) + "\n", encoding="utf-8")
    fresh.chmod(0o600)
    fresh.replace(path)


# The item.


def _fields(item: Item) -> list[dict[str, Any]]:
    return item.get("fields") or []


def parse_item(item: Item) -> Kept:
    """This tool's fields of ITEM: hidden ones whose name carries the prefix."""
    found: dict[str, dict[tuple[str, int], dict[str, str] | None]] = {}
    unreadable: list[str] = []
    for one in _fields(item):
        name = one.get("name") or ""
        if one.get("type") != HIDDEN or not name.startswith(PREFIX):
            continue
        parts = FIELD_NAME.fullmatch(name)
        value = FIELD_VALUE.fullmatch(one.get("value") or "")
        if not parts or not value:
            unreadable.append(name)
        if parts:
            version = (parts["day"], int(parts["no"] or 1))
            entry = {"repositoryGuid": value["guid"], "credential": value["key"]} if value else None
            found.setdefault(parts["tag"], {})[version] = entry
    versions = {tag: max(rows) for tag, rows in found.items()}
    entries = {tag: entry for tag, rows in found.items() if (entry := rows[versions[tag]])}
    older = sum(len(rows) for rows in found.values()) - len(found)
    return Kept(entries, versions, older, sorted(unreadable))


def _field_name(tag: str, day: str, number: int) -> str:
    return "%s%s (since %s%s)" % (PREFIX, tag, day, "" if number == 1 else " no %d" % number)


def with_keys(item: Item, entries: Entries, kept: Kept, tags: list[str], today: str) -> Item:
    """ITEM with one field more for each of TAGS, each newer than what the item holds of that tag."""
    taken = {one.get("name") for one in _fields(item)}
    added = []
    for tag in tags:
        day, number = today, 1
        if tag in kept.versions and kept.versions[tag] >= (today, 1):
            day, number = kept.versions[tag]
            number += 1
        while _field_name(tag, day, number) in taken:
            number += 1
        entry = entries[tag]
        value = "guid=%s key=%s" % (entry["repositoryGuid"], entry["credential"])
        name = _field_name(tag, day, number)
        added.append({"name": name, "value": value, "type": HIDDEN, "linkedId": None})
    return {**item, "fields": [*_fields(item), *added]}


def cipher_length(text: str) -> int:
    """The length of TEXT as Bitwarden stores it: `2.<iv>|<AES-CBC>|<MAC>` in base64, and a margin."""
    padded = (len(text.encode("utf-8", "surrogatepass")) // 16 + 1) * 16
    return 2 + 24 + 1 + (padded + 2) // 3 * 4 + 1 + 44 + CIPHER_MARGIN


def _stored_length(value: object) -> int:
    if isinstance(value, dict):
        return sum(len(key) + 4 + _stored_length(part) for key, part in value.items())
    if isinstance(value, list):
        return sum(1 + _stored_length(part) for part in value)
    return cipher_length(value) if isinstance(value, str) else 6


def check_limits(item: Item) -> None:
    """Refuse before the edit what the server would refuse, or might."""
    for one in _fields(item):
        name = one.get("name") or ""
        if not name.startswith(PREFIX):
            continue
        for text, limit in ((name, NAME_LIMIT), (one.get("value") or "", VALUE_LIMIT)):
            if cipher_length(text) > limit:
                raise EscrowError(
                    "refused: `%s` is too long for a Bitwarden field (%d characters after "
                    "encryption); nothing was written" % (_printable(name), limit)
                )
    size = _stored_length(item)
    if size > ITEM_LIMIT:
        raise EscrowError(
            "refused: the entry would grow to about %d characters and Bitwarden's bound for one "
            "item is %d; nothing was written. A second entry is needed" % (size, ITEM_LIMIT)
        )


def check_item(item: Item) -> None:
    """Refuse an item an edit would change beyond the added fields."""
    if item.get("deletedDate"):
        raise EscrowError("refused: the entry is in Bitwarden's trash")
    if item.get("archivedDate"):
        raise EscrowError(
            "refused: the entry is in Bitwarden's archive, and an edit may move it out"
        )
    hidden = [f for f in _fields(item) if f.get("type") == HIDDEN and f.get("name")]
    if any(one.get("value") is None and one["name"].startswith(PREFIX) for one in hidden):
        raise EscrowError("refused: this account may not see the hidden fields of the entry")
    first: dict[str, Any] = {}
    for one in hidden:
        if one.get("value") and first.setdefault(one["name"], one["value"]) != one["value"]:
            raise EscrowError(
                "refused: two hidden fields of the entry have the same name and different values, "
                "and with every edit Bitwarden would push old passwords out of the entry's "
                "history; one of the two needs another name"
            )


def _bare(value: object) -> object:
    """VALUE without its absent parts: `bw` leaves a key out in one answer and gives null in the next."""
    if isinstance(value, dict):
        rows = {key: _bare(part) for key, part in value.items()}
        return {key: part for key, part in rows.items() if part not in (None, [], {})}
    return [_bare(part) for part in value] if isinstance(value, list) else value


def _differing_keys(before: Item, after: Item) -> list[str]:
    """The top-level keys of the item that differ."""
    return sorted(
        key
        for key in before.keys() | after.keys()
        if _bare({key: before.get(key)}) != _bare({key: after.get(key)})
    )


def compare(config: Entries, stored: Entries, key: bytes | None = None) -> Diff:
    """Which names differ. Digests are keyed with fresh random bytes and never leave this function."""
    key = secrets.token_bytes(32) if key is None else key

    def digest(entry: dict[str, str]) -> bytes:
        body = json.dumps([entry[k] for k in FIELDS]).encode("utf-8")
        return hashlib.blake2b(body, key=key).digest()

    stale = [
        name
        for name in sorted(config.keys() & stored.keys())
        if not hmac.compare_digest(digest(config[name]), digest(stored[name]))
    ]
    return Diff(
        missing=sorted(config.keys() - stored.keys()),
        stale=stale,
        extra=sorted(stored.keys() - config.keys()),
        replaced=[n for n in stale if config[n]["repositoryGuid"] != stored[n]["repositoryGuid"]],
    )


# The screen.


def _printable(text: str) -> str:
    return "".join(c if c.isprintable() else "?" for c in text)


def _say(text: str) -> None:
    print(text, flush=True)


def _names(label: str, names: list[str]) -> None:
    listed = " (%s)" % ", ".join(_printable(n) for n in names) if names else ""
    _say("%s: %d%s" % (label, len(names), listed))


def choose_item(vault: Vault, seams: Seams) -> Item:
    """The entry the keys go to: the remembered one, else the only match, else the one picked by number."""
    known = load_state(seams.state).get("item")
    if isinstance(known, str) and known:
        try:
            return vault.item(known)
        except ItemNotFoundError:
            log.warn("the entry used last time is gone from Bitwarden")
    words: tuple[str, ...] = SEARCH_WORDS
    while True:
        found = {one["id"]: one for word in words for one in vault.search(word)}
        items = sorted(found.values(), key=lambda one: str(one.get("name")).lower())
        if len(items) == 1 and words == SEARCH_WORDS:
            break
        if items:
            _say("Bitwarden entries that match:")
            for number, one in enumerate(items, 1):
                _say("  %d  %s" % (number, _printable(str(one.get("name")))))
        else:
            _say("No Bitwarden entry matches %s." % " or ".join(_printable(w) for w in words))
        answer = seams.ask("Number of the entry, or a part of its name (Enter stops): ").strip()
        if not answer:
            raise EscrowError("no entry was chosen, nothing was written")
        if answer.isdecimal() and 1 <= int(answer) <= len(items):
            items = [items[int(answer) - 1]]
            break
        words = (answer,)
    save_state(seams.state, item=items[0]["id"])
    return vault.item(items[0]["id"])


def _report(side: ConfigSide, item: Item, kept: Kept, diff: Diff) -> None:
    _say('Bitwarden entry: "%s"' % _printable(str(item.get("name"))))
    if item.get("organizationId"):
        _say("NOTE: this entry belongs to an organization, whose members may see the keys")
    _say("keys in the config %s for %s: %d" % (CONFIG, MACHINE, len(side.entries)))
    current = len(side.entries) - len(diff.missing) - len(diff.stale)
    _say("of these in Bitwarden and equal: %d" % current)
    _names("new", diff.missing)
    _names("changed", diff.stale)
    if diff.replaced:
        _names("changed because another app has the name now", diff.replaced)
    if diff.extra:
        _names("in Bitwarden, no longer in the config, kept", diff.extra)
    if kept.older:
        _say("older keys kept as history: %d" % kept.older)
    if kept.unreadable:
        _names("fields that cannot be read, left alone", kept.unreadable)
    if side.bare:
        _names("apps without a key in the config", side.bare)
    if side.unplaced:
        _names("apps the config places on no machine, not covered", side.unplaced)


def _checked_config(side: ConfigSide) -> ConfigSide:
    if not side.entries:
        raise EscrowError("refused: the %s config holds no key for %s" % (CONFIG, MACHINE))
    odd = [
        tag
        for tag, entry in sorted(side.entries.items())
        if not entry["credential"].isprintable()
        or entry["credential"] != entry["credential"].strip()
        or not FIELD_NAME.fullmatch(_field_name(tag, "2000-01-01", 1))
        or not re.fullmatch(r"\S+", entry["repositoryGuid"])
    ]
    if odd:
        raise EscrowError("refused: not storable in one line: %s" % _printable(", ".join(odd)))
    return side


def _record(seams: Seams, side: ConfigSide) -> None:
    at = seams.now().strftime("%Y-%m-%dT%H:%MZ")
    # An app without a key is known as well: the copy has nothing to keep for it, so it is not newer than the copy.
    save_state(seams.state, copied_at=at, names=sorted([*side.entries, *side.bare]))


def _copy(vault: Vault, seams: Seams, side: ConfigSide, check: bool) -> int:
    log.step("Fetching the vault's latest state")
    vault.sync()
    item = choose_item(vault, seams)
    check_item(item)
    kept = parse_item(item)
    diff = compare(side.entries, kept.entries)
    _report(side, item, kept, diff)
    tags = sorted([*diff.missing, *diff.stale])
    if not tags:
        log.info("Bitwarden holds every key of the config (%d), all equal" % len(side.entries))
        if not check:
            _record(seams, side)
        return 0
    if check:
        log.warn("Bitwarden is behind the config; `./run.sh escrow` writes the difference")
        return 1
    wanted = with_keys(item, side.entries, kept, tags, seams.now().strftime("%Y-%m-%d"))
    check_limits(wanted)
    question = "Write %d new and %d changed into this entry? [y/N] "
    if seams.ask(question % (len(diff.missing), len(diff.stale))).strip().lower() not in (
        "y",
        "yes",
    ):
        log.warn("nothing was written")
        return 1
    vault.sync()
    if _differing_keys(item, vault.item(item["id"])):
        raise EscrowError(
            "the entry was changed in Bitwarden meanwhile, nothing was written; "
            "`./run.sh escrow` starts again from the new state"
        )
    log.step("Writing")
    try:
        vault.edit(wanted)
    except EscrowError as exc:
        raise EscrowError(
            "%s\n`./run.sh escrow --check` says what stands there now" % exc
        ) from None
    log.step("Reading the entry back")
    vault.sync()
    after = vault.item(item["id"])
    now = parse_item(after)
    left = compare(side.entries, now.entries)
    if left.missing or left.stale:
        raise EscrowError(
            "the read-back differs from what was written: %d missing, %d different"
            % (len(left.missing), len(left.stale))
        )
    odd = [key for key in _differing_keys(wanted, after) if key != "revisionDate"]
    if odd:
        raise EscrowError(
            "every key is in Bitwarden, but these parts of the entry differ from before: %s"
            % _printable(", ".join(odd))
        )
    _record(seams, side)
    log.info(
        "Bitwarden now holds every key of the config (%d), read back and equal; older or "
        "no longer used ones kept: %d" % (len(side.entries), now.older + len(left.extra))
    )
    return 0


def _run_copy(seams: Seams, check: bool) -> int:
    if seams.agent():
        raise EscrowError(AGENT_REFUSAL)
    if not seams.terminal():
        raise EscrowError("refused: stdin is not a terminal, and a person runs this tool")
    log.step("Reading the disk keys of %s's apps from the config %s" % (MACHINE, CONFIG))
    side = _checked_config(seams.read_config())
    vault = Vault(seams.env, seams.bw)
    with vault.opened():
        return _copy(vault, seams, side, check)


def _status_names(seams: Seams) -> int:
    """Names against the names of the last good copy. A key changed under an old name does not show here."""
    state = load_state(seams.state)
    names = seams.read_names()
    _say("apps of %s in the config %s: %d" % (MACHINE, CONFIG, len(names)))
    if not state.get("copied_at"):
        _say("last copy to Bitwarden: never on this machine")
        log.warn("the operator runs `./run.sh escrow` in a terminal window of their own")
        return 1
    _say("last copy to Bitwarden: %s" % state["copied_at"])
    newer = sorted(set(names) - set(state.get("names") or []))
    _names("newer than that copy", newer)
    if newer:
        log.warn("the operator runs `./run.sh escrow` in a terminal window of their own")
        return 1
    return 0


def _ask(question: str) -> str:
    """One line from the terminal, "" at its end. `input()` waits in a read that a signal breaks off only once it has begun: a stop that lands between the question and that read was noted and then waited for an answer, with the vault open. The wait here also ends on the byte that every signal leaves in a pipe, before or during it."""
    print(question, end="", flush=True)
    before = -1
    woken, wake = os.pipe()
    try:
        os.set_blocking(wake, False)
        before = signal.set_wakeup_fd(wake, warn_on_full_buffer=False)
        # A stop from before that line left no byte, and Python has not acted on it yet. This call does, and changes no mask.
        signal.pthread_sigmask(signal.SIG_BLOCK, ())
        while sys.stdin not in select.select([sys.stdin, woken], [], [])[0]:
            os.read(woken, 512)
        return sys.stdin.readline().rstrip("\n")
    finally:
        signal.set_wakeup_fd(before)
        os.close(woken)
        os.close(wake)


def default_seams(env: Mapping[str, str]) -> Seams:
    return Seams(
        env=env,
        agent=lambda: is_agent(env),
        terminal=sys.stdin.isatty,
        read_config=lambda: read_config(env),
        read_names=lambda: read_names(env),
        ask=_ask,
        now=lambda: datetime.now(UTC),
        state=state_path(env),
    )


def _stop(_number: int, _frame: object) -> None:
    """The first stop ends the run; a second one on the way out must not break off the locking of the vault. `main` puts the handlers back."""
    for number in STOP_SIGNALS:
        signal.signal(number, _held_off)
    raise KeyboardInterrupt


def main(argv: list[str], seams: Seams | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="./run.sh escrow",
        description="Copy the disk keys of hostinger's apps into the operator's Bitwarden vault.",
    )
    parser.add_argument("--check", action="store_true", help="compare only, write nothing")
    verbs = parser.add_subparsers(dest="verb")
    status = verbs.add_parser("status", help="what the last copy covers; reads no key")
    status.add_argument("--names", action="store_true", required=True, help="compare by name")
    args = parser.parse_args(argv)
    if args.check and args.verb:
        parser.error("--check and status do not go together")
    seams = default_seams(os.environ) if seams is None else seams
    before = {number: signal.signal(number, _stop) for number in STOP_SIGNALS}
    try:
        return _status_names(seams) if args.verb else _run_copy(seams, args.check)
    except EscrowError as exc:
        for line in str(exc).splitlines():
            log.error(line)
        return 1
    except KeyboardInterrupt:
        log.error("stopped; `./run.sh escrow --check` says what stands in Bitwarden now")
        return 1
    finally:
        for number, handler in before.items():
            signal.signal(number, handler)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

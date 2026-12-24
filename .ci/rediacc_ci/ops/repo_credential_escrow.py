"""Keep the copy of hostinger's repository credentials that lives outside bench (agent/plans/PLAN-hostinger-to-bench.md Design 6, box L4).

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.repo_credential_escrow status
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.repo_credential_escrow write [--write]
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.repo_credential_escrow verify

THE TWO SIDES. The config side is every tag of every repository the rdc config `eu-bench` places on `hostinger`, directly or through a local datastore anchored there. The escrow side is the store entry HOSTINGER_REPO_CREDENTIALS_ESCROW, bound by the `hostinger-escrow` profile of .ci/config/secret-supply.json: one JSON object, `<repository>:<tag>` to `{repositoryGuid, credential}`. One tag is one entry, the parent tag included, so the entry count is the tag count.

A PERSON RUNS IT, NEVER AN AGENT. The CLI refuses to show an agent a repository credential: `config field get --reveal` (packages/cli/src/commands/config/field.ts `checkFieldReveal`), `config edit --dump --reveal` and `config show --reveal` all refuse, and no override exists. Every verb here reads those credentials, so every verb takes the same stand, before anything is read: an agent marker in this process or in any ancestor refuses, by the rule of packages/cli/src/utils/agent-guard.ts `isAgentEnvironment`. The config reader asks that very function again in its own process. A command an agent session starts carries the marker, a line typed at the prompt of that session included, so the tool runs in a separate terminal window. A stdin that is not a terminal is refused too.

THE READ. `config field get --reveal` prints to a terminal only, and this tool never prints a credential, so the reader child (READER, run by tsx) loads the config through the CLI's own config service, which unseals and pulls it as any command does, and hands the one machine's records to this process over a pipe. It appends a `reveal_granted` row to the config audit log naming the pointers read.

THE VERBS.

  status   Names and counts: tags in the config, entries in the escrow, missing, stale, and entries the config no longer has. Exit 0 whenever both sides could be read.
  write    Without `--write` it prints what would change and stores nothing. With it, missing entries are added and stale ones replaced. An entry the config no longer has is kept and named. A config with no tag on the machine, or a result smaller than what is stored, is refused. The store is read again after the write and every entry compared.
  verify   Exit 0 only when both sides hold the same tags, every tag has a credential, and every digest agrees. A kept entry the config no longer has is a count difference, so it fails and is named.

NO CREDENTIAL LEAVES THIS PROCESS except to the store: not on argv, not to a file, not in a message. Entries are compared by a BLAKE2b digest keyed with random bytes made for the run, and no digest is printed. The new value reaches `bws_env store-from-env` in that child's environment only. What a child wrote is shown after every credential in it is replaced, and the output of a reader that failed is withheld whole.

Exit 0 on success, 1 on a refusal, a failure or a difference, 2 on a usage error.
"""

from __future__ import annotations

import argparse
import hashlib
import hmac
import io
import json
import os
import pathlib
import secrets
import subprocess
import sys
from dataclasses import dataclass, field
from typing import TYPE_CHECKING

from rediacc_ci import log, paths
from rediacc_ci.core import bws_env

if TYPE_CHECKING:
    from collections.abc import Callable, Mapping

CONFIG = "eu-bench"
MACHINE = "hostinger"
PROFILE = "hostinger-escrow"
ENTRY = "HOSTINGER_REPO_CREDENTIALS_ESCROW"
# The name the new value has in the store writer's environment.
NEW_ENV = ENTRY + "_NEW"
FIELDS = ("repositoryGuid", "credential")
MASK = "<redacted>"

# packages/cli/src/utils/agent-guard.ts AGENT_ENV_VARS and CURSOR_TRACE_ID.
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


Entries = dict[str, dict[str, str]]


@dataclass(frozen=True)
class ConfigSide:
    entries: Entries
    # Tags with no credential in the config: nothing to keep for them.
    bare: list[str] = field(default_factory=list)
    # Repositories the config places nowhere, which may or may not live on the machine.
    unplaced: list[str] = field(default_factory=list)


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

    agent: Callable[[], bool]
    terminal: Callable[[], bool]
    read_config: Callable[[], ConfigSide]
    read_escrow: Callable[[], Entries]
    store: Callable[[Entries], None]


def _marked(env: Mapping[str, str]) -> bool:
    return any(env.get(name) == "1" for name in AGENT_MARKERS) or bool(env.get(AGENT_TRACE))


def _owner(process: pathlib.Path) -> int | None:
    """The uid that owns a `/proc/<pid>` directory, or None when it cannot be told."""
    try:
        return process.stat().st_uid
    except OSError:
        return None


def is_agent(env: Mapping[str, str], proc_root: str = "/proc", pid: int | None = None) -> bool:
    """True when ENV or the exec-time environment of this process or an ancestor carries an agent marker (packages/cli/src/utils/process-ancestry.ts), or when the ancestry cannot be followed to its top.

    Stricter than the CLI's walk, which ends at the first process it cannot read: this tool reads every credential at once. The environment of a root process (`sshd`, `login`, `sudo`) is closed to it, so the walk goes on past it by `stat`, which every user may read: root needs no tool to read these credentials. A closed environment of any other user, or a `stat` that cannot be read, leaves an ancestor unknown, and unknown is refused.
    """
    if _marked(env):
        return True
    current = os.getpid() if pid is None else pid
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
            if _owner(base) != 0:
                return True
            raw = ""
        if _marked(dict(item.split("=", 1) for item in raw.split("\0") if "=" in item)):
            return True
        current = parent
    return True


def redact(text: str, values: list[str]) -> str:
    """TEXT with every value, and its JSON-escaped form, replaced. The longest go first, so a value inside another leaves no remainder."""
    forms = {form for v in values if v for form in (v, json.dumps(v)[1:-1])}
    for form in sorted(forms, key=len, reverse=True):
        text = text.replace(form, MASK)
    return text


def _credentials(entries: Entries) -> list[str]:
    return [entry["credential"] for entry in entries.values()]


def _relay(text: str, entries: Entries) -> None:
    shown = redact(text, _credentials(entries)).strip()
    if shown:
        print(shown, file=sys.stderr)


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


def parse_escrow(raw: str) -> Entries:
    """The stored value as entries. A value of any other shape is refused, so a write never replaces something this tool cannot read."""
    try:
        doc = json.loads(raw)
    except ValueError:
        doc = None
    if not isinstance(doc, dict):
        raise EscrowError("%s does not hold a JSON object" % ENTRY)
    for name, entry in doc.items():
        if not isinstance(entry, dict) or not all(
            isinstance(entry.get(key), str) and entry[key] for key in FIELDS
        ):
            raise EscrowError("%s: the entry %s is not {%s}" % (ENTRY, name, ", ".join(FIELDS)))
    return doc


def read_config(
    env: Mapping[str, str],
    root: pathlib.Path | None = None,
    argv0: tuple[str, ...] | None = None,
) -> ConfigSide:
    """The config side, through the READER child."""
    root = paths.repo_root() if root is None else root
    tsx = argv0 or (str(paths.repo_root() / "node_modules" / ".bin" / "tsx"),)
    child = {k: v for k, v in env.items() if k not in (*DROPPED, ENTRY, NEW_ENV)}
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
    _relay(proc.stderr, side.entries)
    return side


def read_escrow(
    env: Mapping[str, str], hydrate: Callable[..., tuple[dict[str, str], list[str]]] | None = None
) -> Entries:
    """The escrow side, fetched from the store on every call: a value already in ENV is dropped first, since `hydrate` keeps one it finds. A value the store did not give is an error, never an empty escrow."""
    fetch_env = {k: v for k, v in env.items() if k not in (ENTRY, bws_env.PROFILES_ENV)}
    notes = io.StringIO()
    try:
        bound, _ = (hydrate or bws_env.hydrate)([PROFILE], fetch_env, notes)
    except bws_env.RefusalError as refusal:
        raise EscrowError("\n".join(refusal.lines)) from None
    raw = bound.get(ENTRY)
    if not raw:
        raise EscrowError(
            "%s could not be read, or is empty in the store\n%s" % (ENTRY, notes.getvalue().strip())
        )
    return parse_escrow(raw)


def store(entries: Entries, env: Mapping[str, str]) -> None:
    """Replace the store entry with ENTRIES. The value travels in the writer's environment only."""
    child = dict(env)
    ci = str(paths.repo_root() / ".ci")
    child["PYTHONPATH"] = os.pathsep.join(p for p in (ci, child.get("PYTHONPATH")) if p)
    child[NEW_ENV] = json.dumps(entries, sort_keys=True, separators=(",", ":"))
    argv = [
        sys.executable,
        "-m",
        "rediacc_ci.core.bws_env",
        "store-from-env",
        "%s > %s" % (ENTRY, NEW_ENV),
    ]
    try:
        proc = subprocess.run(
            argv,
            env=child,
            cwd=str(paths.repo_root()),
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            check=False,
        )
    except OSError as exc:
        raise EscrowError("cannot run the store writer: %s" % type(exc).__name__) from None
    _relay(proc.stdout + proc.stderr, entries)
    if proc.returncode != 0:
        raise EscrowError("writing %s failed (exit %d)" % (ENTRY, proc.returncode))


def compare(config: Entries, escrow: Entries, key: bytes | None = None) -> Diff:
    """Which names differ. Digests are keyed with fresh random bytes and never leave this function."""
    key = secrets.token_bytes(32) if key is None else key

    def digest(entry: dict[str, str]) -> bytes:
        body = json.dumps([entry[k] for k in FIELDS]).encode("utf-8")
        return hashlib.blake2b(body, key=key).digest()

    stale = [
        name
        for name in sorted(config.keys() & escrow.keys())
        if not hmac.compare_digest(digest(config[name]), digest(escrow[name]))
    ]
    return Diff(
        missing=sorted(config.keys() - escrow.keys()),
        stale=stale,
        extra=sorted(escrow.keys() - config.keys()),
        replaced=[n for n in stale if config[n]["repositoryGuid"] != escrow[n]["repositoryGuid"]],
    )


def merged(config: Entries, escrow: Entries) -> Entries:
    """The escrow with the config's entries added or replaced; nothing is dropped."""
    return {**escrow, **config}


def check_result(config: Entries, escrow: Entries, result: Entries) -> None:
    """Refuse an empty config side, and a result that lost an entry."""
    if not config:
        raise EscrowError(
            "refused: the %s config holds no repository credential for %s, so nothing is written"
            % (CONFIG, MACHINE)
        )
    if len(result) < len(escrow) or not escrow.keys() <= result.keys():
        raise EscrowError(
            "refused: the result holds %d entries and the store holds %d; a write never shrinks it"
            % (len(result), len(escrow))
        )


def _names(label: str, names: list[str]) -> None:
    print("%s: %d%s" % (label, len(names), (" (%s)" % ", ".join(names)) if names else ""))


def _report(side: ConfigSide, escrow: Entries, diff: Diff) -> None:
    print("%s tags in %s: %d" % (MACHINE, CONFIG, len(side.entries) + len(side.bare)))
    print("entries in the escrow: %d" % len(escrow))
    _names("missing from the escrow", diff.missing)
    _names("stale in the escrow", diff.stale)
    _names("in the escrow, no longer in the config", diff.extra)
    _names("in the config without a credential", side.bare)
    if diff.replaced:
        _names("stale because another repository has the name now", diff.replaced)
    if side.unplaced:
        _names("repositories the config places on no machine, not covered", side.unplaced)


def _write(side: ConfigSide, escrow: Entries, diff: Diff, act: bool, seams: Seams) -> int:
    result = merged(side.entries, escrow)
    check_result(side.entries, escrow, result)
    _report(side, escrow, diff)
    changes = "%d to add, %d to replace, %d kept" % (
        len(diff.missing),
        len(diff.stale),
        len(result) - len(diff.missing) - len(diff.stale),
    )
    if not diff.missing and not diff.stale:
        log.info("nothing to write: %s" % changes)
        return 0
    if not act:
        log.info("dry run, nothing written: %s (--write stores them)" % changes)
        return 0
    log.step("Storing %s: %s" % (ENTRY, changes))
    seams.store(result)
    after = compare(result, seams.read_escrow())
    if after.missing or after.stale or after.extra:
        raise EscrowError(
            "the read-back differs from what was written: %d missing, %d stale, %d unexpected"
            % (len(after.missing), len(after.stale), len(after.extra))
        )
    log.info("written and read back: %d entries agree" % len(result))
    return 0


def _verify(side: ConfigSide, escrow: Entries, diff: Diff) -> int:
    _report(side, escrow, diff)
    if not side.entries:
        raise EscrowError("the %s config holds no repository credential for %s" % (CONFIG, MACHINE))
    if diff.missing or diff.stale or diff.extra or side.bare:
        raise EscrowError("the escrow and the config do not agree")
    log.info("verified: %d entries agree" % len(escrow))
    return 0


def default_seams(env: Mapping[str, str]) -> Seams:
    return Seams(
        agent=lambda: is_agent(env),
        terminal=sys.stdin.isatty,
        read_config=lambda: read_config(env),
        read_escrow=lambda: read_escrow(env),
        store=lambda entries: store(entries, env),
    )


def main(argv: list[str], seams: Seams | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="PYTHONPATH=.ci python3 -m rediacc_ci.ops.repo_credential_escrow",
        description="Keep the copy of hostinger's repository credentials outside bench.",
    )
    verbs = parser.add_subparsers(dest="verb", required=True)
    verbs.add_parser("status", help="names and counts of both sides")
    write = verbs.add_parser("write", help="add and replace entries; a dry run without --write")
    write.add_argument("--write", action="store_true", help="store the result")
    verbs.add_parser("verify", help="exit 0 only when both sides agree")
    args = parser.parse_args(argv)
    seams = default_seams(os.environ) if seams is None else seams
    try:
        if seams.agent():
            raise EscrowError(AGENT_REFUSAL)
        if not seams.terminal():
            raise EscrowError("refused: stdin is not a terminal, and a person runs this tool")
        side = seams.read_config()
        escrow = seams.read_escrow()
        diff = compare(side.entries, escrow)
        if args.verb == "write":
            return _write(side, escrow, diff, args.write, seams)
        if args.verb == "verify":
            return _verify(side, escrow, diff)
        _report(side, escrow, diff)
        return 0
    except EscrowError as exc:
        for line in str(exc).splitlines():
            log.error(line)
        return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

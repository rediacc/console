"""Bring the logins of our own systems in a person's Bitwarden into step with the secret store, when a person opens a door and asks for it.

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_door open test                        the vault is not looked at
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_door open test --entries show         change nothing, say what would change
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_door open test --entries update       write new passwords of the benches
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_door open test --entries update-all   production logins, user names and codes as well
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_door open test --entries make         `update`, and make the missing entries
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_door open test --entries rename       give the entries with the old name the new one

There is no command of its own: `bao_door` calls `sync` after the door is open. ONE ENTRY PER PERSON AND HOST: the root login of each bench and each stored test person of BENCH_PERSONS_<REGION>, and through the production door the root login of each region too.

THE VAULT IS OPEN FOR A MOMENT. The store is read while the vault is locked. Only when there is a login to compare, the vault is opened a second time, for at most LIMIT_S seconds, and for up to MAKE_LIMIT_S when many entries are made or renamed: each `bw` gets the time that is left, and only the lock has its own. A repeat goes on with the rest. `bw` hands over only the entries that hold the word "rediacc" in the name, the user name, the host of an address or the notes. The ones without our field are counted and dropped before anything is written.

A PRIVATE VAULT. An entry belongs to this tool when its field `rediacc-login` holds a key such as `bench-eu/owner`, and only such an entry is ever written, unless it holds a passkey. Nothing is deleted. A write changes the password, the code and the user name where they differ, and the field `rediacc-login-check`; the entry is read again, and any other difference stops the run.

THE NAME puts the part that differs first: `owner · bench-eu`, `root · eu`. Only `rename` changes the name of an entry, and nothing else of it, and only when the present name is exactly the one this tool gave before (`Rediacc <host>`, `Rediacc <host>, <person>`). Afterwards `bw` finds the entry by its host or its note, so an entry that has the word in neither keeps its name.

`make` REFUSES a regions.json that is not the committed one of the development branch, fetched from `origin`, since the hosts in it decide which site is offered a login.

A CHANGE BY HAND STAYS. `rediacc-login-check` is a digest of the login this tool wrote last. An entry whose login is neither that nor the store's was changed by a person, and nobody can tell which side is newer, so it is left alone and named. The digest is scrypt with a fresh salt for each write, and it stands beside the login it was made from, under the same encryption. Both fields are plain text fields: a hidden one that changes pushes old passwords out of the entry's history.

The output names hosts and persons, never a value and never another entry of the vault.
"""

from __future__ import annotations

import copy
import hashlib
import hmac
import json
import secrets
import time
import urllib.parse
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any

from rediacc_ci import log, paths
from rediacc_ci.core import bao_env, regions
from rediacc_ci.ops import bao_policies, bench_persons, login_bench, totp
from rediacc_ci.ops import repo_credential_escrow as escrow

if TYPE_CHECKING:
    import subprocess
    from collections.abc import Mapping

    from rediacc_ci.ops.repo_credential_escrow import Item

MODES = (
    "off",
    "show",
    "update",
    "update-all",
    "make",
    "rename",
)  # with `off`, `bao_door` does not call `sync`
KEY_FIELD = "rediacc-login"
CHECK_FIELD = "rediacc-login-check"
TEXT, LOGIN, HOST_MATCH = 0, 1, 1
LIMIT_S = 60
# `make` and `rename` write many entries in one go, and `bw` takes four to five seconds for each. One opening that is long enough exposes the vault for less time than several short ones, each with a password of its own.
MAKE_S_EACH = 6
MAKE_LIMIT_S = 240
WORD = "rediacc"
RENAME = "name"
PASSKEY = "left alone: it holds a passkey"
HISTORY_LIMIT = 5  # what Bitwarden keeps of old passwords
NOTE = (
    "Made from the secret store when a door was opened (rediacc_ci.ops.bao_door). "
    "The fields %s and %s belong to that tool." % (KEY_FIELD, CHECK_FIELD)
)


@dataclass(frozen=True)
class Login:
    """One login as the store has it. An empty `seed`: the store holds none."""

    key: str
    host: str
    name: str
    old_name: str
    user: str = field(repr=False)
    password: str = field(repr=False)
    seed: str = field(repr=False)


Triple = tuple[str, str, str]


class TimedVault(escrow.Vault):
    """The vault with an end to its time. Once `until` is set, a `bw` child gets what is left of it; the lock keeps its own time."""

    until: float | None = None
    limit = LIMIT_S

    def _run(
        self,
        *args: str,
        stdin: str | None = None,
        own_group: bool = False,
        timeout: float | None = None,
    ) -> subprocess.CompletedProcess[str]:
        if self.until is not None and args[0] != "lock":
            timeout = self.until - time.monotonic()
            if timeout <= 0:
                raise escrow.EscrowError(
                    "the vault was open for %d seconds; the same command goes on" % self.limit
                )
        return super()._run(*args, stdin=stdin, own_group=own_group, timeout=timeout)


class NotDoneError(escrow.EscrowError):
    """The door is open and the entries are not finished; the message says which ones."""


class VaultOpenError(escrow.EscrowError):
    """The entries are finished and the vault could not be locked."""


def _say(line: str) -> None:
    print("Bitwarden: " + line, flush=True)


# ------------------------------------------------------------------ the store


def seed_of(code: str | None) -> str:
    """The bare seed of a code, which can be a whole otpauth address. Raises ValueError on a broken address."""
    text = (code or "").strip()
    if text.lower().startswith("otpauth:"):
        query = urllib.parse.parse_qs(urllib.parse.urlsplit(text).query)
        text = (query.get("secret") or [""])[0]
    return "".join(text.split()).replace("-", "").rstrip("=").upper()


def _name(target: str, person: str) -> str:
    """`owner · bench-eu`: what an entry is called, here and in Bitwarden."""
    return "%s · %s" % (person, target)


def _login(target: str, person: str, host: str, user: str, password: str, code: str) -> Login:
    seed = seed_of(code)
    if seed:
        totp.decode_seed(seed)
    old_name = "Rediacc " + host + ("" if person == "root" else ", " + person)
    key = "%s/%s" % (target, person)
    return Login(key, host, _name(target, person), old_name, user, password, seed)


def committed_regions() -> str:
    """regions.json, whose hosts decide which site is offered a login. Raises RefusalError unless it is the one of the development branch."""
    text = bao_policies.reviewed_text(regions.REGIONS_REL)
    if paths.from_root(regions.REGIONS_REL).read_text(encoding="utf-8") != text:
        raise bao_env.RefusalError("%s is not the committed one" % regions.REGIONS_REL)
    return text


def _roots(door: str, text: str | None) -> tuple[list[tuple[str, str, str, str]], list[str]]:
    """((target, host, name of the password, name of the seed) of each root login the door is for, a line for each region or bench whose host is refused)."""
    found, notes = [], []
    for region in regions.bench_region_ids(text):
        target, name = regions.BENCH_TARGET_PREFIX + region, region.upper()
        try:
            host = urllib.parse.urlsplit(bench_persons.bench_server(region)).hostname or ""
        except login_bench.LoginError as exc:
            notes.append("%s is left out: %s" % (target, exc))
            continue
        found.append((target, host, "BENCH_ROOT_PASSWORD_" + name, "BENCH_ROOT_TOTP_SEED_" + name))
    if door == "production":
        for row in regions.rows(text):
            host = str(row["domain"])
            if bench_persons.on_product_domain(host):
                found.append((row["id"], host, "ROOT_PASSWORD", "ROOT_TOTP_SEED"))
            else:
                notes.append("%s is left out: its host is not one of the product" % row["id"])
    return found, notes


def _persons(target: str, host: str, name: str, raw: str) -> tuple[list[Login], list[str]]:
    logins, notes = [], []
    try:
        stored = bench_persons.parse_value(name, raw)
    except login_bench.LoginError as exc:
        return [], ["%s, so its persons are left out" % exc]
    for person, row in stored.items():
        if "password_new" in row:
            notes.append("%s waits: its new password is not finished" % _name(target, person))
            continue
        try:
            code = row.get("totp", "")
            logins.append(_login(target, person, host, row["address"], row["password"], code))
        except ValueError:
            who = _name(target, person)
            notes.append("%s is left out: the seed in %s is not usable" % (who, name))
    return logins, notes


def wanted(
    doc: dict, window: dict, env: Mapping[str, str], text: str | None = None
) -> tuple[list[Login], list[str]]:
    """The logins the open window can read, and one line for each that cannot be made."""
    door = window["door"]
    roots, notes = _roots(door, text)
    benches = [t for t in roots if t[0].startswith(regions.BENCH_TARGET_PREFIX)]
    persons = {
        target: bench_persons.store_name(target.removeprefix(regions.BENCH_TARGET_PREFIX))
        for target, *_ in benches
    }
    names = {"ROOT_EMAIL", *persons.values(), *(n for t in roots for n in t[2:])}
    policy = bao_env.DOOR_POLICIES[door]
    readable = sorted(
        n
        for n in names
        if doc["secrets"].get(n) and policy in bao_env.policies_reading(doc, doc["secrets"][n])
    )
    read = bao_env.read_values(doc, window["token"], "", readable, env)
    held = {n: v.strip() for n, v in read.items()}
    held = {n: v for n, v in held.items() if v and v != login_bench.PLACEHOLDER}
    logins = []
    for target, host, password, seed in roots:
        missing = [n for n in ("ROOT_EMAIL", password, seed) if n not in held]
        if missing:
            notes.append(
                "%s is left out: the store has no %s" % (_name(target, "root"), ", ".join(missing))
            )
        else:
            try:
                logins.append(
                    _login(target, "root", host, held["ROOT_EMAIL"], held[password], held[seed])
                )
            except ValueError:
                who = _name(target, "root")
                notes.append("%s is left out: %s is not a usable seed" % (who, seed))
        name = persons.get(target)
        if name and name not in held:
            notes.append("the persons of %s are left out: the store has no %s" % (target, name))
        elif name:
            more, said = _persons(target, host, name, held[name])
            logins += more
            notes += said
    return logins, notes


# ------------------------------------------------------------------ the entries


def _values(item: Item, name: str) -> list[str]:
    return [str(f.get("value") or "") for f in item.get("fields") or [] if f.get("name") == name]


def _hosts(item: Item) -> set[str]:
    found = set()
    for one in (item.get("login") or {}).get("uris") or []:
        try:
            found.add(urllib.parse.urlsplit(one.get("uri") or "").hostname or "")
        except ValueError:
            continue
    return found


def own_entries(items: list[Item]) -> dict[str, list[Item]]:
    """Key -> the entries that carry it. An entry with more than one key field counts twice under each, so it is never taken for one clear entry."""
    own: dict[str, list[Item]] = {}
    for item in items:
        keys = _values(item, KEY_FIELD)
        for key in keys:
            own.setdefault(key, []).extend([item] * len(keys))
    return own


def digest(key: str, login: Triple, salt: bytes | None = None) -> str:
    """`<salt>:<scrypt>` of the login. The key goes in, so that a digest copied to another entry says nothing there."""
    salt = secrets.token_bytes(16) if salt is None else salt
    body = json.dumps([key, *login]).encode("utf-8")
    made = hashlib.scrypt(body, salt=salt, n=2**14, r=8, p=1, dklen=32)
    return "%s:%s" % (salt.hex(), made.hex())


def written_by_tool(item: Item, key: str, login: Triple) -> bool:
    checks = _values(item, CHECK_FIELD)
    if len(checks) != 1:
        return False
    try:
        salt = bytes.fromhex(checks[0].split(":")[0])
    except ValueError:
        return False
    return hmac.compare_digest(checks[0].encode(), digest(key, login, salt).encode())


def _unsafe(item: Item) -> str:
    """Why nothing in the entry may be written, "" when it may. A passkey is judged by the callers."""
    if item.get("type") != LOGIN or not isinstance(item.get("login"), dict):
        return "left alone: it is not a login"
    if item.get("organizationId"):
        return "left alone: it belongs to an organization, so others would get the login"
    try:
        escrow.check_item(item)
    except escrow.EscrowError as exc:
        return "left alone, %s" % exc
    return ""


def renamed(item: Item, want: Login) -> tuple[Item | None, str]:
    """(the entry with the new name, RENAME), or (None, why it is left alone); "" when it has the new name."""
    if item.get("name") == want.name:
        return None, ""
    why = _unsafe(item)
    if why:
        return None, why
    if item["login"].get("fido2Credentials"):
        return None, PASSKEY
    if item.get("name") != want.old_name:
        return None, "left alone: its name was changed by hand"
    # `bw` looks for the word in the hosts and the notes too. Without it there, the entry would never be found again.
    if not any(WORD in text.lower() for text in (*_hosts(item), str(item.get("notes") or ""))):
        return None, "left alone: only its name holds the word %s, by which it is found" % WORD
    return {**item, "name": want.name}, RENAME


def judge(item: Item, want: Login) -> tuple[Item | None, str]:
    """(the entry as it should be, what changes in it), or (None, why it is left alone); "" when it is in step."""
    why = _unsafe(item)
    if why:
        return None, why
    login = item["login"]
    try:
        seed = seed_of(login.get("totp"))
    except ValueError:
        return None, "left alone: its code cannot be read"
    present = (login.get("username") or "", login.get("password") or "", seed)
    # A code is never taken out of an entry.
    target = (want.user, want.password, want.seed or seed)
    if present == target:
        return None, ""
    if login.get("fido2Credentials"):
        return None, PASSKEY
    if not written_by_tool(item, want.key, present):
        return None, (
            "left alone: its login was changed by hand and differs from the store. When the store is right, delete the entry for good and make it again with --entries make"
        )
    new = copy.deepcopy(item)
    parts = ("user name", "username"), ("password", "password"), ("code", "totp")
    changed = [n for n, part in enumerate(parts) if present[n] != target[n]]
    for n in changed:
        new["login"][parts[n][1]] = target[n]
    for one in new["fields"]:
        if one.get("name") == CHECK_FIELD:
            one["value"] = digest(want.key, target)
    return new, ", ".join(parts[n][0] for n in changed)


def fresh_entry(want: Login) -> Item:
    login = (want.user, want.password, want.seed)
    values = ((KEY_FIELD, want.key), (CHECK_FIELD, digest(want.key, login)))
    return {
        "organizationId": None,
        "folderId": None,
        "type": LOGIN,
        "name": want.name,
        "notes": NOTE,
        "favorite": False,
        "reprompt": 0,
        "fields": [{"name": n, "value": v, "type": TEXT, "linkedId": None} for n, v in values],
        "login": {
            "username": want.user,
            "password": want.password,
            "totp": want.seed or None,
            "uris": [{"uri": "https://%s/" % want.host, "match": HOST_MATCH}],
        },
    }


def _old_passwords(item: Item) -> list[Any]:
    return [one.get("password") for one in item.get("passwordHistory") or []]


def differences(before: Item, wrote: Item, after: Item) -> list[str]:
    """The parts of the entry that are not as they were written or as they were before. `bw` itself keeps the dates and the old passwords; an old password may only go when the list is full."""

    def rest(item: Item) -> Item:
        kept = {k: v for k, v in item.items() if k not in ("revisionDate", "passwordHistory")}
        login = item.get("login") or {}
        kept["login"] = {k: v for k, v in login.items() if k != "passwordRevisionDate"}
        return kept

    odd = escrow._differing_keys(rest(wrote), rest(after))
    old = _old_passwords(after)
    if len(old) < HISTORY_LIMIT and not set(_old_passwords(before)) <= set(old):
        odd.append("passwordHistory")
    return odd


def _checked(before: Item, wrote: Item, after: Item) -> None:
    if not before:
        after = {k: v for k, v in after.items() if k in wrote}
    odd = differences(before, wrote, after)
    if odd:
        raise escrow.EscrowError(
            "after the write these parts of the entry are not as they should be: %s"
            % ", ".join(odd)
        )


# ------------------------------------------------------------------ one run


Work = tuple[Login, "Item | None", "Item", str]


def _read(
    vault: escrow.Vault, logins: list[Login], look_in_trash: bool
) -> tuple[dict[str, list[Item]], dict[str, int], set[str]]:
    """(our entries by key, host -> how many others have its address or a name of ours, our keys in the trash). Every other entry is let go of here."""
    keys = {w.key for w in logins}
    names = {name: w.host for w in logins for name in (w.name, w.old_name)}
    others = dict.fromkeys(names.values(), 0)
    items = vault.search(WORD)
    for item in items:
        if not _values(item, KEY_FIELD):
            for host in others.keys() & {names.get(str(item.get("name"))), *_hosts(item)}:
                others[host] += 1
    own = {key: found for key, found in own_entries(items).items() if key in keys}
    trash: set[str] = set()
    if look_in_trash and keys - own.keys():
        thrown = vault.search(WORD, trash=True)
        trash = {key for item in thrown for key in _values(item, KEY_FIELD)} & (keys - own.keys())
    return own, others, trash


def _by_itself(want: Login, why: str) -> bool:
    """Whether `update` may write it: a new password of a bench, and nothing else."""
    return want.key.startswith(regions.BENCH_TARGET_PREFIX) and why == "password"


def _plan(
    logins: list[Login], own: dict[str, list[Item]], mode: str
) -> tuple[list[Work], list[Login]]:
    """(what is written or shown, which logins have no entry), told on the way."""
    work: list[Work] = []
    in_step = 0
    for want in logins:
        found = own.get(want.key, [])
        if len(found) > 1:
            _say("%s: left alone: more than one field carries the key %s" % (want.name, want.key))
        elif found:
            new, why = judge(found[0], want)
            if new is None and not why:
                in_step += 1
            elif new is None:
                _say("%s: %s" % (want.name, why))
            elif mode in ("show", "update-all") or _by_itself(want, why):
                work.append((want, found[0], new, why))
            else:
                _say("%s: %s differs, written only with --entries update-all" % (want.name, why))
    _say("%d of %d logins are in step" % (in_step, len(logins)))
    return work, [w for w in logins if w.key not in own]


def _plan_names(logins: list[Login], own: dict[str, list[Item]]) -> list[Work]:
    """What `rename` writes. An entry that keeps its name is told."""
    work: list[Work] = []
    done = 0
    for want in logins:
        found = own.get(want.key, [])
        if len(found) > 1:
            _say("%s: left alone: more than one field carries the key %s" % (want.name, want.key))
        elif found:
            new, why = renamed(found[0], want)
            if new is not None:
                work.append((want, found[0], new, why))
            elif why:
                _say("%s: %s" % (want.name, why))
            else:
                done += 1
    _say("%d of %d entries have the new name already" % (done, len(own)))
    return work


def _limit(mode: str, entries: int) -> int:
    """How long the vault may be open, in seconds."""
    many = mode in ("make", "rename")
    return min(MAKE_LIMIT_S, LIMIT_S + MAKE_S_EACH * entries) if many else LIMIT_S


def _write(vault: escrow.Vault, work: list[Work]) -> None:
    left = [want.name for want, *_ in work]
    later: dict[str, tuple[Login, Item, Item]] = {}
    first = True
    try:
        for number, (want, before, new, why) in enumerate(work, 1):
            if before is None:
                item_id, done = vault.create(new), "made"
            else:
                vault.edit(new)
                item_id = before["id"]
                done = "renamed" if why == RENAME else "changed (%s)" % why
            many = before is None or why == RENAME
            # When `bw` writes something else than it was given, the run ends after one entry.
            if first or not many:
                _checked(before or {}, new, vault.item(item_id))
                left.remove(want.name)
                done += " and checked"
                first = first and not many
            else:
                later[item_id] = (want, before or {}, new)
            _say("%d of %d, %s: %s" % (number, len(work), want.name, done))
        # One reading for the others: a reading for each would keep the vault open twice as long.
        found = {item["id"]: item for item in vault.search(WORD)} if later else {}
        for item_id, (want, was, new) in later.items():
            if item_id not in found:
                raise escrow.EscrowError("%s was written and is not found" % want.name)
            _checked(was, new, found[item_id])
            left.remove(want.name)
        if later:
            _say("the other %d are checked too" % len(later))
    except (KeyboardInterrupt, escrow.EscrowError) as exc:
        raise NotDoneError(
            "in Bitwarden not done or not checked: %s (%s)"
            % ("; ".join(left), str(exc) or "stopped")
        ) from None


def _compare(vault: TimedVault, logins: list[Login], door: str, mode: str) -> None:
    began = time.monotonic()
    vault.until = began + vault.limit
    # Without it an entry made or changed on another device would be missed.
    vault.sync()
    own, others, trash = _read(vault, logins, mode in ("show", "make"))
    if mode == "rename":
        work = _plan_names(logins, own)
        # What was said before the opening was the most it could take.
        vault.limit = _limit(mode, len(work))
        vault.until = began + vault.limit
        _write(vault, work)
        return
    work, missing = _plan(logins, own, mode)
    for host in dict.fromkeys(w.host for w in missing):
        if others[host]:
            _say(
                "other entries with the address or the name of %s: %d, not touched"
                % (host, others[host])
            )
    for want in missing:
        if want.key in trash:
            _say("%s: in the trash: put it back or delete it for good" % want.name)
    missing = [w for w in missing if w.key not in trash]
    if mode == "show":
        for want, _before, _new, why in work:
            word = "update" if _by_itself(want, why) else "update-all"
            _say("%s: %s differs, written with --entries %s" % (want.name, why, word))
        for want in logins:
            if len(own.get(want.key, [])) == 1 and renamed(own[want.key][0], want)[0]:
                _say("%s: has the old name, changed with --entries rename" % want.name)
        for want in missing:
            _say("%s: no entry yet, made with --entries make" % want.name)
        return
    if mode == "make":
        work += [(want, None, fresh_entry(want), "") for want in missing]
    elif missing:
        _say("%d without an entry: %s" % (len(missing), "; ".join(w.name for w in missing)))
        _say("this makes them: %s --entries make" % bao_env.open_command(door))
    _write(vault, work)


def _run(vault: TimedVault, window: dict, mode: str, env: Mapping[str, str]) -> None:
    text = committed_regions() if mode == "make" else None
    logins, notes = wanted(bao_env.load_map(env), window, env, text)
    for note in notes:
        _say(note)
    if not logins:
        _say("nothing to compare")
        return
    vault.limit = _limit(mode, len(logins))
    log.step(
        "Bitwarden is opened a second time, for at most %d seconds, to compare %d logins with the store (--entries %s)"
        % (vault.limit, len(logins), mode)
    )
    finished = False
    try:
        with vault.opened():
            _compare(vault, logins, window["door"], mode)
            finished = True
    except NotDoneError:
        raise
    except escrow.EscrowError as exc:
        if finished:
            raise VaultOpenError(
                "the door is open and the entries are finished, but the vault could not be locked: run `bw lock` by hand"
            ) from None
        raise NotDoneError(
            "in Bitwarden not reached: %s (%s)" % ("; ".join(w.name for w in logins), exc)
        ) from None


def sync(env: Mapping[str, str], window: dict, mode: str, *, bw: tuple[str, ...] = ("bw",)) -> None:
    """Bring the entries into step. Raises NotDoneError, which carries no value, when they are not finished."""
    # An inherited session would open the vault without the master password.
    vault = TimedVault({k: v for k, v in env.items() if k != "BW_SESSION"}, bw)
    why: object
    try:
        _run(vault, window, mode, env)
        return
    except (NotDoneError, VaultOpenError):
        raise
    except KeyboardInterrupt:
        why = "stopped"
    except (escrow.EscrowError, bao_env.RefusalError) as exc:
        why = exc
    except (ValueError, LookupError, TypeError, AttributeError, OSError, RuntimeError) as exc:
        # The words of an unknown error could quote an entry.
        why = type(exc).__name__
    raise NotDoneError("the logins in Bitwarden were not brought into step: %s" % why)

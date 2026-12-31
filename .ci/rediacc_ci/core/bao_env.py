"""OpenBao fetch and store for workstations and agents: the `bws_env` verbs against https://bao.rediacc.io.

    PYTHONPATH=.ci python3 -m rediacc_ci.core.bao_env exec --profile P [--profile Q] -- CMD ARGS
    PYTHONPATH=.ci python3 -m rediacc_ci.core.bao_env get NAME [--to-file PATH] [--as release|admin|pr]
    PYTHONPATH=.ci python3 -m rediacc_ci.core.bao_env store-from-env [--as KIND] STORE > LOCAL ...
    PYTHONPATH=.ci python3 -m rediacc_ci.core.bao_env store-from-env [--as KIND] --stdin NAME [--path KV_PATH]
    PYTHONPATH=.ci python3 -m rediacc_ci.core.bao_env classes [archive|bin|admin|local|all] [--json]
    PYTHONPATH=.ci python3 -m rediacc_ci.core.bao_env missing

ONE CLIENT. The HTTP calls go through `.github/actions/bao-secrets/bao_client.py`, loaded by path, which is the client the CI action runs; a second client here would be a second answer to "how is OpenBao read" (the defect class the bws map gate exists for).

THE SAME PROFILES. `exec` reads the `consumers` profiles of `.ci/config/secret-supply.json` through `bws_env.profiles`/`profile_specs`, so one table says what each consumer binds whichever store serves it. A STORE name resolves to its KV path through `.ci/config/bao-secret-map.json`, which holds every name OpenBao serves, the admin set included; a required name the map does not hold (a name pending decision) is refused. A profile whose `token_file` is ADMIN_PROFILE_FILE reads every name with the admin token, any other profile with the release token; the map's `local_tokens`, `scopes` and `grants` say what each token's policy reads, and `rediacc_ci.quality.bao_map` proves each profile's token reads all its names. The rules of a profile (the shell wins, a loaded profile is skipped, optional names may be absent) are `bws_env.fill`, the same for both stores. `bws_env exec` reads OpenBao too once `.ci/config/secret-store.json` says so; `exec` here always does.

TOKENS COME FROM FILES. `${XDG_CONFIG_HOME:-~/.config}/rediacc/bao-{release,admin,pr}-token`, mode 0600 in a 0700 directory, first line only. There is no token flag and no token variable: argv is world-readable through /proc/<pid>/cmdline, and every argument is screened before anything runs, refusing a token-shaped argument, a `--token`/`--value` flag, and (for `store-from-env`) an argument equal to a value being stored, without echoing the argument.

CLASSES LISTS THE SEALED NAMES. `classes` prints each name of a decided class (`archive` kept for future use, `bin` retired, `admin`, `local`; default `all`) with its OpenBao path and, for archive and bin, the one-line reason from `classes.reasons` of the map. It reads the committed map only: no token, no network, no value.

STORE-FROM-ENV IS FOR THE NAMES OPENBAO HOLDS ALONE (`classes.openbao_only`). Any other name is held by Bitwarden too and goes through `bws_env store-from-env`, which writes both; the one exception is the rotation tool, which has just written Bitwarden and says so (SECOND_STORE_ENV). `--path` is the rotation tool's too: for anyone else the map says where a name lives, since the check is on the name.

MISSING ASKS THE STORE. `missing` reads every name of the map and prints the ones OpenBao holds no value for, exit 1 when there are any. It is run by hand: the `bao_map` gate compares committed files alone, and on 2026-12-24 the store held 23 of the 308 mapped names.

THROUGH A DOOR. `rediacc_ci.ops.bao_door` leaves the token of an open door in `$XDG_RUNTIME_DIR/rediacc/bao-door-<door>.json`. The `release` token is then the production door's, else the test door's, else the one in `bao-release-token`, which is no longer read once `classes.doors.enforced` of the map is true. A window whose time is up counts as closed, and one made by another server than the address in force is passed over. The test door reads exact paths and writes nothing; a refusal says when the production door is needed. `admin` and `pr` know no door.

NO VALUE IS PRINTED. `exec` puts values only in the child's environment; `get` prints `NAME PATH present|absent` and writes a value only to a 0600 file named by `--to-file`; `store-from-env` prints `NAME PATH match|MISMATCH` after reading the write back.

Seams: BAO_ENV_ROOT (the repository root), BAO_ACTION_DIR (where bao_client.py is), BAO_ADDR (default from the map), BAO_RETRY_DELAYS (seconds between attempts).
"""

from __future__ import annotations

import concurrent.futures
import importlib.util
import json
import os
import re
import stat
import sys
import time
from typing import TYPE_CHECKING, TextIO

from rediacc_ci import paths, proc
from rediacc_ci.core import bws_env

if TYPE_CHECKING:
    from collections.abc import Iterable, Mapping
    from types import ModuleType

USAGE = __doc__.split("\n\n", 2)[1]
TAG = "rediacc_ci.core.bao_env: "
MAP_REL = os.path.join(".ci", "config", "bao-secret-map.json")
ACTION_REL = os.path.join(".github", "actions", "bao-secrets")
TOKEN_FILES = {"release": "bao-release-token", "admin": "bao-admin-token", "pr": "bao-pr-token"}
# The secret-supply `token_file` value that means "read with the admin token". It is the Bitwarden admin account's file name, which `bws_env.read_profile_token` opens literally, so the profiles keep it until Bitwarden retires (agent/plans/PLAN-openbao-migration.md OB10); here it only selects the token KIND, and the OpenBao token itself comes from TOKEN_FILES["admin"].
ADMIN_PROFILE_FILE = "bws-admin-token"
MODE_MASK = 0o077
# door -> the policy and the token role of its window, in the order `read_token` asks them.
DOOR_POLICIES = {"production": "agent-production", "test": "agent-test"}
DOOR_COMMAND = "PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_door "
# An OpenBao service, batch or recovery token, or the legacy `s.` form.
TOKEN_RE = re.compile(r"(?:hv[sbr]|[sbr])\.[A-Za-z0-9_-]{20,}")
FORBIDDEN_FLAGS = ("--token", "--value", "--secret")
# How the rotation tool says that Bitwarden has just taken the value it hands over (private/account/scripts/rotation/consumers/openbao.ts sets it for its child alone). Nobody types it: without it `store-from-env` takes only names OpenBao holds alone.
SECOND_STORE_ENV = "REDIACC_BAO_SECOND_STORE_OF"
SECOND_STORE_OF = "bitwarden-rotation"


class RefusalError(bws_env.RefusalError):
    """A refusal; the message is the stderr text. It is a `bws_env` refusal too, so a caller of `bws_env.hydrate` or `load` catches it whichever store was read."""

    def __init__(self, message: str) -> None:
        first, *rest = message.split("\n")
        super().__init__([TAG + first, *rest])
        self.message = message

    def __str__(self) -> str:
        return self.message


def root(env: Mapping[str, str] | None = None) -> str:
    environ = os.environ if env is None else env
    return environ.get("BAO_ENV_ROOT", "") or str(paths.repo_root())


def client() -> ModuleType:
    """`bao_client.py` from the composite action, loaded by path (it is a standalone stdlib file, not a package member)."""
    path = os.path.join(
        os.environ.get("BAO_ACTION_DIR", "") or os.path.join(root(), ACTION_REL), "bao_client.py"
    )
    if "bao_client" in sys.modules and getattr(sys.modules["bao_client"], "__file__", "") == path:
        return sys.modules["bao_client"]
    spec = importlib.util.spec_from_file_location("bao_client", path)
    if spec is None or spec.loader is None or not os.path.isfile(path):
        raise RefusalError("the OpenBao client is missing at %s" % path)
    module = importlib.util.module_from_spec(spec)
    sys.modules["bao_client"] = module
    spec.loader.exec_module(module)
    return module


def load_map(env: Mapping[str, str] | None = None) -> dict:
    path = os.path.join(root(env), MAP_REL)
    try:
        with open(path, encoding="utf-8") as fh:
            doc = json.load(fh)
    except (OSError, ValueError) as exc:
        raise RefusalError("cannot read %s (%s)" % (path, type(exc).__name__)) from None
    if not isinstance(doc, dict) or not isinstance(doc.get("secrets"), dict):
        raise RefusalError("%s has no `secrets` table" % path)
    return doc


def argv_refusal(argv: list[str], values: list[str]) -> str | None:
    """The refusal text when `argv` carries a token, a credential flag or one of `values`; the text never quotes the argument."""
    for index, arg in enumerate(argv):
        flag = arg.split("=", 1)[0]
        if flag in FORBIDDEN_FLAGS:
            return (
                "argument %d is %s: a token or a value never travels on argv (it is world-readable in /proc); tokens come from the 0600 files under ~/.config/rediacc, values from the environment or stdin"
                % (index + 1, flag)
            )
        if TOKEN_RE.search(arg):
            return (
                "argument %d looks like an OpenBao token: a token never travels on argv (it is world-readable in /proc); put it in ~/.config/rediacc/bao-<kind>-token, mode 0600"
                % (index + 1)
            )
        if any(v and v == arg for v in values):
            return (
                "argument %d equals a value being stored: a value never travels on argv (it is world-readable in /proc); pass it through the environment or --stdin"
                % (index + 1)
            )
    return None


def token_dir(env: Mapping[str, str] | None = None) -> str:
    environ = os.environ if env is None else env
    base = environ.get("XDG_CONFIG_HOME", "")
    if not base:
        base = os.path.join(environ.get("HOME", "") or os.path.expanduser("~"), ".config")
    return os.path.join(base, "rediacc")


def token_path(kind: str, env: Mapping[str, str] | None = None) -> str:
    return os.path.join(token_dir(env), TOKEN_FILES[kind])


def _private_text(path: str) -> str:
    """The text of a token file, "" when it is missing. Raises RefusalError when group or other can read it or its directory."""
    try:
        modes = [(p, stat.S_IMODE(os.stat(p).st_mode)) for p in (path, os.path.dirname(path))]
    except OSError:
        return ""
    wide = ["%s is mode %04o" % (p, mode) for p, mode in modes if mode & MODE_MASK]
    if wide:
        raise RefusalError(
            "refusing to read the token: %s. Fix it with: chmod 700 %s && chmod 600 %s"
            % ("; ".join(wide), os.path.dirname(path), path)
        )
    try:
        with open(path, encoding="utf-8") as fh:
            return fh.read()
    except FileNotFoundError:
        return ""


def doors_enforced(doc: dict) -> bool:
    """`classes.doors.enforced` of the map: whether the release token file is switched off. Anything but a plain false counts as on; a map without the block is off."""
    classes = doc.get("classes")
    doors = classes.get("doors") if isinstance(classes, dict) else None
    return isinstance(doors, dict) and doors.get("enforced", False) is not False


def _file_switched_off(env: Mapping[str, str] | None = None) -> bool:
    """`doors_enforced` of the map in force. Without a readable map it is off: no path can be read from the store then either, and the caller's own refusal names the map."""
    try:
        return doors_enforced(load_map() if env is None else load_map(env))
    except RefusalError:
        return False


def open_command(door: str) -> str:
    return DOOR_COMMAND + (
        "open production --why '<purpose>'" if door == "production" else "open " + door
    )


def window_path(door: str, env: Mapping[str, str] | None = None) -> str:
    """Where the window of `door` is kept, "" without an XDG_RUNTIME_DIR: no other place is known to be memory and this user's alone."""
    base = (os.environ if env is None else env).get("XDG_RUNTIME_DIR", "")
    return os.path.join(base, "rediacc", "bao-door-%s.json" % door) if base else ""


def read_window(door: str, env: Mapping[str, str] | None = None) -> dict | None:
    """The window of `door`, None when it is closed or its time is up. Raises RefusalError for one that others can read or that is broken: passing it over would read with another token than the person who opened it expects."""
    path = window_path(door, env)
    text = _private_text(path) if path else ""
    if not text:
        return None
    try:
        doc = json.loads(text)
        whole = all(isinstance(doc[k], str) and doc[k] for k in ("token", "accessor", "addr"))
        end = float(doc["end"])
    except (ValueError, TypeError, KeyError):
        whole = False
    if not whole:
        raise RefusalError("%s is broken; remove it with: %sclose %s" % (path, DOOR_COMMAND, door))
    return doc if end > time.time() else None


def open_window(env: Mapping[str, str] | None = None) -> tuple[str, dict] | None:
    """(door, window) of the door the release token comes through now, None when none is open."""
    for door in DOOR_POLICIES:
        window = read_window(door, env)
        if window and window["addr"] == addr(load_map(env), env):
            return door, window
    return None


def file_token_or_blank(kind: str, env: Mapping[str, str] | None = None) -> str:
    """The first line of `bao-<kind>-token`, "" when the file is missing or empty, whatever door is open."""
    return _private_text(token_path(kind, env)).partition("\n")[0].strip()


def token_or_blank(kind: str, env: Mapping[str, str] | None = None) -> str:
    """The token of `kind`, "" when there is none: for `release` the window's, and the file's only while no door is open and the switch is off."""
    if kind == "release":
        opened = open_window(env)
        if opened:
            return opened[1]["token"]
        if _file_switched_off(env):
            return ""
    return file_token_or_blank(kind, env)


def _refuse_closed(door: str, env: Mapping[str, str] | None = None) -> None:
    """Raises RefusalError naming `door` when no door is open and the release file is switched off."""
    if _file_switched_off(env) and not open_window(env):
        raise RefusalError(
            "the %s door of the secret safe is closed. A person opens it in a terminal of their own: %s"
            % (door, open_command(door))
        )


def read_token(kind: str, env: Mapping[str, str] | None = None) -> str:
    """The token of `kind`. Raises RefusalError when there is none, or its file is readable by group or other. A caller that knows which door it needs asks `token_for`."""
    token = token_or_blank(kind, env)
    if token:
        return token
    if kind == "release":
        _refuse_closed("test", env)
    return file_token(kind, env)


def token_for(kind: str, door: str, env: Mapping[str, str] | None = None) -> str:
    """`read_token`, whose refusal of a closed safe names `door`."""
    if kind == "release":
        _refuse_closed(door, env)
    return read_token(kind) if env is None else read_token(kind, env)


def file_token(kind: str, env: Mapping[str, str] | None = None) -> str:
    """The token in `bao-<kind>-token`, whatever door is open: for the tools that look after the file itself."""
    token = file_token_or_blank(kind, env)
    if token:
        return token
    path = token_path(kind, env)
    if os.path.exists(path):
        raise RefusalError("the token file %s is empty" % path)
    raise RefusalError(
        "the token file %s is missing; only the operator creates it (mode 0600, directory 0700)"
        % path
    )


def _kw(doc: dict, env: Mapping[str, str] | None = None) -> dict:
    bc = client()
    environ = os.environ if env is None else env
    raw = environ.get("BAO_RETRY_DELAYS", "")
    try:
        delays = tuple(float(x) for x in raw.split(",") if x.strip()) if raw else bc.RETRY_DELAYS_S
    except ValueError:
        raise RefusalError("BAO_RETRY_DELAYS is not a comma-separated list of seconds") from None
    return {
        "field": str(doc.get("field") or bc.DEFAULT_FIELD),
        "mounts": tuple(doc.get("mounts") or bc.DEFAULT_MOUNTS),
        "delays": delays,
    }


def addr(doc: dict, env: Mapping[str, str] | None = None) -> str:
    environ = os.environ if env is None else env
    return environ.get("BAO_ADDR", "") or str(doc.get("addr") or client().DEFAULT_ADDR)


def policies_reading(doc: dict, path: str) -> set[str]:
    """Every policy the map's `scopes` (by prefix) and `grants` (by exact path) let read `path`. The one answer `bao_map`'s gate and `default_kind` share."""
    out: set[str] = set()
    for prefix, body in (doc.get("scopes") or {}).items():
        if path.startswith(prefix):
            out.update(body.get("read") or [])
    for grant in doc.get("grants") or []:
        if grant.get("path") == path:
            out.update(grant.get("read") or [])
    return out


def default_kind(doc: dict, path: str) -> str:
    """The token kind `get` and `store-from-env` use without `--as`: release when its policy reads `path`, else admin when admin's does. Raises RefusalError when neither local token reads it."""
    readers = policies_reading(doc, path)
    tokens = doc.get("local_tokens") or {}
    for kind in ("release", "admin"):
        if str((tokens.get(kind) or {}).get("policy") or "") in readers:
            return kind
    raise RefusalError(
        "no local token's policy reads %s (readers: %s); see `scopes` in %s"
        % (path, ", ".join(sorted(readers)) or "none", MAP_REL)
    )


def write_kind(doc: dict, path: str) -> str:
    """The token kind that may write `path`: the one whose policy the map's longest scope over it lets write, else the kind that reads it, so that the store itself answers the refusal."""
    scopes = doc.get("scopes") or {}
    prefix = max((p for p in scopes if path.startswith(p)), key=len, default="")
    writers = (scopes.get(prefix) or {}).get("write") or []
    tokens = doc.get("local_tokens") or {}
    for kind in ("release", "admin"):
        if str((tokens.get(kind) or {}).get("policy") or "") in writers:
            return kind
    return default_kind(doc, path)


def door_for(doc: dict, path: str) -> str:
    """The door that reads `path`: `test` when its policy does, else `production`."""
    return "test" if DOOR_POLICIES["test"] in policies_reading(doc, path) else "production"


def _is_test_window(token: str, env: Mapping[str, str] | None = None) -> bool:
    window = read_window("test", env)
    return window is not None and window["token"] == token


class BeyondDoorError(RefusalError):
    """The open test door does not read what was asked for. Nothing is wrong with the store or the name: only a person can open the other door."""


def _beyond_test_door(what: list[str]) -> RefusalError:
    return BeyondDoorError(
        "only the test door is open, and %s needs the production door. A person opens it in a terminal of their own: %s"
        % (", ".join(what), open_command("production"))
    )


def read_value(
    doc: dict, token: str, path: str, *, kind: str = "", env: Mapping[str, str] | None = None
) -> str | None:
    """The value at `path`, None when OpenBao does not hold it. Raises RefusalError for any other failure; `kind` lets a refused token say which file it came from and what to do."""
    bc = client()
    try:
        return bc.kv_read(addr(doc, env), token, path, **_kw(doc, env))
    except bc.BaoError as exc:
        if exc.kind == bc.ABSENT:
            return None
        if exc.kind == bc.CREDENTIAL and _is_test_window(token, env):
            if door_for(doc, path) == "production":
                raise _beyond_test_door([path]) from None
            raise RefusalError(
                "OpenBao refused the token of the test door for %s, which that door reads by the map: it was revoked, or the live policy is older than the map (rediacc_ci.ops.bao_policies check). Open the door again: %s"
                % (path, open_command("test"))
            ) from None
        if exc.kind == bc.CREDENTIAL and kind:
            raise RefusalError(
                "OpenBao refused the token in %s for %s, so it has expired, was revoked or may not read that path: renew it with scripts/dev/bao-rotate.py --kind %s and run this again. A token that is already dead cannot be renewed, and the admin token may not make another one: the operator does that with the root token, see 'A dead token' in docs/agent-reference/secrets.md."
                % (token_path(kind, env), path, kind)
            ) from None
        raise RefusalError("%s (%s)" % (exc, exc.kind)) from None


def read_values(
    doc: dict, token: str, kind: str, names: list[str], env: Mapping[str, str] | None = None
) -> dict[str, str]:
    """name -> value for each mapped name OpenBao holds, read side by side: one entry is one request. The first refusal ends it: every refusal fails the whole read, and an unresponsive server makes each further one wait through its own retries."""
    mapped = [n for n in dict.fromkeys(names) if doc["secrets"].get(n)]
    beyond = [n for n in mapped if door_for(doc, doc["secrets"][n]) == "production"]
    if beyond and _is_test_window(token, env):
        raise _beyond_test_door(beyond)
    client()  # loaded once, before the threads would each load it

    refusals: list[RefusalError] = []

    def one(name: str) -> str | None:
        if refusals:
            return None
        try:
            return read_value(doc, token, doc["secrets"][name], kind=kind, env=env)
        except RefusalError as exc:
            # Kept by the reading thread itself, so it takes no further name before the others know.
            refusals.append(exc)
            return None

    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        held = list(pool.map(one, mapped))
    if refusals:
        raise refusals[0]
    return {n: v for n, v in zip(mapped, held, strict=True) if v}


def write_value(doc: dict, token: str, path: str, value: str) -> None:
    bc = client()
    try:
        bc.kv_write(addr(doc), token, path, value, **_kw(doc))
    except bc.BaoError as exc:
        if exc.kind == bc.CREDENTIAL and _is_test_window(token):
            raise _beyond_test_door(["writing " + path]) from None
        raise RefusalError("writing %s failed: %s (%s)" % (path, exc, exc.kind)) from None


# ------------------------------------------------------------------ exec


def profile_kind(token_file: str) -> str:
    """The token kind that stands for a profile's `token_file`. Another file's name is refused: that profile was cut off from the release token on purpose."""
    if not token_file:
        return "release"
    if token_file == ADMIN_PROFILE_FILE:
        return "admin"
    raise RefusalError("no OpenBao token stands for the profile token file %s" % token_file)


class OpenBaoSource:
    """OpenBao behind `bws_env.fill`, one request per name."""

    def token(self, token_file: str, env: dict) -> str:
        return token_or_blank(profile_kind(token_file), env)

    def token_path(self, token_file: str, env: dict) -> str:
        return token_path(profile_kind(token_file), env)

    def no_token(self, env: dict) -> list[str]:
        if _file_switched_off(env):
            return [
                TAG
                + "the doors of the secret safe are closed. A person opens one in a terminal of their own.",
                "  Bench and tests:          %s" % open_command("test"),
                "  Releases and production:  %s" % open_command("production"),
            ]
        return [
            TAG
            + "the token file %s is missing or empty; only the operator creates it (mode 0600, directory 0700)."
            % token_path("release", env)
        ]

    def token_help(self) -> str:
        return "Only the operator creates it (mode 0600, directory 0700)."

    def read(
        self, token: str, token_file: str, required: list[str], optional: list[str], env: dict
    ) -> dict[str, str]:
        doc = load_map(env)
        unmapped = [n for n in required if not doc["secrets"].get(n)]
        if unmapped:
            raise RefusalError("required name(s) not in %s: %s" % (MAP_REL, " ".join(unmapped)))
        return read_values(doc, token, profile_kind(token_file), required + optional, env)

    def label(self, name: str, env: dict) -> str:
        return "%s (%s)" % (name, load_map(env)["secrets"].get(name) or "not in " + MAP_REL)


def lookup(
    names: list[str] | None, env: Mapping[str, str]
) -> tuple[list[tuple[str, str]], dict[str, str]]:
    """What `bws_env.load` asks of OpenBao: (specs, name -> value), with the release token alone, as it reads Bitwarden. `None` is every name that token's policy reads. A name it may not read is absent, which is what Bitwarden's release project answers too. Through the test door, every name is what that door reads, and a name asked for beyond it is a refusal."""
    doc = load_map(env)
    policy = str(((doc.get("local_tokens") or {}).get("release") or {}).get("policy") or "")
    readable = sorted(n for n, p in doc["secrets"].items() if policy in policies_reading(doc, p))
    asked = {n for n, _l in bws_env.parse_specs(readable if names is None else list(names))}
    needs = {door_for(doc, doc["secrets"][n]) for n in readable if n in asked}
    token = token_for("release", "production" if "production" in needs else "test", env)
    if names is None and _is_test_window(token, env):
        readable = [n for n in readable if door_for(doc, doc["secrets"][n]) == "test"]
    specs = bws_env.parse_specs(readable if names is None else list(names))
    return specs, read_values(doc, token, "release", [n for n in readable if n in asked], env)


def hydrate(
    names: list[str], env: dict | None = None, stderr: TextIO | None = None
) -> tuple[dict[str, str], list[str]]:
    """`bws_env.hydrate` against OpenBao, whatever `.ci/config/secret-store.json` says. Raises RefusalError."""
    environ = dict(os.environ if env is None else env)
    try:
        table = bws_env.profiles({"BWS_ENV_ROOT": root(environ)})
        return bws_env.fill(
            names, environ, table, lambda _names: OpenBaoSource(), stderr or sys.stderr
        )
    except RefusalError:
        raise
    except bws_env.RefusalError as exc:
        raise RefusalError("\n".join(exc.lines)) from None


def _exec_verb(argv: list[str]) -> int:
    names: list[str] = []
    i = 0
    while i < len(argv) and argv[i] != "--":
        if argv[i] == "--profile" and i + 1 < len(argv):
            names.append(argv[i + 1])
            i += 2
            continue
        if argv[i].startswith("--profile="):
            names.append(argv[i].split("=", 1)[1])
            i += 1
            continue
        print(
            TAG + "exec: unexpected argument %r (want --profile P ... -- CMD)" % argv[i],
            file=sys.stderr,
        )
        return 2
    cmd = argv[i + 1 :] if i < len(argv) else []
    if not names or not cmd:
        print(TAG + "exec takes at least one --profile and a command after --", file=sys.stderr)
        return 2
    child, _carried = hydrate(names)
    sys.stdout.flush()
    sys.stderr.flush()
    try:
        proc.exec_replace(cmd, env=child)
    except OSError as exc:
        print(TAG + "exec: cannot run %s: %s" % (cmd[0], exc.strerror), file=sys.stderr)
        return 127
    return 0


# ------------------------------------------------------------------ get


def _take_kind(argv: list[str]) -> tuple[list[str], str]:
    rest: list[str] = []
    kind = ""
    i = 0
    while i < len(argv):
        if argv[i] == "--as" and i + 1 < len(argv):
            kind = argv[i + 1]
            i += 2
            continue
        rest.append(argv[i])
        i += 1
    if kind and kind not in TOKEN_FILES:
        raise RefusalError("--as takes one of %s" % ", ".join(TOKEN_FILES))
    return rest, kind


def _get_verb(argv: list[str]) -> int:
    argv, kind = _take_kind(argv)
    target = ""
    if "--to-file" in argv:
        at = argv.index("--to-file")
        if at + 1 >= len(argv):
            print(TAG + "get: --to-file takes a PATH", file=sys.stderr)
            return 2
        target = argv[at + 1]
        argv = argv[:at] + argv[at + 2 :]
    if len(argv) != 1 or argv[0].startswith("-"):
        print(TAG + "get takes exactly one NAME [--to-file PATH] [--as KIND]", file=sys.stderr)
        return 2
    name = argv[0]
    doc = load_map()
    path = doc["secrets"].get(name)
    if not path:
        raise RefusalError("%s is not in %s" % (name, MAP_REL))
    kind = kind or default_kind(doc, path)
    value = read_value(doc, token_for(kind, door_for(doc, path)), path, kind=kind)
    if not value:
        print("%s %s absent" % (name, path))
        return 1
    if target:
        fd = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        os.fchmod(fd, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write(value)
    print("%s %s present" % (name, path))
    return 0


# ------------------------------------------------------------------ names OpenBao alone holds


def openbao_only(doc: dict) -> set[str]:
    """The names of `classes.openbao_only`: private keys and their like, which never get a copy in Bitwarden (operator, 2026-12-24). A missing list or one in another shape raises: read as empty, it would let every private key into Bitwarden."""
    classes = doc.get("classes")
    listed = classes.get("openbao_only") if isinstance(classes, dict) else None
    if not isinstance(listed, list) or not all(
        isinstance(n, str) and bws_env.IDENT_RE.fullmatch(n) for n in listed
    ):
        raise RefusalError("classes.openbao_only of %s is not a list of names" % MAP_REL)
    return set(listed)


def bitwarden_refusal(names: Iterable[str]) -> str:
    """Why Bitwarden may not take `names`, or "". Without a readable list every name is refused: nothing says then which ones OpenBao holds alone."""
    try:
        alone = sorted(set(names) & openbao_only(load_map()))
    except RefusalError as exc:
        return (
            "%s, and it says which names OpenBao holds alone, so nothing was written. Restore the map (git checkout -- %s) and run this again"
            % (exc, MAP_REL)
        )
    if not alone:
        return ""
    return (
        "%s is held by OpenBao alone and never written to Bitwarden. Store it with: PYTHONPATH=.ci python3 -m rediacc_ci.core.bao_env store-from-env '%s > LOCAL'"
        % (", ".join(alone), alone[0])
    )


# ------------------------------------------------------------------ the second store


def placed(names: list[str]) -> list[str]:
    """The names the map has a path for: `second_store` passes over every other one, so OpenBao does not hold it."""
    mapped = load_map()["secrets"] if names else {}
    return [n for n in names if mapped.get(n)]


def repair_command(names: list[str]) -> str:
    """The command that writes Bitwarden's value of `names` over OpenBao's."""
    return "PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_sync repair %s" % " ".join(names)


REDIRECTED = "Bitwarden is redirected (BWS_SERVER_URL or BWS_ENV_ROOT) and OpenBao is not"


def redirected(environ: Mapping[str, str]) -> bool:
    """Whether this process talks to another Bitwarden (a test's, or one of its own in earnest) but would still reach the live OpenBao: its values must not be copied there."""
    other = bool(environ.get("BWS_SERVER_URL") or environ.get("BWS_ENV_ROOT"))
    return other and not environ.get("BAO_ADDR")


def second_store(values: Mapping[str, str]) -> list[str]:
    """Write each NAME's value, which Bitwarden has just taken, to its OpenBao path and read it back; the names OpenBao did not take. One line per name goes to stderr, never a value.

    A name the map does not place is told and is no failure: there is no path to write to, and `bao_map --write` gives a new name one. A write skipped because the process is `redirected` is a failure: Bitwarden may be another one in earnest, and a test that wants green sets BAO_ADDR to its own."""
    elsewhere = redirected(os.environ)
    failed: list[str] = []
    try:
        doc = load_map()
    except RefusalError as exc:
        print(TAG + str(exc), file=sys.stderr)
        return sorted(values)
    for name, value in values.items():
        path = doc["secrets"].get(name)
        if not path:
            print(
                TAG + "%s is not in %s, so only Bitwarden holds it" % (name, MAP_REL),
                file=sys.stderr,
            )
            continue
        if elsewhere:
            print(TAG + "%s %s not copied: %s" % (name, path, REDIRECTED), file=sys.stderr)
            failed.append(name)
            continue
        try:
            write_value(doc, token_for(write_kind(doc, path), "production"), path, value)
            reader = token_for(default_kind(doc, path), "production")
            took = read_value(doc, reader, path) == value
            why = "MISMATCH after the write"
        except RefusalError as exc:
            took, why = False, str(exc).splitlines()[0]
        print(TAG + "%s %s %s" % (name, path, "match" if took else why), file=sys.stderr)
        if not took:
            failed.append(name)
    if failed:
        print(
            TAG
            + "Bitwarden holds the new value of %s and OpenBao does not. The new value stays; %srepair OpenBao with:\n  %s"
            % (
                ", ".join(failed),
                "set BAO_ADDR to the OpenBao that belongs to this Bitwarden, then "
                if elsewhere
                else "",
                repair_command(failed),
            ),
            file=sys.stderr,
        )
    return failed


# ------------------------------------------------------------------ store-from-env


def _refuse_shared(names: list[str], doc: dict) -> None:
    """Raise for a name Bitwarden holds too, unless the rotation tool has just written it there: a value in OpenBao alone is undone by the next `bao_sync repair`, which copies Bitwarden's older one over it."""
    if os.environ.get(SECOND_STORE_ENV) == SECOND_STORE_OF:
        return
    shared = sorted(set(names) - openbao_only(doc))
    if shared:
        raise RefusalError(
            "store-from-env: %s is not a name OpenBao holds alone, and a value here alone would be undone by the next repair. Store it in both with: PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env store-from-env [--create] '%s > LOCAL'. A name OpenBao alone shall hold goes into classes.openbao_only of %s first"
            % (", ".join(shared), shared[0], MAP_REL)
        )


def _store_verb(argv: list[str], stdin_value: str | None) -> int:
    argv, kind = _take_kind(argv)
    doc = load_map()
    writes: list[tuple[str, str, str]] = []  # (name, path, value)
    if stdin_value is not None:
        path_override = ""
        if "--path" in argv:
            at = argv.index("--path")
            if at + 1 >= len(argv):
                print(TAG + "store-from-env: --path takes a KV path", file=sys.stderr)
                return 2
            path_override = argv[at + 1]
            argv = argv[:at] + argv[at + 2 :]
        argv = [a for a in argv if a != "--stdin"]
        if len(argv) != 1:
            print(
                TAG + "store-from-env --stdin takes exactly one NAME [--path KV_PATH]",
                file=sys.stderr,
            )
            return 2
        name = argv[0]
        _refuse_shared([name], doc)
        if path_override and os.environ.get(SECOND_STORE_ENV) != SECOND_STORE_OF:
            # The name is what `_refuse_shared` checks; a path of the caller's own could be any other name's.
            raise RefusalError(
                "store-from-env: --path is not taken here: %s alone says where a name lives. A new name gets its path there first (PYTHONPATH=.ci python3 -m rediacc_ci.quality.bao_map --write)"
                % MAP_REL
            )
        path = path_override or doc["secrets"].get(name)
        if not path:
            raise RefusalError(
                "%s is not in %s; it gets its path there first (PYTHONPATH=.ci python3 -m rediacc_ci.quality.bao_map --write)"
                % (name, MAP_REL)
            )
        value = stdin_value.removesuffix("\n")
        if not value:
            raise RefusalError("store-from-env --stdin: the value on stdin is empty")
        writes.append((name, path, value))
    else:
        specs = bws_env.parse_specs(argv)
        malformed = [
            i + 1
            for i, (s, local) in enumerate(specs)
            if not (bws_env.IDENT_RE.match(s) and bws_env.IDENT_RE.match(local))
        ]
        if malformed:
            # The spec is not quoted: a malformed one may be a value typed where a name belongs.
            raise RefusalError(
                "store-from-env: spec(s) %s are not `STORE > LOCAL` identifiers"
                % ", ".join(map(str, malformed))
            )
        if not specs:
            print(TAG + "store-from-env takes at least one `STORE > LOCAL` SPEC", file=sys.stderr)
            return 2
        _refuse_shared([s for s, _l in specs], doc)
        unset = [local for _s, local in specs if not os.environ.get(local)]
        if unset:
            raise RefusalError("store-from-env: not set in the environment: %s" % " ".join(unset))
        unmapped = [s for s, _l in specs if not doc["secrets"].get(s)]
        if unmapped:
            raise RefusalError("store-from-env: not in %s: %s" % (MAP_REL, " ".join(unmapped)))
        writes.extend((s, doc["secrets"][s], os.environ[local]) for s, local in specs)
    tokens: dict[str, str] = {}
    ok = True
    for name, path, value in writes:
        reader, writer = kind or default_kind(doc, path), kind or write_kind(doc, path)
        for k in (reader, writer):
            if k not in tokens:
                tokens[k] = token_for(k, "production")
        write_value(doc, tokens[writer], path, value)
        back = read_value(doc, tokens[reader], path)
        verdict = "match" if back == value else "MISMATCH"
        ok = ok and back == value
        print("%s %s %s" % (name, path, verdict))
    return 0 if ok else 1


CLASS_NAMES = ("admin", "archive", "bin", "local")


def class_rows(doc: dict, which: str) -> list[dict]:
    """One {class, name, path, reason} row per listed name of `which` (a class or `all`), from the map alone; the path is "" for a listed name the map has not placed."""
    raw_classes = doc.get("classes")
    classes: dict = raw_classes if isinstance(raw_classes, dict) else {}
    raw_reasons = classes.get("reasons")
    reasons: dict = raw_reasons if isinstance(raw_reasons, dict) else {}
    secrets: dict = doc.get("secrets") or {}
    chosen = CLASS_NAMES if which == "all" else (which,)
    return [
        {
            "class": c,
            "name": n,
            "path": str(secrets.get(n) or ""),
            "reason": str(reasons.get(n) or "") if c in ("archive", "bin") else "",
        }
        for c in chosen
        for n in sorted(classes.get(c) or [])
    ]


def _classes_verb(argv: list[str]) -> int:
    as_json = "--json" in argv
    rest = [a for a in argv if a != "--json"]
    if len(rest) > 1 or (rest and rest[0] not in (*CLASS_NAMES, "all")):
        print(TAG + "classes takes one of archive|bin|admin|local|all and --json", file=sys.stderr)
        return 2
    rows = class_rows(load_map(), rest[0] if rest else "all")
    if as_json:
        print(json.dumps(rows, indent=2))
        return 0
    for r in rows:
        print(
            "%-7s %s %s%s"
            % (
                r["class"],
                r["name"],
                r["path"] or "(unplaced)",
                "  -- " + r["reason"] if r["reason"] else "",
            )
        )
    print("%d name(s)" % len(rows), file=sys.stderr)
    return 0


def _missing_verb(argv: list[str]) -> int:
    if argv:
        print(TAG + "missing takes no argument", file=sys.stderr)
        return 2
    doc = load_map()
    names = sorted(doc["secrets"])
    if not names:
        raise RefusalError("%s maps no name, so there is nothing to compare" % MAP_REL)
    kinds: dict[str, str] = {}
    unreadable = []
    for name in names:
        try:
            kinds[name] = default_kind(doc, doc["secrets"][name])
        except RefusalError:
            unreadable.append(name)
    tokens = {kind: token_for(kind, "production") for kind in sorted(set(kinds.values()))}
    client()  # loaded once, before the threads would each load it

    def held(name: str) -> bool:
        return bool(read_value(doc, tokens[kinds[name]], doc["secrets"][name]))

    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        absent = [n for n, there in zip(kinds, pool.map(held, kinds), strict=True) if not there]
    for name in absent:
        print("%s %s absent" % (name, doc["secrets"][name]))
    for name in unreadable:
        print("%s %s not checked: no local token reads it" % (name, doc["secrets"][name]))
    print("%d of %d mapped names have no value in OpenBao" % (len(absent), len(kinds)))
    return 1 if absent or unreadable else 0


# ------------------------------------------------------------------ main


def main(argv: list[str]) -> int:
    values: list[str] = []
    if argv and argv[0] == "store-from-env":
        values = [os.environ.get(local, "") for _s, local in bws_env.parse_specs(argv[1:])]
    refusal = argv_refusal(argv, values)
    if refusal:
        print(TAG + "refused: " + refusal, file=sys.stderr)
        return 2
    if not argv or argv[0] in ("-h", "--help"):
        print(USAGE)
        return 0 if argv else 2
    verb, rest = argv[0], argv[1:]
    try:
        if verb == "exec":
            return _exec_verb(rest)
        if verb == "classes":
            return _classes_verb(rest)
        if verb == "missing":
            return _missing_verb(rest)
        if verb == "get":
            return _get_verb(rest)
        if verb == "store-from-env":
            stdin_value = sys.stdin.read() if "--stdin" in rest else None
            return _store_verb(rest, stdin_value)
    except RefusalError as exc:
        print(TAG + str(exc), file=sys.stderr)
        return 1
    print(USAGE, file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
